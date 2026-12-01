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

// Columnas específicas por subtipo/tipo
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
};

function _colsParaTipo(tipo, subtipo) {
  const sub = subtipo || tipo;
  if (sub === 'Tacto / Preñez')    return COLS_TIPO['Tacto / Preñez'];
  if (sub === 'Inseminación (IATF)') return COLS_TIPO['Inseminación (IATF)'];
  if (sub === 'Servicio')           return COLS_TIPO['Servicio'];
  if (tipo === 'Pesada')            return COLS_TIPO['Pesada'];
  return COLS_TIPO['_sanidad'];
}

// ── Modal ─────────────────────────────────────────────────────────────────────

function abrirModalInforme(novedadId) {
  const nov = novedadesGanaderas.find(n => n.id === novedadId);
  if (!nov) return;
  const rodeo  = rodeos.find(r => r.id === nov.rodeo_id);
  const titulo = nov.subtipo || nov.tipo || '—';
  const colsEsp = _colsParaTipo(nov.tipo, nov.subtipo);
  const todasCols = [...COLS_BASE, ...colsEsp];

  const checkboxes = todasCols.map(c => `
    <label style="display:flex;align-items:center;gap:6px;font-size:13px;cursor:pointer;padding:2px 0">
      <input type="checkbox" id="inf-col-${c.id}" ${c.def ? 'checked' : ''}>
      ${c.label}
    </label>`).join('');

  const existing = document.getElementById('modal-informe-wrap');
  if (existing) existing.remove();

  const wrap = document.createElement('div');
  wrap.id = 'modal-informe-wrap';
  wrap.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:9999;display:flex;align-items:center;justify-content:center';
  wrap.innerHTML = `
    <div style="background:var(--fondo);border-radius:12px;padding:24px;min-width:320px;max-width:480px;width:90%;box-shadow:0 8px 32px rgba(0,0,0,.25)">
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
  const todasCols = [...COLS_BASE, ...colsEsp];
  return todasCols.filter(c => document.getElementById(`inf-col-${c.id}`)?.checked);
}

// ── Recolección de datos por tipo ─────────────────────────────────────────────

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
  const numA = parseInt((a.caravana_interna || '').replace(/\D/g, '')) || 0;
  const numB = parseInt((b.caravana_interna || '').replace(/\D/g, '')) || 0;
  return numA - numB;
}

// Tacto
function _datosInformeTacto(nov) {
  const tactos = nov.detalle?.tactos || [];
  const rows = [];

  for (const t of tactos) {
    const animal = animalesRodeo.find(a => a.id === t.animal_id) || animalesRodeo.find(a => {
      const srv = serviciosAnimal.find(s => s.id === t.servicio_id);
      return srv && a.id === srv.animal_id;
    });
    const srv = serviciosAnimal.find(s => s.id === t.servicio_id);
    if (!animal && !srv) continue;

    // Usar datos guardados en el detalle (fidelidad), caer al servicio actual si falta
    const resultado   = t.resultado_nuevo   ?? srv?.resultado        ?? '—';
    const fechaTacto  = t.fecha_tacto_nueva ?? srv?.fecha_tacto      ?? null;
    const obsRow      = t.observacion       ?? srv?.observaciones    ?? '';
    const mesesRow    = t.meses             ?? srv?.meses_gestacion_tacto ?? null;
    const fechaSrv    = srv?.fecha          ?? null;
    const metodo      = srv?.metodo         ?? '—';
    const toro        = srv?.toro           ?? '—';

    let diasGest = null;
    if (fechaSrv && fechaTacto) {
      diasGest = Math.floor((fechaLocal(fechaTacto) - fechaLocal(fechaSrv)) / 86400000);
    }
    let fpp = null;
    if (fechaSrv) {
      const d = new Date(fechaLocal(fechaSrv).getTime() + 270 * 86400000);
      fpp = d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
    }

    rows.push({
      _animal: animal,
      ...(_datosAnimalBase(animal)),
      fecha_servicio: fechaSrv    || '—',
      metodo,
      toro,
      dias_gest: diasGest != null ? diasGest : '—',
      resultado,
      fecha_tacto:    fechaTacto  || '—',
      meses:          mesesRow != null ? mesesRow : '—',
      fpp:            fpp         || '—',
      observacion:    obsRow      || '—',
    });
  }

  rows.sort((a, b) => _sortAnimal(a._animal, b._animal));

  // Resumen
  const prenadas    = rows.filter(r => r.resultado === 'Preñada').length;
  const vacias      = rows.filter(r => r.resultado === 'Vacía').length;
  const repetidoras = rows.filter(r => r.resultado === 'Repetidora').length;
  const sinCambio   = rows.filter(r => !r.resultado || r.resultado === 'Pendiente' || r.resultado === '—').length;
  const pctPrenez   = rows.length ? Math.round(prenadas / rows.length * 100) : 0;

  return {
    rows,
    resumen: [
      ['Preñadas', prenadas],
      ['Vacías', vacias],
      ['Repetidoras', repetidoras],
      ['Sin cambio / pendiente', sinCambio],
      ['% preñez sobre tactadas', `${pctPrenez}%`],
    ],
  };
}

// Inseminación / Servicio
function _datosInformeInseminacion(nov) {
  const srvs = serviciosAnimal.filter(s => s.novedad_id === nov.id);
  const rows = srvs.map(s => {
    const animal = animalesRodeo.find(a => a.id === s.animal_id);
    return {
      _animal: animal,
      ...(_datosAnimalBase(animal)),
      metodo:      s.metodo       || '—',
      toro:        s.toro         || '—',
      observacion: s.observaciones|| '—',
    };
  });
  rows.sort((a, b) => _sortAnimal(a._animal, b._animal));

  // Resumen por toro/semen
  const porToro = {};
  for (const r of rows) {
    const k = r.toro || '—';
    porToro[k] = (porToro[k] || 0) + 1;
  }
  const resumen = Object.entries(porToro).map(([t, n]) => [t, n]);

  return { rows, resumen };
}

// Sanidad (vacunación, desparasitación, tratamiento, etc.)
function _datosInformeSanidad(nov) {
  const items = sanidadAnimal.filter(s => s.novedad_id === nov.id);
  const rows = items.map(s => {
    const animal = animalesRodeo.find(a => a.id === s.animal_id);
    return {
      _animal: animal,
      ...(_datosAnimalBase(animal)),
      producto:    s.producto     || '—',
      dosis:       s.dosis        || '—',
      observacion: s.observaciones|| '—',
    };
  });
  rows.sort((a, b) => _sortAnimal(a._animal, b._animal));

  // Resumen por producto
  const porProd = {};
  for (const r of rows) {
    const k = r.producto || '—';
    porProd[k] = (porProd[k] || 0) + 1;
  }
  const resumen = Object.entries(porProd).map(([p, n]) => [p, n]);

  return { rows, resumen };
}

// Pesada
function _datosInformePesada(nov) {
  let pesadas;
  // Novedades nuevas: usar novedad_id; viejas: pesadas del rodeo con la misma fecha
  const conNovId = pesadasAnimal.filter(p => p.novedad_id === nov.id);
  if (conNovId.length) {
    pesadas = conNovId;
  } else {
    const animalesDelRodeo = new Set(animalesRodeo.filter(a => a.rodeo_id === nov.rodeo_id).map(a => a.id));
    pesadas = pesadasAnimal.filter(p => p.fecha === nov.fecha && animalesDelRodeo.has(p.animal_id));
  }

  const rows = pesadas.map(p => {
    const animal = animalesRodeo.find(a => a.id === p.animal_id);
    // Peso anterior: pesada más reciente del mismo animal antes de esta fecha
    const anteriores = pesadasAnimal
      .filter(x => x.animal_id === p.animal_id && x.fecha < p.fecha)
      .sort((a, b) => b.fecha.localeCompare(a.fecha));
    const ant = anteriores[0] || null;
    const gan = ant ? p.peso_kg - ant.peso_kg : null;
    let gdp = null;
    if (ant && gan != null) {
      const dias = Math.floor((fechaLocal(p.fecha) - fechaLocal(ant.fecha)) / 86400000);
      if (dias > 0) gdp = (gan / dias).toFixed(2);
    }
    return {
      _animal: animal,
      ...(_datosAnimalBase(animal)),
      peso:     p.peso_kg != null ? p.peso_kg : '—',
      peso_ant: ant ? ant.peso_kg : '—',
      ganancia: gan != null ? (gan >= 0 ? '+' : '') + gan.toFixed(1) : '—',
      gdp:      gdp != null ? gdp : '—',
    };
  });
  rows.sort((a, b) => _sortAnimal(a._animal, b._animal));

  const pesos = rows.map(r => typeof r.peso === 'number' ? r.peso : null).filter(v => v != null);
  const resumen = pesos.length ? [
    ['Promedio', (pesos.reduce((s, v) => s + v, 0) / pesos.length).toFixed(1) + ' kg'],
    ['Mínimo',  Math.min(...pesos).toFixed(1) + ' kg'],
    ['Máximo',  Math.max(...pesos).toFixed(1) + ' kg'],
  ] : [];

  return { rows, resumen };
}

function _recolectarDatos(nov) {
  const sub = nov.subtipo || '';
  if (sub === 'Tacto / Preñez')                                   return _datosInformeTacto(nov);
  if (sub === 'Inseminación (IATF)' || sub === 'Servicio')        return _datosInformeInseminacion(nov);
  if (nov.tipo === 'Pesada')                                       return _datosInformePesada(nov);
  return _datosInformeSanidad(nov);
}

// ── Excel ─────────────────────────────────────────────────────────────────────

function _descargarInformeXlsx(novedadId) {
  const nov   = novedadesGanaderas.find(n => n.id === novedadId);
  if (!nov) return;
  const rodeo = rodeos.find(r => r.id === nov.rodeo_id);
  const cols  = _colsSeleccionadas(nov.tipo, nov.subtipo);
  const { rows, resumen } = _recolectarDatos(nov);

  // Hoja Resumen
  const titulo = nov.subtipo || nov.tipo || '—';
  // Productos de trabajos_manga para el encabezado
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
    ['Productos',      prods.join('; ')         || '—'],
    ['Cantidad',       nov.cantidad ?? '—'],
    ['Observaciones',  nov.descripcion           || '—'],
    [],
    ['RESUMEN'],
    ...(resumen.map(r => [r[0], r[1]])),
  ];

  // Hoja Animales
  const header = cols.map(c => c.label);
  const dataRows = rows.map(r => cols.map(c => {
    const v = r[c.id];
    if (c.id === 'caravana_electronica') return { t: 's', v: v != null ? String(v) : '—' };
    if (c.id === 'fecha_servicio' || c.id === 'fecha_tacto' || c.id === 'fpp') {
      return v && v !== '—' ? _fmtFechaDDMMYYYY(v) : '—';
    }
    return v != null ? v : '—';
  }));

  const animalesRows = [header, ...dataRows];

  // Freeze y autofilter en hoja Animales
  if (typeof XLSX === 'undefined') { toast('Librería Excel no disponible', 'var(--rojo)'); return; }
  const wb = XLSX.utils.book_new();

  // Hoja Resumen
  const wsRes = XLSX.utils.aoa_to_sheet(resumenRows);
  wsRes['!cols'] = [{ wch: 24 }, { wch: 36 }];
  XLSX.utils.book_append_sheet(wb, wsRes, 'Resumen');

  // Hoja Animales
  const wsAnim = XLSX.utils.aoa_to_sheet(animalesRows);
  wsAnim['!cols'] = header.map((h, ci) => ({
    wch: Math.min(50, Math.max(12, ...animalesRows.map(f => {
      const v = f[ci];
      return String(typeof v === 'object' && v?.v != null ? v.v : v ?? '').length;
    })))
  }));
  wsAnim['!freeze'] = { xSplit: 0, ySplit: 1 };
  wsAnim['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: animalesRows.length - 1, c: header.length - 1 } }) };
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
  const { rows, resumen } = _recolectarDatos(nov);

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
      if ((c.id === 'fecha_servicio' || c.id === 'fecha_tacto' || c.id === 'fpp') && v && v !== '—') {
        v = _fmtFechaDDMMYYYY(v);
      }
      return `<td>${v}</td>`;
    }).join('');
    return `<tr>${tds}</tr>`;
  }).join('');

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
  table.datos tbody td { padding: 4px 6px; border-bottom: 1px solid #ddd; font-size: 10px; }
  table.datos tbody tr:nth-child(even) { background: #f5f5f5; }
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
<table class="datos">
  <thead><tr>${thCols}</tr></thead>
  <tbody>${tRows}</tbody>
</table>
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
