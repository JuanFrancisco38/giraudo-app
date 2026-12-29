// margenes_calc.js — Funciones puras para márgenes brutos por lote
// Compatible con Node.js (tests) y browser (cargado como script).

// ── Utilidades de campaña ─────────────────────────────────────────────────────

function mgNormalizarCampania(c) {
  return (c || '').split('/').map(p => p.trim().slice(-2)).join('/');
}

function mgCampaniaDeFecha(fechaStr) {
  if (!fechaStr) return null;
  const d = new Date(fechaStr + 'T12:00:00');
  const y = d.getFullYear(), m = d.getMonth() + 1;
  if (m >= 7) return `${String(y).slice(-2)}/${String(y + 1).slice(-2)}`;
  return `${String(y - 1).slice(-2)}/${String(y).slice(-2)}`;
}

// Devuelve '2025-07-01' para el inicio de una campaña '25/26'
function mgInicioTemporada(campania) {
  const partes = mgNormalizarCampania(campania).split('/');
  if (partes.length < 2) return null;
  const anio = 2000 + parseInt(partes[0], 10);
  return `${anio}-07-01`;
}

// Devuelve '2026-06-30' para el fin de campaña '25/26'
function mgFinTemporada(campania) {
  const partes = mgNormalizarCampania(campania).split('/');
  if (partes.length < 2) return null;
  const anio = 2000 + parseInt(partes[1], 10);
  return `${anio}-06-30`;
}

// ── Cultivos ──────────────────────────────────────────────────────────────────

function mgNormalizarCultivo(cultivo) {
  const s = (cultivo || '').toLowerCase().trim()
    .normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (s.includes('soja') && (s.includes('segunda') || s.includes('2da') || s.includes('2°'))) return 'soja_segunda';
  if (s.includes('soja')) return 'soja';
  if (s.includes('maiz') || s.includes('mais')) return 'maiz';
  if (s.includes('trigo')) return 'trigo';
  if (s.includes('girasol')) return 'girasol';
  if (s.includes('sorgo')) return 'sorgo';
  if (s.includes('alfalfa')) return 'alfalfa';
  if (s.includes('grama') || s.includes('rhodes')) return 'grama_rhodes';
  if (s.includes('pastura') || s.includes('forrajera')) return 'pastura';
  return s.replace(/\s+/g, '_');
}

function mgEsAlfalfa(cultivo) { return mgNormalizarCultivo(cultivo) === 'alfalfa'; }
function mgEsPasturaPermanente(cultivo) {
  const n = mgNormalizarCultivo(cultivo);
  return n === 'grama_rhodes' || n === 'pastura';
}
function mgEsPluranual(cultivo) { return mgEsAlfalfa(cultivo) || mgEsPasturaPermanente(cultivo); }

// ── Tiempo ────────────────────────────────────────────────────────────────────

function mgDuracionDias(desdeStr, hastaStr) {
  if (!desdeStr || !hastaStr) return null;
  const d1 = new Date(desdeStr + 'T12:00:00');
  const d2 = new Date(hastaStr + 'T12:00:00');
  return Math.round((d2 - d1) / 86400000);
}

// ── Período de ocupación ──────────────────────────────────────────────────────

// Calcula ocupacion_desde para un ciclo dado el ciclo anterior del mismo lote.
// Sin ciclo anterior: fecha_inicio del ciclo - 30 días (barbecho corto).
// Resultado marcado sinCicloAnterior=true para mostrar aviso ⚠.
function mgOcupacionDesde(ciclo, cicloAnterior) {
  if (cicloAnterior && cicloAnterior.fecha_fin) return cicloAnterior.fecha_fin;
  if (ciclo.fecha_inicio) {
    const d = new Date(ciclo.fecha_inicio + 'T12:00:00');
    d.setDate(d.getDate() - 30);
    return d.toISOString().slice(0, 10);
  }
  return mgInicioTemporada(ciclo.campania);
}

function mgOcupacionHasta(ciclo) {
  return ciclo.fecha_fin || new Date().toISOString().slice(0, 10);
}

// Devuelve { desde, hasta, sinCicloAnterior } respetando los valores editados por Juan si existen.
// sinCicloAnterior=true cuando no se encontró ciclo anterior y se usó el default de 30 días.
function mgCalcularOcupacion(ciclo, cicloAnterior) {
  const sinAnterior = !cicloAnterior || !cicloAnterior.fecha_fin;
  return {
    desde: ciclo.ocupacion_desde || mgOcupacionDesde(ciclo, cicloAnterior),
    hasta: ciclo.ocupacion_hasta || mgOcupacionHasta(ciclo),
    sinCicloAnterior: !ciclo.ocupacion_desde && sinAnterior,
  };
}

// ── Pasadas por tipo de labor ─────────────────────────────────────────────────

function mgPasadasPorLabor(trabajos) {
  const resultado = {};
  (trabajos || []).forEach(t => {
    const tipo = t.tipo_labor || 'sin_tipo';
    resultado[tipo] = (resultado[tipo] || 0) + 1;
  });
  return resultado;
}

// ── Detección de ciclos ───────────────────────────────────────────────────────

// Infiere las hectáreas de un grupo de trabajos.
// Regla: suma de siembras; si no hay siembra, máximo de ha entre los trabajos.
// No supera haLote si se pasa.
function _mgHaDeTrabCrebajos(trabajos, haLote) {
  const siembras = trabajos.filter(t => t.tipo_labor === 'siembra' && t.hectareas > 0);
  let ha;
  if (siembras.length) {
    ha = siembras.reduce((s, t) => s + (t.hectareas || 0), 0);
  } else {
    ha = Math.max(0, ...trabajos.map(t => t.hectareas || 0));
  }
  if (!ha) return haLote || null;
  if (haLote && ha > haLote) ha = haLote; // no superar el lote
  return ha;
}

// Agrupa trabajos en ciclos propuestos.
// trabajos: [{id, lote_id, tipo_labor, cultivo, campania, fecha, hectareas, rendimiento, cantidad_rollos}]
// lotes: [{id, campo, lote, hectareas}]
// existentes: ciclos ya guardados en DB [{lote_id, cultivo(normalizado), campania}]
// Devuelve: { ciclosPropuestos, sinCiclo, avisos }
function mgAgruparCiclos(trabajos, lotes, existentes) {
  const loteMap = Object.fromEntries((lotes || []).map(l => [l.id, l]));
  const lotesActivos = new Set(Object.keys(loteMap));
  const existentesSet = new Set(
    (existentes || []).map(c => `${c.lote_id}|${mgNormalizarCampania(c.campania)}|${mgNormalizarCultivo(c.cultivo)}`)
  );

  // Separar trabajos con y sin ciclo posible
  const conDatos = [];
  const sinCiclo = [];

  (trabajos || []).forEach(t => {
    if (!t.lote_id || !lotesActivos.has(t.lote_id)) return;
    if (!t.campania || !t.cultivo) { sinCiclo.push(t); return; }
    conDatos.push(t);
  });

  // Agrupar por lote + campaña + cultivo normalizado
  const grupos = {};
  conDatos.forEach(t => {
    const cultNorm = mgNormalizarCultivo(t.cultivo);
    const campNorm = mgNormalizarCampania(t.campania);
    const key = `${t.lote_id}|${campNorm}|${cultNorm}`;
    if (!grupos[key]) grupos[key] = { lote_id: t.lote_id, campania: campNorm, cultivo: cultNorm, trabajos: [] };
    grupos[key].trabajos.push(t);
  });

  const ciclosPropuestos = [];
  const llavesPlurianual = new Set();
  const avisos = [];

  // Plurianuales: alfalfa y pasturas permanentes → un solo ciclo por lote+cultivo
  const porLoteCultivo = {};
  Object.values(grupos).forEach(g => {
    if (!mgEsPluranual(g.cultivo)) return;
    const k = `${g.lote_id}|${g.cultivo}`;
    if (!porLoteCultivo[k]) porLoteCultivo[k] = [];
    porLoteCultivo[k].push(g);
  });

  Object.values(porLoteCultivo).forEach(lista => {
    lista.sort((a, b) => a.campania.localeCompare(b.campania));
    const campImplantacion = lista[0].campania;
    const todosTrabajos = lista.flatMap(g => g.trabajos);
    const fechaSiembra = todosTrabajos.find(t => t.tipo_labor === 'siembra')?.fecha
      || todosTrabajos.map(t => t.fecha).filter(Boolean).sort()[0]
      || null;
    const esPermanente = mgEsPasturaPermanente(lista[0].cultivo);
    const lote = loteMap[lista[0].lote_id];
    const haLote = lote ? lote.hectareas : null;
    // Para plurianual: tomar trabajos de implantación (campaña de siembra)
    const trabsImpl = lista[0].trabajos;
    const ha = _mgHaDeTrabCrebajos(trabsImpl, haLote);

    // No duplicar si ya existe un ciclo con la campaña de implantación
    const keyExist = `${lista[0].lote_id}|${campImplantacion}|${lista[0].cultivo}`;
    if (!existentesSet.has(keyExist)) {
      ciclosPropuestos.push({
        lote_id:               lista[0].lote_id,
        cultivo:               lista[0].cultivo,
        campania:              campImplantacion,
        campania_implantacion: campImplantacion,
        plurianual:            true,
        vida_util_campanias:   esPermanente ? null : 4,
        uso:                   esPermanente ? 'pastoreo' : 'mixto',
        hectareas:             ha,
        hectareas_ganaderia:   esPermanente ? ha : 0,
        fecha_inicio:          fechaSiembra,
        fecha_fin:             null,
        estado:                'abierto',
        _campanias:            lista.map(g => g.campania),
        _trabajos:             todosTrabajos,
        _lote:                 lote,
        _ha_lote:              haLote,
      });
    }

    lista.forEach(g => {
      llavesPlurianual.add(`${g.lote_id}|${g.campania}|${g.cultivo}`);
    });
  });

  // Anuales
  Object.entries(grupos).forEach(([key, g]) => {
    if (llavesPlurianual.has(key)) return;
    if (existentesSet.has(key)) return; // ya existe
    const lote = loteMap[g.lote_id];
    const haLote = lote ? lote.hectareas : null;
    const ha = _mgHaDeTrabCrebajos(g.trabajos, haLote);
    const fechasSiembra = g.trabajos.filter(t => t.tipo_labor === 'siembra').map(t => t.fecha).filter(Boolean).sort();
    const fechasCosecha = g.trabajos.filter(t => t.tipo_labor === 'cosecha').map(t => t.fecha).filter(Boolean).sort();
    ciclosPropuestos.push({
      lote_id:             g.lote_id,
      cultivo:             g.cultivo,
      campania:            g.campania,
      plurianual:          false,
      vida_util_campanias: null,
      uso:                 'agricola',
      hectareas:           ha,
      hectareas_ganaderia: 0,
      fecha_inicio:        fechasSiembra[0] || g.trabajos.map(t => t.fecha).filter(Boolean).sort()[0] || null,
      fecha_fin:           fechasCosecha[fechasCosecha.length - 1] || null,
      estado:              fechasCosecha.length ? 'cerrado' : 'abierto',
      _trabajos:           g.trabajos,
      _lote:               lote,
      _ha_lote:            haLote,
    });
  });

  // Detectar si ciclos del mismo lote se superponen en fechas Y la suma de ha supera el lote
  // Dos ciclos se superponen si sus intervalos [fecha_inicio, fecha_fin] se cruzan.
  // Si fecha_fin es null, se usa hoy como extremo abierto.
  const hoyStr = new Date().toISOString().slice(0, 10);

  // Agrupar ciclos por lote (sin filtrar por campaña: dos cultivos del mismo lote)
  const ciclosPorLote = {};
  ciclosPropuestos.forEach(c => {
    if (!ciclosPorLote[c.lote_id]) ciclosPorLote[c.lote_id] = [];
    ciclosPorLote[c.lote_id].push(c);
  });

  ciclosPropuestos.forEach(c => {
    const haLote = c._ha_lote;
    if (!haLote) return;
    const ini1 = c.fecha_inicio || '1900-01-01';
    const fin1 = c.fecha_fin    || hoyStr;

    // Buscar otros ciclos del mismo lote que se superpongan
    const solapados = (ciclosPorLote[c.lote_id] || []).filter(o => {
      if (o === c) return false;
      const ini2 = o.fecha_inicio || '1900-01-01';
      const fin2 = o.fecha_fin    || hoyStr;
      // Se superponen si ini1 <= fin2 AND ini2 <= fin1
      return ini1 <= fin2 && ini2 <= fin1;
    });

    if (!solapados.length) return; // sin superposición → sin aviso

    // Calcular suma de ha del grupo solapado (c + solapados)
    const grupo = [c, ...solapados];
    const sumaHa = grupo.reduce((s, o) => s + (o.hectareas || 0), 0);
    // Evitar duplicar el aviso (lo marca solo el primero del grupo, por orden de índice)
    const primerIdx = ciclosPropuestos.indexOf(grupo.slice().sort((a, b) => (a.fecha_inicio||'') < (b.fecha_inicio||'') ? -1 : 1)[0]);
    if (ciclosPropuestos.indexOf(c) !== primerIdx) return;

    if (sumaHa > haLote + 0.01) {
      grupo.forEach(o => { o._aviso_ha = true; });
      const lote = c._lote || {};
      avisos.push(`${lote.campo || '?'} Lote ${lote.lote || '?'}: suma de ha de ciclos superpuestos (${fmtNumPuro(sumaHa)}) supera las ha del lote (${fmtNumPuro(haLote)})`);
    }
  });

  return { ciclosPropuestos, sinCiclo, avisos };
}

// Formatea número sin dependencias externas (usado internamente)
function fmtNumPuro(n) { return n != null ? String(Math.round(n * 10) / 10) : ''; }

// ── Precio ponderado de granos ────────────────────────────────────────────────

// liquidaciones: [{grano, campania, kg, precio_tt, subtotal, comision_civa, flete_puerto_civa}]
// precio_tt es $/tn; subtotal es el importe bruto de la liquidación
function mgPrecioGranoPonderado(liquidaciones, grano, campania) {
  const campNorm = mgNormalizarCampania(campania);
  const filas = (liquidaciones || []).filter(l =>
    mgNormalizarCultivo(l.grano) === mgNormalizarCultivo(grano) &&
    mgNormalizarCampania(l.campania) === campNorm &&
    l.kg > 0
  );
  if (!filas.length) return null;
  const totalKg  = filas.reduce((s, l) => s + (l.kg || 0), 0);
  const totalArs = filas.reduce((s, l) => s + (l.subtotal || (l.kg * (l.precio_tt || 0) / 1000) || 0), 0);
  return totalKg > 0 ? totalArs / totalKg : null; // $/kg
}

// ── Distribución vendido / sin vender ────────────────────────────────────────

// Devuelve { kgVendidos, kgSinVender, precioRealKg }
function mgDistribuirGrano(kgCosecha, liquidaciones, grano, campania) {
  const campNorm = mgNormalizarCampania(campania);
  const filas = (liquidaciones || []).filter(l =>
    mgNormalizarCultivo(l.grano) === mgNormalizarCultivo(grano) &&
    mgNormalizarCampania(l.campania) === campNorm
  );
  const kgLiquidados = filas.reduce((s, l) => s + (l.kg || 0), 0);
  const kgCosechaTotal = kgCosecha || 0;
  const proporcion = kgCosechaTotal > 0 ? Math.min(1, kgLiquidados / kgCosechaTotal) : 0;
  const kgVendidos = Math.round(kgCosechaTotal * proporcion);
  return {
    kgVendidos,
    kgSinVender: kgCosechaTotal - kgVendidos,
    precioRealKg: mgPrecioGranoPonderado(liquidaciones, grano, campania),
  };
}

// ── Moneda ────────────────────────────────────────────────────────────────────

// Convierte ARS a USD con un TC. Si no hay TC, devuelve null y marca tc_estimado.
function mgArsAUsd(montoArs, tcUsd) {
  if (montoArs == null || !tcUsd || tcUsd <= 0) return null;
  return montoArs / tcUsd;
}

// Construye montos en ambas monedas para una línea.
// tcLinea: TC del momento del dato (preferido). tcRef: TC de referencia del margen (fallback).
function mgMontosLinea(montoArs, tcLinea, tcRef) {
  const tc = tcLinea || tcRef || null;
  const montoUsd = tc ? montoArs / tc : null;
  return {
    monto_ars: montoArs,
    monto_usd: montoUsd,
    monto_ars_calc: montoArs,
    monto_usd_calc: montoUsd,
    tc_estimado: !tcLinea && !!tcRef,
  };
}

// ── Costo real de labor propia ────────────────────────────────────────────────
// Hoy siempre devuelve null (Fase C: conectar a trabajos_agricolas.extras vía origen_id).
function mgCostoRealLabor(_trabajo) {
  return null;
}

// ── Prorrateo de implantación de alfalfa ─────────────────────────────────────

function mgImplantacionPorCampania(costoTotal, vidaUtilCampanias) {
  if (!vidaUtilCampanias || vidaUtilCampanias <= 0) return 0;
  return costoTotal / vidaUtilCampanias;
}

function mgRedistribuirImplantacion(costoTotal, campaniasCursadas) {
  if (!campaniasCursadas || campaniasCursadas <= 0) return 0;
  return costoTotal / campaniasCursadas;
}

// ── Plurianual: trabajos e implantación por campaña ───────────────────────────

// Tipos de labor que son mantenimiento (no implantación) aunque estén en la campaña de siembra.
const _MG_TIPOS_MANTENIMIENTO = new Set([
  'corte', 'rastrillado', 'enrollado', 'recoleccion_rollos', 'picado',
]);

// Tipos cuya tarifa es $/rollo (no $/ha). La base mínima es 'enrollado'.
// tarifa_ha del trabajo se interpreta como $/rollo para estos tipos.
const MG_TIPOS_POR_ROLLO = new Set(['enrollado']);

// Filtra trabajos de implantación: los de campania_implantacion cuyo tipo_labor
// NO sea de mantenimiento.
function mgTrabajosImplantacion(trabajos, campania_implantacion) {
  if (!trabajos || !campania_implantacion) return [];
  return trabajos.filter(t =>
    mgNormalizarCampania(t.campania) === mgNormalizarCampania(campania_implantacion) &&
    !_MG_TIPOS_MANTENIMIENTO.has(t.tipo_labor)
  );
}

// Calcula el costo total de los trabajos de implantación (labores + insumos + contratistas).
// trabajosImpl: resultado de mgTrabajosImplantacion
// tarifas: array tarifas_trabajos [{tipo, tarifa_ha}]
// ha: hectáreas del ciclo
// tcUsd: tipo de cambio (puede ser null)
// Devuelve { costoTotal, lineas, incompleto }
function mgCostoTotalImplantacion(trabajosImpl, tarifas, ha, tcUsd) {
  if (!trabajosImpl || !trabajosImpl.length) return { costoTotal: 0, lineas: [], incompleto: false };
  // Reusar mgCalcularLineasCiclo sobre solo esos trabajos (sin alquiler, sin liquidaciones)
  const lineasImpl = mgCalcularLineasCiclo(
    { cultivo: '_impl_', campania: '_impl_' },
    trabajosImpl,
    [],   // sin liquidaciones
    tarifas,
    { ha, tcUsd, modoAlquiler: 'manual' }   // sin alquiler automático
  );
  let costoTotal = 0;
  let incompleto = false;
  lineasImpl.forEach(l => {
    if (l.tipo === 'costo') {
      if (l.monto_ars == null) incompleto = true;
      else costoTotal += l.monto_ars;
    }
  });
  return { costoTotal, lineas: lineasImpl, incompleto };
}

// Devuelve el costo de implantación a cargar en una campaña dada (ARS).
// campania: la campaña de la fila del margen.
// campania_implantacion: desde dónde arranca el ciclo.
// vida_util_campanias: cuántas campañas cubre (null = permanente → 0).
// costoTotalImpl: costo total calculado (o implantacion_manual_ars si no hay trabajos).
// implantacion_manual_ars: valor manual (alternativo si no hay trabajos registrados).
// antesde2627: si la implantación es anterior a 26/27 y no hay trabajos → no prorrateamos.
// Devuelve { cuota, totalImpl, vidaUtil, aviso, sinLinea }
function mgCostoImplantacionPorCampania(opts) {
  const {
    campania, campania_implantacion, vida_util_campanias,
    costoTotalImpl, implantacion_manual_ars,
    antesde2627,
  } = opts || {};

  // Pasturas permanentes: nunca implantación
  if (!vida_util_campanias) return { cuota: 0, totalImpl: 0, vidaUtil: null, sinLinea: true };

  // Sin campaña de implantación definida: sin línea
  if (!campania_implantacion) return { cuota: 0, totalImpl: 0, vidaUtil: vida_util_campanias, sinLinea: true };

  function campAnioInicio(c) {
    const p = (c || '').split('/');
    const y = parseInt(p[0], 10);
    return y < 100 ? (y >= 50 ? 1900 + y : 2000 + y) : y;
  }

  const anioImpl  = campAnioInicio(campania_implantacion);
  const anioCamp  = campAnioInicio(campania);
  const anioFin   = anioImpl + vida_util_campanias - 1;

  // Campaña fuera del rango de vida útil
  if (anioCamp < anioImpl || anioCamp > anioFin) {
    return { cuota: 0, totalImpl: 0, vidaUtil: vida_util_campanias, sinLinea: true };
  }

  // Implantación anterior a 26/27 sin costo registrado ni manual
  const totalImpl = (costoTotalImpl || 0) + (implantacion_manual_ars || 0);
  if (antesde2627 && totalImpl === 0) {
    return { cuota: 0, totalImpl: 0, vidaUtil: vida_util_campanias, sinLinea: false,
             aviso: 'Implantación anterior a 26/27, no registrada' };
  }

  const cuota = totalImpl / vida_util_campanias;
  return { cuota, totalImpl, vidaUtil: vida_util_campanias, sinLinea: false };
}

// Genera la línea de implantación para agregar a las lineas de un ciclo plurianual.
// Devuelve null si no corresponde línea (sinLinea=true).
// lineasImpl: líneas de los trabajos de implantación (para el detalle del concepto).
function mgLineaImplantacion(opts) {
  const { campania, campania_implantacion, vida_util_campanias,
          costoTotalImpl, implantacion_manual_ars, antesde2627, tcUsd } = opts || {};

  const r = mgCostoImplantacionPorCampania({
    campania, campania_implantacion, vida_util_campanias,
    costoTotalImpl, implantacion_manual_ars, antesde2627,
  });

  if (r.sinLinea) return null;

  if (r.aviso) {
    // Aviso gris, no marca Incompleto
    return {
      id_ref: 'implantacion_aviso', origen: 'calculado', tipo: 'costo', rubro: 'implantacion',
      concepto: r.aviso,
      cantidad: null, unidad: null, precio_unitario: null,
      monto_ars: 0, monto_usd: 0,
      es_estimado: false, ajustada: false, excluida: false,
      nota: null, _aviso_implicito: true,
    };
  }

  const nota = r.totalImpl > 0
    ? `de $${Math.round(r.totalImpl).toLocaleString('es-AR')} total de implantación, repartido en ${r.vidaUtil} campañas`
    : null;

  return {
    id_ref: 'implantacion', origen: 'calculado', tipo: 'costo', rubro: 'implantacion',
    concepto: `Implantación (1/${r.vidaUtil})`,
    cantidad: 1, unidad: 'cuota', precio_unitario: r.cuota,
    ...mgMontosLinea(r.cuota, null, tcUsd),
    es_estimado: false, ajustada: false, excluida: false,
    nota,
  };
}

// ── Rollos (C2-2) ─────────────────────────────────────────────────────────────

// hechos: array de trabajos de un ciclo/campaña → [{fecha, cantidad}] con tipo enrollado
function mgRollosHechos(trabajosCiclo) {
  return (trabajosCiclo || [])
    .filter(t => t.tipo_labor === 'enrollado' && (t.cantidad_rollos || 0) > 0)
    .map(t => ({ fecha: t.fecha, cantidad: t.cantidad_rollos, id: t.id }));
}

// Genera líneas de ingreso para rollos.
// opts: { hechosArr, ventas, precioRefUsd, tcUsd }
//   hechosArr: resultado de mgRollosHechos
//   ventas: filas de margen_rollos (cantidad, precio, moneda, comprador, nota)
//   precioRefUsd: precio de referencia para consumo propio (puede ser null)
//   tcUsd: tipo de cambio ARS/USD
function mgLineasRollos(opts) {
  const { hechosArr, ventas, precioRefUsd, tcUsd } = opts || {};
  const totalHechos   = (hechosArr || []).reduce((s, h) => s + (h.cantidad || 0), 0);
  const ventasArr     = (ventas || []).filter(v => (v.cantidad || 0) > 0);
  const totalVendidos = ventasArr.reduce((s, v) => s + (v.cantidad || 0), 0);
  const totalConsumo  = Math.max(0, totalHechos - totalVendidos);

  const lineas = [];

  if (totalVendidos > 0) {
    // Separar ventas con precio de las que no tienen precio
    const ventasConPrecio    = ventasArr.filter(v => v.precio != null && v.precio > 0);
    const ventasSinPrecio    = ventasArr.filter(v => v.precio == null || v.precio <= 0);
    const cantConPrecio      = ventasConPrecio.reduce((s, v) => s + (v.cantidad || 0), 0);
    const cantSinPrecio      = ventasSinPrecio.reduce((s, v) => s + (v.cantidad || 0), 0);

    if (cantConPrecio > 0) {
      let montoUsdTotal = 0;
      for (const v of ventasConPrecio) {
        const montoVenta = v.precio * (v.cantidad || 0);
        montoUsdTotal += v.moneda === 'USD'
          ? montoVenta
          : (tcUsd ? montoVenta / tcUsd : 0);
      }
      const montoArsTotal = tcUsd ? montoUsdTotal * tcUsd : null;
      const precioUnitArs = montoArsTotal != null ? montoArsTotal / cantConPrecio : null;
      lineas.push({
        id_ref: 'rollos_vendidos',
        tipo: 'ingreso', rubro: 'rollos_vendidos',
        concepto: cantSinPrecio > 0
          ? `Rollos vendidos con precio (${cantConPrecio})`
          : `Rollos vendidos (${cantConPrecio})`,
        cantidad: cantConPrecio, unidad: 'rollos',
        precio_unitario: precioUnitArs,
        monto_ars: montoArsTotal, monto_usd: montoUsdTotal || null,
        origen: 'calculado', es_estimado: false, ajustada: false, excluida: false,
        nota: null,
      });
    }

    if (cantSinPrecio > 0) {
      lineas.push({
        id_ref: 'rollos_vendidos_sin_precio',
        tipo: 'ingreso', rubro: 'rollos_vendidos',
        concepto: `Rollos vendidos sin precio (${cantSinPrecio})`,
        cantidad: cantSinPrecio, unidad: 'rollos',
        precio_unitario: null, monto_ars: null, monto_usd: null,
        origen: 'calculado', es_estimado: false, ajustada: false, excluida: false,
        nota: 'Falta el precio de la venta',
        faltante: true,
      });
    }
  }

  if (totalConsumo > 0) {
    if (!precioRefUsd) {
      lineas.push({
        id_ref: 'rollos_consumo',
        tipo: 'ingreso', rubro: 'rollos_consumo',
        concepto: `Rollos consumo propio (${totalConsumo})`,
        cantidad: totalConsumo, unidad: 'rollos',
        precio_unitario: null, monto_ars: null, monto_usd: null,
        origen: 'calculado', es_estimado: false, ajustada: false, excluida: false,
        nota: 'Falta precio de referencia',
        faltante: true,
      });
    } else {
      const montoUsd = totalConsumo * precioRefUsd;
      const montoArs = tcUsd ? montoUsd * tcUsd : null;
      lineas.push({
        id_ref: 'rollos_consumo',
        tipo: 'ingreso', rubro: 'rollos_consumo',
        concepto: `Rollos consumo propio (${totalConsumo})`,
        cantidad: totalConsumo, unidad: 'rollos',
        precio_unitario: tcUsd ? precioRefUsd * tcUsd : null,
        monto_ars: montoArs, monto_usd: montoUsd,
        origen: 'calculado', es_estimado: true, ajustada: false, excluida: false,
        nota: 'Precio de referencia',
      });
    }
  }

  // Aviso visible (gris/ámbar, _aviso_implicito, no suma, no Incompleto)
  if (totalVendidos > totalHechos && totalHechos > 0) {
    lineas.push({
      id_ref: 'rollos_aviso_exceso',
      tipo: 'ingreso', rubro: 'rollos_vendidos',
      concepto: `⚠ Vendidos (${totalVendidos}) > hechos (${totalHechos}) — revisá la cantidad o la campaña`,
      monto_ars: 0, monto_usd: null,
      origen: 'calculado', es_estimado: false, ajustada: false, excluida: false,
      _aviso_implicito: true, nota: null,
    });
  } else if (totalVendidos > 0 && totalHechos === 0) {
    lineas.push({
      id_ref: 'rollos_aviso_sin_hechos',
      tipo: 'ingreso', rubro: 'rollos_vendidos',
      concepto: `⚠ Rollos vendidos (${totalVendidos}) sin enrollado registrado en esta campaña`,
      monto_ars: 0, monto_usd: null,
      origen: 'calculado', es_estimado: false, ajustada: false, excluida: false,
      _aviso_implicito: true, nota: null,
    });
  }

  return lineas;
}

// ── Helpers de ciclo vivo ─────────────────────────────────────────────────────

// Devuelve true si el ciclo está vivo en campN.
// Para anuales: su campania == campN.
// Para plurianuales: comenzó en o antes de campN y no tiene fecha_fin anterior al inicio de campN.
function mgCicloVivoEnCampania(ciclo, campN) {
  if (!ciclo) return false;
  const campNorm = mgNormalizarCampania(campN);
  if (!ciclo.plurianual) return mgNormalizarCampania(ciclo.campania) === campNorm;
  const inicioCiclo = mgNormalizarCampania(ciclo.campania_implantacion || ciclo.campania);
  if (inicioCiclo > campNorm) return false;
  if (ciclo.fecha_fin) {
    const iniCamp = mgInicioTemporada(campNorm);
    if (iniCamp && ciclo.fecha_fin < iniCamp) return false;
  }
  return true;
}

// Último promedio cargado de la serie del contrato (novillo y soja no se mezclan).
function mgUltimoIndice(indices, contrato) {
  const serie = (contrato && contrato.serie_indice) || 'novillo_mag';
  return (indices || []).filter(i => (i.serie || 'novillo_mag') === serie)
    .sort((a, b) => (b.mes || '').localeCompare(a.mes || ''))[0]?.promedio ?? null;
}

// ── Pastaje (C2-2) ────────────────────────────────────────────────────────────

// Genera línea de ingreso de pastaje desde un contrato cobra.
// opts: { contrato, cuotas, campania, haLote, haTotalVinculada, indices, tcUsd }
//   contrato:          fila de alquiler_contratos (sentido='cobra')
//   cuotas:            filas de alquiler_cuotas del contrato
//   campania:          campaña normalizada
//   haLote:            ha del ciclo actual (para prorratear)
//   haTotalVinculada:  suma de has de TODOS los ciclos vinculados al contrato en esta campaña
//                      Si null, se usa haLote como 100% (sin prorrateo)
//   indices:           filas de alquiler_indices (mes, promedio) para estimar cuotas sin total
//   tcUsd:             TC ARS/USD
function mgLineaPastaje(opts) {
  const { contrato, cuotas, campania, haLote, haTotalVinculada, haContrato, indices, tcUsd } = opts || {};
  if (!contrato || !cuotas) return null;
  const campN = mgNormalizarCampania(campania);

  // Cuotas de esta campaña (con o sin total — las sin total se estiman)
  const cuotasCamp = cuotas.filter(q => mgNormalizarCampania(q.campania) === campN);
  if (!cuotasCamp.length) return null;

  // Último índice disponible (de la serie del contrato) para estimar cuotas sin total
  const ultimoIndice = mgUltimoIndice(indices, contrato);

  let totalArs = 0;
  let esEstimado = false;
  let hayInestimable = false;
  for (const q of cuotasCamp) {
    if (q.total != null && q.total > 0) {
      totalArs += q.total;
    } else if (ultimoIndice && q.kg) {
      totalArs += q.kg * ultimoIndice;
      esEstimado = true;
    } else {
      hayInestimable = true;
    }
  }

  // Prorrateo: denominar por haContrato (campo del contrato) cuando está disponible;
  // usar haTotalVinculada (suma de lotes vinculados) solo como respaldo.
  // Esto evita que un único lote vinculado reciba el 100% de un contrato multi-lote.
  const haTotal = (haContrato != null && haContrato > 0)
    ? haContrato
    : (haTotalVinculada != null && haTotalVinculada > 0 ? haTotalVinculada : (haLote || 1));
  const pct = haLote != null ? Math.min(1, haLote / haTotal) : 1;

  if (totalArs > 0) {
    const montoArs = totalArs * pct;
    const totalUsd = tcUsd ? montoArs / tcUsd : null;
    const notas = [];
    if (esEstimado) notas.push('cuotas estimadas con último índice');
    if (hayInestimable) notas.push('hay cuotas sin monto estimable');
    return {
      id_ref: `pastaje_${contrato.id}`,
      tipo: 'ingreso', rubro: 'pastaje',
      concepto: contrato.nombre ? `Pastaje — ${contrato.nombre}` : 'Pastaje',
      cantidad: null, unidad: null, precio_unitario: null,
      monto_ars: montoArs, monto_usd: totalUsd,
      origen: 'calculado', es_estimado: esEstimado, ajustada: false, excluida: false,
      nota: notas.length ? notas.join('; ') : null,
    };
  }

  if (hayInestimable) {
    // Hay cuotas pero sin total y sin kg para estimar → aviso
    return {
      id_ref: `pastaje_${contrato.id}`,
      tipo: 'ingreso', rubro: 'pastaje',
      concepto: contrato.nombre ? `Pastaje — ${contrato.nombre}` : 'Pastaje',
      cantidad: null, unidad: null, precio_unitario: null,
      monto_ars: null, monto_usd: null,
      origen: 'calculado', es_estimado: false, ajustada: false, excluida: false,
      nota: 'Cuotas sin monto ni kg',
      faltante: true,
    };
  }

  return null;
}

// ── Carne producida ───────────────────────────────────────────────────────────
// Genera línea de ingreso de carne para un ciclo en una campaña.
// opts: { registros, campania, haGanaderia, precioKg, tcUsd }
//   registros:    filas de margen_carne filtradas para este ciclo y campaña
//   precioKg:     { precio, unidad } de margen_precios (producto='carne', tipo='referencia')
//                 unidad puede ser 'usd_kg_vivo' o 'ars_kg_vivo'
//   haGanaderia:  ha ganaderas del ciclo (para mostrar kg/ha)
//   tcUsd:        TC ARS/USD
function mgLineaCarne(opts) {
  const { registros, campania, haGanaderia, precioKg, tcUsd } = opts || {};
  const registrosArr = registros || [];
  const campN = mgNormalizarCampania(campania);

  const kgTotal = registrosArr
    .filter(r => mgNormalizarCampania(r.campania) === campN)
    .reduce((s, r) => s + (r.kg_producidos || 0), 0);

  if (!kgTotal) return null;

  if (!precioKg || precioKg.precio == null) {
    return {
      id_ref: 'carne_sin_precio',
      tipo: 'ingreso', rubro: 'carne_producida',
      concepto: `Carne producida — ${kgTotal.toLocaleString('es-AR')} kg (falta precio del kilo vivo)`,
      cantidad: kgTotal, unidad: 'kg',
      monto_ars: null, monto_usd: null,
      origen: 'calculado', es_estimado: false, ajustada: false, excluida: false,
      faltante: true,
      nota: haGanaderia ? `${(kgTotal / haGanaderia).toFixed(1)} kg/ha ganadera` : null,
    };
  }

  const esUsd = (precioKg.unidad || '').toLowerCase().includes('usd');
  let montoArs = null, montoUsd = null;
  if (esUsd) {
    montoUsd = kgTotal * precioKg.precio;
    montoArs = tcUsd ? montoUsd * tcUsd : null;
  } else {
    montoArs = kgTotal * precioKg.precio;
    montoUsd = tcUsd ? montoArs / tcUsd : null;
  }

  return {
    id_ref: 'carne_producida',
    tipo: 'ingreso', rubro: 'carne_producida',
    concepto: `Carne producida — ${kgTotal.toLocaleString('es-AR')} kg × ${esUsd ? 'US$' : '$'}${precioKg.precio}/kg`,
    cantidad: kgTotal, unidad: 'kg',
    precio_unitario: precioKg.precio,
    monto_ars: montoArs, monto_usd: montoUsd,
    origen: 'calculado', es_estimado: false, ajustada: false, excluida: false,
    nota: haGanaderia && kgTotal ? `${(kgTotal / haGanaderia).toFixed(1)} kg/ha ganadera` : null,
  };
}

// Descompone las líneas de ingreso en tres aportes:
//   agricola: granos + rollos_vendidos + rollos_consumo
//   ganadero: carne_producida
//   otros:    pastaje y cualquier otro ingreso
// Devuelve { agricola, ganadero, otros } en ARS (sum de monto_ars con valor)
function mgAportesMargen(lineas) {
  const activas = (lineas || []).filter(l => l.tipo === 'ingreso' && !l.excluida && !l._aviso_implicito && l.monto_ars != null);
  const RUBROS_AGRICOLA = ['granos', 'rollos_vendidos', 'rollos_consumo'];
  const RUBROS_GANADERO = ['carne_producida'];
  const agricola = activas.filter(l => RUBROS_AGRICOLA.includes((l.rubro||'').toLowerCase())).reduce((s,l) => s + l.monto_ars, 0);
  const ganadero = activas.filter(l => RUBROS_GANADERO.includes((l.rubro||'').toLowerCase())).reduce((s,l) => s + l.monto_ars, 0);
  const otros    = activas.filter(l => !RUBROS_AGRICOLA.includes((l.rubro||'').toLowerCase()) && !RUBROS_GANADERO.includes((l.rubro||'').toLowerCase())).reduce((s,l) => s + l.monto_ars, 0);
  return { agricola, ganadero, otros };
}

// ── Margen bruto ──────────────────────────────────────────────────────────────

// Calcula el margen a partir de las líneas.
// lineas: [{ tipo, monto_ars, excluida }]
function mgCalcularMargen(lineas, hectareas) {
  let ingreso = 0, costo = 0, incompleto = false;
  (lineas || []).forEach(l => {
    if (l.excluida || l._aviso_implicito) return;
    if (l.monto_ars == null) { incompleto = true; return; }
    if (l.tipo === 'ingreso') ingreso += l.monto_ars;
    if (l.tipo === 'costo')  costo  += l.monto_ars;
  });
  const margen = ingreso - costo;
  const margenHa = hectareas > 0 ? margen / hectareas : null;
  return { ingreso, costo, margen, margenHa, incompleto };
}

// ── Rendimiento de indiferencia y costo de producción ────────────────────────
// Mismo criterio de líneas que mgCalcularMargen. No cambia ningún número del margen.
// precioEstimadoKg: solo para ciclos sin cosecha, que todavía no tienen líneas de granos.
// Devuelve null si no corresponde mostrarlo (plurianual, ganadero o sin granos).
function mgIndiferencia({ lineas, ha, kgCosecha, ciclo, precioEstimadoKg }) {
  if (ciclo && (ciclo.plurianual || ciclo.uso === 'pastoreo' ||
      mgEsAlfalfa(ciclo.cultivo) || mgEsPasturaPermanente(ciclo.cultivo))) return null;

  let costoTotal = 0, comercializacion = 0, vCom = 0, montoGranos = 0, kgGranos = 0;
  let hayGranos = false, estimado = false, incompleto = false;
  (lineas || []).forEach(l => {
    if (l.excluida || l._aviso_implicito) return;
    const esGrano = l.tipo === 'ingreso' && l.rubro === 'granos';
    if (esGrano) { hayGranos = true; if (l.es_estimado) estimado = true; }
    if (l.monto_ars == null) { if (l.tipo === 'costo') incompleto = true; return; }
    if (esGrano && l.cantidad > 0) { montoGranos += l.monto_ars; kgGranos += l.cantidad; }
    if (l.tipo !== 'costo') return;
    costoTotal += l.monto_ars;
    // Comisión y flete repiten los mismos kg vendidos: se suman los costos por kg de cada línea.
    if (l.rubro === 'comercializacion' && l.cantidad > 0) {
      comercializacion += l.monto_ars;
      vCom += l.monto_ars / l.cantidad;
    }
  });

  let precioKg = kgGranos > 0 ? montoGranos / kgGranos : null;
  if (!hayGranos) {
    if (kgCosecha > 0 || !(precioEstimadoKg > 0)) return null;
    precioKg = precioEstimadoKg;
    estimado = true;
  }

  const margenKg = precioKg != null ? precioKg - vCom : null;
  const rindeIndiferencia = ha > 0 && margenKg > 0 && costoTotal > 0
    ? (costoTotal - comercializacion) / ha / margenKg : null;
  const rindeObtenido = ha > 0 && kgCosecha > 0 ? kgCosecha / ha : null;
  const costoKg = kgCosecha > 0 ? costoTotal / kgCosecha : null;
  return {
    costoTotal, precioKg, rindeIndiferencia, rindeObtenido,
    colchon: rindeObtenido != null && rindeIndiferencia > 0 ? rindeObtenido / rindeIndiferencia - 1 : null,
    costoKg,
    costoQq: costoKg != null ? costoKg * 100 : null,
    costoTn: costoKg != null ? costoKg * 1000 : null,
    estimado, incompleto,
  };
}

// ── Precio de grano: estimado de la campaña o, si no hay, último de mercado ──
const MG_GRANOS_MERCADO = ['soja', 'maiz', 'trigo', 'girasol'];

// preciosMercado: filas de la tabla `precios`. Manda la última por fecha; si no está en $/tn no sirve.
function mgPrecioMercadoGrano(preciosMercado, cultivo) {
  const grano = mgNormalizarCultivo(cultivo);
  if (!MG_GRANOS_MERCADO.includes(grano)) return null;
  const ultimo = (preciosMercado || [])
    .filter(p => mgNormalizarCultivo(p.producto) === grano && Number(p.precio) > 0 && p.fecha)
    .reduce((u, p) => !u || p.fecha > u.fecha
      || (p.fecha === u.fecha && (p.created_at || '') > (u.created_at || '')) ? p : u, null);
  if (!ultimo || String(ultimo.unidad || '').replace(/\s/g, '').toLowerCase() !== '$/tn') return null;
  return { precioKg: Number(ultimo.precio) / 1000, fecha: ultimo.fecha };
}

// El estimado de margen_precios siempre manda, aunque no se pueda convertir por falta de TC.
function mgPrecioGrano(precios, preciosMercado, cultivo, campania, tcUsd) {
  const est = _mgBuscarPrecioEstimado(precios, cultivo, campania, tcUsd);
  if (est) return est;
  const hayEstimado = (precios || []).some(p => p.precio > 0
    && mgNormalizarCultivo(p.producto || p.cultivo || p.grano || '') === mgNormalizarCultivo(cultivo)
    && mgNormalizarCampania(p.campania) === mgNormalizarCampania(campania));
  if (hayEstimado) return null;
  const m = mgPrecioMercadoGrano(preciosMercado, cultivo);
  return m ? { precioKg: m.precioKg, tcEstimado: false, mercadoFecha: m.fecha } : null;
}

// Ciclo cerrado: la línea de grano sin vender sale de lo guardado al cerrar.
// Si después se vendió una parte, se aplica el precio del cierre a los kg que quedan
// (usar el monto entero contaría dos veces lo vendido).
function mgLineaCerrada(calc, guardada) {
  if (!guardada || calc.id_ref !== 'granos_sin_vender') return calc;
  const mismosKg = Math.round(Number(guardada.cantidad)) === Math.round(calc.cantidad);
  const prop = guardada.cantidad > 0 ? calc.cantidad / guardada.cantidad : 0;
  const escalar = v => v == null ? null : mismosKg ? v : v * prop;
  return {
    ...calc,
    monto_ars: escalar(guardada.monto_ars), monto_usd: escalar(guardada.monto_usd),
    precio_unitario: guardada.precio_unitario, es_estimado: guardada.es_estimado,
    tc_estimado: guardada.tc_estimado, nota: guardada.nota, precio_mercado: null,
  };
}

// Como mgIndiferencia, buscando el mismo precio que usan las líneas del margen.
function mgIndiferenciaCiclo({ ciclo, lineas, ha, kgCosecha, precios, preciosMercado, tc }) {
  const est = mgPrecioGrano(precios, preciosMercado, ciclo && ciclo.cultivo, ciclo && ciclo.campania, tc);
  return mgIndiferencia({ lineas, ha, kgCosecha, ciclo, precioEstimadoKg: est ? est.precioKg : null });
}

// Textos compartidos por la ficha, el PDF y el Excel (para que muestren lo mismo).
function mgTextosIndiferencia(ind, { moneda, tc } = {}) {
  if (!ind) return null;
  const n = (v, d = 0) => v.toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const enUsd = moneda === 'USD' && tc > 0;
  const porUnidad = (simbolo, v, dKg, dQq) => ({
    principal: simbolo + ' ' + n(v, dKg) + ' /kg',
    detalle: simbolo + ' ' + n(v * 100, dQq) + ' /qq · ' + simbolo + ' ' + n(v * 1000) + ' /tn',
  });
  let costo = '—', costoDetalle = '', costoAlt = '';
  if (ind.costoKg != null) {
    const ars = porUnidad('$', ind.costoKg, 1, 0);
    const usd = tc > 0 ? porUnidad('US$', ind.costoKg / tc, 3, 2) : null;
    const pri = enUsd ? usd : ars, sec = enUsd ? ars : usd;
    costo = pri.principal;
    costoDetalle = pri.detalle;
    costoAlt = sec ? '~' + sec.principal : '';
  }
  let lote = '';
  if (ind.rindeObtenido != null) {
    const pct = ind.colchon != null ? Math.round(ind.colchon * 100) : null;
    lote = 'Rinde del lote: ' + n(ind.rindeObtenido) + ' kg/ha' + (pct != null ? ' (' + (pct > 0 ? '+' : '') + pct + '%)' : '');
  }
  return {
    rinde: ind.rindeIndiferencia != null ? n(ind.rindeIndiferencia) + ' kg/ha' : '—',
    rindeQq: ind.rindeIndiferencia != null ? n(ind.rindeIndiferencia / 100, 1) + ' qq/ha' : '',
    lote,
    negativo: ind.colchon != null && ind.colchon < 0,
    costo, costoDetalle, costoAlt,
    notaPrecio: ind.estimado ? 'al precio estimado' : '',
    notaCosto: ind.incompleto ? 'con costos incompletos' : '',
  };
}

// ── Motor de cálculo de líneas de margen ─────────────────────────────────────
//
// ciclo: { lote_id, cultivo, campania, hectareas, fecha_inicio, fecha_fin }
// trabajos: lista de trabajos del ciclo (con trabajo_insumos, trabajo_maquinaria, trabajo_contratista)
// liquidaciones: registros de liquidaciones_granos
// Mapa clave interna → label de tarifas_trabajos.tipo (igual que trabajos.js)
const _MTR_TIPO_A_LABEL = {
  movimiento_suelos:   'Labranza',
  rastrillado:         'Rastrillo',
  corte:               'Corte',
  enrollado:           'Enrollado',
  recoleccion_rollos:  'Enrollado',
  picado:              'Picado',
  siembra:             'Siembra',
  pulverizacion:       'Pulverización',
  fertilizacion:       'Fertilización',
  cosecha:             'Cosecha',
  doble_accion:        'Doble acción',
};

// Resuelve la tarifa de referencia para un trabajo de labor propia.
// trabajo: registro de trabajos con trabajo_maquinaria[] (cada item puede tener .maquinaria.nombre)
// tarifas: array de {tipo, tarifa_ha} de tarifas_trabajos
// Devuelve { labelTarifa, tarifaHa, concepto, nota }
function mgResolverTarifaLabor(trabajo, tarifas) {
  const t = trabajo;
  const tipo = t.tipo_labor;
  if (t.tarifa_ha) return { labelTarifa: tipo, tarifaHa: t.tarifa_ha, concepto: null, nota: null };

  const findTar = (...labels) => {
    for (const lbl of labels) {
      const tar = (tarifas || []).find(r => _mgNorm(r.tipo || '') === _mgNorm(lbl));
      if (tar) return { label: lbl, tarifaHa: tar.tarifa_ha };
    }
    return null;
  };

  if (tipo === 'movimiento_suelos') {
    const nomMaq = (t.trabajo_maquinaria || [])
      .map(m => _mgNorm(m.maquinaria ? m.maquinaria.nombre || '' : m.nombre || ''))
      .join(' ');
    let tryLabels, labelConcepto;
    if (nomMaq.includes('cincel')) {
      tryLabels = ['Cincel', 'Doble acción', 'Labranza'];
      labelConcepto = 'Labranza cincel';
    } else {
      tryLabels = ['Doble acción', 'Cincel', 'Labranza'];
      labelConcepto = 'Labranza doble acción';
    }
    const found = findTar(...tryLabels);
    if (found) {
      const notaCincel = nomMaq.includes('cincel') && found.label !== 'Cincel'
        ? `Sin tarifa 'Cincel' — se usó '${found.label}'` : null;
      return { labelTarifa: found.label, tarifaHa: found.tarifaHa, concepto: labelConcepto, nota: notaCincel };
    }
    return { labelTarifa: 'Doble acción', tarifaHa: null, concepto: labelConcepto,
             nota: "Cargá la tarifa 'Doble acción' (o 'Cincel') en Agronomía → Trabajos → Tarifas propias" };
  }

  if (tipo === 'rastrillado') {
    const found = findTar('Rastrillo', 'Doble acción');
    if (found) return { labelTarifa: found.label, tarifaHa: found.tarifaHa, concepto: 'Rastrillado', nota: null };
    return { labelTarifa: 'Rastrillo', tarifaHa: null, concepto: 'Rastrillado',
             nota: "Cargá la tarifa 'Rastrillo' en Agronomía → Trabajos → Tarifas propias" };
  }

  const label = _MTR_TIPO_A_LABEL[tipo] || tipo;
  const found = findTar(label);
  if (found) return { labelTarifa: label, tarifaHa: found.tarifaHa, concepto: null, nota: null };
  return { labelTarifa: label, tarifaHa: null, concepto: null,
           nota: `Cargá la tarifa '${label}' en Agronomía → Trabajos → Tarifas propias` };
}

// precios: registros de margen_precios (tipo='estimado', campania, cultivo, precio_ars_tn o precio_usd_tn)
// tarifas: registros de tarifas_trabajos
// opts: { tcUsd, preciosMercado }  (sin preciosMercado en ciclos cerrados)
//
// Devuelve: { lineas, estado, kgCosecha, sinPrecioEstimado }
//   estado: 'en_curso' | 'con_datos' | 'incompleto'
//   lineas: [{ id_ref, origen, tipo, rubro, concepto, cantidad, unidad,
//              monto_ars, monto_usd, monto_ars_calc, monto_usd_calc,
//              tc_estimado, es_estimado, ajustada, excluida, nota }]

function mgCalcularLineasCiclo(ciclo, trabajos, liquidaciones, precios, tarifas, opts) {
  const tcUsd  = (opts && opts.tcUsd) || null;
  const ha     = ciclo.hectareas || 0;
  const camp   = mgNormalizarCampania(ciclo.campania);
  const cultN  = mgNormalizarCultivo(ciclo.cultivo);
  const lineas = [];
  let sinPrecioEstimado = false;
  let kgVendidosCiclo = 0; // guardado para comercialización

  // ── A) Ingresos de granos ─────────────────────────────────────────────────
  const cosechas = (trabajos || []).filter(t => t.tipo_labor === 'cosecha' && t.rendimiento > 0);
  // rendimiento = kg TOTALES cosechados en ese trabajo (no kg/ha)
  const kgCosecha = cosechas.reduce((s, t) => s + (t.rendimiento || 0), 0);

  if (kgCosecha > 0) {
    // kgTotalCultivo: total cosechado del cultivo+campaña en TODOS los lotes propios.
    // Si no viene en opts, se usa kgCosecha (asume un solo lote → proporción 100 %).
    const kgTotalCultivo = (opts && opts.kgTotalCultivo != null) ? opts.kgTotalCultivo : kgCosecha;
    const { kgVendidos, kgSinVender, precioRealKg } = mgDistribuirGrano(kgTotalCultivo, liquidaciones, ciclo.cultivo, camp);
    // Escalar vendidos/sin vender al peso de ESTE ciclo dentro del total
    const proporcionCiclo = kgTotalCultivo > 0 ? kgCosecha / kgTotalCultivo : 1;
    kgVendidosCiclo = Math.round(kgVendidos * proporcionCiclo);
    const kgSinVenderCiclo = kgCosecha - kgVendidosCiclo;

    if (kgVendidosCiclo > 0 && precioRealKg != null) {
      const montoArs = kgVendidosCiclo * precioRealKg;
      lineas.push({
        id_ref: 'granos_vendidos', origen: 'calculado', tipo: 'ingreso', rubro: 'granos',
        concepto: `${ciclo.cultivo} vendido`, cantidad: kgVendidosCiclo, unidad: 'kg',
        precio_unitario: precioRealKg,
        ...mgMontosLinea(montoArs, null, tcUsd),
        es_estimado: false, ajustada: false, excluida: false, nota: null,
      });
    }

    if (kgSinVenderCiclo > 0) {
      const precEst = mgPrecioGrano(precios, opts && opts.preciosMercado, ciclo.cultivo, camp, tcUsd);
      const mercado = precEst?.mercadoFecha || null;
      const montoArs = precEst != null ? kgSinVenderCiclo * precEst.precioKg : null;
      if (precEst == null) sinPrecioEstimado = true;
      lineas.push({
        id_ref: 'granos_sin_vender', origen: 'calculado', tipo: 'ingreso', rubro: 'granos',
        concepto: `${ciclo.cultivo} sin vender`, cantidad: kgSinVenderCiclo, unidad: 'kg',
        precio_unitario: precEst?.precioKg ?? null,
        ...mgMontosLinea(montoArs, null, tcUsd),
        es_estimado: true, ajustada: false, excluida: false,
        tc_estimado: precEst?.tcEstimado || false,
        precio_mercado: mercado,
        nota: precEst == null ? `Falta precio estimado de ${ciclo.cultivo} ${camp}`
          : mercado ? `precio de mercado del ${mercado.slice(0, 10).split('-').reverse().join('/')} (sin estimado cargado)` : null,
      });
    }
  }

  // ── B) Costos de insumos ──────────────────────────────────────────────────
  const insumosVisto = new Set();
  (trabajos || []).forEach(t => {
    (t.trabajo_insumos || []).forEach(ins => {
      const key = `${t.id}|${ins.insumo}`;
      if (insumosVisto.has(key)) return;
      insumosVisto.add(key);
      const montoArs = ins.costo_total != null ? ins.costo_total : null;
      lineas.push({
        id_ref: `ins_${t.id}_${ins.insumo}`, origen: 'calculado', tipo: 'costo',
        rubro: _mgRubroInsumo(ins.insumo, opts && opts.tablaPrecios, t.tipo_labor),
        concepto: ins.insumo, cantidad: ins.cantidad, unidad: null,
        precio_unitario: null,
        ...mgMontosLinea(montoArs, null, tcUsd),
        es_estimado: false, ajustada: false, excluida: false,
        nota: montoArs == null ? 'Sin precio' : null,
      });
    });
  });

  // ── C) Labores propias (con maquinaria propia, no contratista) ────────────
  const laboresPropias = (trabajos || []).filter(t =>
    (t.trabajo_maquinaria && t.trabajo_maquinaria.length > 0) &&
    !(t.trabajo_contratista && t.trabajo_contratista.length > 0)
  );

  // Agrupar por (tipo_labor, labelTarifa) → una línea por grupo
  const porGrupoLabor = {};
  laboresPropias.forEach(t => {
    const { labelTarifa, tarifaHa, concepto, nota } = mgResolverTarifaLabor(t, tarifas);
    const esPorRollo = MG_TIPOS_POR_ROLLO.has(t.tipo_labor);
    const clave = `${t.tipo_labor}__${labelTarifa}`;
    if (!porGrupoLabor[clave]) {
      porGrupoLabor[clave] = { tipo: t.tipo_labor, labelTarifa, tarifaHa, concepto, nota,
        pasadas: 0, haTotal: 0, rollosTotal: 0, sinRollos: false, esPorRollo };
    }
    porGrupoLabor[clave].pasadas++;
    porGrupoLabor[clave].haTotal += (t.hectareas || ha);
    if (esPorRollo) {
      if ((t.cantidad_rollos || 0) > 0) {
        porGrupoLabor[clave].rollosTotal += t.cantidad_rollos;
      } else {
        porGrupoLabor[clave].sinRollos = true;
      }
    }
    // Si una pasada posterior tiene tarifa directa (tarifa_ha), usarla
    if (t.tarifa_ha && !porGrupoLabor[clave].tarifaHa) porGrupoLabor[clave].tarifaHa = t.tarifa_ha;
  });

  Object.entries(porGrupoLabor).forEach(([clave, g]) => {
    const conceptoBase = g.concepto || (g.tipo.replace(/_/g, ' '));
    if (g.esPorRollo) {
      // Tarifa $/rollo: monto = rollos × tarifa
      if (g.sinRollos || g.rollosTotal === 0) {
        // Sin cantidad de rollos → línea faltante
        lineas.push({
          id_ref: `labor_${clave}`, origen: 'calculado', tipo: 'costo', rubro: 'labores',
          concepto: `${conceptoBase} (${g.pasadas} pasada${g.pasadas > 1 ? 's' : ''})`,
          cantidad: null, unidad: 'rollo', precio_unitario: g.tarifaHa,
          costo_real: null,
          ...mgMontosLinea(null, null, tcUsd),
          es_estimado: false, ajustada: false, excluida: false,
          nota: 'Cargá la cantidad de rollos del enrollado',
        });
      } else {
        const montoArs = g.tarifaHa != null ? g.rollosTotal * g.tarifaHa : null;
        lineas.push({
          id_ref: `labor_${clave}`, origen: 'calculado', tipo: 'costo', rubro: 'labores',
          concepto: `${conceptoBase} (${g.rollosTotal} rollo${g.rollosTotal !== 1 ? 's' : ''})`,
          cantidad: g.rollosTotal, unidad: 'rollo', precio_unitario: g.tarifaHa,
          costo_real: null,
          ...mgMontosLinea(montoArs, null, tcUsd),
          es_estimado: false, ajustada: false, excluida: false,
          nota: montoArs == null ? g.nota : null,
        });
      }
    } else {
      const montoArs = g.tarifaHa != null ? g.haTotal * g.tarifaHa : null;
      lineas.push({
        id_ref: `labor_${clave}`, origen: 'calculado', tipo: 'costo', rubro: 'labores',
        concepto: `${conceptoBase} (${g.pasadas} pasada${g.pasadas > 1 ? 's' : ''})`,
        cantidad: g.haTotal, unidad: 'ha', precio_unitario: g.tarifaHa,
        costo_real: null,
        ...mgMontosLinea(montoArs, null, tcUsd),
        es_estimado: false, ajustada: false, excluida: false,
        nota: montoArs == null ? g.nota : null,
      });
    }
  });

  // ── D) Contratistas ───────────────────────────────────────────────────────
  (trabajos || []).forEach(t => {
    (t.trabajo_contratista || []).forEach(con => {
      const montoArs = con.costo != null ? con.costo : null;
      const nombre = con.partes?.nombre || 'Contratista';
      const esPorRolloC = MG_TIPOS_POR_ROLLO.has(t.tipo_labor);
      const cantC = esPorRolloC ? (t.cantidad_rollos || null) : (t.hectareas || ha);
      const unidC = esPorRolloC ? 'rollo' : 'ha';
      lineas.push({
        id_ref: `contra_${t.id}`, origen: 'calculado', tipo: 'costo', rubro: 'contratistas',
        concepto: `${t.tipo_labor} — ${nombre}`, cantidad: cantC, unidad: unidC,
        precio_unitario: null,
        ...mgMontosLinea(montoArs, null, tcUsd),
        es_estimado: false, ajustada: false, excluida: false, nota: null,
      });
    });
  });

  // ── F) Alquiler (modo automático) ─────────────────────────────────────────
  // opts.alquileresPorCampania: { '25/26': { totalArs, hectareasBase, estimado, origen }, ... }
  // opts.ocupacion: { desde, hasta, sinCicloAnterior }
  // opts.modoAlquiler: 'auto' (default) | 'manual'
  if (opts && opts.alquileresPorCampania && opts.ocupacion && opts.modoAlquiler !== 'manual') {
    const ocup = opts.ocupacion;
    const { total: totalAlquilerCiclo, detalle: detalleAlq } =
      mgCostoAlquilerCiclo(opts.alquileresPorCampania, ocup, ha);

    if (detalleAlq && detalleAlq.length) {
      const notaOcup = ocup.sinCicloAnterior ? '⚠ sin ciclo anterior: revisar' : null;
      detalleAlq.forEach(d => {
        if (d.faltante) {
          // Tramo sin datos de alquiler → línea de error por campaña
          const campoNorm = mgNombreCanonCampo(ciclo.campo || '');
          lineas.push({
            id_ref: `alquiler_faltante_${d.campania}`, origen: 'calculado', tipo: 'costo', rubro: 'alquiler',
            concepto: `Alquiler ${d.campania} (${d.dias} días) — sin datos`,
            cantidad: d.dias, unidad: 'días', precio_unitario: null,
            ...mgMontosLinea(null, null, tcUsd),
            es_estimado: false, ajustada: false, excluida: false,
            nota: `Alquiler de ${campoNorm} no cargado para ${d.campania}. Ver panel "Alquiler por campo".`,
            faltante: true,
          });
        } else if (d.origen === 'sugerido_boletas') {
          // Sugerencia desde facturas: mostrar monto sugerido pero marcar incompleto
          lineas.push({
            id_ref: `alquiler_sugerido_${d.campania}`, origen: 'calculado', tipo: 'costo', rubro: 'alquiler',
            concepto: `Alquiler ${d.campania} (${d.dias} días) — sugerido`,
            cantidad: d.dias, unidad: 'días',
            precio_unitario: d.tasaHaDia,
            ...mgMontosLinea(null, null, tcUsd), // null → estado incompleto
            es_estimado: true, ajustada: false, excluida: false,
            nota: `$${Math.round(d.costo).toLocaleString('es-AR')} sugerido desde facturas recibidas — confirmar en el panel "Alquiler por campo"`,
            sugerido: true, costoSugerido: d.costo,
          });
        } else {
          lineas.push({
            id_ref: `alquiler_${d.campania}`, origen: 'calculado', tipo: 'costo', rubro: 'alquiler',
            concepto: `Alquiler ${d.campania} (${d.dias} días)`,
            cantidad: d.dias, unidad: 'días',
            precio_unitario: d.tasaHaDia, // $/ha/día
            ...mgMontosLinea(d.costo, null, tcUsd),
            es_estimado: !!d.estimado, ajustada: false, excluida: false, nota: notaOcup,
          });
        }
      });
    } else if (totalAlquilerCiclo == null) {
      // No se detectaron campañas (período inválido)
      const campoNorm = mgNombreCanonCampo(ciclo.campo || '');
      lineas.push({
        id_ref: 'alquiler_faltante', origen: 'calculado', tipo: 'costo', rubro: 'alquiler',
        concepto: `Falta cargar alquiler de ${campoNorm}`,
        cantidad: null, unidad: null, precio_unitario: null,
        ...mgMontosLinea(null, null, tcUsd),
        es_estimado: false, ajustada: false, excluida: false,
        nota: `Alquiler de ${campoNorm} no cargado para la campaña. Ver panel "Alquiler por campo".`,
        faltante: true,
      });
    }
  }

  // ── G) Comercialización ───────────────────────────────────────────────────
  // Distribuye comisión y flete de las liquidaciones por proporción de kg vendidos.
  // opts.kgTotalVendidosCultivo: total kg vendidos del cultivo+campaña en todos los ciclos.
  if (kgVendidosCiclo > 0 && liquidaciones && liquidaciones.length) {
    const kgTotalVend = (opts && opts.kgTotalVendidosCultivo != null)
      ? opts.kgTotalVendidosCultivo
      : kgVendidosCiclo;
    const proporComercial = kgTotalVend > 0 ? kgVendidosCiclo / kgTotalVend : 0;

    const sumComision = liquidaciones.reduce((s, l) => s + (l.comision_civa || 0), 0);
    const sumFlete    = liquidaciones.reduce((s, l) => s + (l.flete_puerto_civa || 0), 0);

    if (sumComision && proporComercial > 0) {
      lineas.push({
        id_ref: 'comerc_comision', origen: 'calculado', tipo: 'costo', rubro: 'comercializacion',
        concepto: 'Comisión comercialización', cantidad: kgVendidosCiclo, unidad: 'kg',
        precio_unitario: null,
        ...mgMontosLinea(sumComision * proporComercial, null, tcUsd),
        es_estimado: false, ajustada: false, excluida: false, nota: null,
      });
    }
    if (sumFlete && proporComercial > 0) {
      lineas.push({
        id_ref: 'comerc_flete', origen: 'calculado', tipo: 'costo', rubro: 'comercializacion',
        concepto: 'Flete puerto', cantidad: kgVendidosCiclo, unidad: 'kg',
        precio_unitario: null,
        ...mgMontosLinea(sumFlete * proporComercial, null, tcUsd),
        es_estimado: false, ajustada: false, excluida: false, nota: null,
      });
    }
  }

  // ── E) Estado del ciclo ───────────────────────────────────────────────────
  const tieneCosecha = cosechas.length > 0;
  const estado = !tieneCosecha ? 'en_curso'
    : (sinPrecioEstimado || lineas.some(l => l.monto_ars == null && !l.excluida)) ? 'incompleto'
    : 'con_datos';

  return { lineas, estado, kgCosecha, sinPrecioEstimado };
}

// Busca precio estimado en margen_precios.
// Tabla real: { campania, producto, tipo, precio, unidad, observaciones }
// Devuelve { precioKg, tcEstimado } o null.
// unidad: 'ars_tn' → precio ARS/tn; 'usd_tn' → se convierte con tcUsd.
function _mgBuscarPrecioEstimado(precios, cultivo, campania, tcUsd) {
  const cultN = mgNormalizarCultivo(cultivo);
  const campN = mgNormalizarCampania(campania);
  // Buscar primero ars_tn, luego usd_tn
  const filas = (precios || []).filter(p =>
    mgNormalizarCultivo(p.producto || p.cultivo || p.grano || '') === cultN &&
    mgNormalizarCampania(p.campania) === campN &&
    p.precio > 0
  );
  if (!filas.length) return null;
  // Preferir ars_tn
  const ars = filas.find(p => (p.unidad || '').toLowerCase() === 'ars_tn');
  if (ars) return { precioKg: ars.precio / 1000, tcEstimado: false };
  const usd = filas.find(p => (p.unidad || '').toLowerCase() === 'usd_tn');
  if (usd && tcUsd) return { precioKg: (usd.precio * tcUsd) / 1000, tcEstimado: true };
  if (usd && !tcUsd) return null; // sin TC no podemos convertir
  return null;
}

// Normaliza texto para comparación: minúsculas, sin tildes, sin espacios dobles.
function _mgNorm(s) {
  return (s || '').toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ').trim();
}

// Mapea el rubro de tabla_precios al rubro del margen, opcionalmente refinado por nombre.
function _mgMapearRubroTP(rubroTP, nombre) {
  const r = (rubroTP || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (r === 'semillas') return 'semilla';
  if (r === 'fertilizantes') return 'fertilizante';
  if (r === 'agroquimicos') {
    const n = (nombre || '').toLowerCase();
    if (/herbicida|glifosato|atrazina|2,4-d|paraquat|finesse|fulltec/.test(n)) return 'herbicida';
    if (/fungicida|epoxiconazol|trifloxistrobin/.test(n)) return 'fungicida';
    if (/insecticida|clorpirifos|lambda/.test(n)) return 'insecticida';
    return 'agroquímicos';
  }
  return rubroTP || 'otros';
}

// Infiere el rubro de un insumo.
// tablaPrecios: array de {producto, rubro} de la tabla tabla_precios (puede ser vacío).
// tipoLabor: tipo_labor del trabajo que contiene el insumo (fallback por labor).
// 1) Busca en tablaPrecios: exacto; si no, "contiene" bidireccional.
// 2) Fallback al regex histórico sobre el nombre.
// 3) Fallback por tipo_labor del trabajo: pulverización→agroquímicos, siembra→semilla, fertilización→fertilizante.
function _mgRubroInsumo(nombre, tablaPrecios, tipoLabor) {
  if (!nombre) return 'otros';
  if (tablaPrecios && tablaPrecios.length) {
    const n = _mgNorm(nombre);
    // Exacto
    let found = tablaPrecios.find(r => _mgNorm(r.producto) === n);
    // Contiene (bidireccional)
    if (!found) found = tablaPrecios.find(r => {
      const p = _mgNorm(r.producto);
      return p.includes(n) || n.includes(p);
    });
    if (found && found.rubro) return _mgMapearRubroTP(found.rubro, nombre);
  }
  const n = nombre.toLowerCase();
  if (/semilla|soja|trigo|maiz|girasol|sorgo/.test(n)) return 'semilla';
  if (/herbicida|glifosato|atrazina|2,4-d/.test(n))    return 'herbicida';
  if (/fungicida|epoxiconazol|trifloxistrobin/.test(n)) return 'fungicida';
  if (/insecticida|clorpirifos|lambda/.test(n))         return 'insecticida';
  if (/fertilizante|urea|fosfato|sulfato|nitro/.test(n)) return 'fertilizante';
  // Fallback por tipo de labor del trabajo
  if (tipoLabor) {
    const tl = _mgNorm(tipoLabor);
    if (/pulverizac|fumigac/.test(tl))      return 'agroquímicos';
    if (/siembra/.test(tl))                 return 'semilla';
    if (/fertilizac|abonado|fertiliz/.test(tl)) return 'fertilizante';
  }
  return 'otros';
}

// ── Ajuste de línea ───────────────────────────────────────────────────────────

// Aplica un ajuste manual a una línea y la marca como ajustada.
function mgAjustarLinea(linea, montoArs, nota) {
  return {
    ...linea,
    monto_ars: montoArs,
    ajustada:  true,
    nota:      nota || linea.nota || null,
  };
}

// Al recalcular: solo actualiza monto_*_calc; respeta monto_ars si ajustada o linea manual.
function mgRecalcularLinea(linea, nuevoMontoArsCalc, nuevoMontoUsdCalc) {
  const actualizado = { ...linea, monto_ars_calc: nuevoMontoArsCalc, monto_usd_calc: nuevoMontoUsdCalc };
  if (!linea.ajustada && linea.origen !== 'manual') {
    actualizado.monto_ars = nuevoMontoArsCalc;
    actualizado.monto_usd = nuevoMontoUsdCalc;
  }
  return actualizado;
}

// ── Alquiler por días ─────────────────────────────────────────────────────────

// diasEnCampania: cuántos días del período [desde, hasta] (hasta INCLUSIVO) caen en la campaña.
// Regla: 'hasta' es el último día ocupado. Un ciclo 01/07 → 30/06 ocupa 365 días (la temporada
// completa). El formulario debe mostrar "hasta (incluido)".
function mgDiasEnCampania(desdeStr, hastaStr, campania) {
  if (!desdeStr || !hastaStr) return 0;
  const ini = mgInicioTemporada(campania);
  const fin = mgFinTemporada(campania);
  if (!ini || !fin) return 0;
  const d0 = new Date(desdeStr + 'T12:00:00');
  const d1 = new Date(hastaStr  + 'T12:00:00');
  const c0 = new Date(ini + 'T12:00:00');
  const c1 = new Date(fin + 'T12:00:00');
  const solapDesde = d0 > c0 ? d0 : c0;
  const solapHasta = d1 < c1 ? d1 : c1;
  let dias = Math.round((solapHasta - solapDesde) / 86400000);
  // Cuando el solapamiento alcanza el fin de la temporada (30/06), 'hasta' es inclusivo:
  // se suma +1 para contar ese día. Esto cubre tanto el caso d1 = c1 (alfalfa temporada
  // completa: 01/07 → 30/06 = 365 días) como d1 > c1 (ciclo que cruza a la siguiente
  // temporada, donde el día de corte se asigna al tramo anterior).
  if (dias > 0 && solapHasta.getTime() === c1.getTime()) dias += 1;
  return dias > 0 ? dias : 0;
}

// diasTotalesDeTemporada: 1 julio al 30 junio
function mgDiasTemporada(campania) {
  const ini = mgInicioTemporada(campania);
  const fin = mgFinTemporada(campania);
  if (!ini || !fin) return 365;
  return mgDuracionDias(ini, fin) + 1;
}

// Detecta TODAS las campañas agrícolas que cubre un período [desde, hasta].
// Incluye la campaña de inicio, la de fin, y todas las intermedias (1/7 al 30/6).
// Devuelve array de campañas normalizadas en orden (ej. ['25/26','26/27','27/28']).
function mgCampaniasDePeriodo(desdeStr, hastaStr) {
  if (!desdeStr || !hastaStr) return [];
  const campDesde = mgCampaniaDeFecha(desdeStr);
  const campHasta = mgCampaniaDeFecha(hastaStr);
  if (!campDesde || !campHasta) return [];
  // Parsear el año de inicio de cada campaña (ej. '25/26' → 2025)
  function campAnioInicio(c) {
    const p = (c || '').split('/');
    const y = parseInt(p[0], 10);
    return y < 100 ? (y >= 50 ? 1900 + y : 2000 + y) : y;
  }
  const result = [];
  let anio = campAnioInicio(campDesde);
  const anioFin = campAnioInicio(campHasta);
  while (anio <= anioFin) {
    result.push(`${String(anio).slice(-2)}/${String(anio + 1).slice(-2)}`);
    anio++;
  }
  return result;
}

// Recorta una ocupación {desde, hasta} a los límites de una campaña.
// Para ciclos plurianuales: evitar que mgCostoAlquilerCiclo pida alquiler de otras campañas.
// Devuelve {desde, hasta} dentro de [ini_camp, fin_camp]. Null si el período no toca la campaña.
function mgOcupacionEnCampania(ocupacion, campania) {
  if (!ocupacion || !campania) return ocupacion;
  const ini = mgInicioTemporada(campania);
  const fin = mgFinTemporada(campania);
  if (!ini || !fin) return ocupacion;
  const desde = ocupacion.desde < ini ? ini : ocupacion.desde;
  const hasta = ocupacion.hasta > fin ? fin : ocupacion.hasta;
  if (desde > hasta) return null;
  return { desde, hasta, _recortada: true };
}

// Calcula el costo de alquiler de un ciclo dado el alquiler total por campaña.
// alquileresCampania: { '25/26': { totalArs, hectareasBase, estimado, origen }, '26/27': ... }
//   Si una campaña tocada por el período no está en alquileresCampania o tiene totalArs=null
//   → se devuelve un tramo con costo=null y faltante=true para esa campaña.
// ocupacion: { desde, hasta }
// hectareasCiclo: hectáreas del ciclo
function mgCostoAlquilerCiclo(alquileresCampania, ocupacion, hectareasCiclo) {
  if (!alquileresCampania || !ocupacion) return { total: 0, detalle: [] };
  // Detectar todas las campañas que toca el período
  const campaniasTocadas = mgCampaniasDePeriodo(ocupacion.desde, ocupacion.hasta);
  let total = 0;
  const detalle = [];
  campaniasTocadas.forEach(camp => {
    const dias = mgDiasEnCampania(ocupacion.desde, ocupacion.hasta, camp);
    if (dias <= 0) return;
    const datos = alquileresCampania[camp];
    if (!datos || datos.totalArs == null || !datos.hectareasBase) {
      detalle.push({ campania: camp, dias, tasaHaDia: null, costo: null, faltante: true });
      return;
    }
    const tasaHaDia = datos.totalArs / datos.hectareasBase / mgDiasTemporada(camp);
    const costo = hectareasCiclo * tasaHaDia * dias;
    total += costo;
    detalle.push({ campania: camp, dias, tasaHaDia, costo, faltante: false,
                   estimado: !!datos.estimado, origen: datos.origen || null });
  });
  return { total, detalle };
}

// ── Alquiler por campo y campaña ─────────────────────────────────────────────
//
// campo: nombre del campo (se normaliza con mgNombreCanonCampo)
// campania: "26/27" o similar
// contratos: filas de alquiler_contratos (con sentido, campo, hectareas)
// cuotas: filas de alquiler_cuotas (con contrato_id, campania, total, dolar, kg)
// manuales: filas de margen_alquiler_campo (con campo, campania, monto_total_ars, hectareas_base)
// indices: filas de alquiler_indices (con mes, promedio) para estimar cuotas sin total
//
// Devuelve { totalArs, totalUsd, hectareasBase, origen, estimado }
// totalArs=null cuando no hay dato y el margen quedará incompleto
function mgAlquilerCampoCampania(campo, campania, contratos, cuotas, manuales, indices, opts) {
  const campoN = mgNombreCanonCampo(campo);
  const campN  = mgNormalizarCampania(campania);

  if (campoN === 'Don Alfredo (Azcona)') {
    // Desde alquiler_contratos + alquiler_cuotas
    const contratosAzcona = (contratos || []).filter(c =>
      c.sentido === 'paga' && mgNombreCanonCampo(c.campo) === 'Don Alfredo (Azcona)'
    );
    if (!contratosAzcona.length) {
      // Sin contratos en BD: intentar fallback manual y boletas (campañas viejas sin contrato cargado)
      const manualAz = (manuales || []).find(m =>
        mgNombreCanonCampo(m.campo) === 'Don Alfredo (Azcona)' && mgNormalizarCampania(m.campania) === campN
      );
      if (manualAz) {
        return { totalArs: manualAz.monto_total_ars, totalUsd: null,
                 hectareasBase: manualAz.hectareas_base || null, origen: 'manual', estimado: false };
      }
      const campAnio0 = parseInt(campN.split('/')[0], 10);
      if (campAnio0 < 26 && opts && opts.boletas) {
        const sug0 = mgSugerirAlquilerDeBoletas('Don Alfredo (Azcona)', campN, opts.boletas);
        if (sug0) {
          return { totalArs: null, totalUsd: null, hectareasBase: null,
                   origen: 'sugerido_boletas', estimado: true, sugerencia: sug0 };
        }
      }
      return { totalArs: null, totalUsd: null, hectareasBase: null, origen: 'alquileres', estimado: false };
    }
    const hectareasBase = contratosAzcona[0].hectareas || null;
    const contIds = new Set(contratosAzcona.map(c => c.id));

    const cuotasCamp = (cuotas || []).filter(c =>
      contIds.has(c.contrato_id) && mgNormalizarCampania(c.campania) === campN
    );
    if (!cuotasCamp.length) {
      // Sin cuotas: caer a margen_alquiler_campo (confirmación manual) y luego a boletas
      const manual = (manuales || []).find(m =>
        mgNombreCanonCampo(m.campo) === 'Don Alfredo (Azcona)' && mgNormalizarCampania(m.campania) === campN
      );
      if (manual) {
        return { totalArs: manual.monto_total_ars, totalUsd: null,
                 hectareasBase: manual.hectareas_base || hectareasBase, origen: 'manual', estimado: false };
      }
      // Sugerir desde boletas solo para campañas anteriores a 26/27
      const campAnio = parseInt(campN.split('/')[0], 10);
      if (campAnio < 26 && opts && opts.boletas) {
        const sug = mgSugerirAlquilerDeBoletas('Don Alfredo (Azcona)', campN, opts.boletas);
        if (sug) {
          return { totalArs: (sug.totalPool / sug.hectareasTotales) * hectareasBase,
                   totalUsd: null, hectareasBase, origen: 'sugerido_boletas',
                   estimado: true, sugerencia: sug };
        }
      }
      return { totalArs: null, totalUsd: null, hectareasBase, origen: 'faltante', estimado: false };
    }

    // opts.tcDolar: TC de referencia para cuotas sin dolar (marca estimadoUsd)
    const tcRef = (opts && opts.tcDolar) || null;
    let totalArs = 0, totalUsd = 0, estimado = false, estimadoUsd = false;
    for (const cuota of cuotasCamp) {
      let montoArs;
      if (cuota.total != null) {
        montoArs = cuota.total;
      } else {
        // Sin total confirmado: estimar con último índice disponible
        estimado = true;
        const ultimoIndice = mgUltimoIndice(indices, contratosAzcona.find(c => c.id === cuota.contrato_id));
        montoArs = (ultimoIndice && cuota.kg) ? cuota.kg * ultimoIndice : 0;
      }
      totalArs += montoArs;
      // dolar en alquiler_cuotas es el TIPO DE CAMBIO de esa cuota, no monto USD
      if (cuota.dolar != null && cuota.dolar > 0) {
        totalUsd += montoArs / cuota.dolar;
      } else if (tcRef) {
        totalUsd += montoArs / tcRef;
        estimadoUsd = true;
      }
    }
    return {
      totalArs,
      totalUsd: totalUsd || null,
      hectareasBase,
      origen: 'alquileres',
      estimado,
      estimadoUsd,
    };
  }

  // Doña Vica / Sant-Yago: desde margen_alquiler_campo con fallback a boletas
  const manual = (manuales || []).find(m =>
    mgNombreCanonCampo(m.campo) === campoN && mgNormalizarCampania(m.campania) === campN
  );
  if (manual) {
    return { totalArs: manual.monto_total_ars, totalUsd: null,
             hectareasBase: manual.hectareas_base, origen: 'manual', estimado: false };
  }
  const campAnioDV = parseInt(campN.split('/')[0], 10);
  if (campAnioDV < 26 && opts && opts.boletas) {
    const sug = mgSugerirAlquilerDeBoletas(campoN, campN, opts.boletas);
    if (sug) {
      return { totalArs: null, totalUsd: null, hectareasBase: null,
               origen: 'sugerido_boletas', estimado: true, sugerencia: sug };
    }
  }
  return { totalArs: null, totalUsd: null, hectareasBase: null, origen: 'faltante', estimado: false };
}

// ── Sugerencia de alquiler desde facturas recibidas ──────────────────────────
//
// Misma lógica que costoArrendamientoLote en lotes.js, pero pura y portable.
// boletas: filas de la tabla `boletas` filtradas como facturas recibidas
//          (observaciones.tipo_factura === 'recibida')
// Devuelve { totalArs, cantFacturas } o null si no hay boletas del campo/campaña.
const _MG_POOLS_ARR = [
  { campos: ['Don Alfredo (Azcona)'], proveedorMatch: 'azcona', hectareasTotales: 278 },
  { campos: ['Doña Vica', 'Sant-Yago'], excluirProveedor: 'azcona', hectareasTotales: 490 },
];

function _mgCampaniaDeBoleta(b) {
  let obs = {};
  try { obs = JSON.parse(b.observaciones || '{}'); } catch(e) {}
  if (obs.campania) return mgNormalizarCampania(obs.campania);
  const m = (b.concepto || '').match(/(20)?(\d{2})\s*[\/\-]\s*(20)?(\d{2})/);
  if (m) return `${m[2]}/${m[4]}`;
  if (b.fecha) {
    const f = new Date(b.fecha + 'T12:00:00');
    const anio = f.getFullYear() % 100;
    const mes  = f.getMonth() + 1;
    return mes >= 7 ? `${anio}/${String(anio + 1).slice(-2)}` : `${String(anio - 1).slice(-2)}/${anio}`;
  }
  return '';
}

function mgSugerirAlquilerDeBoletas(campo, campania, boletas) {
  const campoN = mgNombreCanonCampo(campo);
  const campN  = mgNormalizarCampania(campania);
  const pool = _MG_POOLS_ARR.find(p => p.campos.includes(campoN));
  if (!pool) return null;
  let totalPool = 0, cantFacturas = 0;
  (boletas || []).forEach(b => {
    if (b.categoria !== 'Arrendamientos Rurales') return;
    const prov = _mgNorm(b.proveedor || '');
    if (pool.proveedorMatch && !prov.includes(_mgNorm(pool.proveedorMatch))) return;
    if (pool.excluirProveedor && prov.includes(_mgNorm(pool.excluirProveedor))) return;
    if (_mgCampaniaDeBoleta(b) !== campN) return;
    totalPool += parseFloat(b.monto) || 0;
    cantFacturas++;
  });
  if (!cantFacturas) return null;
  return { totalPool, hectareasTotales: pool.hectareasTotales, cantFacturas };
}

// ── Normalización de nombre de campo ─────────────────────────────────────────

const _MG_ALIAS_CAMPO_CALC = [
  { patron: /^azcona$/i,              canon: 'Don Alfredo (Azcona)' },
  { patron: /^don\s*alfredo$/i,       canon: 'Don Alfredo (Azcona)' },
  { patron: /^don\s*alfredo\s*\(azcona\)$/i, canon: 'Don Alfredo (Azcona)' },
  { patron: /^do[nñ]a?\s*vica$/i,     canon: 'Doña Vica' },
  { patron: /^sant[-\s]?yago$/i,      canon: 'Sant-Yago' },
];

function mgNombreCanonCampo(campo) {
  if (!campo) return campo;
  const s = campo.trim();
  for (const { patron, canon } of _MG_ALIAS_CAMPO_CALC) {
    if (patron.test(s)) return canon;
  }
  return s;
}

// ── Porcentajes del ciclo ────────────────────────────────────────────────────
//
// Recibe las líneas con excluida, monto_ars, tipo ('ingreso'|'costo'), rubro, id_ref.
// Devuelve:
//   porLinea:         { id_ref → pct } — % de cada línea no excluida
//   subtotales:       { 'ingresos'|rubro → pct } — % de cada subtotal de costo sobre totalCosto
//   costoSobreIngreso: número o null (si ingreso = 0)
//   margenSobreIngreso: número o null (si ingreso = 0)
//
// Reglas (spec D.1.2):
//   - Líneas excluidas se saltan (no suman, no entran como base).
//   - Base de líneas/subtotales de COSTO: totalCosto.
//   - Base de líneas/subtotales de INGRESO: totalIngreso.
//   - Base de totalCosto y margen: totalIngreso.
//   - Si totalIngreso = 0: costoSobreIngreso y margenSobreIngreso son null.
//   - Si totalCosto = 0: porcentajes de costo son null.
function mgPorcentajesCiclo(lineas) {
  const activas = (lineas || []).filter(l => !l.excluida && l.monto_ars != null);
  const totalIngreso = activas.filter(l => l.tipo === 'ingreso').reduce((s, l) => s + l.monto_ars, 0);
  const totalCosto   = activas.filter(l => l.tipo === 'costo').reduce((s, l) => s + l.monto_ars, 0);
  const margen       = totalIngreso - totalCosto;

  function pct(num, base) {
    if (base == null || base === 0) return null;
    return num / base;
  }

  // Por línea
  const porLinea = {};
  activas.forEach(l => {
    if (l.tipo === 'ingreso') porLinea[l.id_ref] = pct(l.monto_ars, totalIngreso);
    else                      porLinea[l.id_ref] = pct(l.monto_ars, totalCosto);
  });

  // Subtotales de costo por rubro (sección)
  const subtotales = {};
  const rubrosCosto = [...new Set(activas.filter(l => l.tipo === 'costo').map(l => l.rubro || 'otros'))];
  rubrosCosto.forEach(r => {
    const suma = activas.filter(l => l.tipo === 'costo' && (l.rubro || 'otros') === r).reduce((s, l) => s + l.monto_ars, 0);
    subtotales[r] = pct(suma, totalCosto);
  });
  // Subtotal de ingresos
  subtotales['ingresos'] = pct(totalIngreso, totalIngreso); // = 1 siempre si totalIngreso > 0

  return {
    porLinea,
    subtotales,
    totalIngreso,
    totalCosto,
    costoSobreIngreso:  pct(totalCosto, totalIngreso),
    margenSobreIngreso: pct(margen,     totalIngreso),
  };
}

// ── Datos de fila del panel "Alquiler por campo" (pura, sin HTML) ─────────────
//
// Devuelve { haBase, tasaHaDia, montoSug, origen, accion }
// accion: 'ninguna' | 'editar' | 'cargar' | 'usar_sugerido'
function mgDatosFilaAlquilerPanel(datos, campo, campania) {
  const esDVSY = campo === 'Doña Vica' || campo === 'Sant-Yago';
  const sug    = datos.sugerencia || null;
  const haPool = sug ? sug.hectareasTotales : null;
  const haBase = (datos.hectareasBase != null)
    ? datos.hectareasBase
    : (esDVSY && datos.origen === 'sugerido_boletas' && haPool != null ? haPool : null);
  const diasTemp = mgDiasTemporada(campania);
  const tasaHaDia = (datos.totalArs != null && haBase && diasTemp)
    ? datos.totalArs / haBase / diasTemp : null;

  let montoSug = null;
  let accion   = 'cargar';

  if (datos.origen === 'alquileres') {
    montoSug = datos.totalArs;
    accion   = 'ninguna';
  } else if (datos.origen === 'manual') {
    montoSug = datos.totalArs;
    accion   = 'editar';
  } else if (datos.origen === 'sugerido_boletas') {
    montoSug = datos.totalArs != null ? datos.totalArs : (sug ? sug.totalPool : null);
    accion   = (montoSug != null && haBase) ? 'usar_sugerido' : 'cargar';
  }

  return { haBase, tasaHaDia, montoSug, origen: datos.origen, accion,
           esDVSY, haPool, cantFacturas: sug ? sug.cantFacturas : null };
}

// ── Totales de campaña a partir de ciclos con sus valores calculados ──────────
//
// ciclosData: [{ cicloId, ingreso, costo, margen, ingresoUsd, costoUsd, margenUsd, ha,
//               incompleto, nEstimados, estado, campo, lote, cultivo, campania }]
// opts: { moneda: 'ARS'|'USD' }
function mgTotalesPorCampo(ciclosData) {
  const campos = [...new Set(ciclosData.map(d => d.campo))].sort();
  return campos.map(campo => {
    const filas = ciclosData.filter(d => d.campo === campo);
    const ha    = filas.reduce((s, d) => s + (d.ha || 0), 0);
    function suma(key) { return filas.every(d => d[key] != null) ? filas.reduce((s, d) => s + (d[key] || 0), 0) : null; }
    const ingreso   = suma('ingreso');
    const costo     = suma('costo');
    const margen    = ingreso != null && costo != null ? ingreso - costo : null;
    const ingresoUsd = suma('ingresoUsd');
    const costoUsd  = suma('costoUsd');
    const margenUsd = ingresoUsd != null && costoUsd != null ? ingresoUsd - costoUsd : null;
    return { campo, ha, ingreso, costo, margen, ingresoUsd, costoUsd, margenUsd,
             nCiclos: filas.length, nIncompletos: filas.filter(d => d.incompleto).length };
  });
}

function mgTotalGeneral(ciclosData) {
  const ha      = ciclosData.reduce((s, d) => s + (d.ha || 0), 0);
  function suma(key) { return ciclosData.every(d => d[key] != null) ? ciclosData.reduce((s, d) => s + (d[key] || 0), 0) : null; }
  const ingreso  = suma('ingreso');
  const costo    = suma('costo');
  const margen   = ingreso != null && costo != null ? ingreso - costo : null;
  const ingresoUsd = suma('ingresoUsd');
  const costoUsd   = suma('costoUsd');
  const margenUsd  = ingresoUsd != null && costoUsd != null ? ingresoUsd - costoUsd : null;
  const nIncompletos = ciclosData.filter(d => d.incompleto).length;
  const nEstimados   = ciclosData.filter(d => d.nEstimados > 0).length;
  return { ha, ingreso, costo, margen, ingresoUsd, costoUsd, margenUsd, nIncompletos, nEstimados };
}

// ── Reporte estructurado del ciclo (pura, sin HTML) ──────────────────────────
//
// Devuelve todos los datos necesarios para armar PDF y Excel sin acceso al DOM.
// opts: { ha, tc, moneda, desde, hasta, estado, campo, lote, trabajos }
function mgArmarReporteCiclo(ciclo, lineas, opts) {
  const ha     = opts && opts.ha     || ciclo.hectareas || null;
  const tc     = opts && opts.tc     || null;
  const moneda = opts && opts.moneda || 'ARS';
  const campo  = opts && opts.campo  || '';
  const lote   = opts && opts.lote   || '';
  const desde  = opts && opts.desde  || null;
  const hasta  = opts && opts.hasta  || null;
  const kgCosecha = (opts && opts.kgCosecha) || 0;
  const estado = opts && opts.estado || '';
  const subtituloCampania = (opts && opts.subtituloCampania) || null;

  // Días de ocupación
  const dias = (desde && hasta)
    ? Math.round((new Date(hasta) - new Date(desde)) / 86400000)
    : null;

  // Separar líneas
  const todas         = lineas || [];
  const activas       = todas.filter(l => !l.excluida && !l.tercero);
  const faltantes     = activas.filter(l => !l._aviso_implicito && (l.faltante || (l.monto_ars == null && !l.sugerido)));
  const conMonto      = activas.filter(l => l.monto_ars != null);

  // Función de agrupación idéntica a la UI
  const RUBROS_INSUMO  = ['semilla','herbicida','fungicida','insecticida','fertilizante','agroquímicos','otros'];
  const RUBROS_NO_INSUMO = ['labores','contratistas','alquiler','granos','comercializacion'];
  const esRubroInsumo  = r => RUBROS_INSUMO.includes((r||'').toLowerCase()) &&
                              !RUBROS_NO_INSUMO.includes((r||'').toLowerCase());
  const esLabores      = r => (r||'').toLowerCase() === 'labores';
  const esContratistas = r => (r||'').toLowerCase() === 'contratistas';
  const esAlquiler     = r => (r||'').toLowerCase() === 'alquiler';
  const esComercial    = r => (r||'').toLowerCase() === 'comercializacion';
  const esImplantacion = r => (r||'').toLowerCase() === 'implantacion';
  const esRollos       = r => ['rollos_vendidos','rollos_consumo'].includes((r||'').toLowerCase());
  const esPastaje      = r => (r||'').toLowerCase() === 'pastaje';
  const esCarne        = r => (r||'').toLowerCase() === 'carne_producida';
  const esOtroManual   = l => l.tipo === 'costo' && l.origen === 'manual' && !esImplantacion(l.rubro);

  const ingresos       = activas.filter(l => l.tipo === 'ingreso' && !esRollos(l.rubro) && !esPastaje(l.rubro) && !esCarne(l.rubro));
  const rollosL        = activas.filter(l => l.tipo === 'ingreso' && esRollos(l.rubro));
  const carneL         = activas.filter(l => l.tipo === 'ingreso' && esCarne(l.rubro));
  const pastajeL       = activas.filter(l => l.tipo === 'ingreso' && esPastaje(l.rubro));
  const insumosL       = activas.filter(l => l.tipo === 'costo' && esRubroInsumo(l.rubro) && l.origen !== 'manual');
  const laboresL       = activas.filter(l => l.tipo === 'costo' && esLabores(l.rubro));
  const contratistasL  = activas.filter(l => l.tipo === 'costo' && esContratistas(l.rubro));
  const alquilerL      = activas.filter(l => l.tipo === 'costo' && esAlquiler(l.rubro));
  const comercialL     = activas.filter(l => l.tipo === 'costo' && esComercial(l.rubro));
  const implantacionL  = activas.filter(l => l.tipo === 'costo' && esImplantacion(l.rubro));
  const otrosL         = activas.filter(l => esOtroManual(l));

  // Totales usando monto_usd de cada línea (como la pantalla)
  function sumarArs(arr) { return arr.filter(l => l.monto_ars != null).reduce((s, l) => s + l.monto_ars, 0); }
  function sumarUsd(arr) { return arr.filter(l => l.monto_usd != null).reduce((s, l) => s + l.monto_usd, 0); }
  // null solo si alguna línea tiene monto_ars pero no monto_usd (falta TC)
  // 0 si no hay líneas de ese tipo
  function usdDeTipo(arr) {
    if (!arr.length) return 0;
    return arr.some(l => l.monto_ars != null && l.monto_usd == null) ? null : arr.reduce((s, l) => s + (l.monto_usd || 0), 0);
  }

  const costos = conMonto.filter(l => l.tipo === 'costo');
  const todosIngresos = conMonto.filter(l => l.tipo === 'ingreso');
  const totalIngresoArs = sumarArs(todosIngresos);
  const totalIngresoUsd = usdDeTipo(todosIngresos);
  const totalCostoArs   = sumarArs(costos);
  const totalCostoUsd   = usdDeTipo(costos);
  const margenArs       = totalIngresoArs - totalCostoArs;
  const margenUsd       = (totalIngresoUsd != null && totalCostoUsd != null) ? totalIngresoUsd - totalCostoUsd : null;

  const pcts = mgPorcentajesCiclo(conMonto);

  const nEstimados  = activas.filter(l => l.es_estimado && !l.excluida).length;
  const incompleto  = faltantes.length > 0;

  // Construir secciones
  function seccion(id, label, tipo, arr) {
    return {
      id, label, tipo,
      lineas: arr,
      subtotalArs: sumarArs(arr),
      subtotalUsd: usdDeTipo(arr),
      pctDeCostos: pcts.totalCosto ? sumarArs(arr) / pcts.totalCosto : null,
    };
  }
  const secciones = [
    seccion('ingresos',      'Ingresos',        'ingreso', ingresos),
    seccion('rollos',        'Rollos',          'ingreso', rollosL),
    seccion('carne',         'Carne producida', 'ingreso', carneL),
    seccion('pastaje',       'Pastaje',         'ingreso', pastajeL),
    seccion('insumos',       'Insumos',         'costo',   insumosL),
    seccion('labores',       'Labores propias', 'costo',   laboresL),
    seccion('contratistas',  'Contratistas',    'costo',   contratistasL),
    seccion('implantacion',  'Implantación',    'costo',   implantacionL),
    seccion('alquiler',      'Alquiler',        'costo',   alquilerL),
    seccion('comercial',     'Comercialización','costo',   comercialL),
    seccion('otros',         'Otros',           'costo',   otrosL),
  ].filter(s => s.lineas.length > 0);

  const aportes = mgAportesMargen(activas);

  return {
    meta: {
      campo, lote,
      cultivo:  ciclo.cultivo  || '',
      campania: ciclo.campania || '',
      ha, tc, moneda,
      desde, hasta, dias,
      estado,
      fechaGeneracion: new Date().toLocaleDateString('es-AR', { day: '2-digit', month: 'long', year: 'numeric' }),
      subtituloCampania,
    },
    totales: {
      totalIngresoArs, totalIngresoUsd,
      totalCostoArs,   totalCostoUsd,
      margenArs,       margenUsd,
      costoSobreIngreso:  pcts.costoSobreIngreso,
      margenSobreIngreso: pcts.margenSobreIngreso,
      incompleto,
      nEstimados,
      nFaltantes: faltantes.length,
      aportes,
    },
    secciones,
    lineasFaltantes: faltantes,
    todasActivas: activas,
    pcts,
    kgCosecha,
    indiferencia: mgTextosIndiferencia(
      mgIndiferenciaCiclo({ ciclo, lineas: todas, ha, kgCosecha, precios: opts && opts.precios,
        preciosMercado: opts && opts.preciosMercado, tc }),
      { moneda, tc }),
  };
}

// ── Node exports ──────────────────────────────────────────────────────────────
// ── Reporte estructurado de campaña (pura, sin HTML) ─────────────────────────
// ciclosData: array de objetos con la forma de _mgRenderResumen:
//   { ciclo, lote, campo, ha, vals }
//   vals: { ingreso, costo, margen, ingresoUsd, costoUsd, margenUsd, incompleto, nEstimados, origen }
// opts: { campania, moneda, tc, campoFiltro }
function mgArmarReporteCampania(ciclosData, opts) {
  const campania   = (opts && opts.campania)   || '';
  const moneda     = (opts && opts.moneda)     || 'ARS';
  const tc         = (opts && opts.tc)         || null;
  const campoFiltro= (opts && opts.campoFiltro)|| null;

  // Solo ciclos con valores calculados/guardados
  const conVals = ciclosData.filter(d => d.vals);
  const sinVals = ciclosData.filter(d => !d.vals);

  // Datos planos por ciclo (sin terceros — ya excluidos en vals)
  const lineasCiclos = conVals.map(d => ({
    campo:      d.campo,
    lote:       d.lote && d.lote.lote ? d.lote.lote : '',
    cultivo:    d.ciclo.cultivo || '',
    campania:   d.ciclo.campania || '',
    ha:         d.ha || 0,
    ingreso:    d.vals.ingreso,
    costo:      d.vals.costo,
    margen:     d.vals.margen,
    ingresoUsd: d.vals.ingresoUsd,
    costoUsd:   d.vals.costoUsd,
    margenUsd:  d.vals.margenUsd,
    incompleto: !!d.vals.incompleto,
    nEstimados:    d.vals.nEstimados || 0,
    nIngresosEst:  d.vals.nIngresosEst || 0,
    nAlquilerEst:  d.vals.nAlquilerEst || 0,
    origen:     d.vals.origen || '',
    // período de ocupación (si está disponible)
    desde:      d.ciclo.fecha_inicio || null,
    hasta:      d.ciclo.fecha_fin    || null,
    estado:     mgEstadoMargenCiclo(d.vals, d.ciclo),
    // aportes desglosados (si el caller los incluye en vals)
    aporteAgricola: d.vals.aportes ? d.vals.aportes.agricola : null,
    aporteGanadero: d.vals.aportes ? d.vals.aportes.ganadero : null,
    aporteOtros:    d.vals.aportes ? d.vals.aportes.otros    : null,
    plurianual: !!d.ciclo.plurianual,
  }));

  // Totales por campo y general usando las funciones existentes
  const totalesPorCampo = mgTotalesPorCampo(lineasCiclos.map(l => ({
    campo: l.campo, ha: l.ha,
    ingreso: l.ingreso, costo: l.costo, margen: l.margen,
    ingresoUsd: l.ingresoUsd, costoUsd: l.costoUsd, margenUsd: l.margenUsd,
    incompleto: l.incompleto, nEstimados: l.nEstimados,
  })));
  const totalGeneral = mgTotalGeneral(lineasCiclos.map(l => ({
    campo: l.campo, ha: l.ha,
    ingreso: l.ingreso, costo: l.costo, margen: l.margen,
    ingresoUsd: l.ingresoUsd, costoUsd: l.costoUsd, margenUsd: l.margenUsd,
    incompleto: l.incompleto, nEstimados: l.nEstimados,
  })));

  const campos = [...new Set(lineasCiclos.map(l => l.campo))].sort();
  const nEnCursoSinIngresos = lineasCiclos.filter(l => l.ingreso === 0 && l.hasta == null).length;


  return {
    meta: {
      campania,
      moneda,
      tc,
      campoFiltro,
      fechaGeneracion: new Date().toLocaleDateString('es-AR', { day: '2-digit', month: 'long', year: 'numeric' }),
      nCiclos:      lineasCiclos.length,
      nSinCalc:     sinVals.length,
      nIncompletos: totalGeneral.nIncompletos,
      nEstimados:   totalGeneral.nEstimados,
      nEnCursoSinIngresos,
      nIngresosEstimados:   lineasCiclos.filter(l => l.nIngresosEst > 0).length,
      nAlquilerEstimado:    lineasCiclos.filter(l => l.nAlquilerEst > 0).length,
    },
    lineasCiclos,  // una por ciclo
    campos,        // lista de campos únicos ordenados
    totalesPorCampo,
    totalGeneral,
    sinVals,       // ciclos sin calcular (para el aviso)
  };
}

// Estado canónico de un ciclo para pantalla, PDF y Excel.
// Prioridad: Incompleto > En curso > Estimado (solo ingreso) > Cerrado
function mgEstadoMargenCiclo(vals, ciclo) {
  if (!vals) return ciclo && ciclo.estado ? ciclo.estado : '—';
  if (vals.incompleto) return 'Incompleto';
  // Guardado (cerrar y guardar) completo → Cerrado antes de evaluar En curso
  if (vals.origen === 'guardado') return 'Cerrado';
  // En curso: sin fecha de fin
  if (!ciclo || !ciclo.fecha_fin) return 'En curso';
  // Estimado: alguna línea de ingreso es estimada (alquiler estimado NO cuenta)
  if (vals.nIngresosEst > 0) return 'Estimado';
  return 'Cerrado';
}


// Datos de estado para el PDF y el Excel: "Estimado" con el mismo criterio que la ficha.
function mgValsEstadoReporte(lineas, cerrado) {
  const activas = (lineas || []).filter(l => !l.excluida);
  return {
    incompleto: activas.some(l => l.monto_ars == null && !l._aviso_implicito),
    nIngresosEst: activas.filter(l => l.tipo === 'ingreso' && l.es_estimado).length,
    origen: cerrado ? 'guardado' : 'calculado',
  };
}

// Verifica si ya existe un ciclo con el mismo lote+cultivo+campaña (para prevenir duplicados)
function mgCicloDuplicado(ciclos, loteId, cultivo, campania) {
  const cultN = mgNormalizarCultivo(cultivo);
  const campN = mgNormalizarCampania(campania);
  return !!(ciclos || []).find(c =>
    c.lote_id === loteId &&
    mgNormalizarCultivo(c.cultivo) === cultN &&
    mgNormalizarCampania(c.campania) === campN
  );
}

if (typeof module !== 'undefined') {
  module.exports = {
    mgNormalizarCampania, mgCampaniaDeFecha, mgInicioTemporada, mgFinTemporada,
    mgNormalizarCultivo, mgEsAlfalfa, mgEsPasturaPermanente, mgEsPluranual,
    mgDuracionDias, mgOcupacionDesde, mgOcupacionHasta, mgCalcularOcupacion,
    mgPasadasPorLabor, mgAgruparCiclos,
    mgPrecioGranoPonderado, mgDistribuirGrano,
    mgImplantacionPorCampania, mgRedistribuirImplantacion,
    mgCalcularMargen, mgCalcularLineasCiclo, mgCostoRealLabor,
    mgAjustarLinea, mgRecalcularLinea,
    mgArsAUsd, mgMontosLinea,
    mgDiasEnCampania, mgDiasTemporada, mgCostoAlquilerCiclo, mgOcupacionEnCampania,
    mgNombreCanonCampo, mgAlquilerCampoCampania, mgResolverTarifaLabor,
    mgCampaniasDePeriodo, mgSugerirAlquilerDeBoletas, mgDatosFilaAlquilerPanel,
    mgTrabajosImplantacion, mgCostoTotalImplantacion, mgCostoImplantacionPorCampania, mgLineaImplantacion,
    mgCicloVivoEnCampania, mgCicloDuplicado,
    mgRollosHechos, mgLineasRollos, mgLineaPastaje,
    mgLineaCarne, mgAportesMargen, MG_TIPOS_POR_ROLLO,
    mgPorcentajesCiclo, mgArmarReporteCiclo,
    mgIndiferencia, mgIndiferenciaCiclo, mgTextosIndiferencia,
    mgPrecioMercadoGrano, mgPrecioGrano, mgLineaCerrada, mgValsEstadoReporte,
    mgTotalesPorCampo, mgTotalGeneral,
    mgArmarReporteCampania, mgEstadoMargenCiclo,
  };
}
