// Stock valorizado (granos y animales)
// Ejecutar: node tests/test_stock.js
'use strict';
const fs = require('fs'), path = require('path');
const S = require('../js/contabilidad/stock_calc.js');

let passed = 0, failed = 0;
function assert(label, got, expected) {
  if (JSON.stringify(got) === JSON.stringify(expected)) { console.log(`  ✅ ${label}`); passed++; }
  else { console.log(`  ❌ ${label} — esperado ${JSON.stringify(expected)}, obtenido ${JSON.stringify(got)}`); failed++; }
}
const HOY = new Date(2026, 11, 23, 22, 30);
const pr = (producto, precio, fecha = '2026-12-15', unidad = '$/tn', extra = {}) => ({ producto, precio, fecha, unidad, ...extra });

console.log('\n── precios ──');
const precios = [pr('Maiz', 180000, '2026-11-01'), pr('Maíz', 200000, '2026-12-10', '$/tn', { created_at: '2026-12-10T10:00' }),
  pr('MAÍZ ', 210000, '2026-12-10', '$/tn', { created_at: '2026-12-10T15:00' }), pr('Soja', 1, '2026-12-20')];
assert('la más reciente; a igual fecha, la última cargada; sin importar acentos', [S.ultimoPrecio(precios, 'Maíz').precio, S.ultimoPrecio(precios, 'maiz').precio], [210000, 210000]);
assert('sin filas: null', [S.ultimoPrecio(precios, 'Trigo'), S.ultimoPrecio([], 'Soja'), S.ultimoPrecio(null, 'Soja')], [null, null, null]);
assert('60 días no, 61 sí', [S.precioDesactualizado('2026-10-24', HOY), S.precioDesactualizado('2026-10-23', HOY)], [false, true]);

console.log('\n── campañas ──');
assert('dic 2026', S.campaniasVigentes(HOY), ['25/26', '26/27']);
assert('mar 2027 y 30/6/2027, igual', [S.campaniasVigentes(new Date(2027, 2, 1)), S.campaniasVigentes(new Date(2027, 5, 30))], [['25/26', '26/27'], ['25/26', '26/27']]);
assert('1/7/2027 cambia', S.campaniasVigentes(new Date(2027, 6, 1)), ['26/27', '27/28']);

console.log('\n── stock de granos ──');
const dep = (grano, kg_neto, campania = '25/26') => ({ grano, kg_neto, campania });
const liq = (grano, kg, observacion, campania = '25/26') => ({ grano, kg, observacion, campania });
const stock = S.stockPorGrano({ campanias: ['25/26', '26/27'],
  certificaciones: [dep('Soja', 100000), dep('Soja', '50000', '2026/27'), dep('Soja', 999, '24/25'), dep('Maíz', 1000), dep('Trigo', 10)],
  liquidaciones: [liq('soja ', 30000, 'Venta'), liq('Soja', 20000, 'Canje'), liq('Soja', 5000, 'Ajuste calidad'), liq('Soja', 777, 'Venta', '24/25'), liq('Maiz', 4000, 'Venta')] });
assert('depósitos − ventas − canje, sin ajuste ni otras campañas', stock.find(g => g.grano === 'Soja'), { grano: 'Soja', depositado: 150000, vendido: 50000, kg: 100000 });
assert('ventas mayores que depósitos: negativo', stock.find(g => g.grano === 'Maíz').kg, -3000);

console.log('\n── valor de granos ──');
const g = S.valorizarGranos({ stock, precios: [pr('Soja', 300000), pr('Maíz', 200000, '2026-01-01')], hoy: HOY });
const gr = n => g.filas.find(f => f.grano === n);
assert('100.000 kg × $ 300.000/tn', gr('Soja').valor, 30000000);
assert('sin precio: null', [gr('Trigo').valor, gr('Trigo').precio], [null, null]);
assert('negativo no suma y avisa', [gr('Maíz').valor, g.total, g.avisos], [null, 30000000, ['Stock negativo: revisar certificaciones y liquidaciones']]);
assert('marca el precio viejo', [gr('Soja').desactualizado, gr('Maíz').desactualizado], [false, true]);

console.log('\n── animales ──');
const an = (id, categoria, extra = {}) => ({ id, categoria, activo: true, rodeo_id: 'r1', ...extra });
const kg = (unidad, ...p) => p.map(([n, v]) => pr(n, v, '2026-12-15', unidad));
const val = (animales, extra = {}) => S.valorizarAnimales({ animales, rodeos: [{ id: 'r1', activo: true }, { id: 'r2', activo: false }], pesadas: [], precios: kg('$/kg', ['Novillo', 2500], ['Vaca preñada', 2000]), hoy: HOY, ...extra });
const novillos = Array.from({ length: 10 }, (_, i) => an('n' + i, 'Novillo'));
const pesada = (animal_id, peso_kg, fecha = '2026-12-01', extra = {}) => ({ animal_id, peso_kg, fecha, ...extra });
const diez = val(novillos, { pesadas: novillos.map(n => pesada(n.id, 400)) });
assert('10 novillos de 400 kg a $ 2.500', [diez.filas[0].valor, diez.total], [10000000, 10000000]);
const ocho = val(novillos, { pesadas: novillos.slice(2).map(n => pesada(n.id, 400)) }).filas[0];
assert('2 sin peso: valoriza 8 de 10', [ocho.cabezas, ocho.conPeso, ocho.kgPromedio, ocho.valor], [10, 8, 400, 8000000]);
const vaca = val([an('v', 'Vaca', { peso_inicial: 450 })]);
assert('Vaca sin precio de descarte cargado: cabezas y valor null', [vaca.filas[0].cabezas, vaca.filas[0].valor, vaca.total], [1, null, 0]);
assert('ningún animal con peso: null, no 0', val([an('n', 'Novillo')]).filas[0].valor, null);
assert('última pesada > peso_inicial; a igual fecha, la última cargada', [...S.pesosActuales([an('a', '', { peso_inicial: 100 }), an('b', '', { peso_inicial: 90 }), an('c', '')], [
  pesada('a', 300, '2026-11-01', { created_at: '1' }), pesada('a', 310, '2026-11-01', { created_at: '2' }), pesada('a', 200, '2026-05-01')]).values()], [310, 90, null]);
assert('dados de baja y rodeos inactivos no cuentan; sin rodeo sí', val([an('1', 'Novillo'), an('2', 'Novillo', { activo: false }), an('3', 'Novillo', { rodeo_id: 'r2' }), an('4', 'Novillo', { rodeo_id: null })]).cabezas, 2);
assert('plurales y mayúsculas van a la misma categoría', val([an('1', 'Vacas Preñadas'), an('2', 'Vaca Preñada'), an('3', 'Vacas')]).filas.map(f => [f.categoria, f.cabezas]), [['Vaca Preñada', 2], ['Vaca', 1]]);
assert('mapa de categorías', ['Ternero', 'Ternera', 'Novillo', 'Vaquillona', 'Vaca Preñada', 'Vaca', 'Toro', 'Torito', 'Novillito', 'Otro'].map(S.categoriaAProducto),
  ['Ternero invernada', 'Ternera invernada', 'Novillo', 'Vaquillona invernada', 'Vaca preñada', 'Vaca descarte', 'Toro', null, 'Novillo', null]);
const pren = [an('1', 'Vaca Preñada', { peso_inicial: 400 }), an('2', 'Vaca Preñada')];
const enCab = val(pren, { precios: kg('$/cab', ['Vaca preñada', 1500000]) });
assert('vaca preñada en $/cab: cabezas × precio, tengan peso o no', [enCab.filas[0].valor, enCab.filas[0].porCabeza, enCab.total], [3000000, true, 3000000]);
assert('"$/cabeza" es lo mismo', val(pren, { precios: kg('$/Cabeza', ['Vaca preñada', 1500000]) }).total, 3000000);
assert('vaca preñada en $/kg: por kilo', [val(pren).filas[0].valor, val(pren).filas[0].porCabeza], [800000, false]);
assert('con las dos unidades manda el precio más reciente', val(pren, { precios: [pr('Vaca preñada', 2000, '2026-12-01', '$/kg'), pr('Vaca preñada', 1500000, '2026-12-10', '$/cab')] }).total, 3000000);
const vt = [an('1', 'Vaca', { peso_inicial: 450 }), an('2', 'Vaca'), an('3', 'Toro', { peso_inicial: 800 }), an('4', 'Toro'), an('5', 'Torito', { peso_inicial: 500 })];
const filasDe = precios => val(vt, { precios }).filas.map(f => [f.categoria, f.valor, f.porCabeza]);
assert('Vaca y Toro en $/kg: por kilo, solo los que tienen peso; Torito sin precio', filasDe(kg('$/kg', ['Vaca descarte', 2000], ['Toro', 1500])), [['Vaca', 900000, false], ['Torito', null, false], ['Toro', 1200000, false]]);
assert('Vaca y Toro en $/cab: por cabeza', filasDe(kg('$/cab', ['Vaca descarte', 900000], ['Toro', 2000000])), [['Vaca', 1800000, true], ['Torito', null, false], ['Toro', 4000000, true]]);
assert('la Vaca no toma el precio de la preñada', filasDe(kg('$/cab', ['Vaca preñada', 1500000]))[0], ['Vaca', null, false]);
const nov = val([an('1', 'Novillito', { peso_inicial: 300 }), an('2', 'Novillo', { peso_inicial: 400 })]);
assert('Novillito: precio del Novillo, en su propia fila', nov.filas.map(f => [f.categoria, f.valor]), [['Novillo', 1000000], ['Novillito', 750000]]);
const productos = fs.readFileSync(path.join(__dirname, '../js/mercado/precios.js'), 'utf8').match(/hacienda: \[(.*?)\]/)[1];
assert('todos los productos del mapa se pueden cargar en Precios relativos', Object.values(S.STOCK_CATEGORIA_PRECIO).filter(p => p && !productos.includes(`'${p}'`)), []);
const cab = val([an('1', 'Novillo', { peso_inicial: 400 })], { precios: kg('$/cab', ['Novillo', 1500000]) }).filas[0];
assert('en las demás, un precio en $/cab no se multiplica por kilos', [cab.valor, cab.motivo], [null, 'El precio cargado está en $/cab, no en $/kg']);
assert('la hotelería no entra: Proyecciones no la carga', /['"]hoteleria['"]/.test(fs.readFileSync(path.join(__dirname, '../js/contabilidad/proyecciones.js'), 'utf8')), false);
assert('ni cambia nada si se la pasan', val(novillos, { hoteleria: [an('h', 'Novillo', { cantidad: 50 })] }).cabezas, 10);

console.log('\n── vacas preñadas según sus servicios ──');
const ctx = require('vm').createContext({ console });
require('vm').runInContext('let animalesRodeo = [{}], serviciosAnimal = [{}], criasInactivas = [{}], campanias = [];'
  + fs.readFileSync(path.join(__dirname, '../js/ganaderia/ciclos.js'), 'utf8')
  + ';globalThis.idsPrenadas = idsPrenadas; globalThis.globales = () => [animalesRodeo.length, serviciosAnimal.length, criasInactivas.length];', ctx);
const vc = (id, x = {}) => an(id, 'Vaca', { sexo: 'Hembra', caravana_interna: id, ...x });
const sv = (animal_id, fecha, resultado, x = {}) => ({ id: animal_id + fecha, animal_id, fecha, metodo: 'IA', resultado, ...x });
const vacas = ['prenada', 'pario', 'parioSinCargar', 'vacia', 'reservida', 'sinServicio', 'aborto'].map(i => vc(i));
const cria = an('cria', 'Ternero', { activo: false, madre_id: 'parioSinCargar', fecha_nacimiento: '2026-08-10' });
const servicios = [sv('prenada', '2025-11-01', 'Vacía'), sv('prenada', '2026-10-01', 'Preñada'), sv('pario', '2025-11-01', 'Preñada', { fecha_parto: '2026-08-10' }),
  sv('parioSinCargar', '2025-11-01', 'Preñada'), sv('vacia', '2026-10-01', 'Vacía'), sv('aborto', '2026-06-01', 'Abortó'),
  sv('reservida', '2025-11-01', 'Preñada', { fecha_parto: '2026-08-10' }), sv('reservida', '2026-11-20', 'Pendiente')];
const prenadas = ctx.idsPrenadas([...vacas, cria], servicios);
assert('solo la que sigue preñada (no las paridas, aunque el servicio diga Preñada)', [...prenadas], ['prenada']);
assert('devuelve los datos de Ganadería como estaban', ctx.globales(), [1, 1, 1]);
const mezcla = val([...vacas, an('p', 'Vaca Preñada')], { prenadas, precios: kg('$/cab', ['Vaca preñada', 1500000]) });
assert('pasa a la fila Vaca Preñada y no se cuenta dos veces', [mezcla.filas.map(f => [f.categoria, f.cabezas]), mezcla.cabezas, mezcla.total], [[['Vaca Preñada', 2], ['Vaca', 6]], 8, 3000000]);
assert('solo cambia a las "Vaca"', val([an('q', 'Vaquillona')], { prenadas: new Set(['q']) }).filas[0].categoria, 'Vaquillona');

console.log('\n── animales de terceros (RENSPA) ──');
const renspas = [{ id: 'g', propietario: 'GIRAUDO SH' }, { id: 's', propietario: 'Soria Raimondetto Francisco' }, { id: 'p', propietario: 'Pérez' }];
const campo = [an('propia', 'Vaca'), an('nuestra', 'Vaca', { renspa_id: 'g' }), an('s1', 'Vaca', { renspa_id: 's' }), an('s2', 'Vacas', { renspa_id: 's' }),
  an('s3', 'Ternero', { renspa_id: 's' }), an('baja', 'Vaca', { renspa_id: 's', activo: false }), an('otroRodeo', 'Vaca', { renspa_id: 's', rodeo_id: 'r2' }),
  an('p1', 'Vaca Preñada', { renspa_id: 'p' }), an('p2', 'Vaca Preñada', { renspa_id: 'p' }), an('huerfana', 'Toro', { renspa_id: 'borrado' })];
const sep = S.separarTerceros(campo, [{ id: 'r2', activo: false }], renspas);
assert('nuestro: sin RENSPA o con RENSPA Giraudo', sep.propios.map(a => a.id), ['propia', 'nuestra']);
assert('aviso por propietario y categoría, solo lo que sigue en el campo', S.avisoTerceros(sep.excluidos),
  'Excluidos por ser de terceros: Otro (1 toro); Pérez (2 vacas preñadas); Soria Raimondetto Francisco (1 ternero, 2 vacas)');
assert('sin terceros: sin aviso', S.avisoTerceros(S.separarTerceros(campo.slice(0, 2), [], renspas).excluidos), '');
const srvTerceros = ['nuestra', 's1'].map(i => sv(i, '2026-10-01', 'Preñada'));
const hembras = sep.propios.map(a => ({ ...a, sexo: 'Hembra' }));
assert('las preñadas de terceros tampoco cuentan', [...ctx.idsPrenadas(hembras, srvTerceros)], ['nuestra']);
assert('el cuadro valoriza solo lo nuestro', val(sep.propios, { prenadas: new Set(['nuestra']), precios: kg('$/cab', ['Vaca preñada', 1500000], ['Vaca descarte', 900000]) }).total, 2400000);

console.log('\n── peso de referencia ──');
const conRefs = (animales, pesosRef, extra) => { const f = val(animales, { pesosRef, ...extra }).filas[0]; return [f.kgPromedio, f.conRef, f.valor]; };
const nv = (...pesos) => pesos.map((p, i) => an('n' + i, 'Novillo', { peso_inicial: p }));
assert('con y sin peso: reales + sin peso × referencia', conRefs(nv(400, 440, null, null), { Novillo: 380 }), [400, 2, 4000000]);
assert('solo sin peso: todo a referencia', conRefs(nv(null, null), { Novillo: 380 }), [380, 2, 1900000]);
assert('categoría sin referencia: como antes', [conRefs(nv(400, null), { Vaca: 450 }), conRefs(nv(null), {}), conRefs(nv(null))], [[400, 0, 1000000], [null, 0, null], [null, 0, null]]);
assert('todos con peso: la referencia no cambia nada', conRefs(nv(400, 420), { Novillo: 100 }), [410, 0, 2050000]);
assert('por cabeza: no usa la referencia', conRefs([an('1', 'Toro'), an('2', 'Toro', { peso_inicial: 800 })], { Toro: 700 }, { precios: kg('$/cab', ['Toro', 2000000]) }), [800, 0, 4000000]);
assert('referencia inválida: como si no hubiera; el nombre no distingue mayúsculas', [S.pesoReferencia({ Novillo: 0 }, 'Novillo'), S.pesoReferencia({ 'vaca preñada': '430' }, 'Vaca Preñada')], [null, 430]);

console.log('\n── total ──');
assert('granos + animales', S.totalStock(g, diez), 40000000);

console.log(`\n${passed} OK, ${failed} fallidos`);
process.exit(failed ? 1 : 0);
