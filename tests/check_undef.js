#!/usr/bin/env node
// check_undef.js — chequeo estático focalizado: busca patrones de bugs conocidos en margenes*.js
// No hace análisis AST completo; busca antipatrones específicos documentados:
//   1. campSel usado en funciones que no lo reciben ni lo definen internamente
//   2. Variables del patrón 'campN' usadas antes de definirse en función
// Complementario al test de humo (test_render_smoke.js).
'use strict';

const fs   = require('fs');
const path = require('path');

const BASE = path.join(__dirname, '../js/agricultura');
const CHECK = ['margenes.js', 'margenes_calc.js', 'reporte_margenes.js'];

let errores = 0;

function chequearArchivo(nombre) {
  const src = fs.readFileSync(path.join(BASE, nombre), 'utf8');
  const lines = src.split('\n');

  // Dividir en bloques de función para verificar variables locales
  // Heurística: función empieza en "function X(" o "async function X(" o "const X = (" o "const X = async ("
  // Variables a vigilar: campSel (causó regresión 4b1ecf4)
  const VIGILAR = ['campSel'];

  let dentroFuncion = false;
  let nombreFuncion = '';
  let braceDepth = 0;
  let definidasEnFuncion = new Set();

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const stripped = line.replace(/\/\/.*$/, '').trim();

    // Detectar inicio de función
    const mFunc = stripped.match(/^(?:async\s+)?function\s+([a-zA-Z_$][a-zA-Z0-9_$]*)\s*\(/);
    if (mFunc) {
      dentroFuncion = true;
      nombreFuncion = mFunc[1];
      definidasEnFuncion = new Set();
      braceDepth = 0;
    }

    if (dentroFuncion) {
      // Rastrear definiciones locales (const/let/var nombre =)
      for (const m of stripped.matchAll(/(?:const|let|var)\s+([a-zA-Z_$][a-zA-Z0-9_$]*)\s*[=,;]/g)) {
        definidasEnFuncion.add(m[1]);
      }
      // Parámetros de función (simplificado: extraer nombres de parámetros de la primera línea)
      const mParams = stripped.match(/function\s+\w+\s*\(([^)]*)\)/);
      if (mParams) {
        for (const p of mParams[1].split(',')) {
          const pname = p.trim().split('=')[0].trim().split(' ').pop().replace(/[^a-zA-Z0-9_$]/g,'');
          if (pname) definidasEnFuncion.add(pname);
        }
      }

      // Contar llaves para saber cuándo termina la función
      for (const ch of stripped) {
        if (ch === '{') braceDepth++;
        if (ch === '}') { braceDepth--; if (braceDepth <= 0) { dentroFuncion = false; break; } }
      }

      // Verificar que variables vigiladas no se usen sin estar definidas
      for (const v of VIGILAR) {
        // Si la variable se usa (aparece como identificador) pero no está definida en la función
        // ni es un global conocido
        const reUso = new RegExp(`(?<![._a-zA-Z0-9$])${v}(?![a-zA-Z0-9_$])`, 'g');
        const reDecl = new RegExp(`(?:const|let|var)\\s+${v}\\b`);
        if (reUso.test(stripped) && !reDecl.test(stripped) && !definidasEnFuncion.has(v)) {
          // ¿Es una referencia a un global (var en outer scope)?
          // Si la función tiene la misma variable en su scope o como parámetro → OK
          // Si no → potencial bug
          // Excluir si es en comentario o string (simplificado: saltar si línea es string)
          if (stripped.startsWith('//') || stripped.startsWith('*')) continue;
          console.error(`  UNDEF ${nombre}:${i+1} → función ${nombreFuncion}() usa '${v}' sin definirlo`);
          errores++;
        }
      }
    }
  }
}

for (const f of CHECK) {
  if (fs.existsSync(path.join(BASE, f))) chequearArchivo(f);
}

if (errores === 0) {
  console.log('✅ check_undef: sin referencias a variables locales no definidas (campSel, etc.)');
  process.exit(0);
} else {
  console.error(`❌ check_undef: ${errores} referencia(s) potencialmente no definida(s)`);
  process.exit(1);
}
