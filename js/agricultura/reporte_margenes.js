// Reporte de Margen Bruto por ciclo — PDF (print) y Excel (SheetJS)
// Usa mgArmarReporteCiclo (margenes_calc.js) + variables de margenes.js

function mgReporteCiclo(formato) {
  const ciclo = _mgCicloFicha;
  if (!ciclo) { toast('No hay ciclo seleccionado', 'var(--bordo)'); return; }
  if (!_mgMargenLineas || !_mgMargenLineas.length) {
    toast('Sin líneas calculadas — recalculá primero', 'var(--bordo)'); return;
  }

  const lote    = (_mgLotes || []).find(l => l.id === ciclo.lote_id) || {};
  const campo   = mgNombreCanonCampo(lote.campo || '');
  const tc      = _mgTcUsd || null;
  const moneda  = _mgMoneda || 'ARS';
  const cultNorm = mgNormalizarCultivo(ciclo.cultivo);
  const ciclosDelLote = (_mgCiclos||[]).filter(c => c.lote_id === ciclo.lote_id && mgNormalizarCultivo(c.cultivo) === cultNorm).sort((a,b) => (a.fecha_inicio||'').localeCompare(b.fecha_inicio||''));
  const idxC = ciclosDelLote.findIndex(c => c.id === ciclo.id);
  const cicloAnt = idxC > 0 ? ciclosDelLote[idxC - 1] : null;
  const ocup    = mgCalcularOcupacion(ciclo, cicloAnt);
  const incompleto = (_mgMargenLineas||[]).some(l => !l.excluida && l.monto_ars == null);
  const estado  = _mgMargenData?.estado === 'cerrado' ? 'Cerrado' : incompleto ? 'Incompleto' : (_mgSinPrecioActual ? 'Estimado' : 'En curso');

  const rpt = mgArmarReporteCiclo(ciclo, _mgMargenLineas, {
    ha:    ciclo.hectareas || null,
    tc,
    moneda,
    campo,
    lote:  lote.lote || '',
    desde: ocup ? ocup.desde : null,
    hasta: ocup ? ocup.hasta : null,
    estado,
  });

  if (formato === 'excel') {
    _mgReporteCicloExcel(rpt, ciclo);
  } else {
    _mgReporteCicloPDF(rpt);
  }
}

// ── EXCEL ──────────────────────────────────────────────────────────────────────
function _mgReporteCicloExcel(rpt, ciclo) {
  const { meta, totales, secciones, pcts } = rpt;
  const fmtArs = v => (v != null ? Math.round(v) : null);
  const fmtUsd = v => (v != null ? Math.round(v * 100) / 100 : null);
  const fmtPct = v => (v != null ? Math.round(v * 1000) / 1000 : null); // fracción numérica

  // ── Hoja 1: Resumen ──────────────────────────────────────────────────────
  const resumenFilas = [
    ['Campo', meta.campo],
    ['Lote', meta.lote],
    ['Cultivo', meta.cultivo],
    ['Campaña', meta.campania],
    ['Ha', meta.ha],
    ['Período desde', meta.desde],
    ['Período hasta', meta.hasta],
    ['Días', meta.dias],
    ['Estado', meta.estado],
    ['Moneda principal', meta.moneda],
    ['TC de referencia ($/US$)', meta.tc],
    [],
    ['', 'ARS', 'USD'],
    ['Ingreso total', fmtArs(totales.totalIngresoArs), fmtUsd(totales.totalIngresoUsd)],
    ['Costo total',   fmtArs(totales.totalCostoArs),   fmtUsd(totales.totalCostoUsd)],
    ['Margen bruto',  fmtArs(totales.margenArs),        fmtUsd(totales.margenUsd)],
    [],
    ['', 'ARS/ha', 'USD/ha'],
    ['Ingreso/ha', meta.ha ? fmtArs(totales.totalIngresoArs / meta.ha) : null,
                  meta.ha && totales.totalIngresoUsd ? fmtUsd(totales.totalIngresoUsd / meta.ha) : null],
    ['Costo/ha',   meta.ha ? fmtArs(totales.totalCostoArs / meta.ha)   : null,
                  meta.ha && totales.totalCostoUsd   ? fmtUsd(totales.totalCostoUsd / meta.ha)   : null],
    ['Margen/ha',  meta.ha ? fmtArs(totales.margenArs / meta.ha)        : null,
                  meta.ha && totales.margenUsd        ? fmtUsd(totales.margenUsd / meta.ha)        : null],
    [],
    ['% Costo / Ingreso', fmtPct(totales.costoSobreIngreso)],
    ['% Margen / Ingreso', fmtPct(totales.margenSobreIngreso)],
    ['Incompleto (faltan datos)', totales.incompleto ? 'Sí' : 'No'],
    ['Líneas faltantes', totales.nFaltantes],
    ['Líneas estimadas', totales.nEstimados],
    [],
    ['Generado el', meta.fechaGeneracion],
  ];

  // ── Hoja 2: Ingresos y costos ────────────────────────────────────────────
  const CAB_IC = ['Sección','Concepto','Cantidad','Unidad','Precio unit. (ARS)','ARS','USD','TC ref','ARS/ha','% del total','Calculado','Ajustado','Nota','Estimado','Faltante'];
  const filaIC = l => {
    const secNombre = secciones.find(s => s.lineas.includes(l))?.label || '';
    const pctV = pcts.porLinea[l.id_ref] != null ? fmtPct(pcts.porLinea[l.id_ref]) : null;
    return [
      secNombre,
      l.concepto || '',
      l.cantidad != null ? l.cantidad : null,
      l.unidad || '',
      l.precio_unitario != null ? l.precio_unitario : null,
      fmtArs(l.monto_ars),
      fmtUsd(l.monto_usd),
      meta.tc,
      meta.ha && l.monto_ars != null ? fmtArs(l.monto_ars / meta.ha) : null,
      pctV,
      l.origen === 'calculado' ? 'Sí' : 'No',
      l.ajustada ? 'Sí' : 'No',
      l.nota || '',
      l.es_estimado ? 'Sí' : 'No',
      l.faltante ? 'Sí' : 'No',
    ];
  };
  const todasLineas = secciones.flatMap(s => s.lineas);
  const filasIC = [CAB_IC, ...todasLineas.map(filaIC)];
  // Faltantes que no aparecen en secciones (monto_ars==null)
  rpt.lineasFaltantes.forEach(l => {
    if (!todasLineas.includes(l)) filasIC.push(filaIC(l));
  });

  // ── Hoja 3: Labores ──────────────────────────────────────────────────────
  const CAB_LAB = ['Concepto','Pasadas','Ha','Tarifa ARS/ha','Monto ARS','Monto USD','ARS/ha','Nota'];
  const laboresL = secciones.find(s => s.id === 'labores')?.lineas || [];
  const filasLab = [CAB_LAB, ...laboresL.map(l => [
    l.concepto || '',
    l.cantidad != null ? l.cantidad : null,
    null, // ha ya está en concepto
    l.precio_unitario != null ? l.precio_unitario : null,
    fmtArs(l.monto_ars),
    fmtUsd(l.monto_usd),
    meta.ha && l.monto_ars != null ? fmtArs(l.monto_ars / meta.ha) : null,
    l.nota || '',
  ])];

  // ── Hoja 4: Insumos ──────────────────────────────────────────────────────
  const CAB_INS = ['Producto','Rubro','Cantidad','Unidad','Precio unit. (ARS)','Monto ARS','Monto USD','Nota'];
  const insumosL = secciones.find(s => s.id === 'insumos')?.lineas || [];
  const filasIns = [CAB_INS, ...insumosL.map(l => [
    l.concepto || '',
    l.rubro || '',
    l.cantidad != null ? l.cantidad : null,
    l.unidad || '',
    l.precio_unitario != null ? l.precio_unitario : null,
    fmtArs(l.monto_ars),
    fmtUsd(l.monto_usd),
    l.nota || '',
  ])];

  // Formatos de columna: Resumen sin fila de encabezado uniforme, IC con 15 cols
  const FMT_ARS = '#,##0';
  const FMT_USD = '#,##0.00';
  const FMT_PCT = '0.0%';
  // Hoja IC: Sección,Concepto,Cantidad,Unidad,PrecioUnit,ARS,USD,TC,ARS/ha,%,Calculado,Ajustado,Nota,Estimado,Faltante
  const fmtsIC   = ['','','#,##0.##','','#,##0.##',FMT_ARS,FMT_USD,FMT_ARS,FMT_ARS,FMT_PCT,'','','','',''];
  // Hoja Lab: Concepto,Pasadas,Ha,Tarifa,MontoARS,MontoUSD,ARS/ha,Nota
  const fmtsLab  = ['','#,##0.##','#,##0.##',FMT_ARS,FMT_ARS,FMT_USD,FMT_ARS,''];
  // Hoja Ins: Producto,Rubro,Cantidad,Unidad,PrecioUnit,MontoARS,MontoUSD,Nota
  const fmtsIns  = ['','','#,##0.##','',FMT_ARS,FMT_ARS,FMT_USD,''];

  const nombre = `margen_${(meta.campo || 'ciclo').replace(/\s+/g, '_')}_${meta.campania || ''}_${meta.cultivo || ''}`;
  exportarXlsx([
    { nombre: 'Resumen',          filas: resumenFilas },
    { nombre: 'Ingresos y costos', filas: filasIC,  formatos: fmtsIC },
    { nombre: 'Labores',          filas: filasLab, formatos: fmtsLab },
    { nombre: 'Insumos',          filas: filasIns, formatos: fmtsIns },
  ], nombre + '_' + new Date().toISOString().split('T')[0]);
}

// ── PDF ────────────────────────────────────────────────────────────────────────
function _mgReporteCicloPDF(rpt) {
  const { meta, totales, secciones, lineasFaltantes, pcts } = rpt;
  const COLOR = '#5b2033';
  const C_ING = '#166534';
  const C_COS = '#7f1d1d';
  const C_MGN = totales.margenArs >= 0 ? '#14532d' : '#7f1d1d';

  function esc(s) { return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
  function fmtN(v) { return v != null ? Math.round(v).toLocaleString('es-AR') : '—'; }
  function fmtNDec(v, d) { return v != null ? v.toFixed(d).replace('.', ',') : '—'; }
  function fmtArs(v)    { return v != null ? '$' + fmtN(v) : '—'; }
  function fmtUsd(v)    { return v != null ? 'US$' + fmtNDec(v, 2) : '—'; }
  function fmtHa(v)     { return v != null && meta.ha ? fmtArs(v / meta.ha) : '—'; }
  function fmtPct(v)    { if (v == null) return ''; const a = Math.abs(v); const s = (a < 0.001 ? '<0,1' : (a*100).toFixed(1).replace('.',','))+'%'; return v < 0 ? '-'+s : s; }
  const principal = meta.moneda === 'USD' ? fmtUsd : fmtArs;
  const secundario = meta.moneda === 'USD' ? fmtArs : fmtUsd;
  function fmtDual(ars, usd) { return `${principal(meta.moneda === 'USD' ? usd : ars)}<span style="font-size:10px;color:#888;margin-left:3px">${secundario(meta.moneda === 'USD' ? ars : usd)}</span>`; }

  const titulo = `${esc(meta.campo || '—')} · ${esc(meta.lote || '—')} · ${esc(meta.cultivo)} · ${esc(meta.campania)}`;
  const haStr  = meta.ha ? fmtNDec(meta.ha, 2) + ' ha' : '';
  const periodoStr = meta.desde && meta.hasta
    ? `${meta.desde} → ${meta.hasta}${meta.dias ? ' ('+meta.dias+' días)' : ''}`
    : '';
  const estadoStr = totales.incompleto
    ? `<span style="background:#fde;color:${C_COS};padding:2px 8px;border-radius:10px;font-size:11px">⚠ Incompleto</span>`
    : `<span style="background:#dcfce7;color:${C_ING};padding:2px 8px;border-radius:10px;font-size:11px">${esc(meta.estado)}</span>`;
  const tcStr  = meta.tc ? `TC: $${fmtN(meta.tc)}/US$` : 'Sin TC';

  // Tarjetas de resumen
  function card(label, arsVal, usdVal, pctVal, color) {
    const ha  = meta.ha && arsVal != null ? fmtArs(arsVal / meta.ha) : '—';
    const pctHtml = pctVal != null ? `<div style="font-size:10px;color:#888;margin-top:1px">${fmtPct(pctVal)}</div>` : '';
    return `<div style="text-align:center;padding:10px 12px;background:#fdf6f8;border:1px solid #e5d6da;border-radius:8px">
      <div style="font-size:11px;color:#888;margin-bottom:2px">${label}</div>
      <div style="font-size:14px;font-weight:700;color:${color}">${fmtDual(arsVal, usdVal)}</div>
      <div style="font-size:10px;color:#888">${ha}/ha</div>
      ${pctHtml}
    </div>`;
  }
  const tarjetas = `<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:12px 0">
    ${card('Ingresos', totales.totalIngresoArs, totales.totalIngresoUsd, null, C_ING)}
    ${card('Costos', totales.totalCostoArs, totales.totalCostoUsd, totales.costoSobreIngreso, C_COS)}
    ${card('Margen' + (totales.incompleto ? ' (parcial)' : ''), totales.margenArs, totales.margenUsd, totales.margenSobreIngreso, C_MGN)}
  </div>`;

  // Aviso de incompleto
  const avisoIncompleto = totales.incompleto
    ? `<div style="background:#fde;border:1px solid ${C_COS};border-radius:6px;padding:8px 12px;margin-bottom:10px;font-size:12px;color:${C_COS}">
        ⚠ Ciclo incompleto: faltan datos de <strong>${lineasFaltantes.map(l => esc(l.concepto||l.rubro||'—')).join(', ')}</strong>. El margen es parcial.
      </div>` : '';

  // Aviso estimados
  const avisoEstimados = totales.nEstimados > 0
    ? `<div style="background:#fff3cd;border:1px solid #ffc107;border-radius:6px;padding:6px 12px;margin-bottom:10px;font-size:12px">
        ⚠ ${totales.nEstimados} línea${totales.nEstimados>1?'s':''} estimada${totales.nEstimados>1?'s':''} (precios de referencia, aún no realizados).
      </div>` : '';

  // Tabla de líneas por sección
  const TH = `background:${COLOR};color:#fff;padding:6px 8px;font-size:11px;text-align:right;white-space:nowrap`;
  const TH1 = `background:${COLOR};color:#fff;padding:6px 8px;font-size:11px;text-align:left`;
  const thead = `<tr>
    <th style="${TH1}">Concepto</th>
    <th style="${TH}">Cantidad</th>
    <th style="${TH}">P.unit.</th>
    <th style="${TH}">ARS</th>
    <th style="${TH}">USD</th>
    <th style="${TH}">/ha</th>
    <th style="${TH}">%</th>
  </tr>`;

  function tdR(s, extra) { return `<td style="padding:4px 8px;font-size:11px;border-bottom:1px solid #f0e8ea;text-align:right${extra||''}">${s}</td>`; }
  function tdL(s, extra) { return `<td style="padding:4px 8px;font-size:11px;border-bottom:1px solid #f0e8ea${extra||''}">${s}</td>`; }

  function trLinea(l, tipo) {
    const isFalt = l.faltante || (l.monto_ars == null && !l.sugerido);
    const col    = isFalt ? `;color:${C_COS}` : (tipo === 'ingreso' ? `;color:${C_ING}` : '');
    const pctV   = pcts.porLinea[l.id_ref];
    const marcas = [];
    if (l.es_estimado) marcas.push('<em style="color:#a16207">est.</em>');
    if (l.ajustada)    marcas.push('<em style="color:#1d4ed8">ajust.</em>');
    const conceptoHtml = esc(l.concepto||'—') + (marcas.length ? ' <span style="font-size:9px">'+ marcas.join(' ')+'</span>' : '');
    const notaHtml = l.nota ? `<div style="font-size:9px;color:#666;margin-top:1px">📌 ${esc(l.nota)}</div>` : '';
    return `<tr>
      ${tdL(conceptoHtml + notaHtml, col)}
      ${tdR(l.cantidad != null ? fmtNDec(l.cantidad, 2) : '—')}
      ${tdR(l.precio_unitario != null ? fmtArs(l.precio_unitario) : '—')}
      ${tdR(isFalt ? `<span style="color:${C_COS};font-weight:700">FALTA</span>` : fmtArs(l.monto_ars))}
      ${tdR(isFalt ? '—' : fmtUsd(l.monto_usd))}
      ${tdR(isFalt ? '—' : fmtHa(l.monto_ars))}
      ${tdR(pctV != null ? fmtPct(pctV) : '')}
    </tr>`;
  }

  function trSubtotal(label, sumArs, sumUsd, pctV, bold) {
    const w = bold ? 'font-weight:700' : 'font-weight:600';
    const bord = bold ? 'border-top:2px solid #d6b4be' : 'border-top:1px solid #e5d6da';
    return `<tr style="${bord};background:#fdf0f3">
      <td colspan="3" style="padding:5px 8px;font-size:11px;${w};color:${COLOR}">${esc(label)}</td>
      ${tdR(fmtArs(sumArs))}
      ${tdR(sumUsd != null ? fmtUsd(sumUsd) : '—')}
      ${tdR(fmtHa(sumArs))}
      ${tdR(pctV != null ? fmtPct(pctV) : '')}
    </tr>`;
  }

  let tbody = '';
  secciones.forEach(s => {
    const bgSec = s.tipo === 'ingreso' ? '#f0fdf4' : '#fff5f5';
    tbody += `<tr style="background:${bgSec}"><td colspan="7" style="padding:5px 8px;font-size:11px;font-weight:700;color:${s.tipo==='ingreso'?C_ING:COLOR};border-top:2px solid ${s.tipo==='ingreso'?'#bbf7d0':'#fecdd3'}">${esc(s.label.toUpperCase())}</td></tr>`;
    s.lineas.forEach(l => { tbody += trLinea(l, s.tipo); });
    if (s.lineas.length > 1) {
      const pctV = s.tipo === 'ingreso' ? pcts.subtotales['ingresos'] : s.subtotalArs / (pcts.totalCosto || 1);
      tbody += trSubtotal('Subtotal ' + s.label.toLowerCase(), s.subtotalArs, s.subtotalUsd, pctV, false);
    }
  });
  // Faltantes fuera de secciones
  const faltantesExtra = lineasFaltantes.filter(l => !secciones.some(s => s.lineas.includes(l)));
  if (faltantesExtra.length) {
    tbody += `<tr style="background:#fde"><td colspan="7" style="padding:5px 8px;font-size:11px;font-weight:700;color:${C_COS}">SIN DATOS</td></tr>`;
    faltantesExtra.forEach(l => { tbody += trLinea(l, 'costo'); });
  }

  tbody += trSubtotal('Total costos', totales.totalCostoArs, totales.totalCostoUsd, pcts.costoSobreIngreso, true);
  const margenLabel = 'MARGEN BRUTO' + (totales.incompleto ? ' (parcial)' : '');
  tbody += `<tr style="border-top:3px solid ${COLOR};background:#fef9c3">
    <td colspan="3" style="padding:7px 8px;font-size:13px;font-weight:700;color:${C_MGN}">${esc(margenLabel)}</td>
    ${tdR(`<strong style="color:${C_MGN}">${fmtArs(totales.margenArs)}</strong>`)}
    ${tdR(`<strong style="color:${C_MGN}">${totales.margenUsd != null ? fmtUsd(totales.margenUsd) : '—'}</strong>`)}
    ${tdR(`<strong style="color:${C_MGN}">${fmtHa(totales.margenArs)}</strong>`)}
    ${tdR(`<strong style="color:${C_MGN}">${fmtPct(pcts.margenSobreIngreso)}</strong>`)}
  </tr>`;

  const html = `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8">
  <title>Margen — ${titulo}</title>
  <style>
    @media print { @page { margin: 15mm 12mm; size: A4; } .no-print { display:none; } }
    body { font-family: Arial, sans-serif; color: #222; margin: 0; padding: 20px; font-size: 12px; }
    table { width: 100%; border-collapse: collapse; margin-top: 10px; }
    tr:hover td { background: rgba(0,0,0,0.03); }
  </style>
  </head><body>
  <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:12px">
    <div>
      <h1 style="font-size:18px;color:${COLOR};margin:0 0 2px">💰 Margen bruto del ciclo</h1>
      <div style="font-size:13px;font-weight:600">${titulo}</div>
      <div style="font-size:11px;color:#666">${haStr}${periodoStr ? ' · '+esc(periodoStr) : ''} · ${esc(tcStr)}</div>
      <div style="margin-top:4px">${estadoStr}</div>
    </div>
    <button class="no-print" onclick="window.print()" style="padding:8px 18px;background:${COLOR};color:#fff;border:none;border-radius:8px;cursor:pointer;font-size:14px">🖨️ Imprimir / PDF</button>
  </div>
  ${avisoIncompleto}${avisoEstimados}
  ${tarjetas}
  <table>
    <thead>${thead}</thead>
    <tbody>${tbody}</tbody>
  </table>
  <div style="margin-top:16px;font-size:10px;color:#888;border-top:1px solid #e5d6da;padding-top:8px">
    Labores propias valuadas a tarifa de referencia (costo de oportunidad). Generado el ${meta.fechaGeneracion}.
  </div>
  </body></html>`;

  const w = window.open('', '_blank');
  if (!w) { toast('El navegador bloqueó la ventana emergente', 'var(--bordo)'); return; }
  w.document.write(html);
  w.document.close();
}
