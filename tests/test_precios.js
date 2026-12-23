// Precios relativos: últimos precios al entrar y aviso de guardado
// Ejecutar: node tests/test_precios.js
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
let passed = 0, failed = 0;
function assert(label, got, expected) {
  if (JSON.stringify(got) === JSON.stringify(expected)) { console.log(`  ✅ ${label}`); passed++; }
  else { console.log(`  ❌ ${label} — esperado ${JSON.stringify(expected)}, obtenido ${JSON.stringify(got)}`); failed++; }
}
const leer = f => fs.readFileSync(path.join(__dirname, '../js', f), 'utf8');

function pantalla(filas, form = {}) {
  const els = {}, avisos = [], estado = { filas, fallaPost: false, fallaGet: false };
  const el = id => els[id] = els[id] || { value: form[id] || '', textContent: '—' };
  const cards = ['Soja', 'Maíz', 'Novillo', 'Vaca preñada', 'Toro'].map(producto => {
    const partes = { '.pc-precio': { textContent: '—' }, '.pc-unidad': { textContent: '' }, '.pc-fecha': { textContent: '—' } };
    return { dataset: { producto }, querySelector: s => partes[s] };
  });
  const ctx = vm.createContext({ console, Number, document: { getElementById: el, querySelectorAll: () => cards },
    toast: (msg, color) => avisos.push([msg.split(' ')[0], color || null]), toggleForm: () => avisos.push('cierra'),
    fmtMonto: n => '$' + n, fmtFecha: f => f,
    sbTodo: async () => estado.fallaGet ? null : estado.filas,
    sb: async (metodo, _t, data) => {
      if (metodo !== 'POST') return estado.filas;
      if (estado.fallaPost) return null;
      estado.filas = [...estado.filas, { ...data, created_at: 'z' }];
      return [data];
    } });
  vm.runInContext(leer('contabilidad/stock_calc.js') + leer('mercado/precios.js'), ctx);
  const tarjeta = p => ['.pc-precio', '.pc-unidad', '.pc-fecha'].map(s => cards.find(c => c.dataset.producto === p).querySelector(s).textContent);
  return { ctx, el, avisos, estado, tarjeta };
}
const fila = (producto, precio, unidad, fecha) => ({ producto, precio, unidad, fecha, created_at: fecha });
const FILAS = [fila('Soja', 400000, '$/tn', '2026-12-10'), fila('Soja', 300000, '$/tn', '2026-11-01'), fila('Maiz', 200000, '$/tn', '2026-12-01'),
  fila('Novillo', 2000, '$/kg', '2026-12-05')];
const FORM = { 'pm-cat': 'hacienda', 'pm-producto': 'Toro', 'pm-precio': '1800', 'pm-unidad': '$/kg', 'pm-fecha': '2026-12-20' };

(async () => {
  let p = pantalla(FILAS);
  await p.ctx.cargarUltimosPrecios();
  assert('al entrar: último precio de cada producto con su fecha', [p.tarjeta('Soja'), p.tarjeta('Maíz')], [['$400000', '$/tn', '2026-12-10'], ['$200000', '$/tn', '2026-12-01']]);
  assert('sin precio guardado: la tarjeta queda como está', p.tarjeta('Toro'), ['—', '', '—']);
  assert('relaciones con esos precios', p.el('rel-novillo-soja').textContent, '5.0 kg soja/kg');

  p = pantalla(FILAS); p.estado.fallaGet = true;
  await p.ctx.cargarUltimosPrecios();
  assert('si falla la carga avisa en rojo', p.avisos, [['❌', 'var(--rojo)']]);

  p = pantalla(FILAS, FORM);
  await p.ctx.guardarPrecioManual();
  assert('guardado bien: tarjeta, cierra el formulario y avisa', [p.tarjeta('Toro'), p.avisos], [['$1800', '$/kg', '2026-12-20'], ['cierra', ['✅', null]]]);

  p = pantalla(FILAS, FORM); p.estado.fallaPost = true;
  await p.ctx.guardarPrecioManual();
  assert('guardado fallido: aviso rojo, sin tocar la tarjeta ni cerrar', [p.tarjeta('Toro'), p.avisos], [['—', '', '—'], [['❌', 'var(--rojo)']]]);

  p = pantalla(FILAS, { ...FORM, 'pm-producto': 'Soja', 'pm-precio': '100', 'pm-unidad': '$/tn', 'pm-fecha': '2026-01-01' });
  await p.ctx.guardarPrecioManual();
  assert('un precio con fecha vieja no pisa al más reciente', p.tarjeta('Soja'), ['$400000', '$/tn', '2026-12-10']);

  console.log(`\n${passed} OK, ${failed} fallidos`);
  process.exit(failed ? 1 : 0);
})();
