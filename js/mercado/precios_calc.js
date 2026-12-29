// Vista previa de precios leídos por la IA (captura o búsqueda). Puro, sin DOM.

const PRECIOS_CAPTURA_PRODUCTOS = ['Soja', 'Maíz', 'Trigo', 'Girasol', 'Ternero invernada', 'Ternera invernada', 'Novillo',
  'Vaca preñada', 'Vaquillona invernada', 'Vaca descarte', 'Toro'];
const PRECIOS_CAPTURA_UNIDADES = ['$/kg', '$/tn', '$/cab'];

const _precioClave = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();

function _precioFecha(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return null;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s ? s : null;
}

// Una fecha leída fuera de [hoy − 60 días, hoy] no es creíble (capturas sin año).
function _precioFechaCaptura(leida, hoy) {
  if (!leida) return { fecha: hoy, dudosa: false };
  const f = _precioFecha(leida);
  const desde = new Date(Date.parse(hoy + 'T00:00:00Z') - 60 * 864e5).toISOString().slice(0, 10);
  return f && f >= desde && f <= hoy ? { fecha: f, dudosa: false } : { fecha: hoy, dudosa: true };
}

// "Última semana 21/12 - 28/12" es un período, no una fuente
const _precioEsPeriodo = s => /\bsemanas?\b|\bper[ií]odo\b|\d{1,2}\/\d{1,2}|^(del?|desde)\s+\d/i.test(s);

// Categoría sin el rango de peso: "Invernada · Ternero 160-180 kg" → "invernada · ternero"
const _precioCategoria = nombre => _precioClave(nombre)
  .replace(/\b(hasta|mas de|menos de|de)\s+(?=\d)|[+<>]?\s*\d+([.,]\d+)?(\s*(-|a)\s*\d+([.,]\d+)?)?\s*(kg\b)?|\bkg\b/g, ' ')
  .replace(/\s+/g, ' ').trim();

const _precioDiasAntes = (fecha, dias) => new Date(Date.parse(fecha + 'T00:00:00Z') - dias * 864e5).toISOString().slice(0, 10);

// Las páginas con dos columnas repiten la categoría: el período va en la fecha, nunca en el nombre.
const _precioSinPeriodo = s => s.replace(/\s*[([]?\s*\bsemana\s+(actual|anterior|pasada)\b\s*[)\]]?/gi, '').replace(/[\s\-–,·]+$/, '').trim();

// Clave de un registro ya cargado: mismo producto, fecha y precio.
const _precioRegistro = r => _precioClave(r.producto) + '|' + r.fecha + '|' + Number(r.precio);

// Separa lo que falta guardar de lo que ya está en la base o repetido en la misma tanda.
function sinDuplicados(pendientes, existentes) {
  const vistos = new Set((existentes || []).map(_precioRegistro));
  const nuevos = [], repetidos = [];
  pendientes.forEach(p => {
    const k = _precioRegistro(p);
    (vistos.has(k) ? repetidos : nuevos).push(p);
    vistos.add(k);
  });
  return { nuevos, repetidos };
}

// "También usar como" solo cuando una única fila coincide: ni precios a gancho (los principales son en vivo), ni Holando ni categorías con varios rangos de peso.
function _precioSugerirPrincipal(filas) {
  const actuales = filas.filter(o => o.periodo !== 'anterior');
  return filas.map(({ principal, ...f }) => {
    const unica = f.periodo !== 'anterior' && principal && actuales.filter(o => o.principal === principal).length === 1
      && actuales.filter(o => _precioCategoria(o.nombre) === _precioCategoria(f.nombre)).length === 1
      && !/holando|gancho/.test(_precioClave(f.nombre + ' ' + f.texto + ' ' + f.detalle));
    return { ...f, tambien: unica ? principal : '' };
  });
}

// json: { fecha, fuente, filas: [{ nombre, texto, detalle, precio, unidad, producto }] } (objeto o texto).
// Devuelve null si no tiene esa forma. Descarta filas sin precio numérico positivo o con otra unidad.
// Captura: `nombre` es "<grupo> · <categoría y rango>". opciones.ia: el nombre es el del producto.
function armarFilasPrecios(json, hoy, opciones) {
  const productos = opciones?.productos || PRECIOS_CAPTURA_PRODUCTOS;
  const unidades = opciones?.unidades || PRECIOS_CAPTURA_UNIDADES;
  if (typeof json === 'string') { try { json = JSON.parse(json); } catch (e) { return null; } }
  if (!json || !Array.isArray(json.filas)) return null;

  const texto = v => typeof v === 'string' ? v.trim() : '';
  const { fecha, dudosa } = _precioFechaCaptura(json.fecha, hoy);
  const filas = [];
  json.filas.forEach(f => {
    const unidad = unidades.find(u => u === texto(f?.unidad).replace(/\s/g, '').toLowerCase());
    if (!f || typeof f.precio !== 'number' || !isFinite(f.precio) || f.precio <= 0 || !unidad) return;
    const principal = productos.find(p => _precioClave(p) === _precioClave(f.producto)) || '';
    let detalle = texto(f.detalle), fuente = texto(f.fuente) || texto(json.fuente);
    if (_precioEsPeriodo(fuente)) { detalle = [detalle, fuente].filter(Boolean).join(' · '); fuente = ''; }
    const original = texto(f.texto) || principal || '—';
    let nombre;
    if (opciones?.ia) nombre = principal || original;
    else {
      nombre = _precioSinPeriodo(texto(f.nombre) || original) || original;
      if (!nombre.includes('·')) nombre = 'Captura · ' + nombre;
    }
    const periodo = ['actual', 'anterior'].find(p => p === texto(f.periodo).toLowerCase()) || null;
    const anterior = periodo === 'anterior';
    filas.push({ texto: original, detalle, precio: f.precio, unidad, nombre, principal, periodo, fuente,
      fecha: anterior ? _precioDiasAntes(fecha, 7) : fecha,
      tildada: opciones?.ia ? !!principal : !anterior });
  });
  return {
    filas: opciones?.ia ? filas.map(({ principal, ...f }) => ({ ...f, tambien: '' })) : _precioSugerirPrincipal(filas),
    descartadas: json.filas.length - filas.length,
    fechaDudosa: dudosa,
  };
}

// Registros a guardar de una fila: con su nombre y, si se eligió, con el del producto principal.
function registrosDePrecio(fila) {
  return [...new Set([fila.nombre.trim(), fila.tambien].filter(Boolean))];
}

// Último precio de cada nombre de hacienda que no es un producto principal. `ultimo` es ultimoPrecio (stock_calc.js).
function haciendaPorNombre(precios, principales, ultimo) {
  const excluidos = new Set(principales.map(_precioClave));
  const nombres = new Map();
  (precios || []).forEach(p => {
    const k = _precioClave(p.producto);
    if (k && !excluidos.has(k) && /^\$\/(kg|cab)/.test(String(p.unidad || '').replace(/\s/g, '').toLowerCase())) nombres.set(k, p.producto);
  });
  return [...nombres.values()].map(n => ultimo(precios, n)).filter(Boolean).map(p => {
    const partes = p.producto.split('·').map(s => s.trim());
    return { grupo: partes.length > 1 ? partes[0] : '—', categoria: partes.slice(partes.length > 1 ? 1 : 0).join(' · '),
      precio: Number(p.precio), unidad: p.unidad, fecha: p.fecha, fuente: p.fuente || '—' };
  }).sort((a, b) => a.grupo.localeCompare(b.grupo, 'es') || a.categoria.localeCompare(b.categoria, 'es', { numeric: true }));
}

if (typeof module !== 'undefined') {
  module.exports = { PRECIOS_CAPTURA_PRODUCTOS, PRECIOS_CAPTURA_UNIDADES, armarFilasPrecios, registrosDePrecio, haciendaPorNombre, sinDuplicados };
}
