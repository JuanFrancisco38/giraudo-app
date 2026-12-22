// Tests del autocálculo de las fichas de ítems
const { calcularItem } = require('../js/contabilidad/calc_item');

let pass = 0, fail = 0;
function ok(label, cond, extra) {
  if (cond) { pass++; console.log(`  ✅ ${label}`); }
  else { fail++; console.error(`  ❌ ${label}`, JSON.stringify(extra)); }
}
const base = { moneda: 'ARS', tc: '', subtotal: '', subtotalAuto: false, pct: '21', iva: '', total: '' };
const caso = (label, entrada, subtotal, iva, total, auto) => {
  const r = calcularItem({ ...base, ...entrada });
  ok(label, r.subtotal === subtotal && r.iva === iva && r.total === total && r.subtotalAuto === auto, r);
};

console.log('\n── Autocálculo de ítems');
caso('1 × 177,11 al 21%', { campoEditado: 'costo', cantidad: '1', costo: '177.11' }, 177.11, 37.19, 214.3, true);
caso('10 × 74,13 al 21%', { campoEditado: 'cantidad', cantidad: '10', costo: '74.13' }, 741.3, 155.67, 896.97, true);
caso('sin costo no toca nada', { campoEditado: 'cantidad', cantidad: '10', costo: '', total: '50' }, '', '', '50', false);
caso('recalcula un subtotal automático', { campoEditado: 'cantidad', cantidad: '2', costo: '100', subtotal: '100', subtotalAuto: true }, 200, 42, 242, true);
caso('subtotal manual no se pisa', { campoEditado: 'cantidad', cantidad: '5', costo: '100', subtotal: '480', iva: '100.8', total: '580.8' }, '480', '100.8', '580.8', false);
caso('subtotal escrito: IVA, total y manual', { campoEditado: 'subtotal', subtotal: '100', subtotalAuto: true }, '100', 21, 121, false);
caso('cambio de % IVA conserva la marca', { campoEditado: 'pct', subtotal: '100', subtotalAuto: true, pct: '10.5' }, '100', 10.5, 110.5, true);
caso('IVA a mano: total', { campoEditado: 'iva', subtotal: '100', iva: '20.99' }, '100', '20.99', 120.99, false);
caso('Total 177,11 al 21%', { campoEditado: 'total', total: '177.11' }, 146.37, 30.74, '177.11', true);
caso('Total con Exento', { campoEditado: 'total', total: '500', pct: '0' }, 500, 0, '500', true);
caso('Cantidad con Exento', { campoEditado: 'cantidad', cantidad: '3', costo: '10', pct: '0' }, 30, 0, 30, true);
caso('USD con dólar', { campoEditado: 'moneda', cantidad: '10', costo: '8.5', moneda: 'USD', tc: '1000' }, 85000, 17850, 102850, true);
caso('USD sin dólar no toca nada', { campoEditado: 'moneda', cantidad: '10', costo: '8.5', moneda: 'USD', tc: '0', total: '7' }, '', '', '7', false);

// Carga y después cambia el % IVA
function cambiarPct(primero) {
  const a = calcularItem({ ...base, ...primero });
  return calcularItem({ ...base, ...primero, ...a, campoEditado: 'pct', pct: '10.5' });
}
let r = cambiarPct({ campoEditado: 'total', total: '1000' });
ok('Total 1000 y luego 10,5%: el total queda fijo', r.total === '1000' && r.subtotal === 904.98 && r.iva === 95.02, r);
r = cambiarPct({ campoEditado: 'subtotal', subtotal: '1000' });
ok('subtotal 1000 y luego 10,5%: el subtotal queda fijo', r.subtotal === '1000' && r.iva === 105 && r.total === 1105, r);
r = cambiarPct({ campoEditado: 'cantidad', cantidad: '10', costo: '100', ultimoMonto: 'total' });
ok('cantidad × costo después del total: manda el subtotal', r.subtotal === 1000 && r.total === 1105, r);
ok('cantidad sin costo no cambia el último monto', calcularItem({ ...base, campoEditado: 'cantidad', cantidad: '3', total: '1000', ultimoMonto: 'total' }).ultimoMonto === 'total');

console.log(`\n${pass} pasados · ${fail} fallidos`);
if (fail > 0) process.exit(1);
