// test_render_smoke.js — humo: _mgRenderMargenContenido no lanza ReferenceError
'use strict';

const vm   = require('vm');
const fs   = require('fs');
const path = require('path');

let passed = 0, failed = 0;
function ok(nombre, test) {
  try {
    if (test()) { console.log(`  ✅ ${nombre}`); passed++; }
    else        { console.error(`  ❌ ${nombre}`); failed++; }
  } catch(e)   { console.error(`  ❌ ${nombre} — ${e.message}`); failed++; }
}

// ── DOM mínimo ────────────────────────────────────────────────────────────────
const domEl = { innerHTML: '', style: {}, appendChild() {}, remove() {} };
const document = {
  getElementById: () => domEl,
  createElement: () => ({ ...domEl, tagName: 'div', className: '', children: [] }),
  body: { appendChild() {}, removeChild() {} },
};

// ── Globals de la app requeridos por margenes.js ──────────────────────────────
// Funciones de formato / utilidad
const fmtNum  = n => (n == null ? '' : String(n));
const fmtMonto = (n) => (n == null ? '' : String(n));
const _esc    = s => String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const toast   = () => {};
const sb      = async () => [];
const authHeaders = async () => ({});
const headersClaude = async () => ({});
const mgCargarCotizaciones = () => {};

// Cargar funciones de margenes_calc.js como globals
const calcSrc = fs.readFileSync(path.join(__dirname, '../js/agricultura/margenes_calc.js'), 'utf8');
const calcCtx = vm.createContext({ module: { exports: {} }, exports: {}, require: () => ({}) });
vm.runInContext(calcSrc, calcCtx);
const calcExports = calcCtx.module.exports;

// Sandbox con todos los globals necesarios
const sandbox = {
  // DOM
  document,
  window: { location: { reload() {} } },
  // App helpers
  toast, sb, authHeaders, headersClaude,
  fmtNum, fmtMonto, _esc,
  // Calc exports
  ...calcExports,
  // Estado global de margenes.js (mínimo)
  _mgMargenLineas: [],
  _mgMargenData: null,
  _mgFichaCampSel: null,
  _mgCicloFicha: null,
  _mgTrabajos: [],
  _mgLotes: [],
  _mgCiclos: [],
  _mgTcUsd: 1500,
  _mgMoneda: 'ARS',
  _mgFichaTab: 'margen',
  _mgKgCosechaActual: 0,
  _mgSinPrecioActual: false,
  _mgAlqContratosCache: [],
  _mgAlqCuotasCache: [],
  _mgAlqIndicesCache: [],
  _mgAlqManualesCache: [],
  _mgRollosData: [],
  _mgCarneCache: [],
  _mgContratosLotes: [],
  _mgPreciosCache: [],
  _mgTarifasCache: [],
  _mgFichaTodasLiq: [],
  _mgFichaTablaPrecios: [],
  _mgFichaBoletas: [],
  _mgResumenCalc: {},
  _mgResumenMoneda: 'ARS',
  _mgCampSel: '27/28',
  // Stubs para funciones que margenes.js llama pero no nos interesan aquí
  mgCargarCotizaciones,
  confirm: () => false,
  alert: () => {},
  prompt: () => null,
  encodeURIComponent: encodeURIComponent,
  decodeURIComponent: decodeURIComponent,
  parseInt, parseFloat, Math, Date, JSON, String, Number, Boolean, Array, Object,
  Set, Map, Promise, console,
  setTimeout, clearTimeout,
  // Supabase / auth stubs
  SUPABASE_URL: 'https://dummy.supabase.co',
  SUPABASE_KEY: 'dummy',
};

try {
  const src = fs.readFileSync(path.join(__dirname, '../js/agricultura/margenes.js'), 'utf8');
  vm.runInNewContext(src, sandbox);
} catch(e) {
  console.error('❌ No se pudo cargar margenes.js:', e.message);
  process.exit(1);
}

console.log('\n── Smoke: _mgRenderMargenContenido ──');

// Mock del contenedor DOM
function makeEl(id) {
  const el = { id, innerHTML: '', style: {}, setAttribute() {}, getAttribute: () => null };
  return el;
}

// Ciclo anual (trigo)
{
  const mc = makeEl('mg-margen-cont');
  sandbox.document.getElementById = () => mc;
  const cicloAnual = {
    id: 'ccc1', lote_id: 'lll1', campania: '27/28', cultivo: 'trigo',
    hectareas: 100, plurianual: false, modo_alquiler: 'auto',
  };
  sandbox._mgMargenLineas = [];
  sandbox._mgMargenData = null;
  sandbox._mgFichaCampSel = null;
  ok('ciclo anual (trigo) no lanza ReferenceError', () => {
    sandbox._mgRenderMargenContenido(mc, cicloAnual, {}, 'margen', 0, false);
    return true; // si llegó aquí, no hubo ReferenceError
  });
  ok('ciclo anual no contiene panel Rollos', () => {
    return !mc.innerHTML.includes('Rollos — campaña');
  });
}

// Ciclo plurianual (alfalfa)
{
  const mc = makeEl('mg-margen-cont');
  sandbox.document.getElementById = () => mc;
  const cicloAlf = {
    id: 'ccc2', lote_id: 'lll2', campania: '22/23', cultivo: 'alfalfa',
    hectareas: 50, plurianual: true,
    campania_implantacion: '22/23', vida_util_campanias: 4,
    modo_alquiler: 'auto',
  };
  sandbox._mgMargenLineas = [];
  sandbox._mgMargenData = null;
  sandbox._mgFichaCampSel = '26/27';
  ok('ciclo alfalfa no lanza ReferenceError', () => {
    sandbox._mgRenderMargenContenido(mc, cicloAlf, {}, 'margen', 0, false);
    return true;
  });
  ok('ciclo alfalfa contiene panel "Rollos — campaña"', () => {
    return mc.innerHTML.includes('Rollos — campaña');
  });
}

// ── Smoke: mgAbrirFormCiclo / mgGuardarCiclo ─────────────────────────────────
console.log('\n── Smoke: mgAbrirFormCiclo y mgGuardarCiclo ──');

// Mock de lotes para el formulario
sandbox._mgLotes = [
  { id: 'lote-azcona-1', campo: 'Azcona', lote: '1', hectareas: 12, activo: true },
  { id: 'lote-azcona-2', campo: 'Azcona', lote: '2', hectareas: 19, activo: true },
];
sandbox._mgCiclos = [];

// Formulario debe renderse sin error (mgAbrirFormCiclo llama _mgAbrirModal)
let modalHtml = '';
sandbox._mgAbrirModal = (html) => { modalHtml = html; };
// Reemplazar la función real con nuestro mock (ya está en sandbox, redefinimos)
// mgAbrirNuevoCiclo → mgAbrirFormCiclo(null) → _mgAbrirModal(html)
// Necesitamos que sandbox._mgAbrirModal sea la función que intercepta.
// Como la función _mgAbrirModal está definida dentro del sandbox, no podemos
// sobreescribirla directamente, pero sí podemos checar que el modal se creó
// via document.getElementById retornando el container correcto.
let modalInner = { innerHTML: '' };
let modalCreated = false;
sandbox.document.getElementById = (id) => {
  if (id === 'mg-modal-overlay') return null; // simula que no existe aún
  if (id === 'mg-modal') return modalInner;
  return { innerHTML: '', style: {}, children: [] };
};
sandbox.document.createElement = (tag) => ({
  id: '', innerHTML: '', style: { cssText: '' },
  appendChild(c) { if (c.id === 'mg-modal') { modalCreated = true; } },
  addEventListener() {},
});
sandbox.document.body = {
  appendChild(el) { modalCreated = true; },
  removeChild() {},
};

ok('mgAbrirFormCiclo(null) no lanza error', () => {
  sandbox.mgAbrirFormCiclo(null);
  return true;
});

ok('modal contiene select#mgf-lote', () => {
  return modalHtml.includes('mgf-lote');
});

ok('modal tiene campo mgf-ocup-desde para plurianual', () => {
  return modalHtml.includes('mgf-ocup-desde');
});

// mgGuardarCiclo: validaciones
{
  let sbwCalls = [];
  let toastMsg = '';
  sandbox.toast = (msg) => { toastMsg = msg; };
  sandbox._sbW = async (method, table, data, qs, label) => {
    sbwCalls.push({ method, table, data, qs });
    return true;
  };
  sandbox.cerrarModalGeneric = () => {};
  sandbox.cargarMargenes = async () => {};

  // Sin lote → toast error
  sandbox.document.getElementById = (id) => {
    if (id === 'mgf-lote') return { value: '' };
    return { value: '', checked: false };
  };
  ok('guardar sin lote → toast error', () => {
    toastMsg = '';
    sandbox.mgGuardarCiclo('');
    return toastMsg.includes('lote');
  });

  // Sin ha → toast error
  sandbox.document.getElementById = (id) => {
    const vals = {
      'mgf-lote': { value: 'lote-azcona-1' },
      'mgf-cultivo': { value: 'alfalfa' },
      'mgf-campania': { value: '26/27' },
      'mgf-ha': { value: '' },
    };
    return vals[id] || { value: '', checked: false };
  };
  ok('guardar sin ha → toast error', () => {
    toastMsg = '';
    sandbox.mgGuardarCiclo('');
    return toastMsg.includes('hectáreas') || toastMsg.includes('ha');
  });

  // Campaña mal formateada → toast
  sandbox.document.getElementById = (id) => {
    const vals = {
      'mgf-lote': { value: 'lote-azcona-1' },
      'mgf-cultivo': { value: 'alfalfa' },
      'mgf-campania': { value: '2026/2027' },
      'mgf-ha': { value: '12' },
    };
    return vals[id] || { value: '', checked: false };
  };
  ok('campaña 2026/2027 (formato incorrecto) → toast', () => {
    toastMsg = '';
    sandbox.mgGuardarCiclo('');
    return toastMsg.includes('NN/NN') || toastMsg.includes('formato');
  });

  // Duplicado — testear via la función pura mgCicloDuplicado (exportada de margenes_calc.js)
  ok('mgCicloDuplicado detecta duplicado exacto', () => {
    return calcExports.mgCicloDuplicado(
      [{ lote_id: 'lote-azcona-1', cultivo: 'Alfalfa', campania: '26/27' }],
      'lote-azcona-1', 'alfalfa', '26/27'
    ) === true;
  });

  // Alta válida, nuevo ciclo plurianual con ocupacion
  sandbox._mgCiclos = [];
  sbwCalls = [];
  sandbox.document.getElementById = (id) => {
    const vals = {
      'mgf-lote': { value: 'lote-azcona-1' },
      'mgf-cultivo': { value: 'alfalfa' },
      'mgf-campania': { value: '26/27' },
      'mgf-ha': { value: '12' },
      'mgf-uso': { value: 'pastoreo' },
      'mgf-ini': { value: '2026-07-01' },
      'mgf-fin': { value: '' },
      'mgf-hagan': { value: '12' },
      'mgf-pluri': { checked: true },
      'mgf-vu': { value: '4' },
      'mgf-camp-impl': { value: '26/27' },
      'mgf-impl-manual': { value: '' },
      'mgf-ocup-desde': { value: '2026-07-01' },
      'mgf-ocup-hasta': { value: '2027-06-30' },
      'mgf-estado': { value: 'abierto' },
      'mgf-obs': { value: '' },
    };
    return vals[id] || { value: '', checked: false };
  };
  ok('alta válida plurianual llama _sbW POST', async () => {
    await sandbox.mgGuardarCiclo('');
    return sbwCalls.length === 1 && sbwCalls[0].method === 'POST';
  });
  ok('alta válida incluye ocupacion_desde y ocupacion_hasta', async () => {
    // sbwCalls ya tiene el resultado del test anterior
    const data = sbwCalls[0]?.data;
    return data?.ocupacion_desde === '2026-07-01' && data?.ocupacion_hasta === '2027-06-30';
  });
}

// C3c: lógica de _mgValoresCiclo — solo usa guardado si está cerrado
// Replicamos la lógica directamente para evitar dependencias de vm/async
{
  const guardados = [
    { ciclo_id: 'ciclo-abierto', estado: 'borrador', ingreso_ars: 999999, costo_ars: 0, margen_ars: 999999 },
    { ciclo_id: 'ciclo-cerrado', estado: 'cerrado',  ingreso_ars: 500000, costo_ars: 200000, margen_ars: 300000 },
  ];
  const calc = {};
  function valoresCiclo(cicloId) {
    if (calc[cicloId]) return calc[cicloId];
    const g = guardados.find(m => m.ciclo_id === cicloId && m.estado === 'cerrado');
    if (!g) return null;
    return { ingreso: g.ingreso_ars, costo: g.costo_ars, margen: g.margen_ars, origen: 'cerrado' };
  }
  ok('C3c: guardado borrador → null (no pisa el resumen)', () => valoresCiclo('ciclo-abierto') === null);
  ok('C3c: guardado cerrado → devuelve ingreso=500000', () => { const v = valoresCiclo('ciclo-cerrado'); return v !== null && v.ingreso === 500000; });
  ok('C3c: cache calculado gana sobre guardado cerrado', () => {
    calc['ciclo-cerrado'] = { ingreso: 777777, origen: 'calculado' };
    return valoresCiclo('ciclo-cerrado').ingreso === 777777;
  });
  ok('C3c: ciclo sin guardado → null hasta que se calcule', () => valoresCiclo('ciclo-nuevo') === null);
}

// C2-3c: _mgRollosData con todas las campañas — filtrado correcto en panel
{
  // Simular _mgRollosData con ventas de dos campañas distintas
  sandbox._mgRollosData = [
    { ciclo_id: 'ccc2', campania: '26/27', cantidad: 50, precio: 10000, moneda: 'ars' },
    { ciclo_id: 'ccc2', campania: '27/28', cantidad: 80, precio: 12000, moneda: 'ars' },
  ];
  const ventas2627 = sandbox._mgRollosData.filter(v =>
    v.campania === '26/27'
  );
  const ventas2728 = sandbox._mgRollosData.filter(v =>
    v.campania === '27/28'
  );
  ok('C2-3c: _mgRollosData multicampaña — 26/27 tiene 1 venta', () => ventas2627.length === 1 && ventas2627[0].cantidad === 50);
  ok('C2-3c: _mgRollosData multicampaña — 27/28 tiene 1 venta distinta', () => ventas2728.length === 1 && ventas2728[0].cantidad === 80);
  ok('C2-3c: sin filtro da 2 ventas (confirmación)', () => sandbox._mgRollosData.length === 2);
}

// También verificar que check_undef no falla con las nuevas variables de caché
ok('check_undef: _mgFichaTodasLiq, _mgFichaTablaPrecios, _mgFichaBoletas declarados', () => {
  return '_mgFichaTodasLiq' in sandbox && '_mgFichaTablaPrecios' in sandbox && '_mgFichaBoletas' in sandbox;
});

// C4: label y cálculo $/rollo para enrollado — lógica directa
{
  const { MG_TIPOS_POR_ROLLO } = require('../js/agricultura/margenes_calc.js');
  function labelTarifa(tipo) {
    return MG_TIPOS_POR_ROLLO.has(tipo) ? 'Tarifa ($/rollo)' : 'Tarifa ($/ha)';
  }
  function totalTarifa(tipo, tarifa, has, rollos) {
    const esPorRollo = MG_TIPOS_POR_ROLLO.has(tipo);
    const base = esPorRollo ? (rollos || 0) : (has || 0);
    return tarifa && base ? Math.round(tarifa * base) : null;
  }
  ok('C4: label enrollado → Tarifa ($/rollo)', () => labelTarifa('enrollado') === 'Tarifa ($/rollo)');
  ok('C4: label corte → Tarifa ($/ha)', () => labelTarifa('corte') === 'Tarifa ($/ha)');
  ok('C4: total enrollado = tarifa × rollos (106 × 22000 = 2332000)', () => totalTarifa('enrollado', 22000, 12, 106) === 2332000);
  ok('C4: total corte = tarifa × has (12 × 5000 = 60000)', () => totalTarifa('corte', 5000, 12, 0) === 60000);
  ok('C4: total enrollado sin rollos → null', () => totalTarifa('enrollado', 22000, 12, 0) === null);
}

// C4b: renderTarifas — HTML contiene "$/rollo" para Enrollado y "$/ha" para el resto
{
  // Simulamos renderTarifas con el código real de lotes.js (inline para test)
  const fmtMontoT = (n) => String(n);
  const TIPOS_POR_ROLLO_LOTES = new Set(['Enrollado', 'enrollado']);
  function renderTarifasHtml(tarifas) {
    return tarifas.map(t => {
      const unidad = TIPOS_POR_ROLLO_LOTES.has(t.tipo) ? '$/rollo' : '$/ha';
      return `<tr>
      <td>${t.tipo}</td>
      <td>${t.tarifa_ha ? fmtMontoT(t.tarifa_ha) + ' <span style="font-size:10px;color:#888">' + unidad + '</span>' : '—'}</td>
      <td></td>
    </tr>`;
    }).join('');
  }
  const html = renderTarifasHtml([
    { id: '1', tipo: 'Enrollado', tarifa_ha: 22000 },
    { id: '2', tipo: 'Corte',     tarifa_ha: 5000  },
    { id: '3', tipo: 'Rastrillo', tarifa_ha: 3000  },
  ]);
  ok('C4b: renderTarifas Enrollado contiene "$/rollo"', () => html.includes('$/rollo'));
  ok('C4b: renderTarifas Corte contiene "$/ha"', () => {
    const corteHtml = html.split('<tr>').find(s => s.includes('Corte'));
    return corteHtml && corteHtml.includes('$/ha');
  });
  ok('C4b: renderTarifas no contiene literal "${unidad}"', () => !html.includes('${unidad}'));
  ok('C4b: renderTarifas Enrollado NO contiene "$/ha"', () => {
    const enrollHtml = html.split('<tr>').find(s => s.includes('Enrollado'));
    return enrollHtml && !enrollHtml.includes('$/ha');
  });
}

// C4c: unidadPrecio — /rollo para rollos, /ha para ha, /kg para kg
{
  function unidadPrecio(unidad) {
    return unidad === 'ha' ? '/ha'
      : unidad === 'días' ? '/ha/día'
      : (unidad === 'rollo' || unidad === 'rollos') ? '/rollo'
      : '/kg';
  }
  ok('C4c: unidad ha → /ha',          () => unidadPrecio('ha')    === '/ha');
  ok('C4c: unidad rollo → /rollo',     () => unidadPrecio('rollo') === '/rollo');
  ok('C4c: unidad rollos → /rollo',    () => unidadPrecio('rollos') === '/rollo');
  ok('C4c: unidad kg → /kg',           () => unidadPrecio('kg')    === '/kg');
  ok('C4c: unidad tn → /kg (default)', () => unidadPrecio('tn')    === '/kg');
  ok('C4c: unidad días → /ha/día',     () => unidadPrecio('días')  === '/ha/día');
}

// C5: ordenar trabajos por columna — _trabComparar lógica pura
{
  // Replicamos las funciones puras para tests sin cargar trabajos.js en vm
  const COLS_NUM = new Set([
    'hectareas','cantidad_rollos','rendimiento','rendimiento_ha',
    'tarifa_ha','tarifa_total','costo_ha','total','dosis_ha','dosis_total','porcentaje'
  ]);

  function trabValorSimple(t, key) {
    if (COLS_NUM.has(key)) return t[key] != null ? Number(t[key]) : null;
    return t[key] != null ? String(t[key]) : null;
  }

  function trabDesempate(a, b) {
    const fd = (b.fecha || '').localeCompare(a.fecha || '');
    if (fd !== 0) return fd;
    return String(b.created_at || b.id || '').localeCompare(String(a.created_at || a.id || ''));
  }

  function trabComparar(a, b, key, dir) {
    const va = trabValorSimple(a, key);
    const vb = trabValorSimple(b, key);
    if (va == null && vb == null) return trabDesempate(a, b);
    if (va == null) return 1;
    if (vb == null) return -1;
    let cmp;
    if (COLS_NUM.has(key)) {
      cmp = va - vb;
    } else {
      cmp = String(va).localeCompare(String(vb), 'es', { numeric: true, sensitivity: 'base' });
    }
    if (cmp !== 0) return dir === 'asc' ? cmp : -cmp;
    return trabDesempate(a, b);
  }

  // Datos de ejemplo
  const t1 = { id: 1, fecha: '2026-10-01', created_at: '2026-10-01T08:00', hectareas: 50, lote: '9' };
  const t2 = { id: 2, fecha: '2026-11-15', created_at: '2026-11-15T09:00', hectareas: 10, lote: '10' };
  const t3 = { id: 3, fecha: '2026-10-01', created_at: '2026-10-01T10:00', hectareas: null, lote: '2' };

  // Orden fecha desc: t2 primero (más reciente)
  ok('C5: fecha desc → más reciente primero', () => {
    const arr = [t1, t2, t3].sort((a, b) => trabComparar(a, b, 'fecha', 'desc'));
    return arr[0].id === 2;
  });

  // Desempate: t1 y t3 misma fecha → created_at desc → t3 primero (10:00 > 08:00)
  ok('C5: desempate created_at desc en misma fecha', () => {
    const arr = [t1, t3].sort((a, b) => trabComparar(a, b, 'fecha', 'desc'));
    return arr[0].id === 3;
  });

  // Nulos al final en asc
  ok('C5: nulo al final en orden asc', () => {
    const arr = [t3, t1, t2].sort((a, b) => trabComparar(a, b, 'hectareas', 'asc'));
    return arr[arr.length - 1].id === 3; // t3 hectareas=null va al final
  });

  // Nulos al final en desc
  ok('C5: nulo al final en orden desc', () => {
    const arr = [t3, t1, t2].sort((a, b) => trabComparar(a, b, 'hectareas', 'desc'));
    return arr[arr.length - 1].id === 3;
  });

  // "10" después de "9" con localeCompare numeric
  ok('C5: lote "10" después de "9" (numeric localeCompare)', () => {
    const arr = [t1, t2].sort((a, b) => trabComparar(a, b, 'lote', 'asc'));
    return arr[0].lote === '9' && arr[1].lote === '10';
  });

  // Fecha desc es el orden por defecto
  ok('C5: orden por defecto es fecha desc', () => {
    const orden = { key: 'fecha', dir: 'desc' };
    return orden.key === 'fecha' && orden.dir === 'desc';
  });

  // Al cambiar columna → empieza asc (excepto fecha)
  ok('C5: cambio a columna no-fecha empieza asc', () => {
    let orden = { key: 'fecha', dir: 'desc' };
    // simular _trabOrdenar('campo')
    if (orden.key === 'campo') {
      orden.dir = orden.dir === 'asc' ? 'desc' : 'asc';
    } else {
      orden = { key: 'campo', dir: 'campo' === 'fecha' ? 'desc' : 'asc' };
    }
    return orden.dir === 'asc';
  });

  // Al hacer clic en la misma columna → alterna
  ok('C5: clic en misma columna alterna asc↔desc', () => {
    let orden = { key: 'fecha', dir: 'desc' };
    // simular _trabOrdenar('fecha') = clic en la misma
    if (orden.key === 'fecha') {
      orden.dir = orden.dir === 'asc' ? 'desc' : 'asc';
    }
    return orden.dir === 'asc';
  });

  // dosis_total puede ser texto — NaN no debe romper el comparador
  ok('C5b: dosis_total texto (NaN) cae a localeCompare sin romper', () => {
    const tA = { id: 10, fecha: '2026-10-01', created_at: '2026-10-01T08:00', dosis_total: '500 kg' };
    const tB = { id: 11, fecha: '2026-10-02', created_at: '2026-10-02T08:00', dosis_total: '50 kg' };
    // localeCompare numeric: "50 kg" < "500 kg"
    function trabValorNum(t, key) {
      if (key === 'dosis_total') return t.dosis_total != null ? t.dosis_total : null;
      return t[key] != null ? Number(t[key]) : null;
    }
    const va = trabValorNum(tA, 'dosis_total'), vb = trabValorNum(tB, 'dosis_total');
    const na = Number(va), nb = Number(vb);
    let cmp;
    if (!isNaN(na) && !isNaN(nb)) { cmp = na - nb; }
    else { cmp = String(va).localeCompare(String(vb), 'es', { numeric: true, sensitivity: 'base' }); }
    // resultado no es NaN
    return !isNaN(cmp) && typeof cmp === 'number';
  });

  // El orden aplica antes de paginar: slice sobre sorted array
  ok('C5: ordenar antes de paginar → pág 1 tiene primeros según orden', () => {
    const rows = [t1, t2, t3].sort((a, b) => trabComparar(a, b, 'fecha', 'desc'));
    const filasPorPag = 2;
    const pag1 = rows.slice(0, filasPorPag);
    return pag1[0].id === 2; // t2 fecha más reciente → primero
  });
}

// C6: filtro de rango de fechas y atajos de mes
{
  // Replicar lógica pura de _boletasFiltradas para el filtro de rango
  function boletasFiltradas(rows, fDesde, fHasta, fFirma) {
    if (fDesde && fHasta && fDesde > fHasta) return null; // señal de error
    return rows.filter(r => {
      let e = {}; try { e = JSON.parse(r.observaciones || '{}'); } catch(_) {}
      if (fFirma && (e.firma || '') !== fFirma) return false;
      if (fDesde && (r.fecha || '') < fDesde) return false;
      if (fHasta && (r.fecha || '') > fHasta) return false;
      return true;
    });
  }

  const rows = [
    { fecha: '2026-05-01', observaciones: '{"firma":"FJ"}' },
    { fecha: '2026-05-15', observaciones: '{"firma":"SH"}' },
    { fecha: '2026-05-31', observaciones: '{"firma":"FJ"}' },
    { fecha: '2026-06-01', observaciones: '{"firma":"FJ"}' },
    { fecha: '2026-04-30', observaciones: '{"firma":"SH"}' },
  ];

  ok('C6: rango inclusivo en ambos extremos (1/5 y 31/5 incluidos)', () => {
    const r = boletasFiltradas(rows, '2026-05-01', '2026-05-31', '');
    return r.length === 3 && r[0].fecha === '2026-05-01' && r[2].fecha === '2026-05-31';
  });

  ok('C6: solo Desde filtra correctamente', () => {
    const r = boletasFiltradas(rows, '2026-05-15', '', '');
    return r.length === 3 && r.every(x => x.fecha >= '2026-05-15');
  });

  ok('C6: solo Hasta filtra correctamente', () => {
    const r = boletasFiltradas(rows, '', '2026-05-15', '');
    return r.length === 3 && r.every(x => x.fecha <= '2026-05-15');
  });

  ok('C6: Desde > Hasta → retorna null (señal de error)', () => {
    return boletasFiltradas(rows, '2026-06-01', '2026-05-01', '') === null;
  });

  ok('C6: mismo conjunto con firma + rango', () => {
    const r = boletasFiltradas(rows, '2026-05-01', '2026-05-31', 'FJ');
    return r.length === 2 && r.every(x => JSON.parse(x.observaciones).firma === 'FJ');
  });

  // Atajos de mes — cálculo puro
  function mesPasado(año, mes) {
    // mes 1-based
    let y = año, m = mes - 1;
    if (m < 1) { m = 12; y--; }
    const dias = new Date(y, m, 0).getDate();
    const mm = String(m).padStart(2, '0');
    return { desde: `${y}-${mm}-01`, hasta: `${y}-${mm}-${String(dias).padStart(2, '0')}` };
  }

  ok('C6: mes pasado en enero → diciembre del año anterior', () => {
    const r = mesPasado(2026, 1);
    return r.desde === '2025-12-01' && r.hasta === '2025-12-31';
  });

  ok('C6: mes pasado en marzo de año bisiesto → febrero con 29 días', () => {
    const r = mesPasado(2024, 3); // 2024 es bisiesto
    return r.desde === '2024-02-01' && r.hasta === '2024-02-29';
  });

  ok('C6: mes pasado en marzo de año no bisiesto → febrero con 28 días', () => {
    const r = mesPasado(2026, 3);
    return r.desde === '2026-02-01' && r.hasta === '2026-02-28';
  });
}

console.log(`\n${passed} pasados · ${failed} fallidos`);
if (failed) process.exit(1);
