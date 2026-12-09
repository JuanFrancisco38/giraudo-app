// Cálculos puros de alquileres — sin DOM ni red.
// Compatible con node (module.exports) y navegador (vars globales).

// CUIT de Giraudo SH — aparece en liquidaciones
const CUIT_GIRAUDO_SH = '30-71599118-3';

// ── Fecha helpers ──────────────────────────────────────────────────────────────
// Trabaja con strings 'YYYY-MM-01' para evitar corrimientos de zona horaria.

function _mesStr(año, mes) {
  // mes: 1-based
  return `${año}-${String(mes).padStart(2, '0')}-01`;
}

function _parseMes(str) {
  // '2026-11-01' → { año:2026, mes:11 }
  const [a, m] = (str || '').split('-');
  return { año: parseInt(a, 10), mes: parseInt(m, 10) };
}

function sumarMeses(mesStr, n) {
  const { año, mes } = _parseMes(mesStr);
  const total = mes - 1 + n;
  const mesR = (total % 12) + 1;
  const añoR = año + Math.floor(total / 12);
  return _mesStr(añoR, mesR);
}

// ── Funciones exportables ──────────────────────────────────────────────────────

function kgCuota({ hectareas, kg_por_ha, base, meses_entre_cuotas }) {
  const factor = base === 'anual' ? meses_entre_cuotas / 12 : meses_entre_cuotas;
  return hectareas * kg_por_ha * factor;
}

function mesCuota(primer_mes, meses_entre_cuotas, numero) {
  return sumarMeses(primer_mes, (numero - 1) * meses_entre_cuotas);
}

function mesIndice(mesCuotaStr, indice_mes) {
  if (indice_mes === 'anterior') return sumarMeses(mesCuotaStr, -1);
  return mesCuotaStr;
}

function campania(mesStr) {
  const { año, mes } = _parseMes(mesStr);
  if (mes >= 7) return `${año}/${String(año + 1).slice(2)}`;
  return `${año - 1}/${String(año).slice(2)}`;
}

function totalCuota(kg, indice) {
  if (kg == null || indice == null) return null;
  return Math.round(kg * indice * 100) / 100;
}

function netoCuota(total, retencion) {
  if (total == null) return null;
  return Math.round((total - (retencion || 0)) * 100) / 100;
}

// Genera todas las cuotas de un contrato (objetos con numero, mes, mes_indice, campania, kg).
function generarCuotas(contrato, desdeNumero = 1, cantidadExtra = null) {
  const cant = cantidadExtra != null ? cantidadExtra : contrato.cantidad_cuotas;
  const kg = kgCuota(contrato);
  const cuotas = [];
  for (let i = 0; i < cant; i++) {
    const num = desdeNumero + i;
    const mes = mesCuota(contrato.primer_mes, contrato.meses_entre_cuotas, num);
    cuotas.push({
      numero: num,
      mes,
      mes_indice: mesIndice(mes, contrato.indice_mes),
      campania: campania(mes),
      kg
    });
  }
  return cuotas;
}

// ── Formato pesos ($ 28.952.025,05) ───────────────────────────────────────────
function fmtPesos(n) {
  if (n == null) return '—';
  return '$ ' + Number(n).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// ── Estado y faltantes de una cuota (derivados, NO se guardan) ────────────────
// Devuelve string: 'Pendiente' | 'Liquidada' | 'Facturada' | 'Con retención' | 'Pagada' | 'Cobrada'
function estadoCuota(contrato, cuota, documentos) {
  const docs = documentos || [];
  const tiene = tipo => docs.some(d => d.tipo === tipo);
  const esPaga = contrato.sentido === 'paga';

  if (cuota.fecha_pago) return esPaga ? 'Pagada' : 'Cobrada';

  if (esPaga) {
    if (tiene('retencion'))  return 'Con retención';
    if (tiene('factura'))    return 'Facturada';
    if (tiene('liq_previa')) return 'Liquidada';
    return 'Pendiente';
  } else {
    if (tiene('factura_emitida') || tiene('factura')) return 'Facturada';
    if (tiene('liq_previa'))                          return 'Liquidada';
    return 'Pendiente';
  }
}

// Devuelve array de tipo-doc faltantes según contrato y documentos ya cargados.
function faltantes(contrato, cuota, documentos) {
  const docs = documentos || [];
  const tiene = tipo => docs.some(d => d.tipo === tipo);
  const esPaga = contrato.sentido === 'paga';
  const result = [];

  // Ítem 1: índice MAG — no se sube aquí; se representa con 'indice_mag'
  if (cuota.indice == null) result.push('indice_mag');

  if (esPaga) {
    if (!tiene('liq_previa'))  result.push('liq_previa');
    if (contrato.requiere_factura !== false && !tiene('factura')) result.push('factura');
    if (contrato.requiere_retencion && !tiene('retencion')) result.push('retencion');
    if (!tiene('liq_final'))   result.push('liq_final');
    if (!tiene('comprobante')) result.push('comprobante');
  } else {
    if (!tiene('liq_previa'))  result.push('liq_previa');
    if (contrato.requiere_factura && !tiene('factura_emitida')) result.push('factura_emitida');
    if (!tiene('comprobante')) result.push('comprobante');
  }
  return result;
}

// ── importeEnLetras ───────────────────────────────────────────────────────────
const _IE_TENS = ['','diez','veinte','treinta','cuarenta','cincuenta',
                  'sesenta','setenta','ochenta','noventa'];
const _IE_HUNS = ['','ciento','doscientos','trescientos','cuatrocientos',
                  'quinientos','seiscientos','setecientos','ochocientos','novecientos'];

function _ieU(n, antes) {
  const u = ['','uno','dos','tres','cuatro','cinco','seis','siete','ocho','nueve'][n];
  return (antes && n === 1) ? 'un' : u;
}

function _ie99(n, antes) {
  if (n <= 9)  return _ieU(n, antes);
  if (n <= 19) return ['diez','once','doce','trece','catorce','quince',
    'dieciséis','diecisiete','dieciocho','diecinueve'][n - 10];
  if (n <= 29) {
    if (n === 20) return 'veinte';
    if (n === 21) return antes ? 'veinti\xfan' : 'veintiuno';
    return ['','','veintidós','veintitrés','veinticuatro','veinticinco',
      'veintiséis','veintisiete','veintiocho','veintinueve'][n - 20];
  }
  const dec = _IE_TENS[Math.floor(n / 10)];
  const u = n % 10;
  return u === 0 ? dec : dec + ' y ' + _ieU(u, antes);
}

function _ie999(n, antes) {
  if (n < 100) return _ie99(n, antes);
  const c = Math.floor(n / 100), r = n % 100;
  const cStr = c === 1 ? (r === 0 ? 'cien' : 'ciento') : _IE_HUNS[c];
  return r === 0 ? cStr : cStr + ' ' + _ie99(r, antes);
}

function _ieN(n, antes) {
  if (n >= 1000000) {
    const mill = Math.floor(n / 1000000), r = n % 1000000;
    const millStr = mill === 1 ? 'un millón' : _ie999(mill, true) + ' millones';
    return r === 0 ? millStr : millStr + ' ' + _ieN(r, antes);
  }
  if (n >= 1000) {
    const miles = Math.floor(n / 1000), r = n % 1000;
    const milesStr = miles === 1 ? 'mil' : _ie999(miles, true) + ' mil';
    return r === 0 ? milesStr : milesStr + ' ' + _ie999(r, antes);
  }
  return _ie999(n, antes);
}

function importeEnLetras(n) {
  const rounded = Math.round(n * 100) / 100;
  const entera  = Math.floor(rounded);
  const cents   = Math.round(rounded * 100) - entera * 100;
  const entStr  = entera === 0 ? 'cero' : _ieN(entera, false);
  return entStr + ' con ' + String(cents).padStart(2, '0') + '/100';
}

// ── Export (node o browser) ───────────────────────────────────────────────────
if (typeof module !== 'undefined') {
  module.exports = { kgCuota, mesCuota, mesIndice, campania, totalCuota, netoCuota,
    generarCuotas, sumarMeses, fmtPesos, CUIT_GIRAUDO_SH, estadoCuota, faltantes,
    importeEnLetras };
}
