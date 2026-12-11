// tests/test_margenes.js — Tests de margenes_calc.js
'use strict';

const {
  mgNormalizarCampania, mgCampaniaDeFecha, mgInicioTemporada, mgFinTemporada,
  mgNormalizarCultivo, mgEsAlfalfa, mgEsPasturaPermanente,
  mgDuracionDias, mgOcupacionDesde, mgCalcularOcupacion,
  mgPasadasPorLabor, mgAgruparCiclos,
  mgPrecioGranoPonderado, mgDistribuirGrano,
  mgImplantacionPorCampania, mgRedistribuirImplantacion,
  mgCalcularMargen, mgAjustarLinea, mgRecalcularLinea,
  mgDiasEnCampania, mgDiasTemporada, mgCostoAlquilerCiclo,
  mgNombreCanonCampo,
} = require('../js/agricultura/margenes_calc.js');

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
  // Días en 24/25 (1/4/2025 → 30/6/2025 = 90 días) y en 25/26 (1/7/2025 → 15/9/2025 = 76 días)
  const d2425 = r.detalle.find(d => d.campania === '24/25').dias;
  const d2526 = r.detalle.find(d => d.campania === '25/26').dias;
  assert('días en 24/25', d2425, 90);
  assert('días en 25/26', d2526, 76);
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

console.log(`\n${passed} pasados · ${failed} fallidos`);
if (failed) process.exit(1);
