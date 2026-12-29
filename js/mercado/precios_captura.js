// Precios → Mercado: carga desde captura de pantalla y vista previa antes de guardar.

let _previaFilas = [];
let _previaProductos = PRECIOS_CAPTURA_PRODUCTOS;
let _previaUnidades = PRECIOS_CAPTURA_UNIDADES;
let _previaPrefijo = 'Captura';

const PRECIOS_CAPTURA_SYSTEM = `Leés capturas de pantalla con precios agropecuarios de Argentina. Devolvé SOLO este JSON, sin texto ni backticks:
{"fecha":"aaaa-mm-dd o null","fuente":"texto corto","filas":[{"texto":"categoría tal cual aparece","detalle":"rango de peso, sección (machos/hembras/vientres), mín/máx si hay","precio":0,"unidad":"$/kg | $/tn | $/cab","producto":"uno de la lista o null"}]}
Lista de productos: ${PRECIOS_CAPTURA_PRODUCTOS.join(', ')}.
Reglas: no inventes números ni infieras lo que no se ve. Si hay mínimo, máximo y promedio, "precio" es el promedio y los otros van en "detalle". Precios en pesos (si la imagen muestra pesos y dólares, usá pesos). "precio" es un número sin separador de miles. "producto" es null cuando no estés seguro. Si no ves precios, "filas" es [].`;

async function cargarPreciosDesdeImagenes(archivos) {
  const imagenes = [...archivos].filter(a => a.type.startsWith('image/'));
  if (!imagenes.length) { toast('Elegí o pegá una imagen', 'var(--tierra)'); return; }
  const btn = document.getElementById('btn-precios-captura');
  if (btn.disabled) return;
  btn.disabled = true; btn.textContent = '⏳ Leyendo...';
  const nuevas = [], errores = [];
  let descartadas = 0;
  for (const img of imagenes) {
    try {
      const json = await extraerDocIA(img, PRECIOS_CAPTURA_SYSTEM, 'Leé los precios de esta captura.', 4000);
      const r = armarFilasPrecios(json, new Date().toLocaleDateString('en-CA'));
      if (!r) throw new Error('La IA no devolvió los precios en el formato esperado');
      descartadas += r.descartadas;
      if (!r.filas.length) errores.push('No se vieron precios en la imagen');
      nuevas.push(...r.filas);
    } catch (e) {
      console.error(e);
      errores.push(/JSON/i.test(e.message) ? 'La IA no devolvió una respuesta que se pueda leer. Probá con una captura más chica o más nítida' : e.message);
    }
  }
  btn.disabled = false; btn.textContent = '📷 Cargar desde captura';
  if (errores.length) toast('❌ ' + [...new Set(errores)].join(' · '), 'var(--rojo)');
  if (!nuevas.length) return;
  // Lo que ya estaba en la vista previa se respeta, con lo que el usuario haya editado
  const anteriores = _previaPrefijo === 'Captura' ? _previaFilas : [];
  const marcadas = marcarTildadas([...anteriores, ...nuevas]).slice(anteriores.length);
  abrirPreviaPrecios([...anteriores, ...marcadas], 'Captura', descartadas);
}

function abrirPreviaPrecios(filas, prefijo, descartadas, opciones) {
  _previaFilas = filas;
  _previaPrefijo = prefijo;
  _previaProductos = opciones?.productos || PRECIOS_CAPTURA_PRODUCTOS;
  _previaUnidades = opciones?.unidades || PRECIOS_CAPTURA_UNIDADES;
  document.getElementById('precios-previa-aviso').textContent = descartadas
    ? `${descartadas} dato(s) descartado(s) por no tener un precio o una unidad válidos.` : '';
  renderPreviaPrecios();
  const caja = document.getElementById('precios-previa');
  caja.style.display = '';
  caja.scrollIntoView({ block: 'start' });
}

function renderPreviaPrecios() {
  const opciones = (lista, sel) => lista.map(o => `<option${o === sel ? ' selected' : ''}>${_esc(o)}</option>`).join('');
  document.getElementById('precios-previa-filas').innerHTML = _previaFilas.map((f, i) => `
    <tr>
      <td data-l="Guardar"><input type="checkbox" ${f.tildada ? 'checked' : ''} onchange="editarPrevia(${i},'tildada',this.checked)"></td>
      <td data-l="En la imagen"><strong>${_esc(f.texto)}</strong><div style="font-size:11px;color:var(--texto-suave)">${_esc(f.detalle)}</div></td>
      <td data-l="Precio"><input type="number" step="any" value="${f.precio}" oninput="editarPrevia(${i},'precio',this.value)"></td>
      <td data-l="Unidad"><select onchange="editarPrevia(${i},'unidad',this.value)">${opciones(_previaUnidades, f.unidad)}</select></td>
      <td data-l="Guardar como"><select onchange="editarPrevia(${i},'producto',this.value)"><option value="">No guardar</option>${opciones(_previaProductos, f.producto)}</select></td>
      <td data-l="Fecha"><input type="date" value="${f.fecha}" onchange="editarPrevia(${i},'fecha',this.value)"></td>
      <td data-l="Fuente"><input type="text" value="${_esc(f.fuente)}" oninput="editarPrevia(${i},'fuente',this.value)"></td>
    </tr>`).join('');
}

function editarPrevia(i, campo, valor) {
  const f = _previaFilas[i];
  f[campo] = valor;
  if (campo === 'producto') { f.tildada = !!valor; renderPreviaPrecios(); }
}

function cerrarPreviaPrecios() {
  _previaFilas = [];
  document.getElementById('precios-previa').style.display = 'none';
}

async function guardarPreviaPrecios() {
  const elegidas = _previaFilas.filter(f => f.tildada && f.producto);
  if (!elegidas.length) { toast('Tildá al menos una fila con "Guardar como"', 'var(--tierra)'); return; }
  const mala = elegidas.find(f => !(Number(f.precio) > 0) || !f.fecha);
  if (mala) { toast(`Revisá el precio y la fecha de ${mala.producto}`, 'var(--tierra)'); return; }
  const claves = elegidas.map(f => f.producto + ' ' + f.fecha);
  const repetidas = [...new Set(claves.filter((c, i) => claves.indexOf(c) !== i))];
  if (repetidas.length && !confirm(`Hay más de un precio tildado para: ${repetidas.join(', ')}. ¿Guardarlos igual?`)) return;

  const btn = document.getElementById('btn-precios-previa-guardar');
  btn.disabled = true;
  const guardadas = [], fallaron = [];
  for (const f of elegidas) {
    const fuente = f.fuente.trim();
    const ok = await sb('POST', 'precios', { fecha: f.fecha, producto: f.producto, precio: Number(f.precio), unidad: f.unidad,
      fuente: _previaPrefijo ? _previaPrefijo + (fuente ? ': ' + fuente : '') : fuente || 'IA web search' });
    if (ok) guardadas.push(f); else fallaron.push(f.producto);
  }
  btn.disabled = false;
  if (guardadas.length) await Promise.all([cargarUltimosPrecios(), cargarHistorialPrecios()]);
  if (fallaron.length) {
    // Lo ya guardado sale de la vista previa para no duplicarlo al reintentar
    _previaFilas = _previaFilas.filter(f => !guardadas.includes(f));
    renderPreviaPrecios();
    toast('❌ No se pudieron guardar: ' + fallaron.join(', '), 'var(--rojo)');
    return;
  }
  if (!_previaPrefijo) document.getElementById('precios-ultima-act').textContent =
    `Última actualización: ${fmtFecha(new Date().toLocaleDateString('en-CA'))} — IA web search`;
  cerrarPreviaPrecios();
  toast(`✅ ${guardadas.length} precios guardados`);
}

// Ctrl+V con la pestaña Mercado a la vista
document.addEventListener('paste', e => {
  if (!document.getElementById('section-tabla_precios')?.classList.contains('active')) return;
  if (document.getElementById('ptab-mercado').style.display === 'none') return;
  const imagenes = [...(e.clipboardData?.files || [])].filter(a => a.type.startsWith('image/'));
  if (!imagenes.length) return;
  e.preventDefault();
  cargarPreciosDesdeImagenes(imagenes);
});
