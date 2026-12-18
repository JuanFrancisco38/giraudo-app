// Tests de la conversión $ / U$S del formulario de trabajo
const m = require('../js/agricultura/trabajos_moneda');

let pass = 0, fail = 0;
function ok(label, cond) {
  if (cond) { pass++; console.log(`  ✅ ${label}`); }
  else { fail++; console.error(`  ❌ ${label}`); }
}

console.log('\n── moneda del formulario de trabajo ──');
ok('USD 4 a 1450 → 5800', m.monedaAPesos(4, 'USD', 1450) === 5800);
ok('pesos quedan igual, sin dólar', m.monedaAPesos(5800, 'ARS', 0) === 5800);
ok('USD sin dólar → null', m.monedaAPesos(4, 'USD', 0) === null);
ok('redondea a pesos enteros', m.monedaAPesos(5.8, 'USD', 1450.55) === 8413);
ok('sin importe → null', m.monedaAPesos(null, 'USD', 1450) === null);

const campos = m.insumoMonedaCampos('ARS', 100, 200, 1450);
ok('insumo en pesos: ARS y *_ingreso null', campos.moneda_ingreso === 'ARS' && campos.precio_unit_ingreso === null && campos.total_ingreso === null && campos.tc_ingreso === null);
ok('tarifa vacía en U$S se guarda como ARS', m.tarifaMonedaCampos('USD', null, 1450).tarifa_moneda === 'ARS');
ok('tarifa USD guarda original y dólar', (() => { const t = m.tarifaMonedaCampos('USD', 20, 1450); return t.tarifa_moneda === 'USD' && t.tarifa_ingreso === 20 && t.tarifa_tc === 1450; })());
ok('contratista en pesos: *_ingreso null', m.contratistaMonedaCampos('ARS', 900, 1450).costo_ingreso === null);

const usd = m.insumoDeLote({ moneda: 'USD', precio: 5.8, total: 1740, dosisNum: 3, unidad: 'lt' }, 100, 1450, t => t);
ok('lote USD: cantidad', usd.cantidad === '300 lt');
ok('lote USD: total original 1740', usd.total_ingreso === 1740);
ok('lote USD: costo en pesos', usd.costo_total === 2523000);
ok('lote USD: precio y dólar originales', usd.precio_unit_ingreso === 5.8 && usd.tc_ingreso === 1450 && usd.moneda_ingreso === 'USD');
const ars = m.insumoDeLote({ moneda: 'ARS', precio: 1000, total: 300000, dosisNum: 3, unidad: 'lt' }, 100, 0, t => t);
ok('lote pesos: igual que antes', ars.costo_total === 300000 && ars.moneda_ingreso === 'ARS' && ars.total_ingreso === null);
const sinDosis = m.insumoDeLote({ moneda: 'USD', total: 10.5, cantidad: '2 lt' }, 100, 1000, t => t / 2);
ok('sin dosis: reparte en centavos', sinDosis.total_ingreso === 5.25 && sinDosis.costo_total === 5250);

console.log(`\n${pass} pasados · ${fail} fallidos`);
if (fail > 0) process.exit(1);
