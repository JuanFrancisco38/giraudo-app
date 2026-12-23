// extractos_calc.js — Períodos de los extractos bancarios. Puro: sin DOM ni red.
// Un período es { periodo_desde, periodo_hasta } en 'yyyy-mm-dd', igual que en extractos_bancarios.

const EXT_MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

const _extFecha = (a, m, d) => `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
// Fecha local (no toISOString: a la noche en Argentina ya es el día siguiente en UTC)
const _extHoy = hoy => typeof hoy === 'string' ? hoy.slice(0, 10) : _extFecha(hoy.getFullYear(), hoy.getMonth() + 1, hoy.getDate());

// Períodos de la cuenta que se cruzan con el año (el primero puede venir del año anterior)
function periodosDeCuenta(cuenta, anio) {
  const n = Number(cuenta.meses_por_extracto) || 1;
  const enero = Number(anio) * 12; // meses contados desde el año 0
  // n divide a 12, así que los períodos caen en los mismos meses todos los años
  const atraso = (((1 - (Number(cuenta.mes_inicio) || 1)) % n) + n) % n;
  const periodos = [];
  for (let i = enero - atraso; i < enero + 12; i += n) {
    const fin = i + n - 1;
    const aFin = Math.floor(fin / 12), mFin = fin % 12 + 1;
    periodos.push({
      periodo_desde: _extFecha(Math.floor(i / 12), i % 12 + 1, 1),
      periodo_hasta: _extFecha(aFin, mFin, new Date(aFin, mFin, 0).getDate()),
    });
  }
  return periodos;
}

const cruzaAnio = (p, anio) => p.periodo_desde.slice(0, 4) <= String(anio) && p.periodo_hasta.slice(0, 4) >= String(anio);
const mismoPeriodo = (a, b) => a.periodo_desde === b.periodo_desde && a.periodo_hasta === b.periodo_hasta;

function estadoPeriodo(periodo, extracto, hoy) {
  if (extracto) return 'cargado';
  const h = _extHoy(hoy);
  if (periodo.periodo_hasta < h) return 'falta';
  return periodo.periodo_desde <= h ? 'en_curso' : 'futuro';
}

// El extracto que ocupa ese lugar en la base: unique (cuenta_id, periodo_desde). Si hay, es reemplazo.
function extractoExistente(extractos, cuentaId, periodoDesde) {
  return extractos.find(e => e.cuenta_id === cuentaId && e.periodo_desde === periodoDesde) || null;
}

// Lo que se dibuja de una cuenta en un año. otros: extractos que no coinciden con los períodos
// actuales, porque se cargaron antes de cambiar cada cuánto se emite.
function filaDeCuenta(cuenta, extractos, anio) {
  const propios = extractos.filter(e => e.cuenta_id === cuenta.id && cruzaAnio(e, anio));
  const celdas = periodosDeCuenta(cuenta, anio)
    .map(periodo => ({ periodo, extracto: propios.find(e => mismoPeriodo(e, periodo)) || null }));
  const otros = propios.filter(e => !celdas.some(c => c.extracto === e))
    .sort((a, b) => a.periodo_desde.localeCompare(b.periodo_desde));
  return { cuenta, celdas, otros };
}

// Activas, más las inactivas que tengan extractos en el año
function filasDelAnio(cuentas, extractos, anio) {
  return cuentas.map(c => filaDeCuenta(c, extractos, anio))
    .filter(f => f.cuenta.activa || f.otros.length || f.celdas.some(c => c.extracto));
}

function faltantesDelAnio(cuentas, extractos, anio, hoy) {
  return filasDelAnio(cuentas, extractos, anio)
    .flatMap(f => f.celdas
      .filter(c => estadoPeriodo(c.periodo, c.extracto, hoy) === 'falta')
      .map(c => ({ cuenta: f.cuenta, periodo: c.periodo })))
    .sort((a, b) => a.periodo.periodo_desde.localeCompare(b.periodo.periodo_desde)
      || a.periodo.periodo_hasta.localeCompare(b.periodo.periodo_hasta)
      || a.cuenta.banco.localeCompare(b.cuenta.banco));
}

// "N de M cargados" de la tarjeta del año
function cargadosDelAnio(cuentas, extractos, anio) {
  const filas = filasDelAnio(cuentas, extractos, anio);
  const otros = filas.reduce((s, f) => s + f.otros.length, 0);
  const celdas = filas.flatMap(f => f.celdas);
  return { cargados: celdas.filter(c => c.extracto).length + otros, total: celdas.length + otros };
}

// El actual, los que tocan los extractos y, si hay cuentas, uno más hacia atrás:
// sin ese no habría forma de empezar a cargar un año viejo.
function aniosExtractos(cuentas, extractos, hoy) {
  const actual = Number(_extHoy(hoy).slice(0, 4));
  const anios = new Set([actual]);
  extractos.forEach(e => {
    for (let a = Number(e.periodo_desde.slice(0, 4)); a <= Number(e.periodo_hasta.slice(0, 4)); a++) anios.add(a);
  });
  if (cuentas.length) for (let a = Math.min(...anios) - 1; a < actual; a++) anios.add(a);
  return [...anios].sort((a, b) => b - a).map(String);
}

// { 12: [extractos que terminan en diciembre], ... } — solo los meses que tienen
function agruparPorMesDeCierre(extractos, anio) {
  const meses = {};
  extractos.filter(e => e.periodo_hasta.slice(0, 4) === String(anio))
    .forEach(e => (meses[Number(e.periodo_hasta.slice(5, 7))] ||= []).push(e));
  return meses;
}

// Columnas de la grilla (1 = enero … 12 = diciembre), recortadas al año
function columnasDeCelda(periodo, anio) {
  const vieneDeAntes = periodo.periodo_desde.slice(0, 4) < String(anio);
  const continua = periodo.periodo_hasta.slice(0, 4) > String(anio);
  const desde = vieneDeAntes ? 1 : Number(periodo.periodo_desde.slice(5, 7));
  const hasta = continua ? 12 : Number(periodo.periodo_hasta.slice(5, 7));
  return { desde, ocupa: hasta - desde + 1, vieneDeAntes, continua };
}

// 'oct 2026' · 'oct–dic 2026' · 'dic 2025–feb 2026'
function etiquetaPeriodo(p) {
  const [a1, m1] = p.periodo_desde.split('-'), [a2, m2] = p.periodo_hasta.split('-');
  const ini = EXT_MESES[m1 - 1], fin = EXT_MESES[m2 - 1];
  if (a1 !== a2) return `${ini} ${a1}–${fin} ${a2}`;
  return m1 === m2 ? `${ini} ${a1}` : `${ini}–${fin} ${a1}`;
}

// ── Nombres de archivo ───────────────────────────────────────────────────────
const slugArchivo = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '');

const extensionDe = nombre => ((String(nombre || '').match(/\.([a-zA-Z0-9]+)$/) || [])[1] || '').toLowerCase();

function nombreArchivoExtracto(cuenta, extracto, distintivo = '') {
  const d = extracto.periodo_desde.slice(0, 7), h = extracto.periodo_hasta.slice(0, 7);
  const partes = ['Extracto', slugArchivo(cuenta.banco), slugArchivo(cuenta.descripcion), slugArchivo(distintivo), d];
  if (h !== d) partes.push('a', h);
  const ext = extensionDe(extracto.nombre_archivo) || extensionDe(extracto.archivo_url) || 'bin';
  return partes.filter(Boolean).join('_') + '.' + ext;
}

// Dentro de un ZIP dos cuentas del mismo banco y descripción se pisarían: esas llevan
// además los últimos dígitos o el titular, y si aun así coinciden, un número.
function nombresParaZip(items) {
  const base = items.map(({ cuenta, extracto }) => nombreArchivoExtracto(cuenta, extracto));
  const usados = new Set();
  return items.map(({ cuenta, extracto }, i) => {
    const repetido = base.filter(n => n === base[i]).length > 1;
    const nombre = repetido ? nombreArchivoExtracto(cuenta, extracto, cuenta.ultimos_digitos || cuenta.titular) : base[i];
    let final = nombre;
    for (let k = 2; usados.has(final); k++) final = nombre.replace(/(\.[^.]+)$/, `_${k}$1`);
    usados.add(final);
    return final;
  });
}

if (typeof module !== 'undefined') {
  module.exports = { EXT_MESES, periodosDeCuenta, mismoPeriodo, estadoPeriodo, extractoExistente, filaDeCuenta,
    filasDelAnio, faltantesDelAnio, cargadosDelAnio, aniosExtractos, agruparPorMesDeCierre, columnasDeCelda,
    etiquetaPeriodo, extensionDe, nombreArchivoExtracto, nombresParaZip };
}
