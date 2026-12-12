// Reporte de Margen Bruto por ciclo — PDF (print) y Excel (SheetJS)
// Usa _mgMargenLineas, _mgCicloFicha, _mgTcUsd, _mgLotes (vars de margenes.js)

function mgReporteCiclo(formato) {
  const ciclo = _mgCicloFicha;
  if (!ciclo) { toast('No hay ciclo seleccionado', 'var(--bordo)'); return; }

  const lineas = (_mgMargenLineas || []).filter(l => !l.excluida && l.monto_ars != null);
  if (!lineas.length) { toast('Sin líneas calculadas — recalculá primero', 'var(--bordo)'); return; }

  const lote     = (_mgLotes || []).find(l => l.id === ciclo.lote_id) || {};
  const campo    = mgNombreCanonCampo(lote.campo || '');
  const tc       = _mgTcUsd || null;
  const ha       = ciclo.hectareas || null;
  const pcts     = mgPorcentajesCiclo(lineas);
  const hoy      = new Date().toLocaleDateString('es-AR', { day: '2-digit', month: 'long', year: 'numeric' });

  // ── Preparar filas ─────────────────────────────────────────────────────────
  const ingresos      = lineas.filter(l => l.tipo === 'ingreso');
  const costos        = lineas.filter(l => l.tipo === 'costo');
  const totalIngreso  = ingresos.reduce((s, l) => s + l.monto_ars, 0);
  const totalCosto    = costos.reduce((s, l) => s + l.monto_ars, 0);
  const margen        = totalIngreso - totalCosto;

  function fmtArs(v)    { return v != null ? '$' + fmtNum(Math.round(v)) : '—'; }
  function fmtUsd(v)    { return v != null && tc ? 'US$' + fmtNum(Math.round(v / tc)) : '—'; }
  function fmtHa(v)     { return v != null && ha ? fmtArs(v / ha) : '—'; }
  function fmtPctStr(v) { if (v == null) return ''; const a = Math.abs(v); return (a < 0.001 ? '<0,1' : (a * 100).toFixed(1).replace('.', ',')) + '%'; }

  // Columnas: Concepto, Rubro, ARS/ha, Total ARS, Total USD, %
  const CAB = ['Concepto', 'Rubro', 'ARS/ha', 'Total ARS', 'Total USD', '%'];

  function filaLinea(l) {
    const pctVal = l.tipo === 'ingreso'
      ? pcts.porLinea[l.id_ref]
      : pcts.porLinea[l.id_ref];
    return [
      l.concepto || l.tipo,
      l.rubro || '—',
      fmtHa(l.monto_ars),
      fmtArs(l.monto_ars),
      fmtUsd(l.monto_ars),
      fmtPctStr(pctVal),
    ];
  }

  const filasData = [];
  filasData.push(['── INGRESOS ──', '', '', '', '', '']);
  ingresos.forEach(l => filasData.push(filaLinea(l)));
  filasData.push(['Subtotal ingresos', '', fmtHa(totalIngreso), fmtArs(totalIngreso), fmtUsd(totalIngreso), '100%']);
  filasData.push(['── COSTOS ──', '', '', '', '', '']);
  costos.forEach(l => filasData.push(filaLinea(l)));
  filasData.push(['Total costos', '', fmtHa(totalCosto), fmtArs(totalCosto), fmtUsd(totalCosto), fmtPctStr(pcts.costoSobreIngreso)]);
  filasData.push(['MARGEN BRUTO', '', fmtHa(margen), fmtArs(margen), fmtUsd(margen), fmtPctStr(pcts.margenSobreIngreso)]);

  // ── Excel ──────────────────────────────────────────────────────────────────
  if (formato === 'excel') {
    const nombre = `margen_${(campo || 'ciclo').replace(/\s+/g, '_')}_${ciclo.campania || ''}_${ciclo.cultivo || ''}`;
    exportarXlsx([{ nombre: 'Margen', filas: [CAB, ...filasData] }],
      nombre + '_' + new Date().toISOString().split('T')[0]);
    return;
  }

  // ── PDF ────────────────────────────────────────────────────────────────────
  const titulo = `${campo || '—'} · ${ciclo.lote || lote.lote || '—'} · ${ciclo.cultivo} · ${ciclo.campania}`;
  const haStr  = ha ? fmtNum(ha) + ' ha' : '';

  const COLOR_ING = '#166534';
  const COLOR_COS = '#7f1d1d';
  const COLOR_MGN = margen >= 0 ? '#14532d' : '#7f1d1d';
  const COLOR_HDR = '#5b2033';

  function colorFila(label) {
    if (label.includes('INGRESOS') || label.includes('Subtotal ingreso')) return '#dcfce7';
    if (label.includes('COSTOS')   || label.includes('Total costos'))      return '#fee2e2';
    if (label.includes('MARGEN'))                                           return '#fef9c3';
    return '';
  }

  const colWidths = ['35%', '15%', '12%', '14%', '14%', '10%'];
  const thStyle   = `background:${COLOR_HDR};color:#fff;padding:7px 8px;font-size:11px;text-align:right;white-space:nowrap`;
  const th1Style  = `background:${COLOR_HDR};color:#fff;padding:7px 8px;font-size:11px;text-align:left`;

  const thead = `<tr>
    ${CAB.map((c, i) => `<th style="${i === 0 ? th1Style : thStyle}">${c}</th>`).join('')}
  </tr>`;

  const tbody = filasData.map((f, idx) => {
    const bg   = colorFila(f[0]);
    const bold = f[0].startsWith('──') || f[0].startsWith('Total') || f[0].startsWith('MARGEN') || f[0].startsWith('Subtotal');
    const bgStyle = bg ? `background:${bg}` : (idx % 2 === 0 ? 'background:#fff' : 'background:#faf5f7');
    return `<tr style="${bgStyle}">
      ${f.map((v, i) => `<td style="padding:5px 8px;font-size:11px;border-bottom:1px solid #f0e8ea;text-align:${i===0?'left':'right'};${bold?'font-weight:700':''}${i===0&&bold?';color:'+COLOR_HDR:''}">${v}</td>`).join('')}
    </tr>`;
  }).join('');

  const resumen = [
    `<span style="margin-right:20px">📥 Ingresos: <strong style="color:${COLOR_ING}">${fmtArs(totalIngreso)}</strong></span>`,
    `<span style="margin-right:20px">📤 Costos: <strong style="color:${COLOR_COS}">${fmtArs(totalCosto)}</strong></span>`,
    `<span>📊 Margen: <strong style="color:${COLOR_MGN}">${fmtArs(margen)}${pcts.margenSobreIngreso != null ? ' ('+fmtPctStr(pcts.margenSobreIngreso)+')' : ''}</strong></span>`,
  ].join('');

  const html = `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8">
  <title>Margen bruto — ${titulo}</title>
  <style>
    @media print { @page { margin: 15mm 12mm; size: A4; } .no-print { display:none; } }
    body { font-family: Arial, sans-serif; color: #222; margin: 0; padding: 20px; }
    h1 { font-size: 18px; color: ${COLOR_HDR}; margin: 0 0 2px; }
    .sub { font-size: 12px; color: #666; margin-bottom: 2px; }
    .resumen { background: #fdf6f8; border-left: 4px solid ${COLOR_HDR}; padding: 10px 16px; border-radius: 0 8px 8px 0; margin: 14px 0; font-size: 13px; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; }
    colgroup col:first-child { width: 35%; }
  </style>
  </head><body>
  <div style="display:flex;justify-content:space-between;align-items:flex-start">
    <div>
      <h1>💰 Margen bruto del ciclo</h1>
      <div class="sub">${titulo}</div>
      <div class="sub">${haStr ? haStr + ' · ' : ''}Reporte generado el ${hoy}</div>
    </div>
    <button class="no-print" onclick="window.print()" style="padding:8px 18px;background:${COLOR_HDR};color:#fff;border:none;border-radius:8px;cursor:pointer;font-size:14px">🖨️ Imprimir / PDF</button>
  </div>
  <div class="resumen">${resumen}</div>
  <table>
    <colgroup>${colWidths.map(w => `<col style="width:${w}">`).join('')}</colgroup>
    <thead>${thead}</thead>
    <tbody>${tbody}</tbody>
  </table>
  </body></html>`;

  const w = window.open('', '_blank');
  if (!w) { toast('El navegador bloqueó la ventana emergente', 'var(--bordo)'); return; }
  w.document.write(html);
  w.document.close();
}
