// stock_calc.js — Stock de granos y animales a precio de referencia. Puro: sin DOM ni red.
// Es informativo: no entra en la planilla de Proyecciones ni en el saldo.

// Categoría de animal → producto de la pantalla Precios relativos. null: sin precio de referencia.
// El orden es el de las filas del cuadro.
const STOCK_CATEGORIA_PRECIO = {
  'Ternero':      'Ternero invernada',
  'Ternera':      'Ternera invernada',
  'Novillo':      'Novillo',
  'Vaquillona':   'Vaquillona invernada',
  'Vaca Preñada': 'Vaca preñada',
  'Vaca':         'Vaca descarte',
  'Novillito':    'Novillo',
  'Torito':       null,
  'Toro':         'Toro',
};
// Se pueden vender por cabeza: si su precio más reciente está en $/cab, valen cabezas × precio, tengan peso o no
const STOCK_POR_CABEZA = ['Vaca Preñada', 'Vaca', 'Toro'];
const STOCK_DIAS_PRECIO_VIEJO = 60;

// Para comparar nombres: sin acentos, mayúsculas ni plurales ("Vacas Preñadas" = "Vaca preñada")
const _stockClave = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .trim().split(/\s+/).map(p => p.replace(/s$/, '')).join(' ');
const _stockUnidad = u => String(u || '').toLowerCase().replace(/\s/g, '').replace(/^\$\/cabezas?$/, '$/cab');
const _stockR2 = n => Math.round(n * 100) / 100;

// '2025/26', '25/26' y '2025/2026' → '25/26'
const _stockCamp = c => String(c || '').split('/').map(p => p.trim().replace(/^20(\d\d)$/, '$1')).join('/');

// La campaña anterior y la actual; la nueva arranca en julio
function campaniasVigentes(hoy) {
  const inicio = hoy.getFullYear() - (hoy.getMonth() < 6 ? 1 : 0);
  const camp = a => `${String(a).slice(2)}/${String(a + 1).slice(2)}`;
  return [camp(inicio - 1), camp(inicio)];
}

// certificaciones: ya pasadas por parseCert(). El canje resta como una venta; el ajuste de calidad no mueve kilos.
function stockPorGrano({ certificaciones, liquidaciones, campanias }) {
  const porGrano = new Map();
  const de = grano => {
    const nombre = String(grano || '').trim() || 'Sin especificar', clave = _stockClave(nombre);
    if (!porGrano.has(clave)) porGrano.set(clave, { grano: nombre, depositado: 0, vendido: 0 });
    return porGrano.get(clave);
  };
  const vigente = x => campanias.includes(_stockCamp(x.campania));
  certificaciones.filter(vigente).forEach(c => { de(c.grano).depositado += parseFloat(c.kg_neto) || 0; });
  liquidaciones.filter(l => vigente(l) && l.observacion !== 'Ajuste calidad')
    .forEach(l => { de(l.grano).vendido += parseFloat(l.kg) || 0; });
  return [...porGrano.values()].map(g => ({ ...g, kg: _stockR2(g.depositado - g.vendido) }))
    .sort((a, b) => a.grano.localeCompare(b.grano, 'es'));
}

// La fila más reciente de `precios` para el producto (a igual fecha, la cargada última). null si no hay.
// Con `unidades`, solo las de esas unidades: un precio en $/cab no se puede multiplicar por kilos.
function ultimoPrecio(precios, producto, unidades) {
  const clave = _stockClave(producto);
  return (precios || []).filter(p => _stockClave(p.producto) === clave && Number(p.precio) > 0
      && (!unidades || unidades.includes(_stockUnidad(p.unidad))))
    .reduce((ult, p) => !ult || p.fecha > ult.fecha
      || (p.fecha === ult.fecha && (p.created_at || '') > (ult.created_at || '')) ? p : ult, null);
}

function precioDesactualizado(fecha, hoy) {
  const [a, m, d] = fecha.slice(0, 10).split('-').map(Number);
  return (Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()) - Date.UTC(a, m - 1, d)) / 864e5 > STOCK_DIAS_PRECIO_VIEJO;
}

// { precio, unidad, fecha, desactualizado } o { precio: null, motivo }
function _stockPrecio(precios, producto, unidades, hoy) {
  const p = producto && ultimoPrecio(precios, producto, unidades);
  if (p) return { precio: Number(p.precio), unidad: _stockUnidad(p.unidad), fecha: p.fecha, desactualizado: precioDesactualizado(p.fecha, hoy) };
  const otra = producto && ultimoPrecio(precios, producto);
  return { precio: null, motivo: otra ? `El precio cargado está en ${otra.unidad || 'otra unidad'}, no en ${unidades.join(' ni ')}` : 'Sin precio de referencia' };
}

const _stockTotal = filas => _stockR2(filas.reduce((s, f) => s + (f.valor || 0), 0));

// Nombre de la categoría como está en el mapa ("Vacas" → "Vaca"); si no está, como viene
const _stockCategoria = a => Object.keys(STOCK_CATEGORIA_PRECIO).find(c => _stockClave(c) === _stockClave(a.categoria))
  || String(a.categoria || '').trim() || 'Sin categoría';

function valorizarGranos({ stock, precios, hoy }) {
  const filas = stock.map(g => {
    const p = _stockPrecio(precios, g.grano, ['$/tn'], hoy);
    return { ...g, ...p, valor: p.precio == null || g.kg < 0 ? null : _stockR2(g.kg / 1000 * p.precio) };
  });
  return { filas, total: _stockTotal(filas),
    avisos: filas.some(f => f.kg < 0) ? ['Stock negativo: revisar certificaciones y liquidaciones'] : [] };
}

function categoriaAProducto(categoria) {
  const clave = _stockClave(categoria);
  const cat = Object.keys(STOCK_CATEGORIA_PRECIO).find(c => _stockClave(c) === clave);
  return cat ? STOCK_CATEGORIA_PRECIO[cat] : null;
}

// Siguen en el campo: los que no tienen la baja (muerte o venta la registran con activo = false),
// salvo que su rodeo esté inactivo.
function animalesVigentes(animales, rodeos) {
  const inactivos = new Set((rodeos || []).filter(r => r.activo === false).map(r => r.id));
  return animales.filter(a => a.activo !== false && !inactivos.has(a.rodeo_id));
}

// Dueño según el RENSPA, como subRenspa() de Ganadería. Es nuestro lo que no tiene RENSPA o tiene uno a nombre de Giraudo.
// propios: lo nuestro, con las bajas. excluidos: lo ajeno que sigue en el campo, [{ propietario, categorias: [{ categoria, cabezas }] }]
function separarTerceros(animales, rodeos, renspas) {
  const duenos = new Map(renspas.map(r => [r.id, String(r.propietario || '').trim()]));
  const dueno = a => a.renspa_id ? duenos.get(a.renspa_id) || 'Otro' : 'Propio';
  const esNuestro = a => !a.renspa_id || _stockClave(dueno(a)).includes('giraudo');
  const orden = Object.keys(STOCK_CATEGORIA_PRECIO);
  const pos = c => orden.includes(c) ? orden.indexOf(c) : orden.length;
  const porDueno = new Map();
  animalesVigentes(animales, rodeos).filter(a => !esNuestro(a)).forEach(a => {
    if (!porDueno.has(dueno(a))) porDueno.set(dueno(a), new Map());
    const cats = porDueno.get(dueno(a)), cat = _stockCategoria(a);
    cats.set(cat, (cats.get(cat) || 0) + 1);
  });
  return { propios: animales.filter(esNuestro),
    excluidos: [...porDueno].sort(([a], [b]) => a.localeCompare(b, 'es')).map(([propietario, cats]) => ({ propietario,
      categorias: [...cats].sort(([a], [b]) => pos(a) - pos(b)).map(([categoria, cabezas]) => ({ categoria, cabezas })) })) };
}

// "Excluidos por ser de terceros: Soria (28 vacas, 1 ternero)". '' si no hay
function avisoTerceros(excluidos) {
  if (!excluidos.length) return '';
  const nombre = (c, n) => c === 'Sin categoría' || n === 1 ? c.toLowerCase() : c.toLowerCase().split(' ').map(p => p.replace(/s?$/, 's')).join(' ');
  return 'Excluidos por ser de terceros: ' + excluidos.map(e =>
    `${e.propietario} (${e.categorias.map(c => `${c.cabezas} ${nombre(c.categoria, c.cabezas)}`).join(', ')})`).join('; ');
}

// Último peso de cada animal: la pesada más reciente; si no tiene, peso_inicial; si tampoco, null
function pesosActuales(animales, pesadas) {
  const ultima = new Map();
  (pesadas || []).filter(p => Number(p.peso_kg) > 0).forEach(p => {
    const u = ultima.get(p.animal_id);
    if (!u || p.fecha > u.fecha || (p.fecha === u.fecha && (p.created_at || '') > (u.created_at || ''))) ultima.set(p.animal_id, p);
  });
  return new Map(animales.map(a => [a.id, Number(ultima.get(a.id)?.peso_kg || a.peso_inicial) || null]));
}

// prenadas: Set de ids con preñez vigente (idsPrenadas() de ciclos.js). Una "Vaca" que está ahí cuenta como "Vaca Preñada".
// Kg de referencia de la categoría, o null si no hay uno válido
function pesoReferencia(pesosRef, categoria) {
  const cat = Object.keys(pesosRef || {}).find(c => _stockClave(c) === _stockClave(categoria));
  return cat && Number(pesosRef[cat]) > 0 ? Number(pesosRef[cat]) : null;
}

// pesosRef: { categoria: kg }. Es el peso de los animales que no tienen ninguno propio.
function valorizarAnimales({ animales, rodeos, pesadas, prenadas, pesosRef, precios, hoy }) {
  const vigentes = animalesVigentes(animales, rodeos);
  const pesos = pesosActuales(vigentes, pesadas);
  const orden = Object.keys(STOCK_CATEGORIA_PRECIO);
  const porCat = new Map();
  vigentes.forEach(a => {
    let nombre = _stockCategoria(a);
    if (nombre === 'Vaca' && prenadas?.has(a.id)) nombre = 'Vaca Preñada';
    if (!porCat.has(nombre)) porCat.set(nombre, []);
    porCat.get(nombre).push(pesos.get(a.id));
  });
  const pos = c => orden.includes(c) ? orden.indexOf(c) : orden.length;
  const filas = [...porCat].sort(([a], [b]) => pos(a) - pos(b) || a.localeCompare(b, 'es')).map(([categoria, lista]) => {
    const conPeso = lista.filter(Boolean);
    const p = _stockPrecio(precios, categoriaAProducto(categoria), STOCK_POR_CABEZA.includes(categoria) ? ['$/kg', '$/cab'] : ['$/kg'], hoy);
    const porCabeza = p.unidad === '$/cab';
    const kgRef = pesoReferencia(pesosRef, categoria);
    const conRef = kgRef && !porCabeza ? lista.length - conPeso.length : 0;
    const pesados = conPeso.length + conRef; // sin referencia, los que no tienen peso quedan afuera
    const kg = conPeso.reduce((s, x) => s + x, 0) + conRef * (kgRef || 0);
    return { categoria, cabezas: lista.length, conPeso: conPeso.length, conRef, kgRef,
      kgPromedio: pesados ? kg / pesados : null, ...p, porCabeza,
      valor: p.precio == null || (!porCabeza && !pesados) ? null
        : _stockR2((porCabeza ? lista.length : kg) * p.precio) };
  });
  return { filas, cabezas: vigentes.length, total: _stockTotal(filas) };
}

const totalStock = (granos, animales) => _stockR2(granos.total + animales.total);

if (typeof module !== 'undefined') {
  module.exports = { STOCK_CATEGORIA_PRECIO, campaniasVigentes, stockPorGrano, ultimoPrecio, precioDesactualizado, valorizarGranos,
    categoriaAProducto, animalesVigentes, separarTerceros, avisoTerceros, pesosActuales, pesoReferencia, valorizarAnimales, totalStock };
}
