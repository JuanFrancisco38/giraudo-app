// extractos.js — Extractos bancarios: guardar el documento de cada cuenta y período, y descargarlo.
// No se lee ni se interpreta el archivo. La lógica de períodos está en extractos_calc.js.

const EXT_JSZIP_URL = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';
const EXT_TIPOS = ['pdf', 'png', 'jpg', 'jpeg', 'xlsx', 'xls', 'csv'];
const EXT_MAX_MB = 25;
const EXT_TITULARES = ['Giraudo SH', 'Francisco J. Giraudo', 'Otro'];
const EXT_FRECUENCIAS = { 1: 'Mes', 2: '2 meses', 3: '3 meses', 6: '6 meses', 12: '12 meses' };

let _extCuentas = [], _extExtractos = [];
let _extAnio = '';
let _extFaltantesAbierto = false;

// ── Carga ────────────────────────────────────────────────────────────────────

// Al entrar a la sección: siempre en el año actual
function cargarExtractos() {
  _extAnio = anioActual();
  _extFaltantesAbierto = false;
  return _extRecargar();
}

async function _extRecargar() {
  const [cuentas, extractos] = await Promise.all([
    sbTodo('cuentas_bancarias', '?order=banco,descripcion'),
    sbTodo('extractos_bancarios', '?order=periodo_desde'),
  ]);
  if (!cuentas || !extractos) {
    document.getElementById('ext-grilla').innerHTML = '<div class="empty-state"><h3>No se pudieron cargar los extractos</h3><p>Revisá la conexión y volvé a entrar a la sección.</p></div>';
    toast('No se pudieron cargar los extractos', 'var(--rojo)');
    return false;
  }
  _extCuentas = cuentas;
  _extExtractos = extractos;
  _extRender();
  return true;
}

const _extCuenta = id => _extCuentas.find(c => c.id === id);
const _extNombreCuenta = c => [c.banco, c.descripcion].filter(Boolean).join(' · ');
const _extNombreLargo = c => [c.banco, c.descripcion, c.titular, c.ultimos_digitos && '…' + c.ultimos_digitos].filter(Boolean).join(' · ');

// ── Pantalla ─────────────────────────────────────────────────────────────────

function extElegirAnio(anio) {
  _extAnio = anio;
  _extRender();
}

function _extRender() {
  _extRenderAnios();
  _extRenderFaltantes();
  _extRenderGrilla();
}

function _extRenderAnios() {
  document.getElementById('ext-anios').innerHTML = aniosExtractos(_extCuentas, _extExtractos, new Date()).map(anio => {
    const { cargados, total } = cargadosDelAnio(_extCuentas, _extExtractos, anio);
    const activa = anio === _extAnio;
    return `<button type="button" class="anio-card${activa ? ' activa' : ''}" aria-pressed="${activa}" onclick="extElegirAnio('${anio}')">
      <strong>${anio}</strong><small>${cargados} de ${total} cargados</small></button>`;
  }).join('');
}

function _extRenderFaltantes() {
  const cont = document.getElementById('ext-faltantes');
  const lista = faltantesDelAnio(_extCuentas, _extExtractos, _extAnio, new Date());
  if (!lista.length) { cont.innerHTML = ''; return; }
  const uno = lista.length === 1;
  cont.innerHTML = `<details class="ext-faltantes" ${_extFaltantesAbierto ? 'open' : ''} ontoggle="_extFaltantesAbierto=this.open">
    <summary>⚠️ Falta${uno ? '' : 'n'} ${lista.length} extracto${uno ? '' : 's'} de períodos ya cerrados</summary>
    ${lista.map(({ cuenta, periodo }) => `<button type="button" onclick="extAbrirSubida('${cuenta.id}','${periodo.periodo_desde}','${periodo.periodo_hasta}')">${_esc(_extNombreCuenta(cuenta))} · ${etiquetaPeriodo(periodo)}</button>`).join('')}
  </details>`;
}

function _extRenderGrilla() {
  const cont = document.getElementById('ext-grilla');
  if (!_extCuentas.length) {
    cont.innerHTML = '<div class="empty-state"><div class="icon">🏛️</div><h3>Sin cuentas bancarias</h3><p style="margin-bottom:12px">Cargá primero las cuentas para poder guardar sus extractos.</p><button class="btn btn-primary" onclick="extEditarCuenta()">+ Nueva cuenta</button></div>';
    return;
  }
  const cierres = agruparPorMesDeCierre(_extExtractos, _extAnio);
  const filas = filasDelAnio(_extCuentas, _extExtractos, _extAnio);
  const encabezado = EXT_MESES.map((m, i) => `<div class="ext-mes" style="grid-column:${i + 2}">${m}
    ${cierres[i + 1] ? `<button type="button" class="ext-zip" title="Descargar los extractos que terminan en ${m} ${_extAnio}" onclick="extDescargarZip(${i + 1})">ZIP</button>` : ''}</div>`).join('');
  cont.innerHTML = `<div class="ext-scroll"><div class="ext-grilla">
    <div class="ext-fila ext-encabezado"><div class="ext-cuenta">Cuenta</div>${encabezado}</div>
    ${filas.map(f => `<div class="ext-fila">
      <div class="ext-cuenta"><strong>${_esc(f.cuenta.banco)}</strong>
        ${f.cuenta.descripcion ? `<span>${_esc(f.cuenta.descripcion)}</span>` : ''}
        <span class="ext-suave">${_esc(f.cuenta.titular)}${f.cuenta.ultimos_digitos ? ' · …' + _esc(f.cuenta.ultimos_digitos) : ''}</span>
        ${f.cuenta.activa ? '' : '<span class="ext-suave">(inactiva)</span>'}</div>
      ${f.celdas.map(c => _extCelda(f.cuenta, c.periodo, c.extracto)).join('')}
    </div>
    ${f.otros.length ? `<div class="ext-fila"><div class="ext-cuenta ext-suave">Otros extractos de esta cuenta</div>${f.otros.map(e => _extCelda(f.cuenta, e, e)).join('')}</div>` : ''}`).join('')
      || '<div class="empty-state"><h3>Sin cuentas activas</h3></div>'}
  </div></div>`;
}

function _extCelda(cuenta, periodo, extracto) {
  const estado = estadoPeriodo(periodo, extracto, new Date());
  const { desde, ocupa, vieneDeAntes, continua } = columnasDeCelda(periodo, _extAnio);
  const pos = `style="grid-column:${desde + 1} / span ${ocupa}"`;
  const etiqueta = etiquetaPeriodo(periodo);
  const antes = vieneDeAntes ? '<span class="ext-flecha antes" title="Empieza el año anterior">◀</span>' : '';
  const sigue = continua ? '<span class="ext-flecha sigue" title="Sigue el año próximo">▶</span>' : '';
  const clase = `ext-celda ${estado}${vieneDeAntes ? ' viene' : ''}${continua ? ' continua' : ''}`;
  if (estado === 'cargado') {
    const nombre = extracto.nombre_archivo || 'archivo';
    const boton = (fn, icono, texto) => `<button type="button" title="${texto}" aria-label="${texto} ${etiqueta}" onclick="${fn}('${extracto.id}')">${icono}</button>`;
    return `<div class="${clase}" ${pos}>${antes}
      <span class="ext-nombre" title="${_esc([nombre, etiqueta, extracto.observaciones].filter(Boolean).join(' — '))}">📄 ${_esc(nombre)}</span>
      <span class="ext-acciones">${boton('extDescargar', '⬇', 'Descargar')}${boton('extReemplazar', '🔄', 'Reemplazar')}${boton('extBorrar', '🗑', 'Borrar')}</span>${sigue}</div>`;
  }
  if (estado === 'futuro') return `<div class="${clase}" ${pos} title="${etiqueta}">${antes}${sigue}</div>`;
  const texto = estado === 'falta' ? 'Falta' : 'En curso';
  return `<button type="button" class="${clase}" ${pos} title="Subir extracto ${etiqueta}" aria-label="${texto}: subir extracto ${etiqueta}"
    onclick="extAbrirSubida('${cuenta.id}','${periodo.periodo_desde}','${periodo.periodo_hasta}')">${antes}${texto}${sigue}</button>`;
}

// ── Modales ──────────────────────────────────────────────────────────────────

const _extVal = id => document.getElementById(id).value.trim();
function _extMostrarModal(id, ver = true) { document.getElementById(id).style.display = ver ? 'flex' : 'none'; }
function extCerrarModal(id) { _extMostrarModal(id, false); }

// ── Cuentas bancarias ────────────────────────────────────────────────────────

function extAbrirCuentas() {
  document.getElementById('ext-cuentas-titulo').textContent = 'Cuentas bancarias';
  const orden = [..._extCuentas].sort((a, b) => b.activa - a.activa);
  document.getElementById('ext-cuentas-cuerpo').innerHTML = `
    <button class="btn btn-primary" onclick="extEditarCuenta()">+ Nueva cuenta</button>
    ${orden.map(c => `<div class="ext-item${c.activa ? '' : ' inactiva'}">
      <div><strong>${_esc(_extNombreCuenta(c))}</strong>${c.activa ? '' : ' (inactiva)'}
        <div class="ext-suave">${_esc(c.titular)}${c.ultimos_digitos ? ' · …' + _esc(c.ultimos_digitos) : ''} · cada ${EXT_FRECUENCIAS[c.meses_por_extracto].toLowerCase()}</div></div>
      <div class="ext-item-botones">
        <button class="btn-sm" onclick="extEditarCuenta('${c.id}')">Editar</button>
        <button class="btn-sm" onclick="extActivarCuenta('${c.id}')">${c.activa ? 'Desactivar' : 'Activar'}</button>
        <button class="btn-sm btn-danger" onclick="extBorrarCuenta('${c.id}')">Borrar</button>
      </div></div>`).join('') || '<p class="ext-suave">Todavía no hay cuentas cargadas.</p>'}`;
  _extMostrarModal('ext-modal-cuentas');
}

function extEditarCuenta(id) {
  const c = _extCuenta(id) || { titular: EXT_TITULARES[0], meses_por_extracto: 1, mes_inicio: 1 };
  const op = (valor, texto, elegido) => `<option value="${valor}"${String(valor) === String(elegido) ? ' selected' : ''}>${texto}</option>`;
  document.getElementById('ext-cuentas-titulo').textContent = id ? 'Editar cuenta' : 'Nueva cuenta';
  document.getElementById('ext-cuentas-cuerpo').innerHTML = `
    <div class="form-group"><label for="extc-banco">Banco *</label><input id="extc-banco" value="${_esc(c.banco)}"></div>
    <div class="form-group"><label for="extc-desc">Descripción</label><input id="extc-desc" placeholder="Cta. Cte. pesos" value="${_esc(c.descripcion)}"></div>
    <div class="form-group"><label for="extc-titular">Titular *</label><select id="extc-titular">${EXT_TITULARES.map(t => op(t, t, c.titular)).join('')}</select></div>
    <div class="form-group"><label for="extc-digitos">Últimos dígitos</label><input id="extc-digitos" value="${_esc(c.ultimos_digitos)}"></div>
    <div class="form-group"><label for="extc-meses">Se emite cada *</label><select id="extc-meses" onchange="extFrecuenciaCambio()">${Object.entries(EXT_FRECUENCIAS).map(([n, t]) => op(n, t, c.meses_por_extracto)).join('')}</select></div>
    <div class="form-group" id="extc-inicio-grupo"><label for="extc-inicio">El primer período del año empieza en *</label><select id="extc-inicio">${EXT_MESES.map((m, i) => op(i + 1, m, c.mes_inicio)).join('')}</select></div>
    <div class="form-group"><label for="extc-obs">Observaciones</label><textarea id="extc-obs">${_esc(c.observaciones)}</textarea></div>
    <div class="ext-pie"><button class="btn btn-secondary" onclick="extAbrirCuentas()">Volver</button>
      <button class="btn btn-primary" id="extc-guardar" onclick="extGuardarCuenta('${id || ''}')">Guardar</button></div>`;
  extFrecuenciaCambio();
  _extMostrarModal('ext-modal-cuentas');
}

function extFrecuenciaCambio() {
  document.getElementById('extc-inicio-grupo').style.display = _extVal('extc-meses') === '1' ? 'none' : '';
}

async function extGuardarCuenta(id) {
  const meses = Number(_extVal('extc-meses'));
  const data = {
    banco: _extVal('extc-banco'),
    descripcion: _extVal('extc-desc') || null,
    titular: _extVal('extc-titular'),
    ultimos_digitos: _extVal('extc-digitos') || null,
    meses_por_extracto: meses,
    mes_inicio: meses === 1 ? 1 : Number(_extVal('extc-inicio')),
    observaciones: _extVal('extc-obs') || null,
  };
  if (!data.banco) { toast('Completá el banco', 'var(--tierra)'); return; }
  const antes = _extCuenta(id);
  const cambiaPeriodos = antes && (antes.meses_por_extracto !== meses || (meses !== 1 && antes.mes_inicio !== data.mes_inicio));
  if (cambiaPeriodos && _extExtractos.some(e => e.cuenta_id === id)
    && !confirm('Esta cuenta ya tiene extractos cargados. No se tocan: los que no coincidan con los períodos nuevos van a aparecer en "Otros extractos de esta cuenta". ¿Guardar el cambio?')) return;
  const btn = document.getElementById('extc-guardar');
  btn.disabled = true;
  const r = id
    ? await sb('PATCH', 'cuentas_bancarias', data, `?id=eq.${id}`)
    : await sb('POST', 'cuentas_bancarias', { ...data, creado_por: USUARIO.usuario });
  btn.disabled = false;
  if (!r || !r.length) { toast('No se pudo guardar la cuenta', 'var(--rojo)'); return; }
  toast('Cuenta guardada', 'var(--verde)');
  if (await _extRecargar()) extAbrirCuentas();
}

async function extActivarCuenta(id) {
  const activa = !_extCuenta(id).activa;
  const r = await sb('PATCH', 'cuentas_bancarias', { activa }, `?id=eq.${id}`);
  if (!r || !r.length) { toast('No se pudo guardar el cambio', 'var(--rojo)'); return; }
  toast(activa ? 'Cuenta activada' : 'Cuenta desactivada', 'var(--verde)');
  if (await _extRecargar()) extAbrirCuentas();
}

async function extBorrarCuenta(id) {
  if (_extExtractos.some(e => e.cuenta_id === id)) { toast('Tiene extractos: desactivala', 'var(--tierra)'); return; }
  if (!confirm(`¿Borrar la cuenta "${_extNombreCuenta(_extCuenta(id))}"?`)) return;
  if (!await sb('DELETE', 'cuentas_bancarias', null, `?id=eq.${id}`)) { toast('No se pudo borrar la cuenta', 'var(--rojo)'); return; }
  toast('Cuenta borrada', 'var(--verde)');
  if (await _extRecargar()) extAbrirCuentas();
}

// ── Subir y reemplazar ───────────────────────────────────────────────────────

// Con cuenta y período, ya vienen elegidos (desde una celda o desde la lista de faltantes)
function extAbrirSubida(cuentaId = '', desde = '', hasta = '') {
  const cuentas = _extCuentas.filter(c => c.activa || c.id === cuentaId);
  if (!cuentas.length) { toast('Cargá primero una cuenta bancaria', 'var(--tierra)'); extAbrirCuentas(); return; }
  const elegida = cuentaId || (cuentas.length === 1 ? cuentas[0].id : '');
  document.getElementById('exts-cuenta').innerHTML = (elegida ? '' : '<option value="">Elegí la cuenta…</option>')
    + cuentas.map(c => `<option value="${c.id}"${c.id === elegida ? ' selected' : ''}>${_esc(_extNombreLargo(c))}</option>`).join('');
  document.getElementById('exts-archivo').value = '';
  document.getElementById('exts-obs').value = '';
  extCargarPeriodos(desde && { periodo_desde: desde, periodo_hasta: hasta });
  _extMostrarModal('ext-modal-subir');
}

function extReemplazar(id) {
  const e = _extExtractos.find(x => x.id === id);
  extAbrirSubida(e.cuenta_id, e.periodo_desde, e.periodo_hasta);
  document.getElementById('exts-obs').value = e.observaciones || '';
}

function extCargarPeriodos(elegido) {
  const cuenta = _extCuenta(_extVal('exts-cuenta'));
  const periodos = cuenta ? periodosDeCuenta(cuenta, _extAnio) : [];
  // Un extracto de "Otros" no está entre los períodos actuales de la cuenta
  if (elegido && !periodos.some(p => mismoPeriodo(p, elegido))) periodos.unshift(elegido);
  document.getElementById('exts-periodo').innerHTML = '<option value="">Elegí el período…</option>' + periodos.map(p => {
    const extracto = _extExtractos.find(e => e.cuenta_id === cuenta.id && mismoPeriodo(e, p));
    const futuro = estadoPeriodo(p, extracto, new Date()) === 'futuro';
    return `<option value="${p.periodo_desde}|${p.periodo_hasta}"${elegido && mismoPeriodo(p, elegido) ? ' selected' : ''}${futuro ? ' disabled' : ''}>${etiquetaPeriodo(p)}${extracto ? ' (ya cargado)' : ''}</option>`;
  }).join('');
}

async function extGuardarExtracto() {
  const cuentaId = _extVal('exts-cuenta');
  const [periodo_desde, periodo_hasta] = _extVal('exts-periodo').split('|');
  const file = document.getElementById('exts-archivo').files[0];
  if (!cuentaId || !periodo_desde) { toast('Elegí la cuenta y el período', 'var(--tierra)'); return; }
  if (!file) { toast('Elegí el archivo', 'var(--tierra)'); return; }
  if (!EXT_TIPOS.includes(extensionDe(file.name))) { toast('Tipo de archivo no permitido: tiene que ser PDF, imagen (png/jpg), Excel o CSV', 'var(--rojo)'); return; }
  if (file.size > EXT_MAX_MB * 1024 * 1024) { toast(`El archivo pesa ${(file.size / 1048576).toFixed(1)} MB: el máximo es ${EXT_MAX_MB} MB`, 'var(--rojo)'); return; }

  const btn = document.getElementById('exts-guardar');
  btn.disabled = true;
  btn.textContent = 'Subiendo…';
  try {
    await _extGuardar({ cuenta_id: cuentaId, periodo_desde, periodo_hasta }, file);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Guardar';
  }
}

async function _extGuardar(clave, file) {
  // Se consulta la base y no lo que hay en pantalla: pudo cargarse desde otro dispositivo
  const enBase = await sb('GET', 'extractos_bancarios', null, `?cuenta_id=eq.${clave.cuenta_id}&periodo_desde=eq.${clave.periodo_desde}`);
  if (!enBase) { toast('No se pudo consultar la base. Probá de nuevo', 'var(--rojo)'); return; }
  const previo = extractoExistente(enBase, clave.cuenta_id, clave.periodo_desde);
  if (previo && !confirm(mismoPeriodo(previo, clave)
    ? 'Ya hay un extracto de ese período. ¿Reemplazarlo?'
    : `Ya hay un extracto que empieza en la misma fecha (${etiquetaPeriodo(previo)}). ¿Reemplazarlo por el de ${etiquetaPeriodo(clave)}?`)) return;

  const url = await subirArchivo(file, 'extractos/' + clave.cuenta_id).catch(() => null);
  if (!url) { toast('No se pudo subir el archivo', 'var(--rojo)'); return; }
  const data = {
    ...clave,
    archivo_url: url,
    nombre_archivo: file.name,
    observaciones: _extVal('exts-obs') || null,
    subido_por: USUARIO.usuario,
  };
  const r = previo
    ? await sb('PATCH', 'extractos_bancarios', data, `?id=eq.${previo.id}`)
    : await sb('POST', 'extractos_bancarios', data);
  // El archivo recién subido no se borra: si se cortó la red, el registro pudo haberse guardado igual
  if (!r || !r.length) { toast('No se pudo guardar el extracto', 'var(--rojo)'); return; }
  if (previo) _extBorrarArchivo(previo.archivo_url);
  toast(previo ? 'Extracto reemplazado' : 'Extracto guardado', 'var(--verde)');
  extCerrarModal('ext-modal-subir');
  await _extRecargar();
}

async function extBorrar(id) {
  const e = _extExtractos.find(x => x.id === id);
  if (!confirm(`¿Borrar el extracto ${etiquetaPeriodo(e)} de ${_extNombreCuenta(_extCuenta(e.cuenta_id))}? No se puede deshacer.`)) return;
  if (!await sb('DELETE', 'extractos_bancarios', null, `?id=eq.${id}`)) { toast('No se pudo borrar el extracto', 'var(--rojo)'); return; }
  _extBorrarArchivo(e.archivo_url);
  toast('Extracto borrado', 'var(--verde)');
  await _extRecargar();
}

// Si falla, queda un archivo suelto en el bucket: no es un error para el usuario
async function _extBorrarArchivo(url) {
  const path = url.split('/object/public/documentos/')[1];
  const headers = await authHeaders();
  if (!path || !headers) return;
  const r = await fetch(`${SUPABASE_URL}/storage/v1/object/documentos/${path}`, { method: 'DELETE', headers }).catch(() => null);
  if (!r || !r.ok) console.warn('Extractos: no se pudo borrar del bucket', path);
}

// ── Descargas ────────────────────────────────────────────────────────────────

async function _extBajar(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.blob();
}

function _extGuardarBlob(blob, nombre) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

// Con fetch y blob: el atributo download no anda con archivos de otro dominio
async function descargarArchivo(url, nombre) {
  try {
    _extGuardarBlob(await _extBajar(url), nombre);
  } catch (e) {
    console.error(e);
    toast('No se pudo descargar el archivo', 'var(--rojo)');
  }
}

function extDescargar(id) {
  const e = _extExtractos.find(x => x.id === id);
  return descargarArchivo(e.archivo_url, nombreArchivoExtracto(_extCuenta(e.cuenta_id), e));
}

let _extJSZip = null;
function _extCargarJSZip() {
  _extJSZip ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = EXT_JSZIP_URL;
    s.onload = () => resolve(window.JSZip);
    s.onerror = () => { _extJSZip = null; s.remove(); reject(new Error('No se pudo cargar JSZip')); };
    document.head.appendChild(s);
  });
  return _extJSZip;
}

// mes 1-12: los que terminan en ese mes. Sin mes: los que terminan en el año.
async function extDescargarZip(mes) {
  const cierres = agruparPorMesDeCierre(_extExtractos, _extAnio);
  const lista = mes ? cierres[mes] || [] : Object.values(cierres).flat();
  if (!lista.length) { toast(`No hay extractos que terminen en ${_extAnio}`, 'var(--tierra)'); return; }
  const nombreZip = `Extractos_${_extAnio}${mes ? '-' + String(mes).padStart(2, '0') : ''}.zip`;
  const items = lista.map(extracto => ({ cuenta: _extCuenta(extracto.cuenta_id), extracto }));
  toast(`Preparando ${nombreZip}…`);
  try {
    const JSZip = await _extCargarJSZip();
    const nombres = nombresParaZip(items);
    const blobs = await Promise.all(lista.map(e => _extBajar(e.archivo_url).catch(err => { console.error(e.archivo_url, err); return null; })));
    const bajados = blobs.filter(Boolean).length, faltaron = lista.length - bajados;
    if (!bajados) { toast('No se pudo descargar ningún archivo', 'var(--rojo)'); return; }
    const zip = new JSZip();
    blobs.forEach((b, i) => { if (b) zip.file(nombres[i], b); });
    _extGuardarBlob(await zip.generateAsync({ type: 'blob' }), nombreZip);
    if (faltaron) toast(`ZIP descargado, pero faltaron ${faltaron} de ${lista.length} archivos`, 'var(--rojo)');
    else toast(`${nombreZip} descargado`, 'var(--verde)');
  } catch (e) {
    console.error(e);
    toast('No se pudo armar el ZIP', 'var(--rojo)');
  }
}
