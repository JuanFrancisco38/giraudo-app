// tests/test_margenes.js — Tests de margenes_calc.js
'use strict';

const {
  mgNormalizarCampania, mgCampaniaDeFecha, mgInicioTemporada, mgFinTemporada,
  mgNormalizarCultivo, mgEsAlfalfa, mgEsPasturaPermanente,
  mgDuracionDias, mgOcupacionDesde, mgCalcularOcupacion,
  mgPasadasPorLabor, mgAgruparCiclos,
  mgPrecioGranoPonderado, mgDistribuirGrano,
  mgImplantacionPorCampania, mgRedistribuirImplantacion,
  mgCalcularMargen, mgCalcularLineasCiclo, mgCostoRealLabor,
  mgAjustarLinea, mgRecalcularLinea,
  mgArsAUsd, mgMontosLinea,
  mgDiasEnCampania, mgDiasTemporada, mgCostoAlquilerCiclo, mgOcupacionEnCampania,
  mgNombreCanonCampo, mgAlquilerCampoCampania, mgResolverTarifaLabor,
  mgCampaniasDePeriodo, mgSugerirAlquilerDeBoletas, mgDatosFilaAlquilerPanel,
  mgPorcentajesCiclo, mgArmarReporteCiclo,
  mgTotalesPorCampo, mgTotalGeneral, mgArmarReporteCampania, mgEstadoMargenCiclo,
  mgCicloVivoEnCampania, mgCicloDuplicado,
  mgLineaCarne, mgAportesMargen, mgLineaPastaje,
} = require('../js/agricultura/margenes_calc.js');
const { mgHtmlTablaReporte, mgHtmlTablaCampania, _mgFmtFechaPdf, _mgExcelHojasCiclo, _mgExcelHojasCampania } = require('../js/agricultura/reporte_margenes.js');

let passed = 0, failed = 0;

function assert(nombre, obtenido, esperado) {
  const ok = JSON.stringify(obtenido) === JSON.stringify(esperado);
  if (ok) { console.log(`  ✅ ${nombre}`); passed++; }
  else { console.error(`  ❌ ${nombre}\n     Esperado: ${JSON.stringify(esperado)}\n     Obtenido: ${JSON.stringify(obtenido)}`); failed++; }
}
function assertCerca(nombre, obtenido, esperado, tolerancia) {
  const ok = Math.abs(obtenido - esperado) <= (tolerancia || 0.01);
  if (ok) { console.log(`  ✅ ${nombre}`); passed++; }
  else { console.error(`  ❌ ${nombre}\n     Esperado: ${esperado} ± ${tolerancia}\n     Obtenido: ${obtenido}`); failed++; }
}

// ── Cultivos ─────────────────────────────────────────────────────────────────
console.log('\n── Normalización de cultivos ──');
assert('soja',          mgNormalizarCultivo('Soja'),          'soja');
assert('soja segunda',  mgNormalizarCultivo('Soja de segunda'), 'soja_segunda');
assert('alfalfa',       mgNormalizarCultivo('ALFALFA'),        'alfalfa');
assert('grama rhodes',  mgNormalizarCultivo('Grama Rhodes'),   'grama_rhodes');
assert('es alfalfa',    mgEsAlfalfa('alfalfa'), true);
assert('grama permanente', mgEsPasturaPermanente('grama_rhodes'), true);

// ── Campaña de fecha ─────────────────────────────────────────────────────────
console.log('\n── Campaña de fecha ──');
assert('julio → nueva camp', mgCampaniaDeFecha('2025-07-01'), '25/26');
assert('junio → camp anterior', mgCampaniaDeFecha('2026-06-30'), '25/26');
assert('inicio temporada 25/26', mgInicioTemporada('25/26'), '2025-07-01');
assert('fin temporada 25/26', mgFinTemporada('25/26'), '2026-06-30');

// ── Test 1: Ocupación — días entre dos fechas ─────────────────────────────────
console.log('\n── Test 1: Ocupación ──');
{
  const cicloActual = { campania: '25/26', fecha_fin: '2026-04-12' };
  const cicloAnterior = { fecha_fin: '2025-04-15' };
  const ocp = mgCalcularOcupacion(cicloActual, cicloAnterior);
  assert('ocupacion_desde = fecha_fin anterior', ocp.desde, '2025-04-15');
  assert('ocupacion_hasta = fecha_fin ciclo', ocp.hasta, '2026-04-12');
  const dias = mgDuracionDias(ocp.desde, ocp.hasta);
  assert('362 días (15/4/2025 → 12/4/2026)', dias, 362);
}

// Sin ciclo anterior → 1 julio
{
  const ciclo = { campania: '25/26', fecha_fin: '2026-04-12' };
  const ocp = mgCalcularOcupacion(ciclo, null);
  assert('sin anterior → 1 julio', ocp.desde, '2025-07-01');
}

// ── Test 2: Alquiler por días, dos cultivos del mismo lote ────────────────────
console.log('\n── Test 2: Alquiler por días, dos cultivos ──');
{
  const alquileres = { '25/26': { totalArs: 100000, hectareasBase: 100 } };
  const ocpTrigo = { desde: '2025-04-15', hasta: '2025-12-20' };
  const ocpSoja  = { desde: '2025-12-20', hasta: '2026-04-12' };
  const ha = 100;
  const rTrigo = mgCostoAlquilerCiclo(alquileres, ocpTrigo, ha);
  const rSoja  = mgCostoAlquilerCiclo(alquileres, ocpSoja,  ha);
  const rTotal = mgCostoAlquilerCiclo(alquileres, { desde: '2025-04-15', hasta: '2026-04-12' }, ha);

  // Los días de cada cultivo no se superponen: trigo + soja = total conjunto
  assertCerca('días trigo + soja = total', rTrigo.total + rSoja.total, rTotal.total, 1);

  // Trigo va de 15/4/2025 a 20/12/2025: 100% en campaña 25/26
  const diasTrigo = mgDiasEnCampania('2025-04-15', '2025-12-20', '25/26');
  const diasSoja  = mgDiasEnCampania('2025-12-20', '2026-04-12', '25/26');
  const diasTotal = mgDiasEnCampania('2025-04-15', '2026-04-12', '25/26');
  assert('días no se duplican', diasTrigo + diasSoja, diasTotal);
}

// ── Test 3: Alquiler cruzando campañas ────────────────────────────────────────
console.log('\n── Test 3: Alquiler cruzando campañas ──');
{
  const alquileres = {
    '24/25': { totalArs: 90000,  hectareasBase: 100 },
    '25/26': { totalArs: 100000, hectareasBase: 100 },
  };
  // Ciclo ocupa: de 1/4/2025 a 15/9/2025 → cruza el 30/6/2025
  const ocp = { desde: '2025-04-01', hasta: '2025-09-15' };
  const r = mgCostoAlquilerCiclo(alquileres, ocp, 100);
  assert('cruza dos campañas', r.detalle.length, 2);
  const camps = r.detalle.map(d => d.campania).sort();
  assert('campañas 24/25 y 25/26', camps, ['24/25', '25/26']);
  // 24/25: 01/04→30/06 = 90 días solapados + 1 día corte = 91; 25/26: 01/07→15/09 = 76; suma = 167
  const d2425 = r.detalle.find(d => d.campania === '24/25').dias;
  const d2526 = r.detalle.find(d => d.campania === '25/26').dias;
  assert('días en 24/25', d2425, 91);
  assert('días en 25/26', d2526, 76);
  assert('suma conserva mgDuracionDias', d2425 + d2526, mgDuracionDias(ocp.desde, ocp.hasta));
}

// ── Test 4: Precio ponderado ──────────────────────────────────────────────────
console.log('\n── Test 4: Precio ponderado de granos ──');
{
  const liqs = [
    { grano: 'Soja', campania: '25/26', kg: 100000, subtotal: 30000000, precio_tt: 300000 },
    { grano: 'Soja', campania: '25/26', kg:  50000, subtotal: 16500000, precio_tt: 330000 },
  ];
  const precio = mgPrecioGranoPonderado(liqs, 'soja', '25/26');
  assertCerca('precio ponderado $310/kg', precio, 310, 1);
}

// ── Test 5: Vendido / sin vender ──────────────────────────────────────────────
console.log('\n── Test 5: Vendido / sin vender ──');
{
  const liqs = [{ grano: 'Soja', campania: '25/26', kg: 150000, subtotal: 46500000, precio_tt: 310000 }];
  const r = mgDistribuirGrano(217000, liqs, 'soja', '25/26');
  assert('kg vendidos', r.kgVendidos, 150000);
  assert('kg sin vender', r.kgSinVender, 67000);
}

// ── Test 6: Implantación prorrateada ─────────────────────────────────────────
console.log('\n── Test 6: Implantación prorrateada ──');
{
  assertCerca('9800 / 4 = 2450', mgImplantacionPorCampania(9800, 4), 2450, 0.01);
  assertCerca('9800 / 3 = 3266.67', mgRedistribuirImplantacion(9800, 3), 3266.67, 0.01);
}

// ── Normalización de nombre de campo ─────────────────────────────────────────
console.log('\n── mgNombreCanonCampo ──');
{
  assert('Azcona → canónico',      mgNombreCanonCampo('Azcona'),           'Don Alfredo (Azcona)');
  assert('azcona minúscula',        mgNombreCanonCampo('azcona'),           'Don Alfredo (Azcona)');
  assert('Don Alfredo → canónico', mgNombreCanonCampo('Don Alfredo'),      'Don Alfredo (Azcona)');
  assert('Don Alfredo (Azcona)',    mgNombreCanonCampo('Don Alfredo (Azcona)'), 'Don Alfredo (Azcona)');
  assert('Sant Yago sin guión',     mgNombreCanonCampo('Sant Yago'),        'Sant-Yago');
  assert('Sant-Yago con guión',     mgNombreCanonCampo('Sant-Yago'),        'Sant-Yago');
  assert('Doña Vica con tilde',     mgNombreCanonCampo('Doña Vica'),        'Doña Vica');
  assert('Dona Vica sin tilde',     mgNombreCanonCampo('Dona Vica'),        'Doña Vica');
  assert('campo desconocido pasa', mgNombreCanonCampo('Otro campo'),       'Otro campo');
  assert('null seguro',             mgNombreCanonCampo(null),               null);
}

// ── Test 8: Agrupación de ciclos ──────────────────────────────────────────────
console.log('\n── Test 8: Agrupación de ciclos ──');
{
  const lotes = [{ id: 'l1', campo: 'Doña Vica', lote: '1', hectareas: 100 }];
  const trabajos = [
    // Trigo: siembra junio, cosecha diciembre
    { id: 't1', lote_id: 'l1', tipo_labor: 'siembra',  cultivo: 'Trigo', campania: '25/26', fecha: '2025-06-10', rendimiento: null },
    { id: 't2', lote_id: 'l1', tipo_labor: 'cosecha',  cultivo: 'Trigo', campania: '25/26', fecha: '2025-12-05', rendimiento: 3200 },
    // Soja de segunda: siembra diciembre, cosecha abril
    { id: 't3', lote_id: 'l1', tipo_labor: 'siembra',  cultivo: 'Soja de segunda', campania: '25/26', fecha: '2025-12-10', rendimiento: null },
    { id: 't4', lote_id: 'l1', tipo_labor: 'cosecha',  cultivo: 'Soja de segunda', campania: '25/26', fecha: '2026-04-08', rendimiento: 2400 },
  ];
  const { ciclosPropuestos, sinCiclo } = mgAgruparCiclos(trabajos, lotes, []);
  assert('dos ciclos propuestos', ciclosPropuestos.length, 2);
  assert('sin trabajos sin ciclo', sinCiclo.length, 0);
  const cultivos = ciclosPropuestos.map(c => c.cultivo).sort();
  assert('trigo y soja_segunda', cultivos, ['soja_segunda', 'trigo']);
}

// Alfalfa plurianual: todas las campañas = un solo ciclo
{
  const lotes = [{ id: 'l2', campo: 'Sant-Yago', lote: '3', hectareas: 60 }];
  const trabajos = [
    { id: 'a1', lote_id: 'l2', tipo_labor: 'siembra', cultivo: 'Alfalfa', campania: '23/24', fecha: '2023-08-15' },
    { id: 'a2', lote_id: 'l2', tipo_labor: 'corte',   cultivo: 'Alfalfa', campania: '24/25', fecha: '2024-10-20' },
    { id: 'a3', lote_id: 'l2', tipo_labor: 'corte',   cultivo: 'Alfalfa', campania: '25/26', fecha: '2025-10-18' },
  ];
  const { ciclosPropuestos } = mgAgruparCiclos(trabajos, lotes, []);
  assert('alfalfa = un solo ciclo', ciclosPropuestos.length, 1);
  assert('alfalfa plurianual', ciclosPropuestos[0].plurianual, true);
  assert('vida útil 4', ciclosPropuestos[0].vida_util_campanias, 4);
}

// Ha de trabajos: dos cultivos 30+30 en un lote de 60 ha
{
  const lotes = [{ id: 'l3', campo: 'Doña Vica', lote: '3', hectareas: 60 }];
  const trabajos = [
    { id: 'w1', lote_id: 'l3', tipo_labor: 'siembra', cultivo: 'Trigo',   campania: '26/27', fecha: '2026-06-10', hectareas: 30 },
    { id: 'w2', lote_id: 'l3', tipo_labor: 'cosecha', cultivo: 'Trigo',   campania: '26/27', fecha: '2026-12-05', hectareas: 30 },
    { id: 'w3', lote_id: 'l3', tipo_labor: 'siembra', cultivo: 'Girasol', campania: '26/27', fecha: '2026-10-20', hectareas: 30 },
    { id: 'w4', lote_id: 'l3', tipo_labor: 'cosecha', cultivo: 'Girasol', campania: '26/27', fecha: '2027-03-15', hectareas: 30 },
  ];
  const { ciclosPropuestos, avisos } = mgAgruparCiclos(trabajos, lotes, []);
  assert('dos ciclos 30+30', ciclosPropuestos.length, 2);
  const haTrigo   = ciclosPropuestos.find(c => c.cultivo === 'trigo')?.hectareas;
  const haGirasol = ciclosPropuestos.find(c => c.cultivo === 'girasol')?.hectareas;
  assert('trigo: 30 ha', haTrigo, 30);
  assert('girasol: 30 ha', haGirasol, 30);
  assert('sin aviso (30+30 = 60, no supera)', avisos.length, 0);
}

// Aviso HA: solo si hay superposición de fechas Y suma > lote.hectareas
// Caso A: trigo 78 ha (siembra jun, cosecha 29/11) + soja 78 ha (siembra 30/11) en lote 78 ha
//   → trigo fin_ciclo 29/11, soja inicio 30/11: NO se superponen → sin aviso
{
  const lotes = [{ id: 'la', campo: 'Doña Vica', lote: '5', hectareas: 78 }];
  const trabajos = [
    { id: 'ta1', lote_id: 'la', tipo_labor: 'siembra', cultivo: 'Trigo',       campania: '26/27', fecha: '2026-06-01', hectareas: 78 },
    { id: 'ta2', lote_id: 'la', tipo_labor: 'cosecha', cultivo: 'Trigo',       campania: '26/27', fecha: '2026-11-29', hectareas: 78 },
    { id: 'ta3', lote_id: 'la', tipo_labor: 'siembra', cultivo: 'Soja segunda',campania: '26/27', fecha: '2026-11-30', hectareas: 78 },
    { id: 'ta4', lote_id: 'la', tipo_labor: 'cosecha', cultivo: 'Soja segunda',campania: '26/27', fecha: '2027-04-10', hectareas: 78 },
  ];
  const { avisos } = mgAgruparCiclos(trabajos, lotes, []);
  assert('trigo+soja secuenciales (78+78 ha) → sin aviso', avisos.length, 0);
}

// Caso B: trigo 30 ha + girasol 30 ha superpuestos en lote 60 → sin aviso (suma ≤ lote)
{
  const lotes = [{ id: 'lb', campo: 'Doña Vica', lote: '6', hectareas: 60 }];
  const trabajos = [
    { id: 'tb1', lote_id: 'lb', tipo_labor: 'siembra', cultivo: 'Trigo',   campania: '26/27', fecha: '2026-06-10', hectareas: 30 },
    { id: 'tb2', lote_id: 'lb', tipo_labor: 'cosecha', cultivo: 'Trigo',   campania: '26/27', fecha: '2026-12-05', hectareas: 30 },
    { id: 'tb3', lote_id: 'lb', tipo_labor: 'siembra', cultivo: 'Girasol', campania: '26/27', fecha: '2026-10-20', hectareas: 30 },
    { id: 'tb4', lote_id: 'lb', tipo_labor: 'cosecha', cultivo: 'Girasol', campania: '26/27', fecha: '2027-03-15', hectareas: 30 },
  ];
  const { avisos } = mgAgruparCiclos(trabajos, lotes, []);
  assert('trigo+girasol superpuestos 30+30 en lote 60 → sin aviso', avisos.length, 0);
}

// Caso C: 40 ha + 35 ha superpuestos en lote 60 → con aviso (75 > 60)
{
  const lotes = [{ id: 'lc', campo: 'Doña Vica', lote: '7', hectareas: 60 }];
  const trabajos = [
    { id: 'tc1', lote_id: 'lc', tipo_labor: 'siembra', cultivo: 'Soja', campania: '25/26', fecha: '2025-10-01', hectareas: 40 },
    { id: 'tc2', lote_id: 'lc', tipo_labor: 'cosecha', cultivo: 'Soja', campania: '25/26', fecha: '2026-04-15', hectareas: 40 },
    { id: 'tc3', lote_id: 'lc', tipo_labor: 'siembra', cultivo: 'Maiz', campania: '25/26', fecha: '2025-09-15', hectareas: 35 },
    { id: 'tc4', lote_id: 'lc', tipo_labor: 'cosecha', cultivo: 'Maiz', campania: '25/26', fecha: '2026-03-20', hectareas: 35 },
  ];
  const { avisos } = mgAgruparCiclos(trabajos, lotes, []);
  assert('soja+maíz superpuestos 40+35 en lote 60 → con aviso', avisos.length > 0, true);
}

// Si no hay siembra: usar máximo de ha de los trabajos
{
  const lotes = [{ id: 'l5', campo: 'Sant-Yago', lote: '2', hectareas: 80 }];
  const trabajos = [
    { id: 'y1', lote_id: 'l5', tipo_labor: 'pulverizacion', cultivo: 'Soja', campania: '25/26', fecha: '2025-11-10', hectareas: 50 },
    { id: 'y2', lote_id: 'l5', tipo_labor: 'cosecha',       cultivo: 'Soja', campania: '25/26', fecha: '2026-04-01', hectareas: 50 },
  ];
  const { ciclosPropuestos } = mgAgruparCiclos(trabajos, lotes, []);
  assert('sin siembra: usa máximo de ha trabajos', ciclosPropuestos[0]?.hectareas, 50);
}

// No duplicar si ya existe
{
  const lotes = [{ id: 'l1', campo: 'Doña Vica', lote: '1', hectareas: 100 }];
  const trabajos = [
    { id: 't1', lote_id: 'l1', tipo_labor: 'siembra', cultivo: 'Soja', campania: '25/26', fecha: '2025-10-01' },
  ];
  const existentes = [{ lote_id: 'l1', cultivo: 'soja', campania: '25/26' }];
  const { ciclosPropuestos } = mgAgruparCiclos(trabajos, lotes, existentes);
  assert('no duplica ciclo existente', ciclosPropuestos.length, 0);
}

// ── Test 9: Ajuste de línea ───────────────────────────────────────────────────
console.log('\n── Test 9: Ajuste de línea ──');
{
  const linea = {
    id: 'ln1', tipo: 'costo', rubro: 'insumos', origen: 'auto',
    monto_ars_calc: 8292, monto_ars: 8292, ajustada: false,
  };
  // Ajuste manual
  const ajustada = mgAjustarLinea(linea, 8100, 'Precio corregido');
  assert('monto_ars ajustado', ajustada.monto_ars, 8100);
  assert('flag ajustada = true', ajustada.ajustada, true);
  assert('monto_calc preservado', ajustada.monto_ars_calc, 8292);
  assert('nota guardada', ajustada.nota, 'Precio corregido');

  // Recalcular respeta ajuste
  const recalc = mgRecalcularLinea(ajustada, 8500, null);
  assert('recalc actualiza monto_calc', recalc.monto_ars_calc, 8500);
  assert('recalc no pisa monto ajustado', recalc.monto_ars, 8100);

  // Recalcular sin ajuste sí pisa
  const noAjustada = mgRecalcularLinea(linea, 9000, null);
  assert('recalc pisa línea no ajustada', noAjustada.monto_ars, 9000);

  // Línea manual no se pisa
  const manual = { ...linea, origen: 'manual', monto_ars: 500 };
  const manualRecalc = mgRecalcularLinea(manual, 600, null);
  assert('recalc no pisa línea manual', manualRecalc.monto_ars, 500);
}

// ── Test 10: Sin precio estimado → monto null, margen incompleto ──────────────
console.log('\n── Test 10: Sin precio estimado ──');
{
  const lineas = [
    { tipo: 'ingreso', rubro: 'grano_vendido',   monto_ars: 68000, excluida: false },
    { tipo: 'ingreso', rubro: 'grano_estimado',  monto_ars: null,  excluida: false }, // sin precio
    { tipo: 'costo',   rubro: 'insumos',         monto_ars: 20000, excluida: false },
  ];
  const r = mgCalcularMargen(lineas, 62);
  assert('margen incompleto = true', r.incompleto, true);
  assert('ingreso suma solo los que tienen precio', r.ingreso, 68000);
}

// ── Test 11: Ganadería — grama rhodes ────────────────────────────────────────
console.log('\n── Test 11: Ganadería — grama rhodes ──');
{
  // Lote grama rhodes: pastoreo puro, sin vida_util_campanias
  const { ciclosPropuestos } = mgAgruparCiclos(
    [{ id: 'g1', lote_id: 'lg1', tipo_labor: 'pulverizacion', cultivo: 'Grama Rhodes', campania: '25/26', fecha: '2025-08-01' }],
    [{ id: 'lg1', campo: 'Don Alfredo (Azcona)', lote: '5', hectareas: 40 }],
    []
  );
  assert('grama = 1 ciclo', ciclosPropuestos.length, 1);
  const c = ciclosPropuestos[0];
  assert('uso pastoreo', c.uso, 'pastoreo');
  assert('sin vida útil (null)', c.vida_util_campanias, null);
  assert('hectareas_ganaderia = hectareas lote', c.hectareas_ganaderia, 40);

  // Ingreso ganadero: 4800 kg × 2.1 USD/kg vivo = 10080 USD
  const ingreso = 4800 * 2.1;
  assertCerca('ingreso ganadero 10080 USD', ingreso, 10080, 0.01);
}

// ── Test 12: Un solo margen, dos aportes (alfalfa mixta) ──────────────────────
console.log('\n── Test 12: Margen con dos aportes ──');
{
  const lineas = [
    { tipo: 'ingreso', rubro: 'rollos_vendidos',  monto_ars: 12920, excluida: false },
    { tipo: 'ingreso', rubro: 'rollos_consumo',   monto_ars:  6120, excluida: false },
    { tipo: 'ingreso', rubro: 'carne_producida',  monto_ars:  6300, excluida: false },
    { tipo: 'costo',   rubro: 'insumos',          monto_ars:  5000, excluida: false },
  ];
  const r = mgCalcularMargen(lineas, 30);
  assert('ingreso total = 25340', r.ingreso, 25340);
  assert('margen = 20340', r.margen, 20340);
  // Aporte agrícola = rollos vendidos + consumo
  const agricola = lineas.filter(l => ['rollos_vendidos','rollos_consumo'].includes(l.rubro)).reduce((s,l) => s + l.monto_ars, 0);
  const ganadero = lineas.filter(l => l.rubro === 'carne_producida').reduce((s,l) => s + l.monto_ars, 0);
  assert('aporte agrícola = 19040', agricola, 19040);
  assert('aporte ganadero = 6300', ganadero, 6300);
}

// ── Test 13: Sin precio del kilo vivo ────────────────────────────────────────
console.log('\n── Test 13: Sin precio kilo vivo ──');
{
  const lineas = [
    { tipo: 'ingreso', rubro: 'carne_producida', monto_ars: null, excluida: false },
    { tipo: 'costo',   rubro: 'alquiler',        monto_ars: 5000, excluida: false },
  ];
  const r = mgCalcularMargen(lineas, 40);
  assert('sin precio kilo → incompleto', r.incompleto, true);
}

// ── Pasadas por labor ─────────────────────────────────────────────────────────
console.log('\n── Pasadas por labor ──');
{
  const trabajos = [
    { tipo_labor: 'pulverizacion' }, { tipo_labor: 'pulverizacion' }, { tipo_labor: 'pulverizacion' },
    { tipo_labor: 'siembra' }, { tipo_labor: 'cosecha' },
  ];
  const r = mgPasadasPorLabor(trabajos);
  assert('3 pulverizaciones', r.pulverizacion, 3);
  assert('1 siembra', r.siembra, 1);
}

// ════════════════════════════════════════════════════════════════════════════
// ── Fase B: cálculo de márgenes ──────────────────────────────────────────────
// ════════════════════════════════════════════════════════════════════════════

// B-1: Precio ponderado
console.log('\n── Fase B-1: Precio ponderado ──');
{
  const liq = [
    { grano: 'soja', campania: '26/27', kg: 100000, subtotal: 30000000, precio_tt: 300 },
    { grano: 'soja', campania: '26/27', kg:  50000, subtotal: 16500000, precio_tt: 330 },
  ];
  const precio = mgPrecioGranoPonderado(liq, 'Soja', '26/27');
  assertCerca('precio ponderado 100k@300 + 50k@330 = 310 $/kg', precio, 310, 0.1);
}

// B-2: Vendido / sin vender
console.log('\n── Fase B-2: Vendido / sin vender ──');
{
  const liq = [
    { grano: 'soja', campania: '26/27', kg: 150000, subtotal: 46500000, precio_tt: 310 },
  ];
  const r = mgDistribuirGrano(217000, liq, 'Soja', '26/27');
  assert('vendidos = 150000', r.kgVendidos, 150000);
  assert('sin vender = 67000', r.kgSinVender, 67000);
  assertCerca('precio real $/kg = 310', r.precioRealKg, 310, 0.01);
}

// B-3: Sin precio estimado → monto null, margen incompleto
console.log('\n── Fase B-3: Sin precio estimado ──');
{
  const ciclo = { lote_id: 'l1', cultivo: 'Trigo', campania: '26/27', hectareas: 100, fecha_inicio: '2026-06-01', fecha_fin: '2026-12-01' };
  const trabajos = [
    { id: 't1', tipo_labor: 'cosecha', rendimiento: 3000, hectareas: 100,
      trabajo_insumos: [], trabajo_maquinaria: [], trabajo_contratista: [] },
  ];
  const liq = []; // nada vendido
  const precios = []; // sin precio estimado
  const { lineas, sinPrecioEstimado, estado } = mgCalcularLineasCiclo(ciclo, trabajos, liq, precios, [], {});
  const sinVender = lineas.find(l => l.id_ref === 'granos_sin_vender');
  assert('sin precio estimado: monto_ars null', sinVender?.monto_ars, null);
  assert('sinPrecioEstimado = true', sinPrecioEstimado, true);
  assert('estado = incompleto', estado, 'incompleto');
}

// B-4: Margen demo soja 62 ha
console.log('\n── Fase B-4: Margen demo soja 62 ha ──');
{
  // Datos según spec:
  // Ingresos: 47.700 vendido + 20.435 sin vender = 68.135
  // Costos base tarifa: semilla 8.292 + herbicida 3.708 + fungicida 620 + labor tarifa 15.872 + contratista 3.054
  //   total = 31.546; margen = 36.589; margen/ha = 36.589/62 = 590,1
  // Con tarifa labores = 4.489 en lugar de 3.708 → costos = 32.321; margen = 35.814 ~ 35808 (spec)
  const HA = 62;
  const lineas = [
    { tipo: 'ingreso', monto_ars: 47700, excluida: false },
    { tipo: 'ingreso', monto_ars: 20435, excluida: false },
    { tipo: 'costo',  monto_ars:  8292, excluida: false },
    { tipo: 'costo',  monto_ars:  3708, excluida: false },
    { tipo: 'costo',  monto_ars:   620, excluida: false },
    { tipo: 'costo',  monto_ars: 15872, excluida: false },
    { tipo: 'costo',  monto_ars:  3054, excluida: false },
  ];
  const r = mgCalcularMargen(lineas, HA);
  assertCerca('ingreso = 68135', r.ingreso, 68135, 1);
  assertCerca('costo = 31546',   r.costo,   31546, 1);
  assertCerca('margen = 36589',  r.margen,  36589, 1);
  assertCerca('margen/ha = 590.1', r.margenHa, 590.1, 0.5);
}

// B-5: Ajuste de línea + recalcular respeta ajuste
console.log('\n── Fase B-5: Ajuste y recalcular ──');
{
  const linea = { id_ref: 'granos_vendidos', tipo: 'ingreso', monto_ars: 50000, monto_ars_calc: 50000, ajustada: false, origen: 'calculado' };
  const ajustada = mgAjustarLinea(linea, 48000, 'descuento calidad');
  assert('monto ajustado = 48000', ajustada.monto_ars, 48000);
  assert('monto_calc preservado',  linea.monto_ars_calc, 50000);
  assert('ajustada = true', ajustada.ajustada, true);
  // Recalcular: línea ajustada NO se pisa
  const recalc = mgRecalcularLinea(ajustada, 52000, null);
  assert('recalcular: monto ajustado no pisado', recalc.monto_ars, 48000);
  assert('recalcular: monto_calc actualizado', recalc.monto_ars_calc, 52000);
  // Línea no ajustada SÍ se pisa
  const linea2 = { id_ref: 'labor_siembra', tipo: 'costo', monto_ars: 10000, monto_ars_calc: 10000, ajustada: false, origen: 'calculado' };
  const recalc2 = mgRecalcularLinea(linea2, 12000, null);
  assert('recalcular: sin ajuste se actualiza', recalc2.monto_ars, 12000);
}

// B-6: Ciclo en curso (sin cosecha) → sin ingresos de grano, estado en_curso
console.log('\n── Fase B-6: Ciclo en curso ──');
{
  const ciclo = { lote_id: 'l1', cultivo: 'Soja', campania: '26/27', hectareas: 50, fecha_inicio: '2026-10-01', fecha_fin: null };
  const trabajos = [
    { id: 't1', tipo_labor: 'siembra', rendimiento: null, hectareas: 50,
      trabajo_insumos: [{ insumo: 'Semilla soja RR', cantidad: 60, costo_total: 90000 }],
      trabajo_maquinaria: [{}], trabajo_contratista: [] },
    { id: 't2', tipo_labor: 'pulverizacion', rendimiento: null, hectareas: 50,
      trabajo_insumos: [{ insumo: 'Glifosato', cantidad: 4, costo_total: 20000 }],
      trabajo_maquinaria: [{}], trabajo_contratista: [] },
  ];
  const { lineas, estado, kgCosecha } = mgCalcularLineasCiclo(ciclo, trabajos, [], [], [], {});
  assert('en curso: sin ingresos de grano', lineas.filter(l => l.rubro === 'granos').length, 0);
  assert('en curso: tiene costos de insumos', lineas.filter(l => l.tipo === 'costo').length > 0, true);
  assert('en curso: estado = en_curso', estado, 'en_curso');
  assert('en curso: kgCosecha = 0', kgCosecha, 0);
}

// B-7: Moneda — TC de referencia, marca tc_estimado
console.log('\n── Fase B-7: Moneda ──');
{
  const r = mgMontosLinea(1200000, null, 1300);
  assertCerca('monto_usd = 1200000/1300', r.monto_usd, 923.08, 0.1);
  assert('tc_estimado = true sin TC de fecha', r.tc_estimado, true);
  const r2 = mgMontosLinea(1300000, 1300, null);
  assert('tc_estimado = false con TC de fecha', r2.tc_estimado, false);
  assertCerca('monto_usd con TC fecha', r2.monto_usd, 1000, 0.01);
}

// B-9: mgCostoRealLabor siempre null
console.log('\n── Fase B-9: mgCostoRealLabor → null ──');
{
  assert('costo real = null', mgCostoRealLabor({ id: 'x', origen_id: 'abc' }), null);
}

// ════════════════════════════════════════════════════════════════════════════
// ── Correcciones Fase B ───────────────────────────────────────────────────────
// ════════════════════════════════════════════════════════════════════════════

// C-1: kgCosecha = Σ rendimiento sin multiplicar por ha
console.log('\n── Corr C-1: kgCosecha = rendimiento total (no × ha) ──');
{
  const ciclo = { lote_id: 'l1', cultivo: 'Trigo', campania: '26/27', hectareas: 100,
                  fecha_inicio: '2026-06-01', fecha_fin: '2026-11-30' };
  // rendimiento = 30000 kg TOTALES (rinde 300 kg/ha × 100 ha)
  const trabajos = [
    { id: 't1', tipo_labor: 'cosecha', rendimiento: 30000, hectareas: 100,
      trabajo_insumos: [], trabajo_maquinaria: [], trabajo_contratista: [] },
  ];
  const liq = [{ grano: 'trigo', campania: '26/27', kg: 30000, subtotal: 7500000, precio_tt: 250 }];
  const { kgCosecha, lineas } = mgCalcularLineasCiclo(ciclo, trabajos, liq, [], [], {});
  assert('C-1: kgCosecha = 30000 (no 3.000.000)', kgCosecha, 30000);
  const vendida = lineas.find(l => l.id_ref === 'granos_vendidos');
  assert('C-1: cantidad vendida = 30000', vendida?.cantidad, 30000);
}

// C-2: Vendido parcial entre dos lotes del mismo cultivo
console.log('\n── Corr C-2: Vendido parcial — dos lotes mismo cultivo ──');
{
  // Lote A: 60.000 kg cosechados. Lote B: 40.000 kg. Total = 100.000 kg.
  // Liquidaciones: 60.000 kg vendidos de soja 26/27.
  // proporción = 60.000/100.000 = 60 % → lote A vende 36.000, sin vender 24.000.
  const cicloA = { lote_id: 'lA', cultivo: 'Soja', campania: '26/27', hectareas: 60,
                   fecha_inicio: '2026-10-01', fecha_fin: '2027-04-01' };
  const trabajosA = [
    { id: 'tA1', tipo_labor: 'cosecha', rendimiento: 60000, hectareas: 60,
      trabajo_insumos: [], trabajo_maquinaria: [], trabajo_contratista: [] },
  ];
  // Lote B (también cosecha soja, viene en _mgTrabajos pero se pasa como kgTotalCultivo)
  const liq = [{ grano: 'soja', campania: '26/27', kg: 60000, subtotal: 18000000, precio_tt: 300 }];
  const kgTotalCultivo = 100000; // 60.000 lote A + 40.000 lote B
  const { lineas } = mgCalcularLineasCiclo(cicloA, trabajosA, liq, [], [], { kgTotalCultivo });
  const vendida   = lineas.find(l => l.id_ref === 'granos_vendidos');
  const sinVender = lineas.find(l => l.id_ref === 'granos_sin_vender');
  assert('C-2: kg vendidos lote A = 36000', vendida?.cantidad, 36000);
  assert('C-2: kg sin vender lote A = 24000', sinVender?.cantidad, 24000);
}

// C-3: Precio en dólares convertido a pesos con TC → marca tc_estimado
console.log('\n── Corr C-3: Precio USD/tn convertido ──');
{
  // Precio trigo: 220 USD/tn, TC = 1300 → 286 $/kg
  const ciclo = { lote_id: 'lx', cultivo: 'Trigo', campania: '26/27', hectareas: 50,
                  fecha_inicio: '2026-06-01', fecha_fin: '2026-11-30' };
  const trabajos = [
    { id: 'tx1', tipo_labor: 'cosecha', rendimiento: 15000, hectareas: 50,
      trabajo_insumos: [], trabajo_maquinaria: [], trabajo_contratista: [] },
  ];
  // Sin liquidaciones → todo sin vender; precio en USD/tn
  const precios = [
    { campania: '26/27', producto: 'trigo', tipo: 'estimado', precio: 220, unidad: 'usd_tn' },
  ];
  const tcUsd = 1300;
  const { lineas } = mgCalcularLineasCiclo(ciclo, trabajos, [], precios, [], { tcUsd });
  const sinVender = lineas.find(l => l.id_ref === 'granos_sin_vender');
  assertCerca('C-3: precio_unitario = 220×1300/1000 = 286 $/kg', sinVender?.precio_unitario, 286, 0.1);
  assert('C-3: tc_estimado = true', sinVender?.tc_estimado, true);
}

// C-4: Campaña con formatos distintos en liquidaciones se normaliza
console.log('\n── Corr C-4: Normalización de campaña en liquidaciones ──');
{
  const liq = [
    { grano: 'soja', campania: '2026/2027', kg: 50000, subtotal: 15000000, precio_tt: 300 },
    { grano: 'soja', campania: '26/27',     kg: 30000, subtotal:  9000000, precio_tt: 300 },
  ];
  // mgPrecioGranoPonderado normaliza la campaña → debe sumar ambas filas
  const precio = mgPrecioGranoPonderado(liq, 'Soja', '26/27');
  assertCerca('C-4: suma ambos formatos → precio = 300 $/kg', precio, 300, 0.01);
  // mgDistribuirGrano también
  const r = mgDistribuirGrano(100000, liq, 'Soja', '26/27');
  assert('C-4: kgVendidos = 80000 (50k + 30k)', r.kgVendidos, 80000);
}

// ── Ajustes visuales B1–B4 (lógica pura) ─────────────────────────────────────

// B1: _mgRubroInsumo con tabla_precios (ítem 4)
{
  console.log('\n── B1: Rubro insumo desde tabla_precios ──');
  const ciclo = { id: 1, lote_id: 1, cultivo: 'Soja', campania: '26/27', hectareas: 100, fecha_fin: '2027-04-01' };
  function mkTrabajo(insumo) {
    return [{
      id: 101, lote_id: 1, cultivo: 'Soja', campania: '26/27', tipo_labor: 'pulverizacion',
      hectareas: 100, rendimiento: 0, tarifa_ha: null,
      trabajo_insumos: [{ insumo, cantidad: 5, costo_total: 50000 }],
      trabajo_maquinaria: [], trabajo_contratista: [],
    }];
  }
  // Tabla de precios representativa con nombres reales
  const tablaPrecios = [
    { producto: 'Finesse',          rubro: 'Agroquímicos' },
    { producto: 'Paraquat',         rubro: 'Agroquímicos' },
    { producto: 'Fulltec',          rubro: 'Agroquímicos' },
    { producto: 'Freedom',          rubro: 'Agroquímicos' },
    { producto: 'Cubo',             rubro: 'Agroquímicos' },
    { producto: 'Trigo Baguette 680', rubro: 'Semillas' },
  ];

  // Match exacto
  const r1 = mgCalcularLineasCiclo(ciclo, mkTrabajo('Finesse'), [], [], [], { tablaPrecios });
  assert('B1: Finesse → herbicida (Agroquímicos+nombre)', r1.lineas.find(l=>l.concepto==='Finesse')?.rubro, 'herbicida');

  const r2 = mgCalcularLineasCiclo(ciclo, mkTrabajo('Paraquat'), [], [], [], { tablaPrecios });
  assert('B1: Paraquat → herbicida', r2.lineas.find(l=>l.concepto==='Paraquat')?.rubro, 'herbicida');

  const r3 = mgCalcularLineasCiclo(ciclo, mkTrabajo('Fulltec'), [], [], [], { tablaPrecios });
  assert('B1: Fulltec → herbicida', r3.lineas.find(l=>l.concepto==='Fulltec')?.rubro, 'herbicida');

  // Freedom y Cubo no tienen keyword en el nombre → caen a 'agroquímicos'
  const r4 = mgCalcularLineasCiclo(ciclo, mkTrabajo('Freedom'), [], [], [], { tablaPrecios });
  assert('B1: Freedom → agroquímicos', r4.lineas.find(l=>l.concepto==='Freedom')?.rubro, 'agroquímicos');

  const r5 = mgCalcularLineasCiclo(ciclo, mkTrabajo('Cubo'), [], [], [], { tablaPrecios });
  assert('B1: Cubo → agroquímicos', r5.lineas.find(l=>l.concepto==='Cubo')?.rubro, 'agroquímicos');

  // Semilla — match exacto
  const r6 = mgCalcularLineasCiclo(ciclo, mkTrabajo('Trigo Baguette 680'), [], [], [], { tablaPrecios });
  assert('B1: Trigo Baguette 680 → semilla', r6.lineas.find(l=>l.concepto==='Trigo Baguette 680')?.rubro, 'semilla');

  // Sin tabla → fallback regex
  const r7 = mgCalcularLineasCiclo(ciclo, mkTrabajo('Semilla soja DM5958'), [], [], [], {});
  assert('B1: semilla detectada por regex sin tabla', r7.lineas.find(l=>l.concepto==='Semilla soja DM5958')?.rubro, 'semilla');

  // Match por "contiene": nombre del insumo es substring del producto
  const tablaContenidos = [{ producto: 'Herbicida Glifosato 48%', rubro: 'Agroquímicos' }];
  const r8 = mgCalcularLineasCiclo(ciclo, mkTrabajo('Glifosato 48%'), [], [], [], { tablaPrecios: tablaContenidos });
  assert('B1: match contiene bidireccional', r8.lineas.find(l=>l.concepto==='Glifosato 48%')?.rubro, 'herbicida');
}

// B2: unidad de precio para labores y granos
console.log('\n── B2: Unidad de precio por línea ──');
{
  const ciclo = { id: 1, lote_id: 1, cultivo: 'Soja', campania: '26/27', hectareas: 100, fecha_fin: '2027-04-01' };
  const trabajos = [{
    id: 1, lote_id: 1, cultivo: 'Soja', campania: '26/27', tipo_labor: 'siembra',
    hectareas: 100, rendimiento: 0, tarifa_ha: 5000,
    trabajo_insumos: [], trabajo_contratista: [],
    trabajo_maquinaria: [{ tarifa_gasoil: null, cobro_total_pesos: null, maquinaria: { nombre: 'Tractor' }, empleados: { nombre: 'Juan' } }],
  }];
  const r = mgCalcularLineasCiclo(ciclo, trabajos, [], [], [], {});
  const laborLinea = r.lineas.find(l => l.rubro === 'labores');
  assert('B2: línea de labor tiene unidad "ha"', laborLinea?.unidad, 'ha');
  // granos usan 'kg'
  const trabajosCosecha = [{
    id: 2, lote_id: 1, cultivo: 'Soja', campania: '26/27', tipo_labor: 'cosecha',
    hectareas: 100, rendimiento: 300000,
    trabajo_insumos: [], trabajo_maquinaria: [], trabajo_contratista: [],
  }];
  const liq = [{ grano: 'soja', campania: '26/27', kg: 300000, subtotal: 90000000, precio_tt: 300 }];
  const r2 = mgCalcularLineasCiclo(ciclo, trabajosCosecha, liq, [], [], {});
  const granoLinea = r2.lineas.find(l => l.tipo === 'ingreso');
  assert('B2: línea de granos tiene unidad "kg"', granoLinea?.unidad, 'kg');
}

// B3: estado del margen "Estimado" cuando hay ingreso estimado
console.log('\n── B3: Estado "Estimado" con ingreso estimado ──');
{
  const ciclo = { id: 1, lote_id: 1, cultivo: 'Soja', campania: '26/27', hectareas: 100, fecha_fin: '2027-04-01' };
  const trabajos = [{
    id: 1, lote_id: 1, cultivo: 'Soja', campania: '26/27', tipo_labor: 'cosecha',
    hectareas: 100, rendimiento: 300000,
    trabajo_insumos: [], trabajo_maquinaria: [], trabajo_contratista: [],
  }];
  // Sin liquidaciones → todo el grano sin vender → precio estimado falta → sinPrecioEstimado=true
  const r = mgCalcularLineasCiclo(ciclo, trabajos, [], [], [], {});
  assert('B3: estado "en_curso" cuando no hay cosecha',
    mgCalcularLineasCiclo({...ciclo, fecha_fin: null}, [], [], [], [], {}).estado, 'en_curso');
  // Con fecha_fin pero sin precio estimado → sinPrecioEstimado=true, estado='incompleto'
  assert('B3: estado incompleto cuando falta precio estimado', r.estado, 'incompleto');
  // Con precio estimado en USD → es_estimado=true en la línea de ingreso
  const precios = [{ producto: 'Soja', campania: '26/27', tipo: 'estimado', precio: 300, unidad: 'usd_tn' }];
  const r2 = mgCalcularLineasCiclo(ciclo, trabajos, [], precios, [], { tcUsd: 1500 });
  const ingresoLine = r2.lineas.find(l => l.tipo === 'ingreso');
  assert('B3: ingreso sin vender es_estimado=true', ingresoLine?.es_estimado, true);
}

// ── C-5: Consistencia totales ficha ↔ margen ─────────────────────────────────
console.log('\n── C-5: Totales ficha == totales margen ──');
{
  const ciclo = { id: 1, lote_id: 1, cultivo: 'Soja', campania: '26/27', hectareas: 100, fecha_fin: '2027-04-01' };
  const trabajos = [
    {
      id: 1, lote_id: 1, cultivo: 'Soja', campania: '26/27', tipo_labor: 'siembra',
      hectareas: 100, rendimiento: 0, tarifa_ha: 3000,
      trabajo_insumos: [
        { insumo: 'Semilla soja', cantidad: 80, costo_total: 400000 },
        { insumo: 'Rhizobio',     cantidad: 1,  costo_total:  12000 },
      ],
      trabajo_maquinaria: [{ tarifa_gasoil: null, cobro_total_pesos: null, maquinaria: { nombre: 'Sembradora' }, empleados: { nombre: 'Juan' } }],
      trabajo_contratista: [],
    },
    {
      id: 2, lote_id: 1, cultivo: 'Soja', campania: '26/27', tipo_labor: 'pulverizacion',
      hectareas: 100, rendimiento: 0, tarifa_ha: null,
      trabajo_insumos: [
        { insumo: 'Glifosato', cantidad: 4, costo_total: 80000 },
      ],
      trabajo_maquinaria: [],
      trabajo_contratista: [{ costo: 50000, partes: { nombre: 'Dron SA' } }],
    },
    {
      id: 3, lote_id: 1, cultivo: 'Soja', campania: '26/27', tipo_labor: 'cosecha',
      hectareas: 100, rendimiento: 300000, tarifa_ha: null,
      trabajo_insumos: [],
      trabajo_maquinaria: [],
      trabajo_contratista: [{ costo: 150000, partes: { nombre: 'Cosechadora XYZ' } }],
    },
  ];

  // Helper que simula lo que hace la ficha (mgResolverTarifaLabor)
  function simFicha(trajs, tars) {
    const labProp = trajs.filter(t =>
      (t.trabajo_maquinaria && t.trabajo_maquinaria.length > 0) &&
      !(t.trabajo_contratista && t.trabajo_contratista.length > 0)
    );
    return labProp.reduce((s, t) => {
      const res = mgResolverTarifaLabor(t, tars);
      return s + (res.tarifaHa != null && t.hectareas ? res.tarifaHa * t.hectareas : 0);
    }, 0);
  }

  const tarifas5 = [];
  const sumTarifaRef = simFicha(trabajos, tarifas5);
  const sumCostoCont = trabajos.flatMap(t => t.trabajo_contratista).reduce((s, c) => s + (c.costo || 0), 0);
  const sumInsumos = trabajos.flatMap(t => t.trabajo_insumos).reduce((s, ins) => s + (ins.costo_total || 0), 0);

  // ── Totales desde margen (mgCalcularLineasCiclo) ──
  const r = mgCalcularLineasCiclo(ciclo, trabajos, [], [], tarifas5, {});
  const lineasActivas = r.lineas.filter(l => !l.excluida);

  const costoLaboresMargen = lineasActivas
    .filter(l => l.tipo === 'costo' && l.rubro === 'labores')
    .reduce((s, l) => s + (l.monto_ars || 0), 0);
  const costoContrMargen = lineasActivas
    .filter(l => l.tipo === 'costo' && l.rubro === 'contratistas')
    .reduce((s, l) => s + (l.monto_ars || 0), 0);
  const costoInsumosMargen = lineasActivas
    .filter(l => l.tipo === 'costo' && !['labores','contratistas','alquiler','granos'].includes((l.rubro||'').toLowerCase()))
    .reduce((s, l) => s + (l.monto_ars || 0), 0);

  assertCerca('C-5: labores propias ficha == margen', costoLaboresMargen, sumTarifaRef, 0.01);
  assertCerca('C-5: contratistas ficha == margen', costoContrMargen, sumCostoCont, 0.01);
  assertCerca('C-5: insumos ficha == margen', costoInsumosMargen, sumInsumos, 0.01);
  const { costo: costoTotal } = mgCalcularMargen(r.lineas, 100);
  assertCerca('C-5: costo total = labores+cont+insumos', costoTotal, sumTarifaRef + sumCostoCont + sumInsumos, 0.01);
}

// C-5b: labores propias con movimiento_suelos (sin tarifa_ha) — ficha y margen coinciden
console.log('\n── C-5b: Labores con movimiento_suelos sin tarifa_ha directa ──');
{
  const ciclo = { id: 1, lote_id: 1, cultivo: 'Girasol', campania: '26/27', hectareas: 23,
                  fecha_inicio: '2026-07-01', fecha_fin: '2027-04-01' };
  const mkMaq = nombre => ({ maquinaria: { nombre } });
  const trabajos = [
    { id: 1, lote_id: 1, cultivo: 'Girasol', campania: '26/27', tipo_labor: 'movimiento_suelos',
      fecha: '2026-08-01', hectareas: 23, rendimiento: 0, tarifa_ha: null,
      trabajo_insumos: [], trabajo_maquinaria: [mkMaq('Desencontrada')], trabajo_contratista: [] },
    { id: 2, lote_id: 1, cultivo: 'Girasol', campania: '26/27', tipo_labor: 'movimiento_suelos',
      fecha: '2026-08-10', hectareas: 23, rendimiento: 0, tarifa_ha: null,
      trabajo_insumos: [], trabajo_maquinaria: [mkMaq('Cincel')], trabajo_contratista: [] },
    { id: 3, lote_id: 1, cultivo: 'Girasol', campania: '26/27', tipo_labor: 'siembra',
      fecha: '2026-09-01', hectareas: 23, rendimiento: 0, tarifa_ha: null,
      trabajo_insumos: [], trabajo_maquinaria: [mkMaq('Sembradora')], trabajo_contratista: [] },
  ];
  const tarifas = [{ tipo: 'Doble acción', tarifa_ha: 20000 }, { tipo: 'Cincel', tarifa_ha: 25000 },
                   { tipo: 'Siembra', tarifa_ha: 18000 }];

  // Simular ficha
  const sumFicha = trabajos.filter(t => t.trabajo_maquinaria.length > 0 && !t.trabajo_contratista.length)
    .reduce((s, t) => { const res = mgResolverTarifaLabor(t, tarifas); return s + (res.tarifaHa||0)*t.hectareas; }, 0);
  // 23×20000 (desenc) + 23×25000 (cincel) + 23×18000 (siembra) = 460000+575000+414000 = 1449000
  assert('C-5b: suma ficha correcta', sumFicha, 1449000);

  // Margen
  const r = mgCalcularLineasCiclo(ciclo, trabajos, [], [], tarifas, {});
  const costoLab = r.lineas.filter(l => l.tipo==='costo' && l.rubro==='labores')
    .reduce((s, l) => s + (l.monto_ars||0), 0);
  assertCerca('C-5b: ficha == margen con movimiento_suelos', costoLab, sumFicha, 0.01);
}

// ── Fase C1: alquiler y ocupación ─────────────────────────────────────────────

// B1c: tarifa de labores — movimiento_suelos agrupa por tarifa aplicada
console.log('\n── B1c: Tarifa labores por grupo (Girasol Lote 8 Azcona) ──');
{
  const ciclo = { id: 1, lote_id: 1, cultivo: 'Girasol', campania: '26/27', hectareas: 23, fecha_inicio: '2026-07-01', fecha_fin: '2027-04-01' };
  // 3 pasadas: Desencontrada, Cincel, Desencontrada — 23 ha c/u
  const mkMaq = nombre => ({ maquinaria: { nombre } });
  const trabajos = [
    { id: 1, lote_id: 1, cultivo: 'Girasol', campania: '26/27', tipo_labor: 'movimiento_suelos',
      fecha: '2026-08-01', hectareas: 23, rendimiento: 0, tarifa_ha: null,
      trabajo_insumos: [], trabajo_maquinaria: [mkMaq('Desencontrada')], trabajo_contratista: [] },
    { id: 2, lote_id: 1, cultivo: 'Girasol', campania: '26/27', tipo_labor: 'movimiento_suelos',
      fecha: '2026-08-10', hectareas: 23, rendimiento: 0, tarifa_ha: null,
      trabajo_insumos: [], trabajo_maquinaria: [mkMaq('Cincel')], trabajo_contratista: [] },
    { id: 3, lote_id: 1, cultivo: 'Girasol', campania: '26/27', tipo_labor: 'movimiento_suelos',
      fecha: '2026-08-20', hectareas: 23, rendimiento: 0, tarifa_ha: null,
      trabajo_insumos: [], trabajo_maquinaria: [mkMaq('Desencontrada')], trabajo_contratista: [] },
  ];

  // Caso A: hay tarifa Doble acción y Cincel
  {
    const tarifas = [{ tipo: 'Doble acción', tarifa_ha: 20000 }, { tipo: 'Cincel', tarifa_ha: 25000 }];
    const r = mgCalcularLineasCiclo(ciclo, trabajos, [], [], tarifas, {});
    const doble = r.lineas.find(l => l.id_ref === 'labor_movimiento_suelos__Doble acción');
    const cincel = r.lineas.find(l => l.id_ref === 'labor_movimiento_suelos__Cincel');
    assert('B1c-A: Doble acción 2 pasadas 46ha × 20000 = 920.000', doble?.monto_ars_calc, 920000);
    assert('B1c-A: Cincel 1 pasada 23ha × 25000 = 575.000', cincel?.monto_ars_calc, 575000);
    assert('B1c-A: sin nota', doble?.nota, null);
    assert('B1c-A: sin nota cincel', cincel?.nota, null);
  }

  // Caso B: hay Doble acción pero NO Cincel → cincel usa Doble acción con nota
  {
    const tarifas = [{ tipo: 'Doble acción', tarifa_ha: 20000 }];
    const r = mgCalcularLineasCiclo(ciclo, trabajos, [], [], tarifas, {});
    // Ahora cincel cae en Doble acción, misma clave que las desencontradas → 1 línea de 3 pasadas
    const doble = r.lineas.find(l => l.id_ref === 'labor_movimiento_suelos__Doble acción');
    assert('B1c-B: 3 pasadas todas en Doble acción → 69ha × 20000 = 1.380.000', doble?.monto_ars_calc, 1380000);
    // Nota: sin tarifa Cincel → aviso
    assert('B1c-B: cincel sin nota (todos en doble)', doble?.nota, null);
  }

  // Caso C: solo tarifa Labranza (fallback final)
  {
    const tarifas = [{ tipo: 'Labranza', tarifa_ha: 18000 }];
    const r = mgCalcularLineasCiclo(ciclo, trabajos, [], [], tarifas, {});
    const labranza = r.lineas.find(l => l.id_ref && l.id_ref.startsWith('labor_movimiento_suelos'));
    assert('B1c-C: fallback Labranza 3×23ha × 18000 = 1.242.000', labranza?.monto_ars_calc, 1242000);
  }

  // Caso D: sin ninguna tarifa → nota
  {
    const r = mgCalcularLineasCiclo(ciclo, trabajos, [], [], [], {});
    const lineas = r.lineas.filter(l => l.id_ref && l.id_ref.startsWith('labor_movimiento_suelos'));
    assert('B1c-D: sin tarifa → 2 grupos o 1 con nota', lineas.some(l => l.nota && l.nota.includes('Cargá')), true);
  }
}

// B1b: rubro fallback por tipo de labor cuando no está en tabla_precios
console.log('\n── B1b: Rubro fallback por tipo de labor ──');
{
  const ciclo = { id: 1, lote_id: 1, cultivo: 'Girasol', campania: '26/27', hectareas: 23, fecha_fin: '2027-04-01' };
  function mkTrabX(tipoLabor, insumo) {
    return [{
      id: 200, lote_id: 1, cultivo: 'Girasol', campania: '26/27', tipo_labor: tipoLabor,
      hectareas: 23, rendimiento: 0, tarifa_ha: null,
      trabajo_insumos: [{ insumo, cantidad: 1, costo_total: 10000 }],
      trabajo_maquinaria: [], trabajo_contratista: [],
    }];
  }
  const tablaVacia = [];
  // "Freedom (Azoxi + Crypo)" en pulverización → no está en tabla_precios ni regex → agroquímicos
  const r1 = mgCalcularLineasCiclo(ciclo, mkTrabX('pulverizacion', 'Freedom (Azoxi + Crypo)'), [], [], [], { tablaPrecios: tablaVacia });
  assert('B1b: pulverización+desconocido → agroquímicos', r1.lineas.find(l=>l.concepto==='Freedom (Azoxi + Crypo)')?.rubro, 'agroquímicos');

  const r2 = mgCalcularLineasCiclo(ciclo, mkTrabX('siembra', 'ProductoX'), [], [], [], { tablaPrecios: tablaVacia });
  assert('B1b: siembra+desconocido → semilla', r2.lineas.find(l=>l.concepto==='ProductoX')?.rubro, 'semilla');

  const r3 = mgCalcularLineasCiclo(ciclo, mkTrabX('fertilizacion', 'ProductoY'), [], [], [], { tablaPrecios: tablaVacia });
  assert('B1b: fertilizacion+desconocido → fertilizante', r3.lineas.find(l=>l.concepto==='ProductoY')?.rubro, 'fertilizante');

  const r4 = mgCalcularLineasCiclo(ciclo, mkTrabX('cosecha', 'ProductoZ'), [], [], [], { tablaPrecios: tablaVacia });
  assert('B1b: cosecha+desconocido → otros', r4.lineas.find(l=>l.concepto==='ProductoZ')?.rubro, 'otros');
}

// C1-6.1: Duración correcta 15/04/2025 → 12/04/2026 = 362 días
console.log('\n── C1-6.1: Duración período de ocupación ──');
{
  const dias = mgDuracionDias('2025-04-15', '2026-04-12');
  assert('C1-6.1: 15/04/2025 → 12/04/2026 = 362 días', dias, 362);
}

// C1-6.2: Dos cultivos sin solapamiento → ocupan 100 % de la temporada
console.log('\n── C1-6.2: Dos cultivos cubren la temporada sin solaparse ──');
{
  const ocup1 = { desde: '2025-07-01', hasta: '2025-12-31' };
  const ocup2 = { desde: '2025-12-31', hasta: '2026-06-30' };
  const dias1 = mgDiasEnCampania(ocup1.desde, ocup1.hasta, '25/26');
  const dias2 = mgDiasEnCampania(ocup2.desde, ocup2.hasta, '25/26');
  const total  = mgDiasTemporada('25/26'); // 365 o 366
  assertCerca('C1-6.2: suma días == días temporada', dias1 + dias2, total, 1);
}

// C1-6.3: Ciclo que cruza campaña → split correcto entre 25/26 y 26/27
console.log('\n── C1-6.3: Ciclo cross-campaña ──');
{
  // 15/06/2026 a 15/08/2026: parte en 25/26 (hasta 30/06) y parte en 26/27
  // mgDuracionDias = 61; el día de corte 30/06→01/07 va al tramo 25/26
  const desde = '2026-06-15', hasta = '2026-08-15';
  const d2526 = mgDiasEnCampania(desde, hasta, '25/26');
  const d2627 = mgDiasEnCampania(desde, hasta, '26/27');
  assert('C1-6.3: días en 25/26 = 16 (15/06 → 30/06 + día corte)', d2526, 16);
  assert('C1-6.3: días en 26/27 = 45 (01/07 → 15/08)', d2627, 45);
  assert('C1-6.3: suma = mgDuracionDias (conservación)', d2526 + d2627, mgDuracionDias(desde, hasta));

  // mgCampaniasDePeriodo detecta ambas campañas
  const camps = mgCampaniasDePeriodo(desde, hasta);
  assert('C1-6.3: detecta 2 campañas', camps.length, 2);
  assert('C1-6.3: incluye 25/26', camps.includes('25/26'), true);
  assert('C1-6.3: incluye 26/27', camps.includes('26/27'), true);
}

// C1-6.3b: Trigo lote 6 Azcona — alquiler cross-campaña (21/04/2026 → 29/11/2026)
// Ocupación: 21/04 → 29/11 → 71 días en 25/26 (70 solapados + 1 día corte) + 151 en 26/27 = 222
console.log('\n── C1-6.3b: Trigo cross-campaña — faltante y con datos ──');
{
  const ciclo = { id: 1, lote_id: 1, campo: 'Don Alfredo (Azcona)', cultivo: 'Trigo', campania: '26/27',
                  hectareas: 30, fecha_inicio: '2026-05-21', fecha_fin: '2026-11-29' };
  const ocup = { desde: '2026-04-21', hasta: '2026-11-29', sinCicloAnterior: false };

  // Verificar días por campaña
  const d2526 = mgDiasEnCampania(ocup.desde, ocup.hasta, '25/26');
  const d2627 = mgDiasEnCampania(ocup.desde, ocup.hasta, '26/27');
  assert('C1-6.3b: días 25/26 = 71 (21/04 → 30/06 + día corte)', d2526, 71);
  assert('C1-6.3b: días 26/27 = 151 (01/07 → 29/11)', d2627, 151);
  assert('C1-6.3b: suma conserva mgDuracionDias (222)', d2526 + d2627, mgDuracionDias(ocup.desde, ocup.hasta));

  // Caso A: solo hay datos de 26/27 → 25/26 debe salir como "faltante"
  const alq2627 = { totalArs: 3000000, hectareasBase: 30, estimado: false, origen: 'contratos' };
  const alqSolo2627 = { '26/27': alq2627 };
  const { detalle: detA } = mgCostoAlquilerCiclo(alqSolo2627, ocup, 30);
  const falt2526 = detA.find(d => d.campania === '25/26');
  const ok2627   = detA.find(d => d.campania === '26/27');
  assert('C1-6.3b-A: tramo 25/26 faltante', falt2526?.faltante, true);
  assert('C1-6.3b-A: tramo 25/26 dias=71', falt2526?.dias, 71);
  assert('C1-6.3b-A: tramo 26/27 costo ok', ok2627?.faltante, false);
  assert('C1-6.3b-A: tramo 26/27 dias=151', ok2627?.dias, 151);
  assert('C1-6.3b-A: suma tramos = mgDuracionDias (222)', (falt2526?.dias || 0) + (ok2627?.dias || 0), mgDuracionDias(ocup.desde, ocup.hasta));

  // Caso B: datos de ambas campañas → dos líneas con costo
  const alq2526 = { totalArs: 2800000, hectareasBase: 30, estimado: false, origen: 'contratos' };
  const alqAmbas = { '25/26': alq2526, '26/27': alq2627 };
  const { detalle: detB } = mgCostoAlquilerCiclo(alqAmbas, ocup, 30);
  assert('C1-6.3b-B: 2 tramos', detB.length, 2);
  assert('C1-6.3b-B: sin faltantes', detB.every(d => !d.faltante), true);

  // Caso A en mgCalcularLineasCiclo → línea faltante genera estado incompleto
  const rA = mgCalcularLineasCiclo(ciclo, [], [], [], [], {
    alquileresPorCampania: alqSolo2627, ocupacion: ocup, modoAlquiler: 'auto' });
  const lFalt = rA.lineas.find(l => l.id_ref && l.id_ref.includes('faltante'));
  assert('C1-6.3b-A: línea faltante en margen', !!lFalt, true);
  assert('C1-6.3b-A: línea menciona 25/26', lFalt?.concepto?.includes('25/26'), true);
  // Sin cosecha → en_curso; la línea faltante ya marca el margen como incompleto cuando hay cosecha
  assert('C1-6.3b-A: estado en_curso (sin cosecha)', rA.estado, 'en_curso');

  // Caso B → sin faltantes, estado con_datos (asumimos precio estimado disponible → no)
  // estado='incompleto' si no hay cosecha; sin cosecha → 'en_curso'
  const rB = mgCalcularLineasCiclo(ciclo, [], [], [], [], {
    alquileresPorCampania: alqAmbas, ocupacion: ocup, modoAlquiler: 'auto' });
  const lFaltB = rB.lineas.filter(l => l.faltante);
  assert('C1-6.3b-B: sin líneas faltantes', lFaltB.length, 0);
  const lAlq = rB.lineas.filter(l => l.rubro === 'alquiler');
  assert('C1-6.3b-B: 2 líneas de alquiler', lAlq.length, 2);
}

// C1-6.4: Sin ciclo anterior → ocupacion_desde = fecha_inicio − 30 días
console.log('\n── C1-6.4: Sin ciclo anterior → fecha_inicio − 30 días ──');
{
  const ciclo = { id: 1, lote_id: 1, cultivo: 'Soja', campania: '25/26',
                  hectareas: 100, fecha_inicio: '2025-10-01', fecha_fin: '2026-04-01' };
  // Sin ciclo anterior
  const desde = mgOcupacionDesde(ciclo, null);
  assert('C1-6.4: ocupacion_desde = 2025-09-01 (01/10 − 30)', desde, '2025-09-01');
  // mgCalcularOcupacion también debe marcar sinCicloAnterior=true cuando no hay anterior
  const ocup = mgCalcularOcupacion(ciclo, null);
  assert('C1-6.4: sinCicloAnterior = true', ocup.sinCicloAnterior, true);
  // Con ciclo anterior no hay aviso
  const ocupCon = mgCalcularOcupacion(ciclo, { fecha_fin: '2025-04-15' });
  assert('C1-6.4: con ciclo anterior sinCicloAnterior = false', ocupCon.sinCicloAnterior, false);
}

// C1-6.5: Azcona — cuotas con total → suma correcta, USD = total/dolar
console.log('\n── C1-6.5: mgAlquilerCampoCampania — Azcona cuotas confirmadas ──');
{
  const contratos = [{ id: 10, sentido: 'paga', campo: 'Azcona', hectareas: 278 }];
  // dolar es el TC de la cuota, no un monto USD
  // cuota 1: $1.480.000 ÷ 1480 TC = US$1.000
  // cuota 2: $900.000 ÷ 1500 TC = US$600
  const cuotas = [
    { contrato_id: 10, campania: '25/26', total: 1480000, dolar: 1480, kg: null },
    { contrato_id: 10, campania: '25/26', total:  900000, dolar: 1500, kg: null },
  ];
  const r = mgAlquilerCampoCampania('Don Alfredo (Azcona)', '25/26', contratos, cuotas, [], []);
  assert('C1-6.5: totalArs = 2380000', r.totalArs, 2380000);
  assertCerca('C1-6.5: totalUsd = 1600 (1000 + 600)', r.totalUsd, 1600, 0.01);
  assert('C1-6.5: hectareasBase = 278', r.hectareasBase, 278);
  assert('C1-6.5: estimado = false (todas tienen total)', r.estimado, false);
  assert('C1-6.5: origen = alquileres', r.origen, 'alquileres');
  // Test específico: $1.480.000 ÷ TC 1.480 = US$1.000
  const c2 = [{ contrato_id: 10, campania: '25/26', total: 1480000, dolar: 1480, kg: null }];
  const r2 = mgAlquilerCampoCampania('Azcona', '25/26', contratos, c2, [], []);
  assertCerca('C1-6.5: 1480000 ÷ 1480 = US$1000 exacto', r2.totalUsd, 1000, 0.01);
}

// C1-6.6: Azcona — cuota sin total → estimado=true con índice
console.log('\n── C1-6.6: mgAlquilerCampoCampania — Azcona cuota sin total → estimado ──');
{
  const contratos = [{ id: 20, sentido: 'paga', campo: 'Azcona', hectareas: 278 }];
  const cuotas = [
    { contrato_id: 20, campania: '26/27', total: 500000, dolar: null, kg: null },
    { contrato_id: 20, campania: '26/27', total: null,   dolar: null, kg: 100 }, // sin total, 100 kg
  ];
  const indices = [
    { mes: '2026-05', promedio: 7000 },
    { mes: '2026-06', promedio: 7500 }, // último
  ];
  const r = mgAlquilerCampoCampania('Don Alfredo (Azcona)', '26/27', contratos, cuotas, [], indices);
  assert('C1-6.6: estimado = true', r.estimado, true);
  assertCerca('C1-6.6: totalArs = 500000 + 100×7500 = 1250000', r.totalArs, 1250000, 0.01);
}

// C1-6.7: Doña Vica sin dato → faltante → totalArs=null
console.log('\n── C1-6.7: mgAlquilerCampoCampania — Doña Vica sin dato ──');
{
  const r = mgAlquilerCampoCampania('Doña Vica', '25/26', [], [], [], []);
  assert('C1-6.7: totalArs = null (faltante)', r.totalArs, null);
  assert('C1-6.7: origen = faltante', r.origen, 'faltante');
}

// C1-6.8: Comercialización distribuida por kg vendidos
console.log('\n── C1-6.8: Comercialización — split por kg vendidos ──');
{
  // Dos ciclos: lote A (60.000 kg), lote B (40.000 kg). Gastos: comisión 1.000.000, flete 0.
  const cicloA = { id: 1, lote_id: 1, cultivo: 'Soja', campania: '26/27',
                   hectareas: 100, fecha_fin: '2027-04-01' };
  const trabajosA = [{
    id: 1, lote_id: 1, cultivo: 'Soja', campania: '26/27', tipo_labor: 'cosecha',
    hectareas: 100, rendimiento: 60000,
    trabajo_insumos: [], trabajo_maquinaria: [], trabajo_contratista: [],
  }];
  const liq = [{
    grano: 'soja', campania: '26/27', kg: 60000, subtotal: 18000000, precio_tt: 300,
    comision_civa: 1000000, flete_puerto_civa: 0,
  }];
  // Ciclo A: vende los 60.000 kg
  const rA = mgCalcularLineasCiclo(cicloA, trabajosA, liq, [], [], {
    kgTotalVendidosCultivo: 100000, // total de los dos lotes
  });
  const comision = rA.lineas.find(l => l.id_ref === 'comerc_comision');
  assertCerca('C1-6.8: comisión proporcional lote A = 600.000', comision?.monto_ars, 600000, 1);
}

// C1-6.9: Normalización de nombres de campo
console.log('\n── C1-6.9: Normalización nombres campo ──');
{
  assert('C1-6.9: Azcona → Don Alfredo (Azcona)', mgNombreCanonCampo('Azcona'), 'Don Alfredo (Azcona)');
  assert('C1-6.9: Don Alfredo → Don Alfredo (Azcona)', mgNombreCanonCampo('Don Alfredo'), 'Don Alfredo (Azcona)');
  assert('C1-6.9: Don Alfredo (Azcona) → Don Alfredo (Azcona)', mgNombreCanonCampo('Don Alfredo (Azcona)'), 'Don Alfredo (Azcona)');
  assert('C1-6.9: Doña Vica normaliza', mgNombreCanonCampo('Doña Vica'), 'Doña Vica');
  assert('C1-6.9: Sant-Yago normaliza', mgNombreCanonCampo('Sant-Yago'), 'Sant-Yago');
}

// C1-7: mgSugerirAlquilerDeBoletas — fallback desde facturas recibidas
console.log('\n── C1-7: Sugerencia alquiler desde boletas ──');
{
  // Dos boletas de Azcona en campaña 25/26
  const boletas25 = [
    { id: 1, fecha: '2026-03-01', concepto: 'Arriendo 25/26', monto: 1200000,
      proveedor: 'Establ. Azcona', categoria: 'Arrendamientos Rurales',
      observaciones: JSON.stringify({ tipo_factura: 'recibida', campania: '25/26' }) },
    { id: 2, fecha: '2026-05-01', concepto: 'Arriendo 25/26 2da cuota', monto: 800000,
      proveedor: 'Azcona SRL', categoria: 'Arrendamientos Rurales',
      observaciones: JSON.stringify({ tipo_factura: 'recibida', campania: '25/26' }) },
    // Boleta de otra campaña → debe excluirse
    { id: 3, fecha: '2025-03-01', concepto: 'Arriendo 24/25', monto: 500000,
      proveedor: 'Azcona SRL', categoria: 'Arrendamientos Rurales',
      observaciones: JSON.stringify({ tipo_factura: 'recibida', campania: '24/25' }) },
    // Boleta de Doña Vica → debe excluirse para Azcona
    { id: 4, fecha: '2026-03-01', concepto: 'Arriendo campo propio 25/26', monto: 2000000,
      proveedor: 'Doe SRL', categoria: 'Arrendamientos Rurales',
      observaciones: JSON.stringify({ tipo_factura: 'recibida', campania: '25/26' }) },
  ];

  const sug = mgSugerirAlquilerDeBoletas('Don Alfredo (Azcona)', '25/26', boletas25);
  assert('C1-7: sug no es null', sug != null, true);
  assert('C1-7: totalPool suma las 2 boletas de Azcona', sug && sug.totalPool, 2000000);
  assert('C1-7: cantFacturas = 2', sug && sug.cantFacturas, 2);
  assert('C1-7: hectareasTotales = 278 (pool Azcona)', sug && sug.hectareasTotales, 278);

  // Boleta de campaña diferente no debe encontrarse
  const sugOtra = mgSugerirAlquilerDeBoletas('Don Alfredo (Azcona)', '24/25', boletas25);
  assert('C1-7: campaña 24/25 excluye boletas de 25/26', sugOtra && sugOtra.totalPool, 500000);

  // Sin boletas de Azcona para 26/27
  const sugFutura = mgSugerirAlquilerDeBoletas('Don Alfredo (Azcona)', '26/27', boletas25);
  assert('C1-7: sin boletas → null', sugFutura, null);

  // mgAlquilerCampoCampania con fallback a boletas para Azcona 25/26 sin cuotas
  const datosFallback = mgAlquilerCampoCampania(
    'Don Alfredo (Azcona)', '25/26',
    [], // sin contratos
    [], // sin cuotas
    [], // sin manuales
    [], // sin índices
    { tcDolar: 1050, boletas: boletas25 }
  );
  assert('C1-7: origen = sugerido_boletas', datosFallback.origen, 'sugerido_boletas');
  assert('C1-7: estimado = true', datosFallback.estimado, true);
  assert('C1-7: totalArs es null (Azcona: sin hectareasBase de contrato)', datosFallback.totalArs, null);
  assert('C1-7: sugerencia existe', datosFallback.sugerencia != null, true);
}

// C1-7b: Doña Vica / Sant-Yago — filtro de campaña
console.log('\n── C1-7b: DV/SY filtro por campaña ──');
{
  // Boletas del pool DV+SY (proveedor sin "azcona") en 25/26 y 26/27
  const boletasDV = [
    { id: 10, fecha: '2026-04-01', concepto: 'Arriendo 25/26', monto: 3000000,
      proveedor: 'Est. La Norteña', categoria: 'Arrendamientos Rurales',
      observaciones: JSON.stringify({ tipo_factura: 'recibida', campania: '25/26' }) },
    { id: 11, fecha: '2026-10-01', concepto: 'Arriendo 26/27', monto: 4000000,
      proveedor: 'Est. La Norteña', categoria: 'Arrendamientos Rurales',
      observaciones: JSON.stringify({ tipo_factura: 'recibida', campania: '26/27' }) },
  ];

  // 26/27: debe devolver faltante aunque existan boletas (regla: solo < 26)
  const dv2627 = mgAlquilerCampoCampania('Doña Vica', '26/27', [], [], [], [],
    { tcDolar: 1050, boletas: boletasDV });
  assert('C1-7b: DV 26/27 con boletas → faltante', dv2627.origen, 'faltante');
  assert('C1-7b: DV 26/27 totalArs null', dv2627.totalArs, null);

  const sy2627 = mgAlquilerCampoCampania('Sant-Yago', '26/27', [], [], [], [],
    { tcDolar: 1050, boletas: boletasDV });
  assert('C1-7b: SY 26/27 con boletas → faltante', sy2627.origen, 'faltante');

  // 25/26: debe devolver sugerido_boletas
  const dv2526 = mgAlquilerCampoCampania('Doña Vica', '25/26', [], [], [], [],
    { tcDolar: 1050, boletas: boletasDV });
  assert('C1-7b: DV 25/26 con boletas → sugerido_boletas', dv2526.origen, 'sugerido_boletas');
  assert('C1-7b: DV 25/26 estimado true', dv2526.estimado, true);
  assert('C1-7b: DV 25/26 sugerencia totalPool = 3.000.000', dv2526.sugerencia && dv2526.sugerencia.totalPool, 3000000);
  assert('C1-7b: DV 25/26 hectareasTotales = 490', dv2526.sugerencia && dv2526.sugerencia.hectareasTotales, 490);
}

// C1-7c: mgDatosFilaAlquilerPanel — lógica pura del panel (sin HTML)
console.log('\n── C1-7c: mgDatosFilaAlquilerPanel ──');
{
  const boletasDV = [
    { id: 10, fecha: '2026-04-01', concepto: 'Arriendo 25/26', monto: 3000000,
      proveedor: 'Est. La Norteña', categoria: 'Arrendamientos Rurales',
      observaciones: JSON.stringify({ tipo_factura: 'recibida', campania: '25/26' }) },
  ];

  // DV 25/26 con sugerencia → haBase = 490, accion = 'usar_sugerido', montoSug = 3.000.000
  const datosDV = mgAlquilerCampoCampania('Doña Vica', '25/26', [], [], [], [],
    { tcDolar: 1050, boletas: boletasDV });
  const filaDV = mgDatosFilaAlquilerPanel(datosDV, 'Doña Vica', '25/26');
  assert('C1-7c: DV 25/26 haBase = 490', filaDV.haBase, 490);
  assert('C1-7c: DV 25/26 origen = sugerido_boletas', filaDV.origen, 'sugerido_boletas');
  assert('C1-7c: DV 25/26 montoSug = 3.000.000 (totalPool)', filaDV.montoSug, 3000000);
  assert('C1-7c: DV 25/26 accion = usar_sugerido', filaDV.accion, 'usar_sugerido');
  assert('C1-7c: DV 25/26 esDVSY = true', filaDV.esDVSY, true);
  assert('C1-7c: DV 25/26 haPool = 490', filaDV.haPool, 490);

  // DV 26/27 sin dato → haBase = null, origen = faltante, accion = cargar, no lanza excepción
  const datosDV2627 = mgAlquilerCampoCampania('Doña Vica', '26/27', [], [], [], [],
    { tcDolar: 1050, boletas: boletasDV });
  let filaDV2627;
  let threw = false;
  try { filaDV2627 = mgDatosFilaAlquilerPanel(datosDV2627, 'Doña Vica', '26/27'); }
  catch (e) { threw = true; }
  assert('C1-7c: DV 26/27 no lanza excepción', threw, false);
  assert('C1-7c: DV 26/27 haBase = null', filaDV2627 && filaDV2627.haBase, null);
  assert('C1-7c: DV 26/27 origen = faltante', filaDV2627 && filaDV2627.origen, 'faltante');
  assert('C1-7c: DV 26/27 accion = cargar', filaDV2627 && filaDV2627.accion, 'cargar');

  // Azcona con sugerencia sin hectareasBase (totalArs null) → haBase = null (no es DV/SY)
  const boletasAz = [
    { id: 1, fecha: '2026-03-01', concepto: 'Arriendo 25/26', monto: 2000000,
      proveedor: 'Azcona SRL', categoria: 'Arrendamientos Rurales',
      observaciones: JSON.stringify({ tipo_factura: 'recibida', campania: '25/26' }) },
  ];
  const datosAz = mgAlquilerCampoCampania('Don Alfredo (Azcona)', '25/26', [], [], [], [],
    { tcDolar: 1050, boletas: boletasAz });
  const filaAz = mgDatosFilaAlquilerPanel(datosAz, 'Don Alfredo (Azcona)', '25/26');
  assert('C1-7c: Azcona 25/26 origen = sugerido_boletas', filaAz.origen, 'sugerido_boletas');
  assert('C1-7c: Azcona 25/26 esDVSY = false', filaAz.esDVSY, false);
  assert('C1-7c: Azcona 25/26 haBase = null (sin hectareasBase de contrato)', filaAz.haBase, null);
}

// C1-6.3c: Conservación de días — suma por campaña = mgDuracionDias para distintos períodos
console.log('\n── C1-6.3c: Conservación días cross-campaña ──');
{
  // Caso 1: 21/04/2026 → 29/11/2026 (el caso real del trigo Azcona)
  const d1 = '2026-04-21', h1 = '2026-11-29';
  const sum1 = mgDiasEnCampania(d1, h1, '25/26') + mgDiasEnCampania(d1, h1, '26/27');
  assert('C1-6.3c: 21/04→29/11 suma = 222', sum1, mgDuracionDias(d1, h1));

  // Caso 2: justo en el límite — 01/06/2026 → 01/08/2026 (61 días)
  const d2 = '2026-06-01', h2 = '2026-08-01';
  const sum2 = mgDiasEnCampania(d2, h2, '25/26') + mgDiasEnCampania(d2, h2, '26/27');
  assert('C1-6.3c: 01/06→01/08 suma = 61', sum2, mgDuracionDias(d2, h2));

  // Caso 3: todo dentro de una campaña → solo esa campaña cuenta, sin doble +1
  const d3 = '2026-08-01', h3 = '2026-10-01';
  const sum3 = mgDiasEnCampania(d3, h3, '26/27');
  assert('C1-6.3c: 01/08→01/10 (dentro 26/27) = 61', sum3, mgDuracionDias(d3, h3));
  assert('C1-6.3c: tramo 25/26 = 0 (no cruza)', mgDiasEnCampania(d3, h3, '25/26'), 0);

  // Caso 4: período exactamente 01/07 → 30/06 (año completo, hasta inclusivo → 365 días)
  // mgDiasEnCampania trata 'hasta' como inclusivo; mgDuracionDias sigue siendo exclusivo (364).
  const d4 = '2026-07-01', h4 = '2027-06-30';
  const sum4 = mgDiasEnCampania(d4, h4, '26/27');
  assert('C1-6.3c: 01/07/26→30/06/27 dentro campaña = 365 (hasta inclusivo)', sum4, mgDiasTemporada('26/27'));
}

// D-1: mgPorcentajesCiclo
console.log('\n── D-1: mgPorcentajesCiclo ──');
{
  const lineas = [
    { id_ref: 'ing1',  tipo: 'ingreso', rubro: 'granos',    monto_ars: 1000000, excluida: false },
    { id_ref: 'ing2',  tipo: 'ingreso', rubro: 'granos',    monto_ars:  200000, excluida: false },
    { id_ref: 'cst1',  tipo: 'costo',   rubro: 'semilla',   monto_ars:  300000, excluida: false },
    { id_ref: 'cst2',  tipo: 'costo',   rubro: 'labores',   monto_ars:  200000, excluida: false },
    { id_ref: 'cstX',  tipo: 'costo',   rubro: 'alquiler',  monto_ars:  100000, excluida: true  }, // excluida
  ];
  const p = mgPorcentajesCiclo(lineas);

  // Totales: ingreso = 1.200.000; costo = 500.000 (excluida no cuenta); margen = 700.000
  assertCerca('D-1: totalIngreso', p.totalIngreso, 1200000, 1);
  assertCerca('D-1: totalCosto',   p.totalCosto,   500000, 1);

  // % de líneas de ingreso sobre totalIngreso
  assertCerca('D-1: ing1 pct', p.porLinea['ing1'], 1000000/1200000, 0.0001);
  assertCerca('D-1: ing2 pct', p.porLinea['ing2'],  200000/1200000, 0.0001);

  // % de líneas de costo sobre totalCosto
  assertCerca('D-1: cst1 pct', p.porLinea['cst1'], 300000/500000, 0.0001);
  assertCerca('D-1: cst2 pct', p.porLinea['cst2'], 200000/500000, 0.0001);

  // excluida no tiene entrada en porLinea
  assert('D-1: excluida sin pct', p.porLinea['cstX'], undefined);

  // costoSobreIngreso y margenSobreIngreso
  assertCerca('D-1: costoSobreIngreso', p.costoSobreIngreso, 500000/1200000, 0.0001);
  assertCerca('D-1: margenSobreIngreso', p.margenSobreIngreso, 700000/1200000, 0.0001);

  // suma porcentajes de costo ≈ 1 (dentro de redondeo)
  const sumPctCosto = Object.values(p.subtotales).filter(v => v != null && v < 1).reduce((s, v) => s + v, 0);
  assertCerca('D-1: subtotales costo suman ≈ 1', sumPctCosto, 1, 0.001);
}
{
  // Ingreso 0: costoSobreIngreso y margenSobreIngreso deben ser null
  const lineasSinIng = [
    { id_ref: 'c1', tipo: 'costo', rubro: 'semilla', monto_ars: 100000, excluida: false },
  ];
  const p0 = mgPorcentajesCiclo(lineasSinIng);
  assert('D-1: ingreso=0 → costoSobreIngreso null', p0.costoSobreIngreso, null);
  assert('D-1: ingreso=0 → margenSobreIngreso null', p0.margenSobreIngreso, null);
}
{
  // Margen negativo: margenSobreIngreso negativo
  const lineasNeg = [
    { id_ref: 'i1', tipo: 'ingreso', rubro: 'granos', monto_ars: 500000, excluida: false },
    { id_ref: 'c1', tipo: 'costo',   rubro: 'semilla', monto_ars: 800000, excluida: false },
  ];
  const pNeg = mgPorcentajesCiclo(lineasNeg);
  assertCerca('D-1: margen negativo pct', pNeg.margenSobreIngreso, -300000/500000, 0.0001);
}
{
  // Línea ajustada cuenta con monto_ars ajustado (el campo ajustada=true no cambia la lógica de suma)
  const lineasAdj = [
    { id_ref: 'i1', tipo: 'ingreso', rubro: 'granos',  monto_ars: 1000000, excluida: false },
    { id_ref: 'c1', tipo: 'costo',   rubro: 'labores', monto_ars:  400000, excluida: false, ajustada: true, monto_ars_calc: 500000 },
  ];
  const pAdj = mgPorcentajesCiclo(lineasAdj);
  assertCerca('D-1: ajustada usa monto_ars ajustado', pAdj.porLinea['c1'], 400000/400000, 0.0001);
}

// ── D-2: mgArmarReporteCiclo ──────────────────────────────────────────────────
console.log('\n── D-2: mgArmarReporteCiclo ──');
{
  const ciclo = { cultivo: 'Soja', campania: '24/25', hectareas: 100 };
  const lineas = [
    { id_ref: 'i1', tipo: 'ingreso', rubro: 'granos',    concepto: 'Soja vendida',  monto_ars: 1000000, monto_usd:  2000, es_estimado: false, ajustada: false, excluida: false },
    { id_ref: 'c1', tipo: 'costo',   rubro: 'labores',   concepto: 'Siembra',       monto_ars:  200000, monto_usd:   400, es_estimado: false, ajustada: false, excluida: false },
    { id_ref: 'c2', tipo: 'costo',   rubro: 'insumos',   concepto: 'Semilla',       monto_ars:  100000, monto_usd:   200, es_estimado: false, ajustada: false, excluida: false },
    { id_ref: 'cx', tipo: 'costo',   rubro: 'labores',   concepto: 'Excluida',      monto_ars:   50000, monto_usd:   100, es_estimado: false, ajustada: false, excluida: true  },
  ];
  const rpt = mgArmarReporteCiclo(ciclo, lineas, { ha: 100, tc: 500, moneda: 'ARS', campo: 'El Campo', lote: 'L1', estado: 'Cerrado' });

  // Totales idénticos a pantalla: excluida fuera, faltante fuera del cálculo
  assert('D-2: totalIngresoArs', rpt.totales.totalIngresoArs, 1000000);
  assert('D-2: totalCostoArs usa monto_ars directos', rpt.totales.totalCostoArs, 300000);
  assert('D-2: margenArs', rpt.totales.margenArs, 700000);
  assert('D-2: totalIngresoUsd usa monto_usd', rpt.totales.totalIngresoUsd, 2000);
  assert('D-2: totalCostoUsd suma monto_usd', rpt.totales.totalCostoUsd, 600);
  assert('D-2: margenUsd', rpt.totales.margenUsd, 1400);
  // excluida no aparece en secciones
  const todasEnSec = rpt.secciones.flatMap(s => s.lineas);
  assert('D-2: excluida fuera de secciones', todasEnSec.some(l => l.id_ref === 'cx'), false);
  // incompleto = false (no hay faltantes)
  assert('D-2: incompleto=false', rpt.totales.incompleto, false);
}
{
  // Línea faltante → incompleto=true, aparece en lineasFaltantes
  const ciclo = { cultivo: 'Maíz', campania: '24/25', hectareas: 50 };
  const lineas = [
    { id_ref: 'i1', tipo: 'ingreso', rubro: 'granos', concepto: 'Maíz',   monto_ars: 500000, monto_usd: 1000, es_estimado: false, ajustada: false, excluida: false },
    { id_ref: 'af', tipo: 'costo', rubro: 'alquiler', concepto: 'Alquiler 24/25', monto_ars: null, monto_usd: null, es_estimado: false, ajustada: false, excluida: false, faltante: true },
  ];
  const rpt = mgArmarReporteCiclo(ciclo, lineas, { ha: 50, tc: 500 });
  assert('D-2: faltante → incompleto', rpt.totales.incompleto, true);
  assert('D-2: faltante en lineasFaltantes', rpt.lineasFaltantes.some(l => l.id_ref === 'af'), true);
  assert('D-2: faltante no suma al costo', rpt.totales.totalCostoArs, 0);
}
{
  // Terceros excluidos (l.tercero = true)
  const ciclo = { cultivo: 'Soja', campania: '24/25', hectareas: 100 };
  const lineas = [
    { id_ref: 'i1', tipo: 'ingreso', rubro: 'granos', concepto: 'Soja', monto_ars: 800000, monto_usd: 1600, es_estimado: false, ajustada: false, excluida: false },
    { id_ref: 't1', tipo: 'ingreso', rubro: 'granos', concepto: 'Tercero', monto_ars: 200000, monto_usd: 400, es_estimado: false, ajustada: false, excluida: false, tercero: true },
  ];
  const rpt = mgArmarReporteCiclo(ciclo, lineas, { ha: 100, tc: 500 });
  assert('D-2: tercero excluido del ingreso', rpt.totales.totalIngresoArs, 800000);
}
{
  // Excel: montos deben ser typeof number (no strings)
  const ciclo = { cultivo: 'Soja', campania: '24/25', hectareas: 100 };
  const lineas = [
    { id_ref: 'i1', tipo: 'ingreso', rubro: 'granos', concepto: 'Soja', monto_ars: 1000000, monto_usd: 2000, es_estimado: false, ajustada: false, excluida: false },
    { id_ref: 'c1', tipo: 'costo', rubro: 'labores', concepto: 'Labor', monto_ars: 200000, monto_usd: 400, es_estimado: false, ajustada: false, excluida: false },
  ];
  const rpt = mgArmarReporteCiclo(ciclo, lineas, { ha: 100, tc: 500 });
  assert('D-2: totalIngresoArs typeof number', typeof rpt.totales.totalIngresoArs, 'number');
  assert('D-2: totalCostoArs typeof number', typeof rpt.totales.totalCostoArs, 'number');
  assert('D-2: margenArs typeof number', typeof rpt.totales.margenArs, 'number');
  assert('D-2: totalIngresoUsd typeof number', typeof rpt.totales.totalIngresoUsd, 'number');
}

// ── D-3: mgTotalesPorCampo y mgTotalGeneral ───────────────────────────────────
console.log('\n── D-3: mgTotalesPorCampo / mgTotalGeneral ──');
{
  const datos = [
    { campo: 'El Campo', ha: 100, ingreso: 1000000, costo: 300000, margen: 700000, ingresoUsd: 2000, costoUsd: 600, margenUsd: 1400, incompleto: false, nEstimados: 0 },
    { campo: 'El Campo', ha:  50, ingreso:  500000, costo: 150000, margen: 350000, ingresoUsd: 1000, costoUsd: 300, margenUsd:  700, incompleto: false, nEstimados: 1 },
    { campo: 'Otro',     ha:  80, ingreso:  800000, costo: 400000, margen: 400000, ingresoUsd: 1600, costoUsd: 800, margenUsd:  800, incompleto: true,  nEstimados: 0 },
  ];
  const porCampo = mgTotalesPorCampo(datos);
  const eCampo = porCampo.find(t => t.campo === 'El Campo');
  assert('D-3: subtotal ha por campo', eCampo.ha, 150);
  assert('D-3: subtotal ingreso por campo', eCampo.ingreso, 1500000);
  assert('D-3: subtotal margen por campo', eCampo.margen, 1050000);
  assert('D-3: subtotal ingresoUsd por campo', eCampo.ingresoUsd, 3000);
  assert('D-3: nIncompletos por campo', eCampo.nIncompletos, 0);

  const gen = mgTotalGeneral(datos);
  assert('D-3: total ha general', gen.ha, 230);
  assert('D-3: total ingreso general', gen.ingreso, 2300000);
  assert('D-3: total margen general', gen.margen, 1450000);
  assert('D-3: nIncompletos general', gen.nIncompletos, 1);
  assert('D-3: nEstimados general', gen.nEstimados, 1);
}
{
  // Si algún ciclo tiene ingreso=null → campo con null propaga null al total
  const datos = [
    { campo: 'X', ha: 100, ingreso: 500000, costo: 200000, margen: 300000, ingresoUsd: null, costoUsd: null, margenUsd: null, incompleto: false, nEstimados: 0 },
    { campo: 'X', ha:  50, ingreso:    null, costo:   null, margen:   null, ingresoUsd: null, costoUsd: null, margenUsd: null, incompleto: true,  nEstimados: 0 },
  ];
  const gen = mgTotalGeneral(datos);
  assert('D-3: ingreso null si alguno es null', gen.ingreso, null);
  assert('D-3: margen null si alguno es null', gen.margen, null);
}

// ── D-3b: _mgCalcularLineasDeCiclo usa los mismos datos que la ficha ────────
// La función compartida delega en mgCalcularLineasCiclo con los mismos argumentos.
// Estos tests verifican que el filtrado de trabajos/liquidaciones es correcto.
console.log('\n── D-3b: filtrado de datos por campaña/cultivo ──');
{
  // Dos ciclos del mismo lote: solo los trabajos del cultivo+campaña correcto llegan al cálculo
  const lote_id = 'L1';
  const ciclo = { id: 'C1', lote_id, cultivo: 'SOJA', campania: '24/25',
                  fecha_inicio: '2024-10-01', fecha_fin: '2025-04-30', hectareas: 100 };
  const trabajosPropios = [
    { id: 'T1', lote_id, cultivo: 'soja',  campania: '24/25', tipo_labor: 'siembra', hectareas: 100,
      tarifa_ha: 5000, trabajo_insumos: [], trabajo_maquinaria: [], trabajo_contratista: [] },
    { id: 'T2', lote_id, cultivo: 'maiz',  campania: '24/25', tipo_labor: 'siembra', hectareas: 100,
      tarifa_ha: 6000, trabajo_insumos: [], trabajo_maquinaria: [], trabajo_contratista: [] },
    { id: 'T3', lote_id, cultivo: 'soja',  campania: '23/24', tipo_labor: 'siembra', hectareas: 100,
      tarifa_ha: 4000, trabajo_insumos: [], trabajo_maquinaria: [], trabajo_contratista: [] },
  ];

  // Filtrar trabajos como lo hace _mgCalcularLineasDeCiclo
  const { mgNormalizarCultivo, mgNormalizarCampania } = require('../js/agricultura/margenes_calc.js');
  const cultNorm = mgNormalizarCultivo(ciclo.cultivo);
  const campN    = mgNormalizarCampania(ciclo.campania);
  const tFiltrados = trabajosPropios.filter(t => {
    if (t.lote_id !== ciclo.lote_id) return false;
    if (mgNormalizarCultivo(t.cultivo) !== cultNorm) return false;
    return mgNormalizarCampania(t.campania) === campN;
  });

  assert('D-3b: filtro trabajos — solo soja 24/25', tFiltrados.length, 1);
  assert('D-3b: filtro trabajos — id correcto', tFiltrados[0].id, 'T1');
}
{
  // liquidaciones y precios se filtran por campaña en JS (no por SQL)
  const { mgNormalizarCampania } = require('../js/agricultura/margenes_calc.js');
  const campN = mgNormalizarCampania('24/25');
  const todasLiqs = [
    { id: 1, campania: '2024/2025', grano: 'Soja', kg: 150000, precio_tt: 100 },
    { id: 2, campania: '23/24',     grano: 'Soja', kg: 120000, precio_tt: 90 },
    { id: 3, campania: '24/25',     grano: 'Maiz', kg: 80000,  precio_tt: 110 },
  ];
  const liqsFiltradas = todasLiqs.filter(l => mgNormalizarCampania(l.campania) === campN);
  assert('D-3b: filtro liq — 24/25 con variantes de formato', liqsFiltradas.length, 2);
  assert('D-3b: filtro liq — incluye 2024/2025', liqsFiltradas.some(l => l.id === 1), true);
  assert('D-3b: filtro liq — incluye 24/25',    liqsFiltradas.some(l => l.id === 3), true);
  assert('D-3b: filtro liq — excluye 23/24',    liqsFiltradas.some(l => l.id === 2), false);
}
{
  // mgCalcularLineasCiclo con trabajos filtrados produce el mismo costo que sin filtrar
  // si solo hay trabajos del ciclo correcto (invariante de la función compartida)
  const { mgCalcularLineasCiclo, mgNormalizarCultivo, mgNormalizarCampania } = require('../js/agricultura/margenes_calc.js');
  const lote_id = 'L1';
  const ciclo = { id: 'C1', lote_id, cultivo: 'Soja', campania: '24/25',
                  fecha_inicio: '2024-10-01', fecha_fin: '2025-04-30', hectareas: 100 };
  const trabajoSoja = { id: 'T1', lote_id, cultivo: 'soja', campania: '24/25',
    tipo_labor: 'siembra', hectareas: 100, tarifa_ha: 5000,
    trabajo_insumos: [], trabajo_maquinaria: [], trabajo_contratista: [] };
  const trabajoMaiz = { id: 'T2', lote_id, cultivo: 'maiz', campania: '24/25',
    tipo_labor: 'siembra', hectareas: 100, tarifa_ha: 6000,
    trabajo_insumos: [], trabajo_maquinaria: [], trabajo_contratista: [] };

  const maq = [{ tarifa_gasoil: null, cobro_total_pesos: null, maquinaria: { nombre: 'Tractor' }, empleados: null }];
  const tSoja = { ...trabajoSoja, trabajo_maquinaria: maq };
  const tMaiz = { ...trabajoMaiz, trabajo_maquinaria: maq };
  const tarifas = [{ tipo: 'siembra', tarifa_ha: 5000 }];
  const tarifasMaiz = [{ tipo: 'siembra', tarifa_ha: 6000 }];
  // La función normaliza tipo_labor para buscar tarifa: ambos buscan 'siembra'
  // Con solo el trabajo correcto (soja, tarifa 5000)
  const r1 = mgCalcularLineasCiclo(ciclo, [tSoja], [], [], tarifas, {});
  // Con ambos trabajos sin filtrar (soja+maiz, suma 5000+6000=11000/ha)
  const r2 = mgCalcularLineasCiclo(ciclo, [tSoja, tMaiz], [], [], tarifas, {});
  const costoFiltrado   = r1.lineas.filter(l => l.tipo==='costo' && l.monto_ars!=null).reduce((s,l)=>s+l.monto_ars,0);
  const costoSinFiltrar = r2.lineas.filter(l => l.tipo==='costo' && l.monto_ars!=null).reduce((s,l)=>s+l.monto_ars,0);
  assert('D-3b: filtrar trabajos importa — costo con 1 trabajo != 2 trabajos', costoFiltrado !== costoSinFiltrar, true);
  assert('D-3b: costo con trabajo soja solo = tarifa*ha (5000*100)', costoFiltrado, 500000);
}

// ── D-2d: kgCosecha en mgArmarReporteCiclo + formato USD ─────────────────────
console.log('\n── D-2d: kgCosecha y formato ──');
{
  const { mgArmarReporteCiclo } = require('../js/agricultura/margenes_calc.js');
  const ciclo = { id: 'C1', lote_id: 'L1', cultivo: 'Trigo', campania: '24/25', hectareas: 100 };
  const kgCosechaEsperado = 35000;
  const lineas = [
    { id_ref: 'i1', tipo: 'ingreso', monto_ars: 1000000, monto_usd: 2000, excluida: false, tercero: false, rubro: null },
    { id_ref: 'c1', tipo: 'costo',   monto_ars:  400000, monto_usd:  800, excluida: false, tercero: false, rubro: 'labores' },
  ];
  const rpt = mgArmarReporteCiclo(ciclo, lineas, { ha: 100, kgCosecha: kgCosechaEsperado });
  assert('D-2d: rpt devuelve kgCosecha', rpt.kgCosecha, kgCosechaEsperado);
  assert('D-2d: rpt.kgCosecha === 0 cuando no se pasa', mgArmarReporteCiclo(ciclo, lineas, { ha: 100 }).kgCosecha, 0);
}
{
  // Formato entero con punto de miles: 18243 → '18.243'  (locale es-AR)
  // Simulamos fmtInt del PDF — equivale a Math.round(v).toLocaleString('es-AR')
  const v = 18243.45;
  const formatted = Math.round(v).toLocaleString('es-AR');
  assert('D-2d: fmtInt 18243.45 → entero con punto de miles', formatted, '18.243');
  assert('D-2d: fmtInt 0 → "0"', Math.round(0).toLocaleString('es-AR'), '0');
  assert('D-2d: fmtInt 1000000 tiene punto de miles', Math.round(1000000).toLocaleString('es-AR').includes('.'), true);
}

// ── D-2e: estructura real de secciones, fechas, mgHtmlTablaReporte ──────────
console.log('\n── D-2e: tabla HTML y formato fechas ──');
{
  // Fecha: regex corregido
  assert('D-2e: fmtFecha ISO → dd/mm/aaaa', _mgFmtFechaPdf('2026-02-27'), '27/02/2026');
  assert('D-2e: fmtFecha null → ""',         _mgFmtFechaPdf(''), '');
  assert('D-2e: fmtFecha sin match devuelve igual', _mgFmtFechaPdf('27/02/2026'), '27/02/2026');
}
{
  // Armar rpt con la forma REAL de mgArmarReporteCiclo (trigo lote 6 sintético)
  const { mgArmarReporteCiclo } = require('../js/agricultura/margenes_calc.js');
  const ciclo = { id: 'C1', lote_id: 'L1', cultivo: 'Trigo', campania: '25/26', hectareas: 100,
                  fecha_inicio: '2025-06-01', fecha_fin: '2026-02-27' };
  const lineas = [
    // ingreso
    { id_ref: 'granos-1', tipo: 'ingreso', rubro: 'granos',    concepto: 'Trigo vendido',    monto_ars: 2000000, monto_usd: 2000, excluida: false, tercero: false },
    // insumos
    { id_ref: 'ins-1',  tipo: 'costo', rubro: 'semilla',    concepto: 'Semilla trigo',    monto_ars: 150000, monto_usd: 150, excluida: false, tercero: false },
    { id_ref: 'ins-2',  tipo: 'costo', rubro: 'herbicida',  concepto: 'Herbicida X',      monto_ars: 100000, monto_usd: 100, excluida: false, tercero: false },
    { id_ref: 'ins-3',  tipo: 'costo', rubro: 'fertilizante', concepto: 'Urea',            monto_ars: 200000, monto_usd: 200, excluida: false, tercero: false },
    // labores
    { id_ref: 'lab-1',  tipo: 'costo', rubro: 'labores',    concepto: 'siembra (1 pasada)', monto_ars: 300000, monto_usd: 300, excluida: false, tercero: false },
    { id_ref: 'lab-2',  tipo: 'costo', rubro: 'labores',    concepto: 'cosecha (1 pasada)', monto_ars: 200000, monto_usd: 200, excluida: false, tercero: false },
    // alquiler
    { id_ref: 'alq-1',  tipo: 'costo', rubro: 'alquiler',   concepto: 'Alquiler La Paloma', monto_ars: 450000, monto_usd: 450, excluida: false, tercero: false },
  ];
  const rpt = mgArmarReporteCiclo(ciclo, lineas, { ha: 100, kgCosecha: 35000 });

  // La tabla HTML generada
  const tbody = mgHtmlTablaReporte(rpt);

  // 1. Exactamente UNA barra "COSTOS" (no una por cada rubro)
  const matchesCostos = (tbody.match(/>COSTOS</g) || []).length;
  assert('D-2e: exactamente 1 barra COSTOS', matchesCostos, 1);

  // 2. No hay barra gris "INSUMOS" (solo franja rosada)
  //    La barra gris tiene background:#3b3b3b; la franja rosada tiene background:#f3e6e9
  const barrasGris = (tbody.match(/background:#3b3b3b[^>]*>[^<]*(INSUMOS|LABORES|CONTRATISTAS|ALQUILER)/g) || []).length;
  assert('D-2e: ninguna barra gris con nombre de sub-rubro', barrasGris, 0);

  // 3. Las secciones de tipo costo tienen franja rosada (f3e6e9)
  const franjasCosto = (tbody.match(/background:#f3e6e9/g) || []).length;
  assert('D-2e: hay franjas rosadas para los rubros de costo', franjasCosto > 0, true);

  // 4. Un solo "Subtotal insumos" (no uno por subgrupo)
  const subtotalInsumos = (tbody.match(/Subtotal insumos/gi) || []).length;
  assert('D-2e: exactamente 1 "Subtotal insumos"', subtotalInsumos, 1);

  // 5. Total costos == suma de los subtotales por rubro
  const totalCostoRpt = rpt.totales.totalCostoArs;
  const sumSubtotales = rpt.secciones
    .filter(s => s.tipo === 'costo')
    .reduce((acc, s) => acc + (s.subtotalArs || 0), 0);
  assert('D-2e: total costos == suma de subtotales por rubro', totalCostoRpt, sumSubtotales);

  // 6. Las secciones de costo tienen tipo 'costo'
  const secCosto = rpt.secciones.filter(s => s.tipo === 'costo');
  assert('D-2e: hay secciones de costo', secCosto.length > 0, true);
  assert('D-2e: insumos es una sección de costo', secCosto.some(s => s.id === 'insumos'), true);
}

// ── D-4: mgArmarReporteCampania + mgHtmlTablaCampania ────────────────────────
console.log('\n── D-4: resumen de campaña ──');
{
  // Datos sintéticos: 2 campos, 3 ciclos, 1 incompleto, 1 estimado
  const ciclosData = [
    { ciclo: { id:'C1', cultivo:'Soja',  campania:'24/25', hectareas:100, fecha_inicio:'2024-10-01', fecha_fin:'2025-05-01' },
      lote: { lote:'6' }, campo: 'La Paloma', ha: 100,
      vals: { ingreso:2000000, costo:800000, margen:1200000, ingresoUsd:2000, costoUsd:800, margenUsd:1200, incompleto:false, nEstimados:0, origen:'calculado' } },
    { ciclo: { id:'C2', cultivo:'Trigo', campania:'24/25', hectareas: 80, fecha_inicio:'2024-06-01', fecha_fin:'2025-02-01' },
      lote: { lote:'7' }, campo: 'La Paloma', ha:  80,
      vals: { ingreso:1200000, costo:600000, margen:600000,  ingresoUsd:1200, costoUsd:600,  margenUsd:600,  incompleto:true,  nEstimados:0, origen:'calculado' } },
    { ciclo: { id:'C3', cultivo:'Maíz',  campania:'24/25', hectareas:150, fecha_inicio:'2024-11-01', fecha_fin:null },
      lote: { lote:'2' }, campo: 'El Porvenir', ha: 150,
      vals: { ingreso:3000000, costo:1200000,margen:1800000, ingresoUsd:3000, costoUsd:1200, margenUsd:1800, incompleto:false, nEstimados:1, origen:'calculado' } },
  ];

  const rpt = mgArmarReporteCampania(ciclosData, { campania:'24/25', moneda:'ARS', tc:1050 });

  // 1. Totales del reporte == mgTotalGeneral
  const { mgTotalGeneral: genFn } = require('../js/agricultura/margenes_calc.js');
  const flatData = ciclosData.map(d => ({
    campo: d.campo, ha: d.ha,
    ingreso: d.vals.ingreso, costo: d.vals.costo, margen: d.vals.margen,
    ingresoUsd: d.vals.ingresoUsd, costoUsd: d.vals.costoUsd, margenUsd: d.vals.margenUsd,
    incompleto: d.vals.incompleto, nEstimados: d.vals.nEstimados,
  }));
  const gen = genFn(flatData);
  assert('D-4: totalGeneral.ingreso == mgTotalGeneral',  rpt.totalGeneral.ingreso, gen.ingreso);
  assert('D-4: totalGeneral.margen == mgTotalGeneral',   rpt.totalGeneral.margen,  gen.margen);
  assert('D-4: totalGeneral.nIncompletos', rpt.totalGeneral.nIncompletos, 1);
  assert('D-4: totalGeneral.nEstimados',   rpt.totalGeneral.nEstimados,   1);

  // 2. Campos únicos
  assert('D-4: 2 campos únicos', rpt.campos.length, 2);

  // 3. Terceros nunca aparecen (nEstimados en meta, no en lineasCiclos directamente)
  assert('D-4: lineasCiclos tiene 3 ciclos', rpt.lineasCiclos.length, 3);

  // 4. Ciclo incompleto marcado
  const incL = rpt.lineasCiclos.find(l => l.lote === '7');
  assert('D-4: ciclo incompleto marcado', incL && incL.incompleto, true);
  assert('D-4: estado ciclo incompleto = Incompleto', incL && incL.estado, 'Incompleto');

  // 5. Ciclo guardado → estado Cerrado
  // (ya C1/C2/C3 son calculado, si fuera guardado)
  const guardData = [{ ...ciclosData[0], vals: { ...ciclosData[0].vals, origen: 'guardado' } }];
  const rptG = mgArmarReporteCampania(guardData, { campania:'24/25', moneda:'ARS' });
  assert('D-4: ciclo con origen guardado → estado Cerrado', rptG.lineasCiclos[0].estado, 'Cerrado');

  // 6. mgHtmlTablaCampania: un bloque por campo
  const tbody = mgHtmlTablaCampania(rpt);
  const barrasCampo = (tbody.match(/background:#3b3b3b[^>]*>[^<]*(LA PALOMA|EL PORVENIR)/gi) || []).length;
  assert('D-4: exactamente 2 barras de campo en la tabla', barrasCampo, 2);

  // 7. TOTAL GENERAL aparece en la tabla
  assert('D-4: TOTAL GENERAL en la tabla', tbody.includes('TOTAL GENERAL'), true);

  // 8. Incompleto mencionado en TOTAL GENERAL
  assert('D-4: TOTAL GENERAL menciona ciclos incompletos', tbody.includes('incompleto'), true);

  // 9. USD con formato entero (sin decimales): US$ 6.000 no US$ 6000,00
  // fmtInt(6000) con es-AR = '6.000'
  assert('D-4: fmtInt 6000 → "6.000"', Math.round(6000).toLocaleString('es-AR'), '6.000');
}
{
  // sinVals: ciclos sin calcular quedan en rpt.sinVals
  const data = [
    { ciclo:{id:'X'}, lote:{lote:'1'}, campo:'X', ha:50, vals: null },
    { ciclo:{id:'Y'}, lote:{lote:'2'}, campo:'X', ha:50,
      vals:{ ingreso:500000,costo:200000,margen:300000,ingresoUsd:500,costoUsd:200,margenUsd:300,incompleto:false,nEstimados:0,origen:'calculado' } },
  ];
  const rpt = mgArmarReporteCampania(data, {});
  assert('D-4: ciclos sin vals van a sinVals', rpt.sinVals.length, 1);
  assert('D-4: solo ciclos con vals en lineasCiclos', rpt.lineasCiclos.length, 1);
}

// ── D-4b: USD cero vs null + nEnCursoSinIngresos ────────────────────────────
console.log('\n── D-4b: USD cero vs null (mgArmarReporteCiclo) ──');
{
  // Helper para armar lineas minimas
  function mkLinea(tipo, monto_ars, monto_usd, rubro) {
    return { tipo, monto_ars, monto_usd, rubro: rubro||tipo, concepto:'test', excluida:false, es_estimado:false, ha_ciclo:1, ha_lote:1 };
  }
  const cicloBase = { id:'T1', cultivo:'Soja', campania:'24/25', hectareas:100, fecha_inicio:'2024-10-01', fecha_fin:null, lote_id:'L1' };

  // (a) Ciclo SIN líneas de ingreso (solo costos) → ingresoUsd debe ser 0, no null
  const lineasSinIngreso = [ mkLinea('costo', 300000, 300, 'insumos') ];
  const rptA = mgArmarReporteCiclo(cicloBase, lineasSinIngreso, { ha: 100 });
  assert('D-4b: sin líneas ingreso → totalIngresoUsd = 0', rptA.totales.totalIngresoUsd, 0);
  assert('D-4b: sin líneas ingreso → totalCostoUsd = 300', rptA.totales.totalCostoUsd, 300);
  assert('D-4b: sin líneas ingreso → margenUsd = 0-300 = -300', rptA.totales.margenUsd, -300);

  // (b) Ciclo con línea de ingreso con monto_ars pero sin monto_usd → null (falta TC)
  const lineasSinTC = [ mkLinea('ingreso', 1000000, null, 'ingresos'), mkLinea('costo', 300000, 300, 'insumos') ];
  const rptB = mgArmarReporteCiclo(cicloBase, lineasSinTC, { ha: 100 });
  assert('D-4b: línea ingreso sin monto_usd → totalIngresoUsd = null', rptB.totales.totalIngresoUsd, null);

  // (c) Ciclo con todas las líneas de ingreso con monto_usd = 0 → 0 (no null)
  const lineasUsdCero = [ mkLinea('ingreso', 1000000, 0, 'ingresos'), mkLinea('costo', 300000, 0, 'insumos') ];
  const rptC = mgArmarReporteCiclo(cicloBase, lineasUsdCero, { ha: 100 });
  assert('D-4b: líneas con monto_usd=0 → totalIngresoUsd = 0', rptC.totales.totalIngresoUsd, 0);
  assert('D-4b: líneas con monto_usd=0 → margenUsd = 0', rptC.totales.margenUsd, 0);
}

console.log('\n── D-4b: USD total campo/campaña no null cuando hay ciclo sin ingresos ──');
{
  // ciclo sin ingresos → ingresoUsd=0, ciclo con ingresos → ingresoUsd=2000
  // mgTotalesPorCampo → ingresoUsd del campo = 0+2000 = 2000 (no null)
  const cicloSinIngresos = {
    ciclo:{ id:'U1', cultivo:'Girasol', campania:'24/25', hectareas:50, fecha_inicio:'2024-11-01', fecha_fin:null },
    lote:{ lote:'8' }, campo:'Azcona', ha:50,
    vals:{ ingreso:0, costo:150000, margen:-150000, ingresoUsd:0, costoUsd:150, margenUsd:-150, incompleto:false, nEstimados:0, origen:'calculado' },
  };
  const cicloConIngresos = {
    ciclo:{ id:'U2', cultivo:'Soja', campania:'24/25', hectareas:100, fecha_inicio:'2024-10-01', fecha_fin:'2025-05-01' },
    lote:{ lote:'2' }, campo:'Azcona', ha:100,
    vals:{ ingreso:2000000, costo:800000, margen:1200000, ingresoUsd:2000, costoUsd:800, margenUsd:1200, incompleto:false, nEstimados:0, origen:'calculado' },
  };

  const rpt = mgArmarReporteCampania([cicloSinIngresos, cicloConIngresos], { campania:'24/25', moneda:'ARS' });
  assert('D-4b: ingresoUsd campo no es null con ciclo sin ingresos', rpt.totalesPorCampo[0].ingresoUsd !== null, true);
  assert('D-4b: ingresoUsd campo = 0+2000 = 2000', rpt.totalesPorCampo[0].ingresoUsd, 2000);
  assert('D-4b: ingresoUsd total campaña = 2000', rpt.totalGeneral.ingresoUsd, 2000);
  assert('D-4b: margenUsd total campaña = 2000-800-150 = 1050', rpt.totalGeneral.margenUsd, 1050);

  // Si un ciclo no tiene TC (ingresoUsd=null) → total campo null
  const cicloSinTC = {
    ciclo:{ id:'U3', cultivo:'Maíz', campania:'24/25', hectareas:80, fecha_inicio:'2024-11-01', fecha_fin:null },
    lote:{ lote:'3' }, campo:'Azcona', ha:80,
    vals:{ ingreso:1500000, costo:600000, margen:900000, ingresoUsd:null, costoUsd:null, margenUsd:null, incompleto:false, nEstimados:0, origen:'calculado' },
  };
  const rptNull = mgArmarReporteCampania([cicloSinIngresos, cicloSinTC], {});
  assert('D-4b: ingresoUsd null cuando hay ciclo sin TC', rptNull.totalGeneral.ingresoUsd, null);
}

console.log('\n── D-4b: USD cero vs null (mgArmarReporteCampania vals pre-calculados) ──');
{
  // Cuando hay líneas con monto_usd, aunque sumen 0, el total debe ser 0 (no null)
  // mgArmarReporteCampania recibe vals ya calculados: ingresoUsd=0 cuando hay líneas USD con valor 0

  // Ciclo con ingreso USD = 0 (hay líneas USD pero valen 0)
  const cicloConUsdCero = {
    ciclo:{ id:'U1', cultivo:'Trigo', campania:'24/25', hectareas:50, fecha_inicio:'2024-06-01', fecha_fin:'2025-02-01' },
    lote:{ lote:'5' }, campo:'Campo A', ha:50,
    vals:{ ingreso:800000, costo:300000, margen:500000, ingresoUsd:0, costoUsd:150, margenUsd:null, incompleto:false, nEstimados:0, origen:'calculado' },
  };
  // Ciclo con ingreso USD = 1200
  const cicloConUsd = {
    ciclo:{ id:'U2', cultivo:'Soja', campania:'24/25', hectareas:100, fecha_inicio:'2024-10-01', fecha_fin:'2025-05-01' },
    lote:{ lote:'6' }, campo:'Campo A', ha:100,
    vals:{ ingreso:2000000, costo:800000, margen:1200000, ingresoUsd:2000, costoUsd:800, margenUsd:1200, incompleto:false, nEstimados:0, origen:'calculado' },
  };

  const rpt = mgArmarReporteCampania([cicloConUsdCero, cicloConUsd], { campania:'24/25', moneda:'ARS' });

  // ingresoUsd total NO debe ser null (es 0+2000=2000)
  assert('D-4b: ingresoUsd total no es null cuando hay ciclo con 0', rpt.totalGeneral.ingresoUsd !== null, true);
  assert('D-4b: ingresoUsd total = 0+2000 = 2000', rpt.totalGeneral.ingresoUsd, 2000);

  // Si ingresoUsd es null en un ciclo y 2000 en otro → total null (falta TC en uno)
  const cicloSinUsd = {
    ciclo:{ id:'U3', cultivo:'Maíz', campania:'24/25', hectareas:80, fecha_inicio:'2024-11-01', fecha_fin:null },
    lote:{ lote:'7' }, campo:'Campo B', ha:80,
    vals:{ ingreso:1500000, costo:600000, margen:900000, ingresoUsd:null, costoUsd:null, margenUsd:null, incompleto:false, nEstimados:0, origen:'calculado' },
  };
  const rpt2 = mgArmarReporteCampania([cicloConUsdCero, cicloSinUsd], { campania:'24/25', moneda:'ARS' });
  assert('D-4b: ingresoUsd null cuando hay ciclo sin TC', rpt2.totalGeneral.ingresoUsd, null);

  // margenUsd = ingresoUsd - costoUsd cuando ambos son 0 o positivos
  const cicloMbUsd = {
    ciclo:{ id:'U4', cultivo:'Soja', campania:'24/25', hectareas:50, fecha_inicio:'2024-10-01', fecha_fin:'2025-04-01' },
    lote:{ lote:'8' }, campo:'Campo C', ha:50,
    vals:{ ingreso:1000000, costo:400000, margen:600000, ingresoUsd:1000, costoUsd:400, margenUsd:600, incompleto:false, nEstimados:0, origen:'calculado' },
  };
  const rpt3 = mgArmarReporteCampania([cicloMbUsd], { campania:'24/25', moneda:'ARS' });
  assert('D-4b: margenUsd = ingresoUsd - costoUsd', rpt3.totalGeneral.margenUsd, 600);

  // Cuando ingresoUsd=0 y costoUsd=0: margenUsd=0 (no null)
  const cicloAmbCero = { ...cicloConUsdCero, vals:{ ...cicloConUsdCero.vals, costoUsd:0 } };
  const rpt4 = mgArmarReporteCampania([cicloAmbCero], {});
  assert('D-4b: margenUsd=0 cuando ingreso y costo USD son 0', rpt4.totalGeneral.margenUsd, 0);
}

console.log('\n── D-4b: nEnCursoSinIngresos ──');
{
  const cicloEnCursoConIngreso = {
    ciclo:{ id:'E1', cultivo:'Alfalfa', campania:'24/25', hectareas:100, fecha_inicio:'2024-01-01', fecha_fin:null },
    lote:{ lote:'1' }, campo:'La Paloma', ha:100,
    vals:{ ingreso:1500000, costo:300000, margen:1200000, ingresoUsd:1500, costoUsd:300, margenUsd:1200, incompleto:false, nEstimados:0, origen:'calculado' },
  };
  const cicloEnCursoSinIngreso = {
    ciclo:{ id:'E2', cultivo:'Maíz', campania:'24/25', hectareas:80, fecha_inicio:'2024-11-01', fecha_fin:null },
    lote:{ lote:'2' }, campo:'La Paloma', ha:80,
    vals:{ ingreso:0, costo:280000, margen:-280000, ingresoUsd:0, costoUsd:280, margenUsd:-280, incompleto:false, nEstimados:0, origen:'calculado' },
  };
  const cicloCerrado = {
    ciclo:{ id:'E3', cultivo:'Trigo', campania:'24/25', hectareas:60, fecha_inicio:'2024-06-01', fecha_fin:'2025-02-01' },
    lote:{ lote:'3' }, campo:'El Porvenir', ha:60,
    vals:{ ingreso:0, costo:200000, margen:-200000, ingresoUsd:0, costoUsd:200, margenUsd:-200, incompleto:false, nEstimados:0, origen:'guardado' },
  };

  const rpt = mgArmarReporteCampania([cicloEnCursoConIngreso, cicloEnCursoSinIngreso, cicloCerrado], { campania:'24/25', moneda:'ARS' });

  // Solo el ciclo en curso con ingreso=0 cuenta (no el cerrado aunque tenga 0)
  assert('D-4b: nEnCursoSinIngresos = 1 (solo en curso, no cerrado)', rpt.meta.nEnCursoSinIngresos, 1);

  // El total general sigue sumando todos (incluye costos del en-curso-sin-ingresos)
  const costoEsperado = 300000 + 280000 + 200000;
  assert('D-4b: totalGeneral.costo incluye en curso sin ingresos', rpt.totalGeneral.costo, costoEsperado);

  // Sin ningún ciclo en curso sin ingresos → 0
  const rptSin = mgArmarReporteCampania([cicloEnCursoConIngreso, cicloCerrado], {});
  assert('D-4b: nEnCursoSinIngresos = 0 cuando no hay casos', rptSin.meta.nEnCursoSinIngresos, 0);
}

// ── D-4c: mgEstadoMargenCiclo + estimados separados ─────────────────────────
console.log('\n── D-4c: mgEstadoMargenCiclo ──');
{
  const cicloAbierto  = { fecha_fin: null };
  const cicloCerrado  = { fecha_fin: '2025-05-01' };

  // Prioridad 1: Incompleto (hay líneas faltantes)
  assert('D-4c: Incompleto beats En curso', mgEstadoMargenCiclo({ incompleto:true, nIngresosEst:0, fecha_fin:null }, cicloAbierto), 'Incompleto');
  assert('D-4c: Incompleto beats Cerrado',  mgEstadoMargenCiclo({ incompleto:true, nIngresosEst:0 }, cicloCerrado), 'Incompleto');

  // Prioridad 2: En curso (sin fecha_fin)
  assert('D-4c: En curso cuando no hay fecha_fin', mgEstadoMargenCiclo({ incompleto:false, nIngresosEst:0 }, cicloAbierto), 'En curso');
  assert('D-4c: En curso con estimado de ingreso pero sin fecha_fin', mgEstadoMargenCiclo({ incompleto:false, nIngresosEst:1 }, cicloAbierto), 'En curso');

  // Prioridad 3: Estimado (ingreso estimado, ciclo cerrado)
  assert('D-4c: Estimado con nIngresosEst>0 y ciclo cerrado', mgEstadoMargenCiclo({ incompleto:false, nIngresosEst:1 }, cicloCerrado), 'Estimado');

  // Alquiler estimado NO convierte en Estimado
  assert('D-4c: alquiler estimado solo → Cerrado', mgEstadoMargenCiclo({ incompleto:false, nIngresosEst:0, nAlquilerEst:1 }, cicloCerrado), 'Cerrado');

  // Prioridad 4: Cerrado (con fecha_fin, sin estimados, sin incompleto)
  assert('D-4c: Cerrado con todo OK', mgEstadoMargenCiclo({ incompleto:false, nIngresosEst:0 }, cicloCerrado), 'Cerrado');

  // Guardado completo → Cerrado (antes de verificar fecha_fin / En curso)
  assert('D-4c: guardado completo → Cerrado', mgEstadoMargenCiclo({ incompleto:false, nIngresosEst:0, origen:'guardado' }, { fecha_fin:null }), 'Cerrado');
  // Guardado incompleto → Incompleto (Incompleto tiene prioridad sobre guardado)
  assert('D-4c: guardado incompleto → Incompleto', mgEstadoMargenCiclo({ incompleto:true, nIngresosEst:0, origen:'guardado' }, { fecha_fin:null }), 'Incompleto');
  // ciclo con fecha_fin pero no guardado y con líneas faltantes → Incompleto
  assert('D-4c: fecha_fin + incompleto → Incompleto', mgEstadoMargenCiclo({ incompleto:true, nIngresosEst:0, origen:'calculado' }, { fecha_fin:'2025-05-01' }), 'Incompleto');
  // ciclo con fecha_fin y ingreso estimado → Estimado
  assert('D-4c: fecha_fin + nIngresosEst → Estimado', mgEstadoMargenCiclo({ incompleto:false, nIngresosEst:1, origen:'calculado' }, { fecha_fin:'2025-05-01' }), 'Estimado');
  // Sin vals → estado del ciclo o —
  assert('D-4c: sin vals → estado del ciclo', mgEstadoMargenCiclo(null, { estado:'En curso' }), 'En curso');
  assert('D-4c: sin vals ni ciclo → —', mgEstadoMargenCiclo(null, null), '—');
}

{
  // Verificar consistencia badge/aviso: nIncompletos en meta == ciclos con estado Incompleto en lineasCiclos
  const data = [
    { ciclo:{ id:'X1', cultivo:'Trigo', campania:'24/25', hectareas:60, fecha_inicio:'2024-06-01', fecha_fin:'2025-02-01' },
      lote:{ lote:'1' }, campo:'Campo A', ha:60,
      vals:{ ingreso:0, costo:200000, margen:-200000, ingresoUsd:0, costoUsd:200, margenUsd:-200,
             incompleto:true, nEstimados:0, nIngresosEst:0, nAlquilerEst:0, origen:'calculado' } },
    { ciclo:{ id:'X2', cultivo:'Soja', campania:'24/25', hectareas:100, fecha_inicio:'2024-10-01', fecha_fin:'2025-05-01' },
      lote:{ lote:'2' }, campo:'Campo A', ha:100,
      vals:{ ingreso:2000000, costo:800000, margen:1200000, ingresoUsd:2000, costoUsd:800, margenUsd:1200,
             incompleto:false, nEstimados:0, nIngresosEst:0, nAlquilerEst:0, origen:'guardado' } },
    { ciclo:{ id:'X3', cultivo:'Girasol', campania:'24/25', hectareas:50, fecha_inicio:'2024-11-01', fecha_fin:null },
      lote:{ lote:'3' }, campo:'Campo B', ha:50,
      vals:{ ingreso:0, costo:150000, margen:-150000, ingresoUsd:0, costoUsd:150, margenUsd:-150,
             incompleto:false, nEstimados:0, nIngresosEst:0, nAlquilerEst:0, origen:'calculado' } },
  ];
  const rpt = mgArmarReporteCampania(data, { campania:'24/25', moneda:'ARS' });
  // X1: incompleto → Incompleto
  assert('D-4c: X1 incompleto → Incompleto en lineasCiclos', rpt.lineasCiclos.find(l=>l.lote==='1').estado, 'Incompleto');
  // X2: guardado completo → Cerrado (aunque fecha_fin presente)
  assert('D-4c: X2 guardado → Cerrado en lineasCiclos', rpt.lineasCiclos.find(l=>l.lote==='2').estado, 'Cerrado');
  // X3: en curso sin ingresos → En curso
  assert('D-4c: X3 en curso → En curso en lineasCiclos', rpt.lineasCiclos.find(l=>l.lote==='3').estado, 'En curso');
  // meta.nIncompletos == count(lineasCiclos where estado===Incompleto)
  const nBadgeIncompleto = rpt.lineasCiclos.filter(l => l.estado === 'Incompleto').length;
  assert('D-4c: nIncompletos meta == badges Incompleto', rpt.meta.nIncompletos, nBadgeIncompleto);
}

console.log('\n── D-4c: estimados separados en mgArmarReporteCampania ──');
{
  // ciclo con ingreso estimado
  const cicloIngEst = {
    ciclo:{ id:'E1', cultivo:'Soja', campania:'24/25', hectareas:100, fecha_inicio:'2024-10-01', fecha_fin:'2025-05-01' },
    lote:{ lote:'1' }, campo:'Campo A', ha:100,
    vals:{ ingreso:2000000, costo:800000, margen:1200000, ingresoUsd:2000, costoUsd:800, margenUsd:1200,
           incompleto:false, nEstimados:1, nIngresosEst:1, nAlquilerEst:0, origen:'calculado' },
  };
  // ciclo con alquiler estimado (no ingreso)
  const cicloAlqEst = {
    ciclo:{ id:'E2', cultivo:'Trigo', campania:'24/25', hectareas:80, fecha_inicio:'2024-06-01', fecha_fin:'2025-02-01' },
    lote:{ lote:'2' }, campo:'Campo A', ha:80,
    vals:{ ingreso:1200000, costo:600000, margen:600000, ingresoUsd:1200, costoUsd:600, margenUsd:600,
           incompleto:false, nEstimados:1, nIngresosEst:0, nAlquilerEst:1, origen:'calculado' },
  };
  // ciclo limpio
  const cicloLimpio = {
    ciclo:{ id:'E3', cultivo:'Maíz', campania:'24/25', hectareas:150, fecha_inicio:'2024-11-01', fecha_fin:null },
    lote:{ lote:'3' }, campo:'Campo B', ha:150,
    vals:{ ingreso:3000000, costo:1200000, margen:1800000, ingresoUsd:3000, costoUsd:1200, margenUsd:1800,
           incompleto:false, nEstimados:0, nIngresosEst:0, nAlquilerEst:0, origen:'calculado' },
  };

  const rpt = mgArmarReporteCampania([cicloIngEst, cicloAlqEst, cicloLimpio], { campania:'24/25', moneda:'ARS' });

  // nIngresosEstimados: solo el ciclo con ingreso estimado
  assert('D-4c: nIngresosEstimados = 1', rpt.meta.nIngresosEstimados, 1);
  // nAlquilerEstimado: solo el ciclo con alquiler estimado
  assert('D-4c: nAlquilerEstimado = 1', rpt.meta.nAlquilerEstimado, 1);

  // estado de cada línea usa mgEstadoMargenCiclo
  const lineaIngEst = rpt.lineasCiclos.find(l => l.lote === '1');
  assert('D-4c: ciclo con ingreso estimado cerrado → estado Estimado', lineaIngEst.estado, 'Estimado');

  const lineaAlqEst = rpt.lineasCiclos.find(l => l.lote === '2');
  assert('D-4c: ciclo con solo alquiler estimado cerrado → estado Cerrado', lineaAlqEst.estado, 'Cerrado');

  const lineaEnCurso = rpt.lineasCiclos.find(l => l.lote === '3');
  assert('D-4c: ciclo sin fecha_fin → estado En curso', lineaEnCurso.estado, 'En curso');
}

// ── D-5: Excel hojas ciclo y campaña ─────────────────────────────────────────
const { _isoToSerial } = require('../js/agricultura/reporte_margenes.js');
let XLSX_TEST = null;
try { XLSX_TEST = require('xlsx-js-style'); } catch(e) { /* skip workbook tests si no está instalado */ }

function mkWbTest(hojas) {
  const wb = XLSX_TEST.utils.book_new();
  hojas.forEach(({ nombre, filas, config }) => {
    const ws = XLSX_TEST.utils.aoa_to_sheet(filas);
    const nRows = filas.length;
    const nCols = Math.max(0, ...filas.map(f => f ? f.length : 0));
    const cfg = config || {};
    if (cfg.formats) {
      for (let ci = 0; ci < cfg.formats.length; ci++) {
        const fmt = cfg.formats[ci];
        if (!fmt) continue;
        for (let ri = 1; ri < nRows; ri++) {
          const addr = XLSX_TEST.utils.encode_cell({r:ri,c:ci});
          if (ws[addr] && ws[addr].t === 'n') ws[addr].z = fmt;
        }
      }
    }
    if (cfg.estilos) {
      for (const [riStr, cols] of Object.entries(cfg.estilos)) {
        const ri = parseInt(riStr,10);
        for (const [ciStr, estilo] of Object.entries(cols)) {
          const ci = parseInt(ciStr,10);
          const addr = XLSX_TEST.utils.encode_cell({r:ri,c:ci});
          if (!ws[addr]) ws[addr] = {t:'z',v:null};
          ws[addr].s = estilo;
          if (estilo.numFmt) ws[addr].z = estilo.numFmt;
        }
      }
    }
    if (cfg.autofilterRow != null && nCols > 0) {
      ws['!autofilter'] = { ref: XLSX_TEST.utils.encode_range({s:{r:cfg.autofilterRow,c:0},e:{r:nRows-1,c:nCols-1}}) };
    }
    if (cfg.merges) ws['!merges'] = cfg.merges;
    XLSX_TEST.utils.book_append_sheet(wb, ws, nombre.slice(0,31));
  });
  return wb;
}

console.log('\n── D-5: _isoToSerial ──');
{
  assert('D-5: 2026-02-28 → 46081', _isoToSerial('2026-02-28'), 46081);
  assert('D-5: 2026-11-29 → serial correcto', _isoToSerial('2026-11-29'), Math.round(Date.UTC(2026,10,29)/86400000)+25569);
  assert('D-5: null → null', _isoToSerial(null), null);
  assert('D-5: texto no iso → null', _isoToSerial('hola'), null);
}

console.log('\n── D-5: _mgExcelHojasCiclo ──');
{
  const cicloTest = { id:'C1', cultivo:'Soja', campania:'24/25', hectareas:100, fecha_inicio:'2026-01-01', fecha_fin:'2026-05-01', lote_id:'L1' };
  function mkL(id_ref, tipo, rubro, monto_ars, monto_usd) {
    return { id_ref, tipo, rubro, concepto: rubro+' test', monto_ars, monto_usd, cantidad:null, unidad:'kg', precio_unitario:null, es_estimado:false, faltante:monto_ars==null, ajustada:false, origen:'calculado', nota:'' };
  }
  const lineas = [
    mkL('i1','ingreso','ingresos',2000000,2000),
    mkL('c1','costo','insumos',500000,500),
    mkL('c2','costo','labores',300000,300),
  ];
  const rpt = mgArmarReporteCiclo(cicloTest, lineas, { ha:100, tc:1000, moneda:'ARS', campo:'Azcona', lote:'6', desde:'2026-01-01', hasta:'2026-05-01', estado:'Cerrado', kgCosecha:300000 });
  const hojas = _mgExcelHojasCiclo(rpt, cicloTest);

  assert('D-5: 4 hojas en ciclo', hojas.length, 4);
  assert('D-5: primera hoja es Resumen', hojas[0].nombre, 'Resumen');

  if (!XLSX_TEST) {
    console.log('  ⚠ SKIP workbook tests ciclo (xlsx-js-style no instalado — correr npm install)');
  } else {
    const wb = mkWbTest(hojas);
    const wsIC = wb.Sheets['Ingresos y costos'];
    const wsRes = wb.Sheets['Resumen'];

    // (a) montos ARS tienen z '$ #,##0' en fila de datos, no en filas de sección
    const arsCell = wsIC[XLSX_TEST.utils.encode_cell({r:4,c:5})];
    assert('D-5: (a) monto ARS tiene z $ #,##0', arsCell && arsCell.z, '$ #,##0');
    assert('D-5: (a) monto ARS es número', arsCell && arsCell.t, 'n');
    const secCell = wsIC[XLSX_TEST.utils.encode_cell({r:3,c:0})];
    assert('D-5: (a) texto de sección sin z', !secCell || secCell.z !== '$ #,##0', true);

    // (b) autofilter ref empieza en fila del encabezado (ri=2) y abarca todas las columnas
    const afIC = wsIC['!autofilter'];
    assert('D-5: (b) autofilter existe', !!afIC, true);
    const afDec = XLSX_TEST.utils.decode_range(afIC.ref);
    assert('D-5: (b) autofilter empieza en fila 2', afDec.s.r, 2);
    assert('D-5: (b) autofilter empieza en col 0', afDec.s.c, 0);
    assert('D-5: (b) autofilter abarca 15 cols', afDec.e.c, 14);

    // (c) fecha en Resumen = serial correcto con z dd/mm/yyyy
    let fechaCell = null;
    for (let ri = 0; ri < 40; ri++) {
      const a = wsRes[XLSX_TEST.utils.encode_cell({r:ri,c:0})];
      if (a && a.v === 'Período desde') { fechaCell = wsRes[XLSX_TEST.utils.encode_cell({r:ri,c:1})]; break; }
    }
    assert('D-5: (c) Período desde encontrado', !!fechaCell, true);
    assert('D-5: (c) Período desde serial == _isoToSerial(2026-01-01)', fechaCell && fechaCell.v, _isoToSerial('2026-01-01'));
    assert('D-5: (c) Período desde z = dd/mm/yyyy', fechaCell && fechaCell.z, 'dd/mm/yyyy');

    // (d) ninguna celda de texto tiene z en hoja IC
    let textConZ = false;
    for (const key of Object.keys(wsIC)) {
      if (key.startsWith('!')) continue;
      if (wsIC[key] && wsIC[key].t === 's' && wsIC[key].z) { textConZ = true; break; }
    }
    assert('D-5: (d) ningún texto con z en hoja IC', textConZ, false);

    // (e) % Margen / Ingreso en Resumen tiene z 0.0%
    let pctCell = null;
    for (let ri = 0; ri < 40; ri++) {
      const a = wsRes[XLSX_TEST.utils.encode_cell({r:ri,c:0})];
      if (a && a.v === '% Margen / Ingreso') { pctCell = wsRes[XLSX_TEST.utils.encode_cell({r:ri,c:1})]; break; }
    }
    assert('D-5: (e) % Margen / Ingreso z = 0.0%', pctCell && pctCell.z, '0.0%');

    // (f) merge en fila 0 de cada hoja
    for (const hoja of hojas) {
      const ws = wb.Sheets[hoja.nombre];
      assert('D-5: (f) merge fila 0 en ' + hoja.nombre, ws && ws['!merges'] && ws['!merges'][0] && ws['!merges'][0].s.r, 0);
    }

    // Totales: MARGEN BRUTO en hoja IC == rpt.totales.margenArs
    let mrgV = null;
    for (let ri = 0; ri < 50; ri++) {
      const a = wsIC[XLSX_TEST.utils.encode_cell({r:ri,c:0})];
      if (a && a.v === 'MARGEN BRUTO') { mrgV = wsIC[XLSX_TEST.utils.encode_cell({r:ri,c:5})]; break; }
    }
    assert('D-5: margen bruto workbook == rpt.totales.margenArs', mrgV && mrgV.v, rpt.totales.margenArs);

    // USD format con comillas
    const usdCell = wsIC[XLSX_TEST.utils.encode_cell({r:4,c:6})];
    assert('D-5: USD format con comillas', usdCell && usdCell.z, '"US$" #,##0');

    // D-5c: Margen bruto en Resumen col B tiene z '$ #,##0' (no General)
    let mrgResB = null;
    for (let ri = 0; ri < 40; ri++) {
      const a = wsRes[XLSX_TEST.utils.encode_cell({r:ri,c:0})];
      if (a && a.v === 'Margen bruto') { mrgResB = wsRes[XLSX_TEST.utils.encode_cell({r:ri,c:1})]; break; }
    }
    assert('D-5c: Margen bruto Resumen B z = $ #,##0', mrgResB && mrgResB.z, '$ #,##0');
    let mrgResC = null;
    for (let ri = 0; ri < 40; ri++) {
      const a = wsRes[XLSX_TEST.utils.encode_cell({r:ri,c:0})];
      if (a && a.v === 'Margen bruto') { mrgResC = wsRes[XLSX_TEST.utils.encode_cell({r:ri,c:2})]; break; }
    }
    assert('D-5c: Margen bruto Resumen C z = "US$" #,##0', mrgResC && mrgResC.z, '"US$" #,##0');
  }
}

console.log('\n── D-5: _mgExcelHojasCampania ──');
{
  const data = [
    { ciclo:{id:'C1',cultivo:'Soja',campania:'24/25',hectareas:100,fecha_inicio:'2026-01-01',fecha_fin:'2026-05-01'},
      lote:{lote:'1'}, campo:'Azcona', ha:100,
      vals:{ingreso:2000000,costo:800000,margen:1200000,ingresoUsd:2000,costoUsd:800,margenUsd:1200,incompleto:false,nEstimados:0,nIngresosEst:0,nAlquilerEst:0,origen:'calculado'} },
    { ciclo:{id:'C2',cultivo:'Trigo',campania:'24/25',hectareas:60,fecha_inicio:'2026-06-01',fecha_fin:null},
      lote:{lote:'3'}, campo:'Doña Vica', ha:60,
      vals:{ingreso:900000,costo:500000,margen:400000,ingresoUsd:null,costoUsd:null,margenUsd:null,incompleto:true,nEstimados:0,nIngresosEst:0,nAlquilerEst:0,origen:'calculado'} },
  ];
  const rpt = mgArmarReporteCampania(data, { campania:'24/25', moneda:'ARS', tc:1000 });
  const hojas = _mgExcelHojasCampania(rpt);

  assert('D-5: campaña 4 hojas', hojas.length, 4);
  assert('D-5: primera hoja campaña = Resumen', hojas[0].nombre, 'Resumen');
  assert('D-5: última hoja campaña = Detalle', hojas[hojas.length-1].nombre, 'Detalle');

  if (!XLSX_TEST) {
    console.log('  ⚠ SKIP workbook tests campaña (xlsx-js-style no instalado — correr npm install)');
  } else {
    const wb = mkWbTest(hojas);
    const wsDet = wb.Sheets['Detalle'];
    const wsRes = wb.Sheets['Resumen'];

    // TOTAL GENERAL en Detalle
    let tgCell = null;
    for (let ri = 0; ri < 20; ri++) {
      const a = wsDet[XLSX_TEST.utils.encode_cell({r:ri,c:0})];
      if (a && a.v === 'TOTAL GENERAL') { tgCell = wsDet[XLSX_TEST.utils.encode_cell({r:ri,c:6})]; break; }
    }
    assert('D-5: TOTAL GENERAL ingreso Detalle == rpt.totalGeneral.ingreso', tgCell && tgCell.v, rpt.totalGeneral.ingreso);

    // formato % en Detalle col 12
    let pctD = null;
    for (let ri = 3; ri < 20; ri++) {
      const c = wsDet[XLSX_TEST.utils.encode_cell({r:ri,c:12})];
      if (c && c.t === 'n') { pctD = c; break; }
    }
    assert('D-5: col % Detalle z = 0.0%', pctD && pctD.z, '0.0%');

    // fecha en hoja Azcona col 10 es serial
    const wsAz = wb.Sheets['Azcona'];
    const desdeAz = wsAz && wsAz[XLSX_TEST.utils.encode_cell({r:3,c:10})];
    assert('D-5: fecha Desde Azcona es número', desdeAz && typeof desdeAz.v, 'number');
    assert('D-5: fecha Desde Azcona serial correcto', desdeAz && desdeAz.v, _isoToSerial('2026-01-01'));

    // merge en fila 0 de cada hoja
    for (const h of hojas) {
      const ws = wb.Sheets[h.nombre];
      assert('D-5: (f) merge fila 0 en campaña ' + h.nombre, ws && ws['!merges'] && ws['!merges'][0] && ws['!merges'][0].s.r, 0);
    }

    // ningún texto con z en Detalle
    let textConZ = false;
    for (const key of Object.keys(wsDet)) {
      if (key.startsWith('!')) continue;
      if (wsDet[key] && wsDet[key].t === 's' && wsDet[key].z) { textConZ = true; break; }
    }
    assert('D-5: (d) ningún texto con z en Detalle', textConZ, false);

    // D-5c: 'Margen total' en Resumen campaña col B tiene z '$ #,##0'
    // (col C solo tiene formato si todos los ciclos tienen USD; con el dataset de test uno es null)
    let mrgResB = null;
    for (let ri = 0; ri < 40; ri++) {
      const a = wsRes[XLSX_TEST.utils.encode_cell({r:ri,c:0})];
      if (a && a.v === 'Margen total') { mrgResB = wsRes[XLSX_TEST.utils.encode_cell({r:ri,c:1})]; break; }
    }
    assert('D-5c: Margen total Resumen campaña B z = $ #,##0', mrgResB && mrgResB.z, '$ #,##0');
    // Build a separate single-ciclo dataset where margenUsd is not null to test col C
    {
      const dataUsd = [{ ciclo:{id:'X1',cultivo:'Soja',campania:'24/25',hectareas:100,fecha_inicio:'2026-01-01',fecha_fin:'2026-05-01'},
        lote:{lote:'1'}, campo:'Azcona', ha:100,
        vals:{ingreso:2000000,costo:800000,margen:1200000,ingresoUsd:2000,costoUsd:800,margenUsd:1200,incompleto:false,nEstimados:0,nIngresosEst:0,nAlquilerEst:0,origen:'calculado'} }];
      const rptUsd = mgArmarReporteCampania(dataUsd, { campania:'24/25', moneda:'ARS', tc:1000 });
      const hojasUsd = _mgExcelHojasCampania(rptUsd);
      const wbUsd = mkWbTest(hojasUsd);
      const wsResUsd = wbUsd.Sheets['Resumen'];
      let mrgC = null;
      for (let ri = 0; ri < 40; ri++) {
        const a = wsResUsd[XLSX_TEST.utils.encode_cell({r:ri,c:0})];
        if (a && a.v === 'Margen total') { mrgC = wsResUsd[XLSX_TEST.utils.encode_cell({r:ri,c:2})]; break; }
      }
      assert('D-5c: Margen total Resumen campaña C z = "US$" #,##0', mrgC && mrgC.z, '"US$" #,##0');
    }
  }
}



// ── D-5d: anchos de columna ≥ largo del encabezado + 2 ──────────────────────
console.log('\n── D-5d: anchos de columna ──');
{
  const cicloTest = { id:'C1', cultivo:'Soja', campania:'24/25', hectareas:100, fecha_inicio:'2026-01-01', fecha_fin:'2026-05-01' };
  const lineas = [
    { id_ref:'i1', tipo:'ingreso', rubro:'ingresos', concepto:'Soja', monto_ars:2000000, monto_usd:2000, cantidad:null, unidad:'kg', precio_unitario:null, es_estimado:false, faltante:false, ajustada:false, origen:'calculado', nota:'' },
    { id_ref:'c1', tipo:'costo', rubro:'insumos', concepto:'Semilla', monto_ars:500000, monto_usd:500, cantidad:null, unidad:'kg', precio_unitario:null, es_estimado:false, faltante:false, ajustada:false, origen:'calculado', nota:'' },
  ];
  const rptC = mgArmarReporteCiclo(cicloTest, lineas, { ha:100, tc:1000, moneda:'ARS', campo:'Azcona', lote:'6', desde:'2026-01-01', hasta:'2026-05-01', estado:'Cerrado' });
  const hojasCiclo = _mgExcelHojasCiclo(rptC, cicloTest);

  // Para cada hoja con encabezado en fila 2, verificar wch[i] >= header[i].length + 2
  for (const hoja of hojasCiclo) {
    const cab = hoja.filas[2];
    if (!cab || !hoja.config.anchos) continue;
    cab.forEach((h, i) => {
      const wch = hoja.config.anchos[i] && hoja.config.anchos[i].wch;
      if (h && wch != null) {
        assert('D-5d: ' + hoja.nombre + ' col ' + i + ' "' + h + '" wch>=len+2', wch >= h.length + 2, true);
      }
    });
  }

  const dataC = [
    { ciclo:{id:'C1',cultivo:'Soja',campania:'24/25',hectareas:100,fecha_inicio:'2026-01-01',fecha_fin:'2026-05-01'},
      lote:{lote:'1'}, campo:'Azcona', ha:100,
      vals:{ingreso:2000000,costo:800000,margen:1200000,ingresoUsd:2000,costoUsd:800,margenUsd:1200,incompleto:false,nEstimados:0,nIngresosEst:0,nAlquilerEst:0,origen:'calculado'} },
  ];
  const rptCamp = mgArmarReporteCampania(dataC, { campania:'24/25', moneda:'ARS', tc:1000 });
  const hojasCamp = _mgExcelHojasCampania(rptCamp);

  for (const hoja of hojasCamp) {
    const cab = hoja.filas[2];
    if (!cab || !hoja.config || !hoja.config.anchos) continue;
    cab.forEach((h, i) => {
      const wch = hoja.config.anchos[i] && hoja.config.anchos[i].wch;
      if (h && wch != null) {
        assert('D-5d: ' + hoja.nombre + ' col ' + i + ' "' + h + '" wch>=len+2', wch >= h.length + 2, true);
      }
    });
  }

  // Verificar que "Margen % s/ingreso" aparece en hojas de campo y detalle
  const detHoja = hojasCamp.find(h => h.nombre === 'Detalle');
  assert('D-5d: Detalle tiene "Margen % s/ingreso"', detHoja && detHoja.filas[2].includes('Margen % s/ingreso'), true);
  const campoHoja = hojasCamp.find(h => h.nombre === 'Azcona');
  assert('D-5d: Azcona tiene "Margen % s/ingreso"', campoHoja && campoHoja.filas[2].includes('Margen % s/ingreso'), true);

  // Verificar merge en fila TOTAL de campo (A:B)
  if (campoHoja && campoHoja.config.merges) {
    const totalMerge = campoHoja.config.merges.find(m => m.s.r > 0);
    assert('D-5d: merge A:B en fila TOTAL de Azcona existe', !!totalMerge, true);
    assert('D-5d: merge TOTAL en fila última', totalMerge && totalMerge.s.r, campoHoja.filas.length - 1);
    assert('D-5d: merge TOTAL cubre col 0 a 1', totalMerge && totalMerge.e.c, 1);
  }
}


// ── C2-1 Sección 0: mgCampaniasDePeriodo fix ──────────────────────────────────
console.log('\n── C2-1 s0: mgCampaniasDePeriodo ──');
{
  const { mgCampaniasDePeriodo, mgDiasEnCampania } = require('../js/agricultura/margenes_calc.js');

  // Período de 1 campaña
  assert('C2-1 s0: 1 campaña', JSON.stringify(mgCampaniasDePeriodo('2026-04-15','2026-06-30')), JSON.stringify(['25/26']));

  // Período de 2 campañas
  assert('C2-1 s0: 2 campañas', JSON.stringify(mgCampaniasDePeriodo('2026-04-15','2026-10-20')), JSON.stringify(['25/26','26/27']));

  // Período de 3 campañas: 15/04/2026 → 20/05/2028
  assert('C2-1 s0: 3 campañas', JSON.stringify(mgCampaniasDePeriodo('2026-04-15','2028-05-20')), JSON.stringify(['25/26','26/27','27/28']));

  // Período de 4 campañas: 15/04/2026 → 20/08/2028 (20/08 ya es 28/29)
  assert('C2-1 s0: 4 campañas', JSON.stringify(mgCampaniasDePeriodo('2026-04-15','2028-08-20')), JSON.stringify(['25/26','26/27','27/28','28/29']));

  // Límite exacto: 30/6 → 1/7 (el día no se pierde ni se duplica)
  const camps30 = mgCampaniasDePeriodo('2026-04-01','2026-06-30');
  const camps01 = mgCampaniasDePeriodo('2026-04-01','2026-07-01');
  assert('C2-1 s0: 30/6 en 25/26', JSON.stringify(camps30), JSON.stringify(['25/26']));
  assert('C2-1 s0: 1/7 ya es 26/27', JSON.stringify(camps01), JSON.stringify(['25/26','26/27']));

  // Suma de días por campaña == días totales del período
  const desde = '2026-04-15', hasta = '2028-05-20';
  const campsPeriodo = mgCampaniasDePeriodo(desde, hasta);
  const sumaDias = campsPeriodo.reduce((s, c) => s + mgDiasEnCampania(desde, hasta, c), 0);
  const d0 = new Date(desde+'T12:00:00'), d1 = new Date(hasta+'T12:00:00');
  // mgDiasEnCampania usa intervalo semiabierto; para el total usamos la misma lógica
  const totalDias = Math.round((d1 - d0) / 86400000);
  assert('C2-1 s0: suma días por campaña == total días período', sumaDias >= totalDias && sumaDias <= totalDias + 1, true);
}

// ── C2-1 Sección 1: Plurianual, implantación, mgLineaImplantacion ─────────────
console.log('\n── C2-1 s1: implantación plurianual ──');
{
  const {
    mgTrabajosImplantacion, mgCostoTotalImplantacion, mgCostoImplantacionPorCampania,
    mgLineaImplantacion, mgCalcularLineasCiclo,
  } = require('../js/agricultura/margenes_calc.js');

  // Test 1: 4 campañas, costo implantación 4.000.000 → 1.000.000 por campaña
  function cuota(campania) {
    return mgCostoImplantacionPorCampania({
      campania,
      campania_implantacion: '26/27',
      vida_util_campanias: 4,
      costoTotalImpl: 4000000,
      implantacion_manual_ars: 0,
      antesde2627: false,
    });
  }
  assert('C2-1 s1: 26/27 cuota 1M', cuota('26/27').cuota, 1000000);
  assert('C2-1 s1: 27/28 cuota 1M', cuota('27/28').cuota, 1000000);
  assert('C2-1 s1: 28/29 cuota 1M', cuota('28/29').cuota, 1000000);
  assert('C2-1 s1: 29/30 cuota 1M', cuota('29/30').cuota, 1000000);
  assert('C2-1 s1: 30/31 no tiene cuota', cuota('30/31').sinLinea, true);
  assert('C2-1 s1: 25/26 no tiene cuota', cuota('25/26').sinLinea, true);
  assert('C2-1 s1: 30/31 cuota = 0', cuota('30/31').cuota, 0);

  // Test 2: trabajos de mantenimiento (enrollado, corte, rastrillado) no se prorratean
  const trabsImpl = [
    { id:'t1', tipo_labor:'siembra',    campania:'26/27', hectareas:12, fecha:'2026-11-04', trabajo_maquinaria:[], trabajo_insumos:[], trabajo_contratista:[] },
    { id:'t2', tipo_labor:'enrollado',  campania:'26/27', hectareas:12, fecha:'2026-12-01', trabajo_maquinaria:[], trabajo_insumos:[], trabajo_contratista:[] },
    { id:'t3', tipo_labor:'corte',      campania:'26/27', hectareas:12, fecha:'2026-11-20', trabajo_maquinaria:[], trabajo_insumos:[], trabajo_contratista:[] },
    { id:'t4', tipo_labor:'rastrillado',campania:'26/27', hectareas:12, fecha:'2026-11-25', trabajo_maquinaria:[], trabajo_insumos:[], trabajo_contratista:[] },
    { id:'t5', tipo_labor:'fertilizacion',campania:'27/28',hectareas:12,fecha:'2027-09-01', trabajo_maquinaria:[], trabajo_insumos:[], trabajo_contratista:[] },
  ];
  const impl = mgTrabajosImplantacion(trabsImpl, '26/27');
  assert('C2-1 s1: solo siembra en impl (enrollado/corte/rastrillado excluidos)', impl.length, 1);
  assert('C2-1 s1: siembra incluida en impl', impl[0].tipo_labor, 'siembra');

  // Test 3: trabajos de mantenimiento de 27/28 no aparecen en implantación
  const trab2728 = mgTrabajosImplantacion(trabsImpl.filter(t=>t.campania==='27/28'), '26/27');
  assert('C2-1 s1: trabajos 27/28 no en implantación', trab2728.length, 0);

  // Test 4: tipos excluidos en campaña implantación no se prorratean (van enteros en su campaña)
  // Verificado en test 2: enrollado/corte/rastrillado no están en mgTrabajosImplantacion

  // Test 5: implantación anterior a 26/27 sin trabajos → sin línea, sin Incompleto
  const lineaAnterior = mgLineaImplantacion({
    campania: '26/27',
    campania_implantacion: '25/26',
    vida_util_campanias: 4,
    costoTotalImpl: 0,
    implantacion_manual_ars: null,
    antesde2627: true,
    tcUsd: null,
  });
  assert('C2-1 s1: anterior 26/27 sin trabajos → no null (aviso)', lineaAnterior !== null, true);
  assert('C2-1 s1: anterior 26/27 → monto_ars 0', lineaAnterior.monto_ars, 0);
  assert('C2-1 s1: anterior 26/27 → _aviso_implicito', lineaAnterior._aviso_implicito, true);

  // Test 5b: anterior 26/27 con implantacion_manual_ars → se reparte
  const lineaManual = mgLineaImplantacion({
    campania: '25/26',
    campania_implantacion: '25/26',
    vida_util_campanias: 4,
    costoTotalImpl: 0,
    implantacion_manual_ars: 2000000,
    antesde2627: true,
    tcUsd: null,
  });
  assert('C2-1 s1: anterior 26/27 con manual → cuota 500k', lineaManual && lineaManual.monto_ars, 500000);

  // Test 6: mgRedistribuirImplantacion al cerrar en 2 campañas → 2.000.000 por campaña
  const { mgRedistribuirImplantacion } = require('../js/agricultura/margenes_calc.js');
  assert('C2-1 s1: redistribuir 4M en 2 campañas → 2M', mgRedistribuirImplantacion(4000000, 2), 2000000);

  // Test 7: pastura permanente (vida_util_campanias = null) → no hay línea
  const lineaPermanente = mgLineaImplantacion({
    campania: '26/27',
    campania_implantacion: '26/27',
    vida_util_campanias: null,
    costoTotalImpl: 1000000,
    implantacion_manual_ars: 0,
    antesde2627: false,
    tcUsd: null,
  });
  assert('C2-1 s1: permanente → null', lineaPermanente, null);

  // Test 8: resumen de campaña usa solo la fila de la campaña elegida (via mgArmarReporteCampania)
  // Un ciclo plurianual aporta una sola fila al resumen de campaña
  const { mgArmarReporteCampania } = require('../js/agricultura/margenes_calc.js');
  const dataCamp = [
    // misma campaña 26/27, mismo ciclo → una sola fila
    { ciclo:{id:'C1',cultivo:'Alfalfa',campania:'26/27',hectareas:12},
      lote:{lote:'3'}, campo:'Azcona', ha:12,
      vals:{ingreso:500000,costo:200000,margen:300000,ingresoUsd:null,costoUsd:null,margenUsd:null,
            incompleto:false,nEstimados:0,nIngresosEst:0,nAlquilerEst:0,origen:'calculado'} },
  ];
  const rptCamp = mgArmarReporteCampania(dataCamp, { campania:'26/27', moneda:'ARS', tc:1000 });
  assert('C2-1 s1: resumen campaña tiene 1 fila', rptCamp.lineasCiclos.length, 1);
  assert('C2-1 s1: resumen campaña fila es la campaña elegida', rptCamp.lineasCiclos[0].campania, '26/27');
}

// META: ninguna function mg... dentro del bloque if (typeof module...)
console.log('\n── META: funciones no atrapadas en bloque Node ──');
{
  const fs = require('fs');
  const src = fs.readFileSync(require('path').join(__dirname, '../js/agricultura/margenes_calc.js'), 'utf8');
  const guardIdx = src.indexOf("if (typeof module !== 'undefined')");
  assert('META: bloque guard existe', guardIdx > -1, true);
  const afterGuard = src.slice(guardIdx);
  // Debe contener solo module.exports y el cierre }, ninguna declaración function mg
  const fnInGuard = afterGuard.match(/^function mg/m);
  assert('META: ninguna function mg dentro del bloque guard', fnInGuard, null);
}

// ── C2-1b: integración mgLineaImplantacion + mgCalcularLineasCiclo ─────────────
{
  console.log('\n── C2-1b: integración plurianual ──');
  const {
    mgTrabajosImplantacion, mgCostoTotalImplantacion,
    mgCostoImplantacionPorCampania, mgLineaImplantacion,
  } = require('../js/agricultura/margenes_calc.js');

  // Escenario: alfalfa implantada en 26/27, vida_util=4, 100ha,
  // implantacion_manual_ars=4_000_000 (sin labores registradas de implantación todavía)

  const cicloAlf = {
    id: 'calf1', lote_id: 'L1', cultivo: 'alfalfa', campania: '26/27',
    hectareas: 100, plurianual: true, vida_util_campanias: 4,
    campania_implantacion: '26/27', implantacion_manual_ars: 4_000_000,
    fecha_inicio: '2026-09-01', fecha_fin: null,
  };

  const tarifas = [{ tipo: 'Siembra', tarifa_ha: 10000 }, { tipo: 'Corte', tarifa_ha: 5000 }];

  // Contratista helper: genera trabajo con contratista (genera línea de costo)
  const conCont = (id, campania, tipo, costo) => ({
    id, lote_id: 'L1', cultivo: 'alfalfa', campania,
    tipo_labor: tipo, hectareas: 100, fecha: campania >= '27' ? '2027-11-01' : '2026-12-01',
    trabajo_maquinaria: [],
    trabajo_contratista: [{ costo, partes: { nombre: 'Cont SA' } }],
    trabajo_insumos: [],
  });
  // Trabajos: siembra en 26/27 (implantación), corte en 26/27 (mantenimiento), corte en 27/28
  const trabajos = [
    conCont('t1', '26/27', 'siembra', 500000),
    conCont('t2', '26/27', 'corte', 80000),
    conCont('t3', '27/28', 'corte', 90000),
  ];

  // mgTrabajosImplantacion: solo t1 (siembra), excluye t2 (corte=mantenimiento)
  const impl = mgTrabajosImplantacion(trabajos, '26/27');
  assert('C2-1b: trabajosImpl contiene siembra', impl.map(t => t.id), ['t1']);
  assert('C2-1b: trabajosImpl excluye corte', impl.some(t => t.id === 't2'), false);

  // mgLineaImplantacion campaña 26/27: cuota = 4_000_000/4 = 1_000_000
  const linea2627 = mgLineaImplantacion({
    campania: '26/27', campania_implantacion: '26/27',
    vida_util_campanias: 4, costoTotalImpl: 0,
    implantacion_manual_ars: 4_000_000, antesde2627: false, tcUsd: 1000,
  });
  assert('C2-1b: línea impl 26/27 concepto', linea2627 && linea2627.concepto, 'Implantación (1/4)');
  assertCerca('C2-1b: línea impl 26/27 monto', linea2627.monto_ars, 1_000_000, 1);

  // mgLineaImplantacion campaña 27/28: misma cuota
  const linea2728 = mgLineaImplantacion({
    campania: '27/28', campania_implantacion: '26/27',
    vida_util_campanias: 4, costoTotalImpl: 0,
    implantacion_manual_ars: 4_000_000, antesde2627: false, tcUsd: 1000,
  });
  assertCerca('C2-1b: línea impl 27/28 monto', linea2728.monto_ars, 1_000_000, 1);

  // mgLineaImplantacion campaña 30/31 (fuera de vida útil): sinLinea → null
  const lineaFuera = mgLineaImplantacion({
    campania: '30/31', campania_implantacion: '26/27',
    vida_util_campanias: 4, costoTotalImpl: 0,
    implantacion_manual_ars: 4_000_000, antesde2627: false, tcUsd: 1000,
  });
  assert('C2-1b: línea impl fuera de vida null', lineaFuera, null);

  // mgCalcularLineasCiclo 26/27: trabajos de 26/27 sin los de implantación
  // (en la ficha los trabajosImpl se excluyen antes de llamar a mgCalcularLineasCiclo)
  const implIds = new Set(mgTrabajosImplantacion(trabajos, '26/27').map(t => t.id));
  const trabajos2627SinImpl = trabajos.filter(
    t => mgNormalizarCampania(t.campania) === '26/27' && !implIds.has(t.id)
  );
  const { lineas: lineas2627 } = mgCalcularLineasCiclo(
    { ...cicloAlf, campania: '26/27' },
    trabajos2627SinImpl, [], [], tarifas,
    { tcUsd: 1000, modoAlquiler: 'manual' }
  );
  // Solo debería tener el corte (t2), no la siembra
  const tiposLineas2627 = lineas2627.filter(l => l.tipo === 'costo').map(l => l.concepto);
  assert('C2-1b: 26/27 no tiene Siembra en líneas normales',
    tiposLineas2627.some(c => c.toLowerCase().includes('siembra')), false);
  assert('C2-1b: 26/27 tiene el corte (t2)', tiposLineas2627.length >= 1, true);

  // mgCalcularLineasCiclo 27/28: solo el corte de 27/28, NO trabajos de 26/27
  const trabajos2728 = trabajos.filter(
    t => mgNormalizarCampania(t.campania) === '27/28'
  );
  const { lineas: lineas2728 } = mgCalcularLineasCiclo(
    { ...cicloAlf, campania: '27/28' },
    trabajos2728, [], [], tarifas,
    { tcUsd: 1000, modoAlquiler: 'manual' }
  );
  const costos2728 = lineas2728.filter(l => l.tipo === 'costo');
  assert('C2-1b: 27/28 tiene exactamente 1 línea de costo (t3)', costos2728.length, 1);
  assertCerca('C2-1b: 27/28 monto = costo del corte', costos2728[0]?.monto_ars, 90000, 1);
}

// ── C2-1c Fix 1: mgOcupacionEnCampania ────────────────────────────────────────
{
  console.log('\n── C2-1c Fix 1: mgOcupacionEnCampania ──');

  // Ocupación larga: cubre 26/27, 27/28, 28/29 completas + un tramo de 29/30
  const ocupL = { desde: '2026-10-30', hasta: '2029-09-15' };

  // (a) campaña intermedia cubierta en su totalidad por la ocupación
  const r2728 = mgOcupacionEnCampania(ocupL, '27/28');
  assert('Fix1(a): desde = inicio campaña 27/28', r2728.desde, '2027-07-01');
  assert('Fix1(a): hasta = fin campaña 27/28',    r2728.hasta, '2028-06-30');

  // (b) primera campaña: desde la ocupación hasta el 30/6
  const ocup2 = { desde: '2026-10-30', hasta: '2028-01-31' };
  const r2627 = mgOcupacionEnCampania(ocup2, '26/27');
  assert('Fix1(b): desde = ocup.desde para 26/27', r2627.desde, '2026-10-30');
  assert('Fix1(b): hasta = fin campaña 26/27',     r2627.hasta, '2027-06-30');

  // (c) última campaña: desde el 1/7, hasta la ocupación
  const r2829 = mgOcupacionEnCampania(ocupL, '29/30');
  assert('Fix1(c): desde = inicio campaña 29/30', r2829.desde, '2029-07-01');
  assert('Fix1(c): hasta = ocup.hasta para 29/30', r2829.hasta, '2029-09-15');

  // (d) campaña que no toca el período: devuelve null
  const rFuera = mgOcupacionEnCampania(ocup2, '28/29');
  assert('Fix1(d): campaña posterior a ocup = null', rFuera, null);

  // (e) suma de días por campaña ≈ días totales (tolerancia de ±n_fronteras por rounding de borders)
  const diasTotal = mgDuracionDias(ocupL.desde, ocupL.hasta);
  const camps3 = mgCampaniasDePeriodo(ocupL.desde, ocupL.hasta);
  const diasSuma = camps3.reduce((s, c) => {
    const r = mgOcupacionEnCampania(ocupL, c);
    return r ? s + mgDuracionDias(r.desde, r.hasta) : s;
  }, 0);
  const tol = camps3.length;
  assert('Fix1(e): suma de días por campaña dentro de rango esperado',
    Math.abs(diasSuma - diasTotal) <= tol, true);

  // (f) alquiler plurianual sin faltantes: solo alq de 27/28, ocupacion recortada a 27/28
  const alq2728Solo = { '27/28': { totalArs: 365000, hectareasBase: 100, estimado: false } };
  const ocupRec2728 = mgOcupacionEnCampania(ocupL, '27/28');
  const r = mgCostoAlquilerCiclo(alq2728Solo, ocupRec2728, 100);
  assert('Fix1(f): sin faltante cuando solo hay datos de 27/28',
    r.detalle.some(d => d.faltante), false);
  assert('Fix1(f): 1 tramo en detalle', r.detalle.length, 1);
}

// ── C2-1c Fix 2: _mgCampaniasFicha sin slice ──────────────────────────────────
{
  console.log('\n── C2-1c Fix 2: campañas fuera de vida útil ──');
  // campania_implantacion 22/23, vida_util=4 → vida útil hasta 25/26
  // La lista debe incluir 26/27 (campaña 5), no recortar
  const mgCampaniasDePer = mgCampaniasDePeriodo;

  // Simular: desde campania_implantacion 22/23 hasta _mgCampSel 26/27
  const ini = '22/23', fin = '26/27';
  const camps = mgCampaniasDePer(mgInicioTemporada(ini), mgFinTemporada(fin));
  assert('Fix2: 26/27 está en la lista aunque vida_util=4',
    camps.includes('26/27'), true);
  assert('Fix2: total de campañas de 22/23 a 26/27 = 5', camps.length, 5);

  // Línea de implantación para 26/27 con vida_util=4 y impl 22/23 → sinLinea (fuera de rango)
  const { mgLineaImplantacion: mLI2 } = require('../js/agricultura/margenes_calc.js');
  const lineaFuera = mLI2({
    campania: '26/27', campania_implantacion: '22/23',
    vida_util_campanias: 4, costoTotalImpl: 1000000,
    implantacion_manual_ars: null, antesde2627: false, tcUsd: 1000,
  });
  assert('Fix2: 26/27 con impl 22/23 y vida=4 → sin línea (null)', lineaFuera, null);

  // Filtro >= 26/27: impl 25/26, vida_util 4, actual 26/27 → lista es solo ['26/27']
  // Simulamos la lógica de _mgCampaniasFicha pura (sin estado UI)
  const { mgCampaniasDePeriodo: mCDP, mgInicioTemporada: mIT3, mgFinTemporada: mFT3 } = require('../js/agricultura/margenes_calc.js');
  const iniF = '25/26', finF = '26/27';
  let campsF = mCDP(mIT3(iniF), mFT3(finF));
  if (!campsF.length) campsF = [iniF];
  campsF = campsF.filter(c => c >= '26/27');
  if (!campsF.length) campsF = ['26/27'];
  assert('Fix2: impl 25/26 → lista filtrada = [26/27]', JSON.stringify(campsF), JSON.stringify(['26/27']));

  // Impl 24/25, vida_util 4, actual 27/28 → lista es ['26/27', '27/28']
  const iniG = '24/25', finG = '27/28';
  let campsG = mCDP(mIT3(iniG), mFT3(finG));
  if (!campsG.length) campsG = [iniG];
  campsG = campsG.filter(c => c >= '26/27');
  if (!campsG.length) campsG = ['26/27'];
  assert('Fix2: impl 24/25, actual 27/28 → lista = [26/27, 27/28]', JSON.stringify(campsG), JSON.stringify(['26/27', '27/28']));
}

// ── C2-1d: rubro implantacion visible, aviso no suma ni marca incompleto ───────
{
  console.log('\n── C2-1d: implantacion en secciones, aviso sin incompleto ──');
  const { mgArmarReporteCiclo, mgLineaImplantacion, mgCalcularMargen } = require('../js/agricultura/margenes_calc.js');

  const cicloAlf = {
    id: 'alf1', lote_id: 'l1', cultivo: 'alfalfa',
    campania: '26/27', campania_implantacion: '26/27',
    vida_util_campanias: 4, hectareas: 100,
    plurianual: true, implantacion_manual_ars: 4000000,
  };

  // Línea de implantación real: cuota = 4.000.000 / 4 = 1.000.000
  const lineaImpl = mgLineaImplantacion({
    campania: '26/27', campania_implantacion: '26/27',
    vida_util_campanias: 4, costoTotalImpl: 0,
    implantacion_manual_ars: 4000000, antesde2627: false, tcUsd: 1000,
  });
  assert('C2-1d: lineaImpl concepto tiene Implantación', (lineaImpl.concepto||'').includes('Implantación'), true);
  assert('C2-1d: lineaImpl monto_ars = 1.000.000', lineaImpl.monto_ars, 1000000);
  assert('C2-1d: lineaImpl rubro = implantacion', lineaImpl.rubro, 'implantacion');

  // Aviso (impl anterior a 26/27)
  const lineaAviso = mgLineaImplantacion({
    campania: '26/27', campania_implantacion: '25/26',
    vida_util_campanias: 4, costoTotalImpl: 0,
    implantacion_manual_ars: null, antesde2627: true, tcUsd: 1000,
  });
  assert('C2-1d: aviso _aviso_implicito = true', lineaAviso && lineaAviso._aviso_implicito, true);
  assert('C2-1d: aviso monto_ars = 0 (no suma)', lineaAviso && lineaAviso.monto_ars, 0);

  // mgCalcularMargen: aviso no marca incompleto
  const lineasConAviso = [
    { tipo: 'ingreso', monto_ars: 500000, excluida: false, _aviso_implicito: false },
    { tipo: 'costo',   monto_ars: null,   excluida: false, _aviso_implicito: true },
  ];
  const r1 = mgCalcularMargen(lineasConAviso, 100);
  assert('C2-1d: aviso no marca incompleto', r1.incompleto, false);
  assert('C2-1d: aviso no suma al costo', r1.costo, 0);

  // mgArmarReporteCiclo: sección implantacion presente; suma == totalCostoArs
  const lineasRpt = [
    { id_ref: 'i1', tipo: 'ingreso', rubro: 'granos',       monto_ars: 500000, monto_usd: 500, origen: 'calculado', excluida: false },
    { id_ref: 'l1', tipo: 'costo',   rubro: 'labores',       monto_ars: 100000, monto_usd: 100, origen: 'calculado', excluida: false },
    { ...lineaImpl,  excluida: false },
  ];
  const rpt1 = mgArmarReporteCiclo(cicloAlf, lineasRpt, { ha: 100, tc: 1000, moneda: 'ARS', campo: 'El Paraíso', lote: '3', estado: 'Estimado', kgCosecha: 0 });
  const secImpl = rpt1.secciones.find(s => s.id === 'implantacion');
  assert('C2-1d: sección implantacion presente en rpt', !!secImpl, true);
  assert('C2-1d: secImpl subtotalArs = 1.000.000', secImpl && secImpl.subtotalArs, 1000000);
  const sumSecs = rpt1.secciones.filter(s => s.tipo === 'costo').reduce((s, x) => s + (x.subtotalArs || 0), 0);
  assert('C2-1d: suma subtotales costo == totalCostoArs', sumSecs, rpt1.totales.totalCostoArs);
  assert('C2-1d: totalCostoArs = labores + impl = 1.100.000', rpt1.totales.totalCostoArs, 1100000);

  // Con aviso solo (impl antes 26/27): sección implantacion con 1 línea aviso; no marca incompleto
  const lineasAviso = [
    { id_ref: 'i1', tipo: 'ingreso', rubro: 'granos', monto_ars: 500000, monto_usd: 500, origen: 'calculado', excluida: false },
    { ...lineaAviso, excluida: false },
  ];
  const rpt2 = mgArmarReporteCiclo(cicloAlf, lineasAviso, { ha: 100, tc: 1000, moneda: 'ARS', campo: 'El Paraíso', lote: '3', estado: 'Estimado', kgCosecha: 0 });
  assert('C2-1d: aviso en sección implantacion', rpt2.secciones.some(s => s.id === 'implantacion'), true);
  assert('C2-1d: aviso no marca rpt incompleto', rpt2.totales.incompleto, false);
  const secAviso = rpt2.secciones.find(s => s.id === 'implantacion');
  assert('C2-1d: secAviso subtotalArs = 0 (aviso sin monto)', secAviso && secAviso.subtotalArs, 0);
}

// ══════════════════════════════════════════════════════════════════════════════
// C2-2: Rollos y pastaje
// ══════════════════════════════════════════════════════════════════════════════
{
  const { mgRollosHechos, mgLineasRollos, mgLineaPastaje } =
    require('../js/agricultura/margenes_calc.js');

  // ── mgRollosHechos ──────────────────────────────────────────────────────────
  console.log('\n── C2-2: mgRollosHechos ──');
  {
    const trabajos = [
      { tipo_labor: 'enrollado', cantidad_rollos: 40, fecha: '2027-11-01', id: 'w1' },
      { tipo_labor: 'enrollado', cantidad_rollos: 60, fecha: '2027-11-15', id: 'w2' },
      { tipo_labor: 'corte',     cantidad_rollos: 10, fecha: '2027-11-02', id: 'w3' },
      { tipo_labor: 'enrollado', cantidad_rollos: 0,  fecha: '2027-11-20', id: 'w4' },
    ];
    const hechos = mgRollosHechos(trabajos);
    assert('C2-2: hechos solo enrollado con rollos > 0', hechos.length, 2);
    assert('C2-2: hechos[0].cantidad = 40', hechos[0].cantidad, 40);
    assert('C2-2: hechos[1].cantidad = 60', hechos[1].cantidad, 60);
    assert('C2-2: hechos vacío sin trabajos', mgRollosHechos([]).length, 0);
    assert('C2-2: hechos null => vacío', mgRollosHechos(null).length, 0);
  }

  // ── mgLineasRollos ──────────────────────────────────────────────────────────
  console.log('\n── C2-2: mgLineasRollos ──');
  {
    const TC = 1500;
    // 100 hechos, 40 vendidos a US$30, 60 consumo propio ref US$22
    const hechosArr = [
      { fecha: '2027-11-01', cantidad: 40 },
      { fecha: '2027-11-15', cantidad: 60 },
    ];
    const ventas = [
      { cantidad: 40, precio: 30, moneda: 'USD', comprador: 'Alguien', nota: null },
    ];
    const precioRefUsd = 22;
    const lineas = mgLineasRollos({ hechosArr, ventas, precioRefUsd, tcUsd: TC });
    // Debe haber 2 líneas: vendidos + consumo propio
    assert('C2-2: 2 líneas (vendidos + consumo)', lineas.length, 2);

    const lVend = lineas.find(l => l.id_ref === 'rollos_vendidos');
    const lCons = lineas.find(l => l.rubro === 'rollos_consumo');

    // Vendidos: 40 × US$30 = US$1200; ARS = 1200 × 1500 = 1,800,000
    assert('C2-2: vendidos monto_usd = 1200', lVend.monto_usd, 1200);
    assert('C2-2: vendidos monto_ars = 1800000', lVend.monto_ars, 1800000);
    assert('C2-2: vendidos cantidad = 40', lVend.cantidad, 40);

    // Consumo propio: 60 × US$22 = US$1320; ARS = 1320 × 1500 = 1,980,000
    assert('C2-2: consumo monto_usd = 1320', lCons.monto_usd, 1320);
    assert('C2-2: consumo monto_ars = 1980000', lCons.monto_ars, 1980000);
    assert('C2-2: consumo es_estimado', lCons.es_estimado, true);
    assert('C2-2: consumo tipo ingreso', lCons.tipo, 'ingreso');

    // Total en USD: 1200 + 1320 = 2520 USD
    const totalUsd = lineas.filter(l => l.monto_usd != null).reduce((s,l) => s + l.monto_usd, 0);
    assert('C2-2: total USD = 2520', totalUsd, 2520);

    // Sin precio de referencia → faltante
    const lineasSinRef = mgLineasRollos({ hechosArr, ventas, precioRefUsd: null, tcUsd: TC });
    const lConsSinRef = lineasSinRef.find(l => l.rubro === 'rollos_consumo');
    assert('C2-2: sin ref → faltante=true', lConsSinRef.faltante, true);
    assert('C2-2: sin ref → monto_ars=null', lConsSinRef.monto_ars, null);

    // Sin hechos → sin líneas
    const lineasSinHechos = mgLineasRollos({ hechosArr: [], ventas: [], precioRefUsd, tcUsd: TC });
    assert('C2-2: sin hechos → 0 líneas', lineasSinHechos.length, 0);

    // Vendidos en ARS
    const ventasArs = [{ cantidad: 10, precio: 30000, moneda: 'ARS', nota: null }];
    const hArr2 = [{ cantidad: 10 }];
    const lineasArs = mgLineasRollos({ hechosArr: hArr2, ventas: ventasArs, precioRefUsd: null, tcUsd: TC });
    const lVArs = lineasArs.find(l => l.id_ref === 'rollos_vendidos');
    // 10 × 30000 ARS = 300000 ARS; USD = 300000/1500 = 200
    assert('C2-2: venta ARS monto_ars = 300000', lVArs.monto_ars, 300000);
    assert('C2-2: venta ARS monto_usd = 200', lVArs.monto_usd, 200);

    // Defecto 1 — venta sin precio → faltante=true, monto_ars=null, no suma
    console.log('\n── C2-2b: venta sin precio ──');
    const hArr3 = [{ cantidad: 106 }];
    const ventasSinPrecio = [
      { cantidad: 40, precio: null, moneda: 'USD', nota: null },
    ];
    const lineasSP = mgLineasRollos({ hechosArr: hArr3, ventas: ventasSinPrecio, precioRefUsd: null, tcUsd: TC });
    const lSinP = lineasSP.find(l => l.id_ref === 'rollos_vendidos_sin_precio');
    assert('C2-2b: venta sin precio → faltante', lSinP != null && lSinP.faltante === true, true);
    assert('C2-2b: venta sin precio → monto_ars null', lSinP.monto_ars, null);
    // No debe haber línea rollos_vendidos (con precio)
    assert('C2-2b: sin venta con precio → no línea vendidos', lineasSP.find(l => l.id_ref === 'rollos_vendidos'), undefined);

    // Defecto 1 — mezcla precio/sin precio
    const ventasMix = [
      { cantidad: 20, precio: 30, moneda: 'USD', nota: null },   // con precio
      { cantidad: 10, precio: null, moneda: 'USD', nota: null }, // sin precio
    ];
    const hArr4 = [{ cantidad: 100 }];
    const lineasMix = mgLineasRollos({ hechosArr: hArr4, ventas: ventasMix, precioRefUsd: 22, tcUsd: TC });
    const lVendMix = lineasMix.find(l => l.id_ref === 'rollos_vendidos');
    const lSPMix   = lineasMix.find(l => l.id_ref === 'rollos_vendidos_sin_precio');
    assert('C2-2b: mix → línea vendidos con precio (20)', lVendMix != null, true);
    assert('C2-2b: mix → línea sin precio (10)', lSPMix != null && lSPMix.faltante, true);
    // 100 hechos - 30 vendidos = 70 consumo
    const lConsMix = lineasMix.find(l => l.rubro === 'rollos_consumo');
    assert('C2-2b: mix → consumo = 70', lConsMix.cantidad, 70);

    // Defecto 2 — aviso vendidos > hechos visible (_aviso_implicito)
    console.log('\n── C2-2b: aviso exceso ──');
    const hArr5 = [{ cantidad: 10 }];
    const ventasExceso = [{ cantidad: 20, precio: 30, moneda: 'USD', nota: null }];
    const lineasExceso = mgLineasRollos({ hechosArr: hArr5, ventas: ventasExceso, precioRefUsd: null, tcUsd: TC });
    const lAviso = lineasExceso.find(l => l.id_ref === 'rollos_aviso_exceso');
    assert('C2-2b: aviso exceso visible (_aviso_implicito)', lAviso != null && lAviso._aviso_implicito, true);
    assert('C2-2b: aviso exceso monto_ars = 0 (no suma)', lAviso.monto_ars, 0);
    assert('C2-2b: aviso exceso excluida=false', lAviso.excluida, false);

    // Defecto 2 — aviso vendidos > 0, hechos == 0
    const lineasSinH = mgLineasRollos({ hechosArr: [], ventas: [{ cantidad: 5, precio: 30, moneda: 'USD' }], precioRefUsd: null, tcUsd: TC });
    const lAvisoSinH = lineasSinH.find(l => l.id_ref === 'rollos_aviso_sin_hechos');
    assert('C2-2b: aviso sin hechos visible', lAvisoSinH != null && lAvisoSinH._aviso_implicito, true);
  }

  // ── mgLineaPastaje ──────────────────────────────────────────────────────────
  console.log('\n── C2-2: mgLineaPastaje ──');
  {
    const TC = 1500;
    const contrato = { id: 'cob1', nombre: 'Pastaje Lote Norte', sentido: 'cobra', hectareas: null };
    const cuotas = [
      { contrato_id: 'cob1', campania: '27/28', total: 1200000, neto: 1200000, indice: 1.1 },
      { contrato_id: 'cob1', campania: '27/28', total:  800000, neto:  800000, indice: 1.2 },
    ];
    // 1200000 + 800000 = 2000000 ARS total; 2 lotes 12+19 = 31ha vinculados
    // Lote A (12ha): pct = 12/31 → 2000000 * 12/31 ≈ 774193.5
    const lineaA = mgLineaPastaje({ contrato, cuotas, campania: '27/28', haLote: 12, haTotalVinculada: 31, tcUsd: TC });
    assert('C2-2: pastaje not null', lineaA !== null, true);
    assert('C2-2: pastaje tipo=ingreso', lineaA.tipo, 'ingreso');
    assert('C2-2: pastaje rubro=pastaje', lineaA.rubro, 'pastaje');
    assertCerca('C2-2: pastaje lote 12ha/31ha ≈ 774193', lineaA.monto_ars, 2000000 * 12/31, 1);
    // Lote B (19ha): pct = 19/31 → 2000000 * 19/31 ≈ 1225806.5
    const lineaB = mgLineaPastaje({ contrato, cuotas, campania: '27/28', haLote: 19, haTotalVinculada: 31, tcUsd: TC });
    assertCerca('C2-2: pastaje lote 19ha/31ha ≈ 1225807', lineaB.monto_ars, 2000000 * 19/31, 1);
    // La suma de ambos lotes == total de cuotas
    assertCerca('C2-2: pastaje suma lotes == total cuotas', lineaA.monto_ars + lineaB.monto_ars, 2000000, 1);
    assert('C2-2: pastaje es_estimado=false (tiene totales)', lineaA.es_estimado, false);

    // Sin haTotalVinculada → haLote como 100% (caso 1 lote)
    const lineaUnico = mgLineaPastaje({ contrato, cuotas, campania: '27/28', haLote: 50, haTotalVinculada: null, tcUsd: TC });
    assert('C2-2: pastaje sin haTotalVinculada → 100% (2000000)', lineaUnico.monto_ars, 2000000);

    // Otra campaña → null
    const lineaOtraCamp = mgLineaPastaje({ contrato, cuotas, campania: '26/27', haLote: 100, tcUsd: TC });
    assert('C2-2: pastaje otra campaña → null', lineaOtraCamp, null);

    // Sin cuotas → null
    const lineaSinCuotas = mgLineaPastaje({ contrato, cuotas: [], campania: '27/28', haLote: 100, tcUsd: TC });
    assert('C2-2: pastaje sin cuotas → null', lineaSinCuotas, null);

    // Defecto 3b — cuotas sin total pero con kg → estimar con índice
    console.log('\n── C2-2b: pastaje cuotas sin total ──');
    const INDICE = 850;
    const cuotasMix5 = [
      { contrato_id: 'cob1', campania: '27/28', total: 500000, indice: 1.1, kg: null },   // con total
      { contrato_id: 'cob1', campania: '27/28', total: 400000, indice: 1.2, kg: null },   // con total
      { contrato_id: 'cob1', campania: '27/28', total: null,   indice: null, kg: 1000 }, // sin total, kg
      { contrato_id: 'cob1', campania: '27/28', total: null,   indice: null, kg: 1200 }, // sin total, kg
      { contrato_id: 'cob1', campania: '27/28', total: null,   indice: null, kg:  800 }, // sin total, kg
    ];
    const indices = [
      { mes: '2027-11', promedio: INDICE },
      { mes: '2027-10', promedio: 800 },
    ];
    // 500000 + 400000 + (1000+1200+800)*850 = 900000 + 3000*850 = 900000 + 2550000 = 3450000
    const lineaEstimada = mgLineaPastaje({ contrato, cuotas: cuotasMix5, campania: '27/28', haLote: 100, haTotalVinculada: null, indices, tcUsd: TC });
    assert('C2-2b: pastaje con cuotas estimadas not null', lineaEstimada !== null, true);
    assert('C2-2b: pastaje cuotas estimadas → es_estimado=true', lineaEstimada.es_estimado, true);
    assertCerca('C2-2b: pastaje cuotas estimadas monto', lineaEstimada.monto_ars, 3450000, 1);

    // Cuotas sin total y sin kg → faltante
    const cuotasSinKg = [{ contrato_id: 'cob1', campania: '27/28', total: null, indice: null, kg: null }];
    const lineaFaltante = mgLineaPastaje({ contrato, cuotas: cuotasSinKg, campania: '27/28', haLote: 100, haTotalVinculada: null, indices, tcUsd: TC });
    assert('C2-2b: pastaje sin kg → faltante', lineaFaltante != null && lineaFaltante.faltante === true, true);
    assert('C2-2b: pastaje sin kg → monto_ars null', lineaFaltante.monto_ars, null);
  }

  // ── mgArmarReporteCiclo con rollos y pastaje ────────────────────────────────
  console.log('\n── C2-2: mgArmarReporteCiclo con rollos ──');
  {
    const { mgArmarReporteCiclo } = require('../js/agricultura/margenes_calc.js');
    const TC = 1500;
    // Línea de ingreso grano (simple)
    const lGrano = { id_ref: 'g1', tipo: 'ingreso', rubro: 'soja', concepto: 'Soja', monto_ars: 3000000, monto_usd: 2000, origen: 'calculado', es_estimado: false, ajustada: false, excluida: false };
    const lVend = { id_ref: 'rollos_vendidos', tipo: 'ingreso', rubro: 'rollos_vendidos', concepto: 'Rollos vendidos (40)', cantidad: 40, monto_ars: 1800000, monto_usd: 1200, origen: 'calculado', es_estimado: false, ajustada: false, excluida: false };
    const lCons = { id_ref: 'rollos_consumo', tipo: 'ingreso', rubro: 'rollos_consumo', concepto: 'Rollos consumo propio (60)', cantidad: 60, monto_ars: 1980000, monto_usd: 1320, origen: 'calculado', es_estimado: true, ajustada: false, excluida: false };
    const lPast = { id_ref: 'pastaje_cob1', tipo: 'ingreso', rubro: 'pastaje', concepto: 'Pastaje — Lote Norte', monto_ars: 1000000, monto_usd: 667, origen: 'calculado', es_estimado: false, ajustada: false, excluida: false };
    const lCosto = { id_ref: 'c1', tipo: 'costo', rubro: 'insumo_semilla', concepto: 'Semilla', monto_ars: 500000, monto_usd: 333, origen: 'calculado', es_estimado: false, ajustada: false, excluida: false };

    const ciclo = { campania: '27/28', cultivo: 'alfalfa', hectareas: 50 };
    const rpt = mgArmarReporteCiclo(ciclo, [lGrano, lVend, lCons, lPast, lCosto], { tc: TC });

    const secRollos = rpt.secciones.find(s => s.id === 'rollos');
    const secPastaje = rpt.secciones.find(s => s.id === 'pastaje');
    const secIngresos = rpt.secciones.find(s => s.id === 'ingresos');

    assert('C2-2: sección rollos existe', secRollos != null, true);
    assert('C2-2: sección pastaje existe', secPastaje != null, true);
    assert('C2-2: sección ingresos existe', secIngresos != null, true);
    assert('C2-2: grano en ingresos, no en rollos', secIngresos.lineas.some(l => l.id_ref === 'g1'), true);
    assert('C2-2: vendidos en rollos', secRollos.lineas.some(l => l.id_ref === 'rollos_vendidos'), true);
    assert('C2-2: consumo en rollos', secRollos.lineas.some(l => l.id_ref === 'rollos_consumo'), true);
    assert('C2-2: pastaje en sección pastaje', secPastaje.lineas.some(l => l.id_ref === 'pastaje_cob1'), true);

    // subtotales de rollos = 1800000 + 1980000 = 3780000
    assert('C2-2: subtotal rollos ARS', secRollos.subtotalArs, 1800000 + 1980000);

    // suma de subtotales de todas secciones == ingreso total calculado
    const sumaIngresos = rpt.secciones.filter(s => s.tipo === 'ingreso').reduce((s, sec) => s + sec.subtotalArs, 0);
    assert('C2-2: suma subtotales ingreso == totales.totalIngresoArs', sumaIngresos, rpt.totales.totalIngresoArs);
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// C2-2c: mgCicloVivoEnCampania y prorrateo pastaje con ciclos plurianuales
// ══════════════════════════════════════════════════════════════════════════════
{
  console.log('\n── C2-2c: mgCicloVivoEnCampania ──');

  // Ciclo anual
  const cicloAnual = { campania: '27/28', plurianual: false };
  assert('C2-2c: anual 27/28 vivo en 27/28', mgCicloVivoEnCampania(cicloAnual, '27/28'), true);
  assert('C2-2c: anual 27/28 no vivo en 26/27', mgCicloVivoEnCampania(cicloAnual, '26/27'), false);

  // Ciclo plurianual iniciado en 22/23 (alfalfa vieja), sin fecha_fin
  const cicloPlu = { campania: '22/23', campania_implantacion: '22/23', plurianual: true, fecha_fin: null };
  assert('C2-2c: pluri 22/23 vivo en 26/27', mgCicloVivoEnCampania(cicloPlu, '26/27'), true);
  assert('C2-2c: pluri 22/23 vivo en 27/28', mgCicloVivoEnCampania(cicloPlu, '27/28'), true);
  assert('C2-2c: pluri 22/23 NO vivo en 21/22', mgCicloVivoEnCampania(cicloPlu, '21/22'), false);

  // Ciclo plurianual con fecha_fin antes del inicio de 26/27 (2026-07-01)
  const cicloTerminado = { campania: '22/23', campania_implantacion: '22/23', plurianual: true, fecha_fin: '2026-06-15' };
  assert('C2-2c: pluri terminado antes de 26/27 → no vivo', mgCicloVivoEnCampania(cicloTerminado, '26/27'), false);
  assert('C2-2c: pluri terminado antes de 26/27 → vivo en 25/26', mgCicloVivoEnCampania(cicloTerminado, '25/26'), true);

  // Ciclo plurianual con fecha_fin dentro de 26/27 → todavía vivo en 26/27
  const cicloMedioTerminado = { campania: '22/23', campania_implantacion: '22/23', plurianual: true, fecha_fin: '2026-11-30' };
  assert('C2-2c: pluri termina en 26/27 → vivo en 26/27', mgCicloVivoEnCampania(cicloMedioTerminado, '26/27'), true);
  assert('C2-2c: pluri termina en 26/27 → no vivo en 27/28', mgCicloVivoEnCampania(cicloMedioTerminado, '27/28'), false);

  // null → false
  assert('C2-2c: null → false', mgCicloVivoEnCampania(null, '26/27'), false);

  // ── Prorrateo pastaje con ciclos plurianuales ────────────────────────────────
  console.log('\n── C2-2c: pastaje prorrateo con plurianuales ──');
  const { mgLineaPastaje: lp2 } = require('../js/agricultura/margenes_calc.js');
  const TC = 1500;
  const contrato2 = { id: 'cob2', nombre: 'Pastaje Azcona', sentido: 'cobra', hectareas: null };
  const cuotasPastaje = [
    { contrato_id: 'cob2', campania: '26/27', total: 3100000, indice: 1.0 },
  ];
  // 2 ciclos plurianuales: 12ha y 19ha, ambos vivos en 26/27
  // haTotalVinculada = 31; lote 12ha → 1200000; lote 19ha → 1900000
  const lineaLote12 = lp2({ contrato: contrato2, cuotas: cuotasPastaje, campania: '26/27', haLote: 12, haTotalVinculada: 31, tcUsd: TC });
  const lineaLote19 = lp2({ contrato: contrato2, cuotas: cuotasPastaje, campania: '26/27', haLote: 19, haTotalVinculada: 31, tcUsd: TC });
  assertCerca('C2-2c: lote 12ha → ≈1200000', lineaLote12.monto_ars, 1200000, 1);
  assertCerca('C2-2c: lote 19ha → ≈1900000', lineaLote19.monto_ars, 1900000, 1);
  assertCerca('C2-2c: suma lotes == 3100000', lineaLote12.monto_ars + lineaLote19.monto_ars, 3100000, 1);

  // Ciclo de otra campaña (haTotalVinculada=0 equivalente: contrato sin ciclos vivos)
  // → faltante: si se pasa haTotalVinculada=null → 100% (caso un solo lote sin prorrateo)
  // → si haTotalVinculada=0 → el caller debe generar aviso (no es responsabilidad de mgLineaPastaje)
  // Test: haTotalVinculada explícita 0 → pct = haLote/0 → Infinity → min(1,Inf)=1 → 100%
  // Para evitar eso, el caller (margenes.js) detecta ciclosVinculados.length===0 y emite aviso.
  // Test: haTotalVinculada=null → 100% de las cuotas
  const lineaSinVinculados = lp2({ contrato: contrato2, cuotas: cuotasPastaje, campania: '26/27', haLote: 50, haTotalVinculada: null, tcUsd: TC });
  assert('C2-2c: haTotalVinculada null → 100%', lineaSinVinculados.monto_ars, 3100000);
}

// ── C3b: mgDiasEnCampania inclusive-end ──────────────────────────────────────
{
  console.log('\n── C3b: mgDiasEnCampania hasta inclusivo ──');
  // Alfalfa temporada completa 26/27: 01/07/2026 → 30/06/2027 debe dar 365
  assert('C3b: alfalfa temporada completa = 365', mgDiasEnCampania('2026-07-01', '2027-06-30', '26/27'), 365);

  // Trigo: lote 6 Azcona, 28/02/2026 → 29/11/2026
  // en 25/26 (fin=30/06/2026): solapHasta = jun 30 = c1 → +1 → 71+... espera recalcular
  // solapDesde = max(28/02, 01/07/2025) = 28/02/2026
  // solapHasta = min(29/11/2026, 30/06/2026) = 30/06/2026 = c1 → +1
  // dias = (jun30 - feb28) = 122 + 1 = 123? No, (jun 30 - feb 28) / 86400000 = 122, +1 = 123
  assert('C3b: trigo feb-nov en 25/26 (solapado a jun)', mgDiasEnCampania('2026-02-28', '2026-11-29', '25/26'), 123);
  // en 26/27: solapDesde = jul1, solapHasta = nov29 ≠ c1(jun30 2027) → no +1 → 151
  assert('C3b: trigo feb-nov en 26/27', mgDiasEnCampania('2026-02-28', '2026-11-29', '26/27'), 151);
  // mgDuracionDias permanece exclusivo (trigo total = 274)
  assert('C3b: mgDuracionDias trigo = 274 (exclusivo, sin cambio)', mgDuracionDias('2026-02-28', '2026-11-29'), 274);

  // Temporada cruzando (el caso del test 3 existente): 2026-06-15 → 2026-08-15
  // 25/26: solapHasta = jun30 = c1 y d1(ago15) > c1 → ya tenía +1 → 16 (igual que antes)
  assert('C3b: cross-campaña 25/26 = 16 (sin cambio)', mgDiasEnCampania('2026-06-15', '2026-08-15', '25/26'), 16);
  assert('C3b: cross-campaña 26/27 = 45 (sin cambio)', mgDiasEnCampania('2026-06-15', '2026-08-15', '26/27'), 45);

  // mgDiasTemporada usa mgDuracionDias+1 → ya daba 365 antes y sigue igual
  assert('C3b: mgDiasTemporada 26/27 = 365', mgDiasTemporada('26/27'), 365);
  // C1-6.2: dos cultivos cubren temporada → suma = mgDiasTemporada (exacto ahora)
  const diasC162a = mgDiasEnCampania('2025-07-01', '2025-12-31', '25/26');
  const diasC162b = mgDiasEnCampania('2025-12-31', '2026-06-30', '25/26');
  assert('C3b: C1-6.2 suma exacta = 365', diasC162a + diasC162b, mgDiasTemporada('25/26'));
}

// ── C3b: mgLineaPastaje con haContrato ────────────────────────────────────────
{
  console.log('\n── C3b: mgLineaPastaje haContrato ──');
  const { mgLineaPastaje } = require('../js/agricultura/margenes_calc.js');
  const TC = 1500;
  const contrato31 = { id: 'cob31', sentido: 'cobra', nombre: 'Pastaje lotes 1 y 2 Azcona', hectareas: 31 };
  const cuotas31 = [{ contrato_id: 'cob31', campania: '26/27', total: 3100000 }];

  // Con haContrato=31, lote 12 ha → 12/31
  const linea12 = mgLineaPastaje({ contrato: contrato31, cuotas: cuotas31, campania: '26/27', haLote: 12, haTotalVinculada: 12, haContrato: 31, tcUsd: TC });
  assertCerca('C3b: lote 12ha con contrato 31ha → 12/31', linea12.monto_ars, 3100000 * 12/31, 1);

  // Con haContrato=31, lote 19 ha → 19/31
  const linea19 = mgLineaPastaje({ contrato: contrato31, cuotas: cuotas31, campania: '26/27', haLote: 19, haTotalVinculada: 19, haContrato: 31, tcUsd: TC });
  assertCerca('C3b: lote 19ha con contrato 31ha → 19/31', linea19.monto_ars, 3100000 * 19/31, 1);

  // Suma de ambos lotes = total cuotas
  assertCerca('C3b: suma 12+19 = total cuotas (3100000)', linea12.monto_ars + linea19.monto_ars, 3100000, 1);

  // Sin haContrato → usa haTotalVinculada (retrocompat.)
  const lineaRetro = mgLineaPastaje({ contrato: contrato31, cuotas: cuotas31, campania: '26/27', haLote: 12, haTotalVinculada: 31, tcUsd: TC });
  assertCerca('C3b: sin haContrato usa haTotalVinculada', lineaRetro.monto_ars, 3100000 * 12/31, 1);

  // Solo haLote (sin haContrato ni haTotalVinculada) → 100%
  const lineaSolo = mgLineaPastaje({ contrato: contrato31, cuotas: cuotas31, campania: '26/27', haLote: 31, haTotalVinculada: null, tcUsd: TC });
  assert('C3b: solo haLote = 100%', lineaSolo.monto_ars, 3100000);
}

// ── C3: mgCicloDuplicado ──────────────────────────────────────────────────────
{
  console.log('\n── C3: mgCicloDuplicado ──');
  const ciclos = [
    { lote_id: 'L1', cultivo: 'Alfalfa', campania: '26/27' },
    { lote_id: 'L2', cultivo: 'Soja', campania: '25/26' },
  ];
  assert('duplicado exacto → true', mgCicloDuplicado(ciclos, 'L1', 'alfalfa', '26/27'), true);
  assert('mismo cultivo distinto lote → false', mgCicloDuplicado(ciclos, 'L3', 'alfalfa', '26/27'), false);
  assert('mismo lote distinto cultivo → false', mgCicloDuplicado(ciclos, 'L1', 'soja', '26/27'), false);
  assert('mismo lote distinto campaña → false', mgCicloDuplicado(ciclos, 'L1', 'alfalfa', '27/28'), false);
  assert('cultivo normalizado (mayúsculas) → true', mgCicloDuplicado(ciclos, 'L1', 'ALFALFA', '26/27'), true);
  assert('ciclos vacíos → false', mgCicloDuplicado([], 'L1', 'alfalfa', '26/27'), false);
  assert('ciclos null → false', mgCicloDuplicado(null, 'L1', 'alfalfa', '26/27'), false);
}

// ── C2-3b: _mgAgregarLineasCarne usa dc.carne ────────────────────────────────
// (verificación de que mgAportesMargen descompone correctamente via dc.carne)
{
  console.log('\n── C2-3b: aportes ficha == aportes resumen ──');
  // Simula que mgAportesMargen produce el mismo resultado independientemente de la fuente
  const lineasFicha = [
    { tipo: 'ingreso', rubro: 'granos', monto_ars: 1000000 },
    { tipo: 'ingreso', rubro: 'carne_producida', monto_ars: 300000 },
    { tipo: 'ingreso', rubro: 'pastaje', monto_ars: 100000 },
    { tipo: 'costo', rubro: 'labores', monto_ars: 200000 },
  ];
  const lineasResumen = [
    { tipo: 'ingreso', rubro: 'granos', monto_ars: 1000000 },
    { tipo: 'ingreso', rubro: 'carne_producida', monto_ars: 300000 },
    { tipo: 'ingreso', rubro: 'pastaje', monto_ars: 100000 },
    { tipo: 'costo', rubro: 'labores', monto_ars: 200000 },
  ];
  const aF = mgAportesMargen(lineasFicha);
  const aR = mgAportesMargen(lineasResumen);
  assertCerca('C2-3b: agricola ficha==resumen', aF.agricola, aR.agricola, 1);
  assertCerca('C2-3b: ganadero ficha==resumen', aF.ganadero, aR.ganadero, 1);
  assertCerca('C2-3b: otros ficha==resumen', aF.otros, aR.otros, 1);
  assertCerca('C2-3b: agricola+ganadero+otros == ingreso total', aF.agricola + aF.ganadero + aF.otros, 1400000, 1);
}

// ── C2-3: mgLineaCarne y mgAportesMargen ─────────────────────────────────────
{
  console.log('\n── C2-3: mgLineaCarne y mgAportesMargen ──');
  const TC = 1050;

  // Test 1: grama rhodes 40ha, 4800 kg × ARS 2500/kg → ingreso 12000000
  const registrosGrama = [{ ciclo_id: 'CG1', campania: '26/27', kg_producidos: 4800 }];
  const precioArs = { precio: 2500, unidad: 'ars_kg_vivo' };
  const lineaGrama = mgLineaCarne({ registros: registrosGrama, campania: '26/27', haGanaderia: 40, precioKg: precioArs, tcUsd: TC });
  assertCerca('C2-3: grama 4800kg × $2500 = $12.000.000', lineaGrama.monto_ars, 12000000, 1);
  assert('C2-3: grama rubro = carne_producida', lineaGrama.rubro, 'carne_producida');
  assert('C2-3: grama tipo = ingreso', lineaGrama.tipo, 'ingreso');

  // Test 2: US$2.1/kg con TC=1050 → 10080 USD; ARS = 10080 * 1050
  const precioUsd = { precio: 2.1, unidad: 'usd_kg_vivo' };
  const registrosUsd = [{ ciclo_id: 'CU1', campania: '26/27', kg_producidos: 4800 }];
  const lineaUsd = mgLineaCarne({ registros: registrosUsd, campania: '26/27', haGanaderia: 40, precioKg: precioUsd, tcUsd: TC });
  assertCerca('C2-3: 4800kg × US$2.1 × TC1050 = $10.584.000', lineaUsd.monto_ars, 4800 * 2.1 * 1050, 1);
  assertCerca('C2-3: monto_usd = 10080', lineaUsd.monto_usd, 4800 * 2.1, 0.01);

  // Test 3: sin precio → faltante=true, monto_ars=null
  const lineaSinPrecio = mgLineaCarne({ registros: registrosGrama, campania: '26/27', haGanaderia: 40, precioKg: null, tcUsd: TC });
  assert('C2-3: sin precio → faltante=true', lineaSinPrecio.faltante, true);
  assert('C2-3: sin precio → monto_ars=null', lineaSinPrecio.monto_ars, null);

  // Test 4: sin kg → null
  const lineaSinKg = mgLineaCarne({ registros: [], campania: '26/27', haGanaderia: 40, precioKg: precioArs, tcUsd: TC });
  assert('C2-3: sin kg → null', lineaSinKg, null);

  // Test 5: mgAportesMargen descompone correctamente
  const lineas = [
    { tipo: 'ingreso', rubro: 'granos', monto_ars: 500000 },
    { tipo: 'ingreso', rubro: 'rollos_vendidos', monto_ars: 200000 },
    { tipo: 'ingreso', rubro: 'carne_producida', monto_ars: 300000 },
    { tipo: 'ingreso', rubro: 'pastaje', monto_ars: 100000 },
    { tipo: 'costo', rubro: 'labores', monto_ars: 150000 },
  ];
  const aportes = mgAportesMargen(lineas);
  assertCerca('C2-3: agricola = granos+rollos = 700000', aportes.agricola, 700000, 1);
  assertCerca('C2-3: ganadero = carne = 300000', aportes.ganadero, 300000, 1);
  assertCerca('C2-3: otros = pastaje = 100000', aportes.otros, 100000, 1);
}

// ── C4: enrollado cobrado por rollo ──────────────────────────────────────────
{
  console.log('\n── C4: enrollado por rollo ─────────────────────────────────────────────────');
  const { MG_TIPOS_POR_ROLLO } = require('../js/agricultura/margenes_calc.js');

  // MG_TIPOS_POR_ROLLO incluye enrollado y solo enrollado
  assert('C4: MG_TIPOS_POR_ROLLO incluye enrollado', MG_TIPOS_POR_ROLLO.has('enrollado'), true);
  assert('C4: MG_TIPOS_POR_ROLLO NO incluye corte', MG_TIPOS_POR_ROLLO.has('corte'), false);
  assert('C4: MG_TIPOS_POR_ROLLO NO incluye recoleccion_rollos', MG_TIPOS_POR_ROLLO.has('recoleccion_rollos'), false);

  // Función auxiliar de mgCalcularLineasCiclo para verificar el comportamiento
  // Usamos mgCalcularLineasCiclo directamente con un trabajo de enrollado
  const tarifasTest = [{ tipo: 'Enrollado', tarifa_ha: 22000 }];
  const trabajoEnrolladoConRollos = [{
    id: 't1', tipo_labor: 'enrollado', hectareas: 12, cantidad_rollos: 106,
    campania: '26/27', cultivo: 'alfalfa',
    trabajo_maquinaria: [{ id: 'm1', maquinaria: { nombre: 'Enrolladora' }, tarifa_gasoil: 10 }],
    trabajo_contratista: [], trabajo_insumos: [],
  }];
  const trabajoEnrolladoSinRollos = [{
    id: 't2', tipo_labor: 'enrollado', hectareas: 12, cantidad_rollos: null,
    campania: '26/27', cultivo: 'alfalfa',
    trabajo_maquinaria: [{ id: 'm2', maquinaria: { nombre: 'Enrolladora' }, tarifa_gasoil: 10 }],
    trabajo_contratista: [], trabajo_insumos: [],
  }];
  const trabajoCorte = [{
    id: 't3', tipo_labor: 'corte', hectareas: 12, cantidad_rollos: null,
    campania: '26/27', cultivo: 'alfalfa',
    trabajo_maquinaria: [{ id: 'm3', maquinaria: { nombre: 'Segadora' }, tarifa_gasoil: 23 }],
    trabajo_contratista: [], trabajo_insumos: [],
  }];
  const tarifasConCorte = [...tarifasTest, { tipo: 'Corte', tarifa_ha: 5000 }];

  const { lineas: lineasEnr } = mgCalcularLineasCiclo(
    { id: 'c1', lote_id: 'l1', cultivo: 'alfalfa', campania: '26/27', hectareas: 12 },
    trabajoEnrolladoConRollos, [], [], tarifasTest, {}
  );
  const lineaEnr = lineasEnr.find(l => l.id_ref && l.id_ref.includes('enrollado'));
  assertCerca('C4: enrollado 106 rollos × $22000 = $2.332.000',
    lineaEnr?.monto_ars, 2332000, 1);
  assert('C4: enrollado unidad = rollo', lineaEnr?.unidad, 'rollo');
  assert('C4: enrollado cantidad = 106', lineaEnr?.cantidad, 106);

  const { lineas: lineasSinRollos } = mgCalcularLineasCiclo(
    { id: 'c2', lote_id: 'l1', cultivo: 'alfalfa', campania: '26/27', hectareas: 12 },
    trabajoEnrolladoSinRollos, [], [], tarifasTest, {}
  );
  const lineaSinRollos = lineasSinRollos.find(l => l.id_ref && l.id_ref.includes('enrollado'));
  assert('C4: enrollado sin rollos → monto_ars null', lineaSinRollos?.monto_ars, null);
  assert('C4: enrollado sin rollos → nota faltante', lineaSinRollos?.nota?.includes('rollos'), true);

  const { lineas: lineasCorte } = mgCalcularLineasCiclo(
    { id: 'c3', lote_id: 'l1', cultivo: 'alfalfa', campania: '26/27', hectareas: 12 },
    trabajoCorte, [], [], tarifasConCorte, {}
  );
  const lineaCorte = lineasCorte.find(l => l.id_ref && l.id_ref.includes('corte'));
  assertCerca('C4: corte sigue por ha: 12 × $5000 = $60.000',
    lineaCorte?.monto_ars, 60000, 1);
  assert('C4: corte unidad = ha', lineaCorte?.unidad, 'ha');
}

// ── C3d: campN en _mgCalcularLineasDeCiclo usa el parámetro, no ciclo.campania ─
{
  console.log('\n── C3d: campN plurianual usa campaña seleccionada ──────────────────────────');
  // Simular la lógica del parámetro campania (igual que el fix en _mgCalcularLineasDeCiclo)
  function campNPara(ciclo, campania) {
    return ciclo.plurianual && campania
      ? mgNormalizarCampania(campania)
      : mgNormalizarCampania(ciclo.campania);
  }
  const cicloAlfalfa = { id: 'c-alf', campania: '25/26', plurianual: true, campania_implantacion: '25/26' };

  assert('C3d: plurianual sin parámetro → usa ciclo.campania (25/26)',
    campNPara(cicloAlfalfa, null), '25/26');
  assert('C3d: plurianual con campSel 26/27 → usa 26/27',
    campNPara(cicloAlfalfa, '26/27'), '26/27');
  assert('C3d: plurianual con campSel 27/28 → usa 27/28',
    campNPara(cicloAlfalfa, '27/28'), '27/28');

  // Verificar que mgLineaPastaje con campN correcto devuelve ingreso
  // Contrato con cuota solo en 26/27 — con campN='25/26' debe devolver null
  const contratoPastaje = { id: 'ct-1', campo: 'Los Pozos', tipo: 'pastaje', activo: true };
  const cuotasPastaje = [{ contrato_id: 'ct-1', campania: '26/27', total: 3000000 }];
  const lineaCamp2627 = mgLineaPastaje({ contrato: contratoPastaje, cuotas: cuotasPastaje, campania: '26/27', indices: [] });
  const lineaCamp2526 = mgLineaPastaje({ contrato: contratoPastaje, cuotas: cuotasPastaje, campania: '25/26', indices: [] });

  assert('C3d: pastaje con campN=26/27 → hay cuota → devuelve ingreso', lineaCamp2627 != null, true);
  assert('C3d: pastaje con campN=25/26 → sin cuota → null', lineaCamp2526, null);

  // mgCicloVivoEnCampania: plurianual no está vivo antes de su implantación
  assert('C3d: plurianual vivo en 26/27', mgCicloVivoEnCampania(cicloAlfalfa, '26/27'), true);
  assert('C3d: plurianual vivo en 25/26 (campaña de implantación)', mgCicloVivoEnCampania(cicloAlfalfa, '25/26'), true);
  assert('C3d: plurianual NO vivo en 24/25 (anterior a implantación)', mgCicloVivoEnCampania(cicloAlfalfa, '24/25'), false);
  // 2026-12-01 → la temporada 26/27 empieza el 2026-07-01 → el ciclo terminó DESPUÉS del inicio → sigue vivo
  const cicloTerminado2601 = { ...cicloAlfalfa, fecha_fin: '2026-12-01' };
  assert('C3d: plurianual terminado en dic 2026 SÍ vivo en 26/27 (terminó dentro de temporada)', mgCicloVivoEnCampania(cicloTerminado2601, '26/27'), true);
  // 2026-06-01 → antes del inicio de 26/27 (2026-07-01) → NO vivo
  const cicloTerminado2606 = { ...cicloAlfalfa, fecha_fin: '2026-06-01' };
  assert('C3d: plurianual terminado en jun 2026 NO vivo en 26/27 (terminó antes del inicio)', mgCicloVivoEnCampania(cicloTerminado2606, '26/27'), false);
}

// ── Indiferencia y costo de producción ───────────────────────────────────────
console.log('\n── mgIndiferencia ──');
{
  const M = require('../js/agricultura/margenes_calc.js');
  const grano = (monto, kg, extra = {}) => ({ tipo: 'ingreso', rubro: 'granos', monto_ars: monto, cantidad: kg, ...extra });
  const costo = (monto, extra = {}) => ({ tipo: 'costo', rubro: 'labores', monto_ars: monto, ...extra });
  const base = [grano(27638828.1, 84670), costo(19530441.03)];
  const ind = (lineas, extra = {}) => M.mgIndiferencia({ lineas, ha: 30, kgCosecha: 84670, ciclo: { cultivo: 'Trigo' }, ...extra });
  const r = ind(base);
  assert('indiferencia ≈ 1.994 kg/ha', Math.round(r.rindeIndiferencia), 1994);
  assert('costo ≈ 230,67 $/kg', Math.round(r.costoKg * 100) / 100, 230.67);
  assert('qq y tn', [Math.round(r.costoQq), Math.round(r.costoTn)], [23067, 230665]);
  assert('rinde y colchón', [Math.round(r.rindeObtenido), Math.round(r.colchon * 100)], [2822, 42]);
  assert('sin etiquetas', [r.estimado, r.incompleto], [false, false]);

  // Comisión y flete llevan los mismos kg: 10 + 20 = 30 $/kg
  const com = (m) => costo(m, { rubro: 'comercializacion', cantidad: 84670 });
  const rc = ind([...base, com(846700), com(1693400)]);
  assert('comercialización es variable', Math.round(rc.rindeIndiferencia * 100), Math.round(19530441.03 / 30 / (27638828.1 / 84670 - 30) * 100));
  assert('costo total la incluye', Math.round(rc.costoTotal), 22070541);
  assert('precio que no cubre la comercialización → null', ind([...base, com(84670 * 400)]).rindeIndiferencia, null);

  const rx = ind([...base, costo(999999, { excluida: true }), costo(5, { _aviso_implicito: true }), grano(1, 1, { excluida: true })]);
  assert('excluidas y avisos no cuentan', Math.round(rx.rindeIndiferencia), 1994);
  assert('costo sin monto → incompleto', ind([...base, costo(null)]).incompleto, true);
  assert('precio estimado', ind([grano(27638828.1, 84670, { es_estimado: true }), base[1]]).estimado, true);

  const sinKg = ind([base[1]], { kgCosecha: 0, precioEstimadoKg: 326.43 });
  assert('sin cosecha con precio estimado', [Math.round(sinKg.rindeIndiferencia), sinKg.costoKg, sinKg.estimado], [1994, null, true]);
  assert('sin cosecha ni precio → null', ind([base[1]], { kgCosecha: 0 }), null);
  assert('sin granos con cosecha → null', ind([base[1]], { precioEstimadoKg: 300 }), null);
  assert('plurianual → null', ind(base, { ciclo: { cultivo: 'Alfalfa', plurianual: true } }), null);
  assert('pastura → null', ind(base, { ciclo: { cultivo: 'Pastura' } }), null);
  assert('ganadero → null', ind(base, { ciclo: { cultivo: 'Trigo', uso: 'pastoreo' } }), null);

  const neg = ind([grano(15000000, 45000), costo(19530441.03)], { kgCosecha: 45000 });
  assert('colchón negativo', neg.colchon < 0, true);
  const t = M.mgTextosIndiferencia(neg, { moneda: 'ARS', tc: 1500 });
  assert('texto negativo', [t.negativo, /\(-\d+%\)$/.test(t.lote)], [true, true]);
  const tx = M.mgTextosIndiferencia(r, { moneda: 'ARS', tc: 1500 });
  assert('textos', [tx.rinde, tx.rindeQq, tx.lote, tx.costo, tx.costoDetalle, tx.costoAlt],
    ['1.994 kg/ha', '19,9 qq/ha', 'Rinde del lote: 2.822 kg/ha (+42%)', '$ 230,7 /kg', '$ 23.067 /qq · $ 230.665 /tn', '~US$ 0,154 /kg']);
  assert('en US$', M.mgTextosIndiferencia(r, { moneda: 'USD', tc: 1500 }).costo, 'US$ 0,154 /kg');

  const rpt = M.mgArmarReporteCiclo({ cultivo: 'Trigo', campania: '26/27', hectareas: 30 }, base, { ha: 30, kgCosecha: 84670, tc: 1500 });
  assert('el reporte trae los mismos valores', [rpt.indiferencia.rinde, rpt.indiferencia.costo], ['1.994 kg/ha', '$ 230,7 /kg']);
}

// ── Precio de mercado cuando no hay estimado ─────────────────────────────────
console.log('\n── Precio de mercado sugerido ──');
{
  const M = require('../js/agricultura/margenes_calc.js');
  const ciclo = { cultivo: 'Maíz', campania: '26/27', hectareas: 100, fecha_fin: '2027-04-01' };
  const trabajos = [{ id: 't', tipo_labor: 'cosecha', rendimiento: 1000, trabajo_insumos: [], trabajo_maquinaria: [], trabajo_contratista: [] }];
  const est = [{ producto: 'maiz', campania: '26/27', tipo: 'estimado', precio: 200000, unidad: 'ars_tn' }];
  const mer = [
    { producto: 'MAIZ', fecha: '2026-10-01', precio: 100000, unidad: '$/tn' },
    { producto: 'maiz', fecha: '2026-12-05', precio: 150000, unidad: '$/tn' },
  ];
  const calc = (precios, preciosMercado) => {
    const r = M.mgCalcularLineasCiclo(ciclo, trabajos, [], precios, [], { preciosMercado });
    const l = r.lineas.find(x => x.id_ref === 'granos_sin_vender');
    return { r, l };
  };
  const a = calc([], mer);
  assert('sin estimado: usa el último de mercado', [a.l.monto_ars, a.l.es_estimado, a.r.sinPrecioEstimado], [150000, true, false]);
  assert('sin estimado: nota con fecha', a.l.nota, 'precio de mercado del 05/12/2026 (sin estimado cargado)');
  assert('estimado manda sobre mercado', [calc(est, mer).l.monto_ars, calc(est, mer).l.nota], [200000, null]);
  assert('estimado en US$ sin TC también manda', calc([{ ...est[0], unidad: 'usd_tn' }], mer).l.monto_ars, null);
  const nada = calc([], []);
  assert('sin ninguno: aviso como hoy', [nada.l.monto_ars, nada.r.sinPrecioEstimado, nada.r.estado], [null, true, 'incompleto']);
  assert('último en otra unidad: aviso', calc([], [...mer, { producto: 'Maíz', fecha: '2026-12-20', precio: 9, unidad: '$/kg' }]).l.monto_ars, null);
  assert('nombres sin tildes', M.mgPrecioMercadoGrano([{ producto: 'maiz', fecha: '2026-01-01', precio: 1000, unidad: '$/tn' }], 'Maíz').precioKg, 1);
  assert('solo los cuatro granos', M.mgPrecioMercadoGrano([{ producto: 'Sorgo', fecha: '2026-01-01', precio: 1000, unidad: '$/tn' }], 'Sorgo'), null);

  // Ciclo cerrado: manda lo guardado al cerrar
  const guardada = { id_ref: 'granos_sin_vender', cantidad: 1000, monto_ars: 90000, monto_usd: 60, precio_unitario: 90, es_estimado: true, nota: 'x' };
  const c = M.mgLineaCerrada(calc(est, mer).l, guardada);
  assert('cerrado: monto guardado aunque cambie el estimado', [c.monto_ars, c.monto_usd, c.precio_unitario, c.nota], [90000, 60, 90, 'x']);
  assert('cerrado sin precio al cerrar: sigue vacío', M.mgLineaCerrada(a.l, { ...guardada, monto_ars: null, monto_usd: null }).monto_ars, null);
  assert('cerrado con venta posterior: precio del cierre por los kg que quedan',
    M.mgLineaCerrada({ ...a.l, cantidad: 400 }, guardada).monto_ars, 36000);

  // Indiferencia y reporte usan el mismo precio
  const costo = { tipo: 'costo', rubro: 'labores', monto_ars: 60000 };
  const ind = M.mgIndiferenciaCiclo({ ciclo, lineas: [costo], ha: 100, kgCosecha: 0, precios: [], preciosMercado: mer });
  assert('indiferencia en curso con precio de mercado', [ind.precioKg, ind.estimado], [150, true]);
  const rpt = M.mgArmarReporteCiclo(ciclo, [costo], { ha: 100, kgCosecha: 0, precios: [], preciosMercado: mer });
  assert('reporte con el mismo precio', rpt.indiferencia.rinde, '4 kg/ha');
}

// ── Estado "Estimado" en PDF y Excel ─────────────────────────────────────────
console.log('\n── Estado del reporte ──');
{
  const M = require('../js/agricultura/margenes_calc.js');
  const lineas = [{ tipo: 'ingreso', rubro: 'granos', monto_ars: 100, es_estimado: true }, { tipo: 'costo', rubro: 'labores', monto_ars: 40 }];
  const estado = (ls, cerrado) => M.mgEstadoMargenCiclo(M.mgValsEstadoReporte(ls, cerrado), { fecha_fin: '2026-12-01' });
  assert('precio estimado → Estimado', estado(lineas), 'Estimado');
  assert('guardado y cerrado → Cerrado', estado(lineas, true), 'Cerrado');
  assert('estimada excluida no cuenta', estado([{ ...lineas[0], excluida: true }, lineas[1]]), 'Cerrado');
  assert('costo estimado no cuenta', estado([{ ...lineas[0], es_estimado: false }, { ...lineas[1], es_estimado: true }]), 'Cerrado');
  assert('falta un monto → Incompleto', estado([...lineas, { tipo: 'costo', monto_ars: null }]), 'Incompleto');
}

console.log(`\n${passed} pasados · ${failed} fallidos`);
if (failed) process.exit(1);
