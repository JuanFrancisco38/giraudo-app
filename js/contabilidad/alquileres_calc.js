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
  const mesR = ((total % 12) + 12) % 12 + 1; // total puede ser negativo (enero − 1)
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

// ── Pagos parciales ───────────────────────────────────────────────────────────
function pagadoCuota(docs) {
  return Math.round((docs || []).filter(d => d.tipo === 'comprobante')
    .reduce((s, d) => s + (Number(d.monto) || 0), 0) * 100) / 100;
}

function saldoCuota(neto, pagado) {
  const s = Math.round((neto - pagado) * 100) / 100;
  return s <= ALQ_TOLERANCIA_PAGO ? 0 : s;
}

// ── Liquidación de soja: contenido ────────────────────────────────────────────
// Devuelve los bloques del PDF en orden: [{ titulo, filas: [[concepto, valor]] }]. Sin DOM.
function bloquesLiquidacionSoja({ tipoLiq, contrato, cuota, parte, indiceObj, ajustes, docFactura, docRetencion }) {
  const num = n => (Number(n) || 0).toLocaleString('es-AR', { maximumFractionDigits: 4 });
  const precio = n => (Number(n) || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  const fecha = f => f ? f.slice(8, 10) + '/' + f.slice(5, 7) + '/' + f.slice(0, 4) : '';
  const mes = m => { const t = mesLargo(m); return t.charAt(0).toUpperCase() + t.slice(1); };
  const cuitDe = e => e === 'Francisco J. Giraudo' ? CUIT_FJG : (e === 'Giraudo SH' ? CUIT_GIRAUDO_SH : null);
  const persona = (nombre, cuit) => nombre + (cuit ? ' · CUIT ' + cuit : '');
  const paga = contrato.sentido !== 'cobra';
  const propia = persona(contrato.entidad, cuitDe(contrato.entidad));
  const otra = persona(parte ? parte.nombre : '-', parte && parte.cuit);
  const meses = contrato.meses_entre_cuotas || 1;
  const bloques = [];

  const partes = [['Quien paga', paga ? propia : otra], ['Quien cobra', paga ? otra : propia],
    ['Contrato', contrato.nombre]];
  if (contrato.campo || contrato.lotes)
    partes.push(['Campo', (contrato.campo || '-') + (contrato.lotes ? ' · Lotes ' + contrato.lotes : '')]);
  if (contrato.fecha_inicio || contrato.fecha_fin)
    partes.push(['Vigencia', (fecha(contrato.fecha_inicio) || '-') + ' al ' + (fecha(contrato.fecha_fin) || '-')]);
  partes.push(['Cuota', 'N° ' + cuota.numero + ' de ' + contrato.cantidad_cuotas]);
  partes.push(['Período que cubre', meses > 1 ? mes(cuota.mes) + ' – ' + mes(sumarMeses(cuota.mes, meses - 1)) : mes(cuota.mes)]);
  bloques.push({ titulo: 'Partes', filas: partes });

  const ha = hectareasPagables(contrato);
  if (Number(contrato.has_totales) > 0) {
    const monte = Number(contrato.has_monte) || 0, canal = Number(contrato.has_canal_bajo) || 0;
    const sup = [
      ['Hectáreas totales del campo', num(contrato.has_totales) + ' ha'],
      ['menos Monte', '– ' + num(monte) + ' ha'],
      ['menos Canal / Bajo', '– ' + num(canal) + ' ha'],
      ['Hectáreas efectivas', num(contrato.has_totales - monte - canal) + ' ha'],
    ];
    if (contrato.fraccion_den > 0)
      sup.push(['Parte que le corresponde', contrato.fraccion_num + '/' + contrato.fraccion_den]);
    sup.push(['Hectáreas a pagar', num(ha) + ' ha']);
    bloques.push({ titulo: 'Superficie', filas: sup });
  }

  const anual = contrato.base === 'anual';
  const alq = [['Alquiler acordado', num(contrato.kg_por_ha) + ' qq de soja por hectárea por ' + (anual ? 'año' : 'mes')]];
  if (anual) {
    alq.push(['Quintales anuales (' + num(ha) + ' ha × ' + num(contrato.kg_por_ha) + ' qq)', num(ha * contrato.kg_por_ha) + ' qq']);
    alq.push(['Quintales de esta cuota (÷ ' + num(12 / meses) + ')', num(cuota.kg) + ' qq']);
  } else {
    alq.push(['Quintales de esta cuota (' + num(ha) + ' ha × ' + num(contrato.kg_por_ha) + ' qq' + (meses > 1 ? ' × ' + meses + ' meses' : '') + ')', num(cuota.kg) + ' qq']);
  }
  bloques.push({ titulo: 'Alquiler', filas: alq });

  const semana = contrato.serie_indice === 'soja_semana';
  const rango = indiceObj && indiceObj.periodo_desde
    ? ' del ' + fecha(indiceObj.periodo_desde) + ' al ' + fecha(indiceObj.periodo_hasta)
    : ' de ' + mesLargo(cuota.mes_indice);
  // Manda el índice congelado en la cuota; el $/tn de la captura solo si coincide con él.
  const porTn = indiceObj && indiceObj.valor_origen && precioQqDesdeTn(indiceObj.valor_origen) === Number(cuota.indice)
    ? Number(indiceObj.valor_origen) : Math.round(cuota.indice * 1000) / 100;
  bloques.push({ titulo: 'Cotización', filas: [
    ['Soja – Rosario · Pizarra Granar · promedio de ' + (semana ? 'la semana hábil' : 'los días hábiles') + rango + (semana ? '' : ' (mes completo)'), ''],
    ['Precio por tonelada', '$ ' + precio(porTn)],
    ['Precio por quintal (÷ 10)', '$ ' + precio(cuota.indice)],
  ] });

  const liq = [['Total de la cuota (' + num(cuota.kg) + ' qq × $ ' + precio(cuota.indice) + ')', fmtPesos(cuota.total)]];
  const conFecha = a => a.concepto + (a.fecha ? ' (' + fecha(a.fecha) + ')' : '');
  (ajustes || []).filter(a => a.tipo !== 'ajuste_favor').forEach(a => liq.push(['Descuento: ' + conFecha(a), '– ' + fmtPesos(a.monto)]));
  (ajustes || []).filter(a => a.tipo === 'ajuste_favor').forEach(a => liq.push(['Ajuste a favor: ' + conFecha(a), '+ ' + fmtPesos(a.monto)]));
  if (tipoLiq === 'final' && docFactura) {
    liq.push(['Factura' + (docFactura.numero ? ' ' + docFactura.numero : '') + (docFactura.fecha ? ' del ' + fecha(docFactura.fecha) : ''),
      docFactura.monto != null ? fmtPesos(docFactura.monto) : '-']);
  }
  if (cuota.retencion) {
    const cert = docRetencion && docRetencion.numero ? ' – Certificado ' + docRetencion.numero : '';
    liq.push(['Retención Impuesto a las Ganancias' + cert, '– ' + fmtPesos(cuota.retencion)]);
  }
  bloques.push({ titulo: 'Liquidación', filas: liq });
  return bloques;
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
        porPagar += saldoCuota(cuota.neto != null ? cuota.neto : cuota.total, pagadoCuota(docsCuota));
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
    hectareasPagables, sumaAjustes, fmtCantidad, pagadoCuota, saldoCuota, bloquesLiquidacionSoja };
}
