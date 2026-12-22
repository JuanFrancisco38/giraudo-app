// Los tres accesos a la ficha de cuota abren la cuota correcta.
// Ejecutar: node tests/test_alq_accesos.js
'use strict';
const vm = require('vm'), fs = require('fs'), path = require('path');

let passed = 0, failed = 0;
function assert(label, got, expected) {
  if (JSON.stringify(got) === JSON.stringify(expected)) { console.log(`  ✅ ${label}`); passed++; }
  else { console.log(`  ❌ ${label} — esperado ${JSON.stringify(expected)}, obtenido ${JSON.stringify(got)}`); failed++; }
}

const hoy = new Date();
const mes = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-01`;
const tablas = {
  alquiler_contratos: [{ id: 'contrato-1', nombre: 'Campo X', sentido: 'paga', parte_id: 'p1', entidad: 'Giraudo SH', activo: true }],
  alquiler_cuotas: [{ id: 'cuota-1', contrato_id: 'contrato-1', numero: 1, mes, mes_indice: mes, kg: 100 }],
  retenciones: [{ id: 'r1', sentido: 'practicada', alquiler_cuota_id: 'cuota-1', monto: 10, fecha: mes }],
  alquiler_documentos: [], alquiler_indices: [], alquiler_ajustes: [], partes: [],
};
const elementos = {};
const el = id => elementos[id] || (elementos[id] = { id, innerHTML: '', style: {}, classList: { add() {}, remove() {} }, querySelector: () => null });
const avisos = [];
const ctx = vm.createContext({
  document: { getElementById: el, querySelector: () => null, querySelectorAll: () => [] },
  sb: async (m, tabla, data, query = '') => {
    const filtros = [...query.matchAll(/[?&](\w+)=eq\.([^&]+)/g)];
    return (tablas[tabla] || []).filter(r => filtros.every(([, k, v]) => String(r[k]) === v));
  },
  toast: msg => avisos.push(msg), showSection: () => {},
  sbTodo: async tabla => tablas[tabla] || [],
  fmtNum: n => String(n), fmtFecha: f => f,
});
for (const f of ['alquileres_calc.js', 'alquileres_calendario.js', 'alquileres.js'])
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/contabilidad', f), 'utf8'), ctx);
const run = codigo => vm.runInContext(codigo, ctx);
const tick = () => new Promise(r => setTimeout(r, 10));

// Ejecuta el onclick tal como quedó en el HTML y devuelve la cuota de la ficha abierta.
async function clic(html, funcion) {
  const m = html.match(new RegExp(`onclick="(${funcion}\\([^"]*)"`));
  if (!m) return 'sin botón';
  run('_alqFicha = null');
  avisos.length = 0;
  run(`(function(){ ${m[1]} })()`);
  await tick();
  return run('_alqFicha && _alqFicha.cuota.id') || avisos.join('; ') || 'no abrió';
}

(async () => {
  console.log('\n── accesos a la ficha de cuota ──');
  await run('cargarAlquileres()');

  el('alq-cuotas-contrato-1').style.display = 'none'; // como en la tarjeta
  await run("alqVerCuotas('contrato-1')");
  assert('Ver cuotas → cuota', await clic(el('alq-cuotas-contrato-1').innerHTML, 'alqAbrirFicha'), 'cuota-1');

  run("_alqTabActiva = 'resumen'");
  await run('_alqRenderResumen()');
  assert('Resumen → Abrir ficha', await clic(el('alq-panel-resumen').innerHTML, 'alqAbrirFicha'), 'cuota-1');
  assert('Volver regresa al Resumen', run('_alqTabActiva'), 'resumen');

  await run('alqRenderRetPracticadas()');
  assert('Retenciones practicadas → cuota', await clic(el('ret-practicadas-bloque').innerHTML, 'alqAbrirFichaDesdeCuota'), 'cuota-1');

  console.log(`\n${passed} pasados · ${failed} fallidos`);
  if (failed) process.exit(1);
})();
