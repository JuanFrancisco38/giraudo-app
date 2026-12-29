// Precios desde captura: validación de lo que devuelve la IA
// Ejecutar: node tests/test_precios_captura.js
'use strict';
const { armarFilasPrecios, registrosDePrecio, haciendaPorNombre, sinDuplicados, PRECIOS_CAPTURA_PRODUCTOS } = require('../js/mercado/precios_calc.js');
const { ultimoPrecio } = require('../js/contabilidad/stock_calc.js');
let passed = 0, failed = 0;
function assert(label, got, expected) {
  if (JSON.stringify(got) === JSON.stringify(expected)) { console.log(`  ✅ ${label}`); passed++; }
  else { console.log(`  ❌ ${label} — esperado ${JSON.stringify(expected)}, obtenido ${JSON.stringify(got)}`); failed++; }
}
const HOY = '2026-12-28';
const fila = extra => ({ nombre: 'Cañuelas · Novillo', texto: 'Novillos', detalle: '', precio: 3200, unidad: '$/kg', producto: 'Novillo', ...extra });
const armar = (filas, extra) => armarFilasPrecios({ fecha: '2026-12-24', fuente: 'De Campo a Campo', filas, ...extra }, HOY);

const c = armar([fila({ detalle: 'mín 3000 · máx 3400', precio: 3215.5 }), fila({ nombre: 'Cañuelas · Toro', texto: 'Toros', producto: 'toro' }),
  fila({ nombre: 'Cañuelas · MEJ', texto: 'MEJ', producto: null })]);
assert('promedio y mín/máx en el detalle', [c.filas[0].precio, c.filas[0].detalle], [3215.5, 'mín 3000 · máx 3400']);
assert('todas las válidas tildadas', c.filas.map(f => f.tildada), [true, true, true]);
assert('pre-completa el principal', c.filas.map(f => f.tambien), ['Novillo', 'Toro', '']);
assert('fecha creíble', [c.filas[0].fecha, c.fechaDudosa], ['2026-12-24', false]);

const fecha = f => { const r = armar([fila()], { fecha: f }); return [r.filas[0].fecha, r.fechaDudosa]; };
assert('año equivocado: hoy y aviso', fecha('2024-12-28'), [HOY, true]);
assert('futura: hoy y aviso', fecha('2026-12-29'), [HOY, true]);
assert('límite de 60 días', [fecha('2026-10-29'), fecha('2026-10-28')], [['2026-10-29', false], [HOY, true]]);
assert('sin año: hoy y aviso', fecha('28/12'), [HOY, true]);
assert('sin fecha: hoy, sin aviso', fecha(null), [HOY, false]);

const per = armar([fila({ detalle: 'machos' })], { fuente: 'Última semana 21/12 - 28/12' }).filas[0];
assert('un período no es fuente', [per.fuente, per.detalle], ['', 'machos · Última semana 21/12 - 28/12']);
assert('el sitio sí es fuente', armar([fila()], { fuente: 'De Campo a Campo - Invernada' }).filas[0].fuente, 'De Campo a Campo - Invernada');

const nombres = armar([fila({ nombre: 'Novillo' }), fila({ nombre: '', texto: 'Terneros' }), fila()]).filas.map(f => f.nombre);
assert('siempre con grupo: no chocan con los principales', nombres, ['Captura · Novillo', 'Captura · Terneros', 'Cañuelas · Novillo']);
assert('ningún nombre es un producto principal', nombres.some(n => PRECIOS_CAPTURA_PRODUCTOS.includes(n)), false);

const tern = (nombre, extra) => fila({ nombre, texto: 'Terneros', producto: 'Ternero invernada', ...extra });
assert('varios rangos: no pre-completa', armar([tern('Invernada · Ternero 160-180 kg'), tern('Invernada · Ternero 180-200 kg')]).filas.map(f => f.tambien), ['', '']);
assert('varios rangos, la IA mapeó uno solo: tampoco', armar([tern('Invernada · Ternero 160-180 kg'), tern('Invernada · Ternero +200 kg', { producto: null })]).filas.map(f => f.tambien), ['', '']);
assert('Holando nunca', armar([tern('Invernada · Ternero Holando')]).filas[0].tambien, '');

assert('doble guardado', registrosDePrecio({ nombre: 'Cañuelas · Novillo', tambien: 'Novillo' }), ['Cañuelas · Novillo', 'Novillo']);
assert('sin "también"', registrosDePrecio({ nombre: ' Cañuelas · Novillo ', tambien: '' }), ['Cañuelas · Novillo']);
assert('mismo nombre no duplica', registrosDePrecio({ nombre: 'Novillo', tambien: 'Novillo' }), ['Novillo']);

const muchas = armar(Array.from({ length: 60 }, (_, i) => fila({ nombre: `Invernada · Cat ${i}`, producto: null })));
assert('JSON con muchas filas', [muchas.filas.length, muchas.filas.every(f => f.tildada), muchas.descartadas], [60, true, 0]);

assert('JSON roto', armarFilasPrecios('{"filas":[{', HOY), null);
assert('sin filas', [armarFilasPrecios({}, HOY), armarFilasPrecios(null, HOY)], [null, null]);
const malas = armar([fila({ precio: '3.200' }), fila({ precio: 0 }), fila({ unidad: 'US$/tn' }), null, fila()]);
assert('inválidas descartadas', [malas.filas.length, malas.descartadas], [1, 4]);

const ia = armarFilasPrecios({ filas: [{ texto: 'soja', producto: 'soja', precio: 1, unidad: '$/tn' }, { texto: 'Sorgo', producto: 'Sorgo', precio: 1, unidad: '$/tn' }] }, HOY, { ia: true });
assert('búsqueda con IA: nombre del producto', ia.filas.map(f => [f.nombre, f.tildada, f.tambien]), [['Soja', true, ''], ['Sorgo', false, '']]);

const p = (producto, fecha, precio, unidad = '$/kg') => ({ producto, fecha, precio, unidad, fuente: 'x' });
const tabla = haciendaPorNombre([p('Invernada · Ternero 160-180 kg', '2026-12-01', 1), p('Invernada · Ternero 160-180 kg', '2026-12-20', 2),
  p('Novillo', '2026-12-20', 3), p('Gasoil', '2026-12-20', 4, '$/lt'), p('Rosario · Sorgo', '2026-12-20', 5, '$/tn')], PRECIOS_CAPTURA_PRODUCTOS, ultimoPrecio);
assert('tabla: último de cada categoría de hacienda', tabla.map(f => [f.grupo, f.categoria, f.precio]), [['Invernada', 'Ternero 160-180 kg', 2]]);

const dos = armar([
  fila({ periodo: 'actual', nombre: 'Invernada · Novillito +300 kg (semana actual)', producto: 'Novillo' }),
  fila({ periodo: 'anterior', nombre: 'Invernada · Novillito +300 kg (semana anterior)', producto: 'Novillo', precio: 3100 })]).filas;
assert('nombre sin período', dos.map(f => f.nombre), ['Invernada · Novillito +300 kg', 'Invernada · Novillito +300 kg']);
assert('anterior sin tildar', dos.map(f => f.tildada), [true, false]);
assert('anterior: fecha −7 días', dos.map(f => f.fecha), ['2026-12-24', '2026-12-17']);
assert('"también" solo en la actual', dos.map(f => f.tambien), ['Novillo', '']);
assert('−7 días cruzando el año', armarFilasPrecios({ fecha: '2027-01-03', filas: [fila({ periodo: 'anterior' })] }, '2027-01-04').filas[0].fecha, '2026-12-27');
assert('un solo precio', armar([fila()]).filas.map(f => [f.periodo, f.tildada, f.fecha]), [[null, true, '2026-12-24']]);

const reg = (producto, fecha, precio) => ({ producto, fecha, precio });
const d = sinDuplicados([reg('Invernada · Toro', '2026-12-24', '2100'), reg('Invernada · Toro', '2026-12-17', 2100),
  reg('Invernada · Toro', '2026-12-24', 2200), reg('Invernada · Vaca', '2026-12-24', 900), reg('Invernada · Vaca', '2026-12-24', 900)],
  [reg('Invernada · Toro', '2026-12-24', 2100)]);
assert('duplicado exacto salteado', [d.nuevos.length, d.repetidos.length], [3, 2]);
assert('otra fecha u otro precio sí entra', d.nuevos.map(r => [r.fecha, Number(r.precio)]), [['2026-12-17', 2100], ['2026-12-24', 2200], ['2026-12-24', 900]]);

const faena = armar(['vivo', 'gancho'].map(t => fila({ nombre: `Cañuelas · Novillo MEJ (${t})` }))).filas;
assert('vivo y gancho quedan en el nombre', faena.map(f => f.nombre), ['Cañuelas · Novillo MEJ (vivo)', 'Cañuelas · Novillo MEJ (gancho)']);
assert('con las dos no pre-completa', faena.map(f => f.tambien), ['', '']);
assert('gancho solo: nunca como principal', armar([fila({ nombre: 'Cañuelas · Novillo (gancho)' })]).filas[0].tambien, '');
assert('vivo solo: pre-completa', armar([fila({ nombre: 'Cañuelas · Novillo (vivo)' })]).filas[0].tambien, 'Novillo');

console.log(`\n${passed} OK, ${failed} fallidos`);
process.exit(failed ? 1 : 0);
