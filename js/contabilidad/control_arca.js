// control_arca.js — Pantalla "Control con ARCA" de Facturas recibidas (solo admin)

let arcaCtl = null;        // control en memoria: no se vuelve a pedir el Excel
let arcaPendiente = false; // hay un formulario precargado desde el control
let arcaControles = [];    // controles guardados que muestra el historial
let arcaEsperado = null;   // firma y período de la casilla desde la que se sube
let arcaVista = 0;         // para descartar respuestas que llegan cuando ya se cambió de pantalla

const _arcaTxt = v => _esc(String(v ?? ''));
const _arcaPesos = v => '$' + (Number(v) || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ARCA_MOTIVOS = ['Consumo personal', 'Lo carga el contador', 'Otra firma', 'Otro'];
const ARCA_MESES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

function _arcaPeriodoTxt({ desde, hasta }) {
  const m = f => ARCA_MESES[Number(f.slice(5, 7)) - 1];
  if (desde.slice(0, 7) === hasta.slice(0, 7)) return `${m(desde)} ${desde.slice(0, 4)}`;
  return `${m(desde)} ${desde.slice(0, 4)} – ${m(hasta)} ${hasta.slice(0, 4)}`;
}

function _arcaCaja(html, ancha) {
  arcaVista++;
  let ov = document.getElementById('arca-overlay');
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'arca-overlay';
    document.body.appendChild(ov);
  }
  ov.innerHTML = `<div class="arca-caja${ancha ? ' ancha' : ''}" role="dialog" aria-label="Control con ARCA">${html}</div>`;
  ov.style.display = 'flex';
}

function cerrarControlArca() {
  arcaVista++;
  document.getElementById('arca-sindoc')?.remove();
  const ov = document.getElementById('arca-overlay');
  if (ov) ov.style.display = 'none';
}

function abrirControlArca() {
  if (!esAdmin()) return;
  arcaHistorial();
}

// ── Historial ───────────────────────────────────────────────────────────────

const _arcaHoy = () => new Date().toLocaleDateString('sv');
const _arcaMesTxt = mes => `${ARCA_MESES[Number(mes.slice(5, 7)) - 1]} ${mes.slice(0, 4)}`;
const _arcaDiaMes = ts => new Date(ts).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' });
const _arcaSubido = c => {
  const quien = c.actualizado_por || c.creado_por;
  return `Subido el ${_arcaDiaMes(c.actualizado_at || c.created_at)}${quien ? ' por ' + quien : ''}`;
};

async function arcaHistorial() {
  const cabecera = `
    <div class="arca-cab">
      <div><h3>Control con ARCA</h3><p>Un control por mes y por firma. Cada Excel que subís queda guardado y se vuelve a comparar con lo cargado cada vez que lo abrís.</p></div>
      <button class="arca-x" aria-label="Cerrar" onclick="cerrarControlArca()">×</button>
    </div>
    <button class="arca-btn principal arca-subir" onclick="arcaVentanaSubida()">Subir Excel de ARCA</button>`;
  _arcaCaja(cabecera + '<p class="arca-vacio">Cargando historial…</p>', true);
  const vista = arcaVista;
  const hoy = _arcaHoy();
  const [controles, datos] = await Promise.all([
    sb('GET', 'arca_controles', '', `?periodo_desde=gte.${arcaMeses(hoy).pop()}-01&order=periodo_desde.desc`),
    _arcaLeerCargado(),
  ]);
  if (vista !== arcaVista) return;
  if (!controles || !datos) {
    // Sin datos no se muestra la grilla: "Sin subir" sería mentira
    _arcaCaja(cabecera + `<div class="arca-lista"><p class="arca-vacio">No se pudo cargar el historial.</p></div>
      <button class="arca-btn arca-subir" onclick="arcaHistorial()">Reintentar</button>`, true);
    return;
  }
  arcaControles = controles;
  const filas = arcaGrilla(controles, hoy).map(({ mes, celdas }) => `
    <div class="arca-mes">
      <div class="arca-mes-nombre"><strong>${_arcaMesTxt(mes)}</strong>${mes === hoy.slice(0, 7) ? '<small>en curso</small>' : ''}</div>
      ${celdas.map(c => _arcaCelda(mes, c, datos)).join('')}
    </div>`).join('');
  _arcaCaja(cabecera + `<div class="arca-mes arca-titulos"><span></span><span>Francisco J. Giraudo</span><span>Giraudo SH</span></div>
    <div class="arca-grilla">${filas}</div>`, true);
}

function _arcaCelda(mes, { firma, controles }, datos) {
  const nombre = `<span class="arca-firma-nombre">${_arcaTxt(firma)}</span>`;
  if (!controles.length) {
    return `<div class="arca-celda">${nombre}
      <strong class="arca-estado">Sin subir</strong><span>Todavía no cargaste el Excel</span>
      <div class="arca-acciones"><button class="arca-btn borde" onclick="arcaSubirEn('${firma}', '${mes}')">Subir Excel</button></div></div>`;
  }
  return `<div class="arca-pila">${controles.map(c => {
    const n = arcaResumenControl(c, datos.boletas, datos.ignorados);
    const [cls, estado] = n.cant_faltan ? ['rojo', `${n.cant_faltan} ${n.cant_faltan === 1 ? 'falta' : 'faltan'} cargar`]
      : n.cant_importe_distinto ? ['ambar', `${n.cant_importe_distinto} con importe distinto`] : ['verde', 'Al día'];
    const rango = c.periodo_desde.slice(0, 7) === c.periodo_hasta.slice(0, 7) ? '' : `<span>${_arcaPeriodoTxt({ desde: c.periodo_desde, hasta: c.periodo_hasta })}</span>`;
    return `<div class="arca-celda ${cls}">${nombre}
      <strong class="arca-estado">${estado}</strong>${rango}
      <span>${n.cant_arca} en ARCA · ${n.cant_cargadas} ya ${n.cant_cargadas === 1 ? 'cargada' : 'cargadas'}</span>
      <small>${_arcaTxt(_arcaSubido(c))}</small>
      <div class="arca-acciones">
        <button class="arca-btn principal" onclick="arcaAbrir('${c.id}')">Abrir</button>
        <button class="arca-btn" onclick="arcaReemplazar('${c.id}')">Reemplazar Excel</button>
      </div></div>`;
  }).join('')}</div>`;
}

function arcaSubirEn(firma, mes) {
  const [y, m] = mes.split('-').map(Number);
  arcaVentanaSubida({ firma, desde: mes + '-01', hasta: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) });
}

function arcaReemplazar(id) {
  const c = arcaControles.find(x => String(x.id) === String(id));
  if (c) arcaVentanaSubida({ firma: c.firma, desde: c.periodo_desde, hasta: c.periodo_hasta });
}

async function arcaAbrir(id) {
  const c = arcaControles.find(x => String(x.id) === String(id));
  const comprobantes = c?.detalle?.comprobantes;
  if (!comprobantes?.length) { toast('Ese control no tiene comprobantes guardados. Reemplazá el Excel', 'var(--rojo)'); return; }
  arcaCtl = { firma: c.firma, comprobantes, periodo: { desde: c.periodo_desde, hasta: c.periodo_hasta }, archivo: c.archivo_nombre,
    subido: c.actualizado_at || c.created_at, res: null, cargadas: [], ignorados: [], tab: 'faltan', ignorando: null };
  const vista = arcaVista;
  const datos = await _arcaConsultar();
  if (vista !== arcaVista) return;
  if (!datos) { toast('❌ No se pudo consultar lo cargado. Probá de nuevo', 'var(--rojo)'); return; }
  Object.assign(arcaCtl, datos);
  arcaReclasificar();
}

// ── Subida ──────────────────────────────────────────────────────────────────

const ARCA_SIN_ARCHIVO = '<strong>Elegí o arrastrá el archivo</strong><br><small>Excel o CSV de ARCA</small>';

function _arcaError(msg) {
  const caja = document.getElementById('arca-error');
  if (caja) { caja.textContent = msg; caja.hidden = !msg; }
  if (msg) toast(msg, 'var(--rojo)');
}

function arcaVentanaSubida(esperado = null) {
  arcaCtl = null;
  arcaEsperado = esperado;
  _arcaCaja(`
    <div class="arca-cab">
      <div><h3>Control con ARCA</h3><p>Subí el Excel de “Mis Comprobantes Recibidos” y te marco lo que falta cargar.</p></div>
      <button class="arca-x" aria-label="Cerrar" onclick="cerrarControlArca()">×</button>
    </div>
    <button class="arca-btn" style="align-self:flex-start" onclick="arcaHistorial()">← Volver al historial</button>
    <div id="arca-firma"></div>
    <label class="arca-drop" ondragover="event.preventDefault()" ondrop="event.preventDefault(); arcaLeerArchivo(event.dataTransfer.files[0])">
      <input type="file" id="arca-archivo" accept=".xlsx,.xls,.csv" hidden onchange="arcaLeerArchivo(this.files[0])">
      <span id="arca-leido">${ARCA_SIN_ARCHIVO}</span>
    </label>
    <div id="arca-error" class="arca-error" role="alert" hidden></div>
    <button class="arca-btn principal" id="arca-comparar" disabled onclick="arcaComparar()">Comparar con lo cargado</button>`);
}

async function arcaLeerArchivo(file) {
  if (!file) return;
  arcaCtl = null;
  document.getElementById('arca-firma').innerHTML = '';
  document.getElementById('arca-comparar').disabled = true;
  document.getElementById('arca-leido').innerHTML = ARCA_SIN_ARCHIVO;
  document.getElementById('arca-archivo').value = ''; // permite volver a elegir el mismo archivo
  _arcaError('');
  let datos;
  try {
    const esCsv = /\.csv$/i.test(file.name);
    const wb = esCsv
      ? XLSX.read(await file.text(), { type: 'string', raw: true })
      : XLSX.read(await file.arrayBuffer(), { type: 'array' });
    datos = parsearArca(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' }));
  } catch (e) {
    console.error(e);
    datos = { error: 'No se pudo leer el archivo' };
  }
  if (datos.error) { _arcaError(datos.error); return; }
  const firma = firmaDeArca(datos.comprobantes, datos.titulo);
  if (!firma) { _arcaError('El archivo no es de ninguna de las dos firmas'); return; }

  arcaCtl = { ...firma, comprobantes: datos.comprobantes, periodo: periodoArca(datos.comprobantes), archivo: file.name,
    subido: null, res: null, cargadas: [], ignorados: [], tab: 'faltan', ignorando: null };
  document.getElementById('arca-firma').innerHTML =
    `<div class="arca-ok">Firma detectada en el archivo: ${_arcaTxt(firma.firma)} (CUIT ${_arcaTxt(firma.cuit)})</div>`;
  document.getElementById('arca-leido').innerHTML =
    `<strong>${_arcaTxt(file.name)}</strong><br><small class="arca-verde">Leído: ${datos.comprobantes.length} comprobantes · ${_arcaPeriodoTxt(arcaCtl.periodo)}</small><br><small>Tocá para elegir otro archivo</small>`;
  document.getElementById('arca-comparar').disabled = false;
}

// ── Comparación ─────────────────────────────────────────────────────────────

// null = falló la consulta (no es lo mismo que "no hay nada cargado")
async function _arcaLeerCargado() {
  const boletas = await sbTodo('boletas', '?select=id,fecha,proveedor,monto,categoria,archivo_url,observaciones');
  if (!boletas) return null;
  const ignorados = await sb('GET', 'arca_ignorados', '', '?order=created_at');
  if (!ignorados) return null;
  return { boletas, ignorados };
}

async function _arcaConsultar() {
  const datos = await _arcaLeerCargado();
  if (!datos) return null;
  return { boletas: datos.boletas, cargadas: agruparCargadas(datos.boletas, arcaCtl.firma), ignorados: datos.ignorados.filter(i => i.firma === arcaCtl.firma) };
}

async function arcaComparar() {
  if (!arcaCtl) return;
  const ctl = arcaCtl, vista = arcaVista;
  const btn = document.getElementById('arca-comparar');
  const soltar = () => { if (btn) { btn.disabled = false; btn.textContent = 'Comparar con lo cargado'; } };
  if (btn) { btn.disabled = true; btn.textContent = 'Comparando…'; }
  const datos = await _arcaConsultar();
  if (vista !== arcaVista || ctl !== arcaCtl) return;
  if (!datos) { toast('❌ No se pudo consultar lo cargado. Probá de nuevo', 'var(--rojo)'); soltar(); return; }

  const { desde, hasta } = ctl.periodo;
  const clave = arcaClavePeriodo(ctl.firma, desde, hasta);
  const nombre = (firma, p) => `${firma} – ${_arcaPeriodoTxt(p)}`;
  const e = arcaEsperado;
  if (e && arcaClavePeriodo(e.firma, e.desde, e.hasta) !== clave
    && !confirm(`El archivo es de ${nombre(ctl.firma, ctl.periodo)}, no de ${nombre(e.firma, e)}. ¿Guardarlo como control de ${nombre(ctl.firma, ctl.periodo)}?`)) { soltar(); return; }

  const previos = await sb('GET', 'arca_controles', '', `?select=id,creado_por,actualizado_at,created_at&firma=eq.${encodeURIComponent(ctl.firma)}&periodo_desde=eq.${desde}&periodo_hasta=eq.${hasta}`);
  if (vista !== arcaVista || ctl !== arcaCtl) return;
  const previo = previos?.[0];
  if (previo && !confirm(`Ya hay un control de ${nombre(ctl.firma, ctl.periodo)} (subido el ${_arcaDiaMes(previo.actualizado_at || previo.created_at)}). ¿Reemplazarlo con este archivo?`)) { soltar(); return; }

  Object.assign(ctl, datos);
  // Si no se pudo saber si ya existe, no se escribe a ciegas
  const guardado = previos ? await _arcaGuardar(ctl, previo) : null;
  if (!guardado) toast('⚠ El control no se pudo guardar en el historial', 'var(--rojo)');
  ctl.subido = guardado?.actualizado_at || new Date().toISOString();
  if (vista !== arcaVista || ctl !== arcaCtl) return;
  arcaReclasificar();
}

// Foto del control al momento de subirlo. Devuelve la fila guardada o null
async function _arcaGuardar(ctl, previo) {
  const usuario = USUARIO?.usuario || null;
  const fila = {
    firma: ctl.firma, periodo_desde: ctl.periodo.desde, periodo_hasta: ctl.periodo.hasta, archivo_nombre: ctl.archivo,
    ...arcaCantidades(clasificarArca(ctl.comprobantes, ctl.cargadas, ctl.ignorados)),
    detalle: { comprobantes: ctl.comprobantes },
    actualizado_at: new Date().toISOString(), actualizado_por: usuario,
  };
  const r = previo
    ? await sb('PATCH', 'arca_controles', fila, `?id=eq.${previo.id}`)
    : await sb('POST', 'arca_controles', { ...fila, creado_por: usuario });
  return r?.[0] || null;
}

function arcaReclasificar() {
  arcaCtl.res = clasificarArca(arcaCtl.comprobantes, arcaCtl.cargadas, arcaCtl.ignorados);
  arcaCtl.ignorando = null;
  arcaMostrarResultado();
}

// ── Resultado ───────────────────────────────────────────────────────────────

const ARCA_TABS = [['faltan', 'Faltan'], ['coinciden', 'Coinciden'], ['noEnArca', 'No están en ARCA'], ['ignoradas', 'No corresponde'], ['notas', 'Notas']];

function arcaTab(tab) { arcaCtl.tab = tab; arcaCtl.ignorando = null; arcaMostrarResultado(); }

function _arcaAcciones(c, i) {
  const tab = arcaCtl.tab;
  if (tab === 'faltan' && arcaCtl.ignorando === i) {
    return `<div class="arca-motivo">
      <select id="arca-motivo" aria-label="Motivo" onchange="document.getElementById('arca-motivo-otro').hidden = this.value !== 'Otro'">${ARCA_MOTIVOS.map(m => `<option>${m}</option>`).join('')}</select>
      <input type="text" id="arca-motivo-otro" placeholder="¿Cuál?" hidden>
      <button class="arca-btn principal" onclick="arcaIgnorar(${i})">Confirmar</button>
      <button class="arca-btn" onclick="arcaTab('faltan')">Cancelar</button></div>`;
  }
  if (tab === 'faltan') {
    return `<button class="arca-btn principal" onclick="arcaCargar(${i})">Cargar</button>
      <button class="arca-btn" onclick="arcaSinDocumento([${i}])">Sin documento</button>
      <button class="arca-btn" onclick="arcaCtl.ignorando=${i}; arcaMostrarResultado()">No corresponde</button>`;
  }
  if (tab === 'coinciden' && c.cargada.sinDocId) return htmlSinDocumento(c.cargada.sinDocId);
  if (tab === 'ignoradas') return `<button class="arca-btn" onclick="arcaIncluir(${i})">Volver a incluir</button>`;
  return '';
}

function _arcaFila(x, i) {
  const cargadaSola = arcaCtl.tab === 'noEnArca';
  const proveedor = cargadaSola ? x.proveedor : x.denominacion;
  const numero = cargadaSola ? (x.numeroTxt || 'sin número') : numeroCbteArca(x);
  let nota = '';
  if (arcaCtl.tab === 'coinciden' && x.difiere) nota = `Cargado por ${_arcaPesos(x.cargada.total)}: el total no coincide`;
  if (arcaCtl.tab === 'notas') nota = 'Se controla a mano';
  if (arcaCtl.tab === 'ignoradas') {
    const m = arcaCtl.ignorados.find(g => `${g.cuit_emisor}|${g.tipo_cbte}|${g.punto_venta}|${g.numero}` === claveArca(x))?.motivo;
    nota = m ? 'Motivo: ' + _arcaTxt(m) : '';
  }
  let tilde = '';
  if (arcaCtl.tab === 'faltan') {
    if (arcaCtl.revisar?.has(claveArca(x))) nota = 'Usá Cargar para revisarlo';
    tilde = `<label class="arca-tilde"><input type="checkbox" data-i="${i}" aria-label="Seleccionar"${arcaCtl.tildados?.has(claveArca(x)) ? ' checked' : ''} onchange="arcaTildar(${i}, this.checked)"></label>`;
  }
  return `<div class="arca-fila">
    <span class="f">${fmtFecha(x.fecha)}</span>
    <span class="p">${tilde}${_arcaTxt(proveedor)}${nota ? `<small>${nota}</small>` : ''}</span>
    <span class="t">${cargadaSola ? 'Cargada en la app' : _arcaTxt(x.tipoNombre)}</span>
    <span class="n">${_arcaTxt(numero)}</span>
    <span class="m">${_arcaPesos(x.total)}</span>
    <span class="a">${_arcaAcciones(x, i)}</span>
  </div>`;
}

function arcaMostrarResultado() {
  const { res, tab, firma, periodo } = arcaCtl;
  const subido = new Date(arcaCtl.subido);
  const tarjeta = (cls, titulo, n) => `<div class="arca-card ${cls}"><span>${titulo}</span><strong>${n}</strong></div>`;
  const filas = res[tab];
  _arcaCaja(`
    <div class="arca-cab">
      <div><h3>Control con ARCA</h3>
        <p>${_arcaTxt(firma)} · ${_arcaPeriodoTxt(periodo)} · archivo subido ${fmtFecha(subido.toLocaleDateString('sv'))} a las ${subido.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}</p></div>
      <button class="arca-x" aria-label="Cerrar" onclick="cerrarControlArca()">×</button>
    </div>
    <div class="arca-acciones">
      <button class="arca-btn" onclick="arcaHistorial()">← Volver al historial</button>
      <button class="arca-btn" onclick="arcaVentanaSubida({ firma: arcaCtl.firma, ...arcaCtl.periodo })">Reemplazar Excel</button>
    </div>
    <div class="arca-cards">
      ${tarjeta('', 'En ARCA', res.enArca)}${tarjeta('verde', 'Ya cargadas', res.coinciden.length)}
      ${tarjeta('rojo', 'Faltan cargar', res.faltan.length)}${tarjeta('ambar', 'No están en ARCA', res.noEnArca.length)}
    </div>
    <div class="arca-tabs">${ARCA_TABS.map(([k, t]) => `<button data-tab="${k}" class="${k === tab ? 'activa' : ''}" onclick="arcaTab('${k}')">${t} (${res[k].length})</button>`).join('')}</div>
    ${tab === 'faltan' && filas.length ? _arcaBarraSeleccion() : ''}
    <div class="arca-lista">${filas.length ? filas.map(_arcaFila).join('') : '<p class="arca-vacio">No hay comprobantes en esta lista.</p>'}</div>`, true);
}

// ── Sin documento ───────────────────────────────────────────────────────────

const _arcaTildadas = () => arcaCtl.res.faltan.map((c, i) => (arcaCtl.tildados?.has(claveArca(c)) ? i : -1)).filter(i => i >= 0);

function _arcaBarraSeleccion() {
  const n = _arcaTildadas().length;
  return `<div class="arca-barra-sel">
    <label><input type="checkbox" id="arca-todas"${n === arcaCtl.res.faltan.length ? ' checked' : ''} onchange="arcaTildarTodas(this.checked)">Tildar todas</label>
    <button class="arca-btn principal" id="arca-cargar-sel"${n ? '' : ' hidden'} onclick="arcaSinDocumento(_arcaTildadas())">Cargar ${n} sin documento</button></div>`;
}

// Se actualiza en el lugar para no perder el desplazamiento de la lista
function _arcaPintarSeleccion() {
  const n = _arcaTildadas().length;
  const btn = document.getElementById('arca-cargar-sel');
  if (btn) { btn.hidden = !n; btn.textContent = `Cargar ${n} sin documento`; }
  const todas = document.getElementById('arca-todas');
  if (todas) todas.checked = n === arcaCtl.res.faltan.length;
}

function arcaTildar(i, si) {
  const clave = claveArca(arcaCtl.res.faltan[i]);
  (arcaCtl.tildados ||= new Set())[si ? 'add' : 'delete'](clave);
  _arcaPintarSeleccion();
}

function arcaTildarTodas(si) {
  arcaCtl.tildados = new Set(si ? arcaCtl.res.faltan.map(claveArca) : []);
  document.querySelectorAll('.arca-tilde input').forEach(x => { x.checked = si; });
  _arcaPintarSeleccion();
}

let arcaPorCargar = []; // comprobantes del cuadro "Sin documento" abierto

function arcaSinDocumento(indices) {
  const elegidos = indices.map(i => arcaCtl.res.faltan[i]).filter(Boolean);
  arcaPorCargar = elegidos.filter(itemsSinDocumento);
  const malos = elegidos.filter(c => !itemsSinDocumento(c));
  if (malos.length) {
    arcaCtl.revisar = new Set([...(arcaCtl.revisar || []), ...malos.map(claveArca)]);
    arcaMostrarResultado();
    toast(`${malos.length === 1 ? '1 comprobante no cierra' : malos.length + ' comprobantes no cierran'} con el total de ARCA. Usá Cargar para revisarlo`, 'var(--tierra)');
  }
  if (!arcaPorCargar.length) return;
  const campos = document.getElementById('bol-campo').innerHTML;
  const lineas = arcaPorCargar.map((c, i) => {
    const rubro = rubroSugerido(c, arcaCtl.boletas);
    const pago = pagoPorDefecto(c);
    const impuestos = impuestosNoDiscriminados(c);
    return `<div class="arca-sd">
      <span class="quien"><strong>${_arcaTxt(c.denominacion)}</strong><br>${fmtFecha(c.fecha)} · ${numeroCbteArca(c)} · <strong>${_arcaPesos(c.total)}</strong>${impuestos ? `<br>Incluye ${_arcaPesos(impuestos)} de impuestos no discriminados` : ''}</span>
      <select class="sd-rubro" aria-label="Rubro" onchange="arcaSdRevisar()"><option value="">— Elegir rubro —</option>${rubroOptions(rubro)}</select>
      <select class="sd-pago" aria-label="Pago"><option${pago === 'Paga' ? ' selected' : ''}>Paga</option><option${pago === 'Impaga' ? ' selected' : ''}>Impaga</option></select>
      <select class="sd-campo" aria-label="Campo">${campos}</select></div>`;
  }).join('');
  document.getElementById('arca-sindoc')?.remove();
  document.body.insertAdjacentHTML('beforeend', `<div id="arca-sindoc"><div class="arca-caja" role="dialog" aria-label="Cargar sin documento" style="width:720px">
    <div class="arca-cab"><div><h3>Cargar sin documento</h3><p>Se cargan con los datos de ARCA y quedan marcadas "Sin documento".</p></div></div>
    ${lineas}
    <div class="arca-acciones" style="justify-content:flex-end">
      <button class="arca-btn" onclick="arcaSdCerrar()">Cancelar</button>
      <button class="arca-btn principal" id="sd-guardar" onclick="arcaSdGuardar()">Guardar</button></div></div></div>`);
  // General (todos) si existe: el gasto de un tique no suele ser de un campo
  document.querySelectorAll('.sd-campo').forEach(s => { const g = [...s.options].find(o => o.text.startsWith('General')); if (g) s.value = g.value; });
  arcaSdRevisar();
}

function arcaSdRevisar() {
  document.getElementById('sd-guardar').disabled = [...document.querySelectorAll('.sd-rubro')].some(s => !s.value);
}

function arcaSdCerrar() { document.getElementById('arca-sindoc')?.remove(); }

async function arcaSdGuardar() {
  const btn = document.getElementById('sd-guardar');
  btn.disabled = true;
  btn.textContent = 'Guardando…';
  const lineas = [...document.querySelectorAll('#arca-sindoc .arca-sd')];
  const firma = arcaCtl.firma;
  let ok = 0;
  for (const [i, c] of arcaPorCargar.entries()) {
    const v = cls => lineas[i].querySelector(cls).value;
    const { cab, items } = boletaSinDocumento(c, { firma, rubro: v('.sd-rubro'), pago: v('.sd-pago'), campo: v('.sd-campo') });
    // Todos los ítems en un solo pedido: el comprobante entra entero o no entra
    if (await sb('POST', 'boletas', filasBoleta(cab, items, null, { sin_documento: true, origen: 'arca' }))) ok++;
  }
  arcaSdCerrar();
  const errores = arcaPorCargar.length - ok;
  if (errores) toast(`❌ ${ok} cargados sin documento, ${errores} no se pudieron guardar`, 'var(--rojo)');
  else toast(`${ok} ${ok === 1 ? 'comprobante cargado' : 'comprobantes cargados'} sin documento`);
  arcaCtl.tildados = new Set();
  cargarBoletas();
  await arcaRefrescar();
}

// ── No corresponde ──────────────────────────────────────────────────────────

async function arcaIgnorar(i) {
  const c = arcaCtl.res.faltan[i];
  if (!c) return;
  let motivo = document.getElementById('arca-motivo').value;
  if (motivo === 'Otro') motivo = document.getElementById('arca-motivo-otro').value.trim() || 'Otro';
  const fila = {
    firma: arcaCtl.firma, cuit_emisor: c.cuit, tipo_cbte: c.tipoCod, punto_venta: c.pv, numero: c.numero,
    motivo, fecha: c.fecha, total: c.total, denominacion: c.denominacion, creado_por: USUARIO?.usuario || null,
  };
  let r = await sb('POST', 'arca_ignorados', fila);
  if (!r) {
    // Puede que ya estuviera anotado (clave única): se vuelve a leer antes de dar error
    const actuales = await sb('GET', 'arca_ignorados', '', `?firma=eq.${encodeURIComponent(arcaCtl.firma)}`);
    const ya = actuales?.find(g => `${g.cuit_emisor}|${g.tipo_cbte}|${g.punto_venta}|${g.numero}` === claveArca(c));
    if (!ya) { toast('❌ No se pudo guardar', 'var(--rojo)'); return; }
    r = [ya];
  }
  arcaCtl.ignorados.push(r[0] || fila);
  arcaReclasificar();
  toast('Quedó como "No corresponde"');
}

async function arcaIncluir(i) {
  const c = arcaCtl.res.ignoradas[i];
  if (!c) return;
  const q = `?firma=eq.${encodeURIComponent(arcaCtl.firma)}&cuit_emisor=eq.${c.cuit}&tipo_cbte=eq.${c.tipoCod}&punto_venta=eq.${c.pv}&numero=eq.${c.numero}`;
  if (!await sb('DELETE', 'arca_ignorados', null, q)) { toast('❌ No se pudo volver a incluir', 'var(--rojo)'); return; }
  arcaCtl.ignorados = arcaCtl.ignorados.filter(g => `${g.cuit_emisor}|${g.tipo_cbte}|${g.punto_venta}|${g.numero}` !== claveArca(c));
  arcaReclasificar();
}

// ── Cargar ──────────────────────────────────────────────────────────────────

function arcaCargar(i) {
  const c = arcaCtl.res.faltan[i];
  if (!c) return;
  cerrarControlArca();
  const poner = (id, v) => { document.getElementById(id).value = v; };
  poner('bol-fecha', c.fecha);
  poner('bol-num', numeroCbteArca(c));
  poner('bol-firma', arcaCtl.firma);
  poner('bol-prov', c.denominacion);
  poner('bol-cuit', cuitConGuiones(c.cuit));
  poner('bol-vto', '');
  poner('bol-tc', c.tipoCambio || '');
  poner('bol-campania', '');
  poner('bol-pago', 'Impaga');
  poner('bol-archivo', '');
  bolArchivoActual = null;
  document.getElementById('bol-preview').style.display = 'none';
  document.getElementById('bol-result').style.display = 'none';
  document.getElementById('bol-status').textContent = '';

  const items = itemsDesdeArca(c);
  document.getElementById('bol-items').innerHTML = '';
  items.forEach(it => agregarItemBoleta(it));

  const suma = items.reduce((a, it) => a + it.total, 0);
  const aviso = Math.abs(suma - c.total) > 0.05
    ? `<div class="arca-alerta">⚠ Los ítems suman ${_arcaPesos(suma)} y ARCA informa ${_arcaPesos(c.total)}. Revisalos antes de guardar.</div>` : '';
  const form = document.getElementById('form-boleta');
  arcaQuitarBarra();
  form.insertAdjacentHTML('afterbegin', `<div id="arca-barra">
    <span>Cargando desde ARCA: <strong>${_arcaTxt(c.denominacion)}</strong> · ${_arcaPesos(c.total)}. Completá rubro y destino.</span>
    <button type="button" class="arca-btn" onclick="arcaVolver()">← Volver al control</button>${aviso}</div>`);
  form.style.display = '';
  arcaPendiente = true;
  form.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function arcaQuitarBarra() {
  document.getElementById('arca-barra')?.remove();
  arcaPendiente = false;
}

function arcaVolver() {
  arcaQuitarBarra();
  document.getElementById('form-boleta').style.display = 'none';
  document.getElementById('bol-items').innerHTML = '';
  arcaMostrarResultado();
}

// La llama guardarBoleta() cuando la factura quedó guardada
async function arcaDespuesDeGuardar() {
  if (!arcaPendiente) return;
  arcaQuitarBarra();
  await arcaRefrescar();
}

async function arcaRefrescar() {
  const datos = await _arcaConsultar();
  if (!datos) { toast('Guardado, pero no se pudo actualizar el control', 'var(--tierra)'); return; }
  Object.assign(arcaCtl, datos);
  arcaReclasificar();
}
