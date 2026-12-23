// Planilla de proyecciones: egresos, ingresos y saldo
// Ejecutar: node tests/test_proyecciones.js
'use strict';
const { armarPlanilla, antiguedad, itemsDeDetalle } = require('../js/contabilidad/proyecciones_calc.js');

let passed = 0, failed = 0;
function assert(label, got, expected) {
  if (JSON.stringify(got) === JSON.stringify(expected)) { console.log(`  ✅ ${label}`); passed++; }
  else { console.log(`  ❌ ${label} — esperado ${JSON.stringify(expected)}, obtenido ${JSON.stringify(got)}`); failed++; }
}

const HOY = new Date(2026, 11, 23, 22, 30);
const plan = datos => armarPlanilla({ hoy: HOY, ...datos });
const fila = (p, id) => [...p.egresos, ...p.ingresos].find(f => f.id === id);
const total = (p, id, col) => fila(p, id).celdas[col].total;
const suma = a => a.reduce((s, x) => s + x, 0);
// Filas con importe: { id: total }
const conImporte = p => Object.fromEntries([...p.egresos, ...p.ingresos].filter(f => f.total).map(f => [f.id, f.total]));
const boleta = (monto, categoria, obs) => ({ monto, categoria, proveedor: 'P', concepto: 'C', observaciones: JSON.stringify(obs) });

console.log('\n── ventana y filas ──');
const vacia = plan({});
assert('dic 2026 a nov 2027, sin vencido', [vacia.columnas.length, vacia.columnas[0], vacia.columnas[1], vacia.columnas[11]], [12, '2026-12', '2027-01', '2027-11']);
assert('orden de egresos', vacia.egresos.map(f => f.titulo), ['Facturas a pagar', 'Cheques emitidos', 'Costos fijos', 'Cuotas de créditos', 'Alquileres a pagar']);
assert('orden de ingresos', vacia.ingresos.map(f => f.titulo), ['Facturas emitidas a cobrar', 'Cheques recibidos', 'Alquileres a cobrar']);

console.log('\n── boletas ──');
const em = cobro => plan({ boletas: [boleta(1000, 'Soja', { tipo_factura: 'emitida', cobro, vencimiento: '2027-01-15' })] });
assert('emitida pendiente: solo ingreso', [conImporte(em('Pendiente')), suma(em('Pendiente').totalEgresos)], [{ emitidas: 1000 }, 0]);
assert('emitida cobrada: nada', conImporte(em('Cobrada')), {});
assert('emitida de un rubro fijo tampoco es egreso', conImporte(plan({ boletas: [boleta(5, 'Seguros', { tipo_factura: 'emitida', vencimiento: '2027-01-15' })] })), { emitidas: 5 });
const seg = plan({ boletas: [boleta(700, 'Seguros', { tipo_factura: 'recibida', pago: 'Impaga', vencimiento: '2027-02-10' })] });
assert('Seguros: una vez, en costos fijos', [conImporte(seg), suma(seg.totalEgresos)], [{ fijos: 700 }, 700]);
assert('recibida sin tipo (vieja) → facturas', conImporte(plan({ boletas: [boleta(50, 'Fletes', { vencimiento: '2026-12-01' })] })), { facturas: 50 });
assert('paga, sin vencimiento, nota de crédito y fuera de la ventana: nada', conImporte(plan({ boletas: [
  boleta(1, 'Fletes', { pago: 'Paga', vencimiento: '2027-01-01' }), boleta(1, 'Fletes', { vencimiento: '' }),
  boleta(1, 'Fletes', { tipo_factura: 'nota_credito', vencimiento: '2027-01-01' }), boleta(1, 'Fletes', { vencimiento: '2027-12-01' }),
  { monto: 1, observaciones: 'no es json' }, { monto: 1, observaciones: null }] })), {});

console.log('\n── vencido ──');
const ven = plan({ boletas: [boleta(300, 'Fletes', { vencimiento: '2026-11-30' })], costosFijos: [{ nombre: 'Sueldos', monto: 10, activo: true }] });
assert('noviembre cae en vencido', [ven.columnas.length, ven.columnas[0], total(ven, 'facturas', 'vencido')], [13, 'vencido', 300]);
assert('recurrentes: 12 meses iguales y nada en vencido', ven.columnas.map(c => total(ven, 'fijos', c)), [0, ...Array(12).fill(10)]);
assert('vencido el 1/12 es de diciembre', plan({ boletas: [boleta(1, 'Fletes', { vencimiento: '2026-12-01' })] }).columnas[0], '2026-12');

const viejas = ['2026-09-20', '2024-12-23', '2026-11-30', '2025-10-05', '2023-02-01', '2026-11-22'];
const pv = plan({ boletas: [...viejas, '2027-01-20', '2027-01-05'].map(v => boleta(1, 'Fletes', { vencimiento: v })) });
assert('detalle de vencido: de la más vieja a la más nueva, con antigüedad', itemsDeDetalle(fila(pv, 'facturas'), 'vencido', HOY).map(i => [i.fecha, i.antiguedad]), [
  ['2023-02-01', 'hace 3 años'], ['2024-12-23', 'hace 2 años'], ['2025-10-05', 'hace 14 meses'], ['2026-09-20', 'hace 3 meses'], ['2026-11-22', 'hace 1 mes'], ['2026-11-30', 'hace 23 días']]);
assert('otros meses: mismo orden de siempre, sin antigüedad', itemsDeDetalle(fila(pv, 'facturas'), '2027-01', HOY).map(i => [i.fecha, i.antiguedad]), [['2027-01-05', undefined], ['2027-01-20', undefined]]);
assert('límites de la antigüedad', [antiguedad('2024-12-24', HOY), antiguedad('2026-01-31', new Date(2026, 1, 28)), antiguedad('2026-11-30', new Date(2026, 11, 1))], ['hace 23 meses', 'hace 1 mes', 'hace 1 día']);

console.log('\n── cheques ──');
const ch = (tipo, estado, monto) => ({ tipo, estado, monto, fecha_cobro: '2027-03-05', contraparte: 'X' });
const pch = plan({ cheques: [ch('emitido', 'cartera', 11), ch('recibido', 'cartera', 22), ch('emitido', 'efectivizado', 100), ch('recibido', 'endosado', 100), ch('recibido', 'rechazado', 100)] });
assert('solo en cartera, cada uno en su lado', conImporte(pch), { cheques: 11, cheques_rec: 22 });
assert('contraparte en el detalle', fila(pch, 'cheques').celdas['2027-03'].items[0].contraparte, 'X');

console.log('\n── alquileres ──');
const contratos = [
  { id: 'ji2', nombre: 'José Ignacio 2', sentido: 'paga', serie_indice: 'soja_mes', activo: true },
  { id: 'mg2', nombre: 'María Gabriela 2', sentido: 'paga', serie_indice: 'soja_mes', activo: true },
  { id: 'mau', nombre: 'Pastaje Mauricio', sentido: 'cobra', serie_indice: 'novillo_mag', activo: true },
  { id: 'off', nombre: 'Inactivo', sentido: 'paga', serie_indice: 'soja_mes', activo: false },
];
const q = (id, contrato_id, mes, mes_indice, kg, extra = {}) => ({ id, contrato_id, mes, mes_indice, kg, indice: null, total: null, neto: null, retencion: null, fecha_pago: null, ...extra });
const indices = [
  { serie: 'soja_mes', mes: '2026-10-01', promedio: 50000 }, { serie: 'soja_mes', mes: '2026-11-01', promedio: 55178.889 },
  { serie: 'soja_mes', mes: '2026-09-01', promedio: 1 }, { serie: 'soja_semana', mes: '2026-12-01', promedio: 99999 }];
const alq = (cuotas, extra = {}) => plan({ contratos, cuotas, indices, ...extra });
const real = alq([q('a', 'ji2', '2026-12-01', '2026-11-01', 123.125), q('b', 'mg2', '2026-12-01', '2026-11-01', 123.125)]);
assert('diciembre real: 6.793.900,71 cada una', fila(real, 'alq_pagar').celdas['2026-12'].items.map(i => i.monto), [6793900.71, 6793900.71]);
assert('con el índice de su mes no es estimada', fila(real, 'alq_pagar').celdas['2026-12'].estimado, false);
const est = alq([q('a', 'ji2', '2027-03-01', '2027-02-01', 100)], { ajustes: [{ cuota_id: 'a', tipo: 'descuento', monto: 1000 }, { cuota_id: 'a', tipo: 'ajuste_favor', monto: 100 }, { cuota_id: 'z', tipo: 'descuento', monto: 5 }] });
assert('sin índice: último de su serie, con ajustes', [total(est, 'alq_pagar', '2027-03'), fila(est, 'alq_pagar').celdas['2027-03'].estimado], [5516988.9, true]);
const sin = alq([q('m', 'mau', '2026-12-01', '2026-12-01', 496), q('m2', 'mau', '2027-01-01', '2027-01-01', 496), q('m3', 'mau', '2029-01-01', '2029-01-01', 496)]);
assert('serie sin índices: 0 y aviso (solo las de la ventana)', [conImporte(sin), sin.avisos], [{}, ['2 cuotas sin ningún índice cargado no están sumadas: Pastaje\u00a0Mauricio\u00a0(2)']]);
const variasSin = plan({ contratos: [...contratos, { id: 'az', nombre: 'Campo Azcona', sentido: 'paga', activo: true }], cuotas: [
  q('1', 'ji2', '2026-12-01', '2026-11-01', 1), q('2', 'az', '2026-12-01', '2026-11-01', 1), q('3', 'ji2', '2027-03-01', '2027-02-01', 1),
  q('4', 'mg2', '2026-10-01', '2026-09-01', 1), q('5', 'off', '2026-12-01', '2026-11-01', 1), q('6', 'az', '2026-12-01', '2026-11-01', 1, { fecha_pago: '2026-12-02' })] });
assert('el aviso agrupa por contrato (sin inactivos ni pagadas)', variasSin.avisos,
  ['4 cuotas sin ningún índice cargado no están sumadas: Campo\u00a0Azcona\u00a0(1), José Ignacio\u00a02\u00a0(2), María Gabriela\u00a02\u00a0(1)']);
assert('una sola: en singular', alq([q('m', 'mau', '2026-12-01', '2026-12-01', 1)]).avisos, ['1 cuota sin ningún índice cargado no está sumada: Pastaje\u00a0Mauricio\u00a0(1)']);
assert('Mauricio es ingreso', conImporte(alq([q('m', 'mau', '2026-12-01', '2026-12-01', 10, { indice: 5, total: 50, neto: 50 })])), { alq_cobrar: 50 });
assert('con fecha_pago o contrato inactivo: nada', conImporte(alq([
  q('a', 'ji2', '2026-12-01', '2026-11-01', 100, { neto: 500, indice: 5, fecha_pago: '2026-12-10' }), q('o', 'off', '2026-12-01', '2026-11-01', 100)])), {});
const parcial = pagos => alq([q('a', 'ji2', '2026-12-01', '2026-11-01', 100, { indice: 100, total: 10000, neto: 9000 })],
  { documentos: [...pagos.map(monto => ({ cuota_id: 'a', tipo: 'comprobante', monto })), { cuota_id: 'a', tipo: 'factura', monto: 10000 }, { cuota_id: 'z', tipo: 'comprobante', monto: 1 }] });
assert('pagos parciales: el saldo', conImporte(parcial([3000, 2000])), { alq_pagar: 4000 });
assert('pagos que cubren el neto: nada', conImporte(parcial([9000])), {});
assert('parcial de meses anteriores → vencido', total(alq([q('a', 'ji2', '2026-10-01', '2026-09-01', 1, { indice: 1, neto: 800 })], { documentos: [{ cuota_id: 'a', tipo: 'comprobante', monto: 300 }] }), 'alq_pagar', 'vencido'), 500);
const doble = alq([q('a', 'ji2', '2026-12-01', '2026-11-01', 100, { indice: 100, total: 10000, neto: 10000 })], { boletas: [
  boleta(10000, 'Arrendamientos Rurales', { tipo_factura: 'recibida', pago: 'Impaga', vencimiento: '2026-12-31', alquiler_cuota_id: 'a' }),
  boleta(77, 'Alquiler', { tipo_factura: 'emitida', cobro: 'Pendiente', vencimiento: '2026-12-31', alquiler_cuota_id: 'm' })] });
assert('la boleta del alquiler no suma, la cuota una vez', [conImporte(doble), suma(doble.totalEgresos)], [{ alq_pagar: 10000 }, 10000]);

console.log('\n── créditos ──');
const cred = extra => ({ banco: 'B', titular: 'T', activo: true, fecha_inicio: '2026-10-15', cuotas_total: 4, cuotas_pagadas: 1, monto_total: 400, monto_cuota: 100, frecuencia_cuota: 'mensual', sistema: 'frances', moneda: 'ARS', ...extra });
const pesos = plan({ creditos: [cred()] });
assert('pesos: la impaga de nov en vencido, dic y ene', pesos.columnas.slice(0, 4).map(c => total(pesos, 'creditos', c)), [100, 100, 100, 0]);
assert('fecha y número de la cuota', [fila(pesos, 'creditos').celdas['2026-12'].items[0].fecha, fila(pesos, 'creditos').celdas['2026-12'].items[0].num], ['2026-12-15', 3]);
const usd = plan({ creditos: [cred({ moneda: 'USD', moneda_pago: 'ARS' })] });
assert('USD sin tipo de cambio: no suma y avisa', [conImporte(usd), usd.avisos], [{}, ['3 cuotas de créditos en USD sin tipo de cambio no están sumadas']]);
const tc = plan({ creditos: [cred({ moneda: 'USD', moneda_pago: 'ARS', tc_valor: 1500 })] });
assert('USD con tipo de cambio: convierte', [total(tc, 'creditos', '2026-12'), tc.avisos], [150000, []]);
assert('en pesos aunque se pague en USD: no se multiplica', total(plan({ creditos: [cred({ moneda_pago: 'USD', tc_valor: 1500 })] }), 'creditos', '2026-12'), 100);
assert('alemán TNA 12%: interés sobre el saldo', total(plan({ creditos: [cred({ sistema: 'aleman', tasa_interes: 12, tipo_tasa: 'TNA' })] }), 'creditos', '2026-12'), 102);

console.log('\n── costos fijos en USD ──');
const cfUsd = plan({ costosFijos: [{ nombre: 'Soft', monto: 20, moneda: 'USD', activo: true }] });
assert('no se suma como pesos y avisa', [conImporte(cfUsd), cfUsd.avisos], [{}, ['1 costo fijo en USD no está sumado (no tiene tipo de cambio)']]);

console.log('\n── saldos ──');
const s = plan({ costosFijos: [{ nombre: 'Sueldos', monto: 100, activo: true }],
  boletas: [boleta(50, 'Fletes', { vencimiento: '2026-10-01' }), boleta(1000.55, 'Soja', { tipo_factura: 'emitida', vencimiento: '2027-01-15' })] });
assert('saldo del mes = ingresos − egresos', s.saldoMes.slice(0, 4), [-50, -100, 900.55, -100]);
assert('acumulado desde vencido, con negativos', s.saldoAcumulado.slice(0, 4), [-50, -150, 750.55, 650.55]);
assert('el último acumulado es ingresos − egresos', s.saldoAcumulado[12], Math.round((suma(s.totalIngresos) - suma(s.totalEgresos)) * 100) / 100);
assert('total de la fila', fila(s, 'fijos').total, 1200);

console.log(`\n${passed} OK, ${failed} fallidos`);
process.exit(failed ? 1 : 0);
