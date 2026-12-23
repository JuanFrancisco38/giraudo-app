// sbTodo: lee la tabla entera aunque Supabase corte en 1000 filas
const fs = require('fs'), path = require('path');
const core = fs.readFileSync(path.join(__dirname, '../js/core.js'), 'utf8').replace(/\r\n/g, '\n');
const ini = core.indexOf('async function sbTodo(');
const fuente = core.slice(ini, core.indexOf('\n}\n', ini) + 2);

let pass = 0, fail = 0;
function ok(label, cond, extra) {
  if (cond) { pass++; console.log(`  ✅ ${label}`); }
  else { fail++; console.error(`  ❌ ${label}`, extra === undefined ? '' : JSON.stringify(extra)); }
}

// Stub de sb() con N filas y el corte de 1000 del servidor
function armar(n, fallaEn) {
  const pedidos = [];
  const filas = Array.from({ length: n }, (_, i) => ({ id: i }));
  const sb = async (metodo, tabla, datos, query) => {
    pedidos.push(query);
    if (pedidos.length === fallaEn) return null;
    const p = new URLSearchParams(query);
    const desde = Number(p.get('offset')), lim = Math.min(Number(p.get('limit')), 1000);
    return filas.slice(desde, desde + lim);
  };
  return { sbTodo: new Function('sb', `return ${fuente}`)(sb), pedidos };
}

(async () => {
  console.log('\n── sbTodo ──');
  let t = armar(2500);
  const todo = await t.sbTodo('boletas', '?order=fecha.desc');
  ok('2500 filas en 3 pedidos, sin repetir', todo.length === 2500 && t.pedidos.length === 3 && new Set(todo.map(f => f.id)).size === 2500, [todo.length, t.pedidos.length]);
  ok('agrega id al orden', t.pedidos[0] === '?order=fecha.desc,id&limit=1000&offset=0', t.pedidos[0]);
  t = armar(10); await t.sbTodo('boletas');
  ok('sin query ordena por id', t.pedidos[0] === '?order=id&limit=1000&offset=0', t.pedidos[0]);
  t = armar(10); await t.sbTodo('trabajos', '?select=id,x(*)&order=fecha.desc,id.desc&tipo=neq.a');
  ok('respeta select, filtros y un orden que ya tiene id', t.pedidos[0] === '?select=id,x(*)&tipo=neq.a&order=fecha.desc,id.desc&limit=1000&offset=0', t.pedidos[0]);
  t = armar(10); await t.sbTodo('stock_pesos_referencia', '', 'categoria');
  ok('tabla sin id: ordena por su clave', t.pedidos[0] === '?order=categoria&limit=1000&offset=0', t.pedidos[0]);
  t = armar(2000);
  ok('múltiplo exacto de 1000', (await t.sbTodo('boletas')).length === 2000 && t.pedidos.length === 3);
  ok('si falla una página devuelve null', (await armar(2500, 2).sbTodo('boletas')) === null);
  console.log(`\n${pass} pasados · ${fail} fallidos`);
  if (fail > 0) process.exit(1);
})();
