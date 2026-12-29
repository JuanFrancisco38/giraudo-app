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

// json: { fecha, fuente, filas: [{ texto, detalle, precio, unidad, producto }] } (objeto o texto).
// Devuelve null si no tiene esa forma. Descarta filas sin precio numérico positivo o con otra unidad.
// El producto que no está en la lista queda en null.
function armarFilasPrecios(json, hoy, opciones) {
  const productos = opciones?.productos || PRECIOS_CAPTURA_PRODUCTOS;
  const unidades = opciones?.unidades || PRECIOS_CAPTURA_UNIDADES;
  if (typeof json === 'string') { try { json = JSON.parse(json); } catch (e) { return null; } }
  if (!json || !Array.isArray(json.filas)) return null;

  const texto = v => typeof v === 'string' ? v.trim() : '';
  const fecha = _precioFecha(json.fecha) || hoy;
  const filas = [];
  json.filas.forEach(f => {
    const unidad = unidades.find(u => u === texto(f?.unidad).replace(/\s/g, '').toLowerCase());
    if (!f || typeof f.precio !== 'number' || !isFinite(f.precio) || f.precio <= 0 || !unidad) return;
    const producto = productos.find(p => _precioClave(p) === _precioClave(f.producto)) || null;
    filas.push({ texto: texto(f.texto) || producto || '—', detalle: texto(f.detalle), precio: f.precio, unidad,
      producto, fecha, fuente: texto(f.fuente) || texto(json.fuente) });
  });
  return { filas: marcarTildadas(filas), descartadas: json.filas.length - filas.length };
}

// Vienen tildadas las filas con producto, salvo que haya varias del mismo (rangos de peso): ahí elige el usuario.
function marcarTildadas(filas) {
  return filas.map(f => ({ ...f, tildada: !!f.producto && filas.filter(o => o.producto === f.producto).length === 1 }));
}

if (typeof module !== 'undefined') {
  module.exports = { PRECIOS_CAPTURA_PRODUCTOS, PRECIOS_CAPTURA_UNIDADES, armarFilasPrecios, marcarTildadas };
}
