// ── Informe del trabajo (Excel / PDF) ────────────────────────────────────────
// Punto de entrada: abrirModalInforme(novedadId)
// Depende de: ciclos.js, manga.js globals, exportar.js (exportarXlsx)

// Columnas comunes siempre disponibles
const COLS_BASE = [
  { id: 'caravana_interna',    label: 'Caravana interna',    def: true },
  { id: 'caravana_electronica',label: 'Caravana electrónica',def: false },
  { id: 'categoria',           label: 'Categoría',           def: true },
  { id: 'raza',                label: 'Raza',                def: false },
  { id: 'sexo',                label: 'Sexo',                def: false },
  { id: 'edad',                label: 'Edad',                def: false },
];

// Columnas específicas por tipo/subtipo
const COLS_TIPO = {
  'Tacto / Preñez': [
    { id: 'fecha_servicio', label: 'Fecha servicio', def: true },
    { id: 'metodo',         label: 'Método',         def: true },
    { id: 'toro',           label: 'Toro / Semen',   def: true },
    { id: 'dias_gest',      label: 'Días de gest.',  def: true },
    { id: 'resultado',      label: 'Resultado',      def: true },
    { id: 'fecha_tacto',    label: 'Fecha del tacto',def: true },
    { id: 'meses',          label: 'Meses (toro suelto)', def: false },
    { id: 'fpp',            label: 'Parto probable', def: true },
    { id: 'observacion',    label: 'Observación',    def: true },
  ],
  'Inseminación (IATF)': [
    { id: 'metodo',      label: 'Método',       def: true },
    { id: 'toro',        label: 'Toro / Semen', def: true },
    { id: 'observacion', label: 'Observación',  def: true },
  ],
  'Servicio': [
    { id: 'metodo',      label: 'Método',       def: true },
    { id: 'toro',        label: 'Toro / Semen', def: true },
    { id: 'observacion', label: 'Observación',  def: true },
  ],
  '_sanidad': [
    { id: 'producto',    label: 'Producto',    def: true },
    { id: 'dosis',       label: 'Dosis',       def: true },
    { id: 'observacion', label: 'Observación', def: true },
  ],
  'Pesada': [
    { id: 'peso',        label: 'Peso (kg)',   def: true },
    { id: 'peso_ant',    label: 'Peso ant.',   def: true },
    { id: 'ganancia',    label: 'Ganancia',    def: true },
    { id: 'gdp',         label: 'GDP (kg/d)',  def: true },
  ],
  'Nacimiento': [
    { id: 'cria_caravana_interna',    label: 'Cría — caravana int.',  def: true },
    { id: 'cria_caravana_electronica',label: 'Cría — caravana elec.', def: false },
    { id: 'cria_sexo',   label: 'Sexo cría',     def: true },
    { id: 'nacio_muerto',label: 'Estado',         def: true },
    // madre usa columnas base (caravana_interna = madre)
  ],
  'Destete': [
    { id: 'cria_caravana_interna',    label: 'Ternero — caravana int.',  def: true },
    { id: 'cria_caravana_electronica',label: 'Ternero — caravana elec.', def: false },
    { id: 'cat_anterior', label: 'Cat. anterior', def: true },
    { id: 'cat_nueva',    label: 'Cat. nueva',    def: true },
    { id: 'rodeo_origen', label: 'Rodeo origen',  def: true },
    { id: 'rodeo_destino',label: 'Rodeo destino', def: true },
    { id: 'edad',         label: 'Edad',          def: false },
    { id: 'ultimo_peso',  label: 'Último peso',   def: true },
  ],
  'Aborto': [
    { id: 'fecha_servicio', label: 'Fecha servicio', def: true },
    { id: 'toro',           label: 'Toro / Semen',   def: true },
    { id: 'dias_gest',      label: 'Días de gest.',  def: true },
  ],
  '_baja': [
    { id: 'ultimo_peso', label: 'Último peso', def: true },
    { id: 'motivo',      label: 'Motivo',      def: true },
  ],
  'Ingreso': [
    { id: 'procedencia', label: 'Procedencia', def: true },
  ],
  'Traslado': [
    { id: 'rodeo_origen',  label: 'Rodeo origen',  def: true },
    { id: 'rodeo_destino', label: 'Rodeo destino', def: true },
  ],
  'Cambio de categoría': [
    { id: 'cat_anterior',  label: 'Cat. anterior',  def: true },
    { id: 'cat_nueva',     label: 'Cat. nueva',     def: true },
    { id: 'rodeo_destino', label: 'Rodeo destino',  def: false },
  ],
  '_toros': [
    { id: 'rodeo_contraparte', label: 'Rodeo origen/destino', def: true },
    { id: 'fecha_retiro',      label: 'Fecha retiro est.',    def: false },
  ],
};

function _colsParaTipo(tipo, subtipo) {
  const sub = subtipo || tipo;
  if (sub === 'Tacto / Preñez')       return COLS_TIPO['Tacto / Preñez'];
  if (sub === 'Inseminación (IATF)')  return COLS_TIPO['Inseminación (IATF)'];
  if (sub === 'Servicio')             return COLS_TIPO['Servicio'];
  if (tipo === 'Pesada')              return COLS_TIPO['Pesada'];
  if (tipo === 'Nacimiento')          return COLS_TIPO['Nacimiento'];
  if (tipo === 'Destete')             return COLS_TIPO['Destete'];
  if (tipo === 'Aborto')              return COLS_TIPO['Aborto'];
  if (tipo === 'Muerte' || tipo === 'Venta / Salida') return COLS_TIPO['_baja'];
  if (tipo === 'Ingreso')             return COLS_TIPO['Ingreso'];
  if (tipo === 'Traslado')            return COLS_TIPO['Traslado'];
  if (tipo === 'Cambio de categoría') return COLS_TIPO['Cambio de categoría'];
  if (tipo === 'Entrada de toros' || tipo === 'Retiro de toros') return COLS_TIPO['_toros'];
  return COLS_TIPO['_sanidad'];
}

// ── Modal ─────────────────────────────────────────────────────────────────────

function abrirModalInforme(novedadId) {
  const nov = novedadesGanaderas.find(n => n.id === novedadId);
  if (!nov) return;
  const rodeo  = rodeos.find(r => r.id === nov.rodeo_id);
  const titulo = nov.subtipo || nov.tipo || '—';
  const colsEsp = _colsParaTipo(nov.tipo, nov.subtipo);

  // Para nacimiento/destete las columnas base representan la MADRE; las de la cría están en colsEsp
  const esPorMadre = nov.tipo === 'Nacimiento' || nov.tipo === 'Destete';
  const baseLabel  = esPorMadre ? 'Madre — ' : '';
  const todasCols = [
    ...COLS_BASE.map(c => ({ ...c, label: baseLabel + c.label })),
    ...colsEsp,
  ];

  const checkboxes = todasCols.map(c => `
    <label style="display:flex;align-items:center;gap:6px;font-size:13px;cursor:pointer;padding:2px 0">
      <input type="checkbox" id="inf-col-${c.id}" ${c.def ? 'checked' : ''}>
      ${c.label}
    </label>`).join('');

  const existing = document.getElementById('modal-informe-wrap');
  if (existing) existing.remove();

  const wrap = document.createElement('div');
  wrap.id = 'modal-informe-wrap';
  wrap.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9999;display:flex;align-items:center;justify-content:center';
  wrap.innerHTML = `
    <div style="background:var(--blanco);border:1px solid var(--gris-borde);border-radius:12px;padding:24px;min-width:320px;max-width:480px;width:90%;box-shadow:0 8px 32px rgba(0,0,0,.25);max-height:90vh;overflow-y:auto">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px">
        <strong style="font-size:15px">📄 Informe del trabajo</strong>
        <button onclick="document.getElementById('modal-informe-wrap').remove()"
          style="background:none;border:none;font-size:20px;cursor:pointer;color:var(--texto-suave)">✕</button>
      </div>
      <div style="font-size:13px;color:var(--texto-suave);margin-bottom:12px">
        ${titulo} · ${fmtFecha(nov.fecha)} · ${rodeo?.nombre || '—'}
      </div>
      <div style="font-size:12px;font-weight:600;margin-bottom:6px;color:var(--texto-suave)">COLUMNAS</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:0 12px;margin-bottom:16px">
        ${checkboxes}
      </div>
      <div style="display:flex;gap:10px;justify-content:flex-end">
        <button class="btn btn-secondary" style="font-size:13px"
          onclick="_descargarInformeXlsx('${novedadId}')">📊 Excel</button>
        <button class="btn btn-primary" style="font-size:13px"
          onclick="_abrirInformePdf('${novedadId}')">🖨️ PDF / Imprimir</button>
      </div>
    </div>`;
  document.body.appendChild(wrap);
  wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
}

function _colsSeleccionadas(tipo, subtipo) {
  const colsEsp = _colsParaTipo(tipo, subtipo);
  const esPorMadre = tipo === 'Nacimiento' || tipo === 'Destete';
  const baseLabel  = esPorMadre ? 'Madre — ' : '';
  const todasCols = [
    ...COLS_BASE.map(c => ({ ...c, label: baseLabel + c.label })),
    ...colsEsp,
  ];
  return todasCols.filter(c => document.getElementById(`inf-col-${c.id}`)?.checked);
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function _datosAnimalBase(animal) {
  if (!animal) return { caravana_interna: '—', caravana_electronica: '—', categoria: '—', raza: '—', sexo: '—', edad: '—' };
  const nacimiento = animal.fecha_nacimiento ? fechaLocal(animal.fecha_nacimiento) : null;
  const hoy = new Date();
  let edadStr = '—';
  if (nacimiento) {
    const meses = Math.floor((hoy - nacimiento) / (30.44 * 86400000));
    edadStr = meses >= 24 ? `${Math.floor(meses/12)} años` : `${meses} meses`;
  }
  return {
    caravana_interna:    animal.caravana_interna    || '—',
    caravana_electronica:animal.caravana_electronica|| '—',
    categoria:           animal.categoria            || '—',
    raza:                animal.raza                 || '—',
    sexo:                animal.sexo                 || '—',
    edad:                edadStr,
  };
}

function _sortAnimal(a, b) {
  const numA = parseInt((a?.caravana_interna || '').replace(/\D/g, '')) || 0;
  const numB = parseInt((b?.caravana_interna || '').replace(/\D/g, '')) || 0;
  return numA - numB;
}

function _ultimoPeso(animalId) {
  const pesadas = pesadasAnimal.filter(p => p.animal_id === animalId).sort((a, b) => b.fecha.localeCompare(a.fecha));
  return pesadas[0]?.peso_kg != null ? pesadas[0].peso_kg + ' kg' : '—';
}

const _SIN_LISTA = '⚠ Este informe no tiene la lista de animales porque se cargó antes de que el sistema la guardara.';

// ── Recolectores por tipo ─────────────────────────────────────────────────────

function _datosInformeTacto(nov) {
  const tactos = nov.detalle?.tactos || [];
  const rows = [];

  for (const t of tactos) {
    const animal = animalesRodeo.find(a => a.id === t.animal_id) || (() => {
      const srv = serviciosAnimal.find(s => s.id === t.servicio_id);
      return srv ? animalesRodeo.find(a => a.id === srv.animal_id) : null;
    })();
    const srv = serviciosAnimal.find(s => s.id === t.servicio_id);
    if (!animal && !srv) continue;

    const resultado   = t.resultado_nuevo   ?? srv?.resultado        ?? '—';
    const fechaTacto  = t.fecha_tacto_nueva ?? srv?.fecha_tacto      ?? null;
    const obsRow      = t.observacion       ?? srv?.observaciones    ?? '';
    const mesesRow    = t.meses             ?? srv?.meses_gestacion_tacto ?? null;
    const fechaSrv    = srv?.fecha          ?? null;
    const metodo      = srv?.metodo         ?? '—';
    const toro        = srv?.toro           ?? '—';

    let diasGest = null;
    if (fechaSrv && fechaTacto) diasGest = Math.floor((fechaLocal(fechaTacto) - fechaLocal(fechaSrv)) / 86400000);
    let fpp = null;
    if (fechaSrv) {
      const d = new Date(fechaLocal(fechaSrv).getTime() + 270 * 86400000);
      fpp = d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
    }

    rows.push({ _animal: animal, ...(_datosAnimalBase(animal)),
      fecha_servicio: fechaSrv || '—', metodo, toro,
      dias_gest: diasGest != null ? diasGest : '—',
      resultado, fecha_tacto: fechaTacto || '—',
      meses: mesesRow != null ? mesesRow : '—',
      fpp: fpp || '—', observacion: obsRow || '—',
    });
  }

  rows.sort((a, b) => _sortAnimal(a._animal, b._animal));
  const prenadas    = rows.filter(r => r.resultado === 'Preñada').length;
  const vacias      = rows.filter(r => r.resultado === 'Vacía').length;
  const repetidoras = rows.filter(r => r.resultado === 'Repetidora').length;
  const sinCambio   = rows.length - prenadas - vacias - repetidoras;
  const pct         = rows.length ? Math.round(prenadas / rows.length * 100) : 0;
  return { rows, resumen: [
    ['Preñadas', prenadas], ['Vacías', vacias], ['Repetidoras', repetidoras],
    ['Sin cambio / pendiente', sinCambio], ['% preñez sobre tactadas', `${pct}%`],
  ]};
}

function _datosInformeInseminacion(nov) {
  const srvs = serviciosAnimal.filter(s => s.novedad_id === nov.id);
  const rows = srvs.map(s => {
    const a = animalesRodeo.find(x => x.id === s.animal_id);
    return { _animal: a, ...(_datosAnimalBase(a)), metodo: s.metodo || '—', toro: s.toro || '—', observacion: s.observaciones || '—' };
  });
  rows.sort((a, b) => _sortAnimal(a._animal, b._animal));
  const porToro = {};
  for (const r of rows) { const k = r.toro || '—'; porToro[k] = (porToro[k] || 0) + 1; }
  return { rows, resumen: Object.entries(porToro).map(([t, n]) => [t, n]) };
}

function _datosInformeSanidad(nov) {
  const items = sanidadAnimal.filter(s => s.novedad_id === nov.id);
  const rows = items.map(s => {
    const a = animalesRodeo.find(x => x.id === s.animal_id);
    return { _animal: a, ...(_datosAnimalBase(a)), producto: s.producto || '—', dosis: s.dosis || '—', observacion: s.observaciones || '—' };
  });
  rows.sort((a, b) => _sortAnimal(a._animal, b._animal));
  const porProd = {};
  for (const r of rows) { const k = r.producto || '—'; porProd[k] = (porProd[k] || 0) + 1; }
  return { rows, resumen: Object.entries(porProd).map(([p, n]) => [p, n]), sinListaNota: !items.length ? _SIN_LISTA : null };
}

function _datosInformePesada(nov) {
  const conNovId = pesadasAnimal.filter(p => p.novedad_id === nov.id);
  let pesadas = conNovId.length ? conNovId : (() => {
    const ids = new Set(animalesRodeo.filter(a => a.rodeo_id === nov.rodeo_id).map(a => a.id));
    return pesadasAnimal.filter(p => p.fecha === nov.fecha && ids.has(p.animal_id));
  })();

  const rows = pesadas.map(p => {
    const a = animalesRodeo.find(x => x.id === p.animal_id);
    const ants = pesadasAnimal.filter(x => x.animal_id === p.animal_id && x.fecha < p.fecha).sort((a, b) => b.fecha.localeCompare(a.fecha));
    const ant = ants[0] || null;
    const gan = ant ? p.peso_kg - ant.peso_kg : null;
    let gdp = null;
    if (ant && gan != null) {
      const dias = Math.floor((fechaLocal(p.fecha) - fechaLocal(ant.fecha)) / 86400000);
      if (dias > 0) gdp = (gan / dias).toFixed(2);
    }
    return { _animal: a, ...(_datosAnimalBase(a)),
      peso: p.peso_kg != null ? p.peso_kg : '—',
      peso_ant: ant ? ant.peso_kg : '—',
      ganancia: gan != null ? (gan >= 0 ? '+' : '') + gan.toFixed(1) : '—',
      gdp: gdp != null ? gdp : '—',
    };
  });
  rows.sort((a, b) => _sortAnimal(a._animal, b._animal));
  const pesos = rows.map(r => typeof r.peso === 'number' ? r.peso : null).filter(v => v != null);
  const resumen = pesos.length ? [
    ['Promedio', (pesos.reduce((s, v) => s + v, 0) / pesos.length).toFixed(1) + ' kg'],
    ['Mínimo', Math.min(...pesos).toFixed(1) + ' kg'],
    ['Máximo', Math.max(...pesos).toFixed(1) + ' kg'],
  ] : [];
  return { rows, resumen, sinListaNota: !conNovId.length ? 'Pesada anterior al registro de novedad_id — se muestran pesadas del rodeo de esa fecha.' : null };
}

function _datosInformeNacimiento(nov) {
  const nacimientos = nov.detalle?.nacimientos || [];
  if (!nacimientos.length) return { rows: [], resumen: [], sinListaNota: _SIN_LISTA };
  const rows = nacimientos.map(n => {
    const madre  = animalesRodeo.find(a => a.id === n.madre_id);
    const cria   = animalesRodeo.find(a => a.id === n.cria_id);
    return {
      _animal: madre,
      ...(_datosAnimalBase(madre)),
      cria_caravana_interna:    cria?.caravana_interna    || n.caravana || '—',
      cria_caravana_electronica:cria?.caravana_electronica|| '—',
      cria_sexo:    n.sexo   || '—',
      nacio_muerto: n.nacio_muerto ? 'Muerto' : 'Vivo',
    };
  });
  rows.sort((a, b) => _sortAnimal(a._animal, b._animal));
  const machos   = rows.filter(r => r.cria_sexo === 'Macho').length;
  const hembras  = rows.filter(r => r.cria_sexo === 'Hembra').length;
  const muertos  = rows.filter(r => r.nacio_muerto === 'Muerto').length;
  return { rows, resumen: [['Machos', machos], ['Hembras', hembras], ['Muertos al nacer', muertos]] };
}

function _datosInformeDestete(nov) {
  const terneros = nov.detalle?.terneros || [];
  if (!terneros.length) return { rows: [], resumen: [], sinListaNota: _SIN_LISTA };
  const destino = rodeos.find(r => r.id === nov.detalle?.destino_rodeo_id || terneros[0]?.rodeo_id_origen);
  const rows = terneros.map(t => {
    const a       = animalesRodeo.find(x => x.id === t.id);
    const madre   = a ? madreDe(a) : null;
    const oriRodeo = rodeos.find(r => r.id === t.rodeo_id_origen)?.nombre || '—';
    // rodeo destino: tomamos el primer cicloLact si no, del movimiento
    const destRodeo = a ? (rodeos.find(r => r.id === a.rodeo_id)?.nombre || '—') : '—';
    return {
      _animal: madre,
      ...(_datosAnimalBase(madre)),
      cria_caravana_interna:    a?.caravana_interna    || '—',
      cria_caravana_electronica:a?.caravana_electronica|| '—',
      cat_anterior: t.categoria_anterior || '—',
      cat_nueva:    a?.categoria          || '—',
      rodeo_origen: oriRodeo,
      rodeo_destino:destRodeo,
      edad:         _datosAnimalBase(a).edad,
      ultimo_peso:  a ? _ultimoPeso(a.id) : '—',
    };
  });
  rows.sort((a, b) => _sortAnimal(a._animal, b._animal));
  const pesos = rows.map(r => parseFloat(r.ultimo_peso)).filter(v => !isNaN(v));
  const resumen = [
    ['Cantidad', rows.length],
    ...(pesos.length ? [['Peso promedio', (pesos.reduce((s,v)=>s+v,0)/pesos.length).toFixed(1) + ' kg']] : []),
  ];
  return { rows, resumen };
}

function _datosInformeAborto(nov) {
  const abortos = nov.detalle?.abortos || [];
  if (!abortos.length) return { rows: [], resumen: [], sinListaNota: _SIN_LISTA };
  const rows = abortos.map(ab => {
    const madre = animalesRodeo.find(a => a.id === ab.madre_id);
    const srv   = serviciosAnimal.find(s => s.id === ab.servicio_id);
    let diasGest = '—';
    if (srv?.fecha && nov.fecha) diasGest = Math.floor((fechaLocal(nov.fecha) - fechaLocal(srv.fecha)) / 86400000);
    return {
      _animal: madre,
      ...(_datosAnimalBase(madre)),
      fecha_servicio: srv?.fecha || '—',
      toro:           srv?.toro  || '—',
      dias_gest:      diasGest,
    };
  });
  rows.sort((a, b) => _sortAnimal(a._animal, b._animal));
  return { rows, resumen: [['Abortos registrados', rows.length]] };
}

function _datosInformeBaja(nov) {
  const animales = nov.detalle?.animales || [];
  if (!animales.length) return { rows: [], resumen: [], sinListaNota: _SIN_LISTA };
  const motivo = nov.descripcion?.split(':')[0] || nov.tipo;
  const rows = animales.map(item => {
    const a = animalesRodeo.find(x => x.id === item.id);
    return {
      _animal: a,
      ...(_datosAnimalBase(a)),
      ultimo_peso: a ? _ultimoPeso(a.id) : '—',
      motivo: a?.motivo_baja || motivo || '—',
    };
  });
  rows.sort((a, b) => _sortAnimal(a._animal, b._animal));
  // Resumen por categoría
  const porCat = {};
  for (const r of rows) { const k = r.categoria || '—'; porCat[k] = (porCat[k] || 0) + 1; }
  return { rows, resumen: [['Total', rows.length], ...Object.entries(porCat).map(([c, n]) => [c, n])] };
}

function _datosInformeIngreso(nov) {
  const animales = nov.detalle?.animales || [];
  if (!animales.length) return { rows: [], resumen: [], sinListaNota: _SIN_LISTA };
  const rows = animales.map(item => {
    const a = animalesRodeo.find(x => x.id === item.id);
    return { _animal: a, ...(_datosAnimalBase(a)), procedencia: item.procedencia || '—' };
  });
  rows.sort((a, b) => _sortAnimal(a._animal, b._animal));
  const porCat = {};
  for (const r of rows) { const k = r.categoria || '—'; porCat[k] = (porCat[k] || 0) + 1; }
  return { rows, resumen: [['Total', rows.length], ...Object.entries(porCat).map(([c, n]) => [c, n])] };
}

function _datosInformeTraslado(nov) {
  const animales = nov.detalle?.animales || [];
  if (!animales.length) return { rows: [], resumen: [], sinListaNota: _SIN_LISTA };
  const rows = animales.map(item => {
    const a = animalesRodeo.find(x => x.id === item.id);
    return {
      _animal: a,
      ...(_datosAnimalBase(a)),
      rodeo_origen:  rodeos.find(r => r.id === item.rodeo_origen_id)?.nombre  || '—',
      rodeo_destino: rodeos.find(r => r.id === item.rodeo_destino_id)?.nombre || '—',
    };
  });
  rows.sort((a, b) => _sortAnimal(a._animal, b._animal));
  return { rows, resumen: [['Total trasladados', rows.length]] };
}

function _datosInformeCambioCategoria(nov) {
  const animales = nov.detalle?.animales || [];
  if (!animales.length) return { rows: [], resumen: [], sinListaNota: _SIN_LISTA };
  const rows = animales.map(item => {
    const a = animalesRodeo.find(x => x.id === item.id);
    return {
      _animal: a,
      ...(_datosAnimalBase(a)),
      cat_anterior:  item.categoria_anterior || '—',
      cat_nueva:     item.categoria_nueva    || '—',
      rodeo_destino: rodeos.find(r => r.id === item.rodeo_destino_id)?.nombre || '—',
    };
  });
  rows.sort((a, b) => _sortAnimal(a._animal, b._animal));
  return { rows, resumen: [['Total', rows.length]] };
}

function _datosInformeToros(nov) {
  const toros = nov.detalle?.toros || [];
  // Para Entrada: rodeo_origen; para Retiro: rodeo_destino
  const contraparte = nov.tipo === 'Entrada de toros'
    ? rodeos.find(r => r.id === nov.detalle?.rodeo_origen_id)?.nombre || '—'
    : rodeos.find(r => r.id === nov.detalle?.rodeo_destino_id)?.nombre || '—';
  const fechaRetiro = nov.detalle?.fecha_retiro_estimada || null;

  const rows = toros.map(car => ({
    _animal: null,
    caravana_interna: car, caravana_electronica: '—', categoria: '—', raza: '—', sexo: '—', edad: '—',
    rodeo_contraparte: contraparte,
    fecha_retiro: fechaRetiro ? _fmtFechaDDMMYYYY(fechaRetiro) : '—',
  }));

  return { rows, resumen: [['Toros', rows.length]] };
}

function _recolectarDatos(nov) {
  const sub = nov.subtipo || '';
  if (sub === 'Tacto / Preñez')                                   return _datosInformeTacto(nov);
  if (sub === 'Inseminación (IATF)' || sub === 'Servicio')        return _datosInformeInseminacion(nov);
  if (nov.tipo === 'Pesada')                                       return _datosInformePesada(nov);
  if (nov.tipo === 'Nacimiento')                                   return _datosInformeNacimiento(nov);
  if (nov.tipo === 'Destete')                                      return _datosInformeDestete(nov);
  if (nov.tipo === 'Aborto')                                       return _datosInformeAborto(nov);
  if (nov.tipo === 'Muerte' || nov.tipo === 'Venta / Salida')     return _datosInformeBaja(nov);
  if (nov.tipo === 'Ingreso')                                      return _datosInformeIngreso(nov);
  if (nov.tipo === 'Traslado')                                     return _datosInformeTraslado(nov);
  if (nov.tipo === 'Cambio de categoría')                         return _datosInformeCambioCategoria(nov);
  if (nov.tipo === 'Entrada de toros' || nov.tipo === 'Retiro de toros') return _datosInformeToros(nov);
  return _datosInformeSanidad(nov);
}

// ── Excel ─────────────────────────────────────────────────────────────────────

function _descargarInformeXlsx(novedadId) {
  const nov   = novedadesGanaderas.find(n => n.id === novedadId);
  if (!nov) return;
  const rodeo = rodeos.find(r => r.id === nov.rodeo_id);
  const cols  = _colsSeleccionadas(nov.tipo, nov.subtipo);
  const { rows, resumen, sinListaNota } = _recolectarDatos(nov);

  const titulo = nov.subtipo || nov.tipo || '—';
  const prods = trabajosManga
    .filter(t => t.rodeo_id === nov.rodeo_id && t.fecha === nov.fecha)
    .map(t => [t.producto, t.dosis].filter(Boolean).join(' · '))
    .filter(Boolean);

  const resumenRows = [
    ['Informe del trabajo'],
    ['Tipo / subtipo', titulo],
    ['Fecha',          _fmtFechaDDMMYYYY(nov.fecha)],
    ['Rodeo',          rodeo?.nombre || '—'],
    ['Campo',          rodeo?.campo  || '—'],
    ['Veterinario',    nov.detalle?.veterinario || '—'],
    ['Campaña',        nov.detalle?.campania    || ''],
    ['Productos',      prods.join('; ') || '—'],
    ['Cantidad',       nov.cantidad ?? '—'],
    ['Observaciones',  nov.descripcion || '—'],
    [],
    ['RESUMEN'],
    ...(resumen.map(r => [r[0], r[1]])),
    ...(sinListaNota ? [[], [sinListaNota]] : []),
  ];

  const header = cols.map(c => c.label);
  const dataRows = rows.map(r => cols.map(c => {
    const v = r[c.id];
    if (c.id === 'caravana_electronica' || c.id === 'cria_caravana_electronica')
      return { t: 's', v: v != null ? String(v) : '—' };
    if (['fecha_servicio','fecha_tacto','fpp'].includes(c.id) && v && v !== '—')
      return _fmtFechaDDMMYYYY(v);
    return v != null ? v : '—';
  }));
  const animalesRows = [header, ...dataRows];

  if (typeof XLSX === 'undefined') { toast('Librería Excel no disponible', 'var(--rojo)'); return; }
  const wb = XLSX.utils.book_new();

  const wsRes = XLSX.utils.aoa_to_sheet(resumenRows);
  wsRes['!cols'] = [{ wch: 24 }, { wch: 48 }];
  XLSX.utils.book_append_sheet(wb, wsRes, 'Resumen');

  const wsAnim = XLSX.utils.aoa_to_sheet(animalesRows);
  wsAnim['!cols'] = header.map((h, ci) => ({
    wch: Math.min(50, Math.max(12, ...animalesRows.map(f => {
      const v = f[ci];
      return String(typeof v === 'object' && v?.v != null ? v.v : v ?? '').length;
    })))
  }));
  wsAnim['!freeze'] = { xSplit: 0, ySplit: 1 };
  if (animalesRows.length > 1) {
    wsAnim['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: animalesRows.length - 1, c: header.length - 1 } }) };
  }
  XLSX.utils.book_append_sheet(wb, wsAnim, 'Animales');

  const rodeoSlug = (rodeo?.nombre || 'rodeo').toLowerCase().replace(/[^a-z0-9]+/g, '_');
  const tipoSlug  = titulo.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  XLSX.writeFile(wb, `informe_${tipoSlug}_${rodeoSlug}_${nov.fecha || 'sin_fecha'}.xlsx`);
}

// ── PDF ───────────────────────────────────────────────────────────────────────

function _abrirInformePdf(novedadId) {
  const nov   = novedadesGanaderas.find(n => n.id === novedadId);
  if (!nov) return;
  const rodeo = rodeos.find(r => r.id === nov.rodeo_id);
  const cols  = _colsSeleccionadas(nov.tipo, nov.subtipo);
  const { rows, resumen, sinListaNota } = _recolectarDatos(nov);

  const titulo = nov.subtipo || nov.tipo || '—';
  const horizontal = cols.length > 7;
  const prods = trabajosManga
    .filter(t => t.rodeo_id === nov.rodeo_id && t.fecha === nov.fecha)
    .map(t => [t.producto, t.dosis].filter(Boolean).join(' · '))
    .filter(Boolean);

  const headerMeta = [
    ['Tipo / subtipo', titulo],
    ['Fecha',          _fmtFechaDDMMYYYY(nov.fecha)],
    ['Rodeo',          rodeo?.nombre || '—'],
    ['Campo',          rodeo?.campo  || '—'],
    ['Veterinario',    nov.detalle?.veterinario || '—'],
    ['Campaña',        nov.detalle?.campania    || '—'],
    ...(prods.length ? [['Productos', prods.join('; ')]] : []),
    ['Observaciones',  nov.descripcion || '—'],
  ].filter(([, v]) => v && v !== '—');

  const resumenHtml = resumen.length ? `
    <div class="resumen-bloque">
      <h3>Resumen</h3>
      <table class="resumen-tabla">
        ${resumen.map(([k, v]) => `<tr><td>${k}</td><td><strong>${v}</strong></td></tr>`).join('')}
      </table>
    </div>` : '';

  const thCols = cols.map(c => `<th>${c.label}</th>`).join('');
  const tRows  = rows.map(r => {
    const tds = cols.map(c => {
      let v = r[c.id] ?? '—';
      if (['fecha_servicio','fecha_tacto','fpp'].includes(c.id) && v && v !== '—') v = _fmtFechaDDMMYYYY(v);
      return `<td>${v}</td>`;
    }).join('');
    return `<tr>${tds}</tr>`;
  }).join('');

  const sinListaHtml = sinListaNota ? `<p style="font-size:11px;color:#888;font-style:italic;margin-top:8px">${sinListaNota}</p>` : '';

  const html = `<!DOCTYPE html><html lang="es"><head>
<meta charset="UTF-8">
<title>Informe — ${titulo}</title>
<style>
  @page { size: ${horizontal ? 'A4 landscape' : 'A4'}; margin: 15mm; }
  body { font-family: Arial, sans-serif; font-size: 11px; color: #111; }
  h1 { font-size: 16px; margin: 0 0 4px; }
  h2 { font-size: 13px; margin: 12px 0 6px; color: #444; }
  h3 { font-size: 12px; margin: 0 0 6px; }
  .encabezado { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 12px; border-bottom: 2px solid #333; padding-bottom: 8px; }
  .meta-tabla td { padding: 2px 10px 2px 0; vertical-align: top; }
  .meta-tabla td:first-child { font-weight: 600; white-space: nowrap; }
  .resumen-bloque { margin-bottom: 12px; }
  .resumen-tabla td { padding: 2px 16px 2px 0; }
  .resumen-tabla td:first-child { color: #555; }
  table.datos { width: 100%; border-collapse: collapse; margin-top: 8px; }
  table.datos thead tr { background: #333; color: #fff; }
  table.datos thead th { padding: 5px 6px; text-align: left; font-size: 10px; white-space: nowrap; }
  table.datos tbody td { padding: 4px 6px; border-bottom: 1px solid #ddd; font-size: 10px; word-break: break-all; }
  table.datos tbody tr:nth-child(even) { background: #f5f5f5; }
  thead { display: table-header-group; }
  .btn-print { display: block; margin: 20px auto; padding: 10px 32px; background: #2c3e50; color: #fff; border: none; border-radius: 6px; font-size: 14px; cursor: pointer; }
  @media print { .btn-print { display: none; } }
</style>
</head><body>
<button class="btn-print" onclick="window.print()">🖨️ Imprimir / Guardar como PDF</button>
<div class="encabezado">
  <div>
    <h1>📄 Informe del trabajo</h1>
    <div style="font-size:12px;color:#555">Grupo Giraudo — Ganadería</div>
  </div>
  <div style="font-size:10px;color:#888;text-align:right">${new Date().toLocaleDateString('es-AR')}</div>
</div>
<table class="meta-tabla">
  ${headerMeta.map(([k, v]) => `<tr><td>${k}:</td><td>${v}</td></tr>`).join('')}
</table>
${resumenHtml}
<h2>Animales (${rows.length})</h2>
${sinListaHtml}
${rows.length ? `<table class="datos">
  <thead><tr>${thCols}</tr></thead>
  <tbody>${tRows}</tbody>
</table>` : ''}
<button class="btn-print" onclick="window.print()">🖨️ Imprimir / Guardar como PDF</button>
</body></html>`;

  const win = window.open('', '_blank');
  if (!win) { toast('Bloqueador de ventanas emergentes activo — permití las ventanas para esta página', 'var(--tierra)'); return; }
  win.document.write(html);
  win.document.close();
}

// ── Helper de formato de fecha ────────────────────────────────────────────────

function _fmtFechaDDMMYYYY(str) {
  if (!str || str === '—') return '—';
  const p = str.split('-');
  if (p.length === 3) return `${p[2]}/${p[1]}/${p[0]}`;
  return str;
}
