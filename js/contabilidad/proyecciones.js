// proyecciones.js — Planilla de proyecciones (egresos, ingresos y saldo por mes), detalle, gráficos
// y modal de costos fijos. El cálculo está en proyecciones_calc.js.

let _proyPlanilla  = null;  // lo que devuelve armarPlanilla()
let _proyCelda     = null;  // 'fila|columna' abierta en la planilla
let _proyMesActivo = {};    // columna abierta en cada gráfico

const MESES_ES = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];

const PROY_COLORES = {
  facturas: '#8B1A2F', cheques: '#1a5f8b', fijos: '#5f7a1a', creditos: '#7a3a1a', alq_pagar: '#6b4a8b',
  emitidas: '#2d5a1b', cheques_rec: '#2d5a1b', alq_cobrar: '#2d5a1b',
};

const _proyEsc = v => _esc(String(v ?? '')) || '—';
const _proyNum = n => { const r = Math.round(n); return r ? r.toLocaleString('es-AR') : '—'; };
const _proyNombreCol = c => c === PROY_VENCIDO ? 'Vencido' : `${MESES_ES[Number(c.slice(5)) - 1]} ${c.slice(0, 4)}`;

async function cargarProyecciones() {
  const cont = document.getElementById('proy-contenido');
  if (!cont) return;
  cont.innerHTML = '<div style="text-align:center;padding:40px;color:var(--texto-suave)">Cargando...</div>';
  _proyPlanilla = null;
  _proyCelda = null;
  _proyMesActivo = {};

  const CARGAS = [
    ['boletas',     'facturas',               'boletas'],
    ['cheques',     'cheques',                'cheques', '?estado=eq.cartera'],
    ['costosFijos', 'costos fijos',           'costos_fijos', '?activo=eq.true'],
    ['creditos',    'créditos',               'creditos', '?activo=eq.true'],
    ['contratos',   'contratos de alquiler',  'alquiler_contratos', '?select=*,partes(nombre)'],
    ['cuotas',      'cuotas de alquiler',     'alquiler_cuotas'],
    ['documentos',  'documentos de alquiler', 'alquiler_documentos', '?select=cuota_id,tipo,monto'],
    ['ajustes',     'ajustes de alquiler',    'alquiler_ajustes', '?select=cuota_id,tipo,monto'],
    ['indices',     'índices de alquiler',    'alquiler_indices'],
  ];
  const datos = await Promise.all(CARGAS.map(([, , tabla, query]) => sbTodo(tabla, query)));
  const fallaron = CARGAS.filter((_, i) => !datos[i]).map(c => c[1]);
  if (fallaron.length) {
    // Sin alguno de los datos los números quedarían incompletos: no se dibuja nada
    cont.innerHTML = `<div class="alert proy-error">No se pudieron cargar los datos de ${fallaron.join(', ')}. Revisá la conexión y volvé a entrar a la sección.</div>`;
    return;
  }
  _proyPlanilla = armarPlanilla({ hoy: new Date(), ...Object.fromEntries(CARGAS.map((c, i) => [c[0], datos[i]])) });
  _proyRender(cont);
  _cargarStock(); // aparte: es informativo, la planilla no lo espera ni depende de él
}

const _proySuma = valores => valores.reduce((s, v) => s + v, 0);
const _proySigno = n => Math.round(n) < 0 ? 'proy-neg' : Math.round(n) > 0 ? 'proy-pos' : '';

function _proyRender(cont) {
  const p = _proyPlanilla;
  const egresos = _proySuma(p.totalEgresos), ingresos = _proySuma(p.totalIngresos), saldo = ingresos - egresos;
  const conVencido = p.columnas[0] === PROY_VENCIDO ? '<small>incluye lo vencido</small>' : '';
  const cifra = (titulo, n, clase) => `<div class="proy-cifra"><span>${titulo}</span><strong class="${clase}">$ ${Math.round(n).toLocaleString('es-AR')}</strong>${conVencido}</div>`;
  const porCol = valores => ({ celdas: Object.fromEntries(p.columnas.map((c, i) => [c, { total: valores[i] }])) });
  const graficos = [
    { id: 'total_egresos', titulo: 'Egresos totales', color: '#888', icon: '📊', fila: porCol(p.totalEgresos) },
    { id: 'total_ingresos', titulo: 'Ingresos totales', color: '#2d5a1b', icon: '📈', fila: porCol(p.totalIngresos) },
    ...p.egresos.map(f => ({ id: f.id, titulo: f.titulo, color: PROY_COLORES[f.id],
      icon: { facturas: '🧾', cheques: '💳', fijos: '📌', creditos: '🏦', alq_pagar: '💼' }[f.id], fila: f })),
  ];
  cont.innerHTML = `
    <div class="proy-resumen">
      ${cifra('Egresos 12 meses', egresos, '')}
      ${cifra('Ingresos 12 meses', ingresos, '')}
      ${cifra('Saldo', saldo, _proySigno(saldo))}
    </div>
    ${p.avisos.map(a => `<div class="alert alert-warning">⚠️ ${_proyEsc(a)}</div>`).join('')}
    ${_htmlPlanilla(p)}
    <div id="proy-detalle"></div>
    <div id="proy-stock" class="proy-stock"></div>
    <details class="proy-graficos"><summary>Ver gráficos</summary>${graficos.map(_htmlGrafico).join('')}</details>`;
}

function _htmlPlanilla(p) {
  const actual = p.columnas.find(c => c !== PROY_VENCIDO);
  const clase = (c, extra = '') => `class="${[c === actual && 'actual', extra].filter(Boolean).join(' ')}"`;
  const encabezado = p.columnas.map(c => c === PROY_VENCIDO
    ? '<th class="proy-vencido">Vencido<small>(impago de meses anteriores)</small></th>'
    : `<th ${clase(c)}>${_proyNombreCol(c)}</th>`).join('');

  const filaItems = (f, bloque) => `<tr class="${bloque}"><th scope="row">${f.titulo}</th>${p.columnas.map(c => {
    const celda = f.celdas[c];
    if (!celda.items.length) return `<td ${clase(c)}>—</td>`;
    const n = celda.items.filter(i => i.estimado).length;
    const title = n ? ` title="Incluye ${n} cuota${n !== 1 ? 's' : ''} estimada${n !== 1 ? 's' : ''} con el último índice"` : '';
    return `<td ${clase(c, celda.estimado ? 'estimado' : '')}><button type="button" data-celda="${f.id}|${c}" aria-label="${f.titulo}, ${_proyNombreCol(c)}: ${_proyNum(celda.total)}. Ver detalle"${title} onclick="seleccionarCeldaProy('${f.id}','${c}')">${_proyNum(celda.total)}</button></td>`;
  }).join('')}<td class="proy-total">${_proyNum(f.total)}</td></tr>`;

  const filaValores = (titulo, valores, total, bloque, conSigno) => `<tr class="${bloque}"><th scope="row">${titulo}</th>${valores.map((v, i) =>
    `<td ${clase(p.columnas[i], conSigno ? _proySigno(v) : '')}>${_proyNum(v)}</td>`).join('')}<td class="proy-total ${conSigno ? _proySigno(total) : ''}">${_proyNum(total)}</td></tr>`;

  const titulo = (texto, bloque) => `<tr class="${bloque} proy-titulo"><th scope="rowgroup">${texto}</th>${p.columnas.map(c => `<td ${clase(c)}></td>`).join('')}<td></td></tr>`;

  return `<div class="proy-scroll"><table class="proy-planilla${p.columnas[0] === PROY_VENCIDO ? ' con-vencido' : ''}">
    <thead><tr><th>Concepto</th>${encabezado}<th>Total</th></tr></thead>
    <tbody>
      ${titulo('Egresos', 'proy-egresos')}
      ${p.egresos.map(f => filaItems(f, 'proy-egresos')).join('')}
      ${filaValores('Total egresos', p.totalEgresos, _proySuma(p.totalEgresos), 'proy-egresos proy-totales')}
      ${titulo('Ingresos', 'proy-ingresos')}
      ${p.ingresos.map(f => filaItems(f, 'proy-ingresos')).join('')}
      ${filaValores('Total ingresos', p.totalIngresos, _proySuma(p.totalIngresos), 'proy-ingresos proy-totales')}
      ${titulo('Saldo', '')}
      ${filaValores('Saldo del mes', p.saldoMes, _proySuma(p.saldoMes), 'proy-saldo', true)}
      ${filaValores('Saldo acumulado', p.saldoAcumulado, p.saldoAcumulado[p.saldoAcumulado.length - 1], 'proy-saldo', true)}
    </tbody></table></div>`;
}

// ── Detalle de una fila y un mes ─────────────────────────────

const _proyFila = id => [..._proyPlanilla.egresos, ..._proyPlanilla.ingresos].find(f => f.id === id);

function seleccionarCeldaProy(filaId, columna) {
  const clave = `${filaId}|${columna}`;
  _proyCelda = _proyCelda === clave ? null : clave; // tocar la misma la cierra
  document.querySelectorAll('.proy-planilla [data-celda]').forEach(b => {
    b.classList.toggle('activa', b.dataset.celda === _proyCelda);
    b.setAttribute('aria-expanded', b.dataset.celda === _proyCelda);
  });
  const det = document.getElementById('proy-detalle');
  det.innerHTML = _proyCelda ? _htmlDetalleProy(_proyFila(filaId), columna) : '';
  if (_proyCelda) det.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function _htmlDetalleProy(fila, columna) {
  const celda = fila.celdas[columna];
  if (!celda?.items?.length) return '';
  const color = PROY_COLORES[fila.id];
  const VTO = ['Vencimiento', i => fmtFecha(i.fecha)];
  const MONTO = ['Monto', i => fmtMonto(i.monto, 'ARS'), 'num'];
  const factura = quien => [VTO, [quien, i => _proyEsc(i.proveedor)], ['Concepto', i => _proyEsc(i.concepto)], ['Categoría', i => _proyEsc(i.categoria)], MONTO];
  const cheque = quien => [VTO, [quien, i => _proyEsc(i.contraparte)], ['Banco', i => _proyEsc(i.banco)], ['Nro.', i => _proyEsc(i.numero)], MONTO];
  const alquiler = [VTO, ['Contrato', i => _proyEsc(i.contrato.nombre)], ['Contraparte', i => _proyEsc(i.contrato.partes?.nombre)],
    ['Cantidad', i => `${fmtCantidad(i.kg, i.contrato)} ${unidadesContrato(i.contrato).cantidad}`],
    ['', i => i.estimado ? '<em class="proy-est">estimado</em>' : ''], MONTO];
  const [columnas, uno, varios] = {
    facturas:    [factura('Proveedor'), 'ítem', 'ítems'],
    fijos:       [factura('Proveedor'), 'ítem', 'ítems'],
    emitidas:    [factura('Cliente'), 'ítem', 'ítems'],
    cheques:     [cheque('Beneficiario'), 'cheque', 'cheques'],
    cheques_rec: [cheque('Librador'), 'cheque', 'cheques'],
    creditos:    [[VTO, ['Banco', i => _proyEsc(i.banco)], ['Titular', i => _proyEsc(i.titular)], ['Cuota', i => `Cuota ${i.num}/${i.total}`], MONTO], 'cuota', 'cuotas'],
    alq_pagar:   [alquiler, 'cuota', 'cuotas'],
    alq_cobrar:  [alquiler, 'cuota', 'cuotas'],
  }[fila.id];
  if (columna === PROY_VENCIDO) columnas.splice(1, 0, ['Antigüedad', i => i.antiguedad, 'proy-antig']);
  const items = itemsDeDetalle(fila, columna, new Date());
  return `<div class="proy-detalle">
    <div style="font-size:12px;font-weight:700;color:${color};margin-bottom:8px">${fila.titulo} · ${_proyNombreCol(columna)} — ${items.length} ${items.length !== 1 ? varios : uno}</div>
    <div style="overflow-x:auto"><table class="tabla-datos" style="width:100%;font-size:12px">
      <thead><tr>${columnas.map(([t, , c]) => `<th class="${c || ''}">${t}</th>`).join('')}</tr></thead>
      <tbody>${items.map(i => `<tr>${columnas.map(([, valor, c]) => `<td class="${c || ''}">${valor(i)}</td>`).join('')}</tr>`).join('')}</tbody>
      <tfoot><tr><td colspan="${columnas.length - 1}" class="num">Total</td><td class="num" style="color:${color}">${fmtMonto(celda.total, 'ARS')}</td></tr></tfoot>
    </table></div></div>`;
}

// ── Stock valorizado (informativo) ───────────────────────────

let _stockDatos = null;     // lo último que se cargó, para repintar sin volver a pedirlo
let _stockPintando = false; // al repintar, el navegador dispara blur en el campo que se va
const STOCK_TITULO = '<h4>Stock valorizado <span>(informativo, no entra en el saldo)</span></h4>';

async function _cargarStock() {
  const cont = document.getElementById('proy-stock');
  cont.innerHTML = STOCK_TITULO + '<p class="proy-nota">Cargando...</p>';
  const CARGAS = [
    ['certificaciones de granos', 'certificaciones', '?tipo=eq.deposito'],
    ['liquidaciones de granos',   'liquidaciones_granos'],
    ['precios',                   'precios'],
    ['animales',                  'animales_rodeo'], // también las bajas: una cría vendida o muerta prueba que la madre ya parió
    ['rodeos',                    'rodeos'],
    ['pesadas',                   'pesadas_animal'],
    ['servicios',                 'servicios_animal'],
    ['RENSPA',                    'renspas'],
    ['pesos de referencia',       'stock_pesos_referencia', '', 'categoria'],
  ];
  const datos = await Promise.all(CARGAS.map(([, tabla, query, clave]) => sbTodo(tabla, query, clave)));
  const fallaron = CARGAS.filter((_, i) => !datos[i]).map(c => c[0]);
  if (fallaron.length) {
    cont.innerHTML = `${STOCK_TITULO}<div class="alert proy-error">No se pudo cargar: ${fallaron.join(', ')}</div>`;
    return;
  }
  _stockDatos = datos;
  _pintarStock(cont);
}

function _pintarStock(cont) {
  const [certs, liquidaciones, precios, animales, rodeos, pesadas, servicios, renspas, pesosReferencia] = _stockDatos;
  const hoy = new Date();
  const campanias = campaniasVigentes(hoy);
  const granos = valorizarGranos({ stock: stockPorGrano({ certificaciones: certs.map(parseCert), liquidaciones, campanias }), precios, hoy });
  const { propios, excluidos } = separarTerceros(animales, rodeos, renspas);
  const hacienda = valorizarAnimales({ animales: propios, rodeos, pesadas, prenadas: idsPrenadas(propios, servicios),
    pesosRef: Object.fromEntries(pesosReferencia.map(r => [r.categoria, r.kg_cabeza])), precios, hoy });

  const precio = f => f.precio == null ? `<span class="proy-suave" title="${_proyEsc(f.motivo)}">—</span>`
    : `${fmtMonto(f.precio, 'ARS')}${f.porCabeza ? '<small>por cabeza</small>' : ''}<small class="${f.desactualizado ? 'proy-viejo" title="Precio desactualizado' : ''}">precio del ${fmtFecha(f.fecha)}</small>`;
  const valor = (f, sinValor) => f.valor != null ? Math.round(f.valor).toLocaleString('es-AR')
    : f.precio == null ? `<span class="proy-suave" title="${_proyEsc(f.motivo)}">sin precio</span>` : `<span class="proy-suave">${sinValor}</span>`;
  const tabla = (encabezados, filas, vacio, nombreTotal, total) => `<div class="proy-stock-tabla"><table>
    <thead><tr>${encabezados.map(e => `<th>${e}</th>`).join('')}</tr></thead>
    <tbody>${filas.join('') || `<tr><td colspan="${encabezados.length}" class="proy-suave">${vacio}</td></tr>`}</tbody>
    <tfoot><tr><td colspan="${encabezados.length - 1}">${nombreTotal}</td><td>${Math.round(total).toLocaleString('es-AR')}</td></tr></tfoot></table></div>`;

  const campoRef = f => f.porCabeza ? '' : esAdmin()
    ? `<label class="proy-ref">ref. <input type="number" min="1" step="any" inputmode="decimal" value="${f.kgRef ?? ''}" data-categoria="${_proyEsc(f.categoria)}"
        aria-label="Kg de referencia de ${_proyEsc(f.categoria)}" onblur="guardarPesoReferencia(this)" onkeydown="if(event.key==='Enter')this.blur()"></label>`
    : f.kgRef ? `<small>ref. ${f.kgRef.toLocaleString('es-AR')}</small>` : '';

  // Si ya están escribiendo en otra categoría, no perder lo que van tipeando
  const activo = cont.contains(document.activeElement) && document.activeElement.dataset.categoria ? document.activeElement : null;
  _stockPintando = true;
  cont.innerHTML = `${STOCK_TITULO}
    ${granos.avisos.map(a => `<div class="alert alert-warning">⚠️ ${a}</div>`).join('')}
    <div class="proy-stock-tablas">
      ${tabla(['Grano', 'Kg en stock', 'Precio $/tn', 'Valor $'], granos.filas.map(f => `<tr><td>${_proyEsc(f.grano)}</td>
        <td class="${f.kg < 0 ? 'proy-neg' : ''}">${Math.round(f.kg).toLocaleString('es-AR')}</td><td>${precio(f)}</td><td>${valor(f, 'no suma')}</td></tr>`),
        `Sin movimientos en ${campanias.join(' y ')}`, 'Total granos', granos.total)}
      <div>${tabla(['Categoría', 'Cabezas', 'Kg/cab.', 'Precio $/kg', 'Valor $'], hacienda.filas.map(f => {
        const title = `${f.conPeso} de ${f.cabezas} con peso${f.porCabeza ? '. Se valoriza por cabeza' : f.conRef ? `. A los otros ${f.conRef} se les toma el de referencia` : f.conPeso < f.cabezas ? '. Los que no tienen peso no se valorizan' : ''}`;
        return `<tr><td>${_proyEsc(f.categoria)}</td><td>${f.cabezas}</td>
          <td title="${title}">${f.kgPromedio == null ? '—' : Math.round(f.kgPromedio)}${f.conRef ? `<small>${f.conRef} con ref.</small>`
            : f.conPeso < f.cabezas ? `<small>${f.conPeso} de ${f.cabezas} con peso</small>` : ''}${campoRef(f)}</td>
          <td>${precio(f)}</td><td title="${title}">${valor(f, 'sin peso')}</td></tr>`;
      }), 'Sin animales activos', 'Total animales', hacienda.total)}
        ${excluidos.length ? `<p class="proy-excluidos">${_proyEsc(avisoTerceros(excluidos))}</p>` : ''}</div>
    </div>
    <div class="proy-stock-total">Stock valorizado total: $ ${Math.round(totalStock(granos, hacienda)).toLocaleString('es-AR')}</div>
    <p class="proy-nota">Valores a precios de referencia de Precios relativos. No incluye la hotelería ni los animales con RENSPA de terceros. Vaca Preñada incluye las "Vaca" con preñez vigente en Ganadería. Granos de las campañas ${campanias.join(' y ')}.</p>`;
  _stockPintando = false;
  const nuevo = activo && [...cont.querySelectorAll('.proy-ref input')].find(i => i.dataset.categoria === activo.dataset.categoria);
  if (nuevo) { nuevo.value = activo.value; nuevo.focus(); }
}

async function guardarPesoReferencia(input) {
  if (_stockPintando || input.disabled) return;
  const { categoria } = input.dataset, filas = _stockDatos[_stockDatos.length - 1];
  const fila = filas.find(r => pesoReferencia({ [r.categoria]: 1 }, categoria));
  const anterior = Number(fila?.kg_cabeza) || '', kg = parseFloat(input.value);
  if (!(kg > 0)) { input.value = anterior; return; }
  if (kg === anterior) return;

  input.disabled = true; // que no se mande dos veces
  const data = { kg_cabeza: kg, actualizado_por: USUARIO?.usuario || null, updated_at: new Date().toISOString() };
  const r = fila ? await sb('PATCH', 'stock_pesos_referencia', data, `?categoria=eq.${encodeURIComponent(fila.categoria)}`)
    : await sb('POST', 'stock_pesos_referencia', { categoria, ...data });
  input.disabled = false;
  if (!r?.length) { // null: falló. []: no cambió ninguna fila (sin permiso)
    input.value = anterior;
    toast(`❌ No se pudo guardar el peso de referencia de ${categoria}`, 'var(--rojo)');
    return;
  }
  if (fila) fila.kg_cabeza = kg; else filas.push({ categoria, kg_cabeza: kg });
  toast('✅ Peso de referencia guardado');
  const cont = document.getElementById('proy-stock');
  if (cont?.contains(input)) _pintarStock(cont);
}

// ── Gráficos ─────────────────────────────────────────────────

function _htmlGrafico({ id, titulo, color, icon, fila }) {
  const { columnas } = _proyPlanilla;
  const actual = columnas.find(c => c !== PROY_VENCIDO);
  const maxVal = Math.max(...columnas.map(c => fila.celdas[c].total), 1);
  const CHART_H = 230;   // altura total del área de barras en px
  const BAR_MAX_H = 160; // px máximo de la barra más alta
  const bars = columnas.map(c => {
    const val   = fila.celdas[c].total;
    const barH  = val > 0 ? Math.max(Math.round((val / maxVal) * BAR_MAX_H), 14) : 0;
    const label = val >= 1e6 ? (val / 1e6).toFixed(2) + 'M' : val >= 1e3 ? Math.round(val / 1e3) + 'k' : val ? String(Math.round(val)) : '';
    const mes   = c === PROY_VENCIDO ? 'Venc.' : MESES_ES[Number(c.slice(5)) - 1];
    const esHoy = c === actual;
    const click = fila.celdas[c].items?.length ? `onclick="seleccionarMesProy('${id}','${c}')"` : '';
    return `<div class="proy-bar-col" data-key="${c}" ${click}
      style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;${click ? 'cursor:pointer;' : ''}padding:0 2px;height:${CHART_H}px" title="${_proyNombreCol(c)}: ${fmtMonto(val, 'ARS')}">
      <div class="proy-bar-lbl" style="font-size:11px;font-weight:800;color:#444;min-height:16px;white-space:nowrap;text-align:center;line-height:1.3">${label}</div>
      <div class="proy-bar" style="width:85%;border-radius:5px 5px 0 0;background:${color};opacity:0.75;height:${barH}px;transition:opacity .15s;flex-shrink:0"></div>
      <div style="width:100%;border-top:2px solid #ccc;padding-top:4px;font-size:11px;min-height:34px;color:${esHoy ? color : '#666'};font-weight:${esHoy ? '800' : '500'};text-align:center;line-height:1.3;flex-shrink:0">
        ${mes}${esHoy ? `<br><span style="background:${color};color:#fff;border-radius:4px;padding:0 4px;font-size:11px">hoy</span>` : ''}
      </div>
    </div>`;
  }).join('');
  return `<div id="proy-card-${id}" class="proy-card">
    <div style="font-weight:700;font-size:13px;margin-bottom:12px;color:${color}">${icon} ${titulo}</div>
    <div style="overflow-x:auto"><div style="min-width:560px;display:flex;align-items:flex-end;gap:4px">${bars}</div></div>
    <div id="proy-det-${id}"></div>
  </div>`;
}

function seleccionarMesProy(grafId, columna) {
  if (!_proyPlanilla) return;
  const activo = _proyMesActivo[grafId] = _proyMesActivo[grafId] === columna ? null : columna;
  document.querySelectorAll(`#proy-card-${grafId} .proy-bar-col`).forEach(col => {
    const esActivo = col.dataset.key === activo;
    col.querySelector('.proy-bar').style.opacity = esActivo ? '1' : '0.75';
    col.querySelector('.proy-bar-lbl').style.color = esActivo ? PROY_COLORES[grafId] : '#444';
  });
  document.getElementById(`proy-det-${grafId}`).innerHTML = activo ? _htmlDetalleProy(_proyFila(grafId), activo) : '';
}

// ── MODAL COSTOS FIJOS RECURRENTES ───────────────────────────

function abrirModalCostosFijos() {
  document.getElementById('modal-costos-fijos').style.display = 'flex';
  renderListaCostosFijos();
}

function cerrarModalCostosFijos() {
  document.getElementById('modal-costos-fijos').style.display = 'none';
}

async function renderListaCostosFijos() {
  const lista = document.getElementById('cf-lista');
  lista.innerHTML = '<div style="text-align:center;color:var(--texto-suave);padding:20px">Cargando...</div>';
  const rows = await sb('GET', 'costos_fijos', '', '?order=nombre') || [];
  if (!rows.length) {
    lista.innerHTML = '<div style="text-align:center;color:var(--texto-suave);padding:24px">No hay costos fijos cargados</div>';
    return;
  }
  lista.innerHTML = `<table style="width:100%;border-collapse:collapse;font-size:13px">
    <thead><tr style="border-bottom:2px solid #eee">
      <th style="text-align:left;padding:6px 4px">Nombre</th>
      <th style="text-align:right;padding:6px 4px">Monto mensual</th>
      <th style="text-align:center;padding:6px 4px">Activo</th>
      <th style="padding:6px 4px"></th>
    </tr></thead>
    <tbody>
      ${rows.map(r => `<tr style="border-bottom:1px solid #f0f0f0">
        <td style="padding:8px 4px;font-weight:500">${r.nombre}</td>
        <td style="padding:8px 4px;text-align:right">${fmtMonto(r.monto, r.moneda||'ARS')}</td>
        <td style="padding:8px 4px;text-align:center">
          <input type="checkbox" ${r.activo?'checked':''} onchange="toggleCostoFijo('${r.id}',this.checked)" style="cursor:pointer;width:16px;height:16px">
        </td>
        <td style="padding:8px 4px;text-align:right">
          <button onclick="eliminarCostoFijo('${r.id}')" style="background:none;border:none;color:#c0392b;cursor:pointer;font-size:16px" title="Eliminar">🗑</button>
        </td>
      </tr>`).join('')}
    </tbody>
    <tfoot><tr>
      <td style="padding:8px 4px;font-weight:700">Total mensual</td>
      <td style="padding:8px 4px;text-align:right;font-weight:700;color:#5f7a1a">
        ${fmtMonto(rows.filter(r=>r.activo).reduce((s,r)=>s+(r.monto||0),0),'ARS')}
      </td>
      <td colspan="2"></td>
    </tr></tfoot>
  </table>`;
}

async function guardarCostoFijo() {
  const nombre = document.getElementById('cf-nombre').value.trim();
  const monto  = parseFloat(document.getElementById('cf-monto').value);
  const moneda = document.getElementById('cf-moneda').value;
  if (!nombre || !monto) { toast('Completá nombre y monto'); return; }
  const r = await sb('POST', 'costos_fijos', { nombre, monto, moneda, activo: true });
  if (!r) { toast('Error al guardar'); return; }
  document.getElementById('cf-nombre').value = '';
  document.getElementById('cf-monto').value  = '';
  toast('Costo fijo agregado');
  renderListaCostosFijos();
  cargarProyecciones();
}

async function toggleCostoFijo(id, activo) {
  await sb('PATCH', 'costos_fijos', { activo }, `?id=eq.${id}`);
  cargarProyecciones();
}

async function eliminarCostoFijo(id) {
  if (!confirm('¿Eliminar este costo fijo?')) return;
  await sb('DELETE', 'costos_fijos', null, `?id=eq.${id}`);
  toast('Eliminado');
  renderListaCostosFijos();
  cargarProyecciones();
}
