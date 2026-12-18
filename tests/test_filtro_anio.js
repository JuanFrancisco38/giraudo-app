// Tests del filtro por año (funciones puras)
const A = require('../js/filtro_anio');

let pass = 0, fail = 0;
function ok(label, cond, extra) {
  if (cond) { pass++; console.log(`  ✅ ${label}`); }
  else { fail++; console.error(`  ❌ ${label}`, extra === undefined ? '' : JSON.stringify(extra)); }
}

const HOY = new Date(2027, 0, 2);
const filas = [{ fecha: '2026-01-01', monto: 10 }, { fecha: '2026-12-31', monto: 5 }, { fecha: '2025-06-30', monto: 1 }, { fecha: null, monto: 2 }];

console.log('\n── Filtro por año ──');
ok('año en curso el 2/1/2027', A.anioActual(HOY) === '2027');
ok('del más nuevo al más viejo, con el actual aunque esté vacío', A.aniosDe(filas, undefined, HOY).join() === '2027,2026,2025');
ok('2027 vacío', A.filtrarPorAnio(filas, '2027').length === 0);
ok('2026 incluye el 1/1 y el 31/12', A.filtrarPorAnio(filas, '2026').length === 2);
ok('"Todos" incluye las sin fecha', A.filtrarPorAnio(filas, '').length === 4);
const r = A.resumenPorAnio(A.aniosDe(filas, undefined, HOY), filas);
ok('cantidad y total por tarjeta, "Todos" al final',
  JSON.stringify(r.map(t => [t.anio, t.cant, t.total])) === '[["2027",0,0],["2026",2,15],["2025",1,1],["",4,18]]', r);

console.log(`\n${pass} pasados · ${fail} fallidos`);
if (fail > 0) process.exit(1);
