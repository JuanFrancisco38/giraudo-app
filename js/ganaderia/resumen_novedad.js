// resumen_novedad.js — Modal de resumen de novedad de ganadería
// Depende de: informe_trabajo.js (_recolectarDatos, _colsParaTipo, COLS_BASE),
//             manga.js (novedadesGanaderas, rodeos, verEditarNovedad, ICONOS_NOV),
//             core.js (_esc, toast, fmtFecha)

// ── Datos puros (exportable, testeable en Node) ──────────────────────────────

function resumenNovedadDatos(nov, _rodeos) {
  const rodeo = (_rodeos || []).find(r => r.id === nov.rodeo_id);
  const det = nov.detalle || {};
  return {
    id: nov.id,
    tipo: nov.tipo || null,
    subtipo: nov.subtipo || null,
    fecha: nov.fecha || null,
    rodeo: rodeo?.nombre || null,
    rodeo_campo: rodeo?.campo || null,
    campania: det.campania || null,
    cantidad: nov.cantidad != null ? nov.cantidad : null,
    descripcion: nov.descripcion || null,
    veterinario: det.veterinario || null,
    producto: det.producto || null,
    dosis: det.dosis || null,
  };
}

function resumenNovedadTexto(d, resumen, sinListaNota, rows, colsIds) {
  // d = resumenNovedadDatos output
  // resumen = [[label, val], ...] (de _recolectarDatos)
  // rows = filas de animales
  // colsIds = ids de columnas a mostrar
  const lineas = [];
  const add = (label, val) => { if (val != null && val !== '' && val !== '—') lineas.push(`${label}: ${val}`); };

  lineas.push('═══ NOVEDAD DE GANADERÍA ═══');
  add('Tipo', d.subtipo || d.tipo);
  add('Fecha', d.fecha);
  add('Rodeo', d.rodeo);
  add('Campo', d.rodeo_campo);
  add('Campaña', d.campania);
  add('Cantidad', d.cantidad != null ? String(d.cantidad) : null);
  add('Descripción', d.descripcion);
  add('Veterinario', d.veterinario);
  add('Producto', d.producto);
  add('Dosis', d.dosis);

  if (resumen && resumen.length) {
    lineas.push('');
    lineas.push('— Resumen —');
    resumen.forEach(([k, v]) => add(k, v != null ? String(v) : null));
  }
  if (sinListaNota) { lineas.push(''); lineas.push(sinListaNota); }

  if (rows && rows.length && colsIds && colsIds.length) {
    lineas.push('');
    lineas.push('— Animales —');
    rows.forEach(r => {
      const vals = colsIds.map(id => r[id] != null && r[id] !== '' ? String(r[id]) : null).filter(Boolean);
      if (vals.length) lineas.push('  · ' + vals.join(' | '));
    });
  }
  return lineas.join('\n');
}

// ── Modal (UI) ────────────────────────────────────────────────────────────────

function abrirResumenNovedad(id) {
  const nov = (typeof novedadesGanaderas !== 'undefined' ? novedadesGanaderas : []).find(n => n.id === id);
  if (!nov) { toast('No se encontró la novedad', 'var(--rojo)'); return; }
  const d = resumenNovedadDatos(nov, typeof rodeos !== 'undefined' ? rodeos : []);

  let recolectado = { rows: [], resumen: [], sinListaNota: null };
  try {
    recolectado = _recolectarDatos(nov);
  } catch(e) {}

  const { rows, resumen, sinListaNota } = recolectado;
  const colsEsp = (typeof _colsParaTipo !== 'undefined' ? _colsParaTipo(nov.tipo, nov.subtipo) : []);
  const esPorMadre = nov.tipo === 'Nacimiento' || nov.tipo === 'Destete';
  const baseLabel = esPorMadre ? 'Madre — ' : '';
  const todasCols = [
    ...(typeof COLS_BASE !== 'undefined' ? COLS_BASE : []).map(c => ({ ...c, label: baseLabel + c.label })),
    ...colsEsp,
  ].filter(c => c.def !== false || rows.some(r => r[c.id] != null && r[c.id] !== '—'));

  _rnMostrarModal(nov, d, resumen, rows, todasCols, sinListaNota);
}

function _rnMostrarModal(nov, d, resumen, rows, cols, sinListaNota) {
  document.getElementById('rn-modal-wrap')?.remove();

  const fFecha = typeof fmtFecha !== 'undefined' ? fmtFecha : v => v;
  const titulo = d.subtipo || d.tipo || 'Novedad';
  const ico = (typeof ICONOS_NOV !== 'undefined' ? ICONOS_NOV[nov.tipo] : null) || '📝';

  const row = (label, val) => val != null && val !== '' && val !== '—'
    ? `<tr><td class="rn-lbl">${_esc(label)}</td><td class="rn-val">${_esc(String(val))}</td></tr>` : '';
  const sec = (txt) => `<tr class="rn-sec"><td colspan="2">${_esc(txt)}</td></tr>`;

  let html = '';

  // Encabezado
  html += sec(`${ico} Novedad`);
  html += row('Tipo', d.subtipo || d.tipo);
  html += row('Fecha', d.fecha ? fFecha(d.fecha) : null);
  html += row('Rodeo', d.rodeo);
  html += row('Campo', d.rodeo_campo);
  html += row('Campaña', d.campania);
  html += row('Cantidad', d.cantidad != null ? d.cantidad : null);
  html += row('Descripción', d.descripcion);
  html += row('Veterinario', d.veterinario);
  html += row('Producto', d.producto);
  html += row('Dosis', d.dosis);

  // Resumen según tipo
  if (resumen && resumen.length) {
    html += sec('📊 Resumen');
    resumen.forEach(([k, v]) => { html += row(k, v != null ? String(v) : null); });
  }
  if (sinListaNota) {
    html += `<tr><td colspan="2" style="color:#8B1A2F;font-size:12px;padding:6px 8px">${_esc(sinListaNota)}</td></tr>`;
  }

  // Tabla de animales
  if (rows && rows.length && cols.length) {
    html += sec('🐄 Animales (' + rows.length + ')');
    html += `<tr><td colspan="2" style="padding:0">
      <div style="overflow-x:auto;-webkit-overflow-scrolling:touch">
        <table class="rn-anim-table">
          <thead><tr>${cols.map(c => `<th>${_esc(c.label)}</th>`).join('')}</tr></thead>
          <tbody>${rows.map(r => `<tr>${cols.map(c => `<td>${_esc(r[c.id] != null ? String(r[c.id]) : '—')}</td>`).join('')}</tr>`).join('')}</tbody>
        </table>
      </div>
    </td></tr>`;
  }

  const wrap = document.createElement('div');
  wrap.id = 'rn-modal-wrap';
  wrap.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px';
  wrap.innerHTML = `
    <div class="rn-modal">
      <div class="rn-modal-header">
        <span class="rn-modal-titulo">${ico} ${_esc(titulo)} — ${d.fecha ? _esc(fFecha(d.fecha)) : ''}</span>
        <button class="rn-modal-cerrar" onclick="document.getElementById('rn-modal-wrap').remove()">✕</button>
      </div>
      <div class="rn-modal-body">
        <table class="rn-tabla"><colgroup><col style="width:38%"><col></colgroup>${html}</table>
      </div>
      <div class="rn-modal-footer">
        <button class="btn btn-secondary" style="font-size:13px" onclick="_rnCopiar('${nov.id}')">📋 Copiar</button>
        <button class="btn btn-secondary" style="font-size:13px" onclick="_rnImprimir('${nov.id}')">🖨️ Imprimir / PDF</button>
        <button class="btn btn-primary" style="font-size:13px" onclick="document.getElementById('rn-modal-wrap').remove();verEditarNovedad('${nov.id}')">✏️ Editar</button>
      </div>
    </div>`;
  document.body.appendChild(wrap);
  wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
}

function _rnCopiar(id) {
  const nov = (typeof novedadesGanaderas !== 'undefined' ? novedadesGanaderas : []).find(n => n.id === id);
  if (!nov) return;
  const d = resumenNovedadDatos(nov, typeof rodeos !== 'undefined' ? rodeos : []);
  let recolectado = { rows: [], resumen: [], sinListaNota: null };
  try { recolectado = _recolectarDatos(nov); } catch(e) {}
  const { rows, resumen, sinListaNota } = recolectado;
  const colsEsp = (typeof _colsParaTipo !== 'undefined' ? _colsParaTipo(nov.tipo, nov.subtipo) : []);
  const esPorMadre = nov.tipo === 'Nacimiento' || nov.tipo === 'Destete';
  const baseLbl = esPorMadre ? 'Madre — ' : '';
  const cols = [
    ...(typeof COLS_BASE !== 'undefined' ? COLS_BASE : []).map(c => ({ ...c, label: baseLbl + c.label })),
    ...colsEsp,
  ].filter(c => c.def !== false);
  const colsIds = cols.map(c => c.id);
  const fFecha = typeof fmtFecha !== 'undefined' ? fmtFecha : v => v;
  const dConFecha = { ...d, fecha: d.fecha ? fFecha(d.fecha) : null };
  const texto = resumenNovedadTexto(dConFecha, resumen, sinListaNota, rows, colsIds);
  navigator.clipboard.writeText(texto).then(
    () => toast('📋 Copiado al portapapeles'),
    () => toast('No se pudo copiar', 'var(--rojo)')
  );
}

function _rnImprimir(id) {
  const nov = (typeof novedadesGanaderas !== 'undefined' ? novedadesGanaderas : []).find(n => n.id === id);
  if (!nov) return;
  const d = resumenNovedadDatos(nov, typeof rodeos !== 'undefined' ? rodeos : []);
  let recolectado = { rows: [], resumen: [], sinListaNota: null };
  try { recolectado = _recolectarDatos(nov); } catch(e) {}
  const { rows, resumen, sinListaNota } = recolectado;
  const colsEsp = (typeof _colsParaTipo !== 'undefined' ? _colsParaTipo(nov.tipo, nov.subtipo) : []);
  const esPorMadre = nov.tipo === 'Nacimiento' || nov.tipo === 'Destete';
  const baseLbl = esPorMadre ? 'Madre — ' : '';
  const cols = [
    ...(typeof COLS_BASE !== 'undefined' ? COLS_BASE : []).map(c => ({ ...c, label: baseLbl + c.label })),
    ...colsEsp,
  ].filter(c => c.def !== false);
  const fFecha = typeof fmtFecha !== 'undefined' ? fmtFecha : v => v;
  const ico = (typeof ICONOS_NOV !== 'undefined' ? ICONOS_NOV[nov.tipo] : null) || '📝';
  const titulo = d.subtipo || d.tipo || 'Novedad';

  const fila = (label, val) => val != null && val !== '' && val !== '—'
    ? `<tr><td class="p-lbl">${_esc(label)}</td><td>${_esc(String(val))}</td></tr>` : '';
  const hd = (txt) => `<tr class="p-hd"><td colspan="2">${_esc(txt)}</td></tr>`;

  let tableRows = '';
  tableRows += hd(`${ico} Novedad`);
  tableRows += fila('Tipo', d.subtipo || d.tipo);
  tableRows += fila('Fecha', d.fecha ? fFecha(d.fecha) : null);
  tableRows += fila('Rodeo', d.rodeo);
  tableRows += fila('Campo', d.rodeo_campo);
  tableRows += fila('Campaña', d.campania);
  tableRows += fila('Cantidad', d.cantidad != null ? d.cantidad : null);
  tableRows += fila('Descripción', d.descripcion);
  tableRows += fila('Veterinario', d.veterinario);
  tableRows += fila('Producto', d.producto);
  tableRows += fila('Dosis', d.dosis);

  if (resumen && resumen.length) {
    tableRows += hd('Resumen');
    resumen.forEach(([k, v]) => { tableRows += fila(k, v != null ? String(v) : null); });
  }
  if (sinListaNota) tableRows += `<tr><td colspan="2" style="color:#8B1A2F;font-size:11px">${_esc(sinListaNota)}</td></tr>`;

  let animTable = '';
  if (rows && rows.length && cols.length) {
    tableRows += hd('Animales (' + rows.length + ')');
    animTable = `<table class="p-anim"><thead><tr>${cols.map(c => `<th>${_esc(c.label)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(r => `<tr>${cols.map(c => `<td>${_esc(r[c.id] != null ? String(r[c.id]) : '—')}</td>`).join('')}</tr>`).join('')}</tbody>
    </table>`;
    tableRows += `<tr><td colspan="2">${animTable}</td></tr>`;
  }

  const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8">
  <title>Novedad — ${_esc(titulo)}</title>
  <style>
    @page { size:A4; margin:18mm 20mm; }
    body { font-family:Arial,sans-serif; font-size:12px; color:#111; }
    h1 { font-size:16px; margin:0 0 4px; }
    .sub { color:#666; font-size:11px; margin-bottom:14px; }
    table { width:100%; border-collapse:collapse; margin-bottom:10px; }
    td { padding:4px 8px; border-bottom:1px solid #e0e0e0; vertical-align:top; }
    .p-lbl { color:#555; width:34%; font-weight:600; }
    .p-hd td { background:#1E4E79; color:#fff; font-weight:700; font-size:11px; letter-spacing:.4px; padding:5px 8px; }
    .p-anim th { background:#f0f0f0; font-size:10px; padding:3px 6px; }
    .p-anim td { font-size:11px; padding:3px 6px; }
  </style></head>
  <body>
    <h1>${ico} ${_esc(titulo)}</h1>
    <div class="sub">${_esc([d.fecha && fFecha(d.fecha), d.rodeo, d.campania].filter(Boolean).join(' · '))}</div>
    <table>${tableRows}</table>
  </body></html>`;

  const w = window.open('', '_blank', 'width=800,height=900');
  if (!w) { toast('Bloqueó la ventana emergente', 'var(--tierra)'); return; }
  w.document.write(html);
  w.document.close();
  w.focus();
  w.print();
}

if (typeof module !== 'undefined') {
  module.exports = { resumenNovedadDatos, resumenNovedadTexto };
}
