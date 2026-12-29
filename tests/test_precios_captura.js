// Precios desde captura: validación de lo que devuelve la IA
// Ejecutar: node tests/test_precios_captura.js
'use strict';
const { armarFilasPrecios } = require('../js/mercado/precios_calc.js');
let passed = 0, failed = 0;
function assert(label, got, expected) {
  if (JSON.stringify(got) === JSON.stringify(expected)) { console.log(`  ✅ ${label}`); passed++; }
  else { console.log(`  ❌ ${label} — esperado ${JSON.stringify(expected)}, obtenido ${JSON.stringify(got)}`); failed++; }
}
const HOY = '2026-12-28';
const fila = (extra) => ({ texto: 'Novillos', detalle: '', precio: 3200, unidad: '$/kg', producto: 'Novillo', ...extra });

const canuelas = armarFilasPrecios({ fecha: '2026-12-24', fuente: 'De Campo a Campo', filas: [
  fila({ detalle: 'mín 3000 · máx 3400', precio: 3215.5 }),
  fila({ texto: 'Toros', producto: 'toro', precio: 2100 }),
  fila({ texto: 'MEJ', producto: null }),
] }, HOY);
assert('Cañuelas: promedio y mín/máx en el detalle', [canuelas.filas[0].precio, canuelas.filas[0].detalle], [3215.5, 'mín 3000 · máx 3400']);
assert('fecha y fuente de la captura', [canuelas.filas[0].fecha, canuelas.filas[0].fuente], ['2026-12-24', 'De Campo a Campo']);
assert('tildadas solo las mapeadas', canuelas.filas.map(f => [f.producto, f.tildada]), [['Novillo', true], ['Toro', true], [null, false]]);

const inv = armarFilasPrecios({ fecha: null, fuente: 'x', filas: [
  fila({ producto: 'Ternero invernada', detalle: '160-180 kg', precio: 5200 }),
  fila({ producto: 'Ternero invernada', detalle: '180-200 kg', precio: 5000 }),
  fila({ producto: 'Vaca preñada', unidad: '$/cab', precio: 1500000 }),
] }, HOY);
assert('invernada con varios rangos: elige el usuario', inv.filas.map(f => f.tildada), [false, false, true]);
assert('sin fecha en la captura: hoy', inv.filas[0].fecha, HOY);
assert('fecha imposible: hoy', armarFilasPrecios({ fecha: '2026-02-31', filas: [fila()] }, HOY).filas[0].fecha, HOY);

assert('JSON roto', armarFilasPrecios('{"filas":[{', HOY), null);
assert('sin filas', [armarFilasPrecios({}, HOY), armarFilasPrecios(null, HOY)], [null, null]);
assert('sin precios a la vista', armarFilasPrecios({ filas: [] }, HOY), { filas: [], descartadas: 0 });

const malas = armarFilasPrecios({ filas: [fila({ precio: '3.200' }), fila({ precio: 0 }), fila({ precio: -5 }),
  fila({ unidad: 'US$/tn' }), null, fila({ producto: 'Sorgo' })] }, HOY);
assert('precio en texto, no positivo u otra unidad: se descartan', [malas.filas.length, malas.descartadas], [1, 5]);
assert('producto fuera de la lista: sin mapear', [malas.filas[0].producto, malas.filas[0].tildada], [null, false]);

console.log(`\n${passed} OK, ${failed} fallidos`);
process.exit(failed ? 1 : 0);
