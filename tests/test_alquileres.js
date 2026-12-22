// Tests de cálculos de alquileres
// Ejecutar: node tests/test_alquileres.js
const { kgCuota, mesCuota, mesIndice, campania, totalCuota, netoCuota, generarCuotas,
  estadoCuota, faltantes, importeEnLetras,
  ultimoDiaMes, mesLargo, armarBoletaDeAlquiler, resumenCampania,
  ALQ_TOLERANCIA_PAGO } =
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

// ── armarBoletaDeAlquiler ─────────────────────────────────────────────────────
console.log('\n── armarBoletaDeAlquiler ──');
{
  // parte buscada por contrato.parte_id (corrección 2)
  const parteId = 'p-azcona';
  const contrato = { id: 'c1', nombre: 'Pastaje lotes 1 y 2', sentido: 'paga',
    entidad: 'Giraudo SH', campo: 'Pastaje', cantidad_cuotas: 4,
    kg_por_ha: 100, hectareas: 278, base: 'anual', meses_entre_cuotas: 3,
    parte_id: parteId };
  const cuota = { id: 'q1', contrato_id: 'c1', numero: 2, mes: '2026-12-01',
    mes_indice: '2026-11-01', indice: 4165.759, kg: 6950,
    total: 28952025.05, retencion: 1735105.50, neto: 27216919.55 };
  // parte real de Azcona (id coincide con contrato.parte_id)
  const parte = { id: parteId, nombre: 'Rodolfo Azcona', cuit: '20-12345678-9' };
  // monto = docFact.monto (corrección 3)
  const datosFactura = { numero: '00003-00000063', fecha: '2026-12-05', monto: 28952025.05 };

  const b = armarBoletaDeAlquiler(contrato, cuota, parte, datosFactura, 'https://url/factura.pdf');
  const obs = JSON.parse(b.observaciones);

  assert('boleta: categoria', b.categoria, 'Arrendamientos Rurales');
  assert('boleta: proveedor = parte.nombre', b.proveedor, 'Rodolfo Azcona');
  assert('boleta: cuit_proveedor', obs.cuit_proveedor, '20-12345678-9');
  assert('boleta: firma', obs.firma, 'Giraudo SH');
  assert('boleta: pago', obs.pago, 'Impaga');
  assert('boleta: campania', obs.campania, '2026/27');
  assert('boleta: vencimiento', obs.vencimiento, '2026-12-31');
  assert('boleta: numero_comprobante', obs.numero_comprobante, '00003-00000063');
  assert('boleta: pct_iva', obs.pct_iva, 0);
  assertClose('boleta: monto = datosFactura.monto', b.monto, 28952025.05, 0.01);
  assert('boleta: tipo_factura', obs.tipo_factura, 'recibida');
  assert('boleta: alquiler_cuota_id', obs.alquiler_cuota_id, 'q1');

  // Sin parte: proveedor cae a contrato.entidad
  const bSinParte = armarBoletaDeAlquiler(contrato, cuota, null, datosFactura, null);
  assert('boleta sin parte: proveedor = entidad', bSinParte.proveedor, 'Giraudo SH');
  const obsSP = JSON.parse(bSinParte.observaciones);
  assert('boleta sin parte: cuit_proveedor null', obsSP.cuit_proveedor, null);
}

// ── resumenCampania ───────────────────────────────────────────────────────────
console.log('\n── resumenCampania ──');
{
  const azconaC = { id: 'ca', nombre: 'Pastaje lotes 1 y 2', sentido: 'paga',
    entidad: 'Giraudo SH', campo: 'Pastaje', requiere_factura: true, requiere_retencion: true,
    kg_por_ha: 100, hectareas: 278, base: 'anual', meses_entre_cuotas: 3, cantidad_cuotas: 4,
    indice_mes: 'anterior' };
  const mauricioC = { id: 'cm', nombre: 'Pastaje Mauricio', sentido: 'cobra',
    entidad: 'Francisco J. Giraudo', campo: 'Pastaje', requiere_factura: false, requiere_retencion: false,
    kg_por_ha: 16, hectareas: 31, base: 'mensual', meses_entre_cuotas: 1, cantidad_cuotas: 12,
    indice_mes: 'mismo' };

  const qSep  = { id: 'q1', contrato_id: 'ca', numero: 1, mes: '2026-09-01', mes_indice: '2026-08-01',
    indice: 4373.77, kg: 6950, total: 30397701.50, retencion: 1883015.82, neto: 28514685.68,
    fecha_pago: '2026-10-15' };
  const qDic  = { id: 'q2', contrato_id: 'ca', numero: 2, mes: '2026-12-01', mes_indice: '2026-11-01',
    indice: 4165.759, kg: 6950, total: 28952025.05, retencion: 1735105.50, neto: 27216919.55,
    fecha_pago: null };
  const qNov  = { id: 'q3', contrato_id: 'cm', numero: 1, mes: '2026-11-01', mes_indice: '2026-11-01',
    indice: 4165.759, kg: 496, total: 2066216.46, retencion: null, neto: 2066216.46,
    fecha_pago: null };

  // Sep pagada: liq_previa + factura + retencion + liq_final + comprobante
  const docsSep = [
    { cuota_id: 'q1', tipo: 'liq_previa' },
    { cuota_id: 'q1', tipo: 'factura' },
    { cuota_id: 'q1', tipo: 'retencion' },
    { cuota_id: 'q1', tipo: 'liq_final' },
    { cuota_id: 'q1', tipo: 'comprobante' },
  ];
  // Dic: solo liq_previa + factura + retencion → Con retención, no pagada
  const docsDic = [
    { cuota_id: 'q2', tipo: 'liq_previa' },
    { cuota_id: 'q2', tipo: 'factura' },
    { cuota_id: 'q2', tipo: 'retencion' },
  ];
  // Nov: solo liq_previa → Liquidada
  const docsNov = [{ cuota_id: 'q3', tipo: 'liq_previa' }];

  const r = resumenCampania(
    [azconaC, mauricioC],
    [qSep, qDic, qNov],
    [...docsSep, ...docsDic, ...docsNov],
    '2026/27'
  );

  assertClose('resumen: pagado (sep neto)', r.pagado, 28514685.68, 1);
  assertClose('resumen: porPagar (dic neto)', r.porPagar, 27216919.55, 1);
  assertClose('resumen: porCobrar (nov total)', r.porCobrar, 2066216.46, 1);
  assertClose('resumen: retenciones (sep+dic)', r.retenciones, 1883015.82 + 1735105.50, 1);
  assert('resumen: ret total 3618121', Math.round(r.retenciones * 100) / 100, 3618121.32);
  assert('resumen: faltantes dic (comprobante)', r.cuotasFaltantes.length > 0, true);
}

// ── Tolerancia de pago ────────────────────────────────────────────────────────
console.log('\n── ALQ_TOLERANCIA_PAGO ──');
{
  const neto = 28575855.41; // Sep Azcona real

  // Diferencia $2.41: debe cerrar (transferencia en pesos enteros)
  const dif241 = Math.abs(28575853.00 - neto);
  assert('tol: dif $2.41 cierra', dif241 <= ALQ_TOLERANCIA_PAGO, true);

  // Diferencia $0: cierra
  assert('tol: dif $0 cierra', Math.abs(neto - neto) <= ALQ_TOLERANCIA_PAGO, true);

  // Diferencia $9.99: cierra (dentro del límite)
  assert('tol: dif $9.99 cierra', Math.abs(neto - 9.99 - neto) <= ALQ_TOLERANCIA_PAGO, true);

  // Diferencia $50: no cierra
  const dif50 = Math.abs(neto - 50 - neto);
  assert('tol: dif $50 no cierra', dif50 <= ALQ_TOLERANCIA_PAGO, false);

  // Constante exportada correctamente
  assert('tol: valor = 10', ALQ_TOLERANCIA_PAGO, 10);
}

// ── Soja ──────────────────────────────────────────────────────────────────────
console.log('\n── soja: superficie y cuotas ──');
{
  const A = require('../js/contabilidad/alquileres_calc.js');
  const base = { has_totales: 535, has_monte: 23.5, has_canal_bajo: 19, fraccion_num: 1 };
  const h15 = A.hectareasPagables({ ...base, fraccion_den: 15 });
  const h10 = A.hectareasPagables({ ...base, fraccion_den: 10 });
  assertClose('has 1/15 = 32,8333…', h15, 32.833333333, 1e-6);
  assertClose('has 1/10 = 49,25', h10, 49.25, 1e-9);
  assert('sin desglose usa hectareas', A.hectareasPagables({ hectareas: 278 }), 278);
  assert('fracción a medias usa hectareas', A.hectareasPagables({ hectareas: 10, has_totales: 100, fraccion_num: 1 }), 10);
  assertClose('cuota contrato 2 = 123,125', kgCuota({ hectareas: h10, kg_por_ha: 10, base: 'anual', meses_entre_cuotas: 3 }), 123.125, 1e-9);
  assertClose('cuota contrato 1 = 86,1875', kgCuota({ hectareas: h15, kg_por_ha: 10.5, base: 'anual', meses_entre_cuotas: 3 }), 86.1875, 1e-9);
  assert('índice $/tn → $/qq', A.precioQqDesdeTn(551788.89), 55178.889);
  assert('total contrato 2', totalCuota(123.125, 55178.889), 6793900.71);
  assert('neto con descuento', netoCuota(6793900.71, 0, 100000, 0), 6693900.71);
  assert('neto con descuento y ajuste', netoCuota(6793900.71, 0, 100000, 50000), 6743900.71);
  assert('suma de ajustes', A.sumaAjustes([{ tipo: 'descuento', monto: 100 }, { tipo: 'descuento', monto: 20 }, { tipo: 'ajuste_favor', monto: 5 }]),
    { descuentos: 120, ajustesFavor: 5 });

  console.log('\n── soja: índice por (serie, mes) y unidades ──');
  const idx = [
    { id: 'n', mes: '2026-11-01', promedio: 4165.759 },
    { id: 'm', serie: 'soja_mes', mes: '2026-11-01', promedio: 55178.889 },
    { id: 's', serie: 'soja_semana', mes: '2026-11-01', promedio: 56000 },
  ];
  assert('novillo (sin serie)', A.indiceDe(idx, {}, '2026-11-01').id, 'n');
  assert('soja mes', A.indiceDe(idx, { serie_indice: 'soja_mes' }, '2026-11-01').id, 'm');
  assert('soja semana', A.indiceDe(idx, { serie_indice: 'soja_semana' }, '2026-11-01').id, 's');
  assert('sin índice del mes', A.indiceDe(idx, {}, '2026-12-01'), null);
  assert('unidades novillo', [A.unidadesContrato({}).cantidad, A.unidadesContrato({}).precio], ['kg', '$/kg']);
  assert('unidades soja', [A.unidadesContrato({ serie_indice: 'soja_mes' }).cantidad, A.unidadesContrato({ serie_indice: 'soja_mes' }).precio], ['qq', '$/qq']);
  assert('mes completo cubierto (arranca lunes 2)', A.avisoRangoSoja('soja_mes', '2026-11-01', '2026-11-02', '2026-11-30'), null);
  assert('mes incompleto avisa', !!A.avisoRangoSoja('soja_mes', '2026-11-01', '2026-11-09', '2026-11-30'), true);
  assert('semana ok', A.avisoRangoSoja('soja_semana', '2026-06-01', '2026-06-22', '2026-06-26'), null);
  assert('semana fuera del mes avisa', !!A.avisoRangoSoja('soja_semana', '2026-06-01', '2026-05-25', '2026-05-29'), true);
}

console.log('\n── márgenes: la soja no contamina la estimación de novillo ──');
{
  const fs = require('fs'), vm = require('vm');
  const ctx = vm.createContext({ module: { exports: {} } });
  vm.runInContext(fs.readFileSync(require('path').join(__dirname, '../js/agricultura/margenes_calc.js'), 'utf8'), ctx);
  const idx = [{ serie: 'soja_mes', mes: '2026-11-01', promedio: 55178 }, { serie: 'novillo_mag', mes: '2026-10-01', promedio: 4000 }];
  assert('contrato novillo toma novillo', vm.runInContext('mgUltimoIndice', ctx)(idx, { serie_indice: 'novillo_mag' }), 4000);
  assert('contrato soja toma soja', vm.runInContext('mgUltimoIndice', ctx)(idx, { serie_indice: 'soja_mes' }), 55178);
}

console.log('\n── soja: pagado/saldo y contenido de la liquidación ──');
{
  const A = require('../js/contabilidad/alquileres_calc.js');
  const docs = [{ tipo: 'comprobante', monto: 1000 }, { tipo: 'factura', monto: 9 }, { tipo: 'comprobante', monto: 500 }];
  assert('pagado = comprobantes', A.pagadoCuota(docs), 1500);
  assert('saldo parcial', A.saldoCuota(2000, 1500), 500);
  assert('saldo dentro de tolerancia = 0', A.saldoCuota(1505, 1500), 0);
  const r = resumenCampania([{ id: 'c', sentido: 'paga' }],
    [{ id: 'q', contrato_id: 'c', mes: '2026-12-01', total: 2000, neto: 2000 }],
    docs.map(d => ({ ...d, cuota_id: 'q' })), '2026/27');
  assert('resumen por pagar = saldo', r.porPagar, 500);

  const contrato = { nombre: 'JIG 2', sentido: 'paga', entidad: 'Giraudo SH', serie_indice: 'soja_mes', campo: 'Doña Vica',
    has_totales: 535, has_monte: 23.5, has_canal_bajo: 19, fraccion_num: 1, fraccion_den: 10, kg_por_ha: 10,
    base: 'anual', meses_entre_cuotas: 3, cantidad_cuotas: 7, fecha_inicio: '2025-09-01', fecha_fin: '2028-08-30' };
  const bl = A.bloquesLiquidacionSoja({ tipoLiq: 'previa', contrato,
    cuota: { numero: 1, mes: '2026-12-01', mes_indice: '2026-11-01', kg: 123.125, indice: 55178.889, total: 6793900.71, neto: 6693900.71 },
    parte: { nombre: 'José Ignacio Giraudo', cuit: '20-13489012-7' },
    indiceObj: { periodo_desde: '2026-11-01', periodo_hasta: '2026-11-30', valor_origen: 551788.89 },
    ajustes: [{ tipo: 'descuento', concepto: 'Impuesto inmobiliario rural', monto: 100000, fecha: '2026-12-10' }] });
  assert('orden de bloques', bl.map(b => b.titulo), ['Partes', 'Superficie', 'Alquiler', 'Cotización', 'Liquidación']);
  const t = JSON.stringify(bl);
  for (const x of ['CUIT 30-71599118-3', 'CUIT 20-13489012-7', 'Diciembre 2026 – Febrero 2027', '49,25 ha', '1/10', '123,125 qq',
    'del 01/11/2026 al 30/11/2026 (mes completo)', '$ 551.788,89', '$ 55.178,889', '6.793.900,71', 'Impuesto inmobiliario rural (10/12/2026)', '100.000,00'])
    assert('contiene ' + x, t.includes(x), true);
}

console.log('\n── enero con índice del mes anterior ──');
assert('ene 2027 (anterior) → dic 2026', mesIndice('2027-01-01', 'anterior'), '2026-12-01');

console.log(`\n${passed} pasados · ${failed} fallidos`);
if (failed) process.exit(1);
