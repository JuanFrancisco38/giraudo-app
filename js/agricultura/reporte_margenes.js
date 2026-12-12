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
  const BORDO   = '#8B1A2F';
  const BORDO_L = '#c0526a';
  const C_NEG   = '#7f1d1d';     // margen negativo
  const EST_BG  = '#fff4d6';     // fondo etiqueta estimado
  const EST_COL = '#7a5a00';     // texto etiqueta estimado

  function esc(s) { return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
  function fmtN(v) { return v != null ? Math.round(v).toLocaleString('es-AR') : '—'; }
  function fmtNDec(v, d) { return v != null ? (+v).toFixed(d).replace('.', ',') : '—'; }
  function fmtArs(v)  { return v != null ? '$ ' + fmtN(v) : '—'; }
  function fmtUsd(v)  { return v != null ? 'US$ ' + fmtNDec(v, 2) : '—'; }
  function fmtHa(v)   { return v != null && meta.ha ? fmtArs(v / meta.ha) : '—'; }
  function fmtPct(v)  {
    if (v == null) return '';
    const a = Math.abs(v);
    const s = (a < 0.001 ? '<0,1' : (a*100).toFixed(1).replace('.',',')) + '%';
    return v < 0 ? '−'+s : s;
  }
  const isUsd = meta.moneda === 'USD';
  function priArs(ars, usd) { return isUsd ? fmtUsd(usd) : fmtArs(ars); }
  function secArs(ars, usd) { return isUsd ? fmtArs(ars) : fmtUsd(usd); }
  function dualSml(ars, usd) {
    const sec = secArs(ars, usd);
    return sec && sec !== '—' ? `<span style="font-size:9.5px;color:#777;margin-left:4px">${sec}</span>` : '';
  }

  // ── Encabezado ────────────────────────────────────────────────────────────
  const estadoColor = totales.incompleto ? C_NEG : meta.estado === 'Cerrado' ? '#1e4d2b' : '#3a3a3a';
  const estadoBg    = totales.incompleto ? '#fde8e8' : meta.estado === 'Cerrado' ? '#d1fae5' : '#f0f0f0';
  const estadoHtml  = `<span style="background:${estadoBg};color:${estadoColor};padding:3px 10px;border-radius:12px;font-size:11px;font-weight:600">${esc(totales.incompleto ? 'Incompleto' : meta.estado)}</span>`;
  const haStr       = meta.ha ? fmtNDec(meta.ha, 2) + ' ha' : '';
  const periodoStr  = meta.desde && meta.hasta
    ? `${meta.desde} → ${meta.hasta}${meta.dias ? ' · '+meta.dias+' días' : ''}` : '';
  const tcStr       = meta.tc ? `TC $${fmtN(meta.tc)}/US$` : '';
  const fechaStr    = meta.fechaGeneracion || '';

  // ── Tarjetas ──────────────────────────────────────────────────────────────
  function mkCard(label, arsV, usdV, pctV, bgColor, txtColor, haColor) {
    const pctHtml = pctV != null ? `<div style="font-size:10px;margin-top:1px;color:${haColor||'#777'}">${fmtPct(pctV)} del ingreso</div>` : '';
    const haHtml  = meta.ha && arsV != null ? `<div style="font-size:10px;color:${haColor||'#777'}">${fmtHa(arsV)}/ha</div>` : '';
    const usdHtml = secArs(arsV, usdV) !== '—'
      ? `<div style="font-size:10px;color:${haColor||'#999'}">${secArs(arsV, usdV)}</div>` : '';
    return `<div style="flex:1;padding:11px 14px;background:${bgColor};border-radius:8px;text-align:center">
      <div style="font-size:10px;color:${haColor||'#888'};margin-bottom:3px;text-transform:uppercase;letter-spacing:.04em">${esc(label)}</div>
      <div style="font-size:15px;font-weight:700;color:${txtColor}">${priArs(arsV, usdV)}</div>
      ${usdHtml}${haHtml}${pctHtml}
    </div>`;
  }
  const margenNeg = totales.margenArs != null && totales.margenArs < 0;
  const tarjetas = `<div style="display:flex;gap:10px;margin:14px 0 10px">
    ${mkCard('Ingresos', totales.totalIngresoArs, totales.totalIngresoUsd, null, '#f7f7f7', '#1e4d2b', '#555')}
    ${mkCard('Costos',   totales.totalCostoArs,   totales.totalCostoUsd,   totales.costoSobreIngreso,  '#f7f7f7', '#3a3a3a', '#555')}
    ${mkCard('Margen bruto'+(totales.incompleto?' (parcial)':''), totales.margenArs, totales.margenUsd, totales.margenSobreIngreso,
              margenNeg ? C_NEG : BORDO, '#fff', 'rgba(255,255,255,.85)')}
  </div>`;

  // ── Fila de rendimiento ───────────────────────────────────────────────────
  const cosechaLinea = secciones.flatMap(s => s.lineas).find(l => l.id_ref && l.id_ref.startsWith('cosecha-'));
  const kgCosecha    = rpt.kgCosecha;
  let rendRow = '';
  if (kgCosecha > 0 && meta.ha) {
    const kgHa     = Math.round(kgCosecha / meta.ha);
    const pxUsd    = totales.totalIngresoUsd && kgCosecha ? (totales.totalIngresoUsd / kgCosecha * 1000).toFixed(2) : null;
    const costoKg  = totales.totalCostoArs   && kgCosecha ? (totales.totalCostoArs   / kgCosecha).toFixed(1) : null;
    rendRow = `<div style="display:flex;gap:16px;font-size:11px;color:#555;background:#f9f9f9;border:1px solid #e8e8e8;border-radius:6px;padding:7px 12px;margin-bottom:12px">
      <span>Rendimiento: <strong>${fmtN(kgHa)} kg/ha</strong></span>
      <span>Cosecha total: <strong>${fmtN(kgCosecha)} kg</strong></span>
      ${pxUsd   ? `<span>Precio: <strong>US$${(+pxUsd).toFixed(2)}/tn</strong></span>` : ''}
      ${costoKg ? `<span>Costo/kg: <strong>${fmtArs(+costoKg)}</strong></span>` : ''}
    </div>`;
  }

  // ── Avisos ────────────────────────────────────────────────────────────────
  const avisoIncompleto = totales.incompleto
    ? `<div style="background:#fde8e8;border:1px solid ${C_NEG};border-radius:6px;padding:8px 12px;margin-bottom:10px;font-size:12px;color:${C_NEG}">
        ⚠ Ciclo incompleto: faltan datos de <strong>${lineasFaltantes.map(l=>esc(l.concepto||l.rubro||'—')).join(', ')}</strong>.
      </div>` : '';
  const avisoEstimados = totales.nEstimados > 0
    ? `<div style="background:${EST_BG};border:1px solid #e9c46a;border-radius:6px;padding:6px 12px;margin-bottom:10px;font-size:12px;color:${EST_COL}">
        ⚠ ${totales.nEstimados} línea${totales.nEstimados>1?'s':''} con precio estimado (aún no realizados).
      </div>` : '';

  // ── Tabla ─────────────────────────────────────────────────────────────────
  // columnas: Concepto, ARS/ha, Total ARS, Total USD, %
  const TH = 'background:#3b3b3b;color:#fff;padding:7px 9px;font-size:11px;text-align:right;white-space:nowrap';
  const TH1 = 'background:#3b3b3b;color:#fff;padding:7px 9px;font-size:11px;text-align:left';
  const thead = `<tr>
    <th style="${TH1}">Concepto</th>
    <th style="${TH}">ARS/ha</th>
    <th style="${TH}">Total ARS</th>
    <th style="${TH}">Total USD</th>
    <th style="${TH}">%</th>
  </tr>`;

  function tdR(s, extra) { return `<td style="padding:4px 9px;font-size:11px;text-align:right;border-bottom:1px solid #efefef${extra||''}">${s}</td>`; }
  function tdL(s, extra) { return `<td style="padding:4px 9px;font-size:11px;border-bottom:1px solid #efefef${extra||''}">${s}</td>`; }

  function trLinea(l, tipo) {
    const isFalt = l.faltante || (l.monto_ars == null && !l.sugerido);
    const pctV   = pcts.porLinea[l.id_ref];
    const marcas = [];
    if (l.es_estimado) marcas.push(`<span style="background:${EST_BG};color:${EST_COL};font-size:9px;padding:1px 5px;border-radius:3px;margin-left:4px">est.</span>`);
    if (l.ajustada)    marcas.push('<span style="font-size:9px;color:#1d4ed8;margin-left:4px">ajust.</span>');
    const conceptoHtml = esc(l.concepto||'—') + marcas.join('');
    const notaHtml = l.nota ? `<div style="font-size:9px;color:#888;margin-top:1px">${esc(l.nota)}</div>` : '';
    if (isFalt) {
      return `<tr>
        ${tdL(`<span style="color:${C_NEG};font-weight:600">FALTA: ${esc(l.concepto||l.rubro||'—')}</span>`)}
        ${tdR('—')}${tdR('—')}${tdR('—')}${tdR('')}
      </tr>`;
    }
    return `<tr>
      ${tdL(conceptoHtml + notaHtml)}
      ${tdR(fmtHa(l.monto_ars))}
      ${tdR(fmtArs(l.monto_ars))}
      ${tdR(fmtUsd(l.monto_usd))}
      ${tdR(pctV != null ? fmtPct(pctV) : '')}
    </tr>`;
  }

  function trSubtotalRubro(label, sumArs, sumUsd, pctV) {
    return `<tr style="background:#f7f7f7;border-top:1px solid #ddd;border-bottom:1px solid #ddd">
      <td style="padding:5px 9px;font-size:11px;font-weight:700;color:${BORDO}">${esc(label)}</td>
      ${tdR(`<strong>${fmtHa(sumArs)}</strong>`)}
      ${tdR(`<strong>${fmtArs(sumArs)}</strong>`)}
      ${tdR(sumUsd != null ? `<strong>${fmtUsd(sumUsd)}</strong>` : '—')}
      ${tdR(pctV != null ? fmtPct(pctV) : '')}
    </tr>`;
  }

  let tbody = '';

  secciones.forEach(s => {
    const isIng = s.tipo === 'ingreso';
    // Franja de sección
    const bandBg  = isIng ? '#3b3b3b' : '#3b3b3b';
    tbody += `<tr style="break-inside:avoid">
      <td colspan="5" style="padding:6px 9px;font-size:11px;font-weight:700;color:#fff;background:${bandBg};border-top:2px solid ${isIng?BORDO:'#555'}">
        ${esc(s.label.toUpperCase())}
      </td>
    </tr>`;

    if (!isIng) {
      // Para costos: agrupar líneas por sub-rubro con franja rosada
      const rubroOrden = ['insumos','labores','contratistas','alquiler','comercial','otros'];
      const lineasPorRubro = {};
      s.lineas.forEach(l => {
        const r = l.rubro || 'otros';
        if (!lineasPorRubro[r]) lineasPorRubro[r] = [];
        lineasPorRubro[r].push(l);
      });
      // Faltantes dentro del rubro
      lineasFaltantes.forEach(l => {
        if (!s.lineas.includes(l)) return;
        const r = l.rubro || 'otros';
        if (!lineasPorRubro[r]) lineasPorRubro[r] = [];
        if (!lineasPorRubro[r].includes(l)) lineasPorRubro[r].push(l);
      });

      const rubrosPresentes = [...new Set([...rubroOrden, ...Object.keys(lineasPorRubro)])].filter(r => lineasPorRubro[r]?.length);

      rubrosPresentes.forEach(rubro => {
        const lineas = lineasPorRubro[rubro] || [];
        if (!lineas.length) return;
        const rubroLabels = { insumos:'INSUMOS', labores:'LABORES PROPIAS', contratistas:'CONTRATISTAS', alquiler:'ALQUILER', comercial:'COMERCIALIZACIÓN', otros:'OTROS' };
        const rubroLabel = rubroLabels[rubro] || rubro.toUpperCase();
        const rubroAcl   = rubro === 'labores' ? ' <span style="font-size:9px;font-weight:400;color:#9a3a52">a tarifa de referencia</span>' : '';

        // Franja rosada del sub-rubro
        tbody += `<tr style="break-before:avoid;break-inside:avoid">
          <td colspan="5" style="padding:5px 9px;font-size:11px;font-weight:700;color:${BORDO};background:#f3e6e9;border-top:2px solid ${BORDO}">${rubroLabel}${rubroAcl}</td>
        </tr>`;

        // Sub-agrupación para insumos: Semilla / Agroquímicos / Fertilizantes / Otros insumos
        if (rubro === 'insumos') {
          const catMap = { semilla:[], agroquimico:[], fertilizante:[], otro:[] };
          const catLabel = { semilla:'Semilla', agroquimico:'Agroquímicos', fertilizante:'Fertilizantes', otro:'Otros insumos' };
          lineas.forEach(l => {
            const c = l.categoria_insumo || (
              /semilla/i.test(l.concepto||'') ? 'semilla' :
              /herbicid|fungicid|insecticid|curasemilla|desecant/i.test(l.concepto||'') ? 'agroquimico' :
              /fertil|urea|fosfato|sulfato/i.test(l.concepto||'') ? 'fertilizante' : 'otro'
            );
            (catMap[c] || catMap['otro']).push(l);
          });
          ['semilla','agroquimico','fertilizante','otro'].forEach(cat => {
            if (!catMap[cat].length) return;
            tbody += `<tr><td colspan="5" style="padding:3px 9px 2px 18px;font-size:10px;font-style:italic;color:#666;background:#fdf0f3">${catLabel[cat]}</td></tr>`;
            catMap[cat].forEach(l => { tbody += trLinea(l, 'costo'); });
          });
        } else {
          lineas.forEach(l => { tbody += trLinea(l, 'costo'); });
        }

        // Subtotal del sub-rubro
        const sumArs = lineas.filter(l => l.monto_ars != null).reduce((s,l) => s+l.monto_ars, 0);
        const sumUsd = lineas.every(l => l.monto_usd != null) ? lineas.reduce((s,l) => s+(l.monto_usd||0), 0) : null;
        const pctV   = pcts.totalCosto ? sumArs / pcts.totalCosto : null;
        if (lineas.length > 0) tbody += trSubtotalRubro('Subtotal '+rubroLabel.toLowerCase(), sumArs, sumUsd, pctV);
      });

      // Faltantes fuera de cualquier rubro conocido
      const faltantesExtra = lineasFaltantes.filter(l => !s.lineas.includes(l) && !secciones.some(s2 => s2 !== s && s2.lineas.includes(l)));
      if (faltantesExtra.length) {
        tbody += `<tr><td colspan="5" style="padding:5px 9px;font-size:11px;font-weight:700;color:${C_NEG};background:#fde8e8;border-top:2px solid ${C_NEG}">SIN DATOS</td></tr>`;
        faltantesExtra.forEach(l => { tbody += trLinea(l, 'costo'); });
      }

    } else {
      // Ingresos: sin sub-rubros
      s.lineas.forEach(l => { tbody += trLinea(l, 'ingreso'); });
    }
  });

  // TOTAL COSTOS
  tbody += `<tr style="border-top:2px solid #3b3b3b;background:#e4e4e4">
    <td style="padding:6px 9px;font-size:12px;font-weight:700;color:#222">TOTAL COSTOS
      <span style="font-size:10px;font-weight:400;color:#555;margin-left:6px">${fmtPct(pcts.costoSobreIngreso)} del ingreso</span>
    </td>
    ${tdR(`<strong>${fmtHa(totales.totalCostoArs)}</strong>`)}
    ${tdR(`<strong>${fmtArs(totales.totalCostoArs)}</strong>`)}
    ${tdR(`<strong>${totales.totalCostoUsd != null ? fmtUsd(totales.totalCostoUsd) : '—'}</strong>`)}
    ${tdR(`<strong>${fmtPct(pcts.costoSobreIngreso)}</strong>`)}
  </tr>`;

  // MARGEN BRUTO
  const margenBg  = margenNeg ? C_NEG : BORDO;
  const margenLbl = 'MARGEN BRUTO' + (totales.incompleto ? ' (parcial)' : '');
  tbody += `<tr style="border-top:3px solid ${margenBg};background:${margenBg}">
    <td style="padding:7px 9px;font-size:13px;font-weight:700;color:#fff">${margenLbl}
      <span style="font-size:10px;font-weight:400;color:rgba(255,255,255,.8);margin-left:6px">${fmtPct(pcts.margenSobreIngreso)} del ingreso</span>
    </td>
    ${tdR(`<strong style="color:#fff">${fmtHa(totales.margenArs)}</strong>`, ';color:#fff')}
    ${tdR(`<strong style="color:#fff">${fmtArs(totales.margenArs)}</strong>`, ';color:#fff')}
    ${tdR(`<strong style="color:#fff">${totales.margenUsd != null ? fmtUsd(totales.margenUsd) : '—'}</strong>`, ';color:#fff')}
    ${tdR(`<strong style="color:#fff">${fmtPct(pcts.margenSobreIngreso)}</strong>`, ';color:#fff')}
  </tr>`;

  const html = `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8">
  <title>Margen — ${esc(meta.campo||'')} ${esc(meta.cultivo||'')} ${esc(meta.campania||'')}</title>
  <style>
    @media print {
      @page { margin:14mm 11mm; size:A4 portrait; }
      .no-print { display:none !important; }
      tr { break-inside:avoid; }
      table { break-inside:auto; }
    }
    * { box-sizing:border-box; }
    body { font-family:Arial, sans-serif; color:#222; margin:0; padding:20px 24px; font-size:12px; line-height:1.4; }
    table { width:100%; border-collapse:collapse; margin-top:10px; }
    thead { display:table-header-group; }
  </style>
  </head><body>

  <!-- Encabezado -->
  <div style="border-bottom:3px solid ${BORDO};padding-bottom:10px;margin-bottom:4px">
    <div style="display:flex;justify-content:space-between;align-items:flex-start">
      <div>
        <div style="font-size:18px;font-weight:700;color:${BORDO};margin-bottom:3px">Margen bruto del ciclo</div>
        <div style="font-size:13px;font-weight:600;color:#222">
          ${esc(meta.campo||'—')} · ${esc(meta.lote||'—')} · ${esc(meta.cultivo||'—')} · ${esc(meta.campania||'—')}${haStr ? ' · '+haStr : ''}
        </div>
        <div style="font-size:11px;color:#666;margin-top:2px">
          ${periodoStr ? esc(periodoStr)+' · ' : ''}${fechaStr ? 'Generado el '+esc(fechaStr) : ''}${tcStr ? ' · '+tcStr : ''}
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
    <tbody>${tbody}</tbody>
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
