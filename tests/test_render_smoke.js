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
  _mgContratosLotes: [],
  _mgPreciosCache: [],
  _mgTarifasCache: [],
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

console.log(`\n${passed} pasados · ${failed} fallidos`);
if (failed) process.exit(1);
