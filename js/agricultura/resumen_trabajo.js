// resumen_trabajo.js — Modal de resumen tipo orden de trabajo
// Depende de: trabajos.js (_trabCeldaTexto, TIPO_LABEL_TRAB, MTR_TIPOS_POR_ROLLO,
//             tarifasTrabajos, normTipoTrab, fmtNum), core.js (toast, fmtFecha), _esc

// ── Datos puros (exportable, testeable en Node) ──────────────────────────────

// La dosis no se guarda: cantidad = dosis × hectáreas ("300 lt" en 100 ha → "3 lt/ha")
function _rtDosisHa(cantidad, has) {
  const m = String(cantidad ?? '').trim().match(/^(\d+(?:[.,]\d+)?)\s*([^\d]*)$/);
  if (!m || !has) return null;
  const dosis = Math.round(parseFloat(m[1].replace(',', '.')) / has * 100) / 100;
  return `${dosis} ${m[2].trim()}/ha`.replace(' /ha', '/ha');
}

function resumenTrabajoDatos(t, _tarifasTrabajos) {
  const tl = t.tipo_labor || '';
  const esPorRollo = (typeof MTR_TIPOS_POR_ROLLO !== 'undefined' ? MTR_TIPOS_POR_ROLLO : new Set(['enrollado'])).has(tl);
  const norm = typeof normTipoTrab === 'function' ? normTipoTrab : s => (s || '').toLowerCase();
  const tarifaHa = t.tarifa_ha
    || (_tarifasTrabajos || []).find(r => norm(r.tipo) === norm(tl))?.tarifa_ha
    || 0;
  const baseUnidad = esPorRollo ? (t.cantidad_rollos || 0) : (t.hectareas || 0);
  const insList = t.trabajo_insumos || [];
  const costoIns = insList.reduce((s, i) => s + (i.costo_total || 0), 0);
  const contratista = t.trabajo_contratista?.[0];
  const contCosto = contratista?.costo || 0;
  const tarifaTotal = contCosto || (tarifaHa && baseUnidad ? Math.round(tarifaHa * baseUnidad) : 0);
  const costoTotal = costoIns + tarifaTotal;
  const costoHa = costoTotal && t.hectareas ? Math.round(costoTotal / t.hectareas) : null;

  return {
    tipo_labor: tl,
    fecha: t.fecha || null,
    campania: t.campania || null,
    cultivo: t.cultivo || null,
    propietario: t.lotes?.partes?.nombre || null,
    campo: t.lotes?.campo || null,
    lote: t.lotes?.lote || null,
    hectareas: t.hectareas != null ? t.hectareas : null,
    cantidad_rollos: t.cantidad_rollos != null ? t.cantidad_rollos : null,
    esPorRollo,
    // Ejecutor
    esPropio: !contratista || !contratista.partes,
    operario: t.trabajo_maquinaria?.[0]?.empleados?.nombre || null,
    maquina: t.trabajo_maquinaria?.[0]?.maquinaria?.nombre || null,
    horas: t.trabajo_maquinaria?.[0]?.horas || null,
    contratistaNombre: contratista?.partes?.nombre || null,
    contratistaCosto: contCosto || null,
    // Para terceros: el lote tiene propietario (mismo criterio que editarTrabajo)
    esTercero: !!t.lotes?.partes?.nombre,
    cliente: t.lotes?.partes?.nombre || null,
    lblTarifa: t.lotes?.partes?.nombre ? 'Tarifa cobrada' : 'Tarifa',
    lblTarifaTotal: t.lotes?.partes?.nombre ? 'Total cobrado' : 'Tarifa total',
    cobro: t.trabajo_maquinaria?.[0]?.cobro_total_pesos ?? null,
    // Insumos
    insumos: insList.map(i => ({
      nombre: i.insumo || '—',
      dosis_ha: _rtDosisHa(i.cantidad, t.hectareas),
      total: i.cantidad || null,
      costo: i.costo_total || null,
    })),
    costoIns: costoIns || null,
    // Costos
    tarifaHa: tarifaHa || null,
    tarifaTotal: tarifaTotal || null,
    costoTotal: costoTotal || null,
    costoHa,
    // Resultado
    rendimiento: t.rendimiento != null ? t.rendimiento : null,
    rendimientoHa: t.rendimiento && t.hectareas ? Math.round(t.rendimiento / t.hectareas) : null,
    // Extra
    origen: t.trabajo_origen_id ? 'Con enrollado vinculado' : null,
  };
}

function resumenTrabajoTexto(d, _fmt) {
  // d = resumenTrabajoDatos output; _fmt.num y _fmt.fecha opcionales para tests
  const fNum = (_fmt && _fmt.num) || (v => String(v));
  const fFecha = (_fmt && _fmt.fecha) || (v => v);
  const lineas = [];
  const add = (label, val) => { if (val != null && val !== '' && val !== '—') lineas.push(`${label}: ${val}`); };

  lineas.push('═══ ORDEN DE TRABAJO ═══');
  add('Tipo', d.tipo_labor);
  add('Fecha', fFecha(d.fecha));
  add('Campaña', d.campania);
  add('Cultivo', d.cultivo);
  lineas.push('');
  lineas.push('— Lote —');
  add('Propietario', d.propietario);
  add('Campo', d.campo);
  add('Lote', d.lote);
  add('Hectáreas', d.hectareas != null ? d.hectareas + ' ha' : null);
  add('Rollos', d.cantidad_rollos != null ? String(d.cantidad_rollos) : null);
  if (d.operario || d.maquina || d.contratistaNombre) {
    lineas.push('');
    lineas.push('— Ejecutor —');
    if (d.esPropio) {
      add('Operario', d.operario);
      add('Máquina', d.maquina);
      add('Horas', d.horas != null ? d.horas + ' hs' : null);
    } else {
      add('Contratista', d.contratistaNombre);
      add('Costo contratista', d.contratistaCosto != null ? '$' + fNum(d.contratistaCosto) : null);
    }
  }
  if (d.esTercero) {
    lineas.push('');
    lineas.push('— Trabajo para tercero —');
    add('Cliente', d.cliente);
    add('Cobro total', d.cobro != null ? '$' + fNum(d.cobro) : null);
  }
  if (d.insumos.length) {
    lineas.push('');
    lineas.push('— Insumos —');
    d.insumos.forEach(i => {
      const partes = [i.nombre];
      if (i.dosis_ha) partes.push(i.dosis_ha);
      if (i.total) partes.push('total: ' + i.total);
      if (i.costo) partes.push('$' + fNum(i.costo));
      lineas.push('  · ' + partes.join(' | '));
    });
    if (d.costoIns) add('Total insumos', '$' + fNum(d.costoIns));
  }
  if (d.tarifaTotal || d.costoTotal) {
    lineas.push('');
    lineas.push('— Costos —');
    if (d.tarifaHa) add(d.lblTarifa, '$' + fNum(d.tarifaHa) + (d.esPorRollo ? '/rollo' : '/ha'));
    if (d.tarifaTotal) add(d.lblTarifaTotal, '$' + fNum(d.tarifaTotal));
    if (d.costoTotal) add('Costo total', '$' + fNum(d.costoTotal));
    if (d.costoHa) add('Costo por ha', '$' + fNum(d.costoHa) + '/ha');
  }
  if (d.rendimiento || d.rendimientoHa || d.cantidad_rollos) {
    lineas.push('');
    lineas.push('— Resultado —');
    add('Rendimiento total', d.rendimiento != null ? fNum(d.rendimiento) + ' kg' : null);
    add('Rendimiento', d.rendimientoHa != null ? fNum(d.rendimientoHa) + ' kg/ha' : null);
    if (d.esPorRollo) add('Rollos', d.cantidad_rollos != null ? String(d.cantidad_rollos) : null);
  }
  add('Nota', d.origen);
  return lineas.join('\n');
}

// ── Modal (UI) ────────────────────────────────────────────────────────────────

function abrirResumenTrabajo(id) {
  const t = (typeof trabajosTodos !== 'undefined' ? trabajosTodos : []).find(x => x.id === id);
  if (!t) { toast('No se encontró el trabajo', 'var(--rojo)'); return; }
  const d = resumenTrabajoDatos(t, typeof tarifasTrabajos !== 'undefined' ? tarifasTrabajos : []);
  _rtMostrarModal(t, d);
}

function _rtMostrarModal(t, d) {
  document.getElementById('rt-modal-wrap')?.remove();

  const tl = d.tipo_labor;
  const titulo = (typeof TIPO_LABEL_TRAB !== 'undefined' ? TIPO_LABEL_TRAB[tl] : null) || tl || 'Trabajo';

  const fNum = typeof fmtNum !== 'undefined' ? fmtNum : v => String(v);
  const fFecha = typeof fmtFecha !== 'undefined' ? fmtFecha : v => v;
  const fPesos = v => '$' + fNum(v);

  const row = (label, val) => val != null && val !== '' && val !== '—'
    ? `<tr><td class="rt-lbl">${_esc(label)}</td><td class="rt-val">${_esc(String(val))}</td></tr>` : '';
  const sec = (titulo) => `<tr class="rt-sec"><td colspan="2">${_esc(titulo)}</td></tr>`;

  let html = '';

  // Encabezado
  html += sec('📋 Trabajo');
  html += row('Tipo', titulo);
  html += row('Fecha', d.fecha ? fFecha(d.fecha) : null);
  html += row('Campaña', d.campania);
  html += row('Cultivo', d.cultivo);

  // Lote
  html += sec('📍 Lote');
  html += row('Propietario', d.propietario);
  html += row('Campo', d.campo);
  html += row('Lote', d.lote);
  html += row('Hectáreas', d.hectareas != null ? d.hectareas + ' ha' : null);
  if (d.esPorRollo) html += row('Rollos', d.cantidad_rollos != null ? d.cantidad_rollos : null);

  // Ejecutor
  if (d.esPropio) {
    html += sec('👤 Ejecutor — Propio');
    html += row('Operario', d.operario);
    html += row('Máquina', d.maquina);
    html += row('Horas', d.horas != null ? d.horas + ' hs' : null);
  } else {
    html += sec('🏢 Ejecutor — Contratista');
    html += row('Nombre', d.contratistaNombre);
    html += row('Costo', d.contratistaCosto != null ? fPesos(d.contratistaCosto) : null);
  }
  if (d.esTercero) {
    html += sec('🤝 Trabajo para tercero');
    html += row('Cliente', d.cliente);
    html += row('Cobro total', d.cobro != null ? fPesos(d.cobro) : null);
  }

  // Insumos
  if (d.insumos.length) {
    html += sec('🌿 Insumos');
    html += `<tr><td colspan="2" style="padding:0">
      <table class="rt-ins-table">
        <thead><tr><th>Producto</th><th>Dosis/ha</th><th>Total</th><th>Costo</th></tr></thead>
        <tbody>${d.insumos.map(i => `<tr>
          <td>${_esc(i.nombre)}</td>
          <td>${i.dosis_ha ? _esc(String(i.dosis_ha)) : '—'}</td>
          <td>${i.total ? _esc(String(i.total)) : '—'}</td>
          <td>${i.costo ? '$' + _esc(fNum(i.costo)) : '—'}</td>
        </tr>`).join('')}</tbody>
        ${d.costoIns ? `<tfoot><tr>
          <td colspan="3" style="text-align:right;font-weight:600">Total insumos:</td>
          <td style="font-weight:600">$${_esc(fNum(d.costoIns))}</td>
        </tr></tfoot>` : ''}
      </table>
    </td></tr>`;
  }

  // Costos
  if (d.tarifaTotal || d.costoTotal) {
    html += sec('💰 Costos');
    if (d.tarifaHa) html += row(d.lblTarifa, '$' + fNum(d.tarifaHa) + (d.esPorRollo ? '/rollo' : '/ha'));
    if (d.tarifaTotal) html += row(d.lblTarifaTotal, fPesos(d.tarifaTotal));
    if (d.costoTotal)  html += row('Costo total',  fPesos(d.costoTotal));
    if (d.costoHa)     html += row('Costo/ha',     fPesos(d.costoHa));
  }

  // Resultado
  if (d.rendimiento != null || d.rendimientoHa != null || (d.esPorRollo && d.cantidad_rollos != null)) {
    html += sec('📊 Resultado');
    if (d.rendimiento != null) html += row('Rendimiento total', fNum(d.rendimiento) + ' kg');
    if (d.rendimientoHa != null) html += row('Rendimiento', fNum(d.rendimientoHa) + ' kg/ha');
    if (d.esPorRollo && d.cantidad_rollos != null) html += row('Rollos', d.cantidad_rollos);
  }
  if (d.origen) html += row('Nota', d.origen);

  const wrap = document.createElement('div');
  wrap.id = 'rt-modal-wrap';
  wrap.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px';
  wrap.innerHTML = `
    <div class="rt-modal">
      <div class="rt-modal-header">
        <span class="rt-modal-titulo">👁️ ${_esc(titulo)} — ${d.fecha ? _esc(fFecha(d.fecha)) : ''}</span>
        <button class="rt-modal-cerrar" onclick="document.getElementById('rt-modal-wrap').remove()">✕</button>
      </div>
      <div class="rt-modal-body">
        <table class="rt-tabla"><colgroup><col style="width:38%"><col></colgroup>${html}</table>
      </div>
      <div class="rt-modal-footer">
        <button class="btn btn-secondary" style="font-size:13px" onclick="_rtCopiar('${t.id}')">📋 Copiar</button>
        <button class="btn btn-secondary" style="font-size:13px" onclick="_rtImprimir('${t.id}')">🖨️ Imprimir / PDF</button>
        <button class="btn btn-primary" style="font-size:13px" onclick="document.getElementById('rt-modal-wrap').remove();editarTrabajo('${t.id}')">✏️ Editar</button>
      </div>
    </div>`;
  document.body.appendChild(wrap);
  wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
}

function _rtCopiar(id) {
  const t = (typeof trabajosTodos !== 'undefined' ? trabajosTodos : []).find(x => x.id === id);
  if (!t) return;
  const d = resumenTrabajoDatos(t, typeof tarifasTrabajos !== 'undefined' ? tarifasTrabajos : []);
  const fNum = typeof fmtNum !== 'undefined' ? fmtNum : v => String(v);
  const fFecha = typeof fmtFecha !== 'undefined' ? fmtFecha : v => v;
  const texto = resumenTrabajoTexto(d, { num: fNum, fecha: fFecha });
  navigator.clipboard.writeText(texto).then(
    () => toast('📋 Copiado al portapapeles'),
    () => toast('No se pudo copiar', 'var(--rojo)')
  );
}

function _rtImprimir(id) {
  const t = (typeof trabajosTodos !== 'undefined' ? trabajosTodos : []).find(x => x.id === id);
  if (!t) return;
  const d = resumenTrabajoDatos(t, typeof tarifasTrabajos !== 'undefined' ? tarifasTrabajos : []);
  const fNum = typeof fmtNum !== 'undefined' ? fmtNum : v => String(v);
  const fFecha = typeof fmtFecha !== 'undefined' ? fmtFecha : v => v;
  const tl = d.tipo_labor;
  const titulo = (typeof TIPO_LABEL_TRAB !== 'undefined' ? TIPO_LABEL_TRAB[tl] : null) || tl || 'Trabajo';

  const fila = (label, val) => val != null && val !== '' && val !== '—'
    ? `<tr><td class="p-lbl">${_esc(label)}</td><td>${_esc(String(val))}</td></tr>` : '';
  const hd = (txt) => `<tr class="p-hd"><td colspan="2">${_esc(txt)}</td></tr>`;

  let rows = '';
  rows += hd('Trabajo');
  rows += fila('Tipo', titulo);
  rows += fila('Fecha', d.fecha ? fFecha(d.fecha) : null);
  rows += fila('Campaña', d.campania);
  rows += fila('Cultivo', d.cultivo);
  rows += hd('Lote');
  rows += fila('Propietario', d.propietario);
  rows += fila('Campo', d.campo);
  rows += fila('Lote', d.lote);
  rows += fila('Hectáreas', d.hectareas != null ? d.hectareas + ' ha' : null);
  if (d.esPorRollo) rows += fila('Rollos', d.cantidad_rollos != null ? d.cantidad_rollos : null);
  if (d.esPropio) {
    rows += hd('Ejecutor — Propio');
    rows += fila('Operario', d.operario);
    rows += fila('Máquina', d.maquina);
    rows += fila('Horas', d.horas != null ? d.horas + ' hs' : null);
  } else {
    rows += hd('Ejecutor — Contratista');
    rows += fila('Nombre', d.contratistaNombre);
    rows += fila('Costo', d.contratistaCosto != null ? '$' + fNum(d.contratistaCosto) : null);
  }
  if (d.esTercero) {
    rows += hd('Trabajo para tercero');
    rows += fila('Cliente', d.cliente);
    rows += fila('Cobro total', d.cobro != null ? '$' + fNum(d.cobro) : null);
  }
  let insTable = '';
  if (d.insumos.length) {
    rows += hd('Insumos');
    insTable = `<table class="p-ins"><thead><tr><th>Producto</th><th>Dosis/ha</th><th>Total</th><th>Costo</th></tr></thead><tbody>
      ${d.insumos.map(i => `<tr><td>${_esc(i.nombre)}</td><td>${_esc(i.dosis_ha || '—')}</td><td>${_esc(String(i.total || '—'))}</td><td>${i.costo ? '$'+fNum(i.costo) : '—'}</td></tr>`).join('')}
      ${d.costoIns ? `<tr class="p-tot"><td colspan="3">Total insumos</td><td>$${fNum(d.costoIns)}</td></tr>` : ''}
    </tbody></table>`;
    rows += `<tr><td colspan="2">${insTable}</td></tr>`;
  }
  if (d.tarifaTotal || d.costoTotal) {
    rows += hd('Costos');
    if (d.tarifaHa) rows += fila(d.lblTarifa, '$' + fNum(d.tarifaHa) + (d.esPorRollo ? '/rollo' : '/ha'));
    if (d.tarifaTotal) rows += fila(d.lblTarifaTotal, '$' + fNum(d.tarifaTotal));
    if (d.costoTotal)  rows += fila('Costo total',  '$' + fNum(d.costoTotal));
    if (d.costoHa)     rows += fila('Costo/ha',     '$' + fNum(d.costoHa) + '/ha');
  }
  if (d.rendimiento != null || d.rendimientoHa != null) {
    rows += hd('Resultado');
    if (d.rendimiento != null) rows += fila('Rendimiento total', fNum(d.rendimiento) + ' kg');
    if (d.rendimientoHa != null) rows += fila('Rendimiento', fNum(d.rendimientoHa) + ' kg/ha');
    if (d.esPorRollo && d.cantidad_rollos != null) rows += fila('Rollos', d.cantidad_rollos);
  }

  const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8">
  <title>Orden de Trabajo — ${_esc(titulo)}</title>
  <style>
    @page { size:A4; margin:18mm 20mm; }
    body { font-family:Arial,sans-serif; font-size:12px; color:#111; }
    h1 { font-size:16px; margin:0 0 4px; }
    .sub { color:#666; font-size:11px; margin-bottom:14px; }
    table { width:100%; border-collapse:collapse; margin-bottom:10px; }
    td { padding:4px 8px; border-bottom:1px solid #e0e0e0; vertical-align:top; }
    .p-lbl { color:#555; width:34%; font-weight:600; }
    .p-hd td { background:#8B1A2F; color:#fff; font-weight:700; font-size:11px; letter-spacing:.4px; padding:5px 8px; }
    .p-ins th { background:#f0f0f0; font-size:10px; padding:3px 6px; }
    .p-ins td { font-size:11px; padding:3px 6px; }
    .p-tot td { font-weight:700; background:#f8f8f8; }
  </style></head>
  <body>
    <h1>Orden de Trabajo — ${_esc(titulo)}</h1>
    <div class="sub">${_esc([d.fecha && fFecha(d.fecha), d.campania && 'Campaña ' + d.campania, d.lote].filter(Boolean).join(' · '))}</div>
    <table>${rows}</table>
  </body></html>`;

  const w = window.open('', '_blank', 'width=800,height=900');
  if (!w) { toast('Bloqueó la ventana emergente', 'var(--tierra)'); return; }
  w.document.write(html);
  w.document.close();
  w.focus();
  w.print();
}

if (typeof module !== 'undefined') {
  module.exports = { resumenTrabajoDatos, resumenTrabajoTexto };
}
