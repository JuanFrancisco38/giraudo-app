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

if (typeof module !== 'undefined') {
  module.exports = { mgHtmlTablaReporte, _mgFmtFechaPdf, _mgFmtIntPdf };
}
