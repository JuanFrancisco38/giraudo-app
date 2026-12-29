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

  // Para plurianual: usar campaña seleccionada y recortar ocupación a esa campaña
  const campRpt = ciclo.plurianual && _mgFichaCampSel ? _mgFichaCampSel : ciclo.campania;
  const campRptN = mgNormalizarCampania(campRpt);

  const ciclosDelLote = (_mgCiclos||[]).filter(c => c.lote_id === ciclo.lote_id && mgNormalizarCultivo(c.cultivo) === cultNorm).sort((a,b) => (a.fecha_inicio||'').localeCompare(b.fecha_inicio||''));
  const idxC = ciclosDelLote.findIndex(c => c.id === ciclo.id);
  const cicloAnt = idxC > 0 ? ciclosDelLote[idxC - 1] : null;
  const ocup    = mgCalcularOcupacion(ciclo, cicloAnt);
  const ocupRpt = ciclo.plurianual ? (mgOcupacionEnCampania(ocup, campRptN) || ocup) : ocup;

  const incompleto = (_mgMargenLineas||[]).some(l => !l.excluida && l.monto_ars == null && !l._aviso_implicito);
  const _valsEstado = { incompleto, nIngresosEst: _mgSinPrecioActual || (_mgMargenLineas||[]).some(l => !l.excluida && l.precio_mercado) ? 1 : 0, origen: _mgMargenData?.estado === 'cerrado' ? 'guardado' : 'calculado' };
  const estado  = mgEstadoMargenCiclo(_valsEstado, ciclo);

  // Subtítulo de campaña para plurianual: "Campaña 27/28 (2 de 4)"
  let subtituloCampania = null;
  if (ciclo.plurianual) {
    const camps = (_mgCampaniasFicha ? _mgCampaniasFicha(ciclo) : []);
    const idxCamp = camps.indexOf(campRptN);
    const nTotal = ciclo.vida_util_campanias || camps.length;
    subtituloCampania = `Campaña ${campRptN}${idxCamp >= 0 ? ` (${idxCamp + 1} de ${nTotal})` : ''}`;
  }

  const cicloParaRpt = ciclo.plurianual ? { ...ciclo, campania: campRpt } : ciclo;

  const rpt = mgArmarReporteCiclo(cicloParaRpt, _mgMargenLineas, {
    ha:         ciclo.hectareas || null,
    tc,
    moneda,
    campo,
    lote:       lote.lote || '',
    desde:      ocupRpt ? ocupRpt.desde : null,
    hasta:      ocupRpt ? ocupRpt.hasta : null,
    estado,
    kgCosecha:  _mgKgCosechaActual || 0,
    precios:    _mgPreciosCache,
    preciosMercado: _mgMargenData?.estado === 'cerrado' ? [] : _mgMercadoCache,
    subtituloCampania,
  });

  // Para alfalfas plurianuales: añadir datos de todas las campañas vividas al rpt
  if (ciclo.plurianual && _mgValsCampanias) {
    rpt.campanias = _mgValsCampanias(ciclo);
  }
  if (ciclo.plurianual && _mgRollosPorCampania) {
    rpt.rollosPorCampania = _mgRollosPorCampania(ciclo);
  }
  if (ciclo.plurianual && _mgImplantacionResumen) {
    rpt.implantacion = _mgImplantacionResumen(ciclo);
  }

  if (formato === 'excel') {
    _mgReporteCicloExcel(rpt, cicloParaRpt);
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
    if (l._aviso_implicito) {
      return `<tr>
        ${tdL(`<span style="color:#888;font-style:italic">${esc(l.concepto||'')}</span>`, ';background:#fafafa')}
        ${tdR('—', ';background:#fafafa')}${tdR('—', ';background:#fafafa')}${tdR('—', ';background:#fafafa')}${tdR('', ';background:#fafafa')}
      </tr>`;
    }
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

  // ── INGRESOS (tres aportes: Agrícola / Ganadero / Otros) ─────────────────
  if (secIngreso.length) {
    // Aporte agrícola = granos + rollos
    const secAgricola = secIngreso.filter(s => ['ingresos','rollos'].includes(s.id));
    // Aporte ganadero = carne_producida
    const secGanadero = secIngreso.filter(s => s.id === 'carne');
    // Otros ingresos = pastaje y cualquier otra
    const secOtros    = secIngreso.filter(s => !['ingresos','rollos','carne'].includes(s.id));

    const aportes = rpt.totales && rpt.totales.aportes ? rpt.totales.aportes : null;

    function bloqueAporte(label, secs, sumArs) {
      if (!secs.some(s => s.lineas.length)) return '';
      let h = `<tr><td colspan="5" style="padding:5px 9px;font-size:11px;font-weight:700;color:#fff;background:#555;border-top:2px solid ${BORDO}">${label}${sumArs != null ? ` <span style="font-size:10px;font-weight:400;margin-left:8px">${fmtArs(sumArs)}</span>` : ''}</td></tr>`;
      secs.forEach(s => {
        if (!s.lineas.length) return;
        const subLabel = { ingresos: null, rollos: 'ROLLOS', carne: 'CARNE', pastaje: 'PASTAJE' }[s.id];
        if (subLabel) h += `<tr><td colspan="5" style="padding:4px 9px;font-size:11px;font-weight:700;color:${BORDO};background:#f3e6e9;border-top:1px solid ${BORDO}">${subLabel}</td></tr>`;
        s.lineas.forEach(l => { h += trLinea(l); });
      });
      return h;
    }

    tbody += bloqueAporte('APORTE AGRÍCOLA', secAgricola, aportes ? aportes.agricola : null);
    tbody += bloqueAporte('APORTE GANADERO', secGanadero, aportes ? aportes.ganadero : null);
    tbody += bloqueAporte('OTROS INGRESOS',  secOtros,    aportes ? aportes.otros    : null);
  }

  // ── COSTOS ────────────────────────────────────────────────────────────────
  if (secCosto.length) {
    tbody += `<tr><td colspan="5" style="padding:6px 9px;font-size:11px;font-weight:700;color:#fff;background:#3b3b3b;border-top:2px solid #555">COSTOS</td></tr>`;

    secCosto.forEach(s => {
      // Nombre para mostrar en la franja rosada
      const rubroLabels = {
        insumos: 'INSUMOS', labores: 'LABORES PROPIAS', contratistas: 'CONTRATISTAS',
        implantacion: 'IMPLANTACIÓN',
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
      const pctV = (pcts.totalCosto && sumArs) ? sumArs / pcts.totalCosto : null;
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

  // ── Indiferencia y costo de producción ────────────────────────────────────
  const ind = rpt.indiferencia;
  if (ind) {
    const l1 = ['Rendimiento de indiferencia: <strong>' + ind.rinde + '</strong>' + (ind.rindeQq ? ' (' + ind.rindeQq + ')' : ''),
      ind.lote, ind.notaPrecio, ind.notaCosto].filter(Boolean).join(' · ');
    const l2 = ['Costo de producir: <strong>' + ind.costo + '</strong>' + (ind.costoAlt ? ' (' + ind.costoAlt + ')' : ''),
      ind.costoDetalle, ind.notaCosto].filter(Boolean).join(' · ');
    rendRow += `<div style="font-size:11px;color:#555;background:#f9f9f9;border:1px solid #e8e8e8;border-radius:6px;padding:7px 14px;margin-bottom:12px">
      <div${ind.negativo ? ` style="color:${C_NEG}"` : ''}>${l1}</div><div>${l2}</div></div>`;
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

  // ── Bloque alfalfa: Campañas vividas ─────────────────────────────────────
  let bloqueAlfalfaHtml = '';
  if (rpt.campanias && rpt.campanias.length > 0) {
    const THA = 'padding:5px 8px;font-size:10px;text-align:right;white-space:nowrap;background:#3b3b3b;color:#fff';
    const THA1 = 'padding:5px 8px;font-size:10px;background:#3b3b3b;color:#fff';
    const campRows = rpt.campanias.map(c => {
      const esCurr = c.campania === meta.campania;
      const bg = esCurr ? ';background:#f9f1f3' : '';
      const td0 = `<td style="padding:4px 8px;font-size:10px;border-bottom:1px solid #efefef${bg}${esCurr?';font-weight:700':''}">` + esc(c.campania) + `</td>`;
      function tdV(v, neg) { const col = neg&&v!=null&&v<0?';color:#7f1d1d':''; return `<td style="padding:4px 8px;font-size:10px;text-align:right;border-bottom:1px solid #efefef${bg}${col}">${v!=null?fmtArs(v):'—'}</td>`; }
      return `<tr>${td0}${tdV(c.ingresoArs)}${tdV(c.costoArs)}${tdV(c.margenArs,true)}${tdV(c.aporteAgricola)}${tdV(c.aporteGanadero)}${tdV(c.aporteOtros)}<td style="padding:4px 8px;font-size:10px;text-align:right;border-bottom:1px solid #efefef${bg}">${c.margenArs!=null&&c.ingresoArs?((c.margenArs/c.ingresoArs*100).toFixed(1).replace('.',',')+' %'):'—'}</td></tr>`;
    });
    const acumInc = rpt.campanias.reduce((s,c) => s + (c.ingresoArs||0), 0);
    const acumCos = rpt.campanias.reduce((s,c) => s + (c.costoArs||0), 0);
    const acumMgn = acumInc - acumCos;
    const acumAgr = rpt.campanias.reduce((s,c) => s + (c.aporteAgricola||0), 0);
    const acumGan = rpt.campanias.reduce((s,c) => s + (c.aporteGanadero||0), 0);
    const acumOtr = rpt.campanias.reduce((s,c) => s + (c.aporteOtros||0), 0);
    const bgM = `background:${acumMgn>=0?BORDO:C_NEG};color:#fff`;
    const acumRow = `<tr style="${bgM}"><td style="padding:4px 8px;font-size:10px;font-weight:700">Acumulado</td><td style="padding:4px 8px;font-size:10px;text-align:right;font-weight:700">${fmtArs(acumInc)}</td><td style="padding:4px 8px;font-size:10px;text-align:right;font-weight:700">${fmtArs(acumCos)}</td><td style="padding:4px 8px;font-size:10px;text-align:right;font-weight:700">${fmtArs(acumMgn)}</td><td style="padding:4px 8px;font-size:10px;text-align:right;font-weight:700">${fmtArs(acumAgr)}</td><td style="padding:4px 8px;font-size:10px;text-align:right;font-weight:700">${fmtArs(acumGan)}</td><td style="padding:4px 8px;font-size:10px;text-align:right;font-weight:700">${fmtArs(acumOtr)}</td><td style="padding:4px 8px;font-size:10px;text-align:right;font-weight:700">${acumInc?((acumMgn/acumInc*100).toFixed(1).replace('.',',')+' %'):'—'}</td></tr>`;

    bloqueAlfalfaHtml = `
    <div style="margin-top:20px;page-break-inside:avoid">
      <div style="font-size:13px;font-weight:700;color:${BORDO};border-bottom:2px solid ${BORDO};padding-bottom:4px;margin-bottom:8px">Campañas vividas</div>
      <table style="width:100%;border-collapse:collapse;font-size:10px">
        <thead><tr>
          <th style="${THA1}">Campaña</th><th style="${THA}">Ingresos</th><th style="${THA}">Costos</th><th style="${THA}">Margen</th>
          <th style="${THA}">Agrícola</th><th style="${THA}">Ganadero</th><th style="${THA}">Otros</th><th style="${THA}">% Mgn</th>
        </tr></thead>
        <tbody>${campRows.join('')}${acumRow}</tbody>
      </table>
    </div>`;

    if (rpt.rollosPorCampania && rpt.rollosPorCampania.length > 0) {
      const rolRows = rpt.rollosPorCampania.map(r => `<tr>
        <td style="padding:3px 8px;font-size:10px;border-bottom:1px solid #efefef">${esc(r.campania)}</td>
        <td style="padding:3px 8px;font-size:10px;text-align:right;border-bottom:1px solid #efefef">${r.hechos!=null?r.hechos:'—'}</td>
        <td style="padding:3px 8px;font-size:10px;text-align:right;border-bottom:1px solid #efefef">${r.vendidos!=null?r.vendidos:'—'}</td>
        <td style="padding:3px 8px;font-size:10px;text-align:right;border-bottom:1px solid #efefef">${r.consumo!=null?r.consumo:'—'}</td>
        <td style="padding:3px 8px;font-size:10px;border-bottom:1px solid #efefef">${esc(r.tandas||'')}</td>
      </tr>`).join('');
      bloqueAlfalfaHtml += `
      <div style="margin-top:16px;page-break-inside:avoid">
        <div style="font-size:13px;font-weight:700;color:${BORDO};border-bottom:2px solid ${BORDO};padding-bottom:4px;margin-bottom:8px">Rollos</div>
        <table style="width:100%;border-collapse:collapse;font-size:10px">
          <thead><tr>
            <th style="${THA1}">Campaña</th><th style="${THA}">Hechos</th><th style="${THA}">Vendidos</th><th style="${THA}">Consumo</th><th style="${THA1}">Tandas</th>
          </tr></thead>
          <tbody>${rolRows}</tbody>
        </table>
      </div>`;
    }

    if (rpt.implantacion) {
      const imp = rpt.implantacion;
      bloqueAlfalfaHtml += `
      <div style="margin-top:16px;page-break-inside:avoid">
        <div style="font-size:13px;font-weight:700;color:${BORDO};border-bottom:2px solid ${BORDO};padding-bottom:4px;margin-bottom:8px">Implantación</div>
        <div style="font-size:11px;color:#444;line-height:1.6">
          Total: <strong>${fmtArs(imp.totalArs)}</strong> ·
          Vida útil: <strong>${imp.vidaUtil} campaña${imp.vidaUtil>1?'s':''}</strong> ·
          Cuota/campaña: <strong>${fmtArs(imp.cuotaArs)}</strong>
        </div>
      </div>`;
    }
  }

  // ── Fila de aportes (debajo de tarjetas) ─────────────────────────────────
  let aportesRow = '';
  const ap = totales.aportes;
  if (ap && (ap.agricola || ap.ganadero || ap.otros)) {
    aportesRow = `<div style="display:flex;gap:8px;flex-wrap:wrap;font-size:11px;color:#555;background:#f9f9f9;border:1px solid #e8e8e8;border-radius:6px;padding:7px 14px;margin-bottom:12px">
      <span>Agrícola: <strong>${fmtArs(ap.agricola)}</strong></span>
      ${ap.ganadero ? `<span>· Ganadero: <strong>${fmtArs(ap.ganadero)}</strong></span>` : ''}
      ${ap.otros    ? `<span>· Otros: <strong>${fmtArs(ap.otros)}</strong></span>` : ''}
    </div>`;
  }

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
        ${meta.subtituloCampania ? `<div style="font-size:11px;color:${BORDO};font-weight:600;margin-top:2px">${esc(meta.subtituloCampania)}</div>` : ''}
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
  ${aportesRow}
  ${rendRow}
  <table>
    <thead>${thead}</thead>
    <tbody>${mgHtmlTablaReporte(rpt)}</tbody>
  </table>
  ${bloqueAlfalfaHtml}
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
  const ciclosCamp = _mgCiclos.filter(c => {
    if (!c.plurianual) return mgNormalizarCampania(c.campania) === _mgCampSel;
    return mgCicloVivoEnCampania(c, _mgCampSel);
  });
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
    <th style="${TH}">Margen/ha</th>
    <th style="${TH}">Agrícola</th><th style="${TH}">Ganadero</th>
    <th style="${TH1}">Estado</th>
  </tr>`;

  function td(s, extra) { return `<td style="padding:4px 8px;font-size:11px;border-bottom:1px solid #efefef${extra||''}">${s}</td>`; }
  function tdR(s, extra) { return td(s, (extra||'')+';text-align:right'); }

  let html = '<thead>' + thead + '</thead><tbody>';

  campos.forEach(campo => {
    const filas = lineasCiclos.filter(l => l.campo === campo);
    const totC  = totalesPorCampo.find(t => t.campo === campo);

    // Barra de campo (gris oscuro, con page-break-after:avoid para no quedar sola)
    html += `<tr style="break-after:avoid;page-break-after:avoid">
      <td colspan="11" style="padding:6px 9px;font-size:11px;font-weight:700;color:#fff;background:#3b3b3b;border-top:2px solid #555">
        ${esc(campo.toUpperCase())}
      </td>
    </tr>`;

    filas.forEach(l => {
      const margenPct = l.ingreso ? l.margen / l.ingreso : null;
      const margenCol = l.margen == null ? '' : l.margen >= 0 ? '' : `;color:${C_NEG}`;
      const pBadge    = l.plurianual ? `<span style="font-size:9px;background:#ede8ea;color:#8B1A2F;padding:1px 4px;border-radius:3px;margin-left:3px">∞</span>` : '';
      html += `<tr style="break-inside:avoid;page-break-inside:avoid">
        ${td(esc(l.lote))}
        ${td(esc(l.cultivo)+pBadge)}
        ${tdR(fmtInt(l.ha))}
        ${tdR(priV(l.ingreso, l.ingresoUsd))}
        ${tdR(priV(l.costo, l.costoUsd))}
        ${tdR(`<span style="${margenCol}">${priV(l.margen, l.margenUsd)}</span>`)}
        ${tdR(fmtPct(margenPct))}
        ${tdR(fmtHa(isUsd ? l.margenUsd : l.margen, l.ha))}
        ${tdR(l.aporteAgricola != null ? priV(l.aporteAgricola, null) : '—')}
        ${tdR(l.aporteGanadero != null && l.aporteGanadero > 0 ? priV(l.aporteGanadero, null) : '—')}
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
        ${tdR('', ';background:#e4e4e4')}
        ${tdR('', ';background:#e4e4e4')}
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
    <td style="${tdG}"></td>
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
  cHdr: nc => Object.fromEntries(Array.from({length:nc},(_,c)=>[c,{font:{bold:true,color:{rgb:'FFFFFF'}},fill:{patternType:'solid',fgColor:{rgb:'3B3B3B'}}}])),
  cTitulo: nc => Object.fromEntries(Array.from({length:nc},(_,c)=>[c,{font:{bold:true,sz:14,color:{rgb:'FFFFFF'}},fill:{patternType:'solid',fgColor:{rgb:'8B1A2F'}}}])),
  cSeccion: nc => Object.fromEntries(Array.from({length:nc},(_,c)=>[c,{font:{bold:true,color:{rgb:'8B1A2F'}},fill:{patternType:'solid',fgColor:{rgb:'F3E6E9'}}}])),
  cSubtotal: nc => Object.fromEntries(Array.from({length:nc},(_,c)=>[c,{font:{bold:true},fill:{patternType:'solid',fgColor:{rgb:'F7F7F7'}}}])),
  cTotalCosto: nc => Object.fromEntries(Array.from({length:nc},(_,c)=>[c,{font:{bold:true},fill:{patternType:'solid',fgColor:{rgb:'E4E4E4'}}}])),
  cMargen: nc => Object.fromEntries(Array.from({length:nc},(_,c)=>[c,{font:{bold:true,color:{rgb:'FFFFFF'}},fill:{patternType:'solid',fgColor:{rgb:'8B1A2F'}}}])),
};

// Convierte 'YYYY-MM-DD' al número de serie de Excel (entero, formato dd/mm/yyyy)
// Evita el desfase de zona horaria que tiene new Date(str) / Date.UTC
function _isoToSerial(s) {
  if (!s || typeof s !== 'string') return null;
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return Math.round(Date.UTC(+m[1], +m[2]-1, +m[3]) / 86400000) + 25569;
}

const FMT_ARS  = '$ #,##0';
const FMT_USD  = '"US$" #,##0';
const FMT_NUM  = '#,##0.00';
const FMT_PCT  = '0.0%';
const FMT_FECH = 'dd/mm/yyyy';
const FMT_HA   = '#,##0.0';
const FMT_TC   = '#,##0.00';

// ── Función pura: hojas Excel para el reporte de ciclo ───────────────────────
function _mgExcelHojasCiclo(rpt, _ciclo) {
  const { meta, totales, secciones, pcts } = rpt;
  const titulo = `Margen bruto del ciclo \u2014 ${meta.campo||''} \u00B7 Lote ${meta.lote||''} \u00B7 ${meta.cultivo||''} \u00B7 ${meta.campania||''}`;

  // ── Hoja 1: Resumen (clave/valor) ─────────────────────────────────────────
  // Build rows + per-cell estilos (no column formats — evita pisar textos)
  const NC_RES = 3;

  const resRows = [
    { label: titulo,                 v1: null,                              v2: null, hdr: 'title' },
    { label: '',                     v1: null,                              v2: null },
    { label: 'Campo',                v1: meta.campo,                        v2: null },
    { label: 'Lote',                 v1: meta.lote,                         v2: null },
    { label: 'Cultivo',              v1: meta.cultivo,                      v2: null },
    { label: 'Campaña',              v1: meta.campania,                     v2: null },
    ...(meta.subtituloCampania ? [{ label: 'Plurianual',  v1: meta.subtituloCampania, v2: null }] : []),
    { label: 'ha',                   v1: meta.ha,                           v2: null, fmtB: '#,##0.0' },
    { label: 'Período desde',        v1: _isoToSerial(meta.desde),          v2: null, fmtB: FMT_FECH },
    { label: 'Período hasta',        v1: _isoToSerial(meta.hasta),          v2: null, fmtB: FMT_FECH },
    { label: 'Días',                 v1: meta.dias,                         v2: null, fmtB: '#,##0' },
    { label: 'Estado',               v1: meta.estado,                       v2: null },
    { label: 'Moneda',               v1: meta.moneda,                       v2: null },
    ...(rpt.indiferencia ? [
      { label: 'Rendimiento de indiferencia', v1: [rpt.indiferencia.rinde, rpt.indiferencia.rindeQq, rpt.indiferencia.lote,
          rpt.indiferencia.notaPrecio, rpt.indiferencia.notaCosto].filter(Boolean).join(' · '), v2: null },
      { label: 'Costo de producir', v1: [rpt.indiferencia.costo, rpt.indiferencia.costoDetalle, rpt.indiferencia.costoAlt,
          rpt.indiferencia.notaCosto].filter(Boolean).join(' · '), v2: null },
    ] : []),
    { label: 'TC de referencia ($/US$)', v1: meta.tc,                      v2: null, fmtB: FMT_TC },
    { label: '',                     v1: null,                              v2: null },
    { label: '',                     v1: 'ARS',                             v2: 'USD', hdr: 'sub' },
    { label: 'Ingreso total',        v1: totales.totalIngresoArs,           v2: totales.totalIngresoUsd, fmtB: FMT_ARS, fmtC: FMT_USD },
    { label: 'Costo total',          v1: totales.totalCostoArs,             v2: totales.totalCostoUsd,   fmtB: FMT_ARS, fmtC: FMT_USD },
    { label: 'Margen bruto',         v1: totales.margenArs,                 v2: totales.margenUsd,       fmtB: FMT_ARS, fmtC: FMT_USD, hdr: 'margen' },
    { label: '',                     v1: null,                              v2: null },
    { label: '',                     v1: 'ARS/ha',                          v2: 'USD/ha', hdr: 'sub' },
    { label: 'Ingreso/ha',  v1: meta.ha ? totales.totalIngresoArs/meta.ha : null, v2: meta.ha && totales.totalIngresoUsd != null ? totales.totalIngresoUsd/meta.ha : null, fmtB: FMT_ARS, fmtC: FMT_USD },
    { label: 'Costo/ha',    v1: meta.ha ? totales.totalCostoArs/meta.ha   : null, v2: meta.ha && totales.totalCostoUsd   != null ? totales.totalCostoUsd/meta.ha   : null, fmtB: FMT_ARS, fmtC: FMT_USD },
    { label: 'Margen/ha',   v1: meta.ha ? totales.margenArs/meta.ha        : null, v2: meta.ha && totales.margenUsd       != null ? totales.margenUsd/meta.ha       : null, fmtB: FMT_ARS, fmtC: FMT_USD },
    { label: '',                     v1: null,                              v2: null },
    { label: '% Costo / Ingreso',    v1: totales.costoSobreIngreso,         v2: null, fmtB: FMT_PCT },
    { label: '% Margen / Ingreso',   v1: totales.margenSobreIngreso,        v2: null, fmtB: FMT_PCT },
    { label: 'Incompleto',           v1: totales.incompleto ? 'Sí' : 'No',  v2: null },
    { label: 'Líneas faltantes',     v1: totales.nFaltantes,                v2: null, fmtB: '#,##0' },
    { label: 'Líneas estimadas',     v1: totales.nEstimados,                v2: null, fmtB: '#,##0' },
    { label: '',                     v1: null,                              v2: null },
    { label: 'Generado el',          v1: _isoToSerial(meta.fechaGeneracion) || meta.fechaGeneracion, v2: null, fmtB: FMT_FECH },
  ];

  const resFilas = resRows.map(r => [r.label, r.v1, r.v2]);
  const resEst = {};
  resRows.forEach((r, ri) => {
    if (r.hdr === 'title')  { resEst[ri] = _XL.cTitulo(NC_RES); return; }
    if (r.hdr === 'sub')    { resEst[ri] = _XL.cHdr(NC_RES); return; }
    if (r.hdr === 'margen') {
      // Combinar estilo bordó con numFmt para que las celdas de valor tengan formato y color
      const base = _XL.cMargen(NC_RES);
      resEst[ri] = { ...base };
      if (r.fmtB && r.v1 != null && typeof r.v1 === 'number') resEst[ri][1] = { ...base[1], numFmt: r.fmtB };
      if (r.fmtC && r.v2 != null && typeof r.v2 === 'number') resEst[ri][2] = { ...base[2], numFmt: r.fmtC };
      return;
    }
    if (r.fmtB && r.v1 != null && typeof r.v1 === 'number') {
      if (!resEst[ri]) resEst[ri] = {};
      resEst[ri][1] = { numFmt: r.fmtB };
    }
    if (r.fmtC && r.v2 != null && typeof r.v2 === 'number') {
      if (!resEst[ri]) resEst[ri] = {};
      resEst[ri][2] = { numFmt: r.fmtC };
    }
  });

  const resHoja = {
    nombre: 'Resumen',
    filas: resFilas,
    config: {
      anchos: [{ wch: 30 }, { wch: 18 }, { wch: 14 }],
      estilos: resEst,
      merges: [{ s: { r: 0, c: 0 }, e: { r: 0, c: NC_RES - 1 } }],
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
  const todasLineas = secciones.flatMap(s => s.lineas);
  for (const sec of secciones) {
    icFilas.push([sec.label.toUpperCase(), '', '', '', '', '', '', '', '', '', '', '', '', '', '']);
    icEst[icRi] = _XL.cSeccion(NC_IC);
    icRi++;
    for (const l of sec.lineas) {
      const pctV = pcts.porLinea[l.id_ref] != null ? pcts.porLinea[l.id_ref] : null;
      icFilas.push(['', l.concepto||'', l.cantidad!=null?l.cantidad:null, l.unidad||'',
        l.precio_unitario!=null?l.precio_unitario:null, l.monto_ars!=null?l.monto_ars:null,
        l.monto_usd!=null?l.monto_usd:null, meta.tc,
        meta.ha&&l.monto_ars!=null?l.monto_ars/meta.ha:null, pctV,
        l.origen==='calculado'?'Sí':'No', l.ajustada?'Sí':'No', l.nota||'',
        l.es_estimado?'Sí':'No', l.monto_ars==null?'Sí':'No']);
      if (l._aviso_implicito) { icEst[icRi] = Object.fromEntries(Array.from({length:NC_IC},(_,c)=>[c,{font:{italic:true,color:{rgb:'888888'}}}])); }
      else if (l.es_estimado) { icEst[icRi] = Object.fromEntries(Array.from({length:NC_IC},(_,c)=>[c,{font:{italic:true}}])); }
      else if (l.monto_ars==null) { icEst[icRi] = Object.fromEntries(Array.from({length:NC_IC},(_,c)=>[c,{font:{color:{rgb:'CC0000'}}}])); }
      icRi++;
    }
    if (sec.lineas.length > 1) {
      icFilas.push([`Subtotal ${sec.label}`,'','','','',sec.subtotalArs,sec.subtotalUsd,'',meta.ha?sec.subtotalArs/meta.ha:null,'','','','','','']);
      icEst[icRi] = _XL.cSubtotal(NC_IC);
      icRi++;
    }
  }
  const costoSecs = secciones.filter(s => s.tipo === 'costo');
  const sumCA = costoSecs.reduce((s,x)=>s+(x.subtotalArs||0),0);
  const sumCU = costoSecs.some(x=>x.subtotalUsd==null)?null:costoSecs.reduce((s,x)=>s+(x.subtotalUsd||0),0);
  icFilas.push(['TOTAL COSTOS','','','','',sumCA,sumCU,'',meta.ha?sumCA/meta.ha:null,totales.costoSobreIngreso,'','','','','']);
  icEst[icRi] = _XL.cTotalCosto(NC_IC); icRi++;
  icFilas.push(['MARGEN BRUTO','','','','',totales.margenArs,totales.margenUsd,'',meta.ha?totales.margenArs/meta.ha:null,totales.margenSobreIngreso,'','','','','']);
  icEst[icRi] = _XL.cMargen(NC_IC);

  const icHoja = {
    nombre: 'Ingresos y costos',
    filas: icFilas,
    config: {
      anchos: [{wch:18},{wch:36},{wch:11},{wch:10},{wch:15},{wch:14},{wch:12},{wch:10},{wch:12},{wch:10},{wch:12},{wch:11},{wch:20},{wch:11},{wch:11}],
      formats: ['','',FMT_NUM,'',FMT_NUM,FMT_ARS,FMT_USD,FMT_ARS,FMT_ARS,FMT_PCT,'','','','',''],
      estilos: icEst,
      autofilterRow: 2,
      merges: [{ s:{r:0,c:0}, e:{r:0,c:NC_IC-1} }],
    },
  };

  // ── Hoja 3: Labores ──────────────────────────────────────────────────────
  const CAB_LAB = ['Concepto','Cantidad','Unidad','Tarifa ARS/u','Monto ARS','Monto USD','ARS/ha','Nota'];
  const NC_LAB = CAB_LAB.length;
  const laboresL = secciones.find(s=>s.id==='labores')?.lineas||[];
  const labFilas = [[titulo],[],CAB_LAB,...laboresL.map(l=>[l.concepto||'',l.cantidad!=null?l.cantidad:null,l.unidad||'ha',l.precio_unitario!=null?l.precio_unitario:null,l.monto_ars,l.monto_usd,meta.ha&&l.monto_ars!=null?l.monto_ars/meta.ha:null,l.nota||''])];
  const labHoja = {
    nombre: 'Labores', filas: labFilas,
    config: {
      anchos: [{wch:36},{wch:10},{wch:9},{wch:16},{wch:14},{wch:12},{wch:12},{wch:24}],
      formats: ['',FMT_NUM,FMT_NUM,FMT_ARS,FMT_ARS,FMT_USD,FMT_ARS,''],
      estilos: { 0: _XL.cTitulo(NC_LAB), 2: _XL.cHdr(NC_LAB) },
      autofilterRow: 2,
      merges: [{ s:{r:0,c:0}, e:{r:0,c:NC_LAB-1} }],
    },
  };

  // ── Hoja 4: Insumos ──────────────────────────────────────────────────────
  const CAB_INS = ['Producto','Rubro','Cantidad','Unidad','Precio unit.','Monto ARS','Monto USD','Nota'];
  const NC_INS = CAB_INS.length;
  const insumosL = secciones.find(s=>s.id==='insumos')?.lineas||[];
  const insFilas = [[titulo],[],CAB_INS,...insumosL.map(l=>[l.concepto||'',l.rubro||'',l.cantidad!=null?l.cantidad:null,l.unidad||'',l.precio_unitario!=null?l.precio_unitario:null,l.monto_ars,l.monto_usd,l.nota||''])];
  const insHoja = {
    nombre: 'Insumos', filas: insFilas,
    config: {
      anchos: [{wch:36},{wch:16},{wch:11},{wch:10},{wch:15},{wch:14},{wch:12},{wch:24}],
      formats: ['','',FMT_NUM,'',FMT_ARS,FMT_ARS,FMT_USD,''],
      estilos: { 0: _XL.cTitulo(NC_INS), 2: _XL.cHdr(NC_INS) },
      autofilterRow: 2,
      merges: [{ s:{r:0,c:0}, e:{r:0,c:NC_INS-1} }],
    },
  };

  // ── Hoja 5: Rollos y Pastaje (si hay) ───────────────────────────────────
  const rollosSecL = secciones.filter(s => ['rollos','pastaje','carne'].includes(s.id)).flatMap(s => s.lineas);
  const hojas = [resHoja, icHoja, labHoja, insHoja];
  if (rollosSecL.length) {
    const CAB_ROL = ['Sección','Concepto','Rubro','Cantidad','Unidad','Precio unit.','Monto ARS','Monto USD','Nota'];
    const NC_ROL = CAB_ROL.length;
    const rolFilas = [[titulo],[],CAB_ROL];
    secciones.filter(s => ['rollos','pastaje','carne'].includes(s.id)).forEach(s => {
      if (!s.lineas.length) return;
      rolFilas.push([s.label.toUpperCase(),'','','','','','','','']);
      s.lineas.forEach(l => rolFilas.push([s.label,l.concepto||'',l.rubro||'',l.cantidad!=null?l.cantidad:null,l.unidad||'',l.precio_unitario!=null?l.precio_unitario:null,l.monto_ars,l.monto_usd,l.nota||'']));
    });
    hojas.push({ nombre: 'Rollos Pastaje Carne', filas: rolFilas,
      config: {
        anchos: [{wch:16},{wch:36},{wch:16},{wch:11},{wch:10},{wch:15},{wch:14},{wch:12},{wch:24}],
        formats: ['','','',FMT_NUM,'',FMT_ARS,FMT_ARS,FMT_USD,''],
        estilos: { 0: _XL.cTitulo(NC_ROL), 2: _XL.cHdr(NC_ROL) },
        autofilterRow: 2,
        merges: [{ s:{r:0,c:0}, e:{r:0,c:NC_ROL-1} }],
      },
    });
  }

  // ── Hoja 6: Campañas vividas (solo plurianual) ───────────────────────────
  if (_ciclo && _ciclo.plurianual && rpt && rpt.campanias && rpt.campanias.length > 0) {
    const CAB_CAMP = ['Campaña','Ingresos ARS','Costos ARS','Margen ARS','Agrícola','Ganadero','Otros','% Margen'];
    const NC_CAMP = CAB_CAMP.length;
    const campFilas = [[titulo],[],CAB_CAMP];
    for (const c of rpt.campanias) {
      campFilas.push([c.campania, c.ingresoArs, c.costoArs, c.margenArs, c.aporteAgricola||0, c.aporteGanadero||0, c.aporteOtros||0, c.ingresoArs ? c.margenArs/c.ingresoArs : null]);
    }
    // Fila acumulado
    const sumIngr = rpt.campanias.reduce((s,c)=>s+(c.ingresoArs||0),0);
    const sumCost = rpt.campanias.reduce((s,c)=>s+(c.costoArs||0),0);
    const sumMgn  = sumIngr - sumCost;
    campFilas.push(['Acumulado', sumIngr, sumCost, sumMgn,
      rpt.campanias.reduce((s,c)=>s+(c.aporteAgricola||0),0),
      rpt.campanias.reduce((s,c)=>s+(c.aporteGanadero||0),0),
      rpt.campanias.reduce((s,c)=>s+(c.aporteOtros||0),0),
      sumIngr ? sumMgn/sumIngr : null]);
    const campEst = { 0: _XL.cTitulo(NC_CAMP), 2: _XL.cHdr(NC_CAMP) };
    campEst[campFilas.length - 1] = _XL.cMargen(NC_CAMP);
    hojas.push({ nombre: 'Campañas', filas: campFilas,
      config: {
        anchos: [{wch:12},{wch:14},{wch:14},{wch:14},{wch:14},{wch:14},{wch:14},{wch:10}],
        formats: ['',FMT_ARS,FMT_ARS,FMT_ARS,FMT_ARS,FMT_ARS,FMT_ARS,FMT_PCT],
        estilos: campEst,
        merges: [{ s:{r:0,c:0}, e:{r:0,c:NC_CAMP-1} }],
      },
    });
  }

  // ── Hoja 7: Rollos por campaña (solo plurianual, si hay datos) ────────────
  if (_ciclo && _ciclo.plurianual && rpt && rpt.rollosPorCampania && rpt.rollosPorCampania.length > 0) {
    const CAB_RCAMP = ['Campaña','Hechos','Vendidos','Consumo propio','Tandas (fecha·cant)'];
    const NC_RCAMP = CAB_RCAMP.length;
    const rcFilas = [[titulo],[],CAB_RCAMP,
      ...rpt.rollosPorCampania.map(r=>[r.campania,r.hechos,r.vendidos,r.consumo,r.tandas||''])];
    hojas.push({ nombre: 'Rollos por Campaña', filas: rcFilas,
      config: {
        anchos: [{wch:12},{wch:10},{wch:10},{wch:14},{wch:40}],
        formats: ['',FMT_NUM,FMT_NUM,FMT_NUM,''],
        estilos: { 0: _XL.cTitulo(NC_RCAMP), 2: _XL.cHdr(NC_RCAMP) },
        merges: [{ s:{r:0,c:0}, e:{r:0,c:NC_RCAMP-1} }],
      },
    });
  }

  return hojas;
}

// ── Función pura: hojas Excel para el resumen de campaña ─────────────────────
function _mgExcelHojasCampania(rpt) {
  const { meta, lineasCiclos, campos, totalesPorCampo, totalGeneral } = rpt;
  const tituloBase = `Resumen de campa\u00F1a ${meta.campania||''}`;

  // ── Hoja Resumen ─────────────────────────────────────────────────────────
  const gen = totalGeneral;
  const pctM = gen.ingreso ? gen.margen/gen.ingreso : null;
  const NC_RES = 3;
  const resRows = [
    { label: tituloBase,              v1: null,     v2: null, hdr: 'title' },
    { label: '',                      v1: null,     v2: null },
    { label: 'Campaña',               v1: meta.campania },
    { label: 'Moneda',                v1: meta.moneda },
    { label: 'TC de referencia',      v1: meta.tc,  fmtB: FMT_TC },
    { label: 'Fecha de generación',   v1: _isoToSerial(meta.fechaGeneracion)||meta.fechaGeneracion, fmtB: FMT_FECH },
    { label: 'Ciclos calculados',     v1: meta.nCiclos,         fmtB: '#,##0' },
    { label: 'Ciclos sin calcular',   v1: meta.nSinCalc,        fmtB: '#,##0' },
    { label: 'Ciclos incompletos',    v1: meta.nIncompletos,    fmtB: '#,##0' },
    { label: 'Con ingreso estimado',  v1: meta.nIngresosEstimados||0, fmtB: '#,##0' },
    { label: 'Con alquiler estimado', v1: meta.nAlquilerEstimado||0,  fmtB: '#,##0' },
    { label: '',                      v1: null },
    { label: '',                      v1: 'ARS',    v2: 'USD', hdr: 'sub' },
    { label: 'Ingresos total',  v1: gen.ingreso,    v2: gen.ingresoUsd,  fmtB: FMT_ARS, fmtC: FMT_USD },
    { label: 'Costos total',    v1: gen.costo,      v2: gen.costoUsd,    fmtB: FMT_ARS, fmtC: FMT_USD },
    { label: 'Margen total',    v1: gen.margen,     v2: gen.margenUsd,   fmtB: FMT_ARS, fmtC: FMT_USD, hdr: 'margen' },
    { label: 'ha total',        v1: gen.ha,                              fmtB: FMT_HA },
    { label: 'Margen/ha (ARS)', v1: gen.ha&&gen.margen!=null?gen.margen/gen.ha:null, fmtB: FMT_ARS },
    { label: 'Margen/ha (USD)', v1: gen.ha&&gen.margenUsd!=null?gen.margenUsd/gen.ha:null, fmtB: FMT_USD },
    { label: 'Margen %',        v1: pctM,                                fmtB: FMT_PCT },
  ];
  const resFilas = resRows.map(r => [r.label, r.v1 !== undefined ? r.v1 : null, r.v2 !== undefined ? r.v2 : null]);
  const resEst = {};
  resRows.forEach((r, ri) => {
    if (r.hdr === 'title')  { resEst[ri] = _XL.cTitulo(NC_RES); return; }
    if (r.hdr === 'sub')    { resEst[ri] = _XL.cHdr(NC_RES); return; }
    if (r.hdr === 'margen') {
      const base = _XL.cMargen(NC_RES);
      resEst[ri] = { ...base };
      if (r.fmtB && r.v1 != null && typeof r.v1 === 'number') resEst[ri][1] = { ...base[1], numFmt: r.fmtB };
      if (r.fmtC && r.v2 != null && typeof r.v2 === 'number') resEst[ri][2] = { ...base[2], numFmt: r.fmtC };
      return;
    }
    if (r.fmtB && r.v1 != null && typeof r.v1 === 'number') { if(!resEst[ri]) resEst[ri]={}; resEst[ri][1]={numFmt:r.fmtB}; }
    if (r.fmtC && r.v2 != null && typeof r.v2 === 'number') { if(!resEst[ri]) resEst[ri]={}; resEst[ri][2]={numFmt:r.fmtC}; }
  });
  const resHoja = {
    nombre: 'Resumen', filas: resFilas,
    config: {
      anchos: [{wch:32},{wch:18},{wch:14}],
      estilos: resEst,
      merges: [{ s:{r:0,c:0}, e:{r:0,c:NC_RES-1} }],
    },
  };

  // ── Una hoja por campo ────────────────────────────────────────────────────
  const CAB_C = ['Lote','Cultivo','ha','Ingresos ARS','Costos ARS','Margen ARS','Margen USD','Margen % s/ingreso','Margen/ha ARS','Estado','Desde','Hasta'];
  const NC_C = CAB_C.length;

  const campoHojas = campos.map(campo => {
    const fics = lineasCiclos.filter(l=>l.campo===campo);
    const totC = totalesPorCampo.find(t=>t.campo===campo);
    const tituloC = `${tituloBase} \u2014 ${campo}`;
    const filas = [[tituloC],[],CAB_C];
    const est = { 0: _XL.cTitulo(NC_C), 2: _XL.cHdr(NC_C) };
    let ri = 3;
    for (const l of fics) {
      const pctL = l.ingreso ? l.margen/l.ingreso : null;
      filas.push([l.lote,l.cultivo,l.ha,l.ingreso,l.costo,l.margen,l.margenUsd,pctL,
        l.ha&&l.margen!=null?l.margen/l.ha:null, l.estado,
        _isoToSerial(l.desde), _isoToSerial(l.hasta)]);
      if (l.incompleto) { est[ri] = Object.fromEntries(Array.from({length:NC_C},(_,c)=>[c,{font:{color:{rgb:'CC0000'}}}])); }
      ri++;
    }
    if (totC) {
      const pctTC = totC.ingreso?totC.margen/totC.ingreso:null;
      filas.push(['TOTAL '+campo.toUpperCase(),'',totC.ha,totC.ingreso,totC.costo,totC.margen,totC.margenUsd,pctTC,totC.ha&&totC.margen!=null?totC.margen/totC.ha:null,'','','']);
      est[ri] = { ...est[ri], ..._XL.cMargen(NC_C) };
      // combine margen style with numFmt for value columns
      if (totC.ingreso != null)   est[ri][3] = { ..._XL.cMargen(NC_C)[3], numFmt: FMT_ARS };
      if (totC.margen  != null)   est[ri][5] = { ..._XL.cMargen(NC_C)[5], numFmt: FMT_ARS };
      if (totC.margenUsd != null) est[ri][6] = { ..._XL.cMargen(NC_C)[6], numFmt: FMT_USD };
      const totalRowIdx = ri;
      ri++;
    }
    const campoMerges = [{ s:{r:0,c:0}, e:{r:0,c:NC_C-1} }];
    if (totC) campoMerges.push({ s:{r:filas.length-1,c:0}, e:{r:filas.length-1,c:1} });
    return {
      nombre: campo.slice(0,31), filas,
      config: {
        anchos: [{wch:10},{wch:14},{wch:9},{wch:15},{wch:14},{wch:14},{wch:13},{wch:21},{wch:16},{wch:12},{wch:12},{wch:12}],
        formats: ['','',FMT_HA,FMT_ARS,FMT_ARS,FMT_ARS,FMT_USD,FMT_PCT,FMT_ARS,'','',''],
        estilos: { ...est, ...Object.fromEntries(
          filas.map((_,r)=>[r,{10:{numFmt:FMT_FECH},11:{numFmt:FMT_FECH}}]).filter((_,r)=>r>=3&&_[1]&&filas[r][10]!=null)
        )},
        autofilterRow: 2,
        merges: campoMerges,
      },
    };
  });

  // ── Hoja Detalle ──────────────────────────────────────────────────────────
  const CAB_D = ['Campo','Lote','Cultivo','Campaña','Estado','ha','Ingresos ARS','Costos ARS','Margen ARS','Ingresos USD','Costos USD','Margen USD','Margen % s/ingreso','Margen/ha ARS','Incompleto','Estimados'];
  const NC_D = CAB_D.length;
  const detFilas = [[tituloBase+' \u2014 Detalle'],[],CAB_D];
  const detEst = { 0: _XL.cTitulo(NC_D), 2: _XL.cHdr(NC_D) };
  let dri = 3;
  for (const l of lineasCiclos) {
    const pctL = l.ingreso?l.margen/l.ingreso:null;
    detFilas.push([l.campo,l.lote,l.cultivo,l.campania,l.estado,l.ha,l.ingreso,l.costo,l.margen,l.ingresoUsd,l.costoUsd,l.margenUsd,pctL,l.ha&&l.margen!=null?l.margen/l.ha:null,l.incompleto?'Sí':'No',l.nEstimados]);
    if (l.incompleto) { detEst[dri] = Object.fromEntries(Array.from({length:NC_D},(_,c)=>[c,{font:{color:{rgb:'CC0000'}}}])); }
    dri++;
  }
  const pctTG = totalGeneral.ingreso?totalGeneral.margen/totalGeneral.ingreso:null;
  detFilas.push(['TOTAL GENERAL','','','','',totalGeneral.ha,totalGeneral.ingreso,totalGeneral.costo,totalGeneral.margen,totalGeneral.ingresoUsd,totalGeneral.costoUsd,totalGeneral.margenUsd,pctTG,totalGeneral.ha&&totalGeneral.margen!=null?totalGeneral.margen/totalGeneral.ha:null,'','']);
  detEst[dri] = _XL.cMargen(NC_D);

  const detHoja = {
    nombre: 'Detalle', filas: detFilas,
    config: {
      anchos: [{wch:20},{wch:10},{wch:14},{wch:10},{wch:12},{wch:9},{wch:15},{wch:14},{wch:14},{wch:15},{wch:13},{wch:13},{wch:21},{wch:16},{wch:13},{wch:12}],
      formats: ['','','','','',FMT_HA,FMT_ARS,FMT_ARS,FMT_ARS,FMT_USD,FMT_USD,FMT_USD,FMT_PCT,FMT_ARS,'',''],
      estilos: detEst,
      autofilterRow: 2,
      merges: [{ s:{r:0,c:0}, e:{r:0,c:NC_D-1} }],
    },
  };

  return [resHoja, ...campoHojas, detHoja];
}


if (typeof module !== 'undefined') {
  module.exports = { mgHtmlTablaReporte, mgHtmlTablaCampania, _mgFmtFechaPdf, _mgFmtIntPdf, _mgExcelHojasCiclo, _mgExcelHojasCampania, _isoToSerial };
}
