// control_arca.js — Pantalla "Control con ARCA" de Facturas recibidas (solo admin)

let arcaCtl = null;        // control en memoria: no se vuelve a pedir el Excel
let arcaPendiente = false; // hay un formulario precargado desde el control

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
  const ov = document.getElementById('arca-overlay');
  if (ov) ov.style.display = 'none';
}

function abrirControlArca() {
  if (!esAdmin()) return;
  if (arcaCtl?.res) arcaMostrarResultado();
  else arcaVentanaSubida();
}

// ── Subida ──────────────────────────────────────────────────────────────────

function arcaVentanaSubida() {
  arcaCtl = null;
  _arcaCaja(`
    <div class="arca-cab">
      <div><h3>Control con ARCA</h3><p>Subí el Excel de “Mis Comprobantes Recibidos” y te marco lo que falta cargar.</p></div>
      <button class="arca-x" aria-label="Cerrar" onclick="cerrarControlArca()">×</button>
    </div>
    <div id="arca-firma"></div>
    <label class="arca-drop" ondragover="event.preventDefault()" ondrop="event.preventDefault(); arcaLeerArchivo(event.dataTransfer.files[0])">
      <input type="file" id="arca-archivo" accept=".xlsx,.xls,.csv" hidden onchange="arcaLeerArchivo(this.files[0])">
      <span id="arca-leido"><strong>Elegí o arrastrá el archivo</strong><br><small>Excel o CSV de ARCA</small></span>
    </label>
    <button class="arca-btn principal" id="arca-comparar" disabled onclick="arcaComparar()">Comparar con lo cargado</button>`);
}

async function arcaLeerArchivo(file) {
  if (!file) return;
  arcaCtl = null;
  document.getElementById('arca-firma').innerHTML = '';
  document.getElementById('arca-comparar').disabled = true;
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
  if (datos.error) { toast(datos.error, 'var(--rojo)'); return; }
  const firma = firmaDeArca(datos.comprobantes);
  if (!firma) { toast('El archivo no es de ninguna de las dos firmas', 'var(--rojo)'); return; }

  arcaCtl = { ...firma, comprobantes: datos.comprobantes, periodo: periodoArca(datos.comprobantes), archivo: file.name,
    leido: new Date(), res: null, cargadas: [], ignorados: [], tab: 'faltan', ignorando: null };
  document.getElementById('arca-firma').innerHTML =
    `<div class="arca-ok">Firma detectada en el archivo: ${_arcaTxt(firma.firma)} (CUIT ${_arcaTxt(firma.cuit)})</div>`;
  document.getElementById('arca-leido').innerHTML =
    `<strong>${_arcaTxt(file.name)}</strong><br><small class="arca-verde">Leído: ${datos.comprobantes.length} comprobantes · ${_arcaPeriodoTxt(arcaCtl.periodo)}</small><br><small>Tocá para elegir otro archivo</small>`;
  document.getElementById('arca-comparar').disabled = false;
}

// ── Comparación ─────────────────────────────────────────────────────────────

// null = falló la consulta (no es lo mismo que "no hay nada cargado")
async function _arcaConsultar() {
  const boletas = [];
  for (let desde = 0; ; desde += 1000) {
    const pag = await sb('GET', 'boletas', '', `?select=id,fecha,proveedor,monto,observaciones&order=id&limit=1000&offset=${desde}`);
    if (!pag) return null;
    boletas.push(...pag);
    if (pag.length < 1000) break;
  }
  const ignorados = await sb('GET', 'arca_ignorados', '', `?firma=eq.${encodeURIComponent(arcaCtl.firma)}`);
  if (!ignorados) return null;
  return { cargadas: agruparCargadas(boletas, arcaCtl.firma), ignorados };
}

async function arcaComparar() {
  if (!arcaCtl) return;
  const btn = document.getElementById('arca-comparar');
  if (btn) { btn.disabled = true; btn.textContent = 'Comparando…'; }
  const datos = await _arcaConsultar();
  if (!datos) {
    toast('❌ No se pudo consultar lo cargado. Probá de nuevo', 'var(--rojo)');
    if (btn) { btn.disabled = false; btn.textContent = 'Comparar con lo cargado'; }
    return;
  }
  Object.assign(arcaCtl, datos);
  arcaReclasificar();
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
      <button class="arca-btn" onclick="arcaCtl.ignorando=${i}; arcaMostrarResultado()">No corresponde</button>`;
  }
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
  return `<div class="arca-fila">
    <span class="f">${fmtFecha(x.fecha)}</span>
    <span class="p">${_arcaTxt(proveedor)}${nota ? `<small>${nota}</small>` : ''}</span>
    <span class="t">${cargadaSola ? 'Cargada en la app' : _arcaTxt(x.tipoNombre)}</span>
    <span class="n">${_arcaTxt(numero)}</span>
    <span class="m">${_arcaPesos(x.total)}</span>
    <span class="a">${_arcaAcciones(x, i)}</span>
  </div>`;
}

function arcaMostrarResultado() {
  const { res, tab, firma, periodo, leido } = arcaCtl;
  const tarjeta = (cls, titulo, n) => `<div class="arca-card ${cls}"><span>${titulo}</span><strong>${n}</strong></div>`;
  const filas = res[tab];
  _arcaCaja(`
    <div class="arca-cab">
      <div><h3>Control con ARCA</h3>
        <p>${_arcaTxt(firma)} · ${_arcaPeriodoTxt(periodo)} · archivo leído ${fmtFecha(leido.toLocaleDateString('sv'))} a las ${leido.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}</p></div>
      <button class="arca-x" aria-label="Cerrar" onclick="cerrarControlArca()">×</button>
    </div>
    <button class="arca-btn" style="align-self:flex-start" onclick="arcaVentanaSubida()">Subir otro Excel</button>
    <div class="arca-cards">
      ${tarjeta('', 'En ARCA', res.enArca)}${tarjeta('verde', 'Ya cargadas', res.coinciden.length)}
      ${tarjeta('rojo', 'Faltan cargar', res.faltan.length)}${tarjeta('ambar', 'No están en ARCA', res.noEnArca.length)}
    </div>
    <div class="arca-tabs">${ARCA_TABS.map(([k, t]) => `<button data-tab="${k}" class="${k === tab ? 'activa' : ''}" onclick="arcaTab('${k}')">${t} (${res[k].length})</button>`).join('')}</div>
    <div class="arca-lista">${filas.length ? filas.map(_arcaFila).join('') : '<p class="arca-vacio">No hay comprobantes en esta lista.</p>'}</div>`, true);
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
  const datos = await _arcaConsultar();
  if (!datos) { toast('Factura guardada, pero no se pudo actualizar el control', 'var(--tierra)'); return; }
  Object.assign(arcaCtl, datos);
  arcaReclasificar();
}
