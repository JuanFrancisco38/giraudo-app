// Calendario de vencimientos de alquileres
// Ejecutar: node tests/test_alq_calendario.js
'use strict';
global.fmtNum = n => (Number(n) || 0).toLocaleString('es-AR', { maximumFractionDigits: 0 }); // como en core.js
const { construirCalendario, fmtMontoCorto } = require('../js/contabilidad/alquileres_calendario.js');

let passed = 0, failed = 0;
function assert(label, got, expected) {
  if (JSON.stringify(got) === JSON.stringify(expected)) { console.log(`  ✅ ${label}`); passed++; }
  else { console.log(`  ❌ ${label} — esperado ${JSON.stringify(expected)}, obtenido ${JSON.stringify(got)}`); failed++; }
}

const soja = (id, nombre, serie, extra = {}) => ({ id, nombre, sentido: 'paga', serie_indice: serie, requiere_factura: true, activo: true, ...extra });
const contratos = [
  soja('ji1', 'José Ignacio 1', 'soja_semana'), soja('ji2', 'José Ignacio 2', 'soja_mes'),
  soja('mg1', 'María Gabriela 1', 'soja_semana'), soja('mg2', 'María Gabriela 2', 'soja_mes'),
  { id: 'mau', nombre: 'Pastaje Mauricio', sentido: 'cobra', requiere_factura: true, activo: true },
  { id: 'az', nombre: 'Campo Azcona', sentido: 'paga', requiere_factura: true, activo: true },
  soja('off', 'Inactivo', 'soja_mes', { activo: false }),
];
const cuota = (id, contrato_id, mes, mes_indice, kg, extra = {}) =>
  ({ id, contrato_id, mes, mes_indice, kg, indice: null, total: null, neto: null, retencion: null, fecha_pago: null, ...extra });
const cuotas = [
  cuota('ji2d', 'ji2', '2026-12-01', '2026-11-01', 123.125),
  cuota('mg2d', 'mg2', '2026-12-01', '2026-11-01', 123.125),
  cuota('ji1e', 'ji1', '2027-01-01', '2026-12-01', 86.1875),
  cuota('mg1e', 'mg1', '2027-01-01', '2026-12-01', 86.1875),
  cuota('ji2m', 'ji2', '2027-03-01', '2027-02-01', 123.125),
  cuota('mau', 'mau', '2026-12-01', '2026-12-01', 496),
  cuota('azm', 'az', '2027-03-01', '2027-02-01', 27800),
  cuota('azp', 'az', '2026-11-01', '2026-10-01', 6950, { indice: 4000, total: 27800000, neto: 27800000, fecha_pago: '2026-11-20' }),
  cuota('azv', 'az', '2026-11-01', '2026-10-01', 6950),
  cuota('off', 'off', '2026-12-01', '2026-11-01', 100),
];
const indices = [{ serie: 'soja_mes', mes: '2026-11-01', promedio: 55178.889 }];
const cal = (extra = {}) => construirCalendario({ contratos, cuotas, documentos: [], ajustes: [], indices, hoy: new Date(2026, 11, 22), ...extra });
const mes = (c, m) => c.find(x => x.mes === m);
const item = (c, m, id) => mes(c, m).items.find(x => x.cuota.id === id);

console.log('\n── ventana ──');
const c = cal();
assert('12 meses, nov 2026 a oct 2027', [c.length, c[0].mes, c[11].mes], [12, '2026-11', '2027-10']);
assert('dic 2026 es el actual', c.filter(x => x.esActual).map(x => x.mes), ['2026-12']);
assert('desde +1 arranca en ene 2027', cal({ desde: 1 })[0].mes, '2027-01');
assert('desde -2 arranca en oct 2026', cal({ desde: -2 })[0].mes, '2026-10');

console.log('\n── diciembre 2026 ──');
const dic = mes(c, '2026-12');
assert('monto de cada una', [item(c, '2026-12', 'ji2d').monto, item(c, '2026-12', 'mg2d').monto], [6793900.71, 6793900.71]);
assert('total a pagar', dic.totalPagar, 13587801.42);
assert('cuenta 2 a pagar y 1 cobro', [dic.nPagar, dic.nCobrar, dic.nSinMonto], [2, 1, 0]);
assert('corto y estimado', item(c, '2026-12', 'ji2d').texto, '$ 6,79 M est.');
assert('falta factura', [item(c, '2026-12', 'ji2d').estado, item(c, '2026-12', 'ji2d').etiqueta], ['falta', 'Falta factura']);
const conFactura = cal({ documentos: [{ cuota_id: 'ji2d', tipo: 'factura' }] });
assert('con factura → pendiente', [item(conFactura, '2026-12', 'ji2d').estado, item(conFactura, '2026-12', 'ji2d').etiqueta], ['pendiente', 'Facturada']);
assert('cobro no suma', [item(c, '2026-12', 'mau').estado, dic.totalPagar], ['cobro', 13587801.42]);
assert('inactivo no aparece', dic.items.some(x => x.contrato.id === 'off'), false);
const conDesc = cal({ ajustes: [{ cuota_id: 'ji2d', tipo: 'descuento', monto: 100000 }] });
assert('descuento baja el monto', item(conDesc, '2026-12', 'ji2d').monto, 6693900.71);

console.log('\n── meses siguientes ──');
const ene = item(c, '2027-01', 'ji1e');
assert('sin índice: cantidad', [ene.monto, ene.texto], [null, '86,1875 qq est.']);
assert('falta índice y factura', [ene.estado, ene.etiqueta], ['falta', 'Falta índice · Falta factura']);
assert('enero sin monto', [mes(c, '2027-01').nSinMonto, mes(c, '2027-01').totalPagar], [2, null]);
assert('marzo estimada', item(c, '2027-03', 'ji2m').estado, 'estimada');
assert('novillo en kg', item(c, '2027-03', 'azm').texto, '27.800 kg est.');
assert('pagada', item(c, '2026-11', 'azp').estado, 'pagada');
assert('noviembre sin pagar → vencida', item(c, '2026-11', 'azv').estado, 'vencida');

console.log('\n── cambio de año (hoy 5/1/2027) ──');
const e = cal({ hoy: new Date(2027, 0, 5) });
assert('arranca dic 2026', e[0].mes, '2026-12');
assert('enero es el actual', e.filter(x => x.esActual).map(x => x.mes), ['2027-01']);
assert('diciembre sin pagar → vencida', item(e, '2026-12', 'ji2d').estado, 'vencida');

console.log('\n── formato corto ──');
assert('millones', fmtMontoCorto(6793900.71), '$ 6,79 M');
assert('miles', fmtMontoCorto(850000), '$ 850 mil');
assert('pesos', fmtMontoCorto(950), '$ 950');
assert('999.999 pasa a millones', fmtMontoCorto(999999), '$ 1,00 M');

console.log(`\n${passed} pasados · ${failed} fallidos`);
if (failed) process.exit(1);
