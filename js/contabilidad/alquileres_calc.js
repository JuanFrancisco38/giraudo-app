// Cálculos puros de alquileres — sin DOM ni red.
// Compatible con node (module.exports) y navegador (vars globales).

// CUIT de Giraudo SH — aparece en liquidaciones
const CUIT_GIRAUDO_SH = '30-71599118-3';
const CUIT_FJG = '20-16226904-7'; // Francisco J. Giraudo

// Tolerancia para considerar que los comprobantes cubren el neto (pesos enteros vs. centavos)
const ALQ_TOLERANCIA_PAGO = 10;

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

// ── Series de índice y unidades ───────────────────────────────────────────────
const ALQ_SERIES = {
  novillo_mag: { cantidad: 'kg', precio: '$/kg', producto: 'novillo', unidadCuenta: 'kg de novillo',
                 fuente: 'MAG (Cañuelas) · elrural.com', etiquetaSerie: 'Novillo MAG' },
  soja_semana: { cantidad: 'qq', precio: '$/qq', producto: 'soja', unidadCuenta: 'qq de soja',
                 fuente: 'Granar · Pizarra Soja Rosario', etiquetaSerie: 'Soja – última semana' },
  soja_mes:    { cantidad: 'qq', precio: '$/qq', producto: 'soja', unidadCuenta: 'qq de soja',
                 fuente: 'Granar · Pizarra Soja Rosario', etiquetaSerie: 'Soja – mes completo' },
};

// Sirve para un contrato (serie_indice) o un índice (serie). Sin serie = novillo.
function unidadesContrato(contrato) {
  const s = contrato && (contrato.serie_indice || contrato.serie);
  return ALQ_SERIES[s] || ALQ_SERIES.novillo_mag;
}

function serieContrato(contrato) {
  return (contrato && contrato.serie_indice) || 'novillo_mag';
}

// El índice se busca siempre por (serie, mes).
function indiceDe(indices, contrato, mes) {
  const serie = serieContrato(contrato);
  return (indices || []).find(x => (x.serie || 'novillo_mag') === serie && x.mes === mes) || null;
}

// Granar publica $/tn; la cuota se calcula en $/qq.
function precioQqDesdeTn(valorTn) {
  return Math.round(valorTn / 10 * 10000) / 10000;
}

// Aviso (no bloqueante) si el rango de la captura no corresponde al mes del índice.
function avisoRangoSoja(serie, mes, desde, hasta) {
  if (!mes || !desde || !hasta) return null;
  if (hasta < desde) return 'La fecha "Hasta" es anterior a "Desde".';
  const pref = mes.slice(0, 7);
  const dentro = desde.slice(0, 7) === pref && hasta.slice(0, 7) === pref;
  if (serie === 'soja_semana') {
    if (!dentro) return 'El rango no está dentro del mes indicado.';
    if (Number(hasta.slice(8)) - Number(desde.slice(8)) > 6) return 'El rango abarca más de 7 días.';
    return null;
  }
  const [a, m] = pref.split('-').map(Number);
  const habiles = [];
  for (let d = 1; d <= new Date(a, m, 0).getDate(); d++) {
    const dia = new Date(a, m - 1, d).getDay();
    if (dia !== 0 && dia !== 6) habiles.push(`${pref}-${String(d).padStart(2, '0')}`);
  }
  if (!dentro || desde > habiles[0] || hasta < habiles[habiles.length - 1])
    return 'Desde/Hasta no cubren el mes indicado completo.';
  return null;
}

// ── Superficie ─────────────────────────────────────────────────────────────────
// Con desglose: (totales − monte − canal/bajo) × fracción. Sin desglose: `hectareas`.
function hectareasPagables(c) {
  const tot = Number(c.has_totales) || 0;
  const num = Number(c.fraccion_num) || 0;
  const den = Number(c.fraccion_den) || 0;
  if (!(tot > 0) || (num > 0) !== (den > 0)) return Number(c.hectareas) || 0;
  const efectivas = tot - (Number(c.has_monte) || 0) - (Number(c.has_canal_bajo) || 0);
  return den > 0 ? efectivas * num / den : efectivas;
}

// Cantidades: soja con hasta 4 decimales; novillo como siempre.
function fmtCantidad(n, contrato) {
  if (unidadesContrato(contrato).producto !== 'soja') return fmtNum(n);
  return (Number(n) || 0).toLocaleString('es-AR', { maximumFractionDigits: 4 });
}

// ── Descuentos y ajustes ──────────────────────────────────────────────────────
function sumaAjustes(ajustes) {
  let descuentos = 0, ajustesFavor = 0;
  (ajustes || []).forEach(a => {
    if (a.tipo === 'ajuste_favor') ajustesFavor += Number(a.monto) || 0;
    else descuentos += Number(a.monto) || 0;
  });
  return { descuentos: Math.round(descuentos * 100) / 100, ajustesFavor: Math.round(ajustesFavor * 100) / 100 };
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

function netoCuota(total, retencion, descuentos = 0, ajustesFavor = 0) {
  if (total == null) return null;
  return Math.round((total - (retencion || 0) - (descuentos || 0) + (ajustesFavor || 0)) * 100) / 100;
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

// ── Formato campaña corto (p.ej. 2026/27) ─────────────────────────────────────
function campaniaCort(mesStr) {
  const c = campania(mesStr); // '2026/27' ya
  return c;
}

// ── Último día del mes ─────────────────────────────────────────────────────────
function ultimoDiaMes(mesStr) {
  // '2026-11-01' → '2026-11-30'
  const [a, m] = mesStr.split('-');
  const d = new Date(parseInt(a), parseInt(m), 0).getDate();
  return `${a}-${m}-${String(d).padStart(2, '0')}`;
}

// ── Nombre de mes + año completos (para concepto) ─────────────────────────────
const _MESES_ESP = ['enero','febrero','marzo','abril','mayo','junio',
  'julio','agosto','septiembre','octubre','noviembre','diciembre'];
function mesLargo(mesStr) {
  const [a, m] = mesStr.split('-');
  return _MESES_ESP[parseInt(m) - 1] + ' ' + a;
}

// ── armarBoletaDeAlquiler ──────────────────────────────────────────────────────
// Devuelve el objeto `data` listo para sb('POST', 'boletas', data).
// No hace red ni DOM.
function armarBoletaDeAlquiler(contrato, cuota, parte, datosFactura, archivo_url) {
  const esPaga = contrato.sentido === 'paga';
  const mes    = mesLargo(cuota.mes);
  const camp   = campaniaCort(cuota.mes);         // '2026/27'
  const vto    = ultimoDiaMes(cuota.mes);         // último día del mes de la cuota
  const monto  = datosFactura.monto;
  const concepto = `Alquiler ${contrato.nombre} – cuota ${cuota.numero} ${mes}`;

  if (esPaga) {
    return {
      fecha:      datosFactura.fecha || cuota.mes.slice(0, 10),
      proveedor:  parte ? parte.nombre : contrato.entidad,
      concepto,
      campo:      contrato.campo || null,
      monto,
      categoria:  'Arrendamientos Rurales',
      archivo_url,
      observaciones: JSON.stringify({
        tipo_factura:       'recibida',
        firma:              contrato.entidad,
        vencimiento:        vto,
        cuit_proveedor:     parte ? parte.cuit : null,
        numero_comprobante: datosFactura.numero || null,
        tipo_cambio:        0,
        campania:           camp,
        pago:               'Impaga',
        cantidad:           1,
        unidad:             'cuota',
        subtotal:           monto,
        pct_iva:            0,
        iva:                0,
        destino:            '',
        alquiler_cuota_id:  cuota.id,
      }),
    };
  } else {
    // cobra con requiere_factura: factura emitida
    return {
      fecha:      datosFactura.fecha || cuota.mes.slice(0, 10),
      proveedor:  parte ? parte.nombre : contrato.entidad,
      concepto,
      campo:      contrato.campo || null,
      monto,
      categoria:  concepto,
      archivo_url,
      observaciones: JSON.stringify({
        tipo_factura:       'emitida',
        firma:              contrato.entidad,
        vencimiento:        vto,
        cuit_cliente:       parte ? parte.cuit : null,
        numero_comprobante: datosFactura.numero || null,
        tipo_cambio:        0,
        campania:           camp,
        cobro:              'Pendiente',
        cantidad:           1,
        unidad:             'cuota',
        subtotal:           monto,
        pct_iva:            0,
        iva:                0,
        destino:            '',
        alquiler_cuota_id:  cuota.id,
      }),
    };
  }
}

// ── resumenCampania ────────────────────────────────────────────────────────────
// Pure: contratos[], cuotas[], docs[] (todos), campStr '2026/27'
// Devuelve { pagado, porPagar, porCobrar, retenciones, cuotasFaltantes[] }
function resumenCampania(contratos, cuotas, docs, campStr) {
  const contratosMap = {};
  contratos.forEach(c => { contratosMap[c.id] = c; });

  let pagado = 0, porPagar = 0, porCobrar = 0, retenciones = 0;
  const cuotasFaltantes = [];

  cuotas.forEach(cuota => {
    if (campania(cuota.mes) !== campStr) return;
    const contrato = contratosMap[cuota.contrato_id];
    if (!contrato) return;
    const docsCuota = docs.filter(d => d.cuota_id === cuota.id);
    const estado = estadoCuota(contrato, cuota, docsCuota);

    if (contrato.sentido === 'paga') {
      if (estado === 'Pagada') {
        pagado += cuota.neto ?? cuota.total ?? 0;
      } else if (cuota.total != null) {
        porPagar += cuota.neto != null ? cuota.neto : cuota.total;
      }
      retenciones += cuota.retencion || 0;
    } else {
      if (estado !== 'Pagada' && cuota.total != null) {
        porCobrar += cuota.total;
      }
    }

    const f = faltantes(contrato, cuota, docsCuota);
    if (f.length) cuotasFaltantes.push({ contrato, cuota, faltantes: f });
  });

  return { pagado, porPagar, porCobrar, retenciones, cuotasFaltantes };
}

// ── Export (node o browser) ───────────────────────────────────────────────────
if (typeof module !== 'undefined') {
  module.exports = { kgCuota, mesCuota, mesIndice, campania, totalCuota, netoCuota,
    generarCuotas, sumarMeses, fmtPesos, CUIT_GIRAUDO_SH, CUIT_FJG, estadoCuota, faltantes,
    importeEnLetras, ultimoDiaMes, mesLargo, armarBoletaDeAlquiler, resumenCampania,
    ALQ_TOLERANCIA_PAGO, unidadesContrato, indiceDe, precioQqDesdeTn, avisoRangoSoja,
    hectareasPagables, sumaAjustes, fmtCantidad };
}
