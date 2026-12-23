// proyecciones_calc.js — Planilla de proyecciones: egresos, ingresos y saldo por mes. Puro: sin DOM ni red.
// Cada importe se cuenta una sola vez: los alquileres salen de sus cuotas (nunca de la boleta) y
// las boletas de rubros fijos van a "Costos fijos", no a "Facturas a pagar".
// En el navegador usa las globales de alquileres_calc.js y alquileres_calendario.js; en node las carga acá.
if (typeof module !== 'undefined' && typeof montoCuotaCalendario === 'undefined') {
  Object.assign(globalThis, require('./alquileres_calc.js'), require('./alquileres_calendario.js'));
}

const RUBROS_FIJOS = ['Arrendamientos Rurales', 'Servicios Profesionales', 'Seguros', 'Servicios Energéticos'];
const PROY_VENCIDO = 'vencido';
const PROY_MESES_FREC = { mensual: 1, trimestral: 3, semestral: 6, anual: 12 };

const _proyR2 = n => Math.round(n * 100) / 100;
const _proyMes = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

// Los 12 meses 'yyyy-mm' a partir del de `hoy` (Date, fecha local)
function mesesProyeccion(hoy) {
  return Array.from({ length: 12 }, (_, i) => _proyMes(new Date(hoy.getFullYear(), hoy.getMonth() + i, 1)));
}

function _proyObs(boleta) {
  try { return JSON.parse(boleta.observaciones || '{}') || {}; } catch (e) { return {}; }
}

// Cuotas impagas de un crédito, en pesos. monto null: está en dólares y no hay tipo de cambio.
function cuotasDeCredito(r) {
  if (!r.fecha_inicio || !r.cuotas_total || !r.monto_cuota) return [];
  const salto = PROY_MESES_FREC[r.frecuencia_cuota || 'mensual'] || 1;
  const inicio = new Date(r.fecha_inicio.slice(0, 10) + 'T12:00:00');

  let tasaPeriodo = 0;
  if (r.tasa_interes && r.sistema === 'aleman') {
    const t = r.tasa_interes / 100;
    if (r.tipo_tasa === 'TEA') tasaPeriodo = Math.pow(1 + t, salto / 12) - 1;
    else if (r.tipo_tasa === 'TEM') tasaPeriodo = Math.pow(1 + t, salto) - 1;
    else tasaPeriodo = t * (salto / 12);
  }
  const capitalFijo = r.monto_total / r.cuotas_total;

  // Lo que manda es la moneda del crédito: si está en pesos, la cuota ya es el importe en pesos
  const enPesos = (r.moneda || 'ARS') === 'ARS';
  const cambio = enPesos ? 1 : Number(r.tc_valor) || null;

  const cuotas = [];
  for (let i = r.cuotas_pagadas || 0; i < r.cuotas_total; i++) {
    const f = new Date(inicio.getFullYear(), inicio.getMonth() + i * salto, inicio.getDate());
    const monto = tasaPeriodo ? capitalFijo + (r.monto_total - capitalFijo * i) * tasaPeriodo : Number(r.monto_cuota);
    cuotas.push({ fecha: `${_proyMes(f)}-${String(f.getDate()).padStart(2, '0')}`,
      banco: r.banco, titular: r.titular, num: i + 1, total: r.cuotas_total,
      monto: cambio ? monto * cambio : null });
  }
  return cuotas;
}

// El índice cargado más reciente de la serie del contrato
function ultimoIndiceDe(indices, contrato) {
  return (indices || []).filter(x => indiceDe([x], contrato, x.mes))
    .reduce((ult, x) => !ult || x.mes > ult.mes ? x : ult, null);
}

// Lo que falta pagar o cobrar de una cuota de alquiler. monto null: su serie no tiene ningún índice.
// estimado: no está cargado el índice de su mes y se usó el último de la serie.
function saldoCuotaProyectado({ contrato, cuota, documentos, ajustes, indices }) {
  let neto = cuota.neto, estimado = false;
  if (neto == null) {
    let indiceObj = null;
    if (cuota.indice == null) {
      indiceObj = indiceDe(indices, contrato, cuota.mes_indice);
      if (!indiceObj) { indiceObj = ultimoIndiceDe(indices, contrato); estimado = !!indiceObj; }
    }
    neto = montoCuotaCalendario({ contrato, cuota, indiceObj, ajustes }).monto;
  }
  return { monto: neto == null ? null : saldoCuota(Number(neto), pagadoCuota(documentos)), estimado };
}

// 'hace 23 días' · 'hace 3 meses' · 'hace 14 meses' · 'hace 2 años' (desde los 24 meses), en meses cumplidos
function antiguedad(fecha, hoy) {
  const [a, m, d] = fecha.slice(0, 10).split('-').map(Number);
  const cumplido = hoy.getDate() >= Math.min(d, new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0).getDate());
  const meses = (hoy.getFullYear() - a) * 12 + hoy.getMonth() + 1 - m - (cumplido ? 0 : 1);
  const hace = (n, uno, varios) => `hace ${n} ${n === 1 ? uno : varios}`;
  if (meses >= 24) return hace(Math.floor(meses / 12), 'año', 'años');
  if (meses >= 1) return hace(meses, 'mes', 'meses');
  return hace(Math.round((Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()) - Date.UTC(a, m - 1, d)) / 864e5), 'día', 'días');
}

// Ítems de una celda para mostrar, de la fecha más vieja a la más nueva. En Vencido llevan su antigüedad.
function itemsDeDetalle(fila, columna, hoy) {
  return [...fila.celdas[columna].items]
    .sort((a, b) => (a.fecha || '').localeCompare(b.fecha || ''))
    .map(i => columna === PROY_VENCIDO ? { ...i, antiguedad: antiguedad(i.fecha, hoy) } : i);
}

function armarPlanilla({ hoy, boletas = [], cheques = [], costosFijos = [], creditos = [], contratos = [],
  cuotas = [], documentos = [], ajustes = [], indices = [] }) {
  const meses = mesesProyeccion(hoy);
  const todas = [PROY_VENCIDO, ...meses];
  const avisos = [];

  const fila = (id, titulo) => ({ id, titulo, total: 0,
    celdas: Object.fromEntries(todas.map(c => [c, { total: 0, items: [], estimado: false }])) });
  // Columna de una fecha 'yyyy-mm…': lo anterior al mes actual es vencido; null si no hay fecha o cae después de la ventana
  const columnaDe = fecha => {
    const mes = (String(fecha || '').match(/^\d{4}-\d{2}(?=-)/) || [])[0];
    if (!mes) return null;
    return mes < meses[0] ? PROY_VENCIDO : meses.includes(mes) ? mes : null;
  };
  const sumar = (f, columna, item) => {
    if (!columna || !item.monto) return;
    const celda = f.celdas[columna];
    celda.items.push(item);
    celda.total += item.monto;
    if (item.estimado) celda.estimado = true;
  };

  const facturas = fila('facturas', 'Facturas a pagar');
  const chEmitidos = fila('cheques', 'Cheques emitidos');
  const fijos = fila('fijos', 'Costos fijos');
  const creds = fila('creditos', 'Cuotas de créditos');
  const alqPagar = fila('alq_pagar', 'Alquileres a pagar');
  const emitidas = fila('emitidas', 'Facturas emitidas a cobrar');
  const chRecibidos = fila('cheques_rec', 'Cheques recibidos');
  const alqCobrar = fila('alq_cobrar', 'Alquileres a cobrar');

  // ── Boletas (recibidas y emitidas están en la misma tabla; las notas no se cuentan) ──
  boletas.forEach(b => {
    const obs = _proyObs(b);
    if (obs.alquiler_cuota_id) return;
    const item = { fecha: obs.vencimiento, proveedor: b.proveedor, concepto: b.concepto, categoria: b.categoria, monto: Number(b.monto) || 0 };
    if (obs.tipo_factura === 'emitida') {
      if (obs.cobro !== 'Cobrada') sumar(emitidas, columnaDe(obs.vencimiento), item);
    } else if (!obs.tipo_factura || obs.tipo_factura === 'recibida') {
      if (obs.pago !== 'Paga') sumar(RUBROS_FIJOS.includes(b.categoria) ? fijos : facturas, columnaDe(obs.vencimiento), item);
    }
  });

  // ── Cheques ──
  cheques.filter(c => c.estado === 'cartera').forEach(c => {
    const f = c.tipo === 'emitido' ? chEmitidos : c.tipo === 'recibido' ? chRecibidos : null;
    if (f) sumar(f, columnaDe(c.fecha_cobro), { fecha: c.fecha_cobro, contraparte: c.contraparte, banco: c.banco, numero: c.numero, monto: Number(c.monto) || 0 });
  });

  // ── Costos fijos recurrentes: todos los meses, nunca en vencido ──
  const activos = costosFijos.filter(c => c.activo !== false);
  const enPesos = activos.filter(c => (c.moneda || 'ARS') === 'ARS');
  enPesos.forEach(c => meses.forEach(m => sumar(fijos, m, { fecha: null, proveedor: c.nombre, concepto: 'Recurrente mensual', categoria: null, monto: Number(c.monto) || 0 })));
  const fijosUSD = activos.length - enPesos.length;
  if (fijosUSD) avisos.push(fijosUSD === 1 ? '1 costo fijo en USD no está sumado (no tiene tipo de cambio)'
    : `${fijosUSD} costos fijos en USD no están sumados (no tienen tipo de cambio)`);

  // ── Créditos ──
  let credSinTC = 0;
  creditos.filter(c => c.activo !== false).flatMap(cuotasDeCredito).forEach(q => {
    const columna = columnaDe(q.fecha);
    if (columna && q.monto == null) credSinTC++;
    else sumar(creds, columna, q);
  });
  if (credSinTC) avisos.push(credSinTC === 1 ? '1 cuota de créditos en USD sin tipo de cambio no está sumada'
    : `${credSinTC} cuotas de créditos en USD sin tipo de cambio no están sumadas`);

  // ── Alquileres ──
  const contratoDe = new Map(contratos.filter(c => c.activo).map(c => [c.id, c]));
  const sinIndice = new Map(); // contrato → cuántas cuotas
  cuotas.forEach(cuota => {
    const contrato = contratoDe.get(cuota.contrato_id);
    const columna = columnaDe(cuota.mes);
    if (!contrato || !columna || cuota.fecha_pago) return;
    const deCuota = filas => filas.filter(x => x.cuota_id === cuota.id);
    const { monto, estimado } = saldoCuotaProyectado({ contrato, cuota, documentos: deCuota(documentos), ajustes: deCuota(ajustes), indices });
    if (monto == null) { sinIndice.set(contrato, (sinIndice.get(contrato) || 0) + 1); return; }
    sumar(contrato.sentido === 'cobra' ? alqCobrar : alqPagar, columna, { fecha: ultimoDiaMes(cuota.mes), contrato, kg: cuota.kg, monto, estimado });
  });
  if (sinIndice.size) {
    const n = [...sinIndice.values()].reduce((s, x) => s + x, 0);
    // Espacios duros: al partirse el renglón, "1 (4)" no queda separado de "José Ignacio"
    const cuales = [...sinIndice].map(([c, cant]) => `${c.nombre} (${cant})`.replace(/ (?=\S+ \(\d+\)$)| (?=\(\d+\)$)/g, '\u00a0')).sort((a, b) => a.localeCompare(b, 'es')).join(', ');
    avisos.push((n === 1 ? '1 cuota sin ningún índice cargado no está sumada' : `${n} cuotas sin ningún índice cargado no están sumadas`) + ': ' + cuales);
  }

  // ── Totales ──
  const egresos = [facturas, chEmitidos, fijos, creds, alqPagar];
  const ingresos = [emitidas, chRecibidos, alqCobrar];
  const filas = [...egresos, ...ingresos];
  filas.forEach(f => Object.values(f.celdas).forEach(c => { c.total = _proyR2(c.total); }));
  const hayVencido = filas.some(f => f.celdas[PROY_VENCIDO].total !== 0);
  const columnas = hayVencido ? todas : meses;
  filas.forEach(f => {
    if (!hayVencido) delete f.celdas[PROY_VENCIDO];
    f.total = _proyR2(columnas.reduce((s, c) => s + f.celdas[c].total, 0));
  });
  const totalDe = grupo => columnas.map(c => _proyR2(grupo.reduce((s, f) => s + f.celdas[c].total, 0)));
  const totalEgresos = totalDe(egresos), totalIngresos = totalDe(ingresos);
  const saldoMes = columnas.map((_, i) => _proyR2(totalIngresos[i] - totalEgresos[i]));
  let corrido = 0;
  const saldoAcumulado = saldoMes.map(s => (corrido = _proyR2(corrido + s)));

  return { columnas, egresos, totalEgresos, ingresos, totalIngresos, saldoMes, saldoAcumulado, avisos };
}

if (typeof module !== 'undefined') {
  module.exports = { RUBROS_FIJOS, PROY_VENCIDO, mesesProyeccion, cuotasDeCredito, ultimoIndiceDe, saldoCuotaProyectado, antiguedad, itemsDeDetalle, armarPlanilla };
}
