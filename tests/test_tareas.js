'use strict';
// test_tareas.js — tests de tareas_calc.js

const {
  TAREAS_SECCIONES, TAREAS_PERSONAS,
  tareaProgreso, tareaVencida, tareaFechaLabel,
  tareasOrdenar, tareasOrdenarRealizadas,
  comprasAgrupar, comprasTextoWhatsApp,
  tareaSeccionesVisibles,
  hoyISO, fmtFechaCortaTar, fmtFechaHoraTar, tarPersonaNombre,
} = require('../js/tareas/tareas_calc.js');

let passed = 0, failed = 0;
function ok(nombre, test) {
  try {
    if (test()) { console.log(`  ✅ ${nombre}`); passed++; }
    else        { console.error(`  ❌ ${nombre}`); failed++; }
  } catch(e)   { console.error(`  ❌ ${nombre} — ${e.message}`); failed++; }
}

console.log('\n── tareas_calc.js ──');

// tareaProgreso
ok('progreso: sin pasos → null', () => tareaProgreso({ tarea_pasos: [] }) === null);
ok('progreso: 1/3 hechos', () => {
  const p = tareaProgreso({ tarea_pasos: [{ hecho:true },{hecho:false},{hecho:false}] });
  return p.hechos === 1 && p.total === 3;
});
ok('progreso: todos hechos', () => {
  const p = tareaProgreso({ tarea_pasos: [{ hecho:true },{hecho:true}] });
  return p.hechos === 2 && p.total === 2;
});

// tareaVencida
ok('vencida: sin fecha_limite → false', () => !tareaVencida({ fecha_limite: null }, '2026-12-14'));
ok('vencida: fecha anterior → true', () => tareaVencida({ fecha_limite: '2026-12-13' }, '2026-12-14'));
ok('vencida: fecha igual → false (hoy no es vencida)', () => !tareaVencida({ fecha_limite: '2026-12-14' }, '2026-12-14'));

// tareaFechaLabel
ok('fechaLabel: hoy', () => tareaFechaLabel({ fecha_limite: '2026-12-14' }, '2026-12-14').hoy === true);
ok('fechaLabel: mañana', () => tareaFechaLabel({ fecha_limite: '2026-12-15' }, '2026-12-14').texto === 'Mañana');
ok('fechaLabel: vencida ayer', () => {
  const f = tareaFechaLabel({ fecha_limite: '2026-12-13' }, '2026-12-14');
  return f.vencida === true && f.texto.includes('Venció');
});
ok('fechaLabel: futura con fecha específica', () => {
  const f = tareaFechaLabel({ fecha_limite: '2026-12-20' }, '2026-12-14');
  return !f.vencida && f.texto === '20/12';
});

// tareasOrdenar
{
  const hoy = '2026-12-14';
  const urgente = { prioridad:'urgente', fecha_limite:'2026-12-20', estado:'pendiente', created_at:'2026-12-10T10:00' };
  const normal1 = { prioridad:'normal',  fecha_limite:'2026-12-15', estado:'pendiente', created_at:'2026-12-10T09:00' };
  const normal2 = { prioridad:'normal',  fecha_limite:null,         estado:'pendiente', created_at:'2026-12-11T08:00' };
  const sorted = tareasOrdenar([normal2, normal1, urgente], hoy);
  ok('orden: urgente primero', () => sorted[0] === urgente);
  ok('orden: sin fecha al final', () => sorted[sorted.length-1] === normal2);
  ok('orden: fecha más próxima antes que fecha lejana', () => sorted[1] === normal1);
}

// tareasOrdenarRealizadas
{
  const r1 = { completada_at:'2026-12-10T10:00', created_at:'2026-12-09T08:00' };
  const r2 = { completada_at:'2026-12-14T09:00', created_at:'2026-12-13T07:00' };
  const sorted = tareasOrdenarRealizadas([r1, r2]);
  ok('realizadas: más reciente primero', () => sorted[0] === r2);
}

// comprasAgrupar
{
  const tareas = [
    { id:'t1', titulo:'Mant. camioneta', estado:'pendiente', tarea_compras:[
      { id:'c1', item:'Filtro de aceite', comprado:false, lugar_compra:'Repuestos' },
      { id:'c2', item:'Aceite 15W40',     comprado:false, lugar_compra:'Agronomía' },
    ]},
    { id:'t2', titulo:'Arreglar bebedero', estado:'pendiente', tarea_compras:[
      { id:'c3', item:'Flotante',         comprado:false, lugar_compra:'Ferretería' },
      { id:'c4', item:'Teflón',           comprado:false, lugar_compra:'Ferretería' },
      { id:'c5', item:'Candado',          comprado:false, lugar_compra:'' },
    ]},
    { id:'t3', titulo:'Realizada', estado:'hecha', tarea_compras:[
      { id:'c6', item:'No debe aparecer', comprado:false, lugar_compra:'Ferretería' },
    ]},
  ];
  const grupos = comprasAgrupar(tareas);

  ok('compras: tarjeta hecha no aparece', () => !grupos.some(g => g.items.some(i => i.item === 'No debe aparecer')));
  ok('compras: Ferretería tiene 2 ítems', () => {
    const g = grupos.find(x => x.lugar === 'Ferretería');
    return g && g.items.length === 2;
  });
  ok('compras: sin lugar → "Sin lugar definido"', () => grupos.some(g => g.lugar === 'Sin lugar definido'));
  ok('compras: sin lugar al final', () => grupos[grupos.length-1].lugar === 'Sin lugar definido');
  ok('compras: ítem comprado no aparece', () => {
    const tareas2 = [{ id:'t4', titulo:'X', estado:'pendiente', tarea_compras:[
      { id:'c7', item:'Tornillo', comprado:true, lugar_compra:'Ferretería' }
    ]}];
    const g2 = comprasAgrupar(tareas2);
    return g2.length === 0;
  });
}

// comprasTextoWhatsApp
{
  const grupos = [
    { lugar:'Ferretería', items:[
      { item:'Flotante', cantidad:'1', _tareaTitulo:'Bebedero' },
      { item:'Teflón',  cantidad:null, _tareaTitulo:'Bebedero' },
    ]},
    { lugar:'Agronomía', items:[
      { item:'Glifosato', cantidad:'20 lts', _tareaTitulo:'Pulverizar lote 3' },
    ]},
  ];
  const txt = comprasTextoWhatsApp(grupos, '14/12');
  ok('whatsapp: contiene header con fecha', () => txt.includes('14/12'));
  ok('whatsapp: contiene Ferretería', () => txt.includes('Ferretería'));
  ok('whatsapp: contiene item con cantidad', () => txt.includes('1 Flotante'));
  ok('whatsapp: contiene item sin cantidad', () => txt.includes('- Teflón'));
  ok('whatsapp: contiene nombre de tarjeta', () => txt.includes('Bebedero'));
}

// tareaSeccionesVisibles (firma: secciones_tareas, esAdminBool)
ok('secciones: admin null → 5 (ve administracion)', () => tareaSeccionesVisibles(null, true).length === 5);
ok('secciones: no admin null → 4 sin administracion', () => {
  const v = tareaSeccionesVisibles(null, false);
  return v.length === 4 && !v.some(s => s.id === 'administracion');
});
ok('secciones: no admin [ganaderia] → solo ganaderia', () => {
  const v = tareaSeccionesVisibles(['ganaderia'], false);
  return v.length === 1 && v[0].id === 'ganaderia';
});
ok('secciones: no admin [administracion,campo] → solo campo (administracion bloqueada)', () => {
  const v = tareaSeccionesVisibles(['administracion', 'campo'], false);
  return v.length === 1 && v[0].id === 'campo';
});

// tarPersonaNombre
ok('persona: juanw → Juan W.', () => tarPersonaNombre('juanw') === 'Juan W.');
ok('persona: desconocido → devuelve string', () => tarPersonaNombre('otro') === 'otro');
ok('persona: null → vacío', () => tarPersonaNombre(null) === '');

// fmtFechaCortaTar
ok('fmtFechaCortaTar: 2026-05-01 → 01/05/2026', () => fmtFechaCortaTar('2026-05-01') === '01/05/2026');

console.log(`\n${passed} pasados · ${failed} fallidos`);
if (failed) process.exit(1);
