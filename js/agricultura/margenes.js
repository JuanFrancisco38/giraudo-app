// margenes.js — UI de Márgenes brutos por lote (Fase A)

// ── Helpers de acceso a Supabase ──────────────────────────────────────────────

// Lectura segura: siempre devuelve array (nunca null).
// Las tablas que crecen se leen enteras; el resto (y lo que ya pide limit) de una vez
const MG_TABLAS_GRANDES = ['boletas', 'liquidaciones_granos', 'lote_ciclos', 'margenes_lote', 'alquiler_cuotas'];
async function _mgGet(table, query) {
  const entera = MG_TABLAS_GRANDES.includes(table) && !/[?&](limit=|id=eq\.)/.test(query);
  return (await (entera ? sbTodo(table, query) : sb('GET', table, null, query))) || [];
}

// Escritura con error visible: si sb() devuelve null muestra toast rojo.
async function _sbW(method, table, data, query, contexto) {
  const r = await sb(method, table, data, query);
  if (r === null) {
    toast(`No se pudo guardar (${contexto || table}). Revisá tu conexión o contactá soporte.`, 'var(--rojo)');
  }
  return r;
}

// ── Estado global ─────────────────────────────────────────────────────────────
let _mgLotes       = [];  // lotes propios activos (filtrado por MG_CAMPOS_PROPIOS)
let _mgTodosLotes  = [];  // todos los lotes (para diagnóstico)
let _mgTodosTrabajos = []; // todos los trabajos (sin filtrar)
let _mgTrabajos    = [];  // trabajos de lotes propios
let _mgCiclos      = [];  // ciclos guardados en DB
let _mgCampSel     = '';  // campaña seleccionada en el resumen
let _mgCicloFicha  = null; // ciclo abierto en la ficha
let _mgMargenesGuardados = []; // filas de margenes_lote cargadas al iniciar
let _mgResumenCalc = {}; // cache: { [cicloId]: { ingreso, costo, margen, ... } }
let _mgResumenMoneda = 'ARS'; // moneda elegida en el resumen de campaña
let _mgFichaCampSel  = null;  // campaña seleccionada dentro de la ficha (plurianual)
let _mgRollosData    = [];    // filas de margen_rollos del ciclo/campaña actual
let _mgCarneCache    = [];    // filas de margen_carne de todos los ciclos cargados
let _mgContratosLotes = [];   // filas de alquiler_contrato_lotes
let _mgPreciosCache  = [];    // filas de margen_precios (precios de referencia)
let _mgMercadoCache  = [];    // filas de `precios` (mercado), sugerido cuando falta el estimado
let _mgFichaTodasLiq = [];   // todasLiquidaciones de la última ficha cargada
let _mgFichaTablaPrecios = []; // tabla_precios de la última ficha cargada
let _mgFichaBoletas  = [];   // boletas de la última ficha cargada

// mgNombreCanonCampo está definida en margenes_calc.js (cargada antes)

// Carga todos los trabajos con paginación (Supabase limita a 1000 por request)
async function _mgCargarTodosTrabajos(selectStr) {
  return (await sbTodo('trabajos', `${selectStr}&order=fecha.asc`)) || [];
}

// ── Carga principal ───────────────────────────────────────────────────────────

async function cargarMargenes() {
  const hoy = new Date();
  const mes = hoy.getMonth() + 1;
  const ano = hoy.getFullYear();
  _mgCampSel = mes >= 7
    ? `${String(ano).slice(-2)}/${String(ano + 1).slice(-2)}`
    : `${String(ano - 1).slice(-2)}/${String(ano).slice(-2)}`;

  _mgRenderCargando();

  const selectTrabajos = '?select=id,fecha,tipo_labor,cultivo,campania,hectareas,tarifa_ha,cantidad_rollos,rendimiento,lote_id,origen_id,trabajo_insumos(insumo,cantidad,costo_total),trabajo_maquinaria(tarifa_gasoil,cobro_total_pesos,maquinaria(nombre),empleados(nombre)),trabajo_contratista(costo,partes(nombre))';

  const [todosLotes, ciclos, margenesGuardados, todosTrabajos] = await Promise.all([
    _mgGet('lotes', '?order=campo,lote'),
    _mgGet('lote_ciclos', '?order=campania.desc,created_at.asc'),
    _mgGet('margenes_lote', '?select=id,ciclo_id,ingreso_ars,costo_ars,margen_ars,margen_ha_ars,ingreso_usd,costo_usd,margen_usd,margen_ha_usd,tc_usd,estado,incompleto'),
    _mgCargarTodosTrabajos(selectTrabajos),
  ]);

  _mgTodosLotes  = todosLotes;
  _mgTodosTrabajos = todosTrabajos;
  _mgCiclos      = ciclos;
  _mgMargenesGuardados = margenesGuardados || [];
  _mgResumenCalc = {};

  // Lotes propios activos = sin propietario_id + activo (sin filtrar por nombre)
  _mgLotes = _mgTodosLotes.filter(l => !l.propietario_id && l.activo !== false);
  const lotesPropiosIds = new Set(_mgLotes.map(l => l.id));
  _mgTrabajos = todosTrabajos.filter(t => lotesPropiosIds.has(t.lote_id));

  _mgRenderResumen();
  _mgRenderInformeRelevamiento();

  // Diagnóstico extra (async, no bloquea el render principal)
  _mgCargarDiagnosticoLegacy().then(_mgActualizarDiagnosticoLegacy).catch(() => {});
}

// ── Diagnóstico legacy ────────────────────────────────────────────────────────

const _MG_CAMPOS_PROPIOS_RE = /azcona|don\s*alfredo|doña?\s*vica|sant[\s-]?yago/i;

// Deduce campaña de una fecha (string 'YYYY-MM-DD')
function _mgCampaniaDeFechaStr(f) {
  if (!f) return null;
  const d = new Date(f + 'T12:00:00');
  if (isNaN(d)) return null;
  const y = d.getFullYear(), m = d.getMonth() + 1;
  return m >= 7
    ? `${String(y).slice(-2)}/${String(y+1).slice(-2)}`
    : `${String(y-1).slice(-2)}/${String(y).slice(-2)}`;
}

// Intenta resolver lote_id cruzando campo+lote texto contra _mgLotes
function _mgResolverLoteId(campoTexto, loteTexto) {
  if (!campoTexto && !loteTexto) return { loteId: null, ambiguo: true };
  const campoCanon = mgNombreCanonCampo(campoTexto || '');
  const candidatos = _mgLotes.filter(l => {
    const lCanon = mgNombreCanonCampo(l.campo);
    if (campoCanon && lCanon !== campoCanon) return false;
    if (loteTexto) {
      const lt = String(loteTexto).trim().toLowerCase();
      const ll = String(l.lote || '').trim().toLowerCase();
      return lt === ll || lt === ll.replace(/^lote\s*/i, '') || ll === lt.replace(/^lote\s*/i, '');
    }
    return true;
  });
  if (candidatos.length === 1) return { loteId: candidatos[0].id, lote: candidatos[0], ambiguo: false };
  if (candidatos.length === 0) return { loteId: null, ambiguo: false };  // no encontrado
  return { loteId: null, ambiguo: true, candidatos };
}

async function _mgCargarDiagnosticoLegacy() {
  // Cargar todos los registros legacy con paginación
  const legAll = (await sbTodo('trabajos_agricolas',
    '?select=id,campo,lote,contratista,cliente,campania,tipo,cultivo,fecha,hectareas&order=campania.asc,fecha.asc')) || [];

  // Propios = campo coincide con alias de campo propio
  const propios = legAll.filter(r => _MG_CAMPOS_PROPIOS_RE.test(r.campo || ''));

  // --- Cruce origen_id ---
  const migradosSet = new Set(
    _mgTodosTrabajos.map(t => t.origen_id ? String(t.origen_id).trim() : null).filter(Boolean)
  );
  const propiosConMatch = propios.filter(r => migradosSet.has(String(r.id).trim()));

  // --- Diagnóstico de tipos: 5 pares de ejemplo ---
  const conOrigenId = _mgTodosTrabajos.filter(t => t.origen_id);
  const muestrasOrigen = conOrigenId.slice(0, 5).map(t => ({
    trabajo_id: t.id,
    origen_id:  t.origen_id,
    tipo_origen_id: typeof t.origen_id,
    len: String(t.origen_id).length,
  }));
  const muestrasLegId = legAll.slice(0, 5).map(r => ({
    id:   r.id,
    tipo: typeof r.id,
    len:  String(r.id).length,
    campo: r.campo,
  }));

  // --- 26/27: trabajos propios con lote_id ---
  const lotesPropiosIds = new Set(_mgLotes.map(l => l.id));
  const trab2627 = _mgTrabajos.filter(t => mgNormalizarCampania(t.campania || '') === '26/27');
  const legMap   = Object.fromEntries(legAll.map(r => [String(r.id).trim(), r]));

  const trab2627detalle = trab2627.map(t => {
    const oid   = t.origen_id ? String(t.origen_id).trim() : null;
    const legRec = oid ? (legMap[oid] || null) : null;
    return {
      id:        t.id,
      fecha:     t.fecha,
      tipo:      t.tipo_labor,
      cultivo:   t.cultivo,
      ha:        t.hectareas,
      origen_id: oid,
      leg_campo: legRec?.campo || null,
      leg_lote:  legRec?.lote  || null,
      leg_cliente: legRec?.cliente || null,
      es_propio_campo: legRec ? _MG_CAMPOS_PROPIOS_RE.test(legRec.campo || '') : null,
      leg_encontrado:  !!legRec,
    };
  });

  // --- 26/27 legacy: cruce por fecha+tipo+ha+lote contra trabajos ---
  const leg2627 = legAll.filter(r => {
    const c = r.campania ? mgNormalizarCampania(r.campania) : _mgCampaniaDeFechaStr(r.fecha);
    return c === '26/27';
  });
  const { lote: _l, ..._ } = {}; // unused

  // Para cada legacy 26/27 propio, buscar si hay un trabajo con mismo fecha+tipo+ha+lote texto
  const loteMap2 = Object.fromEntries(_mgLotes.map(l => [l.id, l]));
  const leg2627propios = leg2627.filter(r => _MG_CAMPOS_PROPIOS_RE.test(r.campo || ''));

  const leg2627analisis = leg2627propios.map(r => {
    // ¿Tiene match por origen_id?
    const matchOid = migradosSet.has(String(r.id).trim());
    // ¿Tiene match por fecha+tipo+ha? (fuzzy, para detectar trabajos sin origen_id)
    const rFecha  = (r.fecha || '').slice(0, 10);
    const rTipo   = (r.tipo || '').toLowerCase().replace(/\s/g, '');
    const rHa     = Number(r.hectareas) || 0;
    const { loteId: rLoteId } = _mgResolverLoteId(r.campo, r.lote);
    const matchFuzzy = _mgTodosTrabajos.some(t => {
      if ((t.fecha || '').slice(0, 10) !== rFecha) return false;
      const tTipo = (t.tipo_labor || '').toLowerCase().replace(/\s/g, '');
      if (tTipo !== rTipo && !tTipo.startsWith(rTipo.slice(0, 4)) && !rTipo.startsWith(tTipo.slice(0, 4))) return false;
      if (rHa && Math.abs((Number(t.hectareas) || 0) - rHa) > 0.1) return false;
      if (rLoteId && t.lote_id !== rLoteId) return false;
      return true;
    });
    return { r, matchOid, matchFuzzy, rLoteId };
  });

  return { propios, migradosSet, propiosConMatch, legAll, muestrasOrigen, muestrasLegId,
           trab2627detalle, leg2627analisis };
}

function _mgActualizarDiagnosticoLegacy({ propios, migradosSet, propiosConMatch, legAll,
    muestrasOrigen, muestrasLegId, trab2627detalle, leg2627analisis }) {
  // ── A) Separar migrados y sin migrar ──────────────────────────────────────
  const propiosMigrados    = propios.filter(r => migradosSet.has(String(r.id).trim()));
  const propiosSinMigrar   = propios.filter(r => !migradosSet.has(String(r.id).trim()));

  // ── B) Tabla por campaña ──────────────────────────────────────────────────
  // Para sin campaña: deducirla de la fecha
  function _campConDeduccion(r) {
    if (r.campania) return mgNormalizarCampania(r.campania);
    return _mgCampaniaDeFechaStr(r.fecha) || '(sin fecha)';
  }

  const porCampLeg = {};
  propios.forEach(r => {
    const c = _campConDeduccion(r);
    if (!porCampLeg[c]) porCampLeg[c] = { total: 0, migrados: 0 };
    porCampLeg[c].total++;
    if (migradosSet.has(String(r.id).trim())) porCampLeg[c].migrados++;
  });

  // trabajos propios con lote_id por campaña
  const porCampNuevo = {};
  _mgTrabajos.forEach(t => {
    const c = mgNormalizarCampania(t.campania || '—');
    porCampNuevo[c] = (porCampNuevo[c] || 0) + 1;
  });

  // ── C) Vista previa de migración para sin migrar ──────────────────────────
  // Enriquecer cada registro sin migrar con: campaña deducida, lote_id propuesto
  // Cultivo: si falta, buscar en trabajos_agricolas del mismo lote+campaña
  const legPorLoteCamp = {};
  legAll.forEach(r => {
    if (!r.campo || !r.lote) return;
    const k = `${mgNombreCanonCampo(r.campo)}|${String(r.lote).trim().toLowerCase()}|${_mgCampaniaDeFechaStr(r.fecha) || ''}`;
    if (!legPorLoteCamp[k]) legPorLoteCamp[k] = [];
    legPorLoteCamp[k].push(r);
  });

  const prevMig = propiosSinMigrar.map(r => {
    const campDeducida = _campConDeduccion(r);
    const { loteId, lote: loteObj, ambiguo } = _mgResolverLoteId(r.campo, r.lote);

    // Si falta cultivo, buscar en otros registros del mismo lote+campaña
    let cultivo = r.cultivo || '';
    if (!cultivo && r.campo && r.lote) {
      const k = `${mgNombreCanonCampo(r.campo)}|${String(r.lote).trim().toLowerCase()}|${campDeducida}`;
      const otros = (legPorLoteCamp[k] || []).filter(x => x.cultivo && x.id !== r.id);
      if (otros.length) cultivo = otros[0].cultivo;
    }

    return { r, campDeducida, loteId, loteObj, ambiguo, cultivo };
  });

  // ── D) Resumen por campaña de la vista previa ─────────────────────────────
  const prevPorCamp = {};
  prevMig.forEach(p => {
    const c = p.campDeducida;
    if (!prevPorCamp[c]) prevPorCamp[c] = { total: 0, resueltos: 0, ambiguos: 0, sinLote: 0, sinCultivo: 0 };
    prevPorCamp[c].total++;
    if (p.loteId)         prevPorCamp[c].resueltos++;
    else if (p.ambiguo)   prevPorCamp[c].ambiguos++;
    else                  prevPorCamp[c].sinLote++;
    if (!p.cultivo)       prevPorCamp[c].sinCultivo++;
  });

  // ── E) Lista de ambiguos ──────────────────────────────────────────────────
  const ambiguos = prevMig.filter(p => p.ambiguo);

  // ── F) HTML ───────────────────────────────────────────────────────────────
  const campañas = [...new Set([...Object.keys(porCampLeg), ...Object.keys(porCampNuevo)])].sort().reverse();
  const tabCampHtml = campañas.map(c => {
    const leg  = porCampLeg[c]  || { total: 0, migrados: 0 };
    const nuevo = porCampNuevo[c] || 0;
    const sinM = leg.total - leg.migrados;
    return `<tr>
      <td>${_esc(c)}</td>
      <td style="text-align:right">${leg.total}</td>
      <td style="text-align:right">${leg.migrados}</td>
      <td style="text-align:right${sinM > 0 ? ';color:var(--rojo);font-weight:600' : ''}">${sinM}</td>
      <td style="text-align:right">${nuevo}</td>
    </tr>`;
  }).join('') || '<tr><td colspan="5" style="color:var(--texto-suave);text-align:center">Sin datos</td></tr>';

  const prevCampañas = [...new Set(prevMig.map(p => p.campDeducida))].sort().reverse();
  const tabPrevHtml = prevCampañas.map(c => {
    const s = prevPorCamp[c];
    return `<tr>
      <td>${_esc(c)}</td>
      <td style="text-align:right">${s.total}</td>
      <td style="text-align:right;color:var(--verde)">${s.resueltos}</td>
      <td style="text-align:right${s.ambiguos > 0 ? ';color:#e67e22;font-weight:600' : ''}">${s.ambiguos}</td>
      <td style="text-align:right${s.sinLote > 0 ? ';color:var(--rojo)' : ''}">${s.sinLote}</td>
      <td style="text-align:right${s.sinCultivo > 0 ? ';color:var(--rojo)' : ''}">${s.sinCultivo}</td>
    </tr>`;
  }).join('') || '<tr><td colspan="6" style="color:var(--texto-suave);text-align:center">Sin datos</td></tr>';

  const ambiguosHtml = ambiguos.length
    ? ambiguos.map(p => `<tr>
        <td>${_esc(p.campDeducida)}</td>
        <td>${_esc(p.r.fecha || '—')}</td>
        <td>${_esc(p.r.tipo || p.r.tipo_labor || '—')}</td>
        <td>${_esc(mgNombreCanonCampo(p.r.campo || '—'))}</td>
        <td>${_esc(p.r.lote || '—')}</td>
        <td style="text-align:right">${p.r.hectareas || '—'}</td>
        <td>${_esc(p.cultivo || '—')}</td>
      </tr>`).join('')
    : '<tr><td colspan="7" style="color:var(--texto-suave);text-align:center">Ninguno</td></tr>';

  // Diagnóstico de cruce origen_id
  const totalConOrigenId = _mgTodosTrabajos.filter(t => t.origen_id).length;
  const cruceInfo = `<div style="font-size:11px;color:var(--texto-suave);margin-bottom:6px">
    <code>trabajos</code> con <code>origen_id</code>: ${totalConOrigenId} de ${_mgTodosTrabajos.length} ·
    propios en legacy: ${propios.length} ·
    cruce exitoso: ${propiosMigrados.length}
    ${propiosMigrados.length === 0 && totalConOrigenId > 0
      ? '<span style="color:var(--rojo)"> ⚠ cruce da 0 pese a haber origen_id — revisar tipo de dato</span>'
      : ''}
  </div>`;

  const contenedor = document.getElementById('mg-diag-legacy');
  if (!contenedor) return;
  contenedor.innerHTML = `
    <details style="margin-bottom:12px">
      <summary style="cursor:pointer;font-size:13px;font-weight:600">
        📊 Historial legacy — ${propios.length} registros propios en <code>trabajos_agricolas</code>
      </summary>
      ${cruceInfo}
      <div style="font-size:11px;margin-bottom:6px;color:var(--texto-suave)">
        <strong>Propios</strong> = campo ~ Azcona/Doña Vica/Sant-Yago ·
        <strong>Migrados</strong> = tienen <code>origen_id</code> apuntando a este registro en <code>trabajos</code> ·
        <strong>Sin migrar</strong> = aún solo en legacy
      </div>
      <div class="table-wrap" style="margin-bottom:10px"><table>
        <thead><tr>
          <th>Campaña</th>
          <th style="text-align:right">Legacy</th>
          <th style="text-align:right">Migrados</th>
          <th style="text-align:right">Sin migrar</th>
          <th style="text-align:right">En <code>trabajos</code> c/lote</th>
        </tr></thead>
        <tbody>${tabCampHtml}</tbody>
      </table></div>
    </details>

    <details style="margin-bottom:12px">
      <summary style="cursor:pointer;font-size:13px;font-weight:600">
        🔎 Vista previa de migración — ${propiosSinMigrar.length} sin migrar
      </summary>
      <div style="font-size:11px;color:var(--texto-suave);margin-bottom:6px">
        Campaña deducida de fecha cuando falta · lote_id cruzando campo+lote texto · cultivo tomado de otros registros del mismo lote si falta
      </div>
      <div class="table-wrap" style="margin-bottom:10px"><table>
        <thead><tr>
          <th>Campaña</th>
          <th style="text-align:right">Total</th>
          <th style="text-align:right">Resueltos</th>
          <th style="text-align:right">Ambiguos</th>
          <th style="text-align:right">Sin lote</th>
          <th style="text-align:right">Sin cultivo</th>
        </tr></thead>
        <tbody>${tabPrevHtml}</tbody>
      </table></div>
    </details>

    ${ambiguos.length ? `
    <details style="margin-bottom:12px">
      <summary style="cursor:pointer;font-size:13px;font-weight:600;color:#e67e22">
        ⚠ Ambiguos para revisión (${ambiguos.length})
      </summary>
      <div class="table-wrap"><table>
        <thead><tr><th>Campaña</th><th>Fecha</th><th>Tipo</th><th>Campo</th><th>Lote (texto)</th><th>Ha</th><th>Cultivo</th></tr></thead>
        <tbody>${ambiguosHtml}</tbody>
      </table></div>
    </details>` : ''}

    <details style="margin-bottom:12px">
      <summary style="cursor:pointer;font-size:13px;font-weight:600">
        🔬 Diagnóstico tipos origen_id
      </summary>
      <div style="font-size:11px;font-family:monospace;background:var(--fondo-alt,#f5f5f5);padding:8px;border-radius:4px;overflow-x:auto">
        <strong>5 trabajos.origen_id:</strong><br>
        ${(muestrasOrigen||[]).map(x =>
          `id=${x.trabajo_id.slice(0,8)}… → origen_id="${_esc(String(x.origen_id))}" tipo=${x.tipo_origen_id} len=${x.len}`
        ).join('<br>') || '(ninguno con origen_id)'}
        <br><br>
        <strong>5 trabajos_agricolas.id:</strong><br>
        ${(muestrasLegId||[]).map(x =>
          `id="${_esc(String(x.id))}" tipo=${x.tipo} len=${x.len} campo="${_esc(x.campo||'')}"`
        ).join('<br>') || '(sin registros)'}
      </div>
    </details>

    <details style="margin-bottom:12px">
      <summary style="cursor:pointer;font-size:13px;font-weight:600">
        🔬 Análisis 26/27: trabajos c/lote (${trab2627detalle.length}) y legacy propios (${leg2627analisis.length})
      </summary>
      <div style="font-size:11px;margin-bottom:6px">
        <strong>Trabajos 26/27 con lote_id</strong> — tienen origen_id?
      </div>
      <div class="table-wrap" style="margin-bottom:10px"><table style="font-size:11px">
        <thead><tr><th>Fecha</th><th>Tipo</th><th>Ha</th><th>Cultivo</th><th>origen_id</th><th>leg campo</th><th>leg lote</th><th>leg cliente</th><th>es propio?</th></tr></thead>
        <tbody>${(trab2627detalle||[]).map(d => `<tr>
          <td>${_esc(d.fecha||'')}</td>
          <td>${_esc(d.tipo||'')}</td>
          <td style="text-align:right">${d.ha||''}</td>
          <td>${_esc(d.cultivo||'')}</td>
          <td style="font-family:monospace;font-size:10px">${d.origen_id ? d.origen_id.slice(0,8)+'…' : '<em style="color:var(--rojo)">null</em>'}</td>
          <td>${d.leg_encontrado ? _esc(d.leg_campo||'—') : (d.origen_id ? '<em style="color:var(--rojo)">no encontrado</em>' : '—')}</td>
          <td>${_esc(d.leg_lote||'—')}</td>
          <td>${_esc(d.leg_cliente||'—')}</td>
          <td>${d.es_propio_campo === null ? '—' : (d.es_propio_campo ? '✓' : '<span style="color:var(--rojo)">✗</span>')}</td>
        </tr>`).join('') || '<tr><td colspan="9" style="color:var(--texto-suave);text-align:center">Ninguno</td></tr>'}</tbody>
      </table></div>

      <div style="font-size:11px;margin-bottom:6px">
        <strong>Legacy propios 26/27</strong> — cruce por origen_id y por fecha+tipo+ha+lote
      </div>
      <div class="table-wrap"><table style="font-size:11px">
        <thead><tr><th>Fecha</th><th>Tipo</th><th>Ha</th><th>Cultivo</th><th>Campo</th><th>Lote txt</th><th>Lote resuelto</th><th>Match oid</th><th>Match fuzzy</th></tr></thead>
        <tbody>${(leg2627analisis||[]).map(a => `<tr>
          <td>${_esc(a.r.fecha||'')}</td>
          <td>${_esc(a.r.tipo||'')}</td>
          <td style="text-align:right">${a.r.hectareas||''}</td>
          <td>${_esc(a.r.cultivo||'')}</td>
          <td>${_esc(mgNombreCanonCampo(a.r.campo||''))}</td>
          <td>${_esc(a.r.lote||'')}</td>
          <td style="font-size:10px;font-family:monospace">${a.rLoteId ? a.rLoteId.slice(0,8)+'…' : '<em>no</em>'}</td>
          <td>${a.matchOid ? '✓' : '✗'}</td>
          <td>${a.matchFuzzy ? '✓' : '✗'}</td>
        </tr>`).join('') || '<tr><td colspan="9" style="color:var(--texto-suave);text-align:center">Ninguno</td></tr>'}</tbody>
      </table></div>
      <div style="font-size:11px;margin-top:6px;color:var(--texto-suave)">
        Match oid: ${(leg2627analisis||[]).filter(a=>a.matchOid).length} ·
        Match fuzzy (fecha+tipo+ha+lote): ${(leg2627analisis||[]).filter(a=>a.matchFuzzy).length} ·
        Solo fuzzy (no oid): ${(leg2627analisis||[]).filter(a=>!a.matchOid && a.matchFuzzy).length} ·
        Ningún match: ${(leg2627analisis||[]).filter(a=>!a.matchOid && !a.matchFuzzy).length}
      </div>
    </details>
  `;
}

// ── Gestionar lotes y tarifas (toggle) ───────────────────────────────────────

function mgToggleGestionar() {
  const wrap = document.getElementById('mg-gestionar-wrap');
  if (!wrap) return;
  const oculto = wrap.style.display === 'none';
  wrap.style.display = oculto ? '' : 'none';
  document.getElementById('mg-btn-gestionar').textContent =
    oculto ? '▲ Gestionar lotes y tarifas' : '▼ Gestionar lotes y tarifas';
  if (oculto) {
    // Forzar re-render de lotes ya cargados en lotes.js
    if (typeof renderGestionLotes === 'function') renderGestionLotes();
    if (typeof cargarTarifas      === 'function') cargarTarifas();
  }
}

// ── Render pantalla cargando ──────────────────────────────────────────────────

function _mgRenderCargando() {
  const cont = document.getElementById('mg-main');
  if (cont) cont.innerHTML = '<div style="padding:24px;text-align:center;color:var(--texto-suave);font-size:13px">Cargando márgenes…</div>';
}

// ── Resumen de campaña ────────────────────────────────────────────────────────

// Actualiza _mgResumenCalc desde las líneas calculadas de un ciclo (ficha o campaña).
function _mgActualizarResumenCalc(cicloId, lineas) {
  const activas   = lineas.filter(l => !l.excluida && !l.tercero);
  const conMonto  = activas.filter(l => l.monto_ars != null);
  const ingreso   = conMonto.filter(l => l.tipo === 'ingreso').reduce((s, l) => s + l.monto_ars, 0);
  const costo     = conMonto.filter(l => l.tipo === 'costo').reduce((s, l) => s + l.monto_ars, 0);
  const lsIng     = conMonto.filter(l => l.tipo === 'ingreso');
  const lsCos     = conMonto.filter(l => l.tipo === 'costo');
  const ingresoUsd = lsIng.some(l => l.monto_usd == null) ? null : lsIng.reduce((s,l) => s+(l.monto_usd||0), 0);
  const costoUsd   = lsCos.some(l => l.monto_usd == null) ? null : lsCos.reduce((s,l) => s+(l.monto_usd||0), 0);
  _mgResumenCalc[cicloId] = {
    ingreso, costo, margen: ingreso - costo,
    ingresoUsd, costoUsd,
    margenUsd: (ingresoUsd != null && costoUsd != null) ? ingresoUsd - costoUsd : null,
    incompleto: activas.some(l => !l._aviso_implicito && l.monto_ars == null),
    nEstimados: activas.filter(l => l.es_estimado).length,
    nIngresosEst: activas.filter(l => l.es_estimado && l.tipo === 'ingreso').length,
    nAlquilerEst: activas.filter(l => l.es_estimado && l.rubro === 'alquiler').length,
    aportes: mgAportesMargen(activas),
    origen: 'calculado',
  };
}

// Obtiene valores de un ciclo: desde cache calculado > solo guardado CERRADO en DB
// (un guardado sin cerrar puede estar desactualizado y no debe usarse para el resumen)
function _mgValoresCiclo(cicloId) {
  if (_mgResumenCalc[cicloId]) return _mgResumenCalc[cicloId];
  const g = _mgMargenesGuardados.find(m => m.ciclo_id === cicloId && m.estado === 'cerrado');
  if (!g) return null;
  return { ingreso: g.ingreso_ars, costo: g.costo_ars, margen: g.margen_ars,
           ingresoUsd: g.ingreso_usd, costoUsd: g.costo_usd, margenUsd: g.margen_usd,
           incompleto: !!g.incompleto, nEstimados: 0, origen: 'cerrado' };
}

function _mgRenderResumen() {
  _mgCargarTc();
  const cont = document.getElementById('mg-main');
  if (!cont) return;

  const moneda = _mgResumenMoneda || 'ARS';
  const tc = _mgTcUsd || null;

  // Campañas disponibles
  const campsSet = new Set(_mgCiclos.map(c => mgNormalizarCampania(c.campania)));
  _mgTrabajos.forEach(t => { if (t.campania) campsSet.add(mgNormalizarCampania(t.campania)); });
  const camps = [...campsSet].sort().reverse();
  if (!camps.includes(_mgCampSel) && camps.length) _mgCampSel = camps[0];

  const campOptions = camps.map(c =>
    `<option value="${_esc(c)}"${c === _mgCampSel ? ' selected' : ''}>${_esc(c)}</option>`
  ).join('');

  // Ciclos de la campaña seleccionada (sin terceros)
  // Plurianuales: solo si están vivos en la campaña seleccionada
  const ciclosCamp = _mgCiclos.filter(c => {
    if (!c.plurianual) return mgNormalizarCampania(c.campania) === _mgCampSel;
    return mgCicloVivoEnCampania(c, _mgCampSel);
  });
  const loteMap = Object.fromEntries(_mgLotes.map(l => [l.id, l]));

  // Helpers de formato
  const C_ING = 'color:var(--verde)';
  const C_COS = 'color:var(--rojo)';
  const C_MGN = v => v == null ? '' : v >= 0 ? 'color:var(--verde)' : 'color:var(--rojo)';
  function fmtV(ars, usd) {
    const v = moneda === 'USD' ? usd : ars;
    if (v == null) return '<span style="color:var(--texto-suave)">—</span>';
    return (moneda === 'USD' ? 'US$' : '$') + fmtNum(Math.abs(Math.round(v))) + (v < 0 ? ' <span style="color:var(--rojo)">negativo</span>' : '');
  }
  function fmtPctStr(v) {
    if (v == null) return '';
    const a = Math.abs(v);
    const s = (a < 0.001 ? '<0,1' : (a*100).toFixed(1).replace('.',',')) + '%';
    return '<span style="font-size:10px;color:var(--texto-suave);margin-left:3px">' + (v < 0 ? '-'+s : s) + '</span>';
  }

  // Construir datos de cada ciclo visible
  const ciclosData = ciclosCamp.map(c => {
    const lote = loteMap[c.lote_id] || {};
    const campo = mgNombreCanonCampo(lote.campo || '');
    const vals = _mgValoresCiclo(c.id);
    return { ciclo: c, lote, campo, ha: c.hectareas || lote.hectareas || 0, vals };
  });

  // Totales calculados
  const conVals = ciclosData.filter(d => d.vals);
  const todasData = conVals.map(d => ({
    campo: d.campo, ha: d.ha,
    ingreso: d.vals.ingreso, costo: d.vals.costo, margen: d.vals.margen,
    ingresoUsd: d.vals.ingresoUsd, costoUsd: d.vals.costoUsd, margenUsd: d.vals.margenUsd,
    incompleto: !!d.vals.incompleto, nEstimados: d.vals.nEstimados || 0,
  }));
  const totalesC = mgTotalesPorCampo(todasData);
  const totGen   = mgTotalGeneral(todasData);

  // Tarjetas de resumen
  function mkTarjeta(label, ars, usd, pct) {
    const v = fmtV(ars, usd);
    const haStr = totGen.ha ? ' (' + fmtNum(Math.round((moneda==='USD'?(usd||ars):ars)/totGen.ha)) + '/ha)' : '';
    return `<div class="card" style="padding:10px 14px;text-align:center">
      <div style="font-size:11px;color:var(--texto-suave);margin-bottom:3px">${label}</div>
      <div style="font-size:14px;font-weight:700">${v}</div>
      <div style="font-size:11px;color:var(--texto-suave)">${haStr}${pct != null ? fmtPctStr(pct) : ''}</div>
    </div>`;
  }
  const tarjetasHtml = conVals.length ? `
    <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:14px">
      ${mkTarjeta('Ingresos', totGen.ingreso, totGen.ingresoUsd, null)}
      ${mkTarjeta('Costos',   totGen.costo,   totGen.costoUsd,   totGen.costo&&totGen.ingreso?totGen.costo/totGen.ingreso:null)}
      ${mkTarjeta('Margen total', totGen.margen, totGen.margenUsd, totGen.margen&&totGen.ingreso?totGen.margen/totGen.ingreso:null)}
      ${mkTarjeta('Margen / ha', totGen.ha&&totGen.margen?totGen.margen/totGen.ha:null, totGen.ha&&totGen.margenUsd?totGen.margenUsd/totGen.ha:null, null)}
    </div>` : '';

  // Aviso estimados/incompletos/en-curso-sin-ingresos
  const nEnCursoSinIngresos = ciclosData.filter(d => {
    const v = _mgValoresCiclo(d.ciclo.id);
    return v && v.ingreso === 0 && d.ciclo.fecha_fin == null;
  }).length;
  // Separar ingreso estimado de alquiler estimado
  const nIngresosEstimados = ciclosData.filter(d => { const v = _mgValoresCiclo(d.ciclo.id); return v && (v.nIngresosEst||0) > 0; }).length;
  const nAlquilerEstimado  = ciclosData.filter(d => { const v = _mgValoresCiclo(d.ciclo.id); return v && (v.nAlquilerEst||0) > 0; }).length;
  const avisos = [];
  if (!_mgTcUsd) avisos.push('Cargá el tipo de cambio para ver equivalentes en dólares');
  if (nIngresosEstimados > 0) avisos.push(`${nIngresosEstimados} ciclo${nIngresosEstimados>1?'s':''} con ingresos estimados`);
  if (nAlquilerEstimado  > 0) avisos.push(`${nAlquilerEstimado} ciclo${nAlquilerEstimado>1?'s':''} con alquiler estimado (cuotas aún no facturadas)`);
  if (totGen.nIncompletos > 0) avisos.push(`${totGen.nIncompletos} ciclo${totGen.nIncompletos>1?'s':''} incompleto${totGen.nIncompletos>1?'s':''} (el margen total incluye datos parciales)`);
  if (nEnCursoSinIngresos > 0) avisos.push(`${nEnCursoSinIngresos} ciclo${nEnCursoSinIngresos>1?'s en':' en'} curso sin ingresos registrados (suman solo costos)`);
  const avisoHtml = avisos.length ? `<div style="padding:8px 12px;background:#fff3cd;border:1px solid #ffc107;border-radius:6px;font-size:12px;margin-bottom:12px">⚠ ${avisos.join(' · ')}</div>` : '';

  // Tabla por campo
  const camposCanon = [...new Set(_mgLotes.map(l => mgNombreCanonCampo(l.campo)))].sort();
  const tablaHtml = camposCanon.map(campo => {
    const lotseCampo = _mgLotes.filter(l => mgNombreCanonCampo(l.campo) === campo);
    const filasCampo = ciclosData.filter(d => d.campo === campo);
    if (!filasCampo.length) return '';
    const totC = totalesC.find(t => t.campo === campo);

    const filas = filasCampo.map(d => {
      const c = d.ciclo;
      const haLote = d.lote.hectareas || 0;
      const ha = d.ha;
      const vals = d.vals;

      const estadoBadge = (() => {
        const st = mgEstadoMargenCiclo(vals, c);
        if (!vals) return `<span class="badge badge-gris" style="font-size:10px">${_esc(c.estado||'—')}</span>`;
        if (st==='Incompleto') return '<span class="badge" style="font-size:10px;background:#fde;color:var(--rojo)">Incompleto</span>';
        if (st==='Estimado')   return '<span class="badge badge-celeste" style="font-size:10px">Estimado</span>';
        if (st==='En curso')   return '<span class="badge" style="font-size:10px;background:#e8f4fd;color:#1a6fa0">En curso</span>';
        return '<span class="badge" style="font-size:10px;background:#e9f5e9;color:#2d6a2d">Cerrado</span>';
      })()

      const ing = vals ? fmtV(vals.ingreso, vals.ingresoUsd) : '<span style="color:var(--texto-suave)">—</span>';
      const cos = vals ? fmtV(vals.costo, vals.costoUsd) : '<span style="color:var(--texto-suave)">—</span>';
      const mar = vals ? `<span style="${C_MGN(vals.margen)}">${fmtV(vals.margen, vals.margenUsd)}${fmtPctStr(vals.margen&&vals.ingreso?vals.margen/vals.ingreso:null)}</span>` : '<span style="color:var(--texto-suave)">—</span>';

      return `<tr style="cursor:pointer" onclick="mgAbrirFichaCiclo('${c.id}')">
        <td>${_esc(d.lote.lote || '—')}</td>
        <td>${_esc(c.cultivo)}</td>
        <td>${ha ? (haLote && ha < haLote - 0.01 ? `${fmtNum(ha)} de ${fmtNum(haLote)}` : fmtNum(ha)) : '—'}</td>
        <td style="text-align:right">${ing}</td>
        <td style="text-align:right">${cos}</td>
        <td style="text-align:right">${mar}</td>
        <td>${estadoBadge}${c.plurianual ? ' <span class="badge badge-gris" style="font-size:9px">Plurianual</span>' : ''}</td>
        <td><button class="btn-sm" onclick="event.stopPropagation();mgAbrirFichaCiclo('${c.id}')">Ver ficha</button></td>
      </tr>`;
    }).join('');

    // Fila subtotal campo
    const ftC = totC && totC.ha > 0 ? `<tr style="background:var(--fondo-alt,#f5f5f5);font-weight:600">
      <td colspan="2" style="font-size:11px;padding:4px 8px">Subtotal ${_esc(campo)}</td>
      <td style="font-size:11px;padding:4px 8px">${fmtNum(totC.ha)}</td>
      <td style="text-align:right;font-size:11px;padding:4px 8px">${fmtV(totC.ingreso, totC.ingresoUsd)}</td>
      <td style="text-align:right;font-size:11px;padding:4px 8px">${fmtV(totC.costo, totC.costoUsd)}</td>
      <td style="text-align:right;font-size:11px;padding:4px 8px"><span style="${C_MGN(totC.margen)}">${fmtV(totC.margen, totC.margenUsd)}${fmtPctStr(totC.margen&&totC.ingreso?totC.margen/totC.ingreso:null)}</span></td>
      <td colspan="2"></td>
    </tr>` : '';

    return `
      <div style="margin-bottom:14px">
        <div style="font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.5px;color:var(--texto-suave);margin-bottom:6px">${_esc(campo)}</div>
        <div class="table-wrap"><table>
          <thead><tr><th>Lote</th><th>Cultivo</th><th>ha</th><th style="text-align:right">Ingresos</th><th style="text-align:right">Costos</th><th style="text-align:right">Margen</th><th>Estado</th><th></th></tr></thead>
          <tbody>${filas}${ftC}</tbody>
        </table></div>
      </div>`;
  }).join('');

  // Fila total general
  const totalGenHtml = totGen.ha > 0 ? `
    <div class="card" style="margin-top:10px;padding:10px 14px">
      <div style="display:grid;grid-template-columns:auto 1fr 1fr 1fr 1fr;gap:12px;align-items:center;font-size:13px">
        <strong>Total campaña ${_esc(_mgCampSel)}</strong>
        <span style="color:var(--texto-suave);font-size:12px">${fmtNum(totGen.ha)} ha</span>
        <span>${fmtV(totGen.ingreso, totGen.ingresoUsd)}</span>
        <span>${fmtV(totGen.costo, totGen.costoUsd)}</span>
        <span style="${C_MGN(totGen.margen)};font-weight:700">${fmtV(totGen.margen, totGen.margenUsd)}
          ${fmtPctStr(totGen.margen&&totGen.ingreso?totGen.margen/totGen.ingreso:null)}
          ${totGen.nIncompletos > 0 ? '(incluye ' + totGen.nIncompletos + ' ciclo' + (totGen.nIncompletos>1?'s':'') + ' incompleto' + (totGen.nIncompletos>1?'s':'') + ')' : ''}
        </span>
      </div>
    </div>` : '';

  const hayTrabSinCiclo = _mgTrabajosSinCiclo().length > 0;
  const hayCalculados = ciclosCamp.some(c => _mgValoresCiclo(c.id));
  const btnCalcLabel  = hayCalculados ? '↻ Recalcular campaña' : '📊 Calcular campaña';

  cont.innerHTML = `
    <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:14px">
      <label style="font-size:13px;font-weight:600">Campaña:</label>
      <select id="mg-camp-sel" onchange="mgCambiarCampania(this.value)" style="padding:6px 10px;border:1px solid var(--gris-borde);border-radius:6px;font-size:13px">
        ${campOptions || '<option>Sin campañas</option>'}
      </select>
      <label style="font-size:12px;margin-left:8px">Moneda:</label>
      <select onchange="_mgResumenMoneda=this.value;_mgRenderResumen()" style="padding:4px 8px;border:1px solid var(--gris-borde);border-radius:6px;font-size:12px">
        <option value="ARS"${moneda==='ARS'?' selected':''}>Pesos</option>
        <option value="USD"${moneda==='USD'?' selected':''}>Dólares</option>
      </select>
      <span style="flex:1"></span>
      ${ciclosCamp.length > 0 ? `<button class="btn btn-secondary" style="font-size:13px" onclick="mgCalcularCampania()">${btnCalcLabel}</button>` : ''}
      <button class="btn btn-outline" style="font-size:13px" onclick="mgReporteCampania('pdf')">🖨️ PDF</button>
      <button class="btn btn-outline" style="font-size:13px" onclick="mgReporteCampania('excel')">📊 Excel</button>
      <button class="btn btn-primary" style="font-size:13px" onclick="mgDetectarCiclos()">🔍 Detectar ciclos</button>
      <button class="btn btn-success" style="font-size:13px" onclick="mgAbrirNuevoCiclo()">+ Nuevo ciclo</button>
    </div>

    ${hayTrabSinCiclo ? `
    <div style="padding:10px 14px;background:var(--bordo-claro);border-radius:6px;font-size:12px;margin-bottom:14px">
      ⚠ Hay ${_mgTrabajosSinCiclo().length} trabajo(s) sin campaña o cultivo asignado.
      <a href="#" onclick="mgMostrarSinCiclo();return false" style="color:var(--link);margin-left:6px">Ver detalle</a>
    </div>` : ''}

    ${avisoHtml}
    ${tarjetasHtml}

    <div class="card">
      <div class="card-header" style="display:flex;align-items:center;justify-content:space-between">
        <h3>💹 Ciclos — Campaña ${_esc(_mgCampSel)}</h3>
        <button class="btn btn-success" style="font-size:12px;padding:4px 10px" onclick="mgAbrirNuevoCiclo()">+ Nuevo ciclo</button>
      </div>
      <div class="card-body">
        ${tablaHtml || '<div style="padding:24px;text-align:center;color:var(--texto-suave);font-size:13px">Sin ciclos para esta campaña. Usá <strong>Detectar ciclos</strong> para generarlos automáticamente, o <strong>+ Nuevo ciclo</strong> para crear uno manualmente.</div>'}
        ${totalGenHtml}
      </div>
    </div>

    <div id="mg-panel-sin-ciclo" style="display:none;margin-top:14px"></div>
    <div id="mg-panel-detectar" style="display:none;margin-top:14px"></div>
  `;
}

function mgCambiarCampania(c) {
  _mgCampSel = c;
  _mgRenderResumen();
}

// ── Calcular todos los ciclos de la campaña visible ───────────────────────────
// ── Función compartida de cálculo de líneas de un ciclo ─────────────────────
// dc = datosCampania: objeto con los datos ya cargados en memoria para toda la campaña
// { tarifas, tablaPrecios, todasLiquidaciones, todosPrecios, alqContratos, alqCuotas,
//   alqManuales, alqIndices, boletas }
function _mgCalcularLineasDeCiclo(ciclo, dc, campania) {
  const lote       = _mgLotes.find(l => l.id === ciclo.lote_id) || {};
  const campoCanon = mgNombreCanonCampo(lote.campo || '');
  // Para plurianuales: usar la campaña del resumen (parámetro), no ciclo.campania
  const campN      = ciclo.plurianual && campania
    ? mgNormalizarCampania(campania)
    : mgNormalizarCampania(ciclo.campania);
  const cultNorm   = mgNormalizarCultivo(ciclo.cultivo);

  // Trabajos: desde _mgTrabajos en memoria (ya cargados)
  // Para plurianual: solo la campaña del resumen; excluir trabajos de implantación
  const todosLoteTrabjDC = _mgTrabajos.filter(t =>
    t.lote_id === ciclo.lote_id && mgNormalizarCultivo(t.cultivo) === cultNorm
  );
  const trabajosImplDC = ciclo.plurianual && ciclo.campania_implantacion
    ? mgTrabajosImplantacion(todosLoteTrabjDC, ciclo.campania_implantacion)
    : [];
  const implIdSetDC = new Set(trabajosImplDC.map(t => t.id));

  const trabajosCiclo = _mgTrabajos.filter(t => {
    if (t.lote_id !== ciclo.lote_id) return false;
    if (mgNormalizarCultivo(t.cultivo) !== cultNorm) return false;
    if (ciclo.plurianual) {
      if (mgNormalizarCampania(t.campania) !== campN) return false;
      if (implIdSetDC.has(t.id)) return false;
      return true;
    }
    return mgNormalizarCampania(t.campania) === campN;
  });

  // Liquidaciones y precios: filtrar por campaña en JS (igual que la ficha)
  const liquidaciones = (dc.todasLiquidaciones || []).filter(l => mgNormalizarCampania(l.campania) === campN);
  const precios       = (dc.todosPrecios || []).filter(p => mgNormalizarCampania(p.campania) === campN);

  // kg totales del cultivo/campaña (para distribución de comercialización)
  const kgTotalCultivo = _mgTrabajos
    .filter(t => mgNormalizarCultivo(t.cultivo) === cultNorm &&
                 mgNormalizarCampania(t.campania) === campN &&
                 t.tipo_labor === 'cosecha' && t.rendimiento > 0)
    .reduce((s, t) => s + (t.rendimiento || 0), 0);
  const kgTotalVendidosCultivo = liquidaciones
    .filter(l => mgNormalizarCultivo(l.grano || '') === cultNorm)
    .reduce((s, l) => s + (l.kg || 0), 0);

  // Ciclo anterior del mismo lote/cultivo (igual que la ficha)
  const ciclosDelLote = _mgCiclos
    .filter(c => c.lote_id === ciclo.lote_id && mgNormalizarCultivo(c.cultivo) === cultNorm)
    .sort((a, b) => (a.fecha_inicio || '').localeCompare(b.fecha_inicio || ''));
  const idxCiclo    = ciclosDelLote.findIndex(c => c.id === ciclo.id);
  const cicloAnterior = idxCiclo > 0 ? ciclosDelLote[idxCiclo - 1] : null;
  const ocupacion   = mgCalcularOcupacion(ciclo, cicloAnterior);

  // Alquiler por campaña (igual que la ficha)
  // Para plurianual: recortar ocupación a la campaña del resumen para evitar "faltante" de otras
  const ocupParaAlqDC = ciclo.plurianual ? (mgOcupacionEnCampania(ocupacion, campN) || ocupacion) : ocupacion;
  const alqTodas = {};
  if (ocupParaAlqDC) {
    for (const c of mgCampaniasDePeriodo(ocupParaAlqDC.desde, ocupParaAlqDC.hasta)) {
      alqTodas[c] = mgAlquilerCampoCampania(
        campoCanon, c, dc.alqContratos, dc.alqCuotas, dc.alqManuales, dc.alqIndices,
        { tcDolar: _mgTcUsd, boletas: dc.boletas }
      );
    }
  }
  const alquileresPorCampania = alqTodas;

  const cicloParaCalc = ciclo.plurianual ? { ...ciclo, campania: campN } : ciclo;

  const { lineas, estado, kgCosecha, sinPrecioEstimado } = mgCalcularLineasCiclo(
    cicloParaCalc, trabajosCiclo, liquidaciones, precios, dc.tarifas || [],
    { tcUsd: _mgTcUsd, kgTotalCultivo: kgTotalCultivo || undefined,
      tablaPrecios: dc.tablaPrecios || [],
      alquileresPorCampania: Object.keys(alquileresPorCampania).length ? alquileresPorCampania : undefined,
      ocupacion: ocupParaAlqDC, modoAlquiler: ciclo.modo_alquiler || 'auto',
      kgTotalVendidosCultivo: kgTotalVendidosCultivo || undefined,
      preciosMercado: dc.sinMercado ? [] : _mgMercadoCache }
  );

  // Agregar línea de implantación para ciclos plurianuales
  if (ciclo.plurianual) {
    const campImpl = ciclo.campania_implantacion;
    const costoImpl = mgCostoTotalImplantacion(trabajosImplDC, dc.tarifas || [], ciclo.hectareas || 1, _mgTcUsd);
    const anioImpl  = parseInt(((campImpl || '').split('/')[0] || '99'), 10);
    const lineaImpl = mgLineaImplantacion({
      campania: campN, campania_implantacion: campImpl,
      vida_util_campanias: ciclo.vida_util_campanias,
      costoTotalImpl: costoImpl.costoTotal,
      implantacion_manual_ars: ciclo.implantacion_manual_ars || null,
      antesde2627: anioImpl < 26, tcUsd: _mgTcUsd,
    });
    if (lineaImpl) lineas.push(lineaImpl);
  }

  // Rollos, pastaje y carne — mismos helpers que usa la ficha
  _mgAgregarLineasRollos(lineas, cicloParaCalc, campN, trabajosCiclo, dc);
  _mgAgregarLineasPastaje(lineas, cicloParaCalc, campN, dc);
  _mgAgregarLineasCarne(lineas, cicloParaCalc, campN, dc);

  return { lineas, estado, kgCosecha, sinPrecioEstimado, ocupacion };
}

// ── Calcular todos los ciclos de la campaña visible ───────────────────────────
async function mgCalcularCampania() {
  _mgCargarTc();
  const ciclosCamp = _mgCiclos.filter(c => {
    if (!c.plurianual) return mgNormalizarCampania(c.campania) === _mgCampSel;
    return mgCicloVivoEnCampania(c, _mgCampSel);
  });
  // Calcular siempre todos los ciclos no cerrados (nunca saltar un ciclo con valor en caché o guardado sin cerrar)
  const sinCalc = ciclosCamp.filter(c => {
    const guardado = _mgMargenesGuardados.find(m => m.ciclo_id === c.id);
    return !guardado || guardado.estado !== 'cerrado';
  });
  if (!sinCalc.length) { toast('Todos los ciclos están cerrados', 'var(--verde)'); return; }

  // Barra de progreso
  const bar = document.createElement('div');
  bar.id = 'mg-calc-progreso';
  bar.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:9999;background:#e5e7eb;height:4px';
  bar.innerHTML = '<div id="mg-calc-barra" style="height:100%;background:var(--bordo);transition:width 0.3s;width:0%"></div>';
  document.body.appendChild(bar);

  try {
    // Cargar datos compartidos UNA SOLA VEZ para toda la campaña
    // IDs de ciclos que necesitan rollos (alfalfa/pastura)
    const ciclosAlfalfa = sinCalc.filter(c => mgEsAlfalfa(c.cultivo) || mgEsPasturaPermanente(c.cultivo));
    const cicloIdsAlfalfa = ciclosAlfalfa.map(c => `"${c.id}"`).join(',');
    const cicloIdsGan = sinCalc.filter(c => c.hectareas_ganaderia || mgEsPasturaPermanente(c.cultivo)).map(c => `"${c.id}"`).join(',');
    _mgMercadoCache = await _mgGet('precios', '?order=fecha.desc,created_at.desc');
    const [todasLiquidaciones, todosPrecios, tarifas, tablaPrecios,
           alqContratos, alqCuotas, alqIndices, alqManuales, boletasRaw,
           rollosRowsAll, contratosLotesRows, carneRowsAll] = await Promise.all([
      _mgGet('liquidaciones_granos', '?order=fecha.asc'),
      _mgGet('margen_precios', '?order=campania.desc,producto.asc'),
      _mgGet('tarifas_trabajos', ''),
      _mgGet('tabla_precios', '?order=rubro,producto'),
      _mgGet('alquiler_contratos', '?select=id,nombre,sentido,campo,hectareas,lotes,activo,serie_indice&activo=eq.true'),
      _mgGet('alquiler_cuotas', '?select=id,contrato_id,campania,kg,indice,total,neto,dolar&order=mes.asc'),
      _mgGet('alquiler_indices', '?select=mes,promedio,serie&order=mes.desc&limit=60'),
      _mgGet('margen_alquiler_campo', ''),
      _mgGet('boletas', '?select=id,fecha,concepto,monto,proveedor,categoria,observaciones'),
      cicloIdsAlfalfa
        ? _mgGet('margen_rollos', `?ciclo_id=in.(${cicloIdsAlfalfa})`)
        : Promise.resolve([]),
      _mgGet('alquiler_contrato_lotes', ''),
      cicloIdsGan
        ? _mgGet('margen_carne', `?ciclo_id=in.(${cicloIdsGan})`)
        : Promise.resolve([]),
    ]);
    const boletas = (boletasRaw || []).filter(b => {
      try { return JSON.parse(b.observaciones || '{}').tipo_factura === 'recibida'; } catch(e) { return false; }
    });
    _mgContratosLotes = contratosLotesRows || [];
    const dc = { todasLiquidaciones, todosPrecios, tarifas, tablaPrecios,
                 alqContratos, alqCuotas, alqIndices, alqManuales, boletas,
                 rollosRows: rollosRowsAll || [],
                 carne: carneRowsAll || [],
                 contratosLotesRows: contratosLotesRows || [] };

    let done = 0;
    for (const ciclo of sinCalc) {
      try {
        const { lineas } = _mgCalcularLineasDeCiclo(ciclo, dc, _mgCampSel);
        _mgActualizarResumenCalc(ciclo.id, lineas);
      } catch(e) {
        console.error('Error calculando ciclo', ciclo.id, e);
      }
      done++;
      const barra = document.getElementById('mg-calc-barra');
      if (barra) barra.style.width = Math.round(done / sinCalc.length * 100) + '%';
    }
  } catch(e) {
    console.error('Error cargando datos para campaña', e);
    toast('Error al cargar datos: ' + (e.message || e), 'var(--rojo)');
  }

  const progEl = document.getElementById('mg-calc-progreso');
  if (progEl) progEl.remove();
  toast(`${done} ciclo${done !== 1 ? 's' : ''} recalculado${done !== 1 ? 's' : ''}`, 'var(--verde)');
  _mgRenderResumen();
}

// ── Informe de relevamiento ───────────────────────────────────────────────────

function _mgRenderInformeRelevamiento() {
  const bloque = document.getElementById('mg-informe-relevamiento');
  if (!bloque) return;

  const sinCampania = _mgTrabajos.filter(t => !t.campania).length;
  const sinCultivo  = _mgTrabajos.filter(t => t.campania && !t.cultivo).length;

  // Trabajos por campaña (vinculados a lotes propios)
  const porCamp = {};
  _mgTrabajos.forEach(t => {
    const c = mgNormalizarCampania(t.campania || '—');
    porCamp[c] = (porCamp[c] || 0) + 1;
  });
  const porCampHtml = Object.entries(porCamp).sort((a, b) => b[0].localeCompare(a[0]))
    .map(([c, n]) => `<li>${_esc(c)}: <strong>${n}</strong> trabajos</li>`).join('');

  // ── Lotes propios activos usados ──────────────────────────────────────────
  const lotesHtml = _mgLotes.length
    ? _mgLotes.map(l => {
        const canon = mgNombreCanonCampo(l.campo);
        const alias = canon !== l.campo ? ` <span style="color:var(--texto-suave);font-size:10px">(en DB: "${_esc(l.campo)}")</span>` : '';
        return `<li>${_esc(canon)}${alias} — Lote <strong>${_esc(l.lote)}</strong> · ${l.hectareas ? l.hectareas + ' ha' : 'sin ha'} · id: <code style="font-size:10px">${l.id}</code></li>`;
      }).join('')
    : '<li style="color:var(--rojo)">Sin lotes propios activos encontrados</li>';

  // ── Trabajos no vinculados ────────────────────────────────────────────────
  const lotesPropiosIds  = new Set(_mgLotes.map(l => l.id));
  const todoLoteMap      = Object.fromEntries(_mgTodosLotes.map(l => [l.id, l]));

  // Solo mostrar trabajos no vinculados que NO son de lotes de terceros
  const noVinculados = _mgTodosTrabajos.filter(t => {
    if (lotesPropiosIds.has(t.lote_id)) return false;
    if (t.lote_id) {
      const lote = todoLoteMap[t.lote_id];
      if (lote && lote.propietario_id) return false;  // excluir terceros
    }
    return true;
  });

  // Clasificar por motivo
  const noVinclasif = noVinculados.map(t => {
    let motivo, loteDesc = '—';
    if (!t.lote_id) {
      motivo = 'sin lote_id';
    } else {
      const lote = todoLoteMap[t.lote_id];
      if (!lote) {
        motivo = 'lote_id no encontrado en lotes';
        loteDesc = '—';
      } else if (lote.activo === false) {
        motivo = 'lote inactivo';
        loteDesc = `${mgNombreCanonCampo(lote.campo) || '?'} — Lote ${lote.lote || '?'}`;
      } else {
        motivo = 'otro';
        loteDesc = `${mgNombreCanonCampo(lote.campo) || '?'} — Lote ${lote.lote || '?'}`;
      }
    }
    const camp = mgNormalizarCampania(t.campania || '—');
    return { t, motivo, loteDesc, camp };
  });

  // Agrupar por (campania, loteDesc, motivo) para el desglose
  const grupos = {};
  noVinclasif.forEach(({ motivo, loteDesc, camp }) => {
    const k = `${camp}|${loteDesc}|${motivo}`;
    if (!grupos[k]) grupos[k] = { camp, loteDesc, motivo, n: 0 };
    grupos[k].n++;
  });
  const noVincHtml = Object.values(grupos).sort((a, b) => b.camp.localeCompare(a.camp) || a.loteDesc.localeCompare(b.loteDesc))
    .map(g => `<tr>
      <td>${_esc(g.camp)}</td>
      <td>${_esc(g.loteDesc)}</td>
      <td>${_esc(g.motivo)}</td>
      <td style="text-align:right"><strong>${g.n}</strong></td>
    </tr>`).join('') || '<tr><td colspan="4" style="text-align:center;color:var(--texto-suave)">Ninguno</td></tr>';

  // Aviso costo real
  const aviso = `<div style="margin-top:10px;padding:10px 12px;background:#fff3cd;border-radius:6px;font-size:12px;border:1px solid #ffc107">
    <strong>⚠ Costo real de labores propias:</strong> <code>trabajo_maquinaria.cobro_total_pesos</code>
    se guarda <em>solo cuando el trabajo se cobra a un tercero</em> (<code>esTercero = true</code>).
    Para trabajos propios sin cobro a tercero, el campo es <code>null</code>.
    El costo de gasoil + operario de labores propias históricas (pre-migración)
    está en <code>trabajos_agricolas.extras.costo_gasoil_pesos / costo_operario</code>,
    que <strong>no</strong> está en la tabla <code>trabajos</code>.<br>
    <strong>Recomendación para Fase B:</strong> agregar columnas
    <code>costo_gasoil_pesos</code> y <code>costo_operario</code> a <code>trabajo_maquinaria</code>
    (como en <code>trabajos_agricolas.extras</code>) y poblarlas al guardar trabajos propios desde el formulario de Trabajos.
    Hasta que se haga eso, la base "costo real" en Fase B estará vacía para la mayoría de los trabajos históricos
    y solo dispondrá de <code>tarifa_ha</code>.
  </div>`;

  // Aviso columnas liquidaciones
  const avisoLiqs = `<div style="margin-top:8px;padding:10px 12px;background:#e8f4fd;border-radius:6px;font-size:12px;border:1px solid #90caf9">
    <strong>ℹ Columnas de liquidaciones_granos:</strong>
    <code>precio_tt</code> (precio/tn), <code>subtotal</code>, <code>comision_civa</code>, <code>flete_puerto_civa</code>.
    La spec menciona "secado" — <strong>no existe como columna separada</strong>; en las liquidaciones argentinas
    el secado aparece dentro del concepto de deducciones. Para Fase B se usará
    <code>comision_civa + flete_puerto_civa</code> como "comercialización" y se informará a Juan si falta el secado.
  </div>`;

  bloque.innerHTML = `
    <div class="card" style="margin-top:14px">
      <div class="card-header" style="cursor:pointer" onclick="this.nextElementSibling.style.display = this.nextElementSibling.style.display==='none' ? '' : 'none'">
        <h3>📋 Informe de relevamiento de datos</h3>
        <span style="color:var(--texto-suave);font-size:12px">▼ expandir</span>
      </div>
      <div class="card-body" style="display:none">

        <div style="font-size:13px;margin-bottom:10px">
          Total trabajos en base: <strong>${_mgTodosTrabajos.length}</strong> ·
          Vinculados a lotes propios: <strong>${_mgTrabajos.length}</strong> ·
          No vinculados: <strong${noVinculados.length ? ' style="color:var(--rojo)"' : ''}>${noVinculados.length}</strong>
        </div>

        <details style="margin-bottom:12px">
          <summary style="cursor:pointer;font-size:13px;font-weight:600">Lotes propios activos usados (${_mgLotes.length})</summary>
          <ul style="font-size:12px;margin:6px 0 0 16px">${lotesHtml}</ul>
        </details>

        <details style="margin-bottom:12px"${noVinculados.length ? ' open' : ''}>
          <summary style="cursor:pointer;font-size:13px;font-weight:600">
            Trabajos no vinculados a un lote propio activo (${noVinculados.length})
          </summary>
          <div class="table-wrap" style="margin-top:8px"><table>
            <thead><tr><th>Campaña</th><th>Campo / Lote</th><th>Motivo</th><th style="text-align:right">N°</th></tr></thead>
            <tbody>${noVincHtml}</tbody>
          </table></div>
        </details>

        <details style="margin-bottom:12px">
          <summary style="cursor:pointer;font-size:13px;font-weight:600">Trabajos vinculados por campaña</summary>
          <div style="font-size:12px;margin-top:4px">
            Sin campaña: <span style="color:var(--rojo)">${sinCampania}</span> ·
            Sin cultivo: <span style="color:var(--rojo)">${sinCultivo}</span>
          </div>
          <ul style="font-size:12px;margin:6px 0 0 16px">${porCampHtml}</ul>
        </details>

        ${aviso}
        ${avisoLiqs}

        <div id="mg-diag-legacy" style="margin-top:4px">
          <div style="padding:8px;color:var(--texto-suave);font-size:12px">Cargando diagnóstico legacy…</div>
        </div>
      </div>
    </div>
  `;
}

// ── Detectar ciclos ───────────────────────────────────────────────────────────

async function mgDetectarCiclos() {
  const panel = document.getElementById('mg-panel-detectar');
  if (!panel) return;
  panel.style.display = '';
  panel.innerHTML = '<div style="padding:12px;color:var(--texto-suave);font-size:13px">Detectando ciclos…</div>';

  // Recargar datos frescos (con paginación)
  const [ciclosExist, trabajosFrescos] = await Promise.all([
    _mgGet('lote_ciclos', '?select=lote_id,cultivo,campania'),
    _mgCargarTodosTrabajos('?select=id,fecha,tipo_labor,cultivo,campania,hectareas,tarifa_ha,cantidad_rollos,rendimiento,lote_id'),
  ]);
  const lotesPropiosIds = new Set(_mgLotes.map(l => l.id));
  const trabajosPropios = trabajosFrescos.filter(t => lotesPropiosIds.has(t.lote_id));

  const { ciclosPropuestos, sinCiclo, avisos } = mgAgruparCiclos(trabajosPropios, _mgLotes, ciclosExist);

  if (!ciclosPropuestos.length && !sinCiclo.length) {
    panel.innerHTML = '<div class="card"><div class="card-body" style="font-size:13px;color:var(--texto-suave)">No se encontraron ciclos nuevos para agregar.</div></div>';
    return;
  }

  const loteMap = Object.fromEntries(_mgLotes.map(l => [l.id, l]));

  const filasHtml = ciclosPropuestos.map((c, i) => {
    const lote = loteMap[c.lote_id] || {};
    const fechaIni = c.fecha_inicio ? c.fecha_inicio.slice(0, 10) : '—';
    const fechaFin = c.fecha_fin    ? c.fecha_fin.slice(0, 10)    : 'Abierto';
    const extra    = c.plurianual   ? ` · Plurianual (${c._campanias?.join(', ') || ''})` : '';
    return `<tr>
      <td><input type="checkbox" checked id="mg-det-cb-${i}" value="${i}"></td>
      <td>${_esc(lote.campo || '—')}</td>
      <td>${_esc(lote.lote  || '—')}</td>
      <td>${_esc(c.cultivo)}</td>
      <td>${_esc(c.campania)}</td>
      <td>${fechaIni}</td>
      <td>${fechaFin}</td>
      <td style="font-size:11px;color:${c._aviso_ha ? 'var(--rojo)' : 'var(--texto-suave)'}">
        ${fmtNum(c.hectareas || 0)} ha${c._ha_lote && c.hectareas !== c._ha_lote ? ` de ${fmtNum(c._ha_lote)}` : ''}${c._aviso_ha ? ' ⚠' : ''}${extra}
      </td>
    </tr>`;
  }).join('');

  const sinCicloHtml = sinCiclo.length ? `
    <div style="margin-top:12px;font-size:12px;color:var(--rojo)">
      ⚠ ${sinCiclo.length} trabajo(s) sin campaña o cultivo — no se pueden asignar automáticamente:
      <ul style="margin:4px 0 0 16px">
        ${sinCiclo.slice(0, 20).map(t => {
          const lote = loteMap[t.lote_id] || {};
          return `<li>${_esc(lote.campo || '?')} · Lote ${_esc(lote.lote || '?')} · ${t.tipo_labor || '?'} · ${t.fecha || '?'} · cultivo: ${t.cultivo || '<em>sin cultivo</em>'} · campaña: ${t.campania || '<em>sin campaña</em>'}</li>`;
        }).join('')}
        ${sinCiclo.length > 20 ? `<li>…y ${sinCiclo.length - 20} más</li>` : ''}
      </ul>
    </div>` : '';

  panel.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h3>🔍 Ciclos detectados (${ciclosPropuestos.length})</h3>
        <div style="display:flex;gap:8px">
          <button class="btn btn-primary" style="font-size:13px" onclick="mgConfirmarCiclos(${JSON.stringify(ciclosPropuestos).replace(/"/g, '&quot;')})">✔ Guardar seleccionados</button>
          <button class="btn btn-secondary" style="font-size:13px" onclick="document.getElementById('mg-panel-detectar').style.display='none'">Cancelar</button>
        </div>
      </div>
      <div class="card-body">
        <p style="font-size:12px;color:var(--texto-suave);margin-bottom:10px">Revisá y desmarcá los que no correspondan antes de guardar.</p>
        <div class="table-wrap"><table>
          <thead><tr><th></th><th>Campo</th><th>Lote</th><th>Cultivo</th><th>Campaña</th><th>Inicio</th><th>Fin</th><th>Detalle</th></tr></thead>
          <tbody>${filasHtml}</tbody>
        </table></div>
        ${avisos && avisos.length ? `
          <div style="margin-top:12px;padding:10px 12px;background:#fff3cd;border-radius:6px;font-size:12px;border:1px solid #ffc107">
            ⚠ <strong>Aviso de hectáreas:</strong>
            <ul style="margin:4px 0 0 16px">${avisos.map(a => `<li>${_esc(a)}</li>`).join('')}</ul>
          </div>` : ''}
        ${sinCicloHtml}
      </div>
    </div>
  `;

  // Guardar referencia a ciclos propuestos para confirmarlos
  panel._ciclosPropuestos = ciclosPropuestos;
}

async function mgConfirmarCiclos(ciclosPropuestos) {
  // Leer qué checkboxes están marcados
  const seleccionados = ciclosPropuestos.filter((_, i) => {
    const cb = document.getElementById(`mg-det-cb-${i}`);
    return cb && cb.checked;
  });
  if (!seleccionados.length) return toast('No hay ciclos seleccionados');

  let guardados = 0;
  for (const c of seleccionados) {
    const data = {
      lote_id:               c.lote_id,
      cultivo:               c.cultivo,
      campania:              c.campania,
      campania_implantacion: c.campania_implantacion || null,
      plurianual:            c.plurianual,
      vida_util_campanias:   c.vida_util_campanias   || null,
      uso:                   c.uso,
      hectareas:             c.hectareas             || null,
      hectareas_ganaderia:   c.hectareas_ganaderia   || 0,
      fecha_inicio:          c.fecha_inicio          || null,
      fecha_fin:             c.fecha_fin             || null,
      estado:                c.estado                || 'abierto',
    };
    const r = await _sbW('POST', 'lote_ciclos', data, '', 'ciclo detectado');
    if (r && r[0]) guardados++;
  }

  toast(`✅ ${guardados} ciclo(s) guardados`);
  document.getElementById('mg-panel-detectar').style.display = 'none';
  await cargarMargenes();
}

// ── Trabajos sin ciclo ────────────────────────────────────────────────────────

function _mgTrabajosSinCiclo() {
  return _mgTrabajos.filter(t => !t.campania || !t.cultivo);
}

function mgMostrarSinCiclo() {
  const panel = document.getElementById('mg-panel-sin-ciclo');
  if (!panel) return;
  if (panel.style.display !== 'none') { panel.style.display = 'none'; return; }
  panel.style.display = '';
  const sinCiclo = _mgTrabajosSinCiclo();
  const loteMap = Object.fromEntries(_mgLotes.map(l => [l.id, l]));
  const filas = sinCiclo.map(t => {
    const lote = loteMap[t.lote_id] || {};
    return `<tr>
      <td>${_esc(lote.campo || '—')}</td>
      <td>${_esc(lote.lote  || '—')}</td>
      <td>${_esc(t.tipo_labor || '—')}</td>
      <td>${t.fecha || '—'}</td>
      <td><input type="text" value="${_esc(t.cultivo || '')}" placeholder="Ej: Soja" style="width:100px;padding:3px 6px;border:1px solid var(--gris-borde);border-radius:4px;font-size:12px" id="mg-sc-cult-${t.id}"></td>
      <td><input type="text" value="${_esc(t.campania || '')}" placeholder="Ej: 25/26" style="width:70px;padding:3px 6px;border:1px solid var(--gris-borde);border-radius:4px;font-size:12px" id="mg-sc-camp-${t.id}"></td>
      <td><button class="btn-sm" onclick="mgAsignarTrabajo('${t.id}')">Guardar</button></td>
    </tr>`;
  }).join('');
  panel.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h3>⚠ Trabajos sin ciclo (${sinCiclo.length})</h3>
        <button class="btn-sm" onclick="document.getElementById('mg-panel-sin-ciclo').style.display='none'">Cerrar</button>
      </div>
      <div class="card-body">
        <p style="font-size:12px;color:var(--texto-suave);margin-bottom:10px">Completá cultivo y campaña para incluir estos trabajos en la detección de ciclos.</p>
        <div class="table-wrap"><table>
          <thead><tr><th>Campo</th><th>Lote</th><th>Tipo</th><th>Fecha</th><th>Cultivo</th><th>Campaña</th><th></th></tr></thead>
          <tbody>${filas}</tbody>
        </table></div>
      </div>
    </div>`;
}

async function mgAsignarTrabajo(id) {
  const cultivo  = document.getElementById(`mg-sc-cult-${id}`)?.value?.trim();
  const campania = document.getElementById(`mg-sc-camp-${id}`)?.value?.trim();
  if (!cultivo || !campania) return toast('Completá cultivo y campaña', 'var(--rojo)');
  const r = await _sbW('PATCH', 'trabajos', { cultivo, campania }, `?id=eq.${id}`, 'asignar trabajo');
  if (!r) return;
  toast('✅ Trabajo actualizado');
  await cargarMargenes();
}

// ── ABM de ciclos ─────────────────────────────────────────────────────────────

let _mgFichaTab = 'tecnica'; // 'tecnica' | 'margen'
let _mgMargenLineas = [];   // líneas del margen abierto (con ediciones pendientes)
let _mgMargenData   = null; // registro de margenes_lote cargado
let _mgTcUsd        = null; // TC de referencia (localStorage)

function _mgCargarTc() { _mgTcUsd = parseFloat(localStorage.getItem('tc_dolar')) || null; }
let _mgMoneda       = 'ARS'; // selector de moneda
let _mgKgCosechaActual = 0; // kgCosecha del ciclo abierto (para re-render al cambiar moneda)
let _mgSinPrecioActual = false; // sinPrecioEstimado del ciclo abierto
let _mgTarifasCache      = []; // tarifas_trabajos cargadas (para ficha técnica)
let _mgAlqContratosCache = []; // alquiler_contratos cargados en la sesión de la ficha
let _mgAlqCuotasCache    = []; // alquiler_cuotas cargados en la sesión de la ficha
let _mgAlqIndicesCache   = []; // alquiler_indices cargados en la sesión de la ficha
let _mgAlqManualesCache  = []; // margen_alquiler_campo cargados en la sesión de la ficha

async function mgAbrirFichaCiclo(id) {
  _mgCicloFicha = _mgCiclos.find(c => c.id === id) || null;
  if (!_mgCicloFicha) return;
  _mgFichaTab = 'tecnica';
  // Asegurar tarifas cargadas antes de renderizar la ficha técnica
  if (!_mgTarifasCache.length) {
    const rows = await _mgGet('tarifas_trabajos', '');
    if (rows && rows.length) _mgTarifasCache = rows;
  }
  _mgRenderFichaCiclo();
}

function mgCambiarFichaTab(tab) {
  _mgFichaTab = tab;
  _mgRenderFichaCiclo();
}

// Bloque de ocupación editable en la ficha técnica
function _mgRenderOcupacionFicha(c) {
  const cultNorm = mgNormalizarCultivo(c.cultivo);
  const ciclosDelLote = _mgCiclos
    .filter(x => x.lote_id === c.lote_id && mgNormalizarCultivo(x.cultivo) === cultNorm)
    .sort((a, b) => (a.fecha_inicio || '').localeCompare(b.fecha_inicio || ''));
  const idxCiclo = ciclosDelLote.findIndex(x => x.id === c.id);
  const cicloAnterior = idxCiclo > 0 ? ciclosDelLote[idxCiclo - 1] : null;
  const ocup = mgCalcularOcupacion(c, cicloAnterior);
  const dias = mgDuracionDias(ocup.desde, ocup.hasta);
  const meses = dias != null ? (dias / 30.44).toFixed(1) : '—';
  const avisoCicloAnterior = ocup.sinCicloAnterior
    ? ` <span style="color:#e67e22;font-size:11px" title="Sin ciclo anterior — se usó fecha_inicio − 30 días. Ajustá si es necesario.">⚠ sin ciclo anterior</span>
        <button class="btn-sm" style="font-size:10px;padding:1px 6px;margin-left:4px" onclick="mgOcupDesdeFirstLabor()">Desde primera labor</button>`
    : '';
  return `
    <div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--gris-borde)">
      <div style="font-size:11px;font-weight:600;color:var(--texto-suave);margin-bottom:6px">Período de ocupación (alquiler)</div>
      <div style="display:flex;gap:16px;flex-wrap:wrap;align-items:flex-end">
        <div>
          <label style="font-size:11px;color:var(--texto-suave)">Desde${avisoCicloAnterior}</label><br>
          <input type="date" id="mg-ocup-desde" value="${ocup.desde || ''}"
            style="padding:4px 6px;border:1px solid var(--gris-borde);border-radius:5px;font-size:12px"
            onchange="mgGuardarOcupacion()">
        </div>
        <div>
          <label style="font-size:11px;color:var(--texto-suave)">Hasta</label><br>
          <input type="date" id="mg-ocup-hasta" value="${ocup.hasta || ''}"
            style="padding:4px 6px;border:1px solid var(--gris-borde);border-radius:5px;font-size:12px"
            onchange="mgGuardarOcupacion()">
        </div>
        <div style="font-size:12px;color:var(--texto-suave);padding-bottom:4px">
          ${dias != null ? `${dias} días · ${meses} meses` : '—'}
        </div>
      </div>
    </div>`;
}

async function mgGuardarOcupacion() {
  const ciclo = _mgCicloFicha;
  if (!ciclo) return;
  const desde = document.getElementById('mg-ocup-desde')?.value || null;
  const hasta  = document.getElementById('mg-ocup-hasta')?.value  || null;
  const r = await _sbW('PATCH', 'lote_ciclos', { ocupacion_desde: desde, ocupacion_hasta: hasta }, `?id=eq.${ciclo.id}`, 'ocupación');
  if (!r) return;
  _mgCicloFicha = { ..._mgCicloFicha, ocupacion_desde: desde, ocupacion_hasta: hasta };
  const idx = _mgCiclos.findIndex(c => c.id === ciclo.id);
  if (idx >= 0) _mgCiclos[idx] = { ..._mgCiclos[idx], ocupacion_desde: desde, ocupacion_hasta: hasta };
  toast('Período de ocupación guardado');
}

async function mgOcupDesdeFirstLabor() {
  const ciclo = _mgCicloFicha;
  if (!ciclo) return;
  const cultNorm = mgNormalizarCultivo(ciclo.cultivo);
  const campN    = mgNormalizarCampania(ciclo.campania);
  const trabajosCiclo = _mgTrabajos.filter(t => {
    if (t.lote_id !== ciclo.lote_id) return false;
    if (mgNormalizarCultivo(t.cultivo) !== cultNorm) return false;
    if (ciclo.plurianual) return true; // incluir todos para encontrar el primer labor
    return mgNormalizarCampania(t.campania) === campN;
  }).sort((a, b) => (a.fecha || '').localeCompare(b.fecha || ''));
  const primeraLabor = trabajosCiclo[0];
  if (!primeraLabor || !primeraLabor.fecha) {
    toast('No hay labores registradas para este ciclo', 'var(--rojo)'); return;
  }
  const fechaInput = document.getElementById('mg-ocup-desde');
  if (fechaInput) fechaInput.value = primeraLabor.fecha;
  await mgGuardarOcupacion();
  _mgRenderFichaCiclo(); // actualiza el display de días
}

// Devuelve la lista de campañas para la ficha de un ciclo plurianual.
// No recorta por vida_util: muestra desde campania_implantacion hasta la campaña actual
// (o fecha_fin). Campañas fuera del rango de vida útil pueden abrirse pero sin línea
// de implantación (mgLineaImplantacion devuelve null para ellas).
function _mgCampaniasFicha(ciclo) {
  const ini = ciclo.campania_implantacion || ciclo.campania;
  const fin = ciclo.fecha_fin ? mgCampaniaDeFecha(ciclo.fecha_fin) : _mgCampSel || ciclo.campania;
  let camps = mgCampaniasDePeriodo(mgInicioTemporada(ini) + '-01', mgFinTemporada(fin) + '-01');
  if (!camps.length) camps = [mgNormalizarCampania(ini)];
  // Campañas anteriores a 26/27 no se muestran (no migradas); la impl anterior se usa solo para vida útil
  camps = camps.filter(c => c >= '26/27');
  if (!camps.length) camps = ['26/27'];
  return camps;
}

// Campaña por defecto al abrir la ficha: _mgCampSel si está en la lista, sino la última.
function _mgCampaniaFichaDefault(camps) {
  const campSelN = mgNormalizarCampania(_mgCampSel || '');
  if (campSelN && camps.includes(campSelN)) return campSelN;
  return camps[camps.length - 1] || camps[0];
}

function mgFichaCampSelecionar(camp) {
  _mgFichaCampSel = camp;
  _mgRenderFichaCiclo();
}

function _mgRenderFichaCiclo() {
  const cont = document.getElementById('mg-main');
  if (!cont || !_mgCicloFicha) return;
  const c    = _mgCicloFicha;
  const lote = _mgLotes.find(l => l.id === c.lote_id) || {};
  const campoCanon = mgNombreCanonCampo(lote.campo || '');

  // Para plurianual: inicializar/validar campaña seleccionada
  let campSelectorHtml = '';
  if (c.plurianual) {
    const camps = _mgCampaniasFicha(c);
    if (!_mgFichaCampSel || !camps.includes(mgNormalizarCampania(_mgFichaCampSel))) {
      _mgFichaCampSel = _mgCampaniaFichaDefault(camps);
    }
    // Tira de campañas con margen guardado
    const tira = camps.map(camp => {
      const campN = mgNormalizarCampania(camp);
      const guardado = _mgMargenesGuardados.find(m =>
        m.ciclo_id === c.id && mgNormalizarCampania(m.campania) === campN
      );
      const sel = campN === mgNormalizarCampania(_mgFichaCampSel);
      const margenStr = guardado ? fmtMonto(guardado.margen_ars, 'ARS') : '—';
      return `<button onclick="mgFichaCampSelecionar('${camp}')" style="
          display:flex;flex-direction:column;align-items:center;gap:2px;
          padding:6px 12px;border-radius:8px;border:1px solid var(--bordo);
          cursor:pointer;font-size:12px;min-width:70px;
          background:${sel ? 'var(--bordo)' : 'transparent'};
          color:${sel ? 'white' : 'var(--bordo)'}">
        <span style="font-weight:${sel?'700':'500'}">${camp}</span>
        <span style="font-size:10px;opacity:0.85">${margenStr}</span>
      </button>`;
    }).join('');
    campSelectorHtml = `
      <div class="card" style="margin-bottom:14px">
        <div class="card-body" style="padding:10px 14px">
          <div style="font-size:11px;color:var(--texto-suave);margin-bottom:6px">Campaña (plurianual)</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">${tira}</div>
        </div>
      </div>`;
  }

  // Cabecera con tabs
  const headerHtml = `
    <div style="margin-bottom:14px;display:flex;gap:8px;flex-wrap:wrap;align-items:center">
      <button class="btn-sm" onclick="_mgRenderResumen()">← Volver</button>
      <span style="flex:1"></span>
      <button class="btn-sm btn-outline" onclick="mgAbrirEditarCiclo('${c.id}')">✎ Editar ciclo</button>
      <button class="btn-sm btn-outline" style="color:var(--rojo)" onclick="mgBorrarCiclo('${c.id}')">🗑 Borrar</button>
    </div>
    <div class="card" style="margin-bottom:14px">
      <div class="card-body">
        <div style="display:flex;gap:24px;flex-wrap:wrap;font-size:13px">
          <div><span style="color:var(--texto-suave)">Campo</span><br><strong>${_esc(campoCanon || '—')}</strong></div>
          <div><span style="color:var(--texto-suave)">Lote</span><br><strong>${_esc(lote.lote  || '—')}</strong></div>
          <div><span style="color:var(--texto-suave)">Cultivo</span><br><strong>${_esc(c.cultivo)}</strong></div>
          <div><span style="color:var(--texto-suave)">Campaña</span><br><strong>${_esc(c.campania)}</strong></div>
          <div><span style="color:var(--texto-suave)">Ha</span><br><strong>${c.hectareas ? fmtNum(c.hectareas) : '—'}</strong></div>
          <div><span style="color:var(--texto-suave)">Estado</span><br><strong>${c.fecha_fin ? 'Cosechado' : 'En curso'}</strong></div>
        </div>
      </div>
    </div>
    ${campSelectorHtml}
    <div style="display:flex;gap:0;margin-bottom:14px;border-bottom:2px solid var(--gris-borde)">
      <button onclick="mgCambiarFichaTab('tecnica')" style="padding:8px 16px;border:none;background:none;cursor:pointer;font-size:13px;border-bottom:${_mgFichaTab==='tecnica'?'3px solid var(--bordo);font-weight:600':'none'};margin-bottom:-2px">📋 Ficha técnica</button>
      <button onclick="mgCambiarFichaTab('margen')"  style="padding:8px 16px;border:none;background:none;cursor:pointer;font-size:13px;border-bottom:${_mgFichaTab==='margen' ?'3px solid var(--bordo);font-weight:600':'none'};margin-bottom:-2px">💰 Margen bruto</button>
    </div>
  `;

  if (_mgFichaTab === 'margen') {
    _mgRenderTabMargen(cont, c, lote, headerHtml);
    return;
  }

  // ── Tab técnica ───────────────────────────────────────────────────────────

  // Trabajos del ciclo: para plurianual, solo la campaña seleccionada
  const cultNorm = mgNormalizarCultivo(c.cultivo);
  const campTecN = mgNormalizarCampania(c.plurianual ? (_mgFichaCampSel || c.campania) : c.campania);
  const trabajosCiclo = _mgTrabajos.filter(t => {
    if (t.lote_id !== c.lote_id) return false;
    if (mgNormalizarCultivo(t.cultivo) !== cultNorm) return false;
    return mgNormalizarCampania(t.campania) === campTecN;
  }).sort((a, b) => (a.fecha || '').localeCompare(b.fecha || ''));

  const pasadas  = mgPasadasPorLabor(trabajosCiclo);
  const duracion = mgDuracionDias(c.fecha_inicio, c.fecha_fin);

  // Tabla de labores — con costo contratista y fila de totales
  const ha_ciclo = c.hectareas || 0;
  let sumHaLab = 0, sumTarifaRef = 0, sumCostoCont = 0;
  const filasLabores = trabajosCiclo.map(t => {
    const maqRow  = (t.trabajo_maquinaria || [])[0] || {};
    const contRow = (t.trabajo_contratista || [])[0] || {};
    const quienHizo = maqRow.maquinaria?.nombre
      ? `Propio (${_esc(maqRow.maquinaria.nombre)})`
      : (contRow.partes?.nombre ? `Contratista: ${_esc(contRow.partes.nombre)}` : '—');
    const costoReal = maqRow.cobro_total_pesos != null
      ? fmtMonto(maqRow.cobro_total_pesos, 'ARS')
      : '<span style="color:var(--texto-suave)">—</span>';
    const esContratista = !!(contRow.partes?.nombre || (t.trabajo_contratista || []).length > 0);
    // Usar misma lógica de resolución de tarifa que el margen
    let tarifaRefVal = null;
    if (!esContratista && t.hectareas) {
      const res = mgResolverTarifaLabor(t, _mgTarifasCache || []);
      if (res.tarifaHa != null) tarifaRefVal = res.tarifaHa * t.hectareas;
    }
    const costoCont = contRow.costo != null ? contRow.costo : null;
    if (t.hectareas) sumHaLab += t.hectareas;
    if (tarifaRefVal != null) sumTarifaRef += tarifaRefVal;
    if (costoCont != null) sumCostoCont += costoCont;
    return `<tr>
      <td>${t.fecha || '—'}</td>
      <td>${_esc(t.tipo_labor)}</td>
      <td style="text-align:right">${t.hectareas != null ? fmtNum(t.hectareas) : '—'}</td>
      <td>${quienHizo}</td>
      <td>${t.cantidad_rollos != null ? fmtNum(t.cantidad_rollos) : '—'}</td>
      <td>${t.rendimiento != null ? fmtNum(t.rendimiento) + ' kg' : '—'}</td>
      <td style="text-align:right">${costoReal}</td>
      <td style="text-align:right">${tarifaRefVal != null ? fmtMonto(tarifaRefVal,'ARS') : '<span style="color:var(--texto-suave)">—</span>'}</td>
      <td style="text-align:right">${costoCont != null ? fmtMonto(costoCont,'ARS') : '<span style="color:var(--texto-suave)">—</span>'}</td>
    </tr>`;
  }).join('');
  const totalLabores = sumTarifaRef + sumCostoCont;
  const filaLabTotales = trabajosCiclo.length ? `<tr style="border-top:2px solid var(--gris-borde);font-weight:700">
    <td colspan="2" style="font-size:12px">Total labores</td>
    <td style="text-align:right">${sumHaLab ? fmtNum(sumHaLab) : '—'}</td>
    <td colspan="3"></td>
    <td></td>
    <td style="text-align:right">${sumTarifaRef ? fmtMonto(sumTarifaRef,'ARS') : '—'}</td>
    <td style="text-align:right">${sumCostoCont ? fmtMonto(sumCostoCont,'ARS') : '—'}</td>
  </tr>
  <tr style="background:var(--fondo-alt,#f5f5f5)">
    <td colspan="6" style="font-size:12px;font-style:italic;color:var(--texto-suave)">Total labores (ref+cont)${ha_ciclo ? ' · /ha' : ''}</td>
    <td></td>
    <td colspan="2" style="text-align:right;font-weight:700">${fmtMonto(totalLabores,'ARS')}${ha_ciclo ? ' · '+fmtMonto(totalLabores/ha_ciclo,'ARS')+'/ha' : ''}</td>
  </tr>` : '';

  // Tabla de insumos — con subtotal y /ha
  const todosInsumos = trabajosCiclo.flatMap(t =>
    (t.trabajo_insumos || []).map(ins => ({ ...ins, _fecha: t.fecha, _labor: t.tipo_labor }))
  );
  let sumInsumos = 0, nSinPrecio = 0;
  const filasInsumos = todosInsumos.map(ins => {
    if (ins.costo_total != null) sumInsumos += ins.costo_total; else nSinPrecio++;
    const costoHtml = ins.costo_total != null
      ? fmtMonto(ins.costo_total, 'ARS')
      : '<span style="color:var(--rojo);font-size:11px">Sin precio</span>';
    return `<tr>
      <td>${ins._fecha || '—'}</td>
      <td>${_esc(ins.insumo || '—')}</td>
      <td>${_esc(ins._labor || '—')}</td>
      <td style="text-align:right">${ins.cantidad != null ? fmtNum(ins.cantidad, 2) : '—'}</td>
      <td style="text-align:right">${costoHtml}</td>
    </tr>`;
  }).join('');
  const filaInsSubtotal = todosInsumos.length ? `<tr style="border-top:2px solid var(--gris-borde);font-weight:700">
    <td colspan="4" style="font-size:12px">Subtotal insumos${nSinPrecio ? ` <span style="font-weight:400;color:var(--rojo);font-size:11px">(${nSinPrecio} sin precio)</span>` : ''}</td>
    <td style="text-align:right">${fmtMonto(sumInsumos,'ARS')}${ha_ciclo ? `<br><span style="font-weight:400;font-size:11px;color:var(--texto-suave)">/ha: ${fmtMonto(sumInsumos/ha_ciclo,'ARS')}</span>` : ''}</td>
  </tr>` : '';

  // Pasadas resumen
  const pasadasHtml = Object.entries(pasadas).map(([tipo, n]) =>
    `<div style="display:inline-block;margin-right:12px;font-size:12px"><strong>${n}</strong> ${_esc(tipo)}</div>`
  ).join('');

  cont.innerHTML = headerHtml + `
    <div class="card" style="margin-bottom:14px">
      <div class="card-body">
        <div style="display:flex;gap:24px;flex-wrap:wrap;font-size:13px">
          <div><span style="color:var(--texto-suave)">Siembra</span><br><strong>${c.fecha_inicio || '—'}</strong></div>
          <div><span style="color:var(--texto-suave)">Cosecha</span><br><strong>${c.fecha_fin || 'Abierto'}</strong></div>
          ${duracion != null ? `<div><span style="color:var(--texto-suave)">Duración</span><br><strong>${duracion} días</strong></div>` : ''}
          ${c.plurianual ? `<div><span style="color:var(--texto-suave)">Vida útil</span><br><strong>${c.vida_util_campanias ? c.vida_util_campanias + ' camp.' : 'Permanente'}</strong></div>` : ''}
        </div>
        ${_mgRenderOcupacionFicha(c)}
        ${pasadasHtml ? `<div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--gris-borde)">${pasadasHtml}</div>` : ''}
      </div>
    </div>

    <div class="card" style="margin-bottom:14px">
      <div class="card-header"><h3>🚜 Labores (${trabajosCiclo.length})</h3></div>
      <div class="card-body">
        ${trabajosCiclo.length ? `
        <div class="table-wrap"><table>
          <thead><tr>
            <th>Fecha</th><th>Tipo</th><th style="text-align:right">Ha</th><th>Quién</th>
            <th>Rollos</th><th>Rinde</th>
            <th style="text-align:right">Costo real</th>
            <th style="text-align:right">Tarifa ref.</th>
            <th style="text-align:right">Costo cont.</th>
          </tr></thead>
          <tbody>${filasLabores}${filaLabTotales}</tbody>
        </table></div>` : '<div style="font-size:13px;color:var(--texto-suave)">Sin labores registradas para este ciclo.</div>'}
      </div>
    </div>

    ${todosInsumos.length ? `
    <div class="card">
      <div class="card-header"><h3>🌱 Insumos (${todosInsumos.length})</h3></div>
      <div class="card-body">
        <div class="table-wrap"><table>
          <thead><tr><th>Fecha</th><th>Insumo</th><th>Labor</th><th style="text-align:right">Cantidad</th><th style="text-align:right">Costo total</th></tr></thead>
          <tbody>${filasInsumos}${filaInsSubtotal}</tbody>
        </table></div>
      </div>
    </div>` : ''}
  `;
}

// ── Helpers compartidos rollos/pastaje (C2-2) ────────────────────────────────

// _mgCicloVivoEnCampania: alias de mgCicloVivoEnCampania (definida en margenes_calc.js)
const _mgCicloVivoEnCampania = (ciclo, campN) => mgCicloVivoEnCampania(ciclo, campN);

// Agrega líneas de rollos al array `out` para el ciclo dado.
// trabajosCiclo: trabajos ya filtrados por ciclo/campaña
function _mgAgregarLineasRollos(out, ciclo, campN, trabajosCiclo, dc) {
  if (!mgEsAlfalfa(ciclo.cultivo) && !mgEsPasturaPermanente(ciclo.cultivo)) return;
  const hechosArr    = mgRollosHechos(trabajosCiclo);
  const ventas       = (dc.rollosRows || []).filter(v =>
    v.ciclo_id === ciclo.id && mgNormalizarCampania(v.campania) === campN
  );
  const precioRef    = (dc.todosPrecios || []).find(p =>
    p.producto === 'rollo' && p.tipo === 'referencia_consumo' &&
    mgNormalizarCampania(p.campania) === campN
  );
  const precioRefUsd = precioRef ? precioRef.precio : null;
  const lineasRollos = mgLineasRollos({ hechosArr, ventas, precioRefUsd, tcUsd: _mgTcUsd });
  out.push(...lineasRollos);
}

// Agrega líneas de pastaje al array `out` para el ciclo dado.
function _mgAgregarLineasPastaje(out, ciclo, campN, dc) {
  const contratosLotes = (dc.contratosLotesRows || _mgContratosLotes || []);
  const contratoIdsDeEsteLote = contratosLotes
    .filter(cl => cl.lote_id === ciclo.lote_id)
    .map(cl => cl.contrato_id);
  const contratosCobra = (dc.alqContratos || []).filter(c =>
    c.sentido === 'cobra' && contratoIdsDeEsteLote.includes(c.id)
  );
  for (const contrato of contratosCobra) {
    const cuotasContrato = (dc.alqCuotas || []).filter(q => q.contrato_id === contrato.id);
    // Suma de ha de todos los ciclos vinculados al contrato que están vivos en campN
    const loteIdsVinculados = contratosLotes
      .filter(cl => cl.contrato_id === contrato.id)
      .map(cl => cl.lote_id);
    const ciclosVinculados = (_mgCiclos || []).filter(c =>
      loteIdsVinculados.includes(c.lote_id) && _mgCicloVivoEnCampania(c, campN)
    );
    const haTotalVinculada = ciclosVinculados.length > 0
      ? ciclosVinculados.reduce((s, c) => s + (c.hectareas || 0), 0)
      : null;
    const haContrato = contrato.hectareas || null;
    if (!haTotalVinculada) {
      // Contrato sin ciclo activo en esta campaña → aviso en lugar de 100%
      out.push({
        id_ref: `pastaje_${contrato.id}_sin_ciclo`,
        tipo: 'ingreso', rubro: 'pastaje',
        concepto: `Pastaje — ${contrato.nombre || 'contrato'} (sin ciclo activo en ${campN})`,
        monto_ars: null, monto_usd: null,
        origen: 'calculado', es_estimado: false, ajustada: false, excluida: false,
        nota: 'Contrato sin lote activo en esta campaña',
        faltante: true,
      });
      continue;
    }
    // Aviso ámbar cuando los lotes vinculados no cubren todas las ha del contrato
    if (haContrato && haTotalVinculada < haContrato) {
      out.push({
        id_ref: `pastaje_${contrato.id}_aviso_ha`,
        tipo: 'ingreso', rubro: 'pastaje',
        concepto: `Pastaje — el contrato cubre ${haContrato} ha y hay ${haTotalVinculada} ha vinculadas (vincular más lotes)`,
        monto_ars: 0, monto_usd: 0,
        _aviso_implicito: true,
        origen: 'calculado', es_estimado: false, ajustada: false, excluida: false,
      });
    }
    const lineaPastaje = mgLineaPastaje({
      contrato, cuotas: cuotasContrato,
      campania: campN, haLote: ciclo.hectareas,
      haTotalVinculada, haContrato, indices: dc.alqIndices,
      tcUsd: _mgTcUsd,
    });
    if (lineaPastaje) out.push(lineaPastaje);
  }
}

// Agrega línea de ingreso de carne para el ciclo y campaña dados.
// Fuente: dc.carne (si está disponible, para resumen/campaña) o _mgCarneCache global (ficha).
function _mgAgregarLineasCarne(out, ciclo, campN, dc) {
  const fuente = (dc && dc.carne) ? dc.carne : (_mgCarneCache || []);
  const registros = fuente.filter(r => r.ciclo_id === ciclo.id);
  if (!registros.length) return;
  const fuentePrecios = (dc && dc.todosPrecios) ? dc.todosPrecios : (_mgPreciosCache || []);
  const precioRow = fuentePrecios.find(p =>
    p.producto === 'carne' && p.tipo === 'referencia' &&
    mgNormalizarCampania(p.campania) === campN
  );
  const precioKg = precioRow ? { precio: precioRow.precio, unidad: precioRow.unidad } : null;
  const lineaCarne = mgLineaCarne({
    registros, campania: campN,
    haGanaderia: ciclo.hectareas_ganaderia || ciclo.hectareas,
    precioKg, tcUsd: _mgTcUsd,
  });
  if (lineaCarne) out.push(lineaCarne);
}

// Funciones usadas por reporte_margenes.js para datos plurianuales del ciclo
function _mgValsCampanias(ciclo) {
  if (!ciclo || !ciclo.plurianual) return [];
  const camps = _mgCampaniasFicha(ciclo);
  // Construir dc desde los caches globales (ya cargados al abrir la ficha)
  const dc = {
    todasLiquidaciones: _mgFichaTodasLiq || [],
    todosPrecios: _mgPreciosCache || [],
    tarifas: _mgTarifasCache || [],
    tablaPrecios: _mgFichaTablaPrecios || [],
    alqContratos: _mgAlqContratosCache || [],
    alqCuotas: _mgAlqCuotasCache || [],
    alqIndices: _mgAlqIndicesCache || [],
    alqManuales: _mgAlqManualesCache || [],
    boletas: _mgFichaBoletas || [],
    rollosRows: _mgRollosData || [],
    carne: _mgCarneCache || [],
    contratosLotesRows: _mgContratosLotes || [],
  };
  return camps.map(campN => {
    // Calcular en vivo para tener aportes; los caches globales ya están cargados al abrir la ficha
    const { lineas } = _mgComputarLineasFicha(ciclo, campN, dc);
    const activas  = lineas.filter(l => !l.excluida && !l.tercero);
    const conMonto = activas.filter(l => l.monto_ars != null);
    const ingreso  = conMonto.filter(l => l.tipo === 'ingreso').reduce((s, l) => s + l.monto_ars, 0);
    const costo    = conMonto.filter(l => l.tipo === 'costo').reduce((s, l) => s + l.monto_ars, 0);
    const aportes  = mgAportesMargen(activas);
    return {
      campania: campN,
      ingresoArs: ingreso, costoArs: costo, margenArs: ingreso - costo,
      aporteAgricola: aportes.agricola, aporteGanadero: aportes.ganadero, aporteOtros: aportes.otros,
    };
  });
}

function _mgRollosPorCampania(ciclo) {
  if (!ciclo || !ciclo.plurianual) return [];
  const camps = _mgCampaniasFicha ? _mgCampaniasFicha(ciclo) : [];
  const cultNorm = mgNormalizarCultivo(ciclo.cultivo);
  return camps.map(campN => {
    const trabajosCamp = (_mgTrabajos||[]).filter(t =>
      t.lote_id === ciclo.lote_id &&
      mgNormalizarCultivo(t.cultivo) === cultNorm &&
      mgNormalizarCampania(t.campania) === campN &&
      t.tipo_labor === 'enrollado' && (t.cantidad_rollos || 0) > 0
    );
    const hechos = trabajosCamp.reduce((s, t) => s + (t.cantidad_rollos || 0), 0);
    const ventas = (_mgRollosData||[]).filter(v => mgNormalizarCampania(v.campania) === campN);
    const vendidos = ventas.reduce((s, v) => s + (v.cantidad || 0), 0);
    const fmtFechaTanda = f => { if (!f) return '—'; const [y,m,d] = f.split('-'); return `${d||'?'}/${m||'?'}/${y||'?'}`; };
    const tandas = trabajosCamp.map(t => `${fmtFechaTanda(t.fecha)} · ${t.cantidad_rollos}`).join(', ');
    return { campania: campN, hechos, vendidos, consumo: Math.max(0, hechos - vendidos), tandas };
  }).filter(r => r.hechos > 0 || r.vendidos > 0);
}

function _mgImplantacionResumen(ciclo) {
  if (!ciclo || !ciclo.plurianual) return null;
  const campImpl = ciclo.campania_implantacion;
  const vidaUtil = ciclo.vida_util_campanias;
  if (!vidaUtil) return null;
  const cultNorm = mgNormalizarCultivo(ciclo.cultivo);
  const todosLoteTrabj = (_mgTrabajos || []).filter(t =>
    t.lote_id === ciclo.lote_id && mgNormalizarCultivo(t.cultivo) === cultNorm
  );
  const trabajosImpl = campImpl ? mgTrabajosImplantacion(todosLoteTrabj, campImpl) : [];
  const costoImpl = mgCostoTotalImplantacion(trabajosImpl, _mgTarifasCache || [], ciclo.hectareas || 1, _mgTcUsd);
  const costoManual = ciclo.implantacion_manual_ars || 0;
  const totalArs = (costoImpl.costoTotal || 0) + costoManual;
  if (!totalArs) return null;
  return {
    totalArs, vidaUtil, cuotaArs: totalArs / vidaUtil,
    nTrabajos: trabajosImpl.length, costoManual,
  };
}

// ── Tab Margen bruto ──────────────────────────────────────────────────────────

// Calcula las líneas de margen para la ficha (plurianual o no), usando una campaña
// específica. dc = objeto con datos ya cargados ({ todasLiquidaciones, todosPrecios,
// tarifas, tablaPrecios, alqContratos, alqCuotas, alqIndices, alqManuales, boletas }).
function _mgComputarLineasFicha(ciclo, campSel, dc) {
  const lote       = _mgLotes.find(l => l.id === ciclo.lote_id) || {};
  const campoCanon = mgNombreCanonCampo(lote.campo || '');
  const cultNorm   = mgNormalizarCultivo(ciclo.cultivo);
  const campN      = mgNormalizarCampania(campSel);

  // Trabajos de implantación (para excluir de las líneas normales en plurianual)
  const todosLoteTrabj = _mgTrabajos.filter(t =>
    t.lote_id === ciclo.lote_id && mgNormalizarCultivo(t.cultivo) === cultNorm
  );
  const trabajosImpl = ciclo.plurianual && ciclo.campania_implantacion
    ? mgTrabajosImplantacion(todosLoteTrabj, ciclo.campania_implantacion)
    : [];
  const implIdSet = new Set(trabajosImpl.map(t => t.id));

  const trabajosCiclo = _mgTrabajos.filter(t => {
    if (t.lote_id !== ciclo.lote_id) return false;
    if (mgNormalizarCultivo(t.cultivo) !== cultNorm) return false;
    if (ciclo.plurianual) {
      if (mgNormalizarCampania(t.campania) !== campN) return false;
      if (implIdSet.has(t.id)) return false;  // excluir implantación de las líneas normales
      return true;
    }
    return mgNormalizarCampania(t.campania) === campN;
  });

  const liquidaciones = (dc.todasLiquidaciones || []).filter(l => mgNormalizarCampania(l.campania) === campN);
  const precios       = (dc.todosPrecios || []).filter(p => mgNormalizarCampania(p.campania) === campN);

  const kgTotalCultivo = _mgTrabajos
    .filter(t => mgNormalizarCultivo(t.cultivo) === cultNorm &&
                 mgNormalizarCampania(t.campania) === campN &&
                 t.tipo_labor === 'cosecha' && t.rendimiento > 0)
    .reduce((s, t) => s + (t.rendimiento || 0), 0);
  const kgTotalVendidosCultivo = liquidaciones
    .filter(l => mgNormalizarCultivo(l.grano || '') === cultNorm)
    .reduce((s, l) => s + (l.kg || 0), 0);

  const ciclosDelLote = _mgCiclos
    .filter(c => c.lote_id === ciclo.lote_id && mgNormalizarCultivo(c.cultivo) === cultNorm)
    .sort((a, b) => (a.fecha_inicio || '').localeCompare(b.fecha_inicio || ''));
  const idxCiclo    = ciclosDelLote.findIndex(c => c.id === ciclo.id);
  const cicloAnterior = idxCiclo > 0 ? ciclosDelLote[idxCiclo - 1] : null;
  const ocupacion   = mgCalcularOcupacion(ciclo, cicloAnterior);

  // Para plurianual: recortar la ocupación a la campaña elegida antes de calcular alquiler.
  // Así mgCostoAlquilerCiclo solo ve una campaña y no genera "faltante" para las demás.
  const ocupParaAlq = ciclo.plurianual ? (mgOcupacionEnCampania(ocupacion, campN) || ocupacion) : ocupacion;
  const campanasTocadas = mgCampaniasDePeriodo(ocupParaAlq.desde, ocupParaAlq.hasta);
  const alqTodas = {};
  for (const c of campanasTocadas) {
    alqTodas[c] = mgAlquilerCampoCampania(
      campoCanon, c, dc.alqContratos, dc.alqCuotas, dc.alqManuales, dc.alqIndices,
      { tcDolar: _mgTcUsd, boletas: dc.boletas || [] }
    );
  }
  const alquileresPorCampania = Object.keys(alqTodas).length ? alqTodas : {};

  const cicloParaCalc = ciclo.plurianual ? { ...ciclo, campania: campSel } : ciclo;

  const { lineas: lineasCalc, estado, kgCosecha, sinPrecioEstimado } =
    mgCalcularLineasCiclo(cicloParaCalc, trabajosCiclo, liquidaciones, precios, dc.tarifas || [],
      { tcUsd: _mgTcUsd, kgTotalCultivo: kgTotalCultivo || undefined,
        tablaPrecios: dc.tablaPrecios || [],
        alquileresPorCampania: Object.keys(alquileresPorCampania).length ? alquileresPorCampania : undefined,
        ocupacion: ocupParaAlq, modoAlquiler: ciclo.modo_alquiler || 'auto',
        kgTotalVendidosCultivo: kgTotalVendidosCultivo || undefined,
        preciosMercado: dc.sinMercado ? [] : _mgMercadoCache });

  // ── Rollos, pastaje y carne (C2-2 / C2-3) ───────────────────────────────────
  _mgAgregarLineasRollos(lineasCalc, ciclo, campN, trabajosCiclo, dc);
  _mgAgregarLineasPastaje(lineasCalc, ciclo, campN, dc);
  _mgAgregarLineasCarne(lineasCalc, ciclo, campN, dc);

  // Agregar línea de implantación para ciclos plurianuales
  if (ciclo.plurianual) {
    const campImpl = ciclo.campania_implantacion;
    const costoImpl = mgCostoTotalImplantacion(trabajosImpl, dc.tarifas || [], ciclo.hectareas || 1, _mgTcUsd);
    const anioImpl  = parseInt(((campImpl || '').split('/')[0] || '99'), 10);
    const antesde2627 = anioImpl < 26;
    const lineaImpl = mgLineaImplantacion({
      campania: campN, campania_implantacion: campImpl,
      vida_util_campanias: ciclo.vida_util_campanias,
      costoTotalImpl: costoImpl.costoTotal,
      implantacion_manual_ars: ciclo.implantacion_manual_ars || null,
      antesde2627, tcUsd: _mgTcUsd,
    });
    if (lineaImpl) lineasCalc.push(lineaImpl);
  }

  return { lineas: lineasCalc, estado, kgCosecha, sinPrecioEstimado, ocupacion };
}

async function _mgRenderTabMargen(cont, ciclo, lote, headerHtml) {
  cont.innerHTML = headerHtml + '<div id="mg-margen-cont" style="padding:4px 0"><div style="padding:24px;text-align:center;color:var(--texto-suave);font-size:13px">Cargando margen…</div></div>';
  const mc = document.getElementById('mg-margen-cont');

  try {
  // Leer TC de localStorage
  _mgCargarTc();

  // Cargar datos: margenes_lote del ciclo + liquidaciones + precios estimados + tarifas
  // Para plurianual: usar campaña seleccionada en la ficha; para anuales: campaña del ciclo
  const campSel = (ciclo.plurianual && _mgFichaCampSel) ? _mgFichaCampSel : ciclo.campania;
  const campN = mgNormalizarCampania(campSel);
  const lote  = _mgLotes.find(l => l.id === ciclo.lote_id) || {};

  const [margenRows, todasLiquidaciones, todosPrecios, tarifas, tablaPrecios,
         alqContratos, alqCuotas, alqIndices, alqManuales, boletasRaw,
         rollosRows, contratosLotesRows, carneRows] = await Promise.all([
    _mgGet('margenes_lote', `?ciclo_id=eq.${ciclo.id}&campania=eq.${encodeURIComponent(campN)}&limit=1`),
    _mgGet('liquidaciones_granos', '?order=fecha.asc'),
    _mgGet('margen_precios', '?order=campania.desc,producto.asc'),
    _mgGet('tarifas_trabajos', ''),
    _mgGet('tabla_precios', '?order=rubro,producto'),
    _mgGet('alquiler_contratos', '?select=id,nombre,sentido,campo,hectareas,lotes,activo,serie_indice&activo=eq.true'),
    _mgGet('alquiler_cuotas', '?select=id,contrato_id,campania,kg,indice,total,neto,dolar&order=mes.asc'),
    _mgGet('alquiler_indices', '?select=mes,promedio,serie&order=mes.desc&limit=60'),
    _mgGet('margen_alquiler_campo', ''),
    _mgGet('boletas', '?select=id,fecha,concepto,monto,proveedor,categoria,observaciones'),
    _mgGet('margen_rollos', `?ciclo_id=eq.${ciclo.id}`),
    _mgGet('alquiler_contrato_lotes', ''),
    _mgGet('margen_carne', `?ciclo_id=eq.${ciclo.id}`),
  ]);
  const boletas = (boletasRaw || []).filter(b => {
    try { return JSON.parse(b.observaciones || '{}').tipo_factura === 'recibida'; } catch(e) { return false; }
  });

  _mgAlqContratosCache = alqContratos;
  _mgAlqCuotasCache    = alqCuotas;
  _mgAlqIndicesCache   = alqIndices;
  _mgAlqManualesCache  = alqManuales;
  _mgRollosData        = rollosRows || [];
  _mgCarneCache        = carneRows || [];
  _mgContratosLotes    = contratosLotesRows || [];
  _mgPreciosCache      = todosPrecios || [];
  _mgMercadoCache      = await _mgGet('precios', '?order=fecha.desc,created_at.desc');
  _mgFichaTodasLiq     = todasLiquidaciones || [];
  _mgFichaTablaPrecios = tablaPrecios || [];
  _mgFichaBoletas      = boletas;

  _mgMargenData = margenRows[0] || null;
  let lineasGuardadas = [];
  if (_mgMargenData) {
    lineasGuardadas = await _mgGet('margen_lineas', `?margen_id=eq.${_mgMargenData.id}&order=orden.asc`);
  }

  _mgTarifasCache = tarifas || [];

  const dc = { todasLiquidaciones, todosPrecios, tarifas, tablaPrecios,
               alqContratos, alqCuotas, alqIndices, alqManuales, boletas,
               rollosRows, carne: carneRows || [],
               contratosLotesRows, sinMercado: _mgMargenData?.estado === 'cerrado' };
  const { lineas: lineasCalc, estado, kgCosecha, sinPrecioEstimado } =
    _mgComputarLineasFicha(ciclo, campSel, dc);

  _mgMargenLineas = _mgMergeLineas(lineasCalc, lineasGuardadas, _mgMargenData?.estado === 'cerrado');
  _mgKgCosechaActual = kgCosecha;
  _mgSinPrecioActual = sinPrecioEstimado;
  // Punto 3: sincronizar _mgResumenCalc con lo que muestra la ficha
  _mgActualizarResumenCalc(ciclo.id, _mgMargenLineas);

  _mgRenderMargenContenido(mc, ciclo, lote, estado, kgCosecha, sinPrecioEstimado);
  } catch(e) {
    mc.innerHTML = `<div style="padding:16px;background:#fde;border:1px solid var(--rojo);border-radius:8px;color:var(--rojo);font-size:13px">
      <strong>No se pudo cargar el margen:</strong><br>${_esc(e.message || String(e))}
    </div>`;
    console.error('[_mgRenderTabMargen]', e);
  }
}

// Mezcla líneas calculadas con líneas guardadas (respeta ajustes y manuales)
function _mgMergeLineas(lineasCalc, lineasGuardadas, cerrado) {
  if (!lineasGuardadas.length) return lineasCalc.map((l, i) => ({ ...l, _idx: i }));
  const guardMap = Object.fromEntries(lineasGuardadas.map(l => [l.id_ref, l]));
  const result = lineasCalc.map((l, i) => {
    const g = guardMap[l.id_ref];
    if (!g) return { ...l, _idx: i };
    if (cerrado && !g.ajustada && l.id_ref === 'granos_sin_vender') {
      return { ...mgLineaCerrada(l, g), _idx: i, monto_ars_calc: l.monto_ars, monto_usd_calc: l.monto_usd,
               ajustada: false, excluida: g.excluida || false };
    }
    return {
      ...l, _idx: i,
      monto_ars: g.ajustada ? g.monto_ars : l.monto_ars,
      monto_usd: g.ajustada ? g.monto_usd : l.monto_usd,
      monto_ars_calc: l.monto_ars,
      monto_usd_calc: l.monto_usd,
      ajustada: g.ajustada || false,
      excluida: g.excluida || false,
      nota: g.nota || l.nota,
    };
  });
  // Agregar líneas manuales guardadas que no están en lineasCalc
  lineasGuardadas.filter(g => g.origen === 'manual').forEach((g, i) => {
    result.push({ ...g, _idx: result.length });
  });
  return result;
}

function _mgRenderMargenContenido(mc, ciclo, lote, estado, kgCosecha, sinPrecioEstimado) {
  const campSel = (ciclo.plurianual && _mgFichaCampSel) ? _mgFichaCampSel : ciclo.campania;
  const ha = ciclo.hectareas || 0;
  const haDiv = ha || 1; // para evitar /0 en cálculos /ha
  const { ingreso, costo, margen, incompleto } = mgCalcularMargen(_mgMargenLineas, haDiv);
  const cerrado = _mgMargenData?.estado === 'cerrado';
  const enCurso = estado === 'en_curso';

  const hayIngresoEstimado = _mgMargenLineas.some(l => !l.excluida && l.tipo === 'ingreso' && l.es_estimado);
  const estadoBadge = cerrado
    ? '<span class="badge badge-verde">Cerrado</span>'
    : enCurso
      ? '<span class="badge badge-celeste">En curso</span>'
      : incompleto
        ? '<span class="badge" style="background:#ffc107;color:#000">Incompleto</span>'
        : hayIngresoEstimado
          ? '<span class="badge" style="background:#e67e22;color:#fff">Estimado</span>'
          : '<span class="badge badge-celeste">Con datos</span>';

  const moneda = _mgMoneda;
  const tc = _mgTcUsd || 1;

  // Calcula porcentajes del ciclo una vez y los reutiliza en toda la tabla
  const _pcts = mgPorcentajesCiclo(_mgMargenLineas);

  // Formatea un porcentaje (0–1) como "12,6%" con un decimal, o null/"" si no hay
  function fmtPct(v) {
    if (v == null) return '';
    const abs = Math.abs(v);
    const str = abs < 0.001 ? '<0,1%' : (abs * 100).toFixed(1).replace('.', ',') + '%';
    const signed = v < 0 ? '-' + str : str;
    const col = v < 0 ? 'color:var(--rojo)' : 'color:var(--texto-suave)';
    return `<span style="font-size:10px;${col};margin-left:4px">${signed}</span>`;
  }

  function mFmtDual(ars, usd, approx, pctVal) {
    const hasUsd = usd != null;
    const hasArs = ars != null;
    const pctHtml = pctVal != null ? fmtPct(pctVal) : '';
    if (moneda === 'USD') {
      const principal = hasUsd ? fmtMonto(usd, 'USD') : '<span style="color:var(--texto-suave)">—</span>';
      const sec = hasArs ? `<span style="font-size:10px;color:var(--texto-suave);margin-left:4px">${approx ? '~' : ''}${fmtMonto(ars, 'ARS')}${pctHtml}</span>` : '';
      return principal + sec;
    } else {
      const principal = fmtMonto(ars || 0, 'ARS');
      const usdReal = hasUsd ? usd : (hasArs ? (ars || 0) / tc : null);
      const sec = usdReal != null ? `<span style="font-size:10px;color:var(--texto-suave);margin-left:4px">${approx || !hasUsd ? '~' : ''}US$ ${fmtNum(Math.round(usdReal))}${pctHtml}</span>` : '';
      return principal + sec;
    }
  }

  // ── Tarjetas: 2 filas, orden Costo → Ingreso → Margen ──────────────────────
  function mkCard(label, arsVal, colorStyle, pctVal) {
    const usdVal = arsVal != null ? arsVal / tc : null;
    const val = arsVal != null ? mFmtDual(arsVal, usdVal, true) : '<span style="color:var(--texto-suave)">—</span>';
    const pctHtml = pctVal != null ? `<div style="font-size:10px;margin-top:2px">${fmtPct(pctVal)}</div>` : '';
    return `<div class="card mg-monto" style="padding:10px 12px;text-align:center">
      <div style="font-size:11px;color:var(--texto-suave);margin-bottom:3px">${label}</div>
      <div class="mg-monto-val" style="font-size:15px;font-weight:700;${colorStyle||''}">${val}</div>
      ${pctHtml}
    </div>`;
  }
  const margenColor = margen >= 0 ? 'color:var(--verde)' : 'color:var(--rojo)';
  // ── Indiferencia y costo de producción (null: plurianual, ganadero o sin granos) ──
  const ind = mgTextosIndiferencia(mgIndiferenciaCiclo({ ciclo: { ...ciclo, campania: campSel },
    lineas: _mgMargenLineas, ha, kgCosecha, precios: _mgPreciosCache,
    preciosMercado: cerrado ? [] : _mgMercadoCache, tc: _mgTcUsd }), { moneda, tc: _mgTcUsd });
  const chico = (texto, color) => texto ? `<div style="font-size:11px;color:${color || 'var(--texto-suave)'};margin-top:2px">${texto}</div>` : '';
  const nota = texto => texto ? `<div style="margin-top:4px"><span class="badge badge-gris" style="font-size:10px">${texto}</span></div>` : '';
  const indiferenciaHtml = !ind ? '' : `
      <div style="font-size:11px;color:var(--texto-suave);margin-bottom:4px;font-weight:600">Indiferencia y costo de producción</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px;margin-bottom:8px">
        <div class="card mg-indif" style="padding:10px 12px;text-align:center">
          <div style="font-size:11px;color:var(--texto-suave);margin-bottom:3px">Rendimiento de indiferencia</div>
          <div style="font-size:15px;font-weight:700${ind.negativo ? ';color:var(--rojo)' : ''}">${ind.rinde}${ind.rindeQq ? `<span style="font-size:11px;font-weight:400;color:var(--texto-suave);margin-left:6px">${ind.rindeQq}</span>` : ''}</div>
          ${chico(ind.lote, ind.negativo ? 'var(--rojo)' : null)}
          ${nota(ind.notaPrecio)}${nota(ind.notaCosto)}
        </div>
        <div class="card mg-costoprod" style="padding:10px 12px;text-align:center">
          <div style="font-size:11px;color:var(--texto-suave);margin-bottom:3px">Costo de producir</div>
          <div style="font-size:15px;font-weight:700">${ind.costo}${ind.costoAlt ? `<span style="font-size:10px;font-weight:400;color:var(--texto-suave);margin-left:4px">${ind.costoAlt}</span>` : ''}</div>
          ${chico(ind.costoDetalle)}
          ${nota(ind.notaCosto)}
        </div>
      </div>`;

  const tarjetasHtml = `<div style="margin-bottom:14px">${indiferenciaHtml}
      <div style="font-size:11px;color:var(--texto-suave);margin-bottom:4px;font-weight:600">Por hectárea${ha ? ' ('+fmtNum(ha)+' ha)' : ''}</div>
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:8px">
        ${mkCard('Costo / ha', ha ? costo/ha : null, null, _pcts.costoSobreIngreso)}
        ${enCurso ? `<div class="card" style="padding:10px 12px;text-align:center"><div style="font-size:11px;color:var(--texto-suave);margin-bottom:3px">Ingreso / ha</div><div style="font-size:13px;color:var(--texto-suave)">En curso</div></div>` : mkCard('Ingreso / ha', ha ? ingreso/ha : null)}
        ${enCurso ? `<div class="card" style="padding:10px 12px;text-align:center"><div style="font-size:11px;color:var(--texto-suave);margin-bottom:3px">Margen / ha</div><div style="font-size:13px;color:var(--texto-suave)">—</div></div>` : mkCard('Margen / ha', ha ? margen/ha : null, margenColor, _pcts.margenSobreIngreso)}
      </div>
      <div style="font-size:11px;color:var(--texto-suave);margin-bottom:4px;font-weight:600">Total del ciclo</div>
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">
        ${mkCard('Costo', costo, null, _pcts.costoSobreIngreso)}
        ${enCurso ? `<div class="card" style="padding:10px 12px;text-align:center"><div style="font-size:11px;color:var(--texto-suave);margin-bottom:3px">Ingreso</div><div style="font-size:13px;color:var(--texto-suave)">En curso</div></div>` : mkCard('Ingreso', ingreso)}
        ${enCurso ? `<div class="card" style="padding:10px 12px;text-align:center"><div style="font-size:11px;color:var(--texto-suave);margin-bottom:3px">Margen bruto</div><div style="font-size:13px;color:var(--texto-suave)">—</div></div>` : mkCard('Margen bruto', margen, margenColor, _pcts.margenSobreIngreso)}
      </div>
    </div>`;

  // ── Tabla agrupada ─────────────────────────────────────────────────────────
  const RUBROS_INSUMO = ['semilla','herbicida','fungicida','insecticida','fertilizante','agroquímicos','otros'];
  const RUBROS_NO_INSUMO = ['labores','contratistas','alquiler','granos','comercializacion'];
  const esRubroInsumo = r => RUBROS_INSUMO.includes((r||'').toLowerCase()) &&
    !RUBROS_NO_INSUMO.includes((r||'').toLowerCase());

  // Categorizar líneas manteniendo índice global
  const lineasIdx = _mgMargenLineas.map((l, i) => ({ ...l, _gi: i }));
  const ingresos        = lineasIdx.filter(l => l.tipo === 'ingreso');
  const insumos         = lineasIdx.filter(l => l.tipo === 'costo' && esRubroInsumo(l.rubro) && l.origen !== 'manual');
  const labores         = lineasIdx.filter(l => l.tipo === 'costo' && (l.rubro||'').toLowerCase() === 'labores');
  const contratistas    = lineasIdx.filter(l => l.tipo === 'costo' && (l.rubro||'').toLowerCase() === 'contratistas');
  const alquiler        = lineasIdx.filter(l => l.tipo === 'costo' && (l.rubro||'').toLowerCase() === 'alquiler');
  const comercializacion = lineasIdx.filter(l => l.tipo === 'costo' && (l.rubro||'').toLowerCase() === 'comercializacion');
  const implantacionUI  = lineasIdx.filter(l => l.tipo === 'costo' && (l.rubro||'').toLowerCase() === 'implantacion' && !l._aviso_implicito);
  const avisoImplUI     = lineasIdx.find(l => l._aviso_implicito) || null;
  const otrosManual     = lineasIdx.filter(l => l.tipo === 'costo' && l.origen === 'manual' && (l.rubro||'').toLowerCase() !== 'implantacion');

  // Ordenar insumos por rubro según RUBROS_INSUMO
  const rubroIdx = r => { const i = RUBROS_INSUMO.indexOf((r||'').toLowerCase()); return i >= 0 ? i : 99; };
  insumos.sort((a, b) => rubroIdx(a.rubro) - rubroIdx(b.rubro) || (a.concepto||'').localeCompare(b.concepto||''));

  const NCOLS = 7; // Concepto, Cantidad, P.unit., Monto, /ha, ~TC, Acciones

  function sumar(grupo) {
    return grupo.filter(l => !l.excluida && l.monto_ars != null).reduce((s, l) => s + l.monto_ars, 0);
  }

  function fmtMonto1(ars, colorStyle, pctVal) {
    if (ars == null) return '<span style="color:var(--rojo)">Sin precio</span>';
    return `<span style="${colorStyle||''}">${mFmtDual(ars, ars / tc, true, pctVal)}</span>`;
  }

  function trLinea(l, colorStyle) {
    if (l.excluida) {
      return `<tr style="opacity:0.4;text-decoration:line-through">
        <td>${_esc(l.concepto||'')}</td><td colspan="3"></td>
        <td colspan="2" style="text-align:right;font-size:11px"><em>excluida</em></td>
        <td>${!cerrado ? `<button class="btn-sm" onclick="mgRestaurarLinea(${l._gi})">↩</button>` : ''}</td>
      </tr>`;
    }
    const ajusteTag = l.ajustada
      ? `<span style="font-size:10px;color:var(--bordo)" title="Calculado: ${fmtMonto(l.monto_ars_calc||0,'ARS')}"> ajustada</span>`
      : (l.es_estimado ? '<span style="font-size:10px;color:#e67e22"> estimado</span>' : '');
    const notaHtml = l.nota ? `<span style="font-size:10px;color:var(--rojo)"> ${_esc(l.nota)}</span>` : '';
    const conceptoStyle = l.faltante ? 'color:var(--rojo);font-weight:600' : '';
    const unidadPrecio = l.unidad === 'ha' ? '/ha' : l.unidad === 'días' ? '/ha/día'
      : (l.unidad === 'rollo' || l.unidad === 'rollos') ? '/rollo' : '/kg';
    const cantFmt = l.cantidad != null ? (Number.isInteger(l.cantidad) ? fmtNum(l.cantidad, 0) : fmtNum(l.cantidad, 2)) : null;
    const tcTag = (l.tc_estimado && moneda === 'USD') ? '<span style="color:var(--texto-suave);font-size:10px">~TC</span>' : '';
    const montoHa = (l.monto_ars != null && ha) ? fmtMonto(l.monto_ars / haDiv, 'ARS') : '—';
    return `<tr>
      <td style="${conceptoStyle}">${_esc(l.concepto||'')}${ajusteTag}${notaHtml}</td>
      <td style="text-align:right;font-size:11px">${cantFmt != null ? cantFmt+(l.unidad?' '+l.unidad:'') : '—'}</td>
      <td style="text-align:right;font-size:11px">${l.precio_unitario != null ? fmtMonto(l.precio_unitario,'ARS')+unidadPrecio : '—'}</td>
      <td style="text-align:right;font-weight:600;${colorStyle||''}">${fmtMonto1(l.monto_ars, colorStyle, _pcts.porLinea[l.id_ref])}</td>
      <td style="text-align:right;font-size:11px;color:var(--texto-suave)">${montoHa}</td>
      <td style="text-align:right;font-size:10px">${tcTag}</td>
      ${!cerrado ? `<td style="white-space:nowrap">
        <button class="btn-sm" onclick="mgEditarLinea(${l._gi})" title="Editar">✎</button>
        <button class="btn-sm" onclick="mgExcluirLinea(${l._gi})" title="Excluir" style="color:var(--texto-suave)">✕</button>
        ${l.ajustada ? `<button class="btn-sm" onclick="mgRestaurarLinea(${l._gi})" title="Restaurar">↩</button>` : ''}
      </td>` : '<td></td>'}
    </tr>`;
  }

  function trSeccion(label) {
    return `<tr style="background:var(--fondo-alt,#f5f5f5)">
      <td colspan="${NCOLS}" style="font-size:11px;font-weight:700;letter-spacing:.04em;padding:6px 8px;text-transform:uppercase;color:var(--texto-suave)">${label}</td>
    </tr>`;
  }

  function trSubtotal(label, suma, colorStyle, bold, pctVal) {
    const w = bold ? 'font-weight:700' : 'font-weight:600';
    const haVal = ha ? fmtMonto(suma / haDiv, 'ARS') : '—';
    return `<tr style="${bold?'border-top:2px solid var(--gris-borde)':'border-top:1px solid var(--gris-borde)'}">
      <td colspan="3" style="${w};font-size:12px;padding:4px 8px">${label}</td>
      <td style="text-align:right;${w};${colorStyle||''}">${mFmtDual(suma, suma/tc, true, pctVal)}</td>
      <td style="text-align:right;font-size:11px;${w};color:var(--texto-suave)">${haVal}</td>
      <td colspan="2"></td>
    </tr>`;
  }

  function trSubrubroInsumo(rubro, grupo) {
    if (grupo.length <= 1) return '';
    const suma = sumar(grupo);
    return `<tr style="border-top:1px dashed var(--gris-borde)">
      <td style="padding-left:8px;font-size:11px;color:var(--texto-suave);font-style:italic">Subtotal ${rubro}</td>
      <td colspan="2"></td>
      <td style="text-align:right;font-size:11px;color:var(--texto-suave)">${mFmtDual(suma, suma/tc, true)}</td>
      <td style="text-align:right;font-size:11px;color:var(--texto-suave)">${ha ? fmtMonto(suma/haDiv,'ARS') : '—'}</td>
      <td colspan="2"></td>
    </tr>`;
  }

  // Construir filas de la tabla
  let rows = '';

  // INGRESOS
  rows += trSeccion('Ingresos');
  ingresos.forEach(l => { rows += trLinea(l, 'color:var(--verde)'); });
  if (ingresos.length) rows += trSubtotal('Subtotal ingresos', sumar(ingresos), 'color:var(--verde)', false, ingresos.length === 1 ? null : _pcts.subtotales['ingresos']);

  // COSTOS
  rows += trSeccion('Costos');

  // — Insumos (agrupados por rubro)
  if (insumos.length) {
    rows += `<tr><td colspan="${NCOLS}" style="font-size:11px;font-weight:600;padding:4px 8px 2px;color:var(--texto-suave)">Insumos</td></tr>`;
    const porRubro = {};
    insumos.forEach(l => { const r = (l.rubro||'otros').toLowerCase(); (porRubro[r]=porRubro[r]||[]).push(l); });
    RUBROS_INSUMO.forEach(r => {
      if (!porRubro[r]) return;
      porRubro[r].forEach(l => { rows += trLinea(l, 'color:var(--bordo)'); });
      rows += trSubrubroInsumo(r, porRubro[r]);
    });
    rows += trSubtotal('Subtotal insumos', sumar(insumos), 'color:var(--bordo)', false, _pcts.totalCosto ? sumar(insumos) / _pcts.totalCosto : null);
  }

  // — Labores propias
  if (labores.length) {
    rows += `<tr><td colspan="${NCOLS}" style="font-size:11px;font-weight:600;padding:4px 8px 2px;color:var(--texto-suave)">Labores propias</td></tr>`;
    labores.forEach(l => { rows += trLinea(l, 'color:var(--bordo)'); });
    rows += trSubtotal('Subtotal labores propias', sumar(labores), 'color:var(--bordo)', false, _pcts.subtotales['labores']);
  }

  // — Contratistas
  if (contratistas.length) {
    rows += `<tr><td colspan="${NCOLS}" style="font-size:11px;font-weight:600;padding:4px 8px 2px;color:var(--texto-suave)">Contratistas</td></tr>`;
    contratistas.forEach(l => { rows += trLinea(l, 'color:var(--bordo)'); });
    rows += trSubtotal('Subtotal contratistas', sumar(contratistas), 'color:var(--bordo)', false, _pcts.subtotales['contratistas']);
  }

  // — Implantación
  if (implantacionUI.length || avisoImplUI) {
    rows += `<tr><td colspan="${NCOLS}" style="font-size:11px;font-weight:600;padding:4px 8px 2px;color:var(--texto-suave)">Implantación</td></tr>`;
    implantacionUI.forEach(l => { rows += trLinea(l, 'color:var(--bordo)'); });
    if (avisoImplUI) {
      rows += `<tr>
        <td colspan="${NCOLS - 1}" style="padding:3px 8px;font-size:11px;color:var(--texto-suave);font-style:italic">${_esc(avisoImplUI.concepto||'')}</td>
        <td></td>
      </tr>`;
    }
    if (implantacionUI.length) {
      rows += trSubtotal('Subtotal implantación', sumar(implantacionUI), 'color:var(--bordo)', false, _pcts.totalCosto ? sumar(implantacionUI) / _pcts.totalCosto : null);
    }
  }

  // — Alquiler
  if (alquiler.length) {
    const modoAlqUI = (_mgCicloFicha?.modo_alquiler || 'auto');
    const modoSel = modoAlqUI === 'manual'
      ? '<option value="auto">Automático</option><option value="manual" selected>Manual</option>'
      : '<option value="auto" selected>Automático</option><option value="manual">Manual</option>';
    rows += `<tr><td colspan="${NCOLS}" style="font-size:11px;font-weight:600;padding:4px 8px 2px;color:var(--texto-suave)">
      Alquiler
      <select onchange="mgCambiarModoAlquiler(this.value)" style="margin-left:8px;padding:2px 6px;border:1px solid var(--gris-borde);border-radius:4px;font-size:10px;font-weight:400">${modoSel}</select>
    </td></tr>`;
    alquiler.forEach(l => { rows += trLinea(l, 'color:var(--bordo)'); });
    rows += trSubtotal('Subtotal alquiler', sumar(alquiler), 'color:var(--bordo)', false, _pcts.subtotales['alquiler']);
  }

  // — Comercialización
  if (comercializacion.length) {
    rows += `<tr><td colspan="${NCOLS}" style="font-size:11px;font-weight:600;padding:4px 8px 2px;color:var(--texto-suave)">Comercialización</td></tr>`;
    comercializacion.forEach(l => { rows += trLinea(l, 'color:var(--bordo)'); });
    rows += trSubtotal('Subtotal comercialización', sumar(comercializacion), 'color:var(--bordo)', false, _pcts.subtotales['comercializacion']);
  }

  // — Otros / manuales
  if (otrosManual.length) {
    rows += `<tr><td colspan="${NCOLS}" style="font-size:11px;font-weight:600;padding:4px 8px 2px;color:var(--texto-suave)">Otros / manuales</td></tr>`;
    otrosManual.forEach(l => { rows += trLinea(l, 'color:var(--bordo)'); });
    rows += trSubtotal('Subtotal otros', sumar(otrosManual), 'color:var(--bordo)', false, _pcts.subtotales['otros']);
  }

  if (insumos.length || labores.length || contratistas.length || alquiler.length || comercializacion.length || otrosManual.length || implantacionUI.length || avisoImplUI) {
    rows += trSubtotal('Total costos', costo, 'color:var(--bordo)', true, _pcts.costoSobreIngreso);
  }

  // MARGEN BRUTO o RESULTADO PARCIAL
  const hayIngresoReal = _mgMargenLineas.some(l => !l.excluida && !l.tercero && l.tipo === 'ingreso' && l.monto_ars != null);
  const todoIngresoEstimadoOConsumo = hayIngresoReal && _mgMargenLineas
    .filter(l => !l.excluida && !l.tercero && l.tipo === 'ingreso' && l.monto_ars != null)
    .every(l => l.es_estimado || l.rubro === 'rollos_consumo');
  if (enCurso) {
    if (!hayIngresoReal) {
      rows += `<tr style="border-top:3px solid var(--gris-borde);background:var(--fondo-alt,#f5f5f5)">
        <td colspan="3" style="font-weight:600;font-size:12px;padding:6px 8px;color:var(--texto-suave)">RESULTADO PARCIAL <span style="font-weight:400;font-size:11px">(sin ingresos todavía)</span></td>
        <td colspan="4" style="text-align:right;font-size:12px;color:var(--texto-suave)">—</td>
      </tr>`;
    } else {
      const nota = todoIngresoEstimadoOConsumo ? '(ingresos estimados)' : '(en curso)';
      rows += `<tr style="border-top:3px solid var(--gris-borde);background:var(--fondo-alt,#f5f5f5)">
        <td colspan="3" style="font-weight:600;font-size:12px;padding:6px 8px;color:var(--texto-suave)">RESULTADO PARCIAL <span style="font-weight:400;font-size:11px">${nota}</span></td>
        <td style="text-align:right;font-weight:600;font-size:12px;${margenColor}">${mFmtDual(margen, margen/tc, false, _pcts.margenSobreIngreso)}</td>
        <td style="text-align:right;font-size:11px;${margenColor}">${ha ? fmtMonto(margen/haDiv,'ARS') : '—'}</td>
        <td colspan="2"></td>
      </tr>`;
    }
  } else {
    rows += `<tr style="border-top:3px solid var(--gris-borde);background:var(--fondo-alt,#f5f5f5)">
      <td colspan="3" style="font-weight:700;font-size:13px;padding:6px 8px">MARGEN BRUTO</td>
      <td style="text-align:right;font-weight:700;font-size:13px;${margenColor}">${mFmtDual(margen, margen/tc, true, _pcts.margenSobreIngreso)}</td>
      <td style="text-align:right;font-size:12px;font-weight:700;${margenColor}">${ha ? fmtMonto(margen/haDiv,'ARS') : '—'}</td>
      <td colspan="2"></td>
    </tr>`;
  }

  if (!rows) rows = `<tr><td colspan="${NCOLS}" style="text-align:center;color:var(--texto-suave);padding:16px">Sin líneas. Calculá para generarlas.</td></tr>`;

  const tcInfo = _mgTcUsd
    ? `<span style="font-size:11px;color:var(--texto-suave)">TC ref: $${fmtNum(_mgTcUsd)}</span>`
    : `<span style="font-size:11px;color:var(--rojo)">Sin TC — guardá el TC en localStorage ("tc_dolar") para ver USD</span>`;

  mc.innerHTML = `
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:12px">
      ${estadoBadge}
      <select onchange="_mgMoneda=this.value;_mgRenderMargenContenido(document.getElementById('mg-margen-cont'),_mgCicloFicha,{},_mgFichaTab,_mgKgCosechaActual||0,_mgSinPrecioActual)" style="padding:4px 8px;border:1px solid var(--gris-borde);border-radius:5px;font-size:12px">
        <option value="ARS"${moneda==='ARS'?' selected':''}>Pesos</option>
        <option value="USD"${moneda==='USD'?' selected':''}>Dólares</option>
      </select>
      ${tcInfo}
      <span style="flex:1"></span>
      <button class="btn-sm btn-outline" onclick="mgAbrirPanelAlquiler()">🏠 Alquiler</button>
      <button class="btn-sm btn-outline" onclick="mgReporteCiclo('pdf')">🖨️ PDF</button>
      <button class="btn-sm btn-outline" onclick="mgReporteCiclo('excel')">📊 Excel</button>
      ${!cerrado ? `
        <button class="btn-sm" onclick="mgRecalcularMargen()">↻ Recalcular</button>
        <button class="btn-sm btn-outline" onclick="mgAgregarLineaManual()">+ Línea</button>
        <button class="btn-sm btn-primary" onclick="mgGuardarMargen()">💾 Guardar</button>
        <button class="btn-sm" onclick="mgCerrarMargen()" style="background:var(--verde);color:#fff">✓ Cerrar y guardar</button>
      ` : `
        <button class="btn-sm btn-outline" onclick="mgReabrirMargen()">Reabrir</button>
      `}
    </div>

    ${sinPrecioEstimado ? `<div style="padding:8px 12px;background:#fff3cd;border-radius:6px;font-size:12px;border:1px solid #ffc107;margin-bottom:10px">⚠ Faltan precios estimados. <a href="#" onclick="irAPrecios('estimados');return false">Cargar precios</a></div>` : ''}
    ${_mgMargenLineas.some(l => l.faltante && !l.excluida) ? `<div style="padding:8px 12px;background:#fde;border-radius:6px;font-size:12px;border:1px solid var(--rojo);margin-bottom:10px">⚠ Faltan datos de alquiler para algunas campañas. <a href="#" onclick="mgAbrirPanelAlquiler();return false">Ver panel</a></div>` : ''}

    ${tarjetasHtml}

    <div class="card">
      <div class="card-header" style="display:flex;justify-content:space-between;align-items:center">
        <h3>Margen bruto</h3>
        <span style="font-size:11px;color:var(--texto-suave)">${kgCosecha ? fmtNum(kgCosecha) + ' kg cosechados' : ''}</span>
      </div>
      <div class="card-body">
        <div class="table-wrap"><table>
          <thead><tr>
            <th>Concepto</th>
            <th style="text-align:right">Cantidad</th>
            <th style="text-align:right">P. unit.</th>
            <th style="text-align:right">Monto (${moneda})</th>
            <th style="text-align:right">/ha</th>
            <th></th><th></th>
          </tr></thead>
          <tbody>${rows}</tbody>
        </table></div>
      </div>
    </div>

    ${_mgRenderPanelRollos(ciclo, campSel)}
    ${_mgRenderPanelCarne(ciclo, campSel)}
    ${_mgRenderPanelPastaje(ciclo, campSel)}
  `;
}

// ── Panel de rollos ───────────────────────────────────────────────────────────
function _mgRenderPanelRollos(ciclo, campSel) {
  if (!mgEsAlfalfa(ciclo.cultivo) && !mgEsPasturaPermanente(ciclo.cultivo)) return '';
  const campN = mgNormalizarCampania(campSel);
  const cultNorm = mgNormalizarCultivo(ciclo.cultivo);
  const trabajosCamp = _mgTrabajos.filter(t =>
    t.lote_id === ciclo.lote_id &&
    mgNormalizarCultivo(t.cultivo) === cultNorm &&
    mgNormalizarCampania(t.campania) === campN &&
    t.tipo_labor === 'enrollado' && (t.cantidad_rollos || 0) > 0
  );
  const hechosArr = mgRollosHechos(trabajosCamp);
  const totalHechos = hechosArr.reduce((s, h) => s + (h.cantidad || 0), 0);
  const ventas = _mgRollosData.filter(v => mgNormalizarCampania(v.campania) === campN);
  const totalVendidos = ventas.reduce((s, v) => s + (v.cantidad || 0), 0);
  const totalConsumo = Math.max(0, totalHechos - totalVendidos);

  const precioRef = (_mgPreciosCache || []).find(p =>
    p.producto === 'rollo' && p.tipo === 'referencia_consumo' &&
    mgNormalizarCampania(p.campania) === campN
  );

  const filasTandas = hechosArr.length
    ? hechosArr.map(h => `<tr><td style="font-size:11px">${h.fecha || '—'}</td><td style="text-align:right;font-size:11px">${fmtNum(h.cantidad)}</td></tr>`).join('')
    : `<tr><td colspan="2" style="color:var(--texto-suave);font-size:11px;font-style:italic">Sin enrollado registrado en esta campaña</td></tr>`;

  const filasVentas = ventas.map((v, i) => `
    <tr>
      <td style="font-size:11px">${v.fecha || '—'}</td>
      <td style="text-align:right;font-size:11px">${fmtNum(v.cantidad)}</td>
      <td style="text-align:right;font-size:11px">${v.precio != null ? fmtNum(v.precio) : '—'} ${v.moneda || ''}</td>
      <td style="font-size:11px">${_esc(v.comprador || '')}</td>
      <td style="font-size:11px">${_esc(v.nota || '')}</td>
      <td><button class="btn-sm" onclick="mgBorrarRollo('${v.id}')" style="color:var(--rojo)" title="Borrar">✕</button></td>
    </tr>`).join('');

  const advertencia = totalVendidos > totalHechos && totalHechos > 0
    ? `<div style="padding:6px 10px;background:#fde;border-radius:5px;font-size:12px;color:var(--rojo);margin-bottom:8px">⚠ Vendidos (${totalVendidos}) > hechos (${totalHechos})</div>`
    : '';

  return `
    <div class="card" style="margin-top:14px">
      <div class="card-header"><h3>Rollos — campaña ${campSel}</h3></div>
      <div class="card-body">
        ${advertencia}
        <div style="display:flex;gap:24px;flex-wrap:wrap;font-size:13px;margin-bottom:12px">
          <div><span style="color:var(--texto-suave)">Hechos</span><br><strong>${fmtNum(totalHechos)}</strong></div>
          <div><span style="color:var(--texto-suave)">Vendidos</span><br><strong>${fmtNum(totalVendidos)}</strong></div>
          <div><span style="color:var(--texto-suave)">Consumo propio</span><br><strong>${fmtNum(totalConsumo)}</strong></div>
          <div><span style="color:var(--texto-suave)">Precio ref.</span><br>
            <strong>${precioRef ? fmtNum(precioRef.precio) + ' USD' : '—'}</strong>
            <button class="btn-sm btn-outline" style="margin-left:6px" onclick="mgEditarPrecioRollo('${encodeURIComponent(campN)}')">✎</button>
          </div>
        </div>
        <div style="display:flex;gap:16px;flex-wrap:wrap">
          <div style="flex:1;min-width:200px">
            <div style="font-size:11px;font-weight:600;color:var(--texto-suave);margin-bottom:4px">TANDAS DE ENROLLADO</div>
            <table style="width:100%;font-size:11px"><thead><tr><th style="text-align:left">Fecha</th><th style="text-align:right">Cant.</th></tr></thead>
            <tbody>${filasTandas}</tbody></table>
          </div>
          <div style="flex:2;min-width:280px">
            <div style="font-size:11px;font-weight:600;color:var(--texto-suave);margin-bottom:4px">VENTAS</div>
            <table style="width:100%;font-size:11px"><thead><tr>
              <th style="text-align:left">Fecha</th><th style="text-align:right">Cant.</th>
              <th style="text-align:right">Precio</th><th style="text-align:left">Comprador</th>
              <th style="text-align:left">Nota</th><th></th>
            </tr></thead>
            <tbody id="mg-rollos-ventas">${filasVentas || '<tr><td colspan="6" style="color:var(--texto-suave);font-style:italic">Sin ventas registradas</td></tr>'}</tbody></table>
            <div id="mg-rollos-form" style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap;align-items:flex-end">
              <div><div style="font-size:10px;color:var(--texto-suave)">Fecha</div><input type="date" id="rll-fecha" style="width:120px;padding:3px 6px;font-size:11px;border:1px solid var(--gris-borde);border-radius:4px"></div>
              <div><div style="font-size:10px;color:var(--texto-suave)">Cantidad</div><input type="number" id="rll-cant" min="1" placeholder="cant." style="width:70px;padding:3px 6px;font-size:11px;border:1px solid var(--gris-borde);border-radius:4px"></div>
              <div><div style="font-size:10px;color:var(--texto-suave)">Precio</div><input type="number" id="rll-precio" min="0" placeholder="precio" style="width:80px;padding:3px 6px;font-size:11px;border:1px solid var(--gris-borde);border-radius:4px"></div>
              <div><div style="font-size:10px;color:var(--texto-suave)">Moneda</div><select id="rll-moneda" style="padding:3px 6px;font-size:11px;border:1px solid var(--gris-borde);border-radius:4px"><option value="USD">USD</option><option value="ARS">ARS</option></select></div>
              <div><div style="font-size:10px;color:var(--texto-suave)">Comprador</div><input type="text" id="rll-comprador" placeholder="nombre" style="width:110px;padding:3px 6px;font-size:11px;border:1px solid var(--gris-borde);border-radius:4px"></div>
              <div><div style="font-size:10px;color:var(--texto-suave)">Nota</div><input type="text" id="rll-nota" placeholder="nota" style="width:100px;padding:3px 6px;font-size:11px;border:1px solid var(--gris-borde);border-radius:4px"></div>
              <button class="btn-sm btn-primary" onclick="mgGuardarRollo('${ciclo.id}','${encodeURIComponent(campN)}')">+ Agregar venta</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

async function mgGuardarRollo(cicloId, campEncoded) {
  const campania = decodeURIComponent(campEncoded);
  const fecha    = document.getElementById('rll-fecha')?.value || null;
  const cant     = parseFloat(document.getElementById('rll-cant')?.value);
  const precio   = parseFloat(document.getElementById('rll-precio')?.value);
  const moneda   = document.getElementById('rll-moneda')?.value || 'USD';
  const comprador = (document.getElementById('rll-comprador')?.value || '').trim();
  const nota     = (document.getElementById('rll-nota')?.value || '').trim();
  if (!cant || cant <= 0) { toast('Ingresá una cantidad válida', 'var(--bordo)'); return; }
  const data = { ciclo_id: cicloId, campania, cantidad: cant,
                 precio: isNaN(precio) ? null : precio, moneda, comprador: comprador || null,
                 nota: nota || null, fecha: fecha || null };
  const r = await _sbW('POST', 'margen_rollos', data, '', 'rollos');
  if (r) { toast('Venta guardada', 'var(--verde)'); await mgRecalcularMargen(); }
}

async function mgBorrarRollo(id) {
  if (!confirm('¿Borrar esta venta?')) return;
  await _sbW('DELETE', 'margen_rollos', null, `?id=eq.${id}`, 'rollos');
  await mgRecalcularMargen();
}

async function mgEditarPrecioRollo(campEncoded) {
  const campania = decodeURIComponent(campEncoded);
  const actual = prompt(`Precio de referencia para consumo propio — campaña ${campania}\n(en USD por rollo):`, '');
  if (actual === null) return;
  const precio = parseFloat(actual.replace(',', '.'));
  if (isNaN(precio) || precio <= 0) { toast('Precio inválido', 'var(--bordo)'); return; }
  await _sbW('POST', 'margen_precios',
    { campania, producto: 'rollo', tipo: 'referencia_consumo', precio, unidad: 'USD/rollo' },
    '', 'margen_precios');
  toast('Precio guardado', 'var(--verde)');
  await mgRecalcularMargen();
}

// ── Panel de pastaje ──────────────────────────────────────────────────────────
// ── Panel de carne producida ──────────────────────────────────────────────────
function _mgRenderPanelCarne(ciclo, campSel) {
  // Mostrar para lotes mixtos o de pastoreo (cualquier ciclo con hectareas_ganaderia o uso=pastoreo/mixto)
  const usoCarne = ciclo.uso === 'pastoreo' || ciclo.uso === 'mixto' || (ciclo.hectareas_ganaderia && ciclo.hectareas_ganaderia > 0);
  if (!usoCarne && !mgEsPasturaPermanente(ciclo.cultivo)) return '';

  const campN = mgNormalizarCampania(campSel);
  const registrosCamp = (_mgCarneCache || []).filter(r =>
    r.ciclo_id === ciclo.id && mgNormalizarCampania(r.campania) === campN
  );
  const kgTotal = registrosCamp.reduce((s, r) => s + (r.kg_producidos || 0), 0);
  const haGan = ciclo.hectareas_ganaderia || ciclo.hectareas || 1;
  const kgHa = kgTotal ? (kgTotal / haGan).toFixed(1) : null;

  const precioRow = (_mgPreciosCache || []).find(p =>
    p.producto === 'carne' && p.tipo === 'referencia' && mgNormalizarCampania(p.campania) === campN
  );
  const precioStr = precioRow ? `${precioRow.unidad || ''} ${precioRow.precio}/kg` : '—';

  const rows = registrosCamp.map(r => `
    <tr>
      <td style="font-size:11px">${r.fecha_desde||'—'} → ${r.fecha_hasta||'—'}</td>
      <td style="font-size:11px;text-align:right">${fmtNum(r.kg_producidos)}</td>
      <td style="font-size:11px;text-align:right">${r.hectareas ? fmtNum(r.hectareas) : '—'}</td>
      <td style="font-size:11px;color:var(--texto-suave)">${_esc(r.nota||'')}</td>
      <td><button class="btn-sm" onclick="mgEliminarCarne('${r.id}')" style="color:var(--rojo)" title="Eliminar">✕</button></td>
    </tr>`).join('');

  return `
  <div class="card" style="margin-top:12px">
    <div class="card-header" style="display:flex;align-items:center;justify-content:space-between">
      <h3>🥩 Carne producida — ${_esc(campSel)}</h3>
      <span style="font-size:11px;color:var(--texto-suave)">Precio referencia: ${_esc(precioStr)}</span>
    </div>
    <div class="card-body">
      <table style="width:100%;font-size:11px"><thead><tr>
        <th style="text-align:left">Período</th><th style="text-align:right">kg</th>
        <th style="text-align:right">ha gan.</th><th>Nota</th><th></th>
      </tr></thead><tbody>
        ${rows || `<tr><td colspan="5" style="color:var(--texto-suave);font-size:11px;font-style:italic">Sin registros de carne para esta campaña</td></tr>`}
      </tbody></table>
      ${kgTotal ? `<div style="font-size:11px;margin-top:6px;color:var(--texto-suave)">Total: <strong>${fmtNum(kgTotal)} kg</strong>${kgHa ? ` · ${kgHa} kg/ha ganadera` : ''}</div>` : ''}
      <div style="margin-top:12px;border-top:1px solid var(--gris-borde);padding-top:10px">
        <div style="font-size:11px;font-weight:600;margin-bottom:6px">Registrar carne</div>
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px">
          <div class="form-group"><label style="font-size:11px">Desde</label><input type="date" id="mg-carne-desde" style="font-size:11px"></div>
          <div class="form-group"><label style="font-size:11px">Hasta</label><input type="date" id="mg-carne-hasta" style="font-size:11px"></div>
          <div class="form-group"><label style="font-size:11px">kg producidos</label><input type="number" id="mg-carne-kg" min="0" step="0.1" style="font-size:11px" placeholder="kg"></div>
          <div class="form-group"><label style="font-size:11px">ha ganaderas</label><input type="number" id="mg-carne-ha" min="0" step="0.1" value="${ciclo.hectareas_ganaderia||''}" style="font-size:11px" placeholder="ha"></div>
          <div class="form-group"><label style="font-size:11px">Nota</label><input type="text" id="mg-carne-nota" style="font-size:11px" placeholder="opcional"></div>
          <div class="form-group"><label style="font-size:11px">Precio referencia ($/kg o US$/kg)</label>
            <div style="display:flex;gap:6px">
              <input type="number" id="mg-carne-precio" min="0" step="0.01" value="${precioRow ? precioRow.precio : ''}" style="font-size:11px;flex:1" placeholder="precio">
              <select id="mg-carne-unidad" style="font-size:11px">
                <option value="ars_kg_vivo"${(!precioRow||precioRow.unidad==='ars_kg_vivo')?' selected':''}>$/kg</option>
                <option value="usd_kg_vivo"${precioRow&&precioRow.unidad==='usd_kg_vivo'?' selected':''}>US$/kg</option>
              </select>
            </div>
          </div>
        </div>
        <button class="btn btn-primary" style="font-size:12px;margin-top:6px" onclick="mgGuardarCarne('${ciclo.id}','${campN}')">Guardar registro de carne</button>
      </div>
    </div>
  </div>`;
}

async function mgGuardarCarne(cicloId, campN) {
  const desde  = document.getElementById('mg-carne-desde')?.value;
  const hasta  = document.getElementById('mg-carne-hasta')?.value;
  const kg     = parseFloat(document.getElementById('mg-carne-kg')?.value);
  const ha     = parseFloat(document.getElementById('mg-carne-ha')?.value) || null;
  const nota   = document.getElementById('mg-carne-nota')?.value?.trim() || null;
  const precio = parseFloat(document.getElementById('mg-carne-precio')?.value);
  const unidad = document.getElementById('mg-carne-unidad')?.value || 'ars_kg_vivo';

  if (!kg || kg <= 0) return toast('Ingresá los kg producidos', 'var(--rojo)');

  // Guardar precio de referencia si se cambió
  if (!isNaN(precio) && precio > 0) {
    const precExist = (_mgPreciosCache || []).find(p =>
      p.producto === 'carne' && p.tipo === 'referencia' && mgNormalizarCampania(p.campania) === mgNormalizarCampania(campN)
    );
    if (precExist) {
      await _sbW('PATCH', 'margen_precios', { precio, unidad }, `?id=eq.${precExist.id}`, 'precio carne');
    } else {
      await _sbW('POST', 'margen_precios', { campania: campN, producto: 'carne', tipo: 'referencia', precio, unidad }, '', 'precio carne');
    }
  }

  const ok = await _sbW('POST', 'margen_carne', {
    ciclo_id: cicloId, campania: campN,
    kg_producidos: kg, hectareas: ha,
    fecha_desde: desde || null, fecha_hasta: hasta || null,
    nota, origen: 'manual',
  }, '', 'carne');
  if (!ok) return;
  toast('Registro de carne guardado');
  _mgRenderFichaCiclo();
}

async function mgEliminarCarne(id) {
  if (!confirm('¿Eliminar este registro de carne?')) return;
  const ok = await _sbW('DELETE', 'margen_carne', {}, `?id=eq.${id}`, 'carne');
  if (!ok) return;
  _mgCarneCache = (_mgCarneCache || []).filter(r => r.id !== id);
  toast('Eliminado');
  _mgRenderFichaCiclo();
}

function _mgRenderPanelPastaje(ciclo, campSel) {
  const campN = mgNormalizarCampania(campSel);
  const contratosLotes = _mgContratosLotes || [];
  const contratoIdsDeEsteLote = contratosLotes
    .filter(cl => cl.lote_id === ciclo.lote_id).map(cl => cl.contrato_id);
  const contratosCobra = (_mgAlqContratosCache || []).filter(c =>
    c.sentido === 'cobra' && contratoIdsDeEsteLote.includes(c.id)
  );
  // Contratos cobra NO vinculados a este lote (pueden estar vinculados a otros)
  const todosContratosCobra = (_mgAlqContratosCache || []).filter(c => c.sentido === 'cobra');
  const contratosNoVinculados = todosContratosCobra.filter(c =>
    !contratoIdsDeEsteLote.includes(c.id)
  );
  // Para cada contrato no vinculado, calcular a qué lotes ya está vinculado (para mostrar info)
  const loteMap = Object.fromEntries((_mgLotes || []).map(l => [l.id, l]));

  let rows = '';
  let avisoHaHtml = '';
  for (const c of contratosCobra) {
    const cuotas = (_mgAlqCuotasCache || []).filter(q =>
      q.contrato_id === c.id && mgNormalizarCampania(q.campania) === campN
    );
    const totalArs = cuotas.reduce((s, q) => s + (q.total || q.neto || 0), 0);
    const nSinIndice = cuotas.filter(q => q.indice == null).length;
    // Calcular aviso ámbar: ha vinculadas < ha del contrato
    const loteIdsVinc = contratosLotes.filter(cl => cl.contrato_id === c.id).map(cl => cl.lote_id);
    const haVinc = (_mgCiclos || [])
      .filter(cc => loteIdsVinc.includes(cc.lote_id) && _mgCicloVivoEnCampania(cc, campN))
      .reduce((s, cc) => s + (cc.hectareas || 0), 0);
    if (c.hectareas && haVinc < c.hectareas) {
      avisoHaHtml += `<div style="padding:6px 10px;background:#fff3cd;border:1px solid #ffc107;border-radius:6px;font-size:11px;margin-bottom:4px">⚠ ${_esc(c.nombre||'contrato')}: el contrato cubre ${fmtNum(c.hectareas)} ha y hay ${fmtNum(haVinc)} ha vinculadas — vincular más lotes para prorrateo correcto</div>`;
    }
    rows += `<tr>
      <td style="font-size:11px">${_esc(c.nombre || '—')}</td>
      <td style="font-size:11px;text-align:right">${fmtNum(c.hectareas)}</td>
      <td style="font-size:11px;text-align:right">${cuotas.length}</td>
      <td style="font-size:11px;text-align:right">${totalArs ? fmtMonto(totalArs, 'ARS') : '—'}</td>
      <td style="font-size:11px">${nSinIndice > 0 ? `<span style="color:var(--rojo)">${nSinIndice} sin índice (estimado)</span>` : '✓'}</td>
      <td><button class="btn-sm" onclick="mgDesvincularPastaje('${c.id}','${ciclo.lote_id}')" style="color:var(--rojo)" title="Desvincular">✕</button></td>
    </tr>`;
  }
  if (!rows) rows = `<tr><td colspan="6" style="color:var(--texto-suave);font-size:11px;font-style:italic">Sin contratos cobra vinculados a este lote</td></tr>`;

  let noVinculadosHtml = '';
  if (contratosNoVinculados.length) {
    const loteActualNombre = (() => {
      const l = (_mgLotes || []).find(l => l.id === ciclo.lote_id);
      return l ? `${l.campo} Lote ${l.lote}` : 'este lote';
    })();
    noVinculadosHtml = `<div style="margin-top:10px">
      <div style="font-size:11px;font-weight:600;color:var(--texto-suave);margin-bottom:4px">CONTRATOS COBRA DISPONIBLES PARA VINCULAR</div>
      ${contratosNoVinculados.map(c => {
        const otrosLoteIds = contratosLotes.filter(cl => cl.contrato_id === c.id).map(cl => cl.lote_id);
        const otrosNombres = otrosLoteIds.map(id => {
          const l = loteMap[id];
          return l ? `${l.campo} Lote ${l.lote}` : id;
        });
        const yaVinculadoA = otrosNombres.length
          ? `<span style="color:var(--texto-suave);font-size:11px"> · ya vinculado a: ${otrosNombres.map(n => _esc(n)).join(', ')}</span>`
          : '';
        // Sugerir si el nombre del contrato menciona alguna parte del lote actual
        const loteActualHint = (() => {
          const l = (_mgLotes || []).find(l => l.id === ciclo.lote_id);
          return l ? l.lote : '';
        })();
        const esSugerido = loteActualHint && (c.nombre || '').toLowerCase().includes(loteActualHint.toLowerCase());
        const badge = esSugerido ? ' <span style="background:#ffe8a1;color:#7a5700;border-radius:4px;padding:1px 5px;font-size:10px">sugerido</span>' : '';
        return `
        <div style="display:flex;gap:8px;align-items:center;padding:4px 0;border-bottom:1px solid var(--gris-borde)">
          <span style="font-size:12px;flex:1">${_esc(c.nombre||'—')}${badge} · ${_esc(c.campo||'')} · ${fmtNum(c.hectareas)} ha${yaVinculadoA}</span>
          <button class="btn-sm btn-primary" onclick="mgVincularPastaje('${c.id}','${ciclo.lote_id}')">Vincular a ${_esc(loteActualNombre)}</button>
        </div>`;
      }).join('')}
    </div>`;
  }

  return `
    <div class="card" style="margin-top:14px">
      <div class="card-header"><h3>Pastaje — contratos cobra</h3></div>
      <div class="card-body">
        ${avisoHaHtml}
        <table style="width:100%;font-size:11px"><thead><tr>
          <th style="text-align:left">Contrato</th><th style="text-align:right">Ha</th>
          <th style="text-align:right">Cuotas ${campSel}</th><th style="text-align:right">Total ARS</th>
          <th>Estado</th><th></th>
        </tr></thead><tbody>${rows}</tbody></table>
        ${noVinculadosHtml}
      </div>
    </div>
  `;
}

async function mgVincularPastaje(contratoId, loteId) {
  const r = await _sbW('POST', 'alquiler_contrato_lotes',
    { contrato_id: contratoId, lote_id: loteId }, '', 'contrato_lotes');
  if (r) { toast('Contrato vinculado', 'var(--verde)'); await mgRecalcularMargen(); }
}

async function mgDesvincularPastaje(contratoId, loteId) {
  if (!confirm('¿Desvincular este contrato de este lote?')) return;
  await _sbW('DELETE', 'alquiler_contrato_lotes', null,
    `?contrato_id=eq.${contratoId}&lote_id=eq.${loteId}`, 'contrato_lotes');
  await mgRecalcularMargen();
}

function mgExcluirLinea(idx) {
  if (!_mgMargenLineas[idx]) return;
  _mgMargenLineas[idx] = { ..._mgMargenLineas[idx], excluida: true };
  _mgRenderMargenContenido(document.getElementById('mg-margen-cont'), _mgCicloFicha, {}, 'margen', 0, false);
}

function mgRestaurarLinea(idx) {
  if (!_mgMargenLineas[idx]) return;
  const l = _mgMargenLineas[idx];
  _mgMargenLineas[idx] = { ...l, excluida: false, ajustada: false,
    monto_ars: l.monto_ars_calc ?? l.monto_ars, monto_usd: l.monto_usd_calc ?? l.monto_usd };
  _mgRenderMargenContenido(document.getElementById('mg-margen-cont'), _mgCicloFicha, {}, 'margen', 0, false);
}

function mgEditarLinea(idx) {
  const l = _mgMargenLineas[idx];
  if (!l) return;
  const rubros = ['Agroquímicos','Semillas','Fertilizantes','labores','granos','otros'];
  const rubroActual = l.rubro || 'otros';
  const rubroOpts = rubros.map(r => `<option value="${r}"${r===rubroActual?' selected':''}>${r}</option>`).join('');
  _mgAbrirModal(`
    <div style="padding:20px;min-width:320px">
      <h3 style="margin:0 0 14px">Editar línea</h3>
      <div style="font-size:13px;margin-bottom:10px;color:var(--texto-suave)">${_esc(l.concepto)}</div>
      ${l.monto_ars_calc != null ? `<div style="font-size:11px;margin-bottom:8px">Calculado: ${fmtMonto(l.monto_ars_calc,'ARS')}</div>` : ''}
      <label style="font-size:12px">Rubro</label>
      <select id="mg-ed-rubro" style="width:100%;padding:6px;margin-bottom:8px;border:1px solid var(--gris-borde);border-radius:5px">${rubroOpts}<option value="__otro__">Otro…</option></select>
      <label style="font-size:12px">Monto ARS</label>
      <input id="mg-ed-ars" type="number" value="${l.monto_ars ?? ''}" style="width:100%;padding:6px;margin-bottom:8px;border:1px solid var(--gris-borde);border-radius:5px">
      <label style="font-size:12px">Nota (opcional)</label>
      <input id="mg-ed-nota" value="${_esc(l.nota || '')}" style="width:100%;padding:6px;margin-bottom:14px;border:1px solid var(--gris-borde);border-radius:5px">
      <div style="display:flex;gap:8px;justify-content:flex-end">
        <button class="btn-sm" onclick="cerrarModalGeneric()">Cancelar</button>
        <button class="btn-sm btn-primary" onclick="mgConfirmarEditarLinea(${idx})">Guardar</button>
      </div>
    </div>`);
}

function mgConfirmarEditarLinea(idx) {
  const ars   = parseFloat(document.getElementById('mg-ed-ars')?.value);
  const nota  = document.getElementById('mg-ed-nota')?.value || null;
  let   rubro = document.getElementById('mg-ed-rubro')?.value || null;
  if (rubro === '__otro__') rubro = prompt('Ingresá el rubro:') || rubro;
  if (isNaN(ars)) { toast('Ingresá un monto válido'); return; }
  _mgMargenLineas[idx] = { ...mgAjustarLinea(_mgMargenLineas[idx], ars, nota), rubro: rubro || _mgMargenLineas[idx].rubro };
  cerrarModalGeneric();
  _mgRenderMargenContenido(document.getElementById('mg-margen-cont'), _mgCicloFicha, {}, 'margen', 0, false);
}

function mgAgregarLineaManual() {
  _mgAbrirModal(`
    <div style="padding:20px;min-width:320px">
      <h3 style="margin:0 0 14px">Agregar línea manual</h3>
      <label style="font-size:12px">Tipo</label>
      <select id="mg-mn-tipo" style="width:100%;padding:6px;margin-bottom:8px;border:1px solid var(--gris-borde);border-radius:5px">
        <option value="ingreso">Ingreso</option>
        <option value="costo">Costo</option>
      </select>
      <label style="font-size:12px">Rubro</label>
      <input id="mg-mn-rubro" placeholder="ej: alquiler" style="width:100%;padding:6px;margin-bottom:8px;border:1px solid var(--gris-borde);border-radius:5px">
      <label style="font-size:12px">Concepto</label>
      <input id="mg-mn-concepto" placeholder="descripción libre" style="width:100%;padding:6px;margin-bottom:8px;border:1px solid var(--gris-borde);border-radius:5px">
      <label style="font-size:12px">Monto ARS</label>
      <input id="mg-mn-ars" type="number" style="width:100%;padding:6px;margin-bottom:8px;border:1px solid var(--gris-borde);border-radius:5px">
      <label style="font-size:12px">Nota</label>
      <input id="mg-mn-nota" style="width:100%;padding:6px;margin-bottom:14px;border:1px solid var(--gris-borde);border-radius:5px">
      <div style="display:flex;gap:8px;justify-content:flex-end">
        <button class="btn-sm" onclick="cerrarModalGeneric()">Cancelar</button>
        <button class="btn-sm btn-primary" onclick="mgConfirmarLineaManual()">Agregar</button>
      </div>
    </div>`);
}

function mgConfirmarLineaManual() {
  const tipo     = document.getElementById('mg-mn-tipo')?.value;
  const rubro    = document.getElementById('mg-mn-rubro')?.value.trim();
  const concepto = document.getElementById('mg-mn-concepto')?.value.trim();
  const ars      = parseFloat(document.getElementById('mg-mn-ars')?.value);
  const nota     = document.getElementById('mg-mn-nota')?.value.trim() || null;
  if (!concepto || isNaN(ars)) { toast('Completá concepto y monto'); return; }
  _mgMargenLineas.push({
    id_ref: `manual_${Date.now()}`, origen: 'manual', tipo, rubro: rubro || tipo,
    concepto, cantidad: null, unidad: null, precio_unitario: null,
    monto_ars: ars, monto_usd: _mgTcUsd ? ars / _mgTcUsd : null,
    monto_ars_calc: null, monto_usd_calc: null,
    tc_estimado: !_mgTcUsd, es_estimado: false, ajustada: false, excluida: false, nota,
    _idx: _mgMargenLineas.length,
  });
  cerrarModalGeneric();
  _mgRenderMargenContenido(document.getElementById('mg-margen-cont'), _mgCicloFicha, {}, 'margen', 0, false);
}

async function mgRecalcularMargen() {
  const ciclo = _mgCicloFicha;
  const mc = document.getElementById('mg-margen-cont');
  if (!mc || !ciclo) return;
  mc.innerHTML = '<div style="padding:16px;color:var(--texto-suave);font-size:13px">Recalculando…</div>';
  const campSel2 = (ciclo.plurianual && _mgFichaCampSel) ? _mgFichaCampSel : ciclo.campania;
  const campN2 = mgNormalizarCampania(campSel2);
  const [todasLiquidaciones, todosPrecios, tarifas, tablaPrecios2,
         alqContratos2, alqCuotas2, alqIndices2, alqManuales2, boletasRaw2,
         rollosRows2, contratosLotesRows2, carneRows2] = await Promise.all([
    _mgGet('liquidaciones_granos', '?order=fecha.asc'),
    _mgGet('margen_precios', '?order=campania.desc,producto.asc'),
    _mgGet('tarifas_trabajos', ''),
    _mgGet('tabla_precios', '?order=rubro,producto'),
    _mgGet('alquiler_contratos', '?select=id,nombre,sentido,campo,hectareas,lotes,activo,serie_indice&activo=eq.true'),
    _mgGet('alquiler_cuotas', '?select=id,contrato_id,campania,kg,indice,total,neto,dolar&order=mes.asc'),
    _mgGet('alquiler_indices', '?select=mes,promedio,serie&order=mes.desc&limit=60'),
    _mgGet('margen_alquiler_campo', ''),
    _mgGet('boletas', '?select=id,fecha,concepto,monto,proveedor,categoria,observaciones'),
    _mgGet('margen_rollos', `?ciclo_id=eq.${ciclo.id}`),
    _mgGet('alquiler_contrato_lotes', ''),
    _mgGet('margen_carne', `?ciclo_id=eq.${ciclo.id}`),
  ]);
  const boletas2 = (boletasRaw2 || []).filter(b => {
    try { return JSON.parse(b.observaciones || '{}').tipo_factura === 'recibida'; } catch(e) { return false; }
  });
  _mgAlqContratosCache = alqContratos2;
  _mgAlqCuotasCache    = alqCuotas2;
  _mgAlqIndicesCache   = alqIndices2;
  _mgAlqManualesCache  = alqManuales2;
  _mgRollosData        = rollosRows2 || [];
  _mgCarneCache        = carneRows2 || [];
  _mgContratosLotes    = contratosLotesRows2 || [];
  _mgPreciosCache      = todosPrecios || [];
  _mgMercadoCache      = await _mgGet('precios', '?order=fecha.desc,created_at.desc');
  _mgTarifasCache      = tarifas || [];
  _mgFichaTodasLiq     = todasLiquidaciones || [];
  _mgFichaTablaPrecios = tablaPrecios2 || [];
  _mgFichaBoletas      = boletas2;

  const campSel = campSel2;
  const dc = { todasLiquidaciones, todosPrecios, tarifas, tablaPrecios: tablaPrecios2,
               alqContratos: alqContratos2, alqCuotas: alqCuotas2,
               alqIndices: alqIndices2, alqManuales: alqManuales2, boletas: boletas2,
               rollosRows: rollosRows2, carne: carneRows2 || [],
               contratosLotesRows: contratosLotesRows2 };
  const { lineas: lineasCalc, estado, kgCosecha, sinPrecioEstimado } =
    _mgComputarLineasFicha(ciclo, campSel, dc);

  // Recalcular respetando ajustes
  const lineasActualizadas = _mgMergeLineas(lineasCalc, _mgMargenLineas.map((l, i) => ({ ...l, id_ref: l.id_ref })));
  const cambios = [];
  lineasActualizadas.forEach((l, i) => {
    const prev = _mgMargenLineas.find(p => p.id_ref === l.id_ref);
    if (prev && !prev.ajustada && prev.monto_ars_calc != null && Math.abs((l.monto_ars||0) - (prev.monto_ars||0)) > 0.5) {
      cambios.push(`${l.concepto}: ${fmtMonto(prev.monto_ars||0,'ARS')} → ${fmtMonto(l.monto_ars||0,'ARS')}`);
    }
  });
  _mgMargenLineas = lineasActualizadas;
  _mgKgCosechaActual = kgCosecha;
  _mgSinPrecioActual = sinPrecioEstimado;
  // Punto 3: sincronizar _mgResumenCalc con lo que muestra la ficha
  _mgActualizarResumenCalc(ciclo.id, _mgMargenLineas);
  if (cambios.length) toast(`Recalculado. Cambios: ${cambios.slice(0,3).join('; ')}${cambios.length>3?'…':''}`, 'var(--azul,#2980b9)');
  else toast('Recalculado. Sin cambios en las líneas.');
  _mgRenderMargenContenido(mc, ciclo, {}, estado, kgCosecha, sinPrecioEstimado);
}

async function mgGuardarMargen() {
  const ciclo = _mgCicloFicha;
  if (!ciclo || !_mgMargenLineas.length) { toast('Calculá primero el margen'); return; }
  const ha = ciclo.hectareas || 1;
  const { ingreso, costo, margen, margenHa } = mgCalcularMargen(_mgMargenLineas, ha);
  const tcUsd = _mgTcUsd || null;

  const campGuardar = (ciclo.plurianual && _mgFichaCampSel) ? _mgFichaCampSel : ciclo.campania;
  const payload = {
    ciclo_id:   ciclo.id,
    lote_id:    ciclo.lote_id,
    campania:   campGuardar,
    cultivo:    ciclo.cultivo,
    hectareas:  ciclo.hectareas,
    ingreso_ars: ingreso,
    costo_ars:   costo,
    margen_ars:  margen,
    margen_ha_ars: margenHa,
    ingreso_usd: tcUsd ? ingreso / tcUsd : null,
    costo_usd:   tcUsd ? costo   / tcUsd : null,
    margen_usd:  tcUsd ? margen  / tcUsd : null,
    margen_ha_usd: tcUsd ? margenHa / tcUsd : null,
    tc_usd:     tcUsd,
    incompleto: _mgMargenLineas.some(l => !l.excluida && !l._aviso_implicito && l.monto_ars == null),
    estado:     'borrador',
  };

  let margenId;
  if (_mgMargenData) {
    const rp = await _sbW('PATCH', 'margenes_lote', payload, `?id=eq.${_mgMargenData.id}`, 'margen lote');
    if (!rp) return;
    margenId = _mgMargenData.id;
  } else {
    const r = await _sbW('POST', 'margenes_lote', payload, '', 'margen lote');
    if (!r) return;
    margenId = r?.[0]?.id || r?.id;
    if (!margenId) { toast('Error al obtener ID del margen', 'var(--rojo)'); return; }
  }

  // Guardar líneas: borrar las anteriores y reinsertar
  const delOk = await _sbW('DELETE', 'margen_lineas', null, `?margen_id=eq.${margenId}`, 'borrar líneas');
  if (delOk === null) return;
  for (let i = 0; i < _mgMargenLineas.length; i++) {
    const l = _mgMargenLineas[i];
    const lr = await _sbW('POST', 'margen_lineas', {
      margen_id:      margenId,
      orden:          i,
      id_ref:         l.id_ref,
      origen:         l.origen || 'calculado',
      tipo:           l.tipo,
      rubro:          l.rubro,
      concepto:       l.concepto,
      cantidad:       l.cantidad,
      unidad:         l.unidad,
      precio_unitario: l.precio_unitario,
      monto_ars:       l.monto_ars,
      monto_usd:       l.monto_usd,
      monto_ars_calc:  l.monto_ars_calc,
      monto_usd_calc:  l.monto_usd_calc,
      tc_estimado:     l.tc_estimado || false,
      es_estimado:     l.es_estimado || false,
      ajustada:        l.ajustada   || false,
      excluida:        l.excluida   || false,
      nota:            l.nota,
    }, '', `línea ${i}`);
    if (!lr) return; // error ya mostrado, abortar
  }
  _mgMargenData = { ...(await _mgGet('margenes_lote', `?id=eq.${margenId}`))[0] };
  toast('Margen guardado');
}

async function mgCerrarMargen() {
  await mgGuardarMargen();
  if (!_mgMargenData?.id) return;
  const rc = await _sbW('PATCH', 'margenes_lote', { estado: 'cerrado', cerrado_at: new Date().toISOString() }, `?id=eq.${_mgMargenData.id}`, 'cerrar margen');
  if (!rc) return;
  _mgMargenData = { ..._mgMargenData, estado: 'cerrado' };
  toast('Margen cerrado y guardado', 'var(--verde)');
  _mgRenderFichaCiclo();
}

async function mgReabrirMargen() {
  if (!_mgMargenData?.id) return;
  const rr = await _sbW('PATCH', 'margenes_lote', { estado: 'borrador', cerrado_at: null }, `?id=eq.${_mgMargenData.id}`, 'reabrir margen');
  if (!rr) return;
  _mgMargenData = { ..._mgMargenData, estado: 'borrador' };
  toast('Margen reabierto');
  _mgRenderFichaCiclo();
}

// ── Modo alquiler (Auto / Manual) ────────────────────────────────────────────

async function mgCambiarModoAlquiler(modo) {
  const ciclo = _mgCicloFicha;
  if (!ciclo) return;
  const r = await _sbW('PATCH', 'lote_ciclos', { modo_alquiler: modo }, `?id=eq.${ciclo.id}`, 'modo alquiler');
  if (!r) return;
  _mgCicloFicha = { ..._mgCicloFicha, modo_alquiler: modo };
  // Actualizar en cache global
  const idx = _mgCiclos.findIndex(c => c.id === ciclo.id);
  if (idx >= 0) _mgCiclos[idx] = { ..._mgCiclos[idx], modo_alquiler: modo };
  toast(modo === 'manual' ? 'Alquiler: modo Manual — recalculá para aplicar' : 'Alquiler: modo Automático — recalculá para aplicar');
  mgRecalcularMargen();
}

// ── Panel Alquiler por campo ──────────────────────────────────────────────────

function mgFilaAlquilerPanel(datos, campo, campania) {
  const { haBase, tasaHaDia, montoSug, origen, accion, esDVSY, haPool, cantFacturas } =
    mgDatosFilaAlquilerPanel(datos, campo, campania);

  let montoCell, origenTag, accionesCell;

  if (origen === 'alquileres') {
    const estimadoTag = datos.estimado ? ' <span style="font-size:10px;color:#e67e22">~est.</span>' : '';
    montoCell    = montoSug != null ? fmtMonto(montoSug,'ARS')+estimadoTag : '—';
    origenTag    = '<span style="font-size:10px;color:var(--texto-suave)">Contratos</span>';
    accionesCell = '';
  } else if (origen === 'manual') {
    montoCell    = fmtMonto(montoSug,'ARS');
    origenTag    = '<span style="font-size:10px;color:var(--texto-suave)">Manual</span>';
    accionesCell = `<button class="btn-sm" onclick="mgEditarAlquilerManual('${_esc(campo)}','${_esc(campania)}')">✎ Editar</button>`;
  } else if (origen === 'sugerido_boletas') {
    const factTag = `(${cantFacturas || '?'} factura${cantFacturas !== 1 ? 's' : ''})`;
    const poolTag = esDVSY && haPool
      ? ` <span style="font-size:10px;color:var(--texto-suave)">(pool DV + SY, ${haPool} ha) ${factTag}</span>`
      : ` <span style="font-size:10px;color:var(--texto-suave)">${factTag}</span>`;
    montoCell    = montoSug != null
      ? `<span style="color:#e67e22">${fmtMonto(montoSug,'ARS')}</span>${poolTag}`
      : '—';
    origenTag    = '<span style="font-size:10px;color:#e67e22">Sugerido boletas</span>';
    accionesCell = accion === 'usar_sugerido'
      ? `<button class="btn-sm" onclick="mgUsarMontoSugerido('${_esc(campo)}','${_esc(campania)}',${Math.round(montoSug)},${haBase})">✔ Usar este monto</button>`
        + `<button class="btn-sm" style="margin-left:4px" onclick="mgEditarAlquilerManual('${_esc(campo)}','${_esc(campania)}')">✎ Editar</button>`
      : `<button class="btn-sm" onclick="mgEditarAlquilerManual('${_esc(campo)}','${_esc(campania)}')">✎ Cargar</button>`;
  } else {
    montoCell    = '<span style="color:var(--rojo);font-weight:600">—</span>';
    origenTag    = '<span style="font-size:10px;color:var(--rojo)">Falta cargar</span>';
    accionesCell = `<button class="btn-sm" onclick="mgEditarAlquilerManual('${_esc(campo)}','${_esc(campania)}')">✎ Cargar</button>`;
  }

  return `<tr>
    <td style="padding-left:16px">${_esc(campo)}</td>
    <td style="text-align:right">${haBase != null ? fmtNum(haBase) : '—'}</td>
    <td style="text-align:right">${montoCell}</td>
    <td style="text-align:right">${tasaHaDia != null ? fmtMonto(tasaHaDia,'ARS')+'/ha/día' : '—'}</td>
    <td>${origenTag}</td>
    <td>${accionesCell}</td>
  </tr>`;
}

async function mgAbrirPanelAlquiler() {
  const cont = document.getElementById('mg-main');
  if (!cont || !_mgCicloFicha) return;
  const ciclo = _mgCicloFicha;
  const lote  = _mgLotes.find(l => l.id === ciclo.lote_id) || {};
  const campoCanon = mgNombreCanonCampo(lote.campo || '');
  const campN = mgNormalizarCampania(ciclo.campania);

  cont.innerHTML = '<div style="padding:24px;text-align:center;color:var(--texto-suave)">Cargando alquiler…</div>';
  try {

  const [contratos, cuotas, indices, manuales, boletasRawP] = await Promise.all([
    _mgGet('alquiler_contratos', '?select=id,nombre,sentido,campo,hectareas,activo,serie_indice'),
    _mgGet('alquiler_cuotas', '?select=id,contrato_id,campania,kg,indice,total,dolar&order=mes.asc'),
    _mgGet('alquiler_indices', '?select=mes,promedio,serie&order=mes.desc&limit=60'),
    _mgGet('margen_alquiler_campo', ''),
    _mgGet('boletas', '?select=id,fecha,concepto,monto,proveedor,categoria,observaciones'),
  ]);
  _mgAlqContratosCache = contratos;
  _mgAlqCuotasCache    = cuotas;
  _mgAlqIndicesCache   = indices;
  _mgAlqManualesCache  = manuales;
  const boletasP = (boletasRawP || []).filter(b => {
    try { return JSON.parse(b.observaciones || '{}').tipo_factura === 'recibida'; } catch(e) { return false; }
  });

  // Campañas a mostrar: las tocadas por el período de ocupación del ciclo abierto
  const ocup = _mgCicloFicha
    ? (() => {
        const cultN2 = mgNormalizarCultivo(_mgCicloFicha.cultivo);
        const cl2 = _mgCiclos.filter(c => c.lote_id === _mgCicloFicha.lote_id && mgNormalizarCultivo(c.cultivo) === cultN2)
          .sort((a, b) => (a.fecha_inicio||'').localeCompare(b.fecha_inicio||''));
        const ix2 = cl2.findIndex(c => c.id === _mgCicloFicha.id);
        return mgCalcularOcupacion(_mgCicloFicha, ix2 > 0 ? cl2[ix2 - 1] : null);
      })()
    : null;
  const campaniasPeriodo = ocup ? mgCampaniasDePeriodo(ocup.desde, ocup.hasta) : [campN];
  const camposCanon = [...new Set(_mgLotes.map(l => mgNombreCanonCampo(l.campo)))].sort();

  // Construir filas: una por (campo, campaña)
  let filasCampos = '';
  for (const c of campaniasPeriodo) {
    const campLabel = `<tr><td colspan="7" style="font-size:11px;font-weight:600;color:var(--texto-suave);padding-top:10px">Campaña ${_esc(c)}</td></tr>`;
    filasCampos += campLabel;
    for (const campo of camposCanon) {
      const datos = mgAlquilerCampoCampania(campo, c, contratos, cuotas, manuales, indices,
        { tcDolar: _mgTcUsd, boletas: boletasP });
      filasCampos += mgFilaAlquilerPanel(datos, campo, c);
    }
  }

  cont.innerHTML = `
    <div style="margin-bottom:14px;display:flex;gap:8px;align-items:center">
      <button class="btn-sm" onclick="mgCambiarFichaTab('margen')">← Volver al margen</button>
      <span style="font-size:13px;font-weight:600">Alquiler por campo</span>
    </div>
    <div class="card">
      <div class="card-body">
        <div class="table-wrap"><table>
          <thead><tr>
            <th>Campo</th>
            <th style="text-align:right">Ha base</th>
            <th style="text-align:right">Total anual</th>
            <th style="text-align:right">Tasa/ha/día</th>
            <th>Origen</th>
            <th></th>
          </tr></thead>
          <tbody>${filasCampos || '<tr><td colspan="6" style="text-align:center;color:var(--texto-suave)">Sin campos propios</td></tr>'}</tbody>
        </table></div>
        <div style="margin-top:10px;font-size:11px;color:var(--texto-suave)">
          <strong>Contratos:</strong> del módulo de Alquileres (solo lectura).<br>
          <strong>Sugerido boletas:</strong> suma de facturas recibidas de arrendamiento de esa campaña — confirmá antes de usar.<br>
          <strong>Manual:</strong> monto cargado a mano para esta campaña.
        </div>
      </div>
    </div>
  `;
  } catch (e) {
    console.error('[mgAbrirPanelAlquiler]', e);
    cont.innerHTML = `<div style="padding:24px;color:var(--rojo)">Error al cargar el panel: ${e.message}</div>`;
  }
}

async function mgUsarMontoSugerido(campo, campania, montoArs, hectareasBase) {
  if (!confirm(`¿Guardar $${montoArs.toLocaleString('es-AR')} como alquiler de ${campo} ${campania}?\nEste monto fue sugerido desde facturas recibidas y quedará como "confirmado".`)) return;
  const existing = _mgAlqManualesCache.find(m =>
    mgNombreCanonCampo(m.campo) === mgNombreCanonCampo(campo) &&
    mgNormalizarCampania(m.campania) === mgNormalizarCampania(campania)
  );
  const payload = {
    campo: mgNombreCanonCampo(campo),
    campania: mgNormalizarCampania(campania),
    monto_total_ars: montoArs,
    hectareas_base: hectareasBase,
    nota: 'desde facturas recibidas',
  };
  const r = await _sbW(existing ? 'PATCH' : 'POST', 'margen_alquiler_campo', payload,
    existing ? `?id=eq.${existing.id}` : '', 'alquiler manual');
  if (!r) return;
  toast('Alquiler guardado');
  mgAbrirPanelAlquiler();
}

function mgEditarAlquilerManual(campo, campania) {
  const existing = _mgAlqManualesCache.find(m =>
    mgNombreCanonCampo(m.campo) === mgNombreCanonCampo(campo) &&
    mgNormalizarCampania(m.campania) === mgNormalizarCampania(campania)
  );
  _mgAbrirModal(`
    <div style="padding:20px;min-width:320px">
      <h3 style="margin:0 0 14px">Alquiler — ${_esc(campo)} ${_esc(campania)}</h3>
      <label style="font-size:12px">Total ARS (anual)</label>
      <input id="mg-alq-total" type="number" value="${existing?.monto_total_ars ?? ''}" style="width:100%;padding:6px;margin-bottom:8px;border:1px solid var(--gris-borde);border-radius:5px">
      <label style="font-size:12px">Ha base</label>
      <input id="mg-alq-ha" type="number" value="${existing?.hectareas_base ?? ''}" style="width:100%;padding:6px;margin-bottom:8px;border:1px solid var(--gris-borde);border-radius:5px">
      <label style="font-size:12px">Nota (opcional)</label>
      <input id="mg-alq-nota" value="${_esc(existing?.nota || '')}" style="width:100%;padding:6px;margin-bottom:14px;border:1px solid var(--gris-borde);border-radius:5px">
      <div style="display:flex;gap:8px;justify-content:flex-end">
        <button class="btn-sm" onclick="cerrarModalGeneric()">Cancelar</button>
        <button class="btn-sm btn-primary" onclick="mgGuardarAlquilerManual('${_esc(campo)}','${_esc(campania)}','${existing?.id||''}')">Guardar</button>
      </div>
    </div>`);
}

async function mgGuardarAlquilerManual(campo, campania, idExisting) {
  const total = parseFloat(document.getElementById('mg-alq-total')?.value);
  const ha    = parseFloat(document.getElementById('mg-alq-ha')?.value);
  const nota  = document.getElementById('mg-alq-nota')?.value || null;
  if (isNaN(total) || isNaN(ha)) { toast('Completá total y hectáreas', 'var(--rojo)'); return; }
  const payload = { campo, campania, monto_total_ars: total, hectareas_base: ha, nota };
  let r;
  if (idExisting) {
    r = await _sbW('PATCH', 'margen_alquiler_campo', payload, `?id=eq.${idExisting}`, 'alquiler campo');
  } else {
    r = await _sbW('POST', 'margen_alquiler_campo', payload, '', 'alquiler campo');
  }
  if (!r) return;
  cerrarModalGeneric();
  toast('Alquiler guardado');
  mgAbrirPanelAlquiler();
}

// ── Panel precios estimados ───────────────────────────────────────────────────

let _mgPreciosData = [];
let _mgPreciosCampSel = '';

async function mgAbrirPreciosEstimados() {
  const cont = document.getElementById('ptab-estimados');
  if (!cont) return;
  cont.innerHTML = '<div style="padding:24px;text-align:center;color:var(--texto-suave)">Cargando precios…</div>';
  // sin filtro de campaña en URL — filtrar en JS
  _mgPreciosData = await _mgGet('margen_precios', '?tipo=eq.estimado&order=campania.desc,producto.asc');
  _mgRenderPreciosEstimados(cont);
}

function _mgRenderPreciosEstimados(cont) {
  const campañas = [...new Set(_mgPreciosData.map(p => p.campania))].sort().reverse();
  if (!_mgPreciosCampSel && campañas.length) _mgPreciosCampSel = campañas[0];
  const filtrados = _mgPreciosData.filter(p =>
    !_mgPreciosCampSel || mgNormalizarCampania(p.campania) === mgNormalizarCampania(_mgPreciosCampSel)
  );

  const unidadLabel = u => u === 'usd_tn' ? 'USD/tn' : u === 'ars_tn' ? 'ARS/tn' : (u || '—');
  const filas = filtrados.map(p => `<tr>
    <td>${_esc(p.campania)}</td>
    <td>${_esc(p.producto || '—')}</td>
    <td>${_esc(unidadLabel(p.unidad))}</td>
    <td style="text-align:right">${p.precio != null ? fmtMonto(p.precio, p.unidad==='usd_tn'?'USD':'ARS') : '—'}</td>
    <td>${_esc(p.observaciones || '')}</td>
    <td>
      <button class="btn-sm" onclick="mgEditarPrecio('${p.id}')">✎</button>
      <button class="btn-sm" onclick="mgBorrarPrecio('${p.id}')" style="color:var(--rojo)">🗑</button>
    </td>
  </tr>`).join('');

  const campOpts = campañas.map(c => `<option${mgNormalizarCampania(c)===mgNormalizarCampania(_mgPreciosCampSel)?' selected':''}>${_esc(c)}</option>`).join('');

  cont.innerHTML = `
    <div style="margin-bottom:14px;display:flex;gap:8px;align-items:center">
      <span style="flex:1"></span>
      <button class="btn-sm btn-primary" onclick="mgNuevoPrecio()">+ Precio</button>
    </div>
    <div class="card">
      <div class="card-header" style="display:flex;justify-content:space-between;align-items:center">
        <h3>💲 Precios estimados</h3>
        <select onchange="_mgPreciosCampSel=this.value;_mgRenderPreciosEstimados(document.getElementById('ptab-estimados'))" style="padding:4px 8px;border:1px solid var(--gris-borde);border-radius:5px;font-size:12px">
          <option value="">Todas</option>${campOpts}
        </select>
      </div>
      <div class="card-body">
        <div class="table-wrap"><table>
          <thead><tr><th>Campaña</th><th>Cultivo</th><th>Moneda</th><th style="text-align:right">Precio</th><th>Obs.</th><th></th></tr></thead>
          <tbody>${filas || '<tr><td colspan="6" style="text-align:center;color:var(--texto-suave)">Sin precios cargados</td></tr>'}</tbody>
        </table></div>
      </div>
    </div>
  `;
}

function mgNuevoPrecio(id) {
  const p = id ? _mgPreciosData.find(x => x.id === id) : null;
  const esUsd = p ? p.unidad === 'usd_tn' : false;
  _mgAbrirModal(`
    <div style="padding:20px;min-width:300px">
      <h3 style="margin:0 0 14px">${p ? 'Editar precio' : 'Nuevo precio estimado'}</h3>
      <label style="font-size:12px">Campaña</label>
      <input id="mg-pr-camp" value="${_esc(p?.campania || _mgCampSel || '')}" style="width:100%;padding:6px;margin-bottom:8px;border:1px solid var(--gris-borde);border-radius:5px">
      <label style="font-size:12px">Cultivo / producto</label>
      <input id="mg-pr-cult" value="${_esc(p?.producto || '')}" placeholder="ej: Trigo" style="width:100%;padding:6px;margin-bottom:8px;border:1px solid var(--gris-borde);border-radius:5px">
      <label style="font-size:12px">Moneda</label>
      <select id="mg-pr-mon" style="width:100%;padding:6px;margin-bottom:8px;border:1px solid var(--gris-borde);border-radius:5px">
        <option value="ars_tn"${!esUsd?' selected':''}>Pesos / tn</option>
        <option value="usd_tn"${esUsd?' selected':''}>Dólares / tn</option>
      </select>
      <label style="font-size:12px">Precio</label>
      <input id="mg-pr-precio" type="number" value="${p?.precio ?? ''}" style="width:100%;padding:6px;margin-bottom:8px;border:1px solid var(--gris-borde);border-radius:5px">
      <label style="font-size:12px">Observaciones</label>
      <input id="mg-pr-obs" value="${_esc(p?.observaciones || '')}" style="width:100%;padding:6px;margin-bottom:14px;border:1px solid var(--gris-borde);border-radius:5px">
      <div style="display:flex;gap:8px;justify-content:flex-end">
        <button class="btn-sm" onclick="cerrarModalGeneric()">Cancelar</button>
        <button class="btn-sm btn-primary" onclick="mgGuardarPrecio('${p?.id||''}')">Guardar</button>
      </div>
    </div>`);
}
function mgEditarPrecio(id) { mgNuevoPrecio(id); }

async function mgGuardarPrecio(id) {
  const camp   = document.getElementById('mg-pr-camp')?.value.trim();
  const cult   = document.getElementById('mg-pr-cult')?.value.trim();
  const mon    = document.getElementById('mg-pr-mon')?.value || 'ars_tn';
  const precio = parseFloat(document.getElementById('mg-pr-precio')?.value);
  const obs    = document.getElementById('mg-pr-obs')?.value.trim() || null;
  if (!camp || !cult || isNaN(precio)) { toast('Completá campaña, cultivo y precio'); return; }
  const campNorm = mgNormalizarCampania(camp);
  const prodNorm = mgNormalizarCultivo(cult);
  const payload = { campania: campNorm, producto: prodNorm, tipo: 'estimado',
                    precio, unidad: mon, observaciones: obs };

  let ok;
  if (id) {
    ok = await _sbW('PATCH', 'margen_precios', payload, `?id=eq.${id}`, 'precio estimado');
  } else {
    // Buscar si ya existe un registro con la misma clave única
    const existentes = await _mgGet('margen_precios',
      `?campania=eq.${encodeURIComponent(campNorm)}&producto=eq.${encodeURIComponent(prodNorm)}&tipo=eq.estimado&limit=1`);
    if (existentes && existentes.length) {
      ok = await _sbW('PATCH', 'margen_precios', payload, `?id=eq.${existentes[0].id}`, 'precio estimado');
    } else {
      ok = await _sbW('POST', 'margen_precios', payload, '', 'precio estimado');
    }
  }
  if (ok === null) return; // error ya mostrado por _sbW
  _mgResumenCalc = {}; // precios cambiaron: invalidar todo el resumen
  cerrarModalGeneric();
  mgAbrirPreciosEstimados();
}

async function mgBorrarPrecio(id) {
  if (!confirm('¿Borrar este precio estimado?')) return;
  const rd = await _sbW('DELETE', 'margen_precios', null, `?id=eq.${id}`, 'borrar precio');
  if (rd === null) return;
  _mgResumenCalc = {}; // precios cambiaron: invalidar todo el resumen
  mgAbrirPreciosEstimados();
}

// ── Editar / crear ciclo ──────────────────────────────────────────────────────

function mgAbrirNuevoCiclo() {
  mgAbrirFormCiclo(null);
}

function mgAbrirEditarCiclo(id) {
  const c = _mgCiclos.find(x => x.id === id) || null;
  mgAbrirFormCiclo(c);
}

function mgAbrirFormCiclo(ciclo) {
  const c   = ciclo || {};
  const loteOpts = _mgLotes.map(l =>
    `<option value="${l.id}"${c.lote_id === l.id ? ' selected' : ''}>${_esc(l.campo)} — Lote ${_esc(l.lote)}</option>`
  ).join('');

  _mgAbrirModal(`
    <div class="modal-content" style="max-width:520px;width:95%">
      <div class="modal-header">
        <h3>${ciclo ? 'Editar ciclo' : 'Nuevo ciclo'}</h3>
        <button onclick="cerrarModalGeneric()">✕</button>
      </div>
      <div class="modal-body">
        <div class="form-grid" style="grid-template-columns:1fr 1fr;gap:12px">
          <div class="form-group" style="grid-column:1/-1">
            <label>Lote</label>
            <select id="mgf-lote">${loteOpts}</select>
          </div>
          <div class="form-group"><label>Cultivo</label><input id="mgf-cultivo" value="${_esc(c.cultivo || '')}" placeholder="Ej: Soja"></div>
          <div class="form-group"><label>Campaña</label><input id="mgf-campania" value="${_esc(c.campania || '')}" placeholder="25/26"></div>
          <div class="form-group"><label>Hectáreas</label><input type="number" id="mgf-ha" value="${c.hectareas || ''}"></div>
          <div class="form-group"><label>Uso</label>
            <select id="mgf-uso">
              <option value="agricola" ${c.uso==='agricola'?'selected':''}>Agrícola</option>
              <option value="pastoreo" ${c.uso==='pastoreo'?'selected':''}>Pastoreo</option>
              <option value="mixto"    ${c.uso==='mixto'   ?'selected':''}>Mixto</option>
            </select>
          </div>
          <div class="form-group"><label>Fecha inicio</label><input type="date" id="mgf-ini" value="${c.fecha_inicio || ''}"></div>
          <div class="form-group"><label>Fecha fin</label><input type="date" id="mgf-fin" value="${c.fecha_fin    || ''}"></div>
          <div class="form-group"><label>Ha ganadería</label><input type="number" id="mgf-hagan" value="${c.hectareas_ganaderia || 0}"></div>
          <div class="form-group">
            <label><input type="checkbox" id="mgf-pluri" ${c.plurianual ? 'checked' : ''} onchange="mgTogglePluriForm()"> Plurianual</label>
          </div>
          <div id="mgf-wrap-vu" class="form-group" style="display:${c.plurianual?'':'none'}">
            <label>Vida útil (campañas)</label>
            <input type="number" id="mgf-vu" value="${c.vida_util_campanias || 4}" min="1">
            <small style="color:var(--texto-suave)">Dejar vacío = pastura permanente</small>
          </div>
          <div id="mgf-wrap-camp-impl" class="form-group" style="display:${c.plurianual?'':'none'}">
            <label>Campaña de implantación</label>
            <input type="text" id="mgf-camp-impl" value="${_esc(c.campania_implantacion || '')}" placeholder="ej. 26/27">
          </div>
          <div id="mgf-wrap-impl-manual" class="form-group" style="display:${c.plurianual?'':'none'}">
            <label>Costo de implantación manual (ARS)</label>
            <input type="number" id="mgf-impl-manual" value="${c.implantacion_manual_ars || ''}" min="0" placeholder="Solo si no hay labores registradas">
            <small style="color:var(--texto-suave)">Si hay labores registradas, se calcula solo</small>
          </div>
          <div id="mgf-wrap-ocup" class="form-group" style="display:${c.plurianual?'':'none'};grid-column:1/-1">
            <label>Ocupación manual desde / hasta <small style="font-weight:400;color:var(--texto-suave)">(período de alquiler — deja vacío para calcular automáticamente)</small></label>
            <div style="display:flex;gap:8px;align-items:center">
              <input type="date" id="mgf-ocup-desde" value="${c.ocupacion_desde || ''}" style="flex:1">
              <span style="color:var(--texto-suave);font-size:12px">hasta</span>
              <input type="date" id="mgf-ocup-hasta" value="${c.ocupacion_hasta || ''}" style="flex:1">
            </div>
          </div>
          <div class="form-group"><label>Estado</label>
            <select id="mgf-estado">
              <option value="abierto"  ${c.estado==='abierto' ?'selected':''}>Abierto</option>
              <option value="cerrado"  ${c.estado==='cerrado' ?'selected':''}>Cerrado</option>
            </select>
          </div>
          <div class="form-group" style="grid-column:1/-1"><label>Observaciones</label><input id="mgf-obs" value="${_esc(c.observaciones || '')}"></div>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-primary" onclick="mgGuardarCiclo('${ciclo ? ciclo.id : ''}')">Guardar</button>
        <button class="btn btn-secondary" onclick="cerrarModalGeneric()">Cancelar</button>
      </div>
    </div>`);
}

function mgTogglePluriForm() {
  const v = document.getElementById('mgf-pluri')?.checked;
  for (const id of ['mgf-wrap-vu', 'mgf-wrap-camp-impl', 'mgf-wrap-impl-manual', 'mgf-wrap-ocup']) {
    const w = document.getElementById(id);
    if (w) w.style.display = v ? '' : 'none';
  }
}

// Único helper de modal para el módulo márgenes.
// Crea (o reutiliza) un overlay con id 'mg-modal-overlay' y pone el html adentro.
function _mgAbrirModal(html) {
  let ov = document.getElementById('mg-modal-overlay');
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'mg-modal-overlay';
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.42);display:flex;align-items:center;justify-content:center;z-index:1000';
    ov.addEventListener('click', e => { if (e.target === ov) cerrarModalGeneric(); });
    const inner = document.createElement('div');
    inner.id = 'mg-modal';
    inner.style.cssText = 'background:var(--fondo,#fff);border-radius:10px;box-shadow:0 4px 24px rgba(0,0,0,0.18);max-width:95vw;max-height:90vh;overflow-y:auto';
    ov.appendChild(inner);
    document.body.appendChild(ov);
  }
  document.getElementById('mg-modal').innerHTML = html;
  ov.style.display = 'flex';
}

// Alias para compatibilidad con código del ciclo que llama _mgCrearModal() + getElementById
function _mgCrearModal() {
  _mgAbrirModal('');
  return document.getElementById('mg-modal');
}

function cerrarModalGeneric() {
  const ov = document.getElementById('mg-modal-overlay');
  if (ov) ov.style.display = 'none';
  // también ocultar modal-generic legacy si existe
  const ml = document.getElementById('modal-generic');
  if (ml) ml.style.display = 'none';
}

async function mgGuardarCiclo(id) {
  const loteId   = document.getElementById('mgf-lote')?.value;
  const cultivo  = document.getElementById('mgf-cultivo')?.value?.trim();
  const campania = document.getElementById('mgf-campania')?.value?.trim();
  if (!loteId)   return toast('Seleccioná un lote', 'var(--rojo)');
  if (!cultivo)  return toast('Ingresá el cultivo', 'var(--rojo)');
  if (!campania) return toast('Ingresá la campaña', 'var(--rojo)');
  if (!/^\d{2}\/\d{2}$/.test(campania)) return toast('Campaña con formato NN/NN (ej: 26/27)', 'var(--rojo)');

  const ha = parseFloat(document.getElementById('mgf-ha')?.value || '') || null;
  if (!ha || ha <= 0) return toast('Ingresá las hectáreas (> 0)', 'var(--rojo)');

  // Duplicado: mismo lote + cultivo normalizado + campaña normalizada (solo al crear)
  if (!id && mgCicloDuplicado(_mgCiclos, loteId, cultivo, campania)) {
    return toast('Ya existe un ciclo con ese lote, cultivo y campaña', 'var(--rojo)');
  }

  const pluri = document.getElementById('mgf-pluri')?.checked || false;
  const vu    = parseInt(document.getElementById('mgf-vu')?.value || '', 10) || null;

  const data = {
    lote_id:             loteId,
    cultivo:             mgNormalizarCultivo(cultivo),
    campania:            mgNormalizarCampania(campania),
    hectareas:           ha,
    uso:                 document.getElementById('mgf-uso')?.value || 'agricola',
    fecha_inicio:        document.getElementById('mgf-ini')?.value || null,
    fecha_fin:           document.getElementById('mgf-fin')?.value || null,
    hectareas_ganaderia: parseFloat(document.getElementById('mgf-hagan')?.value || '') || 0,
    plurianual:              pluri,
    vida_util_campanias:     pluri ? vu : null,
    campania_implantacion:   pluri ? (document.getElementById('mgf-camp-impl')?.value?.trim() || null) : null,
    implantacion_manual_ars: pluri ? (parseFloat(document.getElementById('mgf-impl-manual')?.value || '') || null) : null,
    ocupacion_desde:         pluri ? (document.getElementById('mgf-ocup-desde')?.value || null) : null,
    ocupacion_hasta:         pluri ? (document.getElementById('mgf-ocup-hasta')?.value || null) : null,
    estado:              document.getElementById('mgf-estado')?.value || 'abierto',
    observaciones:       document.getElementById('mgf-obs')?.value?.trim() || null,
  };

  let ok;
  if (id) {
    ok = await _sbW('PATCH', 'lote_ciclos', data, `?id=eq.${id}`, 'ciclo');
  } else {
    ok = await _sbW('POST', 'lote_ciclos', data, '', 'ciclo');
  }
  if (!ok) return;

  cerrarModalGeneric();
  toast(id ? 'Ciclo actualizado' : '✅ Ciclo creado');
  if (id) delete _mgResumenCalc[id]; // invalidar solo el ciclo modificado
  await cargarMargenes();
  // Si había ficha abierta, refrescarla
  if (_mgCicloFicha && _mgCicloFicha.id === id) {
    _mgCicloFicha = _mgCiclos.find(c => c.id === id) || null;
    if (_mgCicloFicha) _mgRenderFichaCiclo();
  }
}

async function mgBorrarCiclo(id) {
  if (!confirm('¿Borrar este ciclo? Si tiene un margen guardado, también se borrará.')) return;
  const rb = await _sbW('DELETE', 'lote_ciclos', null, `?id=eq.${id}`, 'borrar ciclo');
  if (rb === null) return;
  toast('Ciclo borrado');
  _mgCicloFicha = null;
  await cargarMargenes();
}
