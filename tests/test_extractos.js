// Extractos bancarios: períodos, estados y nombres de archivo
// Ejecutar: node tests/test_extractos.js
'use strict';
const X = require('../js/contabilidad/extractos_calc.js');

let passed = 0, failed = 0;
function assert(label, got, expected) {
  if (JSON.stringify(got) === JSON.stringify(expected)) { console.log(`  ✅ ${label}`); passed++; }
  else { console.log(`  ❌ ${label} — esperado ${JSON.stringify(expected)}, obtenido ${JSON.stringify(got)}`); failed++; }
}

const HOY = new Date(2026, 11, 23, 22, 30); // de noche: en UTC ya es 24
const cta = (id, n, m0, extra = {}) => ({ id, banco: 'Banco ' + id, meses_por_extracto: n, mes_inicio: m0, activa: true, ...extra });
const ext = (cuenta_id, periodo_desde, periodo_hasta, extra = {}) => ({ cuenta_id, periodo_desde, periodo_hasta, nombre_archivo: 'x.pdf', ...extra });
const rango = p => [p.periodo_desde, p.periodo_hasta];

console.log('\n── períodos ──');
const mensual = cta('men', 1, 1), bim = cta('bim', 2, 1), triDic = cta('tri', 3, 12);
const men26 = X.periodosDeCuenta(mensual, 2026);
assert('mensual: 12 períodos', men26.length, 12);
assert('marzo 2026', rango(men26[2]), ['2026-03-01', '2026-03-31']);
assert('febrero 2027 termina el 28', X.periodosDeCuenta(mensual, 2027)[1].periodo_hasta, '2027-02-28');
assert('febrero 2028 termina el 29', X.periodosDeCuenta(mensual, 2028)[1].periodo_hasta, '2028-02-29');
assert('mensual no depende de mes_inicio', X.periodosDeCuenta(cta('m', 1, 7), 2026), men26);
const bim26 = X.periodosDeCuenta(bim, '2026');
assert('bimestral: 6 períodos', bim26.length, 6);
assert('4.º bimestre jul–ago', rango(bim26[3]), ['2026-07-01', '2026-08-31']);
assert('ocupa columnas 7 y 8', X.columnasDeCelda(bim26[3], 2026), { desde: 7, ocupa: 2, vieneDeAntes: false, continua: false });
const tri26 = X.periodosDeCuenta(triDic, 2026);
assert('trimestral dic: los 5 que cruzan 2026', tri26.map(rango), [
  ['2025-12-01', '2026-02-28'], ['2026-03-01', '2026-05-31'], ['2026-06-01', '2026-08-31'],
  ['2026-09-01', '2026-11-30'], ['2026-12-01', '2027-02-28']]);
assert('dic–feb recortado, viene de antes', X.columnasDeCelda(tri26[0], 2026), { desde: 1, ocupa: 2, vieneDeAntes: true, continua: false });
assert('dic–feb siguiente, continúa', X.columnasDeCelda(tri26[4], 2026), { desde: 12, ocupa: 1, vieneDeAntes: false, continua: true });
assert('anual desde julio: 2 cruzan', X.periodosDeCuenta(cta('a', 12, 7), 2026).map(rango), [['2025-07-01', '2026-06-30'], ['2026-07-01', '2027-06-30']]);
let cubiertos = true;
for (const n of [1, 2, 3, 6, 12]) for (let m0 = 1; m0 <= 12; m0++) {
  const ps = X.periodosDeCuenta(cta('z', n, m0), 2026);
  const meses = ps.reduce((s, p) => s + X.columnasDeCelda(p, 2026).ocupa, 0);
  const arranques = ps.every(p => (Number(p.periodo_desde.slice(5, 7)) - m0 + 12) % n === 0);
  if (meses !== 12 || !arranques) cubiertos = false;
}
assert('toda combinación cubre los 12 meses justos', cubiertos, true);
assert('etiquetas', [men26[9], bim26[3], tri26[0]].map(X.etiquetaPeriodo), ['oct 2026', 'jul–ago 2026', 'dic 2025–feb 2026']);

console.log('\n── estados ──');
assert('cargado', X.estadoPeriodo(men26[0], ext('men', '2026-01-01', '2026-01-31'), HOY), 'cargado');
assert('falta (noviembre)', X.estadoPeriodo(men26[10], null, HOY), 'falta');
assert('en curso (diciembre)', X.estadoPeriodo(men26[11], null, HOY), 'en_curso');
assert('futuro (enero 2027)', X.estadoPeriodo(X.periodosDeCuenta(mensual, 2027)[0], null, HOY), 'futuro');
assert('el último día sigue en curso', X.estadoPeriodo(men26[11], null, new Date(2026, 11, 31, 23, 0)), 'en_curso');

console.log('\n── faltantes ──');
const octDic = ext('bim', '2026-09-01', '2026-10-31');
const cuentas = [bim, cta('tri1', 3, 1), cta('off', 1, 1, { activa: false }), cta('offCon', 6, 1, { activa: false })];
const falt = X.faltantesDelAnio(cuentas, [octDic, ext('offCon', '2026-01-01', '2026-06-30')], 2026, HOY);
assert('cerrados sin extracto, por período', falt.map(f => f.cuenta.id + ' ' + f.periodo.periodo_desde.slice(0, 7)), [
  'bim 2026-01', 'tri1 2026-01', 'bim 2026-03', 'tri1 2026-04', 'bim 2026-05', 'bim 2026-07', 'tri1 2026-07']);
assert('inactiva con extractos: su semestre cerrado', X.faltantesDelAnio([cuentas[3]],
  [ext('offCon', '2026-01-01', '2026-06-30')], 2026, '2027-01-05').map(f => f.periodo.periodo_desde), ['2026-07-01']);
assert('N de M', X.cargadosDelAnio([bim], [octDic], 2026), { cargados: 1, total: 6 });

console.log('\n── cambio de frecuencia ──');
const viejo = ext('t', '2026-01-01', '2026-01-31');
const fila = X.filaDeCuenta(cta('t', 3, 1), [viejo], 2026);
assert('el mensual viejo va a "otros" y no tapa el trimestre', [fila.otros.length, fila.celdas[0].extracto], [1, null]);

console.log('\n── años ──');
assert('sin cuentas: solo el actual', X.aniosExtractos([], [], HOY), ['2026']);
assert('con cuentas: uno más hacia atrás', X.aniosExtractos([bim], [], HOY), ['2026', '2025']);
assert('sigue desde el más viejo cargado', X.aniosExtractos([bim], [ext('bim', '2024-01-01', '2024-02-29')], HOY), ['2026', '2025', '2024', '2023']);

console.log('\n── ZIP ──');
const q4 = ext('tri1', '2026-10-01', '2026-12-31');
assert('oct–dic va solo en diciembre', Object.keys(X.agruparPorMesDeCierre([q4, octDic], 2026)), ['10', '12']);
assert('y es ese extracto', X.agruparPorMesDeCierre([q4, octDic], 2026)[12], [q4]);
assert('dic–feb cierra en el año siguiente', [X.agruparPorMesDeCierre([ext('tri', '2026-12-01', '2027-02-28')], 2026),
  Object.keys(X.agruparPorMesDeCierre([ext('tri', '2026-12-01', '2027-02-28')], 2027))], [{}, ['2']]);

console.log('\n── nombres ──');
const macro = cta('mac', 3, 1, { banco: 'Banco Macro', descripcion: 'Cta. Cte. pesos', titular: 'Giraudo SH' });
assert('trimestral', X.nombreArchivoExtracto(macro, q4), 'Extracto_Banco_Macro_Cta_Cte_pesos_2026-10_a_2026-12.pdf');
assert('mensual, acentos, sin descripción', X.nombreArchivoExtracto({ banco: 'Nación  Ñandú' }, ext('n', '2026-03-01', '2026-03-31', { nombre_archivo: 'Marzo.XLSX' })), 'Extracto_Nacion_Nandu_2026-03.xlsx');
assert('mismo banco y descripción no se pisan', X.nombresParaZip([
  { cuenta: macro, extracto: q4 }, { cuenta: { ...macro, titular: 'Francisco J. Giraudo' }, extracto: q4 }, { cuenta: macro, extracto: q4 }]), [
  'Extracto_Banco_Macro_Cta_Cte_pesos_Giraudo_SH_2026-10_a_2026-12.pdf',
  'Extracto_Banco_Macro_Cta_Cte_pesos_Francisco_J_Giraudo_2026-10_a_2026-12.pdf',
  'Extracto_Banco_Macro_Cta_Cte_pesos_Giraudo_SH_2026-10_a_2026-12_2.pdf']);

console.log('\n── reemplazo ──');
assert('mismo (cuenta, desde) → reemplazo', X.extractoExistente([octDic, q4], 'tri1', '2026-10-01'), q4);
assert('otra cuenta → alta', X.extractoExistente([octDic, q4], 'bim', '2026-10-01'), null);
assert('otro período → alta', X.extractoExistente([octDic, q4], 'tri1', '2026-07-01'), null);

console.log(`\n${passed} OK, ${failed} fallidos`);
process.exit(failed ? 1 : 0);
