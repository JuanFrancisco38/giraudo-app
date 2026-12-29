const SUPABASE_URL = 'https://lwzqtrjtqzfkvdztrvse.supabase.co';
const SUPABASE_KEY = 'sb_publishable_fb8e8haYdLGyHmnJ3KBA-g_ChkEIhY1';

const hoy = new Date();
document.getElementById('fecha-top').textContent = hoy.toLocaleDateString('es-AR',{weekday:'long',day:'numeric',month:'long'});
document.querySelectorAll('input[type="date"]:not([data-sin-default])').forEach(i=>{if(!i.value)i.value=hoy.toISOString().split('T')[0]});

async function extraerDocIA(file, system, instruccion, maxTokens = 1200) {
  if (file.size > 3.5 * 1024 * 1024) {
    throw new Error('El archivo pesa ' + (file.size / 1048576).toFixed(1) + ' MB. Probá con uno de menos de 3.5 MB (comprimí el PDF o sacale una foto más liviana).');
  }
  const base64 = await new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result.split(',')[1]);
    r.onerror = () => rej(new Error('Error al leer'));
    r.readAsDataURL(file);
  });
  const isPdf = file.type === 'application/pdf';
  const block = isPdf
    ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: base64 } }
    : { type: 'image', source: { type: 'base64', media_type: file.type, data: base64 } };
  const res = await fetch('/api/claude', {
    method: 'POST',
    headers: await headersClaude(),
    body: JSON.stringify({
      model: 'claude-sonnet-4-6',
      max_tokens: maxTokens,
      temperature: 0,
      system,
      messages: [{ role: 'user', content: [block, { type: 'text', text: instruccion }] }]
    })
  });
  const json = await res.json();
  if (json.error) throw new Error(json.error.message || JSON.stringify(json.error));
  if (!json.content) throw new Error('El modelo no devolvió contenido (status ' + res.status + ')');
  let raw = json.content?.filter(c => c.type === 'text').map(c => c.text).join('') || '{}';
  raw = raw.replace(/```json|```/g, '').trim();
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) throw new Error('No se encontró JSON en la respuesta');
  return JSON.parse(m[0]);
}

function simboloMoneda(m) { return m === 'USD' ? 'U$D' : '$'; }
function fmtNum(n, dec) {
  const opts = (dec != null) ? { minimumFractionDigits: dec, maximumFractionDigits: dec } : { maximumFractionDigits: 0 };
  return (Number(n) || 0).toLocaleString('es-AR', opts);
}
function fmtMonto(monto, moneda) {
  return simboloMoneda(moneda) + ' ' + (Number(monto) || 0).toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}
function fmtKg(n) { return fmtNum(n) + ' kg'; }

function parseFechaIA(str) {
  const p = (str || '').split('/');
  return p.length === 3 ? `${p[2]}-${p[1].padStart(2,'0')}-${p[0].padStart(2,'0')}` : '';
}

function fmtFecha(f) {
  if (!f) return '—';
  const m = String(f).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return f;
}

async function sb(method, table, data=null, query='') {
  const url = `${SUPABASE_URL}/rest/v1/${table}${query}`;
  const _hacer = async () => {
    const ah = (typeof authHeaders === 'function') ? await authHeaders() : { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` };
    if (ah === null) return null; // sin token por corte de red: no hacer el pedido
    const opts = {
      method,
      headers: { 'Content-Type': 'application/json', ...ah, 'Prefer': (method === 'POST' || method === 'PATCH') ? 'return=representation' : '' }
    };
    if (data) opts.body = JSON.stringify(data);
    return fetch(url, opts).catch(() => null); // corte de señal: devolver null, no tirar
  };

  let r = await _hacer();
  if (r === null) return null; // sin token o sin red

  if (r.status === 401 && typeof USUARIO !== 'undefined' && USUARIO) {
    // Token vencido: forzar renovación y reintentar una vez
    if (typeof forzarRenovacion === 'function') await forzarRenovacion();
    const token = typeof tokenActual === 'function' ? await tokenActual() : null;
    if (!token) {
      // Sin token después de renovar: puede ser corte de red; no cerrar sesión si la hay guardada
      if (!_sesionGuardada || !_sesionGuardada()) _mostrarLoginVencido();
      return null;
    }
    r = await _hacer();
    if (r === null) return null;
    if (r.status === 401) { _mostrarLoginVencido(); return null; }
  }

  if (!r.ok) { console.error(await r.text()); return null; }
  if (method === 'DELETE') return true;
  const text = await r.text();
  return text ? JSON.parse(text) : [];
}

// Lee la tabla entera de a 1000 (Supabase corta ahí sin avisar). null si falla alguna página.
// El orden termina en id (o en la clave de la tabla, si no tiene id) para que no se repitan ni se salteen filas entre páginas.
async function sbTodo(table, query = '', clave = 'id') {
  const partes = query.replace(/^\?/, '').split('&').filter(Boolean);
  const i = partes.findIndex(p => p.startsWith('order='));
  const orden = i < 0 ? [] : partes.splice(i, 1)[0].slice(6).split(',');
  if (!orden.some(c => c.split('.')[0] === clave)) orden.push(clave);
  partes.push('order=' + orden.join(','), 'limit=1000');
  const filas = [];
  for (let desde = 0; ; desde += 1000) {
    const pag = await sb('GET', table, '', `?${partes.join('&')}&offset=${desde}`);
    if (!pag) return null;
    filas.push(...pag);
    if (pag.length < 1000) return filas;
  }
}

function _mostrarLoginVencido() {
  if (typeof USUARIO !== 'undefined') {
    localStorage.removeItem(typeof SESION_KEY !== 'undefined' ? SESION_KEY : 'giraudo_sesion');
    USUARIO = null;
  }
  const ov = document.getElementById('login-overlay');
  if (ov) {
    ov.style.display = 'flex';
    const err = document.getElementById('login-error');
    if (err) err.textContent = 'Tu sesión venció, entrá de nuevo.';
  }
}

const FILAS_POR_PAGINA = 20;

// Devuelve el HTML de los controles de paginación. fnName(pagina) debe existir global.
function htmlPaginador(pagina, totalItems, fnName, perPage = FILAS_POR_PAGINA) {
  const totalPag = Math.ceil(totalItems / perPage) || 1;
  if (totalPag <= 1) return `<div style="padding:10px 12px;font-size:12px;color:var(--texto-suave);text-align:center">${totalItems} registro${totalItems !== 1 ? 's' : ''}</div>`;
  const desde = (pagina - 1) * perPage + 1;
  const hasta = Math.min(pagina * perPage, totalItems);
  return `<div style="display:flex;align-items:center;justify-content:center;gap:8px;padding:12px;flex-wrap:wrap">
    <button class="btn btn-secondary" style="padding:4px 10px;font-size:12px" ${pagina <= 1 ? 'disabled' : ''} onclick="${fnName}(${pagina - 1})">‹ Anterior</button>
    <span style="font-size:13px;color:var(--texto-suave)">Página <strong>${pagina}</strong> de <strong>${totalPag}</strong> · ${desde}-${hasta} de ${totalItems}</span>
    <button class="btn btn-secondary" style="padding:4px 10px;font-size:12px" ${pagina >= totalPag ? 'disabled' : ''} onclick="${fnName}(${pagina + 1})">Siguiente ›</button>
  </div>`;
}

async function subirArchivo(file, carpeta) {
  if (!file) return null;
  const ah = (typeof authHeaders === 'function') ? await authHeaders() : { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` };
  if (ah === null) return null;
  const ext = (file.name.split('.').pop() || 'bin').toLowerCase();
  const nombre = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const path = carpeta ? `${carpeta}/${nombre}` : nombre;
  const r = await fetch(`${SUPABASE_URL}/storage/v1/object/documentos/${path}`, {
    method: 'POST',
    headers: { ...ah, 'Content-Type': file.type || 'application/octet-stream' },
    body: file
  });
  if (!r.ok) { console.error('Storage:', await r.text()); return null; }
  return `${SUPABASE_URL}/storage/v1/object/public/documentos/${path}`;
}

function showSection(id, el) {
  // Guardia de permisos: si el usuario existe y no puede ver la sección, volver al landing
  if (typeof USUARIO !== 'undefined' && USUARIO && !puedeVer(id)) {
    showSection(USUARIO.landing, document.querySelector(`.nav-item[onclick*="showSection('${USUARIO.landing}'"]`));
    return;
  }
  document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  document.getElementById('section-' + id).classList.add('active');
  if (el) el.classList.add('active');
  const titles = {
    dashboard:'Dashboard', importar:'Importar jornada', ia:'Consultas IA',
    animales:'Animales', eventos:'Eventos manga', pesadas:'Pesadas',
    hoteleria:'Hotelería', alimentacion:'Alimentación',
    liq_hacienda:'Liquidaciones hacienda', trabajos_agri:'Trabajos', creditos:'Créditos', 'indices-repro':'Índices reproductivos',
    agro_dash:'Resumen agrícola',
    lotes:'Lotes / Historia', tabla_precios:'Precios', manga:'Ganadería', liq_granos:'Liquidaciones granos',
    certificaciones:'Certificaciones', maquinaria:'Maquinaria',
    mantenimiento:'Mantenimiento', precios:'Precios relativos',
    alquileres:'Alquileres',
    boletas:'Facturas recibidas', facturas_emitidas:'Facturas emitidas',
    notas_credito:'Notas de crédito', notas_debito:'Notas de débito', movimientos:'Movimientos',
    retenciones:'Retenciones', balance:'Balance mensual', cheques:'Cheques', extractos:'Extractos bancarios', proyecciones:'Proyecciones', sueldos:'Sueldos',
    lluvias:'Lluvias',
    tareas:'Tareas',
  };
  if (id === 'tareas') cargarTareas();
  if (id === 'sueldos') sueldosInit();
  if (id === 'alquileres') cargarAlquileres();
  if (id === 'boletas') { bolAlEntrar(); cargarBoletas(); }
  if (id === 'precios') cargarUltimosPrecios();
  if (id === 'trabajos_agri') { cargarTrabajos(); cargarTarifas(); }
  if (id === 'proyecciones') cargarProyecciones();
  if (id === 'creditos') cargarCreditos();
  if (id === 'indices-repro') cargarIndicesRepro();
  if (id === 'lotes') cargarMargenes();
  if (id === 'tabla_precios') { cargarTablaPrecios(); preciosTab(); }
  if (id === 'manga') cargarManga();
  if (id === 'maquinaria') cargarMaquinaria();
  if (id === 'agro_dash') cargarAgroDashboard();
  if (id === 'liq_granos') { liqgrAlEntrar(); cargarLiqGranos(); cargarResumenGranos(); }
  if (id === 'certificaciones') { certAlEntrar(); cargarCertificaciones(); }
  if (id === 'facturas_emitidas') { femitAlEntrar(); cargarFacturasEmitidas(); }
  if (id === 'notas_credito') { notaAlEntrar('nota_credito'); cargarNotas('nota_credito'); }
  if (id === 'notas_debito') { notaAlEntrar('nota_debito'); cargarNotas('nota_debito'); }
  if (id === 'mantenimiento') cargarMantenimiento();
  if (id === 'liq_hacienda') { liqhacAlEntrar(); cargarLiqHacienda(); }
  if (id === 'cheques') cargarTodosCheques();
  if (id === 'extractos') cargarExtractos();
  if (id === 'retenciones') alqRenderRetPracticadas();
  if (id === 'dashboard') cargarDashboard();
  if (id === 'lluvias') cargarLluvias();
  document.getElementById('topbar-title').textContent = titles[id] || id;
  closeSidebar();
}

function toggleNav(header) {
  const group = header.nextElementSibling;
  const colapsado = group.classList.toggle('collapsed');
  header.classList.toggle('collapsed', colapsado);
  const estados = JSON.parse(localStorage.getItem('navColapsados') || '{}');
  estados[header.textContent.trim()] = colapsado;
  localStorage.setItem('navColapsados', JSON.stringify(estados));
}

function restaurarNav() {
  const estados = JSON.parse(localStorage.getItem('navColapsados') || '{}');
  document.querySelectorAll('.sidebar-section').forEach(h => {
    if (estados[h.textContent.trim()]) {
      h.classList.add('collapsed');
      if (h.nextElementSibling) h.nextElementSibling.classList.add('collapsed');
    }
  });
}
restaurarNav();

function proximamente(nombre, el) {
  document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  document.getElementById('section-proximamente').classList.add('active');
  document.getElementById('prox-nombre').textContent = nombre;
  document.getElementById('topbar-title').textContent = nombre;
  if (el) el.classList.add('active');
  closeSidebar();
}

function switchTab(tabEl, targetId) {
  const section = tabEl.closest('.section');
  section.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  tabEl.classList.add('active');
  section.querySelectorAll('[id]').forEach(el => {
    if (el.id.startsWith('tab-')) el.style.display = (el.id === targetId) ? '' : 'none';
  });
  if (targetId.includes('lista')) {
    if (targetId.includes('ani')) cargarAnimales();
    if (targetId.includes('ev'))  cargarEventos();
    if (targetId.includes('pes')) cargarPesadas();
  }
}

function switchTabImportar(tabEl, targetId) {
  tabEl.closest('.tabs').querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  tabEl.classList.add('active');
  ['imp-tab-texto','imp-tab-imagen'].forEach(id => {
    document.getElementById(id).style.display = id === targetId ? '' : 'none';
  });
}

function toggleForm(id) {
  const f = document.getElementById(id);
  f.style.display = f.style.display === 'none' ? '' : 'none';
}

function toggleSidebar() {
  document.getElementById('sidebar').classList.toggle('open');
  document.getElementById('overlay').classList.toggle('show');
}

function closeSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('overlay').classList.remove('show');
}


function toast(msg, color='var(--bordo)') {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.style.background = color;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 3000);
}
