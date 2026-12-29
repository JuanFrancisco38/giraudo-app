// Precios → Mercado: carga desde captura de pantalla y vista previa antes de guardar.

let _previaFilas = [];
let _previaUnidades = PRECIOS_CAPTURA_UNIDADES;
let _previaPrefijo = 'Captura';

const preciosCapturaSystem = hoy => `Leés capturas de pantalla con precios agropecuarios de Argentina. Hoy es ${hoy}. Devolvé SOLO este JSON, sin texto ni backticks:
{"fecha":"aaaa-mm-dd o null","fuente":"texto corto","filas":[{"periodo":"actual | anterior | null","nombre":"<grupo> · <categoría y rango>","texto":"categoría tal cual aparece","detalle":"rango de peso, sección (machos/hembras/vientres), mín/máx si hay","precio":0,"unidad":"$/kg | $/tn | $/cab","producto":"uno de la lista o null"}]}
Lista de productos: ${PRECIOS_CAPTURA_PRODUCTOS.join(', ')}.
Reglas:
- Incluí TODAS las filas con precio. No inventes números ni infieras lo que no se ve.
- "fecha": si no se ve el año, usá el año de hoy. Si la captura muestra un período (ej. "Última semana 21/12 - 28/12"), es el último día del período actual, nunca del anterior.
- "periodo": si la captura trae columnas como "semana actual" y "semana anterior", devolvé una fila por cada precio, con "periodo" "actual" o "anterior" y el MISMO "nombre" en las dos. Si trae un solo precio por categoría, null.
- "fuente": el sitio o mercado según el logo, el título o la URL visibles (ej. "De Campo a Campo - Invernada"). Nunca el período: un texto como "Última semana 21/12 - 28/12" va en "detalle". Si no se ve ninguna fuente, dejala vacía.
- "nombre": estable y distinto en cada fila, con el formato "<grupo> · <categoría y rango>", ej. "Invernada · Ternero 160-180 kg", "Invernada · Novillito +300 kg", "Invernada · Ternero Holando", "Cañuelas · Novillo". El grupo es el nombre corto de la sección o mercado y va siempre. Diferenciá machos, hembras y vientres; si el sexo no sale del rango, ponelo ("Ternero macho", "Ternera"). El nombre nunca lleva la semana ni el período.
- Faena (ej. Cañuelas): si la imagen dice que el precio es por kilo vivo o a gancho (kilo de res), terminá el nombre con "(vivo)" o "(gancho)", ej. "Cañuelas · Novillo MEJ (vivo)". Si no lo dice, no lo pongas ni lo deduzcas del precio. Igual con la clase o calidad (MEJ, regular, etc.): va en el nombre solo cuando la página la muestra.
- Si hay mínimo, máximo y promedio, "precio" es el promedio y los otros van en "detalle". Precios en pesos (si la imagen muestra pesos y dólares, usá pesos). "precio" es un número sin separador de miles.
- "producto" es null cuando no estés seguro. Si no ves precios, "filas" es [].`;

async function cargarPreciosDesdeImagenes(archivos) {
  const imagenes = [...archivos].filter(a => a.type.startsWith('image/'));
  if (!imagenes.length) { toast('Elegí o pegá una imagen', 'var(--tierra)'); return; }
  const btn = document.getElementById('btn-precios-captura');
  if (btn.disabled) return;
  btn.disabled = true; btn.textContent = '⏳ Leyendo...';
  const nuevas = [], errores = [];
  let descartadas = 0, fechaDudosa = false;
  const hoy = new Date().toLocaleDateString('en-CA');
  for (const img of imagenes) {
    try {
      const json = await extraerDocIA(img, preciosCapturaSystem(hoy), 'Leé los precios de esta captura.', 4000);
      const r = armarFilasPrecios(json, hoy);
      if (!r) throw new Error('La IA no devolvió los precios en el formato esperado');
      descartadas += r.descartadas;
      fechaDudosa = fechaDudosa || r.fechaDudosa;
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
  abrirPreviaPrecios([...anteriores, ...nuevas], 'Captura', { descartadas, fechaDudosa });
}

function abrirPreviaPrecios(filas, prefijo, avisos, unidades) {
  _previaFilas = filas;
  _previaPrefijo = prefijo;
  _previaUnidades = unidades || PRECIOS_CAPTURA_UNIDADES;
  document.getElementById('precios-previa-aviso').textContent = [
    avisos?.fechaDudosa ? 'La fecha de la captura no era clara; se usó hoy.' : '',
    avisos?.descartadas ? `${avisos.descartadas} dato(s) descartado(s) por no tener un precio o una unidad válidos.` : '',
  ].filter(Boolean).join(' ');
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
      <td data-l="En la imagen"><strong>${_esc(f.texto)}</strong>${f.periodo === 'anterior' ? ' <span style="font-size:11px;color:var(--amarillo);font-weight:600">semana anterior</span>' : ''}<div style="font-size:11px;color:var(--texto-suave)">${_esc(f.detalle)}</div></td>
      <td data-l="Nombre a guardar"><input type="text" class="pp-nombre" value="${_esc(f.nombre)}" oninput="editarPrevia(${i},'nombre',this.value)"></td>
      <td data-l="Precio"><input type="number" step="any" value="${f.precio}" oninput="editarPrevia(${i},'precio',this.value)"></td>
      <td data-l="Unidad"><select onchange="editarPrevia(${i},'unidad',this.value)">${opciones(_previaUnidades, f.unidad)}</select></td>
      <td data-l="Fecha"><input type="date" value="${f.fecha}" onchange="editarPrevia(${i},'fecha',this.value)"></td>
      <td data-l="Fuente"><input type="text" class="pp-fuente" value="${_esc(f.fuente)}" oninput="editarPrevia(${i},'fuente',this.value)"></td>
      <td data-l="También usar como"><select onchange="editarPrevia(${i},'tambien',this.value)"><option value="">—</option>${opciones(PRECIOS_CAPTURA_PRODUCTOS, f.tambien)}</select></td>
    </tr>`).join('');
}

function editarPrevia(i, campo, valor) {
  _previaFilas[i][campo] = valor;
}

function cerrarPreviaPrecios() {
  _previaFilas = [];
  document.getElementById('precios-previa').style.display = 'none';
}

async function guardarPreviaPrecios() {
  const elegidas = _previaFilas.filter(f => f.tildada);
  if (!elegidas.length) { toast('Tildá al menos una fila', 'var(--tierra)'); return; }
  const mala = elegidas.find(f => !f.nombre.trim() || !(Number(f.precio) > 0) || !f.fecha);
  if (mala) { toast(`Revisá el nombre, el precio y la fecha de ${mala.nombre.trim() || mala.texto}`, 'var(--tierra)'); return; }
  // f.hechos: lo que ya se guardó de la fila en un intento anterior
  const pendientes = elegidas.flatMap(f => registrosDePrecio(f).filter(n => !f.hechos?.includes(n)).map(producto => ({ f, producto })));
  const btn = document.getElementById('btn-precios-previa-guardar');
  btn.disabled = true;
  const fechas = [...new Set(pendientes.map(p => p.f.fecha))];
  const existentes = fechas.length ? await sbTodo('precios', `?fecha=in.(${fechas.join(',')})`) : [];
  btn.disabled = false;
  if (!existentes) { toast('❌ No se pudo revisar lo ya cargado. Probá de nuevo', 'var(--rojo)'); return; }
  const { nuevos, repetidos } = sinDuplicados(pendientes.map(p => ({ ...p, fecha: p.f.fecha, precio: p.f.precio })), existentes);
  // Filas en las que no queda nada para guardar
  const yaEstaban = new Set(repetidos.map(p => p.f).filter(f => !nuevos.some(n => n.f === f))).size;
  const avisoYa = yaEstaban ? (yaEstaban === 1 ? '1 ya estaba cargado' : `${yaEstaban} ya estaban cargados`) : '';

  const claves = nuevos.map(p => p.producto + ' ' + p.fecha);
  const repetidas = [...new Set(claves.filter((c, i) => claves.indexOf(c) !== i))];
  if (repetidas.length && !confirm(`Hay más de un precio tildado para: ${repetidas.join(', ')}. ¿Guardarlos igual?`)) return;

  btn.disabled = true;
  let guardados = 0;
  const fallaron = [];
  for (const { f, producto } of nuevos) {
    const fuente = f.fuente.trim();
    const ok = await sb('POST', 'precios', { fecha: f.fecha, producto, precio: Number(f.precio), unidad: f.unidad,
      fuente: _previaPrefijo ? _previaPrefijo + (fuente ? ': ' + fuente : '') : fuente || 'IA web search' });
    if (ok) { guardados++; f.hechos = [...(f.hechos || []), producto]; } else fallaron.push(producto);
  }
  btn.disabled = false;
  if (guardados) await Promise.all([cargarUltimosPrecios(), cargarHistorialPrecios()]);
  if (fallaron.length) {
    // Las filas ya guardadas enteras salen de la vista previa para no duplicarlas al reintentar
    _previaFilas = _previaFilas.filter(f => !(f.tildada && registrosDePrecio(f).every(n => f.hechos?.includes(n))));
    renderPreviaPrecios();
    toast(['❌ No se pudieron guardar: ' + fallaron.join(', '), avisoYa].filter(Boolean).join(' · '), 'var(--rojo)');
    return;
  }
  if (!_previaPrefijo && guardados) document.getElementById('precios-ultima-act').textContent =
    `Última actualización: ${fmtFecha(new Date().toLocaleDateString('en-CA'))} — IA web search`;
  cerrarPreviaPrecios();
  const hecho = guardados ? (guardados === 1 ? '✅ 1 precio guardado' : `✅ ${guardados} precios guardados`) : '';
  toast([hecho, avisoYa].filter(Boolean).join(' · '));
}

// Tabla de Mercado con el último precio de las categorías que no tienen tarjeta
function renderHaciendaTodas(precios) {
  const tbody = document.getElementById('precios-hacienda-todas');
  if (!tbody) return;
  const filas = haciendaPorNombre(precios, Object.values(productosCat).flat(), ultimoPrecio);
  tbody.innerHTML = filas.map(f => `
    <tr>
      <td data-l="Grupo">${_esc(f.grupo)}</td>
      <td data-l="Categoría"><strong>${_esc(f.categoria)}</strong></td>
      <td data-l="Precio">${fmtMonto(f.precio, 'ARS')}</td>
      <td data-l="Unidad">${_esc(f.unidad)}</td>
      <td data-l="Fecha"${precioDesactualizado(f.fecha, new Date()) ? ' style="color:var(--amarillo);font-weight:600" title="Más de 60 días"' : ''}>${fmtFecha(f.fecha)}</td>
      <td data-l="Fuente" style="font-size:12px;color:var(--texto-suave)">${_esc(f.fuente)}</td>
    </tr>`).join('') || '<tr><td colspan="6" style="color:var(--texto-suave)">Todavía no hay categorías guardadas</td></tr>';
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
