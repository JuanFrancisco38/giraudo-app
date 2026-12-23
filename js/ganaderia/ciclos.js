// Módulo de ciclos reproductivos — solo lectura, sin HTML.
// Requiere que serviciosAnimal, animalesRodeo, criasInactivas y campanias sean globales (manga.js).

const DIAS_GESTACION = 270;

// ── Helper de fechas locales (evita desfase UTC en strings YYYY-MM-DD) ────────

function fechaLocal(s) {
  if (!s) return null;
  if (s instanceof Date) return s;
  const parts = s.split('-');
  if (parts.length === 3) return new Date(+parts[0], +parts[1] - 1, +parts[2]);
  return new Date(s);
}

// ── Edad del animal ───────────────────────────────────────────────────────────

// Devuelve { dias, meses, texto } o null si no hay fecha o es futura.
function edadAnimal(fechaNac) {
  if (!fechaNac) return null;
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const nac = fechaLocal(fechaNac);
  const dias = Math.floor((hoy - nac) / 86400000);
  if (isNaN(dias) || dias < 0) return null;
  const meses = Math.floor(dias / 30.44);
  let texto;
  if (dias < 90)        texto = `${dias} d (${meses} m)`;
  else if (meses < 24)  texto = `${meses} meses`;
  else {
    const años = Math.floor(meses / 12), resto = meses % 12;
    texto = resto ? `${años} años ${resto} m` : `${años} años`;
  }
  return { dias, meses, texto };
}

// ── Helpers de madre/cría ─────────────────────────────────────────────────────

// Índice de hembras por caravana (texto). Reconstruir con _rebuildMadreIdx() tras cada carga.
let _madreIdx = null;

function _rebuildMadreIdx() {
  _madreIdx = new Map();
  for (const a of animalesRodeo) {
    if (a.sexo !== 'Hembra') continue;
    for (const ref of [a.caravana_interna, a.caravana_electronica]) {
      if (!ref) continue;
      if (!_madreIdx.has(ref)) _madreIdx.set(ref, []);
      _madreIdx.get(ref).push(a);
    }
  }
}

// Busca la madre de una cría por caravana_madre (sin madre_id).
// Devuelve la hembra si es única o si sólo una está en el mismo rodeo; null si ambigua o inexistente.
function madrePorTexto(cria) {
  if (!cria || cria.madre_id) return null;
  const ref = cria.caravana_madre;
  if (!ref) return null;
  const idx = _madreIdx !== null ? _madreIdx : (_rebuildMadreIdx(), _madreIdx);
  const candidatas = idx.get(ref) || [];
  if (candidatas.length === 0) return null;
  if (candidatas.length === 1) return candidatas[0];
  const mismoRodeo = candidatas.filter(a => a.rodeo_id === cria.rodeo_id);
  if (mismoRodeo.length === 1) return mismoRodeo[0];
  return null; // ambigua
}

function madreDe(cria) {
  if (!cria) return null;
  if (cria.madre_id) return animalesRodeo.find(a => a.id === cria.madre_id) || null;
  return madrePorTexto(cria);
}

function criasDe(animal) {
  if (!animal) return [];
  const inact = typeof criasInactivas !== 'undefined' ? criasInactivas : [];
  // Por id directo (activas e inactivas)
  const porId = [
    ...animalesRodeo.filter(a => a.madre_id === animal.id),
    ...inact.filter(a => a.madre_id === animal.id)
  ];
  // Por texto: solo si madrePorTexto resuelve a este animal (evita falsos positivos en caravanas repetidas)
  const ref = animal.caravana_interna || animal.caravana_electronica;
  const porTextoActivas = ref
    ? animalesRodeo.filter(a => !a.madre_id && a.caravana_madre === ref && madrePorTexto(a)?.id === animal.id)
    : [];
  const porTextoInact = ref
    ? inact.filter(a => !a.madre_id && a.caravana_madre === ref && madrePorTexto(a)?.id === animal.id)
    : [];
  // Unión sin repetidos
  const ids = new Set(porId.map(a => a.id));
  const union = [...porId];
  for (const a of [...porTextoActivas, ...porTextoInact]) {
    if (!ids.has(a.id)) { ids.add(a.id); union.push(a); }
  }
  return union;
}

// ── Crías actualmente lactantes ───────────────────────────────────────────────

function criasLactantes(animal) {
  const ciclos = ciclosDeAnimal(animal.id);
  // Crías que ya terminaron: pertenecen a un ciclo cerrado (destete, baja, etc.)
  const criaIdsCerradas = new Set(
    ciclos.filter(c => c.estado === 'parto' && c.fase === 'cerrado' && c.cria)
          .map(c => c.cria.id)
  );
  return criasDe(animal).filter(c =>
    c.activo !== false &&
    (c.categoria === 'Ternero' || c.categoria === 'Ternera') &&
    !criaIdsCerradas.has(c.id)
  );
}

// ── Campaña de un servicio (filtra por rodeo del animal) ─────────────────────

function campaniaDeServicio(fechaServicio, rodeoId) {
  if (!fechaServicio) return null;
  const fSrv = fechaLocal(fechaServicio);
  const candidatas = campanias
    .filter(c => {
      if (!c.fecha_inicio_servicio) return false;
      if (rodeoId && c.rodeo_id && c.rodeo_id !== rodeoId) return false;
      return fechaLocal(c.fecha_inicio_servicio) <= fSrv;
    })
    .sort((a, b) => fechaLocal(b.fecha_inicio_servicio) - fechaLocal(a.fecha_inicio_servicio));
  return candidatas[0] || null;
}

// ── Ciclos de un animal ───────────────────────────────────────────────────────

function ciclosDeAnimal(animalId) {
  const animal = animalesRodeo.find(a => a.id === animalId);
  if (!animal) return [];

  const srvs = serviciosAnimal
    .filter(s => s.animal_id === animalId)
    .slice()
    .sort((a, b) => {
      const da = fechaLocal(a.fecha), db = fechaLocal(b.fecha);
      if (da - db !== 0) return da - db;
      return (a.created_at || '') < (b.created_at || '') ? -1 : 1;
    });

  // Agrupar: cada no-Tacto abre ciclo; Tacto se adhiere al anterior
  const ciclos = [];
  for (const s of srvs) {
    const esTacto = (s.metodo || '').toLowerCase() === 'tacto';
    if (!esTacto || !ciclos.length) {
      const nuevo = { srv: s, tactos: [], filas: [s] };
      if (esTacto) nuevo.tactos.push(s);
      ciclos.push(nuevo);
    } else {
      ciclos[ciclos.length - 1].tactos.push(s);
      ciclos[ciclos.length - 1].filas.push(s);
    }
  }

  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const todasCrias = criasDe(animal);

  // ── Pre-asignación de crías: cada cría va al ciclo más apropiado ──────────
  // Solo ciclos cuyo resultado permite parto (Preñada o Pendiente o sin tacto)
  const puedeSerParto = c => {
    const ultimoTacto = c.tactos.length ? c.tactos[c.tactos.length - 1] : null;
    const res = ultimoTacto?.resultado || c.srv.resultado || 'Pendiente';
    return res === 'Preñada' || res === 'Pendiente';
  };

  // Mapa cria.id → ciclo asignado (índice en ciclos[])
  const criaAsignada = new Map(); // cria.id → índice

  for (const cria of todasCrias) {
    if (!cria.fecha_nacimiento) continue;
    const fNac = fechaLocal(cria.fecha_nacimiento);
    // Candidatos: ciclos que pueden ser parto y cuya ventana incluye la fecha
    const candidatos = ciclos
      .map((c, i) => ({ c, i }))
      .filter(({ c }) => {
        if (!puedeSerParto(c) || !c.srv.fecha) return false;
        // Si ya hay cria_id guardado en alguna fila de este ciclo, no inferir
        if (c.filas.some(f => f.cria_id)) return false;
        const fSrv = fechaLocal(c.srv.fecha);
        const dias = (fNac - fSrv) / 86400000;
        return dias >= 180 && dias <= 340;
      });
    if (!candidatos.length) continue;
    // Si solo hay uno, asignar directo
    // Si hay varios, preferir el que tenga resultado Preñada; si empatan, el más nuevo (mayor índice)
    let elegido = candidatos[0];
    if (candidatos.length > 1) {
      const preñados = candidatos.filter(({ c }) => {
        const ut = c.tactos.length ? c.tactos[c.tactos.length - 1] : null;
        return (ut?.resultado || c.srv.resultado) === 'Preñada';
      });
      if (preñados.length) {
        elegido = preñados[preñados.length - 1]; // más nuevo entre los Preñada
      } else {
        elegido = candidatos[candidatos.length - 1]; // más nuevo en general
      }
    }
    criaAsignada.set(cria.id, elegido.i);
  }

  // ── Asignar cría a ciclos con fecha_parto pero sin cria_id ───────────────────
  // Caso real: parto cargado manualmente sin vincular la cría. Se busca entre
  // todasCrias la que no esté ya tomada (por cria_id explícito) y cuya
  // fecha_nacimiento esté a ≤20 días de fecha_parto. Cada cría se usa una sola vez.
  const criasTomadas = new Set(
    ciclos.flatMap(c => c.filas.filter(f => f.cria_id).map(f => f.cria_id))
  );
  // Mapa cicloIdx → cría vinculada por fecha_parto
  const criaVinculadaPorFecha = new Map(); // ciclo índice → cria
  for (let idx = 0; idx < ciclos.length; idx++) {
    const c = ciclos[idx];
    const filaConParto = c.filas.find(f => f.fecha_parto);
    if (!filaConParto || c.filas.some(f => f.cria_id)) continue; // ya tiene cria_id
    const fParto = fechaLocal(filaConParto.fecha_parto);
    // Candidatas: no tomadas, con fecha_nacimiento ≤20 días de diferencia
    let mejor = null, mejorDelta = Infinity;
    for (const cria of todasCrias) {
      if (!cria.fecha_nacimiento) continue;
      if (criasTomadas.has(cria.id)) continue;
      // Saltar solo si la cría fue inferida para un ciclo DIFERENTE; si fue
      // inferida para este mismo idx, la inferencia no la usará (fecha_parto está)
      if (criaAsignada.has(cria.id) && criaAsignada.get(cria.id) !== idx) continue;
      const delta = Math.abs((fechaLocal(cria.fecha_nacimiento) - fParto) / 86400000);
      if (delta <= 20 && delta < mejorDelta) { mejor = cria; mejorDelta = delta; }
    }
    if (mejor) {
      criaVinculadaPorFecha.set(idx, mejor);
      criasTomadas.add(mejor.id);
    }
  }

  return ciclos.map((c, idx) => {
    const ultimoTacto = c.tactos.length ? c.tactos[c.tactos.length - 1] : null;
    const resultado = ultimoTacto?.resultado || c.srv.resultado || 'Pendiente';

    const filaConParto = c.filas.find(f => f.fecha_parto);
    const fechaParto = filaConParto?.fecha_parto || null;

    const filaConCria = c.filas.find(f => f.cria_id);
    const criaById = filaConCria
      ? (animalesRodeo.find(a => a.id === filaConCria.cria_id) ||
         (typeof criasInactivas !== 'undefined' ? criasInactivas.find(a => a.id === filaConCria.cria_id) : null))
      : null;

    // Cría inferida: solo si este ciclo tiene parto posible y se le asignó una
    let criaInferida = null;
    let partoInferido = false;
    if (!fechaParto && !filaConCria && puedeSerParto(c)) {
      const criaPre = todasCrias.find(cr => criaAsignada.get(cr.id) === idx) || null;
      if (criaPre) { criaInferida = criaPre; partoInferido = true; }
    }

    // Cría vinculada por proximidad de fecha_parto (fecha confirmada, sin cria_id)
    const criaFecha = (!criaById && !criaInferida) ? (criaVinculadaPorFecha.get(idx) || null) : null;

    const cria = criaById || criaInferida || criaFecha;
    const fechaPartoEfectiva = fechaParto ||
      (partoInferido && cria?.fecha_nacimiento ? cria.fecha_nacimiento : null);

    // Estado
    let estado;
    if (fechaPartoEfectiva || partoInferido) estado = 'parto';
    else if (resultado === 'Abortó')          estado = 'aborto';
    else if (resultado === 'Vacía' || resultado === 'Repetidora') estado = 'vacia';
    else if (resultado === 'Preñada')         estado = 'preñada';
    else                                      estado = 'pendiente';

    const enGestacion = estado === 'preñada' || estado === 'pendiente';

    // Cierre
    let fechaCierre = c.srv.fecha_cierre || null;
    let motivoCierre = c.srv.motivo_cierre || null;
    let cierreInferido = false;

    if (estado === 'aborto') {
      const fTacto = ultimoTacto?.fecha_tacto || ultimoTacto?.fecha || c.srv.fecha_tacto || c.srv.fecha;
      fechaCierre = fechaCierre || fTacto;
      motivoCierre = motivoCierre || 'Aborto';
    } else if (estado === 'vacia') {
      const fTacto = ultimoTacto?.fecha_tacto || ultimoTacto?.fecha || c.srv.fecha_tacto || c.srv.fecha;
      fechaCierre = fechaCierre || fTacto;
      motivoCierre = motivoCierre || 'Vacía';
    } else if (estado === 'parto' && !fechaCierre) {
      if (cria) {
        const criaSigueAlPie = cria.activo !== false && (cria.categoria === 'Ternero' || cria.categoria === 'Ternera');
        if (!criaSigueAlPie) {
          cierreInferido = true;
          motivoCierre = cria.activo === false ? 'Cría muerta o vendida' : 'Destete';
        }
      }
    }

    const fase = enGestacion ? 'gestacion'
      : (estado === 'parto' && !fechaCierre && !cierreInferido) ? 'lactancia'
      : 'cerrado';

    // fpp
    let fpp = null;
    if (c.srv.fecha && !(c.srv.metodo === 'Toro suelto' && c.srv.meses_gestacion_tacto == null)) {
      const fSrv = fechaLocal(c.srv.fecha);
      fpp = new Date(fSrv.getTime() + DIAS_GESTACION * 86400000);
    }

    const diasGest   = c.srv.fecha ? Math.floor((hoy - fechaLocal(c.srv.fecha)) / 86400000) : null;
    const diasParaParto = fpp ? Math.floor((fpp - hoy) / 86400000) : null;

    const campObj = c.srv.campania_id
      ? campanias.find(ca => ca.id === c.srv.campania_id)
      : campaniaDeServicio(c.srv.fecha, animal.rodeo_id);

    return {
      id:            c.srv.id,
      srv:           c.srv,
      tactos:        c.tactos,
      filas:         c.filas,
      fechaServicio: c.srv.fecha,
      resultado,
      fechaParto,
      fechaPartoEfectiva,
      cria,
      partoInferido,
      estado,
      enGestacion,
      fase,
      fechaCierre,
      motivoCierre,
      cierreInferido,
      fpp,
      diasGest,
      diasParaParto,
      campaniaId: campObj?.id || null,
    };
  });
}

// ── Estado reproductivo de la vaca (solo del ciclo más nuevo) ─────────────────

function estadoReproductivo(animalId) {
  const ciclos = ciclosDeAnimal(animalId);
  if (!ciclos.length) return { etiqueta: 'Sin registro', ciclo: null, vencida: false, detalle: '' };

  const ciclo = ciclos[ciclos.length - 1];
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);

  const fmtD = f => {
    if (!f) return '—';
    const d = fechaLocal(f);
    return String(d.getDate()).padStart(2,'0') + '/' + String(d.getMonth()+1).padStart(2,'0') + '/' + String(d.getFullYear()).slice(-2);
  };

  switch (ciclo.estado) {
    case 'parto': {
      const diasDesde = ciclo.fechaPartoEfectiva ? Math.floor((hoy - fechaLocal(ciclo.fechaPartoEfectiva)) / 86400000) : null;
      const detalle = ciclo.fechaPartoEfectiva
        ? `Parió ${fmtD(ciclo.fechaPartoEfectiva)} · hace ${diasDesde} días${ciclo.partoInferido ? ' · sin confirmar' : ''}`
        : '';
      return { etiqueta: 'Vacía', ciclo, vencida: false, detalle, partoSinConfirmar: ciclo.partoInferido };
    }
    case 'aborto':
      return { etiqueta: 'Abortó', ciclo, vencida: false, detalle: '' };
    case 'vacia':
      return { etiqueta: 'Vacía', ciclo, vencida: false, detalle: '' };
    case 'preñada': {
      const vencida = ciclo.fpp ? (hoy > ciclo.fpp) : false;
      return { etiqueta: 'Preñada', ciclo, vencida, detalle: '' };
    }
    case 'pendiente':
      return { etiqueta: 'Pendiente', ciclo, vencida: false, detalle: '' };
    default:
      return { etiqueta: 'Sin registro', ciclo, vencida: false, detalle: '' };
  }
}

// Compatibilidad: reemplaza la función vieja en manga.js
function estadoReprodAnimal(animalId) {
  return estadoReproductivo(animalId).etiqueta;
}

// Ids de los animales preñados hoy, para pantallas que no pasan por Ganadería (stock de Proyecciones).
// Presta los datos a los globales de este módulo solo mientras calcula: es sincrónico y los devuelve al salir.
function idsPrenadas(animales, servicios) {
  const previos = [animalesRodeo, serviciosAnimal, criasInactivas];
  animalesRodeo = animales.filter(a => a.activo !== false);
  serviciosAnimal = servicios;
  criasInactivas = animales.filter(a => a.activo === false);
  _rebuildMadreIdx();
  try {
    const conServicio = new Set(servicios.map(s => s.animal_id));
    return new Set(animalesRodeo.filter(a => conServicio.has(a.id) && estadoReprodAnimal(a.id) === 'Preñada').map(a => a.id));
  } finally {
    [animalesRodeo, serviciosAnimal, criasInactivas] = previos;
    _rebuildMadreIdx();
  }
}

// ── Regla de vida reproductiva ────────────────────────────────────────────────
// Una hembra tiene vida reproductiva desde Vaquillona.
// Si por error de categoría ya tiene servicios, también cuenta (no esconder datos).
function tieneVidaReproductiva(a) {
  if (!a || a.sexo !== 'Hembra') return false;
  if (a.categoria === 'Vaquillona' || a.categoria === 'Vaca') return true;
  return serviciosAnimal.some(s => s.animal_id === a.id);
}

// ── Resumen de parición por dos grupos (tarjetas de rodeo y PDF) ──────────────
//
// Devuelve { paricion, servicio }:
//   paricion: { nombre, vacas, parieron, faltan, vencidas, lactando } | null
//   servicio: { nombre, vacas, preniadas, esperanTacto, vacias }     | null
//
// Si hay campaña activa con fecha_inicio_servicio:
//   corte = fecha_inicio_servicio de la campaña activa
//   Grupo Parición = ciclos con fechaServicio en [corte − 425d, corte)
//   Grupo Servicio = ciclos con fechaServicio >= corte
// Si no hay campaña activa → un solo grupo "Parición" con ventana 425 días.
//
// Por vaca: se usa el ciclo más nuevo dentro del grupo (repetidora no suma doble).
function resumenParicion(vacas, rodeoId) {
  const campActiva = campanias.find(c => c.rodeo_id === rodeoId && c.activa && c.fecha_inicio_servicio);
  const hoy = new Date(); hoy.setHours(0,0,0,0);

  if (!campActiva) {
    // Comportamiento previo: un solo renglón, ventana 425 días
    let servidas = 0, parieron = 0, faltan = 0, vencidas = 0, lactando = 0;
    for (const vaca of vacas) {
      const ciclosVaca = ciclosDeAnimal(vaca.id);
      const enVentana = ciclosVaca.filter(c =>
        c.fechaServicio && (hoy - fechaLocal(c.fechaServicio)) / 86400000 <= 425
      );
      if (!enVentana.length) continue;
      const ciclo = enVentana[enVentana.length - 1]; // más nuevo
      servidas++;
      if (ciclo.estado === 'parto') parieron++;
      if (ciclo.enGestacion) {
        faltan++;
        if (ciclo.fpp && hoy > ciclo.fpp) vencidas++;
      }
      if (criasLactantes(vaca).length > 0) lactando++;
    }
    if (!servidas) return { paricion: null, servicio: null };
    return {
      paricion: { nombre: null, vacas: servidas, parieron, faltan, vencidas, lactando },
      servicio: null,
    };
  }

  const corte = fechaLocal(campActiva.fecha_inicio_servicio);
  const corteMs = corte.getTime();
  const ventanaMs = 425 * 86400000;

  // Acumuladores Parición (campaña anterior al corte)
  let pVacas = 0, pParieron = 0, pFaltan = 0, pVencidas = 0, pLactando = 0;
  let pNombreCamp = null;
  // Acumuladores Servicio (campaña activa >= corte)
  let sVacas = 0, sPrenadas = 0, sEsperan = 0, sVacias = 0;

  for (const vaca of vacas) {
    const ciclosVaca = ciclosDeAnimal(vaca.id);

    // Grupo Parición: ciclos cuya fechaServicio está en [corte − 425d, corte)
    const ciclosPar = ciclosVaca.filter(c => {
      if (!c.fechaServicio) return false;
      const ms = fechaLocal(c.fechaServicio).getTime();
      return ms >= (corteMs - ventanaMs) && ms < corteMs;
    });
    if (ciclosPar.length) {
      const ciclo = ciclosPar[ciclosPar.length - 1]; // más nuevo del grupo
      pVacas++;
      if (ciclo.estado === 'parto') pParieron++;
      if (ciclo.enGestacion) {
        pFaltan++;
        if (ciclo.fpp && hoy > ciclo.fpp) pVencidas++;
      }
      if (criasLactantes(vaca).length > 0) pLactando++;
      // Nombre de campaña: tomamos el primero que encontremos
      if (!pNombreCamp && ciclo.campaniaId) {
        const camp = campanias.find(c => c.id === ciclo.campaniaId);
        if (camp?.nombre) pNombreCamp = camp.nombre;
      }
    }

    // Grupo Servicio: ciclos cuya fechaServicio >= corte
    const ciclosSrv = ciclosVaca.filter(c => {
      if (!c.fechaServicio) return false;
      return fechaLocal(c.fechaServicio).getTime() >= corteMs;
    });
    if (ciclosSrv.length) {
      const ciclo = ciclosSrv[ciclosSrv.length - 1];
      sVacas++;
      if (ciclo.resultado === 'Preñada' && ciclo.enGestacion) sPrenadas++;
      else if (ciclo.estado === 'pendiente')                   sEsperan++;
      else if (ciclo.estado === 'vacia' || ciclo.resultado === 'Repetidora') sVacias++;
      else if (ciclo.estado === 'parto') pParieron++; // parió + nuevo ciclo servicio: cuenta en ambos lados
    }
  }

  const paricion = pVacas > 0 ? {
    nombre: pNombreCamp || campActiva.nombre?.replace(/[^0-9/]/g, '') || 'Campaña anterior',
    vacas: pVacas, parieron: pParieron, faltan: pFaltan, vencidas: pVencidas, lactando: pLactando,
  } : null;

  const servicio = sVacas > 0 ? {
    nombre: campActiva.nombre || null,
    vacas: sVacas, preniadas: sPrenadas, esperanTacto: sEsperan, vacias: sVacias,
  } : null;

  return { paricion, servicio };
}

// Alias para código que llama a la firma antigua resumenParicion(vacas, campActivaId)
// Se mantiene por si queda algún llamado con el id directo (no debería quedar ninguno).
function _resumenParicionLegacy(vacas, campActivaId) {
  const camp = campActivaId ? campanias.find(c => c.id === campActivaId) : null;
  return resumenParicion(vacas, camp?.rodeo_id || null);
}
