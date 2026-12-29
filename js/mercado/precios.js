let preciosActuales = {};

const productosCat = {
  granos: ['Soja','Maíz','Trigo','Girasol'],
  hacienda: ['Ternero invernada','Ternera invernada','Novillo','Vaca preñada','Vaquillona invernada','Vaca descarte','Toro'],
  insumos: ['Gasoil','Glifosato 48%','Semilla soja RR','Semilla maíz','Urea','Ivomec Gold']
};

// Pestañas de la sección Precios (id tabla_precios)
let _preciosTab = 'pagados';
function preciosTab(nombre) {
  _preciosTab = nombre || _preciosTab;
  ['pagados', 'mercado', 'estimados'].forEach(t => {
    document.getElementById('ptab-' + t).style.display = t === _preciosTab ? '' : 'none';
  });
  document.querySelectorAll('.precios-tabs .tab').forEach(el => el.classList.toggle('active', el.dataset.ptab === _preciosTab));
  if (_preciosTab === 'mercado') { cargarUltimosPrecios(); cargarHistorialPrecios(); }
  if (_preciosTab === 'estimados') mgAbrirPreciosEstimados();
}

// Abre Precios en una pestaña desde otra pantalla
function irAPrecios(pestana) {
  _preciosTab = pestana;
  showSection('tabla_precios', document.querySelector('.nav-item[onclick*="\'tabla_precios\'"]'));
}

function actualizarProductos() {
  const cat = document.getElementById('pm-cat').value;
  const sel = document.getElementById('pm-producto');
  sel.innerHTML = productosCat[cat].map(p => `<option>${p}</option>`).join('');
  const unidades = {granos:'$/tn', hacienda:'$/kg', insumos:'$/lt'};
  document.getElementById('pm-unidad').value = unidades[cat] || '$/unidad';
}

async function actualizarPreciosIA() {
  const btn = document.querySelector('button[onclick="actualizarPreciosIA()"]');
  btn.disabled = true; btn.textContent = '⏳ Consultando precios...';
  toast('🤖 Buscando precios de mercado...');

  try {
    const hoyStr = new Date().toLocaleDateString('es-AR');
    const res = await fetch('/api/claude', {
      method: 'POST',
      headers: await headersClaude(),
      body: JSON.stringify({
        model: 'claude-sonnet-4-5',
        max_tokens: 1500,
        tools: [{ type: 'web_search_20250305', name: 'web_search' }],
        system: `Sos un asistente agropecuario argentino. Buscá los precios actuales de mercado en Argentina para: soja, maíz, trigo, girasol (pizarra Rosario en $/tn), ternero invernada, novillo, vaca preñada (Rosgan/Liniers en $/kg o $/cabeza), gasoil ($/lt), glifosato 48% ($/lt), urea ($/tn). Devolvé SOLO JSON sin backticks:
{"fecha":"${hoyStr}","precios":[{"categoria":"granos|hacienda|insumos","producto":"string","precio":0,"unidad":"$/tn|$/kg|$/lt|$/cab","fuente":"string"}]}`,
        messages: [{ role: 'user', content: `Buscá los precios agropecuarios actuales en Argentina para hoy ${hoyStr}.` }]
      })
    });

    const json = await res.json();
    const fullText = json.content?.filter(c => c.type === 'text').map(c => c.text).join('') || '{}';
    const match = fullText.replace(/```json|```/g, '').match(/\{[\s\S]*\}/);
    if (!match) throw new Error('No JSON');
    const datos = JSON.parse(match[0]);

    if (datos.precios?.length) {
      for (const p of datos.precios) {
        await guardarPrecioEnDB(p.producto, p.precio, p.unidad, p.fuente || 'IA web search');
        preciosActuales[p.producto] = p.precio;
        actualizarTarjeta(p.producto, p.precio, p.unidad, datos.fecha);
      }
      calcularRelaciones();
      document.getElementById('precios-ultima-act').textContent = `Última actualización: ${fmtFecha(datos.fecha)} — IA web search`;
      await cargarHistorialPrecios();
      toast('✅ Precios actualizados');
    }
  } catch(e) {
    console.error(e);
    toast('❌ Error al buscar precios', 'var(--rojo)');
  }
  btn.disabled = false; btn.textContent = '🤖 Actualizar con IA';
}

async function guardarPrecioEnDB(producto, precio, unidad, fuente) {
  await sb('POST', 'precios', {
    fecha: new Date().toISOString().split('T')[0],
    producto,
    precio,
    unidad,
    fuente
  });
}

async function guardarPrecioManual() {
  const cat = document.getElementById('pm-cat').value;
  const producto = document.getElementById('pm-producto').value;
  const precio = parseFloat(document.getElementById('pm-precio').value);
  const unidad = document.getElementById('pm-unidad').value;
  const fuente = document.getElementById('pm-fuente').value || 'Manual';
  const fecha = document.getElementById('pm-fecha').value;
  if (!precio) { toast('Ingresá el precio', 'var(--tierra)'); return; }

  const guardado = await sb('POST', 'precios', { fecha, producto, precio, unidad, fuente });
  if (!guardado) { toast('❌ No se pudo guardar el precio. Revisá la conexión y probá de nuevo', 'var(--rojo)'); return; }
  // Se relee en vez de usar lo cargado: si la fecha es vieja, la tarjeta sigue con el precio más reciente
  await Promise.all([cargarUltimosPrecios(), cargarHistorialPrecios()]);
  toggleForm('form-precio-manual');
  toast('✅ Precio guardado');
}

// Tarjetas y relaciones con el último precio guardado de cada producto
async function cargarUltimosPrecios() {
  const precios = await sbTodo('precios');
  if (!precios) { toast('❌ No se pudieron cargar los últimos precios', 'var(--rojo)'); return; }
  document.querySelectorAll('.precio-card').forEach(card => {
    const producto = card.dataset.producto;
    const p = ultimoPrecio(precios, producto); // stock_calc.js: el mismo criterio que el stock valorizado
    if (!p) return;
    preciosActuales[producto] = Number(p.precio);
    actualizarTarjeta(producto, p.precio, p.unidad, p.fecha);
  });
  calcularRelaciones();
}

function actualizarTarjeta(producto, precio, unidad, fecha) {
  document.querySelectorAll('.precio-card').forEach(card => {
    if (card.dataset.producto === producto) {
      card.querySelector('.pc-precio').textContent = fmtMonto(precio, 'ARS');
      card.querySelector('.pc-unidad').textContent = unidad;
      card.querySelector('.pc-fecha').textContent = fmtFecha(fecha);
    }
  });
}

function calcularRelaciones() {
  const p = preciosActuales;
  const set = (id, val) => {
    const el = document.getElementById(id);
    if (el && isFinite(parseFloat(val))) el.textContent = val; // val trae la unidad: "5.0 kg soja/kg"
  };
  if (p['Soja'] && p['Gasoil']) set('rel-soja-gasoil', (p['Soja'] / p['Gasoil']).toFixed(0) + ' lt/tn');
  if (p['Ternero invernada'] && p['Maíz']) set('rel-ternero-maiz', (p['Ternero invernada'] / (p['Maíz']/1000)).toFixed(1) + ' kg maíz/kg');
  if (p['Novillo'] && p['Soja']) set('rel-novillo-soja', (p['Novillo'] / (p['Soja']/1000)).toFixed(1) + ' kg soja/kg');
  if (p['Maíz'] && p['Gasoil']) set('rel-maiz-gasoil', (p['Maíz'] / p['Gasoil']).toFixed(0) + ' lt/tn');
  if (p['Soja'] && p['Urea']) set('rel-soja-urea', (p['Soja'] / p['Urea']).toFixed(2) + ' tn urea/tn soja');
  if (p['Ternero invernada'] && p['Soja']) set('rel-ternero-soja', (p['Ternero invernada'] / (p['Soja']/1000)).toFixed(1) + ' kg soja/kg');
}

async function cargarHistorialPrecios() {
  const rows = await sb('GET', 'precios', '', '?order=created_at.desc&limit=50');
  const tbody = document.getElementById('tabla-precios');
  if (!rows || !rows.length) return;
  const catColors = { granos:'green', hacienda:'bordo', insumos:'tierra' };
  tbody.innerHTML = rows.map(r => `
    <tr>
      <td>${fmtFecha(r.fecha)}</td>
      <td><span class="badge badge-gray">${r.fuente || '—'}</span></td>
      <td><strong>${r.producto}</strong></td>
      <td>${fmtMonto(r.precio, 'ARS')}</td>
      <td>${r.unidad}</td>
      <td style="font-size:12px;color:var(--texto-suave)">${r.fuente || '—'}</td>
    </tr>`).join('');
}
