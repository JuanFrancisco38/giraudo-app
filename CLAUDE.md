# Reglas del proyecto — Giraudo App

## Infraestructura
- La app está en **Vercel** (giraudo-app.vercel.app). La función de IA es `api/claude.js`.
- No hay Netlify. Ignorar cualquier referencia a Netlify en el historial.

## Supabase
- Todo pedido REST pasa por `sb()` (en `js/core.js`) o por `authHeaders()`.
- **Nunca** usar la clave pública (`SUPABASE_KEY`) como `Authorization: Bearer` directamente.
  `sb()` y `authHeaders()` resuelven el token correcto.

## /api/claude
- Todo llamado a `/api/claude` usa `headers: await headersClaude()` (definida en `js/auth.js`).
- **Nunca** `headers: {'Content-Type':'application/json'}` en pedidos a `/api/claude`.

## Tablas nuevas
- Todo archivo SQL de tabla nueva termina con:
  ```sql
  select bloquear_tabla('<tabla>', '<módulo>');
  ```
  Módulos disponibles: `admin`, `ganaderia`, `lluvias`, `tareas`.
  Una tabla nueva sin esto queda abierta a cualquiera.

## Antes de pushear

- Después de editar cualquier archivo `.js`, correr `node --check` en cada uno que se tocó.
  Comando rápido desde la raíz del repo:
  ```
  for f in js/*.js js/*/*.js api/*.js; do node --check "$f" || echo "FALLA $f"; done
  ```
  No pushear si falla alguno.

- Para detectar llamadas a funciones no definidas en un archivo nuevo o editado,
  compará las llamadas contra las funciones globales conocidas:
  ```
  # Funciones globales definidas en todo js/
  grep -rh "^function \|^async function " js/ --include="*.js" \
    | sed 's/^async //' | sed 's/function \([a-zA-Z_][0-9a-zA-Z_]*\).*/\1/' | sort -u > /tmp/definidas.txt

  # Llamadas en el archivo a revisar que no están en ese conjunto
  grep -oP '[a-zA-Z_][a-zA-Z0-9_]*(?=\()' js/contabilidad/alquileres.js | sort -u \
    | comm -23 - /tmp/definidas.txt \
    | grep -vE '^(if|for|while|switch|catch|function|return|typeof|instanceof|new|delete|void|throw|async|await|Date|Number|String|Boolean|Array|Object|Set|Map|Promise|Math|JSON|console|parseInt|parseFloat|isNaN|isFinite|encodeURIComponent|decodeURIComponent|setTimeout|clearTimeout|setInterval|clearInterval|fetch|confirm|alert|prompt|querySelector|querySelectorAll|getElementById|addEventListener|removeEventListener|insertAdjacentHTML|appendChild|createElement|abs|assign|filter|find|forEach|includes|join|keys|map|push|reduce|remove|replace|setItem|getItem|slice|sort|split|then|toFixed|toLowerCase|toUpperCase|trim|has|add|focus|charAt|padStart|getFullYear|getMonth)$'
  ```
  Cualquier nombre que aparezca sin `//` debe estar definido en algún otro `js/*.js`.
  La función de toast es `toast(msg, color)` — **nunca** `showToast`.

## Tests

```
npm install          # solo la primera vez (instala xlsx-js-style como devDependency)
npm test             # corre test_margenes.js y test_alquileres.js
```

- `tests/test_margenes.js` incluye tests de workbook real que requieren `xlsx-js-style`.
  Sin `npm install`, esos tests se saltean con un aviso ⚠ y el resto corre igual.
- Correr siempre antes de pushear.

## Migraciones pendientes de aplicar en Supabase
- `sql/23_trabajos_created_at.sql` — agrega `created_at` a la tabla `trabajos`.
  Requerido por `cargarTrabajos` (desempate de orden estable por fecha).
  Correr en el SQL Editor de Supabase antes de deployar C5.
- `sql/24_tareas.sql` — crea tablas `tareas`, `tarea_pasos`, `tarea_compras`,
  columna `secciones_tareas` en `permisos_usuario`, da acceso a `juanw` y `marcos`.
  Juan ya lo corrió. Dejar anotado para referencia.
- `sql/27_control_arca.sql` — tablas `arca_ignorados` y `arca_controles` (solo admin) para
  "Control con ARCA". Ya aplicada (las tablas responden en Supabase).
- `sql/28_control_arca_historial.sql` — agrega `actualizado_at` y `actualizado_por` a
  `arca_controles` y un índice único (firma, periodo_desde, periodo_hasta). Correr ANTES de
  publicar el historial del control con ARCA. Ya aplicada (las columnas responden en Supabase).
- `sql/26_trabajos_moneda.sql` — columnas para guardar lo cargado en U$S en `trabajo_insumos`,
  `trabajos` (tarifa) y `trabajo_contratista`. Los importes siguen en pesos. Juan ya lo corrió.
- `sql/25_permisos_tareas.sql` — asigna `secciones_tareas` y `landing='tareas'` a marcos
  y juanw; agrega módulo tareas a maxi con `secciones_tareas=['ganaderia']`.
  Correr DESPUÉS de publicar T3 (filtro de sección activo en la app).
- `sql/24b_tareas_creado_por.sql` — agrega columna `creado_por` a `tarea_pasos` y
  `tarea_compras` (la app la envía en los POST de agregar paso/compra). Correr si la
  instancia fue creada con un `24_tareas.sql` anterior que no la incluía. El 24_tareas.sql
  actual ya lo hace con `add column if not exists`, así que sólo hace falta este archivo
  en instalaciones que corrieron la versión vieja.

- `sql/29_alquileres_soja.sql` — series de índice (novillo/soja), desglose de hectáreas en
  contratos y tabla `alquiler_ajustes`. Ya aplicada (las columnas responden en Supabase).

## Alquileres
- El calendario de vencimientos (pestaña Contratos) calcula en `js/contabilidad/alquileres_calendario.js`
  (puro, sin DOM); el dibujo está en `_alqRenderCalendario` de `alquileres.js`. No guarda nada.

## Extractos bancarios
- Solo se guarda y descarga el documento de cada cuenta y período, sin leerlo. Períodos en `js/contabilidad/extractos_calc.js` (puro);
  pantalla en `extractos.js`. Tablas en `sql/30_extractos_bancarios.sql` (solo admin; Juan lo corre en Supabase).

## Proyecciones
- La planilla se calcula en `js/contabilidad/proyecciones_calc.js` (puro). Cada importe se cuenta una sola vez: los alquileres
  salen de sus cuotas, nunca de la boleta (`alquiler_cuota_id`), y los `RUBROS_FIJOS` van solo en "Costos fijos".
- El cuadro "Stock valorizado" es informativo (no entra en el saldo) y se calcula en `js/contabilidad/stock_calc.js` (puro). El plantel
  vigente es `animales_rodeo` con `activo = true` (la tabla `animales` es la vieja), sin los que tienen RENSPA de un propietario que no sea Giraudo, y los precios salen de `precios`.
  Los animales sin peso toman el de `stock_pesos_referencia` (clave `categoria`, sin `id`: `sbTodo(tabla, '', 'categoria')`).

## Permisos de pantallas
- Toda sección nueva se agrega a `SECCION_MODULO` en `js/auth.js`.
  Si no está en el mapa, queda visible solo para admin.
