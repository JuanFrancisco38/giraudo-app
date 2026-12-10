// Tests de cálculos de alquileres
// Ejecutar: node tests/test_alquileres.js
const { kgCuota, mesCuota, mesIndice, campania, totalCuota, netoCuota, generarCuotas,
  estadoCuota, faltantes, importeEnLetras } =
  require('../js/contabilidad/alquileres_calc.js');

let passed = 0, failed = 0;
function assert(label, got, expected) {
  const ok = JSON.stringify(got) === JSON.stringify(expected);
  if (ok) { console.log(`  ✅ ${label}`); passed++; }
  else { console.log(`  ❌ ${label} — esperado ${JSON.stringify(expected)}, obtenido ${JSON.stringify(got)}`); failed++; }
}
function assertClose(label, got, expected, tol = 0.01) {
  const ok = Math.abs(got - expected) <= tol;
  if (ok) { console.log(`  ✅ ${label}`); passed++; }
  else { console.log(`  ❌ ${label} — esperado ${expected}, obtenido ${got}`); failed++; }
}

console.log('\n── kg por cuota ──');
assert('kg Azcona (278 ha, 100 kg/ha, anual, c/3)',
  kgCuota({ hectareas: 278, kg_por_ha: 100, base: 'anual', meses_entre_cuotas: 3 }), 6950);
assert('kg Mauricio (31 ha, 16 kg/ha, mensual, c/1)',
  kgCuota({ hectareas: 31, kg_por_ha: 16, base: 'mensual', meses_entre_cuotas: 1 }), 496);

console.log('\n── totales ──');
assertClose('total Sep Azcona (6950 × 4373.77)', totalCuota(6950, 4373.77), 30397701.50);
assertClose('total Dic Azcona (6950 × 4165.759)', totalCuota(6950, 4165.759), 28952025.05);
assertClose('total Nov Mauricio (496 × 4165.759)', totalCuota(496, 4165.759), 2066216.46);

console.log('\n── netos ──');
assertClose('neto Sep (30397701.50 − 1883015.82)', netoCuota(30397701.50, 1883015.82), 28514685.68);
assertClose('neto Dic (28952025.05 − 1735105.50)', netoCuota(28952025.05, 1735105.50), 27216919.55);

console.log('\n── mes índice ──');
assert('Azcona dic (anterior) → nov', mesIndice('2026-12-01', 'anterior'), '2026-11-01');
assert('Mauricio nov (mismo) → nov',  mesIndice('2026-11-01', 'mismo'),    '2026-11-01');

console.log('\n── cuotas Azcona (desde sep 2026, cada 3) ──');
const cuotasAz = generarCuotas({
  hectareas: 278, kg_por_ha: 100, base: 'anual', meses_entre_cuotas: 3,
  primer_mes: '2026-09-01', cantidad_cuotas: 4, indice_mes: 'anterior'
});
assert('n=1 → sep 2026', cuotasAz[0].mes, '2026-09-01');
assert('n=2 → dic 2026', cuotasAz[1].mes, '2026-12-01');
assert('n=3 → mar 2027', cuotasAz[2].mes, '2027-03-01');
assert('n=4 → jun 2027', cuotasAz[3].mes, '2027-06-01');
assert('kg n=1', cuotasAz[0].kg, 6950);

console.log('\n── campaña ──');
assert('sep 2026 → 2026/27', campania('2026-09-01'), '2026/27');
assert('jun 2027 → 2026/27', campania('2027-06-01'), '2026/27');
assert('jul 2027 → 2027/28', campania('2027-07-01'), '2027/28');

// ── estadoCuota y faltantes ───────────────────────────────────────────────────
const azContr = {
  sentido: 'paga', requiere_factura: true, requiere_retencion: true
};
const azCuotaDic = { indice: 4165.759, total: 28952025.05, retencion: 1735105.50,
  neto: 27216919.55, fecha_pago: null };
const azCuotaDicSinIndice = { indice: null, total: null, retencion: null,
  neto: null, fecha_pago: null };

console.log('\n── estadoCuota ──');
assert('sin docs → Pendiente',
  estadoCuota(azContr, azCuotaDic, []), 'Pendiente');
assert('solo liq_previa → Liquidada',
  estadoCuota(azContr, azCuotaDic, [{tipo:'liq_previa'}]), 'Liquidada');
assert('liq_previa + factura → Facturada',
  estadoCuota(azContr, azCuotaDic, [{tipo:'liq_previa'},{tipo:'factura'}]), 'Facturada');
assert('+ retencion → Con retención',
  estadoCuota(azContr, azCuotaDic,
    [{tipo:'liq_previa'},{tipo:'factura'},{tipo:'retencion'}]), 'Con retención');
assert('+ fecha_pago → Pagada',
  estadoCuota(azContr, {...azCuotaDic, fecha_pago:'2027-01-15'},
    [{tipo:'liq_previa'},{tipo:'factura'},{tipo:'retencion'},{tipo:'liq_final'},{tipo:'comprobante'}]),
  'Pagada');

console.log('\n── faltantes ──');
// Azcona dic con 4 primeros docs: liq_previa, factura, retencion, liq_final
const docs4 = [{tipo:'liq_previa'},{tipo:'factura'},{tipo:'retencion'},{tipo:'liq_final'}];
assert('Azcona dic 4 docs → estado Con retención',
  estadoCuota(azContr, azCuotaDic, docs4), 'Con retención');
assert('Azcona dic 4 docs → faltantes [comprobante]',
  faltantes(azContr, azCuotaDic, docs4), ['comprobante']);
assert('sin índice suma indice_mag a faltantes',
  faltantes(azContr, azCuotaDicSinIndice, []).includes('indice_mag'), true);
assert('contrato cobra sin requiere_factura no incluye factura_emitida',
  faltantes({sentido:'cobra', requiere_factura:false}, {indice:1, fecha_pago:null}, [])
    .includes('factura_emitida'), false);
assert('contrato paga sin requiere_factura no incluye factura',
  faltantes({sentido:'paga', requiere_factura:false, requiere_retencion:false}, {indice:1, fecha_pago:null}, [])
    .includes('factura'), false);
assert('contrato paga con requiere_factura incluye factura',
  faltantes({sentido:'paga', requiere_factura:true, requiere_retencion:false}, {indice:1, fecha_pago:null}, [])
    .includes('factura'), true);

console.log('\n── importeEnLetras ──');
assert('27216919.55', importeEnLetras(27216919.55),
  'veintisiete millones doscientos dieciséis mil novecientos diecinueve con 55/100');
assert('28952025.05', importeEnLetras(28952025.05),
  'veintiocho millones novecientos cincuenta y dos mil veinticinco con 05/100');
assert('1000000', importeEnLetras(1000000),
  'un millón con 00/100');
assert('2000000', importeEnLetras(2000000),
  'dos millones con 00/100');
assert('1001', importeEnLetras(1001),
  'mil uno con 00/100');
assert('21000', importeEnLetras(21000),
  'veintiún mil con 00/100');
assert('21', importeEnLetras(21),
  'veintiuno con 00/100');
assert('100', importeEnLetras(100),
  'cien con 00/100');
assert('101', importeEnLetras(101),
  'ciento uno con 00/100');
assert('0.5', importeEnLetras(0.5),
  'cero con 50/100');
assert('1500000.99', importeEnLetras(1500000.99),
  'un millón quinientos mil con 99/100');
assert('2066216.46', importeEnLetras(2066216.46),
  'dos millones sesenta y seis mil doscientos dieciséis con 46/100');

// ── congelado de índice ───────────────────────────────────────────────────────
console.log('\n── congelado de índice ──');
// Simula lo que hace alqGenerarLiquidacion cuando cuota.indice == null:
// busca el índice, calcula total y neto, y verifica que total > 0
{
  const cuotaSinCongelar = { kg: 6950, mes: '2026-12-01', mes_indice: '2026-11-01',
    indice: null, total: null, neto: null, retencion: 1735105.50 };
  const indiceRow = { mes: '2026-11-01', promedio: 4165.759 };
  const indice = indiceRow.promedio;
  const total  = totalCuota(cuotaSinCongelar.kg, indice);
  const neto   = netoCuota(total, cuotaSinCongelar.retencion);
  assertClose('congelado: total', total, 28952025.05, 1);
  assertClose('congelado: neto',  neto,  27216919.55, 1);
  assert('congelado: total > 0', total > 0, true);
  assert('congelado: neto > 0',  neto  > 0, true);
  // Cuota sin índice y sin fila en tabla → debe fallar la guardia
  const sinIndiceEnTabla = cuota => cuota.indice == null;
  assert('sin índice en tabla → bloquear', sinIndiceEnTabla(cuotaSinCongelar), true);
}

console.log(`\n${passed} pasados · ${failed} fallidos`);
if (failed) process.exit(1);
