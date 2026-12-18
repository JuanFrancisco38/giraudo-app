// tests/test_resumenes.js — Tests de funciones puras de resumen_trabajo y resumen_novedad

const { resumenTrabajoDatos, resumenTrabajoTexto } = require('../js/agricultura/resumen_trabajo');
const { resumenNovedadDatos, resumenNovedadTexto } = require('../js/ganaderia/resumen_novedad');

let pass = 0, fail = 0;
function ok(label, fn) {
  try {
    const r = fn();
    if (r) { pass++; console.log(`  ✅ ${label}`); }
    else   { fail++; console.error(`  ❌ ${label}`); }
  } catch(e) { fail++; console.error(`  ❌ ${label}:`, e.message); }
}

// ── resumenTrabajoDatos ───────────────────────────────────────────────────────
console.log('\n── resumenTrabajoDatos ──');

const tBase = {
  id: '1', tipo_labor: 'siembra', fecha: '2025-10-01', campania: '25/26', cultivo: 'Soja',
  hectareas: 100,
  lotes: { lote: 'Lote 3', campo: 'La Florida', partes: null },
  tarifa_ha: 5000,
  trabajo_insumos: [
    { insumo: 'Roundup', cantidad: '300 lt', costo_total: 150000 },
    { insumo: 'Cruiser', cantidad: '50 lt', costo_total: 50000 },
  ],
  trabajo_contratista: [],
  trabajo_maquinaria: [],
};

ok('esPorRollo: false para siembra', () => !resumenTrabajoDatos(tBase, []).esPorRollo);
ok('hectareas 100', () => resumenTrabajoDatos(tBase, []).hectareas === 100);
ok('cultivo Soja', () => resumenTrabajoDatos(tBase, []).cultivo === 'Soja');
ok('campo La Florida', () => resumenTrabajoDatos(tBase, []).campo === 'La Florida');
ok('lote propio: sin propietario ni tercero', () => { const d = resumenTrabajoDatos(tBase, []); return d.propietario === null && !d.esTercero && d.cliente === null; });
ok('2 insumos', () => resumenTrabajoDatos(tBase, []).insumos.length === 2);
ok('costoIns 200000 (suma de 2 insumos)', () => resumenTrabajoDatos(tBase, []).costoIns === 200000);
ok('tarifaHa 5000', () => resumenTrabajoDatos(tBase, []).tarifaHa === 5000);
ok('tarifaTotal 500000 (5000*100)', () => resumenTrabajoDatos(tBase, []).tarifaTotal === 500000);
ok('costoTotal 700000 (ins+tarifa)', () => resumenTrabajoDatos(tBase, []).costoTotal === 700000);
ok('costoHa 7000 (700000/100)', () => resumenTrabajoDatos(tBase, []).costoHa === 7000);
ok('esPropio true', () => resumenTrabajoDatos(tBase, []).esPropio === true);

const tEnrollado = {
  ...tBase, tipo_labor: 'enrollado', tarifa_ha: 1200, hectareas: 50,
  cantidad_rollos: 80,
  trabajo_insumos: [],
};
ok('esPorRollo: true para enrollado', () => resumenTrabajoDatos(tEnrollado, []).esPorRollo === true);
ok('tarifaTotal por rollo (1200*80)', () => resumenTrabajoDatos(tEnrollado, []).tarifaTotal === 96000);
ok('cantidad_rollos 80', () => resumenTrabajoDatos(tEnrollado, []).cantidad_rollos === 80);

const tContratista = {
  ...tBase, trabajo_insumos: [],
  trabajo_contratista: [{ partes: { nombre: 'Acosta Hnos.' }, costo: 300000 }],
};
ok('esPropio false con contratista', () => !resumenTrabajoDatos(tContratista, []).esPropio);
ok('contratistaNombre Acosta Hnos.', () => resumenTrabajoDatos(tContratista, []).contratistaNombre === 'Acosta Hnos.');
ok('contratistaCosto 300000', () => resumenTrabajoDatos(tContratista, []).contratistaCosto === 300000);

const tTercero = {
  ...tEnrollado, tarifa_ha: 22000, cantidad_rollos: 158,
  lotes: { lote: '3', campo: 'Don Alfredo', partes: { nombre: 'Pérez S.A.' } },
  trabajo_maquinaria: [{ horas: 6, cobro_total_pesos: 3476000, empleados: { nombre: 'Marcos' }, maquinaria: { nombre: 'Enrolladora' } }],
};
ok('esTercero true', () => resumenTrabajoDatos(tTercero, []).esTercero === true);
ok('cliente Pérez S.A.', () => resumenTrabajoDatos(tTercero, []).cliente === 'Pérez S.A.');
ok('cobro desde trabajo_maquinaria', () => resumenTrabajoDatos(tTercero, []).cobro === 3476000);
ok('tarifa total 158 rollos × 22000', () => resumenTrabajoDatos(tTercero, []).tarifaTotal === 3476000);
ok('horas desde trabajo_maquinaria', () => resumenTrabajoDatos(tTercero, []).horas === 6);
ok('texto de tercero muestra cliente y cobro', () => { const s = resumenTrabajoTexto(resumenTrabajoDatos(tTercero, [])); return s.includes('Cliente: Pérez S.A.') && s.includes('Cobro total: $3476000'); });
ok('tercero: etiquetas Tarifa cobrada / Total cobrado', () => { const s = resumenTrabajoTexto(resumenTrabajoDatos(tTercero, [])); return s.includes('Tarifa cobrada: $22000/rollo') && s.includes('Total cobrado: $3476000') && !s.includes('Tarifa total'); });
ok('propio: etiquetas sin cambios', () => { const s = resumenTrabajoTexto(resumenTrabajoDatos(tBase, [])); return s.includes('Tarifa: $5000/ha') && s.includes('Tarifa total: $500000') && !s.includes('cobrad'); });
ok('dosis/ha calculada de cantidad y hectáreas', () => resumenTrabajoDatos(tBase, []).insumos[0].dosis_ha === '3 lt/ha');
ok('dosis/ha null sin número', () => resumenTrabajoDatos({ ...tBase, trabajo_insumos: [{ insumo: 'X', cantidad: 'a gusto' }] }, []).insumos[0].dosis_ha === null);

// ── resumenTrabajoTexto ───────────────────────────────────────────────────────
console.log('\n── resumenTrabajoTexto ──');

const d = resumenTrabajoDatos(tBase, []);
const texto = resumenTrabajoTexto(d, { num: v => String(v), fecha: v => v });
ok('texto incluye tipo labor', () => texto.includes('siembra'));
ok('texto incluye cultivo Soja', () => texto.includes('Soja'));
ok('texto incluye La Florida', () => texto.includes('La Florida'));
ok('texto incluye insumo Roundup', () => texto.includes('Roundup'));
ok('texto incluye costoIns', () => texto.includes('200000'));
ok('texto incluye costoTotal', () => texto.includes('700000'));

// ── resumenNovedadDatos ───────────────────────────────────────────────────────
console.log('\n── resumenNovedadDatos ──');

const novBase = {
  id: 'n1', tipo: 'Sanidad', subtipo: null, fecha: '2025-11-15', rodeo_id: 'r1',
  cantidad: 45, descripcion: 'Vacunación aftosa', detalle: { producto: 'Aftogen', dosis: '2 ml', veterinario: 'Dr. Pérez' },
};
const rodeosMock = [{ id: 'r1', nombre: 'Rodeo Norte', campo: 'Las Lomas' }];

ok('tipo Sanidad', () => resumenNovedadDatos(novBase, rodeosMock).tipo === 'Sanidad');
ok('rodeo Rodeo Norte', () => resumenNovedadDatos(novBase, rodeosMock).rodeo === 'Rodeo Norte');
ok('campo Las Lomas', () => resumenNovedadDatos(novBase, rodeosMock).rodeo_campo === 'Las Lomas');
ok('cantidad 45', () => resumenNovedadDatos(novBase, rodeosMock).cantidad === 45);
ok('descripcion presente', () => resumenNovedadDatos(novBase, rodeosMock).descripcion === 'Vacunación aftosa');
ok('veterinario Dr. Pérez', () => resumenNovedadDatos(novBase, rodeosMock).veterinario === 'Dr. Pérez');
ok('producto Aftogen', () => resumenNovedadDatos(novBase, rodeosMock).producto === 'Aftogen');
ok('rodeo no encontrado → null', () => resumenNovedadDatos({ ...novBase, rodeo_id: 'x' }, rodeosMock).rodeo === null);

// ── resumenNovedadTexto ───────────────────────────────────────────────────────
console.log('\n── resumenNovedadTexto ──');

const dn = resumenNovedadDatos(novBase, rodeosMock);
const rows = [{ caravana_interna: '12', categoria: 'Vaca', producto: 'Aftogen', dosis: '2 ml', observacion: '' }];
const colsIds = ['caravana_interna', 'categoria', 'producto', 'dosis'];
const tNov = resumenNovedadTexto(dn, [['Vacunadas', 45]], null, rows, colsIds);
ok('texto incluye tipo Sanidad', () => tNov.includes('Sanidad'));
ok('texto incluye rodeo', () => tNov.includes('Rodeo Norte'));
ok('texto incluye resumen 45', () => tNov.includes('45'));
ok('texto incluye animal caravana 12', () => tNov.includes('12'));
ok('texto incluye producto Aftogen', () => tNov.includes('Aftogen'));

const tNovSinAnimales = resumenNovedadTexto(dn, [['Total', 10]], 'Sin lista de animales', [], []);
ok('sinListaNota aparece en texto', () => tNovSinAnimales.includes('Sin lista de animales'));

// ── Resumen ───────────────────────────────────────────────────────────────────
console.log(`\n${pass} pasados · ${fail} fallidos`);
if (fail > 0) process.exit(1);
