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
  const _valsEstado = { incompleto, nIngresosEst: _mgSinPrecioActual ? 1 : 0, origen: _mgMargenData?.estado === 'cerrado' ? 'guardado' : 'calculado' };
  const estado  = mgEstadoMargenCiclo(_valsEstado, ciclo);

  const rpt = mgArmarReporteCiclo(ciclo, _mgMargenLineas, {
    ha:         ciclo.hectareas || null,
    tc,
    moneda,
    campo,
    lote:       lote.lote || '',
    desde:      ocup ? ocup.desde : null,
    hasta:      ocup ? ocup.hasta : null,
    estado,
    kgCosecha:  _mgKgCosechaActual || 0,
  });

  if (formato === 'excel') {
    _mgReporteCicloExcel(rpt, ciclo);
  } else {
    _mgReporteCicloPDF(rpt);
  }
}

// ── EXCEL ──────────────────────────────────────────────────────────────────────
function _mgReporteCicloExcel(rpt, ciclo) {
  const { meta } = rpt;
  const hojas = _mgExcelHojasCiclo(rpt, ciclo);
  const nombre = 'margen_' + (meta.campo||'ciclo').replace(/\s+/g,'_') + '_' + (meta.campania||'') + '_' + (meta.cultivo||'');
  exportarXlsx(hojas, nombre + '_' + new Date().toISOString().split('T')[0]);
}

// ── Helpers de formato para PDF/HTML (exportados para tests) ─────────────────
function _mgFmtIntPdf(v) {
  if (v == null) return '—';
  return Math.round(v).toLocaleString('es-AR');
}
function _mgFmtFechaPdf(s) {
  if (!s) return '';
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? m[3]+'/'+m[2]+'/'+m[1] : s;
}

// ── Generación de la tabla HTML del reporte (función pura, testeable) ─────────
function mgHtmlTablaReporte(rpt) {
  const { totales, secciones, lineasFaltantes, pcts } = rpt;
  const ha     = rpt.meta && rpt.meta.ha;
  const BORDO  = '#8B1A2F';
  const C_NEG  = '#7f1d1d';
  const EST_BG = '#fff4d6';
  const EST_COL= '#7a5a00';

  function esc(s) { return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
  function fmtInt(v) { return v != null ? Math.round(v).toLocaleString('es-AR') : '—'; }
  function fmtArs(v) { return v != null ? '$ '+fmtInt(v) : '—'; }
  function fmtUsd(v) { return v != null ? 'US$ '+fmtInt(v) : '—'; }
  function fmtHa(v)  { return v != null && ha ? fmtArs(v / ha) : '—'; }
  function fmtPct(v) {
    if (v == null) return '';
    const a = Math.abs(v);
    const s = (a < 0.001 ? '<0,1' : (a*100).toFixed(1).replace('.',',')) + '%';
    return v < 0 ? '\u2212'+s : s;
  }
  function tdR(s, extra) { return `<td style="padding:4px 9px;font-size:11px;text-align:right;border-bottom:1px solid #efefef${extra||''}">${s}</td>`; }
  function tdL(s, extra) { return `<td style="padding:4px 9px;font-size:11px;border-bottom:1px solid #efefef${extra||''}">${s}</td>`; }

  function trLinea(l) {
    const isFalt = l.faltante || (l.monto_ars == null && !l.sugerido);
    if (isFalt) {
      return `<tr>
        ${tdL(`<span style="color:${C_NEG};font-weight:600">FALTA: ${esc(l.concepto||l.rubro||'—')}</span>`)}
        ${tdR('—')}${tdR('—')}${tdR('—')}${tdR('')}
      </tr>`;
    }
    const pctV = pcts.porLinea[l.id_ref];
    const marcas = [];
    if (l.es_estimado) marcas.push(`<span style="background:${EST_BG};color:${EST_COL};font-size:9px;padding:1px 5px;border-radius:3px;margin-left:4px">est.</span>`);
    if (l.ajustada)    marcas.push('<span style="font-size:9px;color:#1d4ed8;margin-left:4px">ajust.</span>');
    const notaHtml = l.nota ? `<div style="font-size:9px;color:#888;margin-top:1px">${esc(l.nota)}</div>` : '';
    return `<tr>
      ${tdL(esc(l.concepto||'—') + marcas.join('') + notaHtml)}
      ${tdR(fmtHa(l.monto_ars))}
      ${tdR(fmtArs(l.monto_ars))}
      ${tdR(fmtUsd(l.monto_usd))}
      ${tdR(pctV != null ? fmtPct(pctV) : '')}
    </tr>`;
  }

  function trSubtotalRubro(label, sumArs, sumUsd, pctV) {
    return `<tr style="background:#f7f7f7;border-top:1px solid #ddd;border-bottom:1px solid #ddd;page-break-inside:avoid">
      <td style="padding:5px 9px;font-size:11px;font-weight:700;color:${BORDO}">${esc(label)}</td>
      ${tdR(`<strong>${fmtHa(sumArs)}</strong>`)}
      ${tdR(`<strong>${fmtArs(sumArs)}</strong>`)}
      ${tdR(sumUsd != null ? `<strong>${fmtUsd(sumUsd)}</strong>` : '—')}
      ${tdR(pctV != null ? fmtPct(pctV) : '')}
    </tr>`;
  }

  // Rubros de insumos (mismo orden que RUBROS_INSUMO en margenes_calc.js)
  const INSUMOS_GRUPOS_LABEL = {
    semilla: 'Semilla', herbicida: 'Herbicidas', fungicida: 'Fungicidas',
    insecticida: 'Insecticidas', fertilizante: 'Fertilizantes',
    'agroquímicos': 'Agroquímicos', otros: 'Otros insumos',
  };

  let tbody = '';

  // Separar secciones de ingreso y de costo
  const secIngreso = secciones.filter(s => s.tipo === 'ingreso');
  const secCosto   = secciones.filter(s => s.tipo === 'costo');

  // ── INGRESOS ──────────────────────────────────────────────────────────────
  if (secIngreso.length) {
    tbody += `<tr><td colspan="5" style="padding:6px 9px;font-size:11px;font-weight:700;color:#fff;background:#3b3b3b;border-top:2px solid ${BORDO}">INGRESOS</td></tr>`;
    secIngreso.forEach(s => s.lineas.forEach(l => { tbody += trLinea(l); }));
  }

  // ── COSTOS ────────────────────────────────────────────────────────────────
  if (secCosto.length) {
    tbody += `<tr><td colspan="5" style="padding:6px 9px;font-size:11px;font-weight:700;color:#fff;background:#3b3b3b;border-top:2px solid #555">COSTOS</td></tr>`;

    secCosto.forEach(s => {
      // Nombre para mostrar en la franja rosada
      const rubroLabels = {
        insumos: 'INSUMOS', labores: 'LABORES PROPIAS', contratistas: 'CONTRATISTAS',
        alquiler: 'ALQUILER', comercial: 'COMERCIALIZACIÓN', otros: 'OTROS',
      };
      const rubroLabel = rubroLabels[s.id] || s.label.toUpperCase();
      const rubroAcl   = s.id === 'labores'
        ? ` <span style="font-size:9px;font-weight:400;color:#9a3a52">a tarifa de referencia</span>` : '';

      tbody += `<tr style="break-before:avoid;page-break-after:avoid">
        <td colspan="5" style="padding:5px 9px;font-size:11px;font-weight:700;color:${BORDO};background:#f3e6e9;border-top:2px solid ${BORDO}">${rubroLabel}${rubroAcl}</td>
      </tr>`;

      if (s.id === 'insumos') {
        // Sub-agrupar por rubro usando el campo l.rubro (no regex)
        const grupos = {};
        s.lineas.forEach(l => {
          const r = (l.rubro || 'otros').toLowerCase();
          if (!grupos[r]) grupos[r] = [];
          grupos[r].push(l);
        });
        // Faltantes dentro de insumos
        lineasFaltantes.forEach(l => {
          if (!s.lineas.includes(l)) return;
          const r = (l.rubro || 'otros').toLowerCase();
          if (!grupos[r]) grupos[r] = [];
          if (!grupos[r].includes(l)) grupos[r].push(l);
        });
        const ordenGrupos = ['semilla','herbicida','fungicida','insecticida','fertilizante','agroquímicos','otros'];
        const todosGrupos = [...new Set([...ordenGrupos, ...Object.keys(grupos)])].filter(g => grupos[g]?.length);
        todosGrupos.forEach(g => {
          const label = INSUMOS_GRUPOS_LABEL[g] || g;
          tbody += `<tr><td colspan="5" style="padding:3px 9px 2px 18px;font-size:10px;font-style:italic;color:#666;background:#fdf0f3">${label}</td></tr>`;
          grupos[g].forEach(l => { tbody += trLinea(l); });
        });
      } else {
        s.lineas.forEach(l => { tbody += trLinea(l); });
        // Faltantes de esta sección
        lineasFaltantes.forEach(l => {
          if (s.lineas.includes(l)) return; // ya incluida
          if ((l.rubro||'otros') === s.id) tbody += trLinea(l);
        });
      }

      // Subtotal del rubro
      const conMonto = s.lineas.filter(l => l.monto_ars != null);
      const sumArs = conMonto.reduce((acc, l) => acc + l.monto_ars, 0);
      const sumUsd = conMonto.every(l => l.monto_usd != null)
        ? conMonto.reduce((acc, l) => acc + (l.monto_usd||0), 0) : null;
      const pctV = pcts.totalCosto ? sumArs / pcts.totalCosto : null;
      tbody += trSubtotalRubro('Subtotal '+rubroLabel.toLowerCase(), sumArs, sumUsd, pctV);
    });

    // Faltantes fuera de cualquier sección
    const faltantesExtra = lineasFaltantes.filter(l =>
      !secciones.some(s => s.lineas.includes(l))
    );
    if (faltantesExtra.length) {
      tbody += `<tr><td colspan="5" style="padding:5px 9px;font-size:11px;font-weight:700;color:${C_NEG};background:#fde8e8;border-top:2px solid ${C_NEG}">SIN DATOS</td></tr>`;
      faltantesExtra.forEach(l => { tbody += trLinea(l); });
    }
  }

  // TOTAL COSTOS
  const tdMgn0 = `padding:6px 9px;font-size:12px;font-weight:700;color:#222;background:#e4e4e4;border-bottom:0`;
  tbody += `<tr style="border-top:2px solid #3b3b3b">
    <td style="${tdMgn0}">TOTAL COSTOS <span style="font-size:10px;font-weight:400;color:#555;margin-left:6px">${fmtPct(pcts.costoSobreIngreso)} del ingreso</span></td>
    <td style="${tdMgn0};text-align:right"><strong>${fmtHa(totales.totalCostoArs)}</strong></td>
    <td style="${tdMgn0};text-align:right"><strong>${fmtArs(totales.totalCostoArs)}</strong></td>
    <td style="${tdMgn0};text-align:right"><strong>${totales.totalCostoUsd != null ? fmtUsd(totales.totalCostoUsd) : '—'}</strong></td>
    <td style="${tdMgn0};text-align:right"><strong>${fmtPct(pcts.costoSobreIngreso)}</strong></td>
  </tr>`;

  // MARGEN BRUTO
  const margenNeg = totales.margenArs != null && totales.margenArs < 0;
  const margenBg  = margenNeg ? C_NEG : BORDO;
  const margenLbl = 'MARGEN BRUTO' + (totales.incompleto ? ' (parcial)' : '');
  const tdMgn = `padding:7px 9px;font-size:12px;font-weight:700;color:#fff;background:${margenBg};border-bottom:0`;
  tbody += `<tr style="border-top:3px solid ${margenBg}">
    <td style="${tdMgn}">${margenLbl} <span style="font-size:10px;font-weight:400;color:rgba(255,255,255,.8);margin-left:6px">${fmtPct(pcts.margenSobreIngreso)} del ingreso</span></td>
    <td style="${tdMgn};text-align:right">${fmtHa(totales.margenArs)}</td>
    <td style="${tdMgn};text-align:right">${fmtArs(totales.margenArs)}</td>
    <td style="${tdMgn};text-align:right">${totales.margenUsd != null ? fmtUsd(totales.margenUsd) : '—'}</td>
    <td style="${tdMgn};text-align:right">${fmtPct(pcts.margenSobreIngreso)}</td>
  </tr>`;

  return tbody;
}

// ── PDF ────────────────────────────────────────────────────────────────────────
function _mgReporteCicloPDF(rpt) {
  const { meta, totales, pcts, kgCosecha } = rpt;
  const BORDO  = '#8B1A2F';
  const C_NEG  = '#7f1d1d';
  const EST_BG = '#fff4d6';
  const EST_COL= '#7a5a00';

  function esc(s) { return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
  function fmtInt(v) { return _mgFmtIntPdf(v); }
  function fmtArs(v) { return v != null ? '$ '+fmtInt(v) : '—'; }
  function fmtUsd(v) { return v != null ? 'US$ '+fmtInt(v) : '—'; }
  function fmtHa(v)  { return v != null && meta.ha ? fmtArs(v / meta.ha) : '—'; }
  function fmtPct(v) {
    if (v == null) return '';
    const a = Math.abs(v);
    const s = (a < 0.001 ? '<0,1' : (a*100).toFixed(1).replace('.',',')) + '%';
    return v < 0 ? '\u2212'+s : s;
  }

  // ── Encabezado ────────────────────────────────────────────────────────────
  const estadoMap = {
    Cerrado:    { bg:'#ede8ea', col: BORDO },
    Incompleto: { bg:'#fde8e8', col: C_NEG },
    Estimado:   { bg: EST_BG,   col: EST_COL },
    'En curso': { bg:'#f0f0f0', col:'#3a3a3a' },
  };
  const eStyle = estadoMap[totales.incompleto ? 'Incompleto' : meta.estado] || estadoMap['En curso'];
  const estadoHtml = `<span style="background:${eStyle.bg};color:${eStyle.col};padding:3px 11px;border-radius:12px;font-size:11px;font-weight:600">${esc(totales.incompleto ? 'Incompleto' : meta.estado)}</span>`;

  const haStr  = meta.ha ? (+meta.ha).toFixed(2).replace('.',',') + ' ha' : '';
  const desdeF = _mgFmtFechaPdf(meta.desde);
  const hastaF = _mgFmtFechaPdf(meta.hasta);
  const periodoStr = desdeF && hastaF ? `${desdeF} \u2192 ${hastaF}${meta.dias ? ' · '+meta.dias+' días' : ''}` : '';
  const tcStr  = meta.tc ? `TC $${fmtInt(meta.tc)}/US$` : '';
  const isUsd  = meta.moneda === 'USD';
  function priV(ars, usd) { return isUsd ? fmtUsd(usd) : fmtArs(ars); }
  function secV(ars, usd) { return isUsd ? fmtArs(ars) : fmtUsd(usd); }

  // ── Tarjetas ──────────────────────────────────────────────────────────────
  function mkCard(label, arsV, usdV, pctV, bgColor, txtColor, subColor) {
    const sub = secV(arsV, usdV);
    return `<div style="flex:1;padding:11px 14px;background:${bgColor};border-radius:8px;text-align:center">
      <div style="font-size:9.5px;color:${subColor};margin-bottom:3px;text-transform:uppercase;letter-spacing:.05em">${esc(label)}</div>
      <div style="font-size:15px;font-weight:700;color:${txtColor}">${priV(arsV, usdV)}</div>
      ${sub !== '—' ? `<div style="font-size:10px;color:${subColor}">${sub}</div>` : ''}
      ${meta.ha && arsV != null ? `<div style="font-size:10px;color:${subColor}">${fmtHa(arsV)}/ha</div>` : ''}
      ${pctV != null ? `<div style="font-size:10px;color:${subColor}">${fmtPct(pctV)} del ingreso</div>` : ''}
    </div>`;
  }
  const margenNeg = totales.margenArs != null && totales.margenArs < 0;
  const tarjetas = `<div style="display:flex;gap:10px;margin:14px 0 10px">
    ${mkCard('Ingresos',   totales.totalIngresoArs, totales.totalIngresoUsd, null, '#f7f7f7', '#3a3a3a', '#666')}
    ${mkCard('Costos',     totales.totalCostoArs,   totales.totalCostoUsd,   totales.costoSobreIngreso, '#f7f7f7', '#3a3a3a', '#666')}
    ${mkCard('Margen bruto'+(totales.incompleto?' (parcial)':''), totales.margenArs, totales.margenUsd, totales.margenSobreIngreso,
              margenNeg ? C_NEG : BORDO, '#fff', 'rgba(255,255,255,.8)')}
  </div>`;

  // ── Fila de rendimiento ───────────────────────────────────────────────────
  let rendRow = '';
  if (kgCosecha > 0 && meta.ha) {
    const kgHa   = Math.round(kgCosecha / meta.ha);
    const ingrPri = isUsd ? totales.totalIngresoUsd : totales.totalIngresoArs;
    const pxTn   = ingrPri && kgCosecha ? (ingrPri / kgCosecha * 1000) : null;
    const costoKg = totales.totalCostoArs && kgCosecha ? (totales.totalCostoArs / kgCosecha) : null;
    rendRow = `<div style="display:flex;gap:18px;flex-wrap:wrap;font-size:11px;color:#555;background:#f9f9f9;border:1px solid #e8e8e8;border-radius:6px;padding:7px 14px;margin-bottom:12px">
      <span>Rendimiento: <strong>${fmtInt(kgHa)} kg/ha</strong></span>
      <span>Cosecha total: <strong>${fmtInt(kgCosecha)} kg</strong></span>
      ${pxTn != null ? `<span>${isUsd?'Precio (US$/tn)':'Precio ($/tn)'}: <strong>${priV(pxTn, pxTn)}</strong></span>` : ''}
      ${costoKg ? `<span>Costo/kg: <strong>${fmtArs(costoKg)}</strong></span>` : ''}
    </div>`;
  }

  // ── Avisos ────────────────────────────────────────────────────────────────
  const avisoIncompleto = totales.incompleto
    ? `<div style="background:#fde8e8;border:1px solid ${C_NEG};border-radius:6px;padding:8px 12px;margin-bottom:10px;font-size:12px;color:${C_NEG}">
        ⚠ Ciclo incompleto: faltan datos de <strong>${rpt.lineasFaltantes.map(l=>esc(l.concepto||l.rubro||'—')).join(', ')}</strong>.
      </div>` : '';
  const avisoEstimados = totales.nEstimados > 0
    ? `<div style="background:${EST_BG};border:1px solid #e9c46a;border-radius:6px;padding:6px 12px;margin-bottom:10px;font-size:12px;color:${EST_COL}">
        ⚠ ${totales.nEstimados} línea${totales.nEstimados>1?'s':''} estimada${totales.nEstimados>1?'s':''}.
      </div>` : '';

  const TH  = 'background:#3b3b3b;color:#fff;padding:7px 9px;font-size:11px;text-align:right;white-space:nowrap';
  const TH1 = 'background:#3b3b3b;color:#fff;padding:7px 9px;font-size:11px;text-align:left';
  const thead = `<tr>
    <th style="${TH1}">Concepto</th>
    <th style="${TH}">ARS/ha</th>
    <th style="${TH}">Total ARS</th>
    <th style="${TH}">Total USD</th>
    <th style="${TH}">%</th>
  </tr>`;

  const html = `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8">
  <title>Margen — ${esc(meta.campo||'')} ${esc(meta.cultivo||'')} ${esc(meta.campania||'')}</title>
  <style>
    @media print {
      @page { margin:14mm 11mm; size:A4 portrait; }
      .no-print { display:none !important; }
      tr { break-inside:avoid; page-break-inside:avoid; }
      table { break-inside:auto; }
    }
    * { box-sizing:border-box; }
    body { font-family:Arial,sans-serif; color:#222; margin:0; padding:20px 24px; font-size:12px; line-height:1.4; }
    table { width:100%; border-collapse:collapse; margin-top:10px; }
    thead { display:table-header-group; }
  </style>
  </head><body>
  <div style="border-bottom:3px solid ${BORDO};padding-bottom:10px;margin-bottom:4px">
    <div style="display:flex;justify-content:space-between;align-items:flex-start">
      <div>
        <div style="font-size:18px;font-weight:700;color:${BORDO};margin-bottom:3px">Margen bruto del ciclo</div>
        <div style="font-size:13px;font-weight:600;color:#222">
          ${esc(meta.campo||'—')} · ${esc(meta.lote||'—')} · ${esc(meta.cultivo||'—')} · ${esc(meta.campania||'—')}${haStr ? ' · '+haStr : ''}
        </div>
        <div style="font-size:11px;color:#666;margin-top:2px">
          ${periodoStr ? esc(periodoStr)+' · ' : ''}${meta.fechaGeneracion ? esc(meta.fechaGeneracion) : ''}${tcStr ? ' · '+tcStr : ''}
        </div>
      </div>
      <div style="text-align:right">
        ${estadoHtml}
        <button class="no-print" onclick="window.print()" style="display:block;margin-top:8px;padding:7px 16px;background:${BORDO};color:#fff;border:none;border-radius:7px;cursor:pointer;font-size:13px">Imprimir / PDF</button>
      </div>
    </div>
  </div>
  ${avisoIncompleto}${avisoEstimados}
  ${tarjetas}
  ${rendRow}
  <table>
    <thead>${thead}</thead>
    <tbody>${mgHtmlTablaReporte(rpt)}</tbody>
  </table>
  <div style="margin-top:16px;font-size:10px;color:#888;border-top:1px solid #e0e0e0;padding-top:8px">
    Labores propias valuadas a tarifa de referencia (costo de oportunidad).
    Los porcentajes de cada costo son sobre el total de costos.
  </div>
  </body></html>`;

  const w = window.open('', '_blank');
  if (!w) { toast('El navegador bloqueó la ventana emergente', 'var(--bordo)'); return; }
  w.document.write(html);
  w.document.close();
}

// ══════════════════════════════════════════════════════════════════════════════
// ── Reporte de campaña (PDF + Excel) ─────────────────────────────────────────
// ══════════════════════════════════════════════════════════════════════════════

// Punto de entrada — llama desde los botones del resumen de campaña
function mgReporteCampania(formato) {
  _mgCargarTc();
  // Reconstruir ciclosData igual que _mgRenderResumen
  const moneda = _mgResumenMoneda || 'ARS';
  const tc     = _mgTcUsd || null;
  const loteMap = Object.fromEntries(_mgLotes.map(l => [l.id, l]));
  const ciclosCamp = _mgCiclos.filter(c =>
    mgNormalizarCampania(c.campania) === _mgCampSel || c.plurianual
  );
  const ciclosData = ciclosCamp.map(c => {
    const lote  = loteMap[c.lote_id] || {};
    const campo = mgNombreCanonCampo(lote.campo || '');
    return { ciclo: c, lote, campo, ha: c.hectareas || lote.hectareas || 0, vals: _mgValoresCiclo(c.id) };
  });

  const sinCalc = ciclosData.filter(d => !d.vals);
  if (sinCalc.length) {
    toast('Hay ' + sinCalc.length + ' ciclo' + (sinCalc.length>1?'s':'') +
          ' sin calcular. Tocá "Calcular campaña" primero.', 'var(--bordo)');
    return;
  }

  const rpt = mgArmarReporteCampania(ciclosData, {
    campania:   _mgCampSel || '',
    moneda,
    tc,
  });

  if (formato === 'excel') _mgReporteCampaniaExcel(rpt);
  else                     _mgReporteCampaniaPDF(rpt);
}

// ── HTML tabla campaña (pura, testeable) ──────────────────────────────────────
function mgHtmlTablaCampania(rpt) {
  const { lineasCiclos, campos, totalesPorCampo, totalGeneral, meta } = rpt;
  const isUsd  = meta.moneda === 'USD';
  const BORDO  = '#8B1A2F';
  const C_NEG  = '#7f1d1d';
  const EST_BG = '#fff4d6';
  const EST_COL= '#7a5a00';

  function esc(s) { return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
  function fmtInt(v) { return v != null ? Math.round(v).toLocaleString('es-AR') : '—'; }
  function fmtArs(v) { return v != null ? '$ '+fmtInt(v) : '—'; }
  function fmtUsd(v) { return v != null ? 'US$ '+fmtInt(v) : '—'; }
  function priV(ars, usd) { return isUsd ? fmtUsd(usd) : fmtArs(ars); }
  function fmtHa(ars, ha) { return ars != null && ha ? (isUsd ? fmtUsd(ars/ha) : fmtArs(ars/ha)) : '—'; }
  function fmtPct(v) {
    if (v == null) return '';
    const a = Math.abs(v);
    return (v<0?'\u2212':'') + (a<0.001?'<0,1':(a*100).toFixed(1).replace('.',',')) + '%';
  }
  function estadoBadge(estado, incompleto) {
    const styles = {
      Cerrado:    `background:#ede8ea;color:${BORDO}`,
      Incompleto: `background:#fde8e8;color:${C_NEG}`,
      Estimado:   `background:${EST_BG};color:${EST_COL}`,
      'En curso': 'background:#f0f0f0;color:#3a3a3a',
    };
    const lbl = incompleto ? 'Incompleto' : estado;
    const st  = styles[lbl] || styles['En curso'];
    return `<span style="font-size:9.5px;padding:1px 7px;border-radius:10px;${st}">${esc(lbl)}</span>`;
  }

  const TH  = 'background:#3b3b3b;color:#fff;padding:6px 8px;font-size:10px;text-align:right;white-space:nowrap';
  const TH1 = 'background:#3b3b3b;color:#fff;padding:6px 8px;font-size:10px;text-align:left';
  const thead = `<tr>
    <th style="${TH1}">Lote</th><th style="${TH1}">Cultivo</th>
    <th style="${TH}">ha</th>
    <th style="${TH}">Ingresos</th><th style="${TH}">Costos</th>
    <th style="${TH}">Margen</th><th style="${TH}">Margen %</th>
    <th style="${TH}">Margen/ha</th><th style="${TH1}">Estado</th>
  </tr>`;

  function td(s, extra) { return `<td style="padding:4px 8px;font-size:11px;border-bottom:1px solid #efefef${extra||''}">${s}</td>`; }
  function tdR(s, extra) { return td(s, (extra||'')+';text-align:right'); }

  let html = '<thead>' + thead + '</thead><tbody>';

  campos.forEach(campo => {
    const filas = lineasCiclos.filter(l => l.campo === campo);
    const totC  = totalesPorCampo.find(t => t.campo === campo);

    // Barra de campo (gris oscuro, con page-break-after:avoid para no quedar sola)
    html += `<tr style="break-after:avoid;page-break-after:avoid">
      <td colspan="9" style="padding:6px 9px;font-size:11px;font-weight:700;color:#fff;background:#3b3b3b;border-top:2px solid #555">
        ${esc(campo.toUpperCase())}
      </td>
    </tr>`;

    filas.forEach(l => {
      const margenPct = l.ingreso ? l.margen / l.ingreso : null;
      const margenCol = l.margen == null ? '' : l.margen >= 0 ? '' : `;color:${C_NEG}`;
      html += `<tr style="break-inside:avoid;page-break-inside:avoid">
        ${td(esc(l.lote))}
        ${td(esc(l.cultivo))}
        ${tdR(fmtInt(l.ha))}
        ${tdR(priV(l.ingreso, l.ingresoUsd))}
        ${tdR(priV(l.costo, l.costoUsd))}
        ${tdR(`<span style="${margenCol}">${priV(l.margen, l.margenUsd)}</span>`)}
        ${tdR(fmtPct(margenPct))}
        ${tdR(fmtHa(isUsd ? l.margenUsd : l.margen, l.ha))}
        ${td(estadoBadge(l.estado, l.incompleto))}
      </tr>`;
    });

    // Subtotal campo
    if (totC) {
      const pctC = totC.ingreso ? totC.margen / totC.ingreso : null;
      const colC = totC.margen == null ? '' : totC.margen >= 0 ? '' : `;color:${C_NEG}`;
      html += `<tr style="background:#e4e4e4;border-top:1px solid #bbb;page-break-inside:avoid">
        <td colspan="2" style="padding:5px 9px;font-size:11px;font-weight:600">Total ${esc(campo)}</td>
        ${tdR(`<strong>${fmtInt(totC.ha)}</strong>`, ';background:#e4e4e4')}
        ${tdR(`<strong>${priV(totC.ingreso, totC.ingresoUsd)}</strong>`, ';background:#e4e4e4')}
        ${tdR(`<strong>${priV(totC.costo, totC.costoUsd)}</strong>`, ';background:#e4e4e4')}
        ${tdR(`<strong><span style="${colC}">${priV(totC.margen, totC.margenUsd)}</span></strong>`, ';background:#e4e4e4')}
        ${tdR(`<strong>${fmtPct(pctC)}</strong>`, ';background:#e4e4e4')}
        ${tdR(fmtHa(isUsd ? totC.margenUsd : totC.margen, totC.ha), ';background:#e4e4e4')}
        ${td('', ';background:#e4e4e4')}
      </tr>`;
    }
  });

  // TOTAL GENERAL (bordó)
  const gen = totalGeneral;
  const pctGen = gen.ingreso ? gen.margen / gen.ingreso : null;
  const margenNeg = gen.margen != null && gen.margen < 0;
  const bgGen = margenNeg ? C_NEG : BORDO;
  const lbl = meta.nIncompletos > 0
    ? 'TOTAL GENERAL (incluye ' + meta.nIncompletos + ' ciclo' + (meta.nIncompletos>1?'s':'') + ' incompleto' + (meta.nIncompletos>1?'s':'') + ')'
    : 'TOTAL GENERAL';
  const tdG = `padding:7px 9px;font-size:12px;font-weight:700;color:#fff;background:${bgGen};border-bottom:0;text-align:right`;
  html += `<tr style="border-top:3px solid ${bgGen};page-break-inside:avoid">
    <td colspan="2" style="${tdG};text-align:left">${lbl}</td>
    <td style="${tdG}">${fmtInt(gen.ha)}</td>
    <td style="${tdG}">${priV(gen.ingreso, gen.ingresoUsd)}</td>
    <td style="${tdG}">${priV(gen.costo, gen.costoUsd)}</td>
    <td style="${tdG}">${priV(gen.margen, gen.margenUsd)}</td>
    <td style="${tdG}">${fmtPct(pctGen)}</td>
    <td style="${tdG}">${fmtHa(isUsd ? gen.margenUsd : gen.margen, gen.ha)}</td>
    <td style="${tdG}"></td>
  </tr>`;

  html += '</tbody>';
  return html;
}

// ── PDF campaña ───────────────────────────────────────────────────────────────
function _mgReporteCampaniaPDF(rpt) {
  const { meta, totalGeneral } = rpt;
  const BORDO  = '#8B1A2F';
  const C_NEG  = '#7f1d1d';
  const EST_BG = '#fff4d6';
  const EST_COL= '#7a5a00';
  const isUsd  = meta.moneda === 'USD';

  function esc(s) { return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
  function fmtInt(v) { return v != null ? Math.round(v).toLocaleString('es-AR') : '—'; }
  function fmtArs(v) { return v != null ? '$ '+fmtInt(v) : '—'; }
  function fmtUsd(v) { return v != null ? 'US$ '+fmtInt(v) : '—'; }
  function priV(ars, usd) { return isUsd ? fmtUsd(usd) : fmtArs(ars); }
  function secV(ars, usd) { return isUsd ? fmtArs(ars) : fmtUsd(usd); }
  function fmtHaGen(v) { return v != null && totalGeneral.ha ? (isUsd ? fmtUsd(v/totalGeneral.ha) : fmtArs(v/totalGeneral.ha)) : '—'; }
  function fmtPct(v) {
    if (v == null) return '';
    const a = Math.abs(v);
    return (v<0?'\u2212':'') + (a<0.001?'<0,1':(a*100).toFixed(1).replace('.',',')) + '%';
  }

  const gen = totalGeneral;
  const margenNeg = gen.margen != null && gen.margen < 0;
  const campoLabel = meta.campoFiltro || 'Todos los campos';

  // Tarjetas
  function mkCard(label, arsV, usdV, pctV, bgColor, txtColor, subColor) {
    const sub = secV(arsV, usdV);
    return `<div style="flex:1;padding:10px 12px;background:${bgColor};border-radius:8px;text-align:center">
      <div style="font-size:9.5px;color:${subColor};margin-bottom:3px;text-transform:uppercase;letter-spacing:.05em">${esc(label)}</div>
      <div style="font-size:14px;font-weight:700;color:${txtColor}">${priV(arsV, usdV)}</div>
      ${sub !== '—' ? `<div style="font-size:10px;color:${subColor}">${sub}</div>` : ''}
      ${pctV != null ? `<div style="font-size:10px;color:${subColor}">${fmtPct(pctV)} del ingreso</div>` : ''}
    </div>`;
  }
  const pctCosto  = gen.ingreso ? gen.costo  / gen.ingreso : null;
  const pctMargen = gen.ingreso ? gen.margen / gen.ingreso : null;
  const margenHaArs = gen.ha ? gen.margen / gen.ha : null;
  const margenHaUsd = gen.ha && gen.margenUsd != null ? gen.margenUsd / gen.ha : null;
  const tarjetas = `<div style="display:flex;gap:10px;margin:14px 0 10px">
    ${mkCard('Ingresos', gen.ingreso, gen.ingresoUsd, null, '#f7f7f7', '#3a3a3a', '#666')}
    ${mkCard('Costos',   gen.costo,   gen.costoUsd,   pctCosto,  '#f7f7f7', '#3a3a3a', '#666')}
    ${mkCard('Margen total',  gen.margen, gen.margenUsd, pctMargen, margenNeg?C_NEG:BORDO, '#fff', 'rgba(255,255,255,.8)')}
    ${mkCard('Margen/ha', margenHaArs, margenHaUsd, null, '#f7f7f7', '#3a3a3a', '#666')}
  </div>`;

  // Avisos
  let avisos = '';
  if (meta.nIngresosEstimados > 0) avisos += `<div style="background:${EST_BG};border:1px solid #e9c46a;border-radius:6px;padding:6px 12px;margin-bottom:8px;font-size:12px;color:${EST_COL}">⚠ ${meta.nIngresosEstimados} ciclo${meta.nIngresosEstimados>1?'s':''} con ingresos estimados.</div>`;
  if (meta.nAlquilerEstimado  > 0) avisos += `<div style="background:${EST_BG};border:1px solid #e9c46a;border-radius:6px;padding:6px 12px;margin-bottom:8px;font-size:12px;color:${EST_COL}">⚠ ${meta.nAlquilerEstimado} ciclo${meta.nAlquilerEstimado>1?'s':''} con alquiler estimado (cuotas aún no facturadas).</div>`;
  if (meta.nIncompletos > 0) avisos += `<div style="background:#fde8e8;border:1px solid ${C_NEG};border-radius:6px;padding:6px 12px;margin-bottom:8px;font-size:12px;color:${C_NEG}">⚠ ${meta.nIncompletos} ciclo${meta.nIncompletos>1?'s':''} incompleto${meta.nIncompletos>1?'s':''}. El margen total es parcial.</div>`;
  if (meta.nEnCursoSinIngresos > 0) avisos += `<div style="background:#fff4d6;border:1px solid #e9c46a;border-radius:6px;padding:6px 12px;margin-bottom:8px;font-size:12px;color:#7a5a00">⚠ ${meta.nEnCursoSinIngresos} ciclo${meta.nEnCursoSinIngresos>1?'s en':' en'} curso sin ingresos registrados (suman solo costos al resultado).</div>`;
  const tcStr = meta.tc ? `TC $${fmtInt(meta.tc)}/US$` : '';
  const html = `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8">
  <title>Resumen de campaña — ${esc(meta.campania)}</title>
  <style>
    @media print {
      @page { margin:14mm 11mm; size:A4 portrait; }
      .no-print { display:none !important; }
      tr { break-inside:avoid; page-break-inside:avoid; }
      table { break-inside:auto; }
      thead { display:table-header-group; }
    }
    * { box-sizing:border-box; }
    body { font-family:Arial,sans-serif; color:#222; margin:0; padding:20px 24px; font-size:12px; line-height:1.4; }
    table { width:100%; border-collapse:collapse; margin-top:10px; }
    thead { display:table-header-group; }
  </style>
  </head><body>
  <div style="border-bottom:3px solid ${BORDO};padding-bottom:10px;margin-bottom:4px">
    <div style="display:flex;justify-content:space-between;align-items:flex-start">
      <div>
        <div style="font-size:18px;font-weight:700;color:${BORDO};margin-bottom:3px">Resumen de campaña</div>
        <div style="font-size:13px;font-weight:600;color:#222">${esc(meta.campania)} · ${esc(campoLabel)} · ${esc(meta.moneda)}</div>
        <div style="font-size:11px;color:#666;margin-top:2px">${meta.fechaGeneracion}${tcStr ? ' · '+tcStr : ''}</div>
      </div>
      <div style="text-align:right;display:flex;flex-direction:column;gap:4px;align-items:flex-end">
        ${meta.nEstimados ? `<span style="background:${EST_BG};color:${EST_COL};padding:2px 10px;border-radius:12px;font-size:11px">${meta.nEstimados} estimado${meta.nEstimados>1?'s':''}</span>` : ''}
        ${meta.nIncompletos ? `<span style="background:#fde8e8;color:${C_NEG};padding:2px 10px;border-radius:12px;font-size:11px">${meta.nIncompletos} incompleto${meta.nIncompletos>1?'s':''}</span>` : ''}
        <button class="no-print" onclick="window.print()" style="margin-top:4px;padding:7px 16px;background:${BORDO};color:#fff;border:none;border-radius:7px;cursor:pointer;font-size:13px">Imprimir / PDF</button>
      </div>
    </div>
  </div>
  ${avisos}
  ${tarjetas}
  <table>${mgHtmlTablaCampania(rpt)}</table>
  <div style="margin-top:16px;font-size:10px;color:#888;border-top:1px solid #e0e0e0;padding-top:8px">
    Labores propias valuadas a tarifa de referencia (costo de oportunidad).
    Ciclos incompletos suman solo los costos cargados.
  </div>
  </body></html>`;

  const w = window.open('', '_blank');
  if (!w) { toast('El navegador bloqueó la ventana emergente', 'var(--bordo)'); return; }
  w.document.write(html);
  w.document.close();
}

// ── Excel campaña ─────────────────────────────────────────────────────────────
function _mgReporteCampaniaExcel(rpt) {
  const { meta } = rpt;
  const hojas = _mgExcelHojasCampania(rpt);
  const nombre = 'resumen_campania_' + (meta.campania||'').replace(/[^a-z0-9]/gi,'_');
  exportarXlsx(hojas, nombre + '_' + new Date().toISOString().split('T')[0]);
}

// ── Paleta de estilos Excel (bordó #8B1A2F) ──────────────────────────────────
const _XL = {
  BORDO:  { patternType: 'solid', fgColor: { rgb: '8B1A2F' } },
  GRIS_H: { patternType: 'solid', fgColor: { rgb: '3B3B3B' } },
  GRIS_S: { patternType: 'solid', fgColor: { rgb: 'E4E4E4' } },
  GRIS_F: { patternType: 'solid', fgColor: { rgb: 'F7F7F7' } },
  ROSA:   { patternType: 'solid', fgColor: { rgb: 'F3E6E9' } },
  BLANC:  { patternType: 'solid', fgColor: { rgb: 'FFFFFF' } },

  tBlanco:  { bold: true, color: { rgb: 'FFFFFF' } },
  tBordo:   { bold: true, color: { rgb: '8B1A2F' } },
  tNegro:   { bold: true, color: { rgb: '222222' } },
  tRojo:    { color: { rgb: 'CC0000' } },
  tItalic:  { italic: true },

  cHdr: (nc) => { // header cell: gris oscuro + texto blanco negrita
    const o = {};
    for (let c = 0; c < nc; c++) o[c] = { font: { bold: true, color: { rgb: 'FFFFFF' } }, fill: { patternType:'solid', fgColor:{ rgb:'3B3B3B' } } };
    return o;
  },
  cTitulo: (nc) => { // fila de título de hoja: bordó + blanco negrita 14pt
    const o = {};
    for (let c = 0; c < nc; c++) o[c] = { font: { bold: true, sz: 14, color: { rgb: 'FFFFFF' } }, fill: { patternType:'solid', fgColor:{ rgb:'8B1A2F' } } };
    return o;
  },
  cSeccion: (nc) => { // barra de sección: rosado + bordó negrita
    const o = {};
    for (let c = 0; c < nc; c++) o[c] = { font: { bold: true, color: { rgb: '8B1A2F' } }, fill: { patternType:'solid', fgColor:{ rgb:'F3E6E9' } } };
    return o;
  },
  cSubtotal: (nc) => { // subtotal gris claro negrita
    const o = {};
    for (let c = 0; c < nc; c++) o[c] = { font: { bold: true }, fill: { patternType:'solid', fgColor:{ rgb:'F7F7F7' } } };
    return o;
  },
  cTotalCosto: (nc) => { // TOTAL COSTOS gris medio negrita
    const o = {};
    for (let c = 0; c < nc; c++) o[c] = { font: { bold: true }, fill: { patternType:'solid', fgColor:{ rgb:'E4E4E4' } } };
    return o;
  },
  cMargen: (nc) => { // MARGEN BRUTO bordó + blanco negrita
    const o = {};
    for (let c = 0; c < nc; c++) o[c] = { font: { bold: true, color: { rgb: 'FFFFFF' } }, fill: { patternType:'solid', fgColor:{ rgb:'8B1A2F' } } };
    return o;
  },
};

function _isoToDate(s) {
  if (!s || typeof s !== 'string') return s;
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return s;
  return new Date(parseInt(m[1]), parseInt(m[2])-1, parseInt(m[3]));
}

// ── Función pura: hojas Excel para el reporte de ciclo ───────────────────────
function _mgExcelHojasCiclo(rpt, _ciclo) {
  const { meta, totales, secciones, pcts } = rpt;

  const FMT_ARS  = '$ #,##0';
  const FMT_USD  = 'US$ #,##0';
  const FMT_NUM  = '#,##0.00';
  const FMT_PCT  = '0.0%';
  const FMT_FECH = 'dd/mm/yyyy';

  const titulo = `Margen bruto del ciclo — ${meta.campo || ''} · Lote ${meta.lote || ''} · ${meta.cultivo || ''} · ${meta.campania || ''}`;

  // ── Hoja 1: Resumen ──────────────────────────────────────────────────────
  const resFilas = [
    [titulo],
    [],
    ['Campo', meta.campo],
    ['Lote', meta.lote],
    ['Cultivo', meta.cultivo],
    ['Campaña', meta.campania],
    ['ha', meta.ha],
    ['Período desde', _isoToDate(meta.desde)],
    ['Período hasta', _isoToDate(meta.hasta)],
    ['Días', meta.dias],
    ['Estado', meta.estado],
    ['Moneda', meta.moneda],
    ['TC de referencia ($/US$)', meta.tc],
    [],
    ['', 'ARS', 'USD'],
    ['Ingreso total',  totales.totalIngresoArs != null ? totales.totalIngresoArs : null, totales.totalIngresoUsd != null ? totales.totalIngresoUsd : null],
    ['Costo total',    totales.totalCostoArs   != null ? totales.totalCostoArs   : null, totales.totalCostoUsd   != null ? totales.totalCostoUsd   : null],
    ['Margen bruto',   totales.margenArs       != null ? totales.margenArs       : null, totales.margenUsd       != null ? totales.margenUsd       : null],
    [],
    ['', 'ARS/ha', 'USD/ha'],
    ['Ingreso/ha', meta.ha ? totales.totalIngresoArs / meta.ha : null, meta.ha && totales.totalIngresoUsd != null ? totales.totalIngresoUsd / meta.ha : null],
    ['Costo/ha',   meta.ha ? totales.totalCostoArs   / meta.ha : null, meta.ha && totales.totalCostoUsd   != null ? totales.totalCostoUsd   / meta.ha : null],
    ['Margen/ha',  meta.ha ? totales.margenArs        / meta.ha : null, meta.ha && totales.margenUsd       != null ? totales.margenUsd       / meta.ha : null],
    [],
    ['% Costo / Ingreso', totales.costoSobreIngreso],
    ['% Margen / Ingreso', totales.margenSobreIngreso],
    ['Incompleto', totales.incompleto ? 'Sí' : 'No'],
    ['Líneas faltantes', totales.nFaltantes],
    ['Líneas estimadas', totales.nEstimados],
    [],
    ['Generado el', _isoToDate(meta.fechaGeneracion) || meta.fechaGeneracion],
  ];
  // Estilos hoja resumen
  const resEsI = {};
  resEsI[0] = _XL.cTitulo(2)[0] ? Object.fromEntries(Array.from({length:2},(_,c)=>[c,_XL.cTitulo(2)[c]])) : {};
  // Columnas montos: col 1 ARS, col 2 USD
  const resEst = { 0: resEsI[0] };
  resFilas.forEach((_, ri) => {
    const v1 = resFilas[ri][1], v2 = resFilas[ri][2];
    if (typeof v1 === 'number' && ri > 13) {
      if (!resEst[ri]) resEst[ri] = {};
      resEst[ri][1] = { numFmt: FMT_ARS };
      if (v2 != null) resEst[ri][2] = { numFmt: FMT_USD };
    }
    if (ri === 24 || ri === 25) { // %
      if (!resEst[ri]) resEst[ri] = {};
      resEst[ri][1] = { numFmt: FMT_PCT };
    }
  });

  const resHoja = {
    nombre: 'Resumen',
    filas: resFilas,
    config: {
      anchos: [{ wch: 30 }, { wch: 18 }, { wch: 14 }],
      formats: ['', FMT_ARS, FMT_USD],
      estilos: { 0: _XL.cTitulo(3) },
      freeze: { ySplit: 2 },
    },
  };

  // ── Hoja 2: Ingresos y costos ────────────────────────────────────────────
  const CAB_IC = ['Sección','Concepto','Cantidad','Unidad','Precio unit.','ARS','USD','TC','ARS/ha','% total','Calculado','Ajustado','Nota','Estimado','Faltante'];
  const NC_IC = CAB_IC.length;
  const icFilas = [[titulo], [], CAB_IC];
  const icEst = {
    0: _XL.cTitulo(NC_IC),
    2: _XL.cHdr(NC_IC),
  };
  let icRi = 3;
  let curSec = null;
  const todasLineas = secciones.flatMap(s => s.lineas);
  for (const sec of secciones) {
    if (sec.id !== curSec) {
      icFilas.push([sec.label.toUpperCase(), '', '', '', '', '', '', '', '', '', '', '', '', '', '']);
      icEst[icRi] = _XL.cSeccion(NC_IC);
      icRi++;
      curSec = sec.id;
    }
    for (const l of sec.lineas) {
      const pctV = pcts.porLinea[l.id_ref] != null ? pcts.porLinea[l.id_ref] : null;
      icFilas.push([
        '',
        l.concepto || '',
        l.cantidad != null ? l.cantidad : null,
        l.unidad || '',
        l.precio_unitario != null ? l.precio_unitario : null,
        l.monto_ars != null ? l.monto_ars : null,
        l.monto_usd != null ? l.monto_usd : null,
        meta.tc,
        meta.ha && l.monto_ars != null ? l.monto_ars / meta.ha : null,
        pctV,
        l.origen === 'calculado' ? 'Sí' : 'No',
        l.ajustada ? 'Sí' : 'No',
        l.nota || '',
        l.es_estimado ? 'Sí' : 'No',
        l.monto_ars == null ? 'Sí' : 'No',
      ]);
      if (l.es_estimado) {
        for (let c = 0; c < NC_IC; c++) {
          if (!icEst[icRi]) icEst[icRi] = {};
          icEst[icRi][c] = { font: { italic: true } };
        }
      }
      if (l.monto_ars == null) {
        for (let c = 0; c < NC_IC; c++) {
          if (!icEst[icRi]) icEst[icRi] = {};
          icEst[icRi][c] = { font: { color: { rgb: 'CC0000' } } };
        }
      }
      icRi++;
    }
    // Subtotal de sección (si tiene más de 1 línea)
    if (sec.lineas.length > 1) {
      icFilas.push([`Subtotal ${sec.label}`, '', '', '', '', sec.subtotalArs, sec.subtotalUsd, '', meta.ha ? sec.subtotalArs / meta.ha : null, '', '', '', '', '', '']);
      icEst[icRi] = _XL.cSubtotal(NC_IC);
      icRi++;
    }
  }
  // Fila TOTAL COSTOS
  const costoSec = secciones.filter(s => s.tipo === 'costo');
  const sumCostoArs = costoSec.reduce((s, x) => s + (x.subtotalArs || 0), 0);
  const sumCostoUsd = costoSec.some(x => x.subtotalUsd == null) ? null : costoSec.reduce((s, x) => s + (x.subtotalUsd || 0), 0);
  icFilas.push(['TOTAL COSTOS', '', '', '', '', sumCostoArs, sumCostoUsd, '', meta.ha ? sumCostoArs / meta.ha : null, totales.costoSobreIngreso, '', '', '', '', '']);
  icEst[icRi] = _XL.cTotalCosto(NC_IC);
  icRi++;
  // Fila MARGEN BRUTO
  icFilas.push(['MARGEN BRUTO', '', '', '', '', totales.margenArs, totales.margenUsd, '', meta.ha ? totales.margenArs / meta.ha : null, totales.margenSobreIngreso, '', '', '', '', '']);
  icEst[icRi] = _XL.cMargen(NC_IC);

  const icHoja = {
    nombre: 'Ingresos y costos',
    filas: icFilas,
    config: {
      anchos: [{ wch: 18 }, { wch: 36 }, { wch: 10 }, { wch: 10 }, { wch: 14 }, { wch: 14 }, { wch: 12 }, { wch: 10 }, { wch: 12 }, { wch: 9 }, { wch: 9 }, { wch: 9 }, { wch: 20 }, { wch: 9 }, { wch: 9 }],
      formats: ['', '', FMT_NUM, '', FMT_NUM, FMT_ARS, FMT_USD, FMT_ARS, FMT_ARS, FMT_PCT, '', '', '', '', ''],
      estilos: icEst,
      freeze: { ySplit: 3 },
      autofilter: true,
      landscape: true,
    },
  };

  // ── Hoja 3: Labores ──────────────────────────────────────────────────────
  const CAB_LAB = ['Concepto', 'Pasadas', 'ha', 'Tarifa ARS/ha', 'Monto ARS', 'Monto USD', 'ARS/ha', 'Nota'];
  const NC_LAB = CAB_LAB.length;
  const laboresL = secciones.find(s => s.id === 'labores')?.lineas || [];
  const labFilas = [[titulo], [], CAB_LAB, ...laboresL.map(l => [
    l.concepto || '', l.cantidad != null ? l.cantidad : null, null,
    l.precio_unitario != null ? l.precio_unitario : null,
    l.monto_ars, l.monto_usd, meta.ha && l.monto_ars != null ? l.monto_ars / meta.ha : null, l.nota || '',
  ])];
  const labEst = { 0: _XL.cTitulo(NC_LAB), 2: _XL.cHdr(NC_LAB) };
  const labHoja = {
    nombre: 'Labores',
    filas: labFilas,
    config: {
      anchos: [{ wch: 36 }, { wch: 9 }, { wch: 9 }, { wch: 14 }, { wch: 14 }, { wch: 12 }, { wch: 12 }, { wch: 24 }],
      formats: ['', FMT_NUM, FMT_NUM, FMT_ARS, FMT_ARS, FMT_USD, FMT_ARS, ''],
      estilos: labEst,
      freeze: { ySplit: 3 },
    },
  };

  // ── Hoja 4: Insumos ──────────────────────────────────────────────────────
  const CAB_INS = ['Producto', 'Rubro', 'Cantidad', 'Unidad', 'Precio unit.', 'Monto ARS', 'Monto USD', 'Nota'];
  const NC_INS = CAB_INS.length;
  const insumosL = secciones.find(s => s.id === 'insumos')?.lineas || [];
  const insFilas = [[titulo], [], CAB_INS, ...insumosL.map(l => [
    l.concepto || '', l.rubro || '', l.cantidad != null ? l.cantidad : null, l.unidad || '',
    l.precio_unitario != null ? l.precio_unitario : null,
    l.monto_ars, l.monto_usd, l.nota || '',
  ])];
  const insEst = { 0: _XL.cTitulo(NC_INS), 2: _XL.cHdr(NC_INS) };
  const insHoja = {
    nombre: 'Insumos',
    filas: insFilas,
    config: {
      anchos: [{ wch: 36 }, { wch: 16 }, { wch: 10 }, { wch: 10 }, { wch: 14 }, { wch: 14 }, { wch: 12 }, { wch: 24 }],
      formats: ['', '', FMT_NUM, '', FMT_ARS, FMT_ARS, FMT_USD, ''],
      estilos: insEst,
      freeze: { ySplit: 3 },
    },
  };

  return [resHoja, icHoja, labHoja, insHoja];
}

// ── Función pura: hojas Excel para el resumen de campaña ─────────────────────
function _mgExcelHojasCampania(rpt) {
  const { meta, lineasCiclos, campos, totalesPorCampo, totalGeneral } = rpt;

  const FMT_ARS  = '$ #,##0';
  const FMT_USD  = 'US$ #,##0';
  const FMT_PCT  = '0.0%';
  const FMT_FECH = 'dd/mm/yyyy';
  const FMT_HA   = '#,##0.0';

  const tituloBase = `Resumen de campaña ${meta.campania || ''}`;

  // ── Hoja Resumen ─────────────────────────────────────────────────────────
  const gen = totalGeneral;
  const pctM = gen.ingreso ? gen.margen / gen.ingreso : null;
  const NC_RES = 3;
  const resFilas = [
    [tituloBase],
    [],
    ['Campaña', meta.campania],
    ['Moneda', meta.moneda],
    ['TC de referencia ($/US$)', meta.tc],
    ['Fecha de generación', meta.fechaGeneracion],
    ['Ciclos calculados', meta.nCiclos],
    ['Ciclos sin calcular', meta.nSinCalc],
    ['Ciclos incompletos', meta.nIncompletos],
    ['Ciclos con ingreso estimado', meta.nIngresosEstimados || 0],
    ['Ciclos con alquiler estimado', meta.nAlquilerEstimado || 0],
    [],
    ['', 'ARS', 'USD'],
    ['Ingresos total', gen.ingreso, gen.ingresoUsd],
    ['Costos total', gen.costo, gen.costoUsd],
    ['Margen total', gen.margen, gen.margenUsd],
    ['ha total', gen.ha],
    ['Margen/ha (ARS)', gen.ha && gen.margen != null ? gen.margen / gen.ha : null],
    ['Margen/ha (USD)', gen.ha && gen.margenUsd != null ? gen.margenUsd / gen.ha : null],
    ['Margen % del ingreso', pctM],
  ];
  const resEst = {
    0: _XL.cTitulo(NC_RES),
    12: _XL.cHdr(NC_RES),
  };
  [13, 14, 15, 17, 18].forEach(ri => {
    resEst[ri] = {};
    resEst[ri][1] = { numFmt: FMT_ARS };
    if (resFilas[ri][2] != null) resEst[ri][2] = { numFmt: FMT_USD };
  });
  resEst[19] = { 1: { numFmt: FMT_PCT } };
  // MARGEN BRUTO row in bordó
  resEst[15] = _XL.cMargen(NC_RES);

  const resHoja = {
    nombre: 'Resumen',
    filas: resFilas,
    config: {
      anchos: [{ wch: 32 }, { wch: 18 }, { wch: 14 }],
      formats: ['', FMT_ARS, FMT_USD],
      estilos: resEst,
      freeze: { ySplit: 2 },
    },
  };

  // ── Una hoja por campo ────────────────────────────────────────────────────
  const CAB_C = ['Lote', 'Cultivo', 'ha', 'Ingresos ARS', 'Costos ARS', 'Margen ARS', 'Margen USD', 'Margen %', 'Margen/ha ARS', 'Estado', 'Desde', 'Hasta'];
  const NC_C = CAB_C.length;

  const campoHojas = campos.map(campo => {
    const filasCiclo = lineasCiclos.filter(l => l.campo === campo);
    const totC = totalesPorCampo.find(t => t.campo === campo);
    const tituloC = `${tituloBase} — ${campo}`;
    const filas = [[tituloC], [], CAB_C];
    const est = { 0: _XL.cTitulo(NC_C), 2: _XL.cHdr(NC_C) };
    let ri = 3;
    for (const l of filasCiclo) {
      const pctL = l.ingreso ? l.margen / l.ingreso : null;
      filas.push([
        l.lote, l.cultivo, l.ha, l.ingreso, l.costo, l.margen, l.margenUsd,
        pctL, l.ha && l.margen != null ? l.margen / l.ha : null,
        l.estado, _isoToDate(l.desde), _isoToDate(l.hasta),
      ]);
      if (l.incompleto) {
        for (let c = 0; c < NC_C; c++) { if (!est[ri]) est[ri] = {}; est[ri][c] = { font: { color: { rgb: 'CC0000' } } }; }
      }
      ri++;
    }
    if (totC) {
      const pctTC = totC.ingreso ? totC.margen / totC.ingreso : null;
      filas.push(['TOTAL ' + campo.toUpperCase(), '', totC.ha, totC.ingreso, totC.costo, totC.margen, totC.margenUsd,
                  pctTC, totC.ha && totC.margen != null ? totC.margen / totC.ha : null, '', '', '']);
      est[ri] = _XL.cMargen(NC_C);
    }
    return {
      nombre: campo.slice(0, 31),
      filas,
      config: {
        anchos: [{ wch: 10 }, { wch: 14 }, { wch: 9 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 12 }, { wch: 9 }, { wch: 14 }, { wch: 12 }, { wch: 12 }, { wch: 12 }],
        formats: ['', '', FMT_HA, FMT_ARS, FMT_ARS, FMT_ARS, FMT_USD, FMT_PCT, FMT_ARS, '', FMT_FECH, FMT_FECH],
        estilos: est,
        freeze: { ySplit: 3 },
        autofilter: true,
      },
    };
  });

  // ── Hoja Detalle ──────────────────────────────────────────────────────────
  const CAB_D = ['Campo', 'Lote', 'Cultivo', 'Campaña', 'Estado', 'ha', 'Ingresos ARS', 'Costos ARS', 'Margen ARS', 'Ingresos USD', 'Costos USD', 'Margen USD', 'Margen %', 'Margen/ha ARS', 'Incompleto', 'Estimados'];
  const NC_D = CAB_D.length;
  const detFilas = [[tituloBase + ' — Detalle'], [], CAB_D];
  const detEst = { 0: _XL.cTitulo(NC_D), 2: _XL.cHdr(NC_D) };
  let dri = 3;
  for (const l of lineasCiclos) {
    const pctL = l.ingreso ? l.margen / l.ingreso : null;
    detFilas.push([
      l.campo, l.lote, l.cultivo, l.campania, l.estado, l.ha,
      l.ingreso, l.costo, l.margen, l.ingresoUsd, l.costoUsd, l.margenUsd,
      pctL, l.ha && l.margen != null ? l.margen / l.ha : null,
      l.incompleto ? 'Sí' : 'No', l.nEstimados,
    ]);
    if (l.incompleto) {
      for (let c = 0; c < NC_D; c++) { if (!detEst[dri]) detEst[dri] = {}; detEst[dri][c] = { font: { color: { rgb: 'CC0000' } } }; }
    }
    dri++;
  }
  // TOTAL GENERAL row
  const pctTG = totalGeneral.ingreso ? totalGeneral.margen / totalGeneral.ingreso : null;
  detFilas.push(['TOTAL GENERAL', '', '', '', '', totalGeneral.ha,
    totalGeneral.ingreso, totalGeneral.costo, totalGeneral.margen,
    totalGeneral.ingresoUsd, totalGeneral.costoUsd, totalGeneral.margenUsd,
    pctTG, totalGeneral.ha && totalGeneral.margen != null ? totalGeneral.margen / totalGeneral.ha : null, '', '']);
  detEst[dri] = _XL.cMargen(NC_D);

  const detHoja = {
    nombre: 'Detalle',
    filas: detFilas,
    config: {
      anchos: [{ wch: 20 }, { wch: 10 }, { wch: 14 }, { wch: 10 }, { wch: 12 }, { wch: 9 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 9 }, { wch: 14 }, { wch: 10 }, { wch: 9 }],
      formats: ['', '', '', '', '', FMT_HA, FMT_ARS, FMT_ARS, FMT_ARS, FMT_USD, FMT_USD, FMT_USD, FMT_PCT, FMT_ARS, '', ''],
      estilos: detEst,
      freeze: { ySplit: 3 },
      autofilter: true,
      landscape: true,
    },
  };

  return [resHoja, ...campoHojas, detHoja];
}


if (typeof module !== 'undefined') {
  module.exports = { mgHtmlTablaReporte, mgHtmlTablaCampania, _mgFmtFechaPdf, _mgFmtIntPdf, _mgExcelHojasCiclo, _mgExcelHojasCampania };
}
