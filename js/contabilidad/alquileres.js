// ── SECCIÓN ALQUILERES ─────────────────────────────────────────────────────────
// Fase A: contratos, índice MAG, generación de cuotas.

const _ALQ_ENTIDADES = ['Giraudo SH', 'Francisco J. Giraudo'];

let _alqContratos = [];
let _alqIndices   = [];
let _alqPartes    = [];
let _alqTabActiva = 'contratos';
let _alqCalDatos  = null; // { cuotas, documentos, ajustes } del calendario
let _alqCalDesde  = -1;   // primer mes mostrado, respecto del actual

async function cargarAlquileres() {
  await Promise.all([_alqCargarContratos(), _alqCargarIndices(), _alqCargarPartes()]);
  _alqRenderTabs();
}

async function _alqCargarContratos() {
  const data = await sb('GET', 'alquiler_contratos', '', '?order=created_at.asc');
  _alqContratos = data || [];
}
async function _alqCargarIndices() {
  const data = await sb('GET', 'alquiler_indices', '', '?order=mes.desc');
  _alqIndices = data || [];
}
async function _alqCargarPartes() {
  const data = await sb('GET', 'partes', '', '?order=nombre.asc');
  _alqPartes = data || [];
}

function _alqIndiceDe(contrato, mesIndiceStr) {
  return indiceDe(_alqIndices, contrato, mesIndiceStr);
}

// Neto de la cuota de la ficha abierta, con sus descuentos y ajustes.
function _alqNeto(total, retencion) {
  const a = sumaAjustes(_alqFicha && _alqFicha.ajustes);
  return netoCuota(total, retencion, a.descuentos, a.ajustesFavor);
}

// ── Tabs ───────────────────────────────────────────────────────────────────────
function alqSwitchTab(tab, el) {
  _alqTabActiva = tab;
  document.querySelectorAll('#alq-tabs .alq-tab').forEach(t => t.classList.remove('active'));
  if (el) el.classList.add('active');
  document.getElementById('alq-panel-resumen').style.display   = tab === 'resumen'   ? '' : 'none';
  document.getElementById('alq-panel-contratos').style.display = tab === 'contratos' ? '' : 'none';
  if (tab === 'contratos') { _alqRenderContratos(); _alqRenderIndices(); }
  if (tab === 'resumen')   _alqRenderResumen();
}

function _alqRenderTabs() {
  const container = document.getElementById('alq-panel-contratos');
  if (!container) return;
  if (_alqTabActiva === 'contratos') { _alqRenderContratos(); _alqRenderIndices(); }
  else _alqRenderResumen();
}

// ── Resumen campaña (Fase D) ───────────────────────────────────────────────────
async function _alqRenderResumen() {
  const el = document.getElementById('alq-panel-resumen');
  if (!el) return;
  el.innerHTML = '<p style="padding:24px;color:var(--texto-suave)">Cargando…</p>';

  // Determinar campaña actual
  const hoy = new Date();
  const campActual = campania(`${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-01`);

  // Cargar todos los datos
  const [contratos, todasCuotas, todosDocs] = await Promise.all([
    sb('GET', 'alquiler_contratos', '', '?activo=eq.true&order=nombre.asc') || [],
    sb('GET', 'alquiler_cuotas', '', '?order=mes.asc') || [],
    sb('GET', 'alquiler_documentos', '', '?order=created_at.asc') || [],
  ]);

  if (!contratos || !todasCuotas) {
    el.innerHTML = '<p style="color:var(--rojo);padding:24px">Error al cargar datos.</p>';
    return;
  }

  // Campañas disponibles (de las cuotas)
  const camps = [...new Set((todasCuotas || []).map(q => campania(q.mes)))].sort().reverse();
  if (!camps.length) {
    el.innerHTML = '<p style="color:var(--texto-suave);padding:24px">Sin cuotas cargadas.</p>';
    return;
  }
  const campSel = camps.includes(campActual) ? campActual : camps[0];

  _alqRenderResumenCamp(el, contratos, todasCuotas, todosDocs, camps, campSel);
}

function _alqRenderResumenCamp(el, contratos, cuotas, docs, camps, campSel) {
  const r = resumenCampania(contratos, cuotas, docs, campSel);

  // Faltantes solo para cuotas cuyo mes ya llegó
  const hoy = new Date();
  const mesHoyStr = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-01`;
  const faltantesVencidas = r.cuotasFaltantes.filter(x => x.cuota.mes < mesHoyStr);

  // Cuotas de este mes y el próximo
  const mesProxStr = (() => {
    const d = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
  })();
  const contratosMap2 = {};
  contratos.forEach(c => { contratosMap2[c.id] = c; });
  const cuotasProximas = cuotas.filter(q => q.mes === mesHoyStr || q.mes === mesProxStr);

  const proximasHtml = cuotasProximas.length ? (() => {
    const filasPrx = cuotasProximas.map(q => {
      const c = contratosMap2[q.contrato_id];
      if (!c) return '';
      const docsCuota = docs.filter(d => d.cuota_id === q.id);
      const f = faltantes(c, q, docsCuota);
      const estado = estadoCuota(c, q, docsCuota);
      return `<tr>
        <td>${_esc(c.nombre)}</td>
        <td><span class="badge-${c.sentido === 'paga' ? 'rojo' : 'verde'}">${c.sentido === 'paga' ? 'Paga' : 'Cobra'}</span></td>
        <td style="text-align:center">${q.numero}</td>
        <td>${_alqFmtMes(q.mes)}</td>
        <td style="text-align:right">${q.total != null ? fmtPesos(q.neto != null ? q.neto : q.total) : '—'}</td>
        <td>${f.length ? `<span style="color:var(--rojo);font-size:12px">${_alqListaFaltantes(c, f)}</span>` : '<span style="color:var(--verde)">✓ OK</span>'}</td>
        <td><button class="btn-sm" onclick="alqAbrirFicha('${_esc(q.id)}')">Abrir ficha</button></td>
      </tr>`;
    }).join('');
    return `<div class="card" style="margin-bottom:16px">
      <div class="card-header"><h3>Cuotas de este mes y el próximo</h3></div>
      <div class="table-wrap">
        <table class="tabla-base" style="width:100%">
          <thead><tr>
            <th>Contrato</th><th>Sentido</th><th>N°</th><th>Mes</th>
            <th style="text-align:right">Importe</th><th>Qué falta</th><th></th>
          </tr></thead>
          <tbody>${filasPrx}</tbody>
        </table>
      </div>
    </div>`;
  })() : '';

  const fila = (c, q) => {
    const docsCuota = docs.filter(d => d.cuota_id === q.id);
    const estado    = estadoCuota(c, q, docsCuota);
    const f         = faltantes(c, q, docsCuota);
    const badgeEst  = estado === 'Pagada'      ? 'badge-verde'
                    : estado === 'Liquidada'   ? 'badge-verde'
                    : estado === 'Con retención' ? 'badge-naranja'
                    : estado === 'Facturada'   ? 'badge-naranja'
                    : estado === 'Liquidada (previa)' ? 'badge-naranja'
                    : 'badge-gris';
    return `<tr>
      <td>${_esc(c.nombre)}</td>
      <td><span class="badge-${c.sentido === 'paga' ? 'rojo' : 'verde'}">${c.sentido === 'paga' ? 'Paga' : 'Cobra'}</span></td>
      <td style="text-align:center">${q.numero}</td>
      <td>${_alqFmtMes(q.mes)}</td>
      <td style="text-align:right">${q.kg != null ? fmtCantidad(q.kg, c) + (haySoja ? ' ' + unidadesContrato(c).cantidad : '') : '—'}</td>
      <td style="text-align:right">${q.total != null ? fmtPesos(q.total) : '<span style="color:var(--texto-suave)">sin índice</span>'}</td>
      <td style="text-align:right">${q.neto != null ? fmtPesos(q.neto) : '—'}</td>
      <td style="text-align:right">${q.retencion != null ? fmtPesos(q.retencion) : '—'}</td>
      <td><span class="${badgeEst}">${estado}</span>${f.length ? `<br><span style="font-size:10px;color:var(--rojo)">Falta: ${_alqListaFaltantes(c, f)}</span>` : ''}</td>
      <td style="text-align:center;color:var(--texto-suave);font-size:12px">${q.fecha_pago ? q.fecha_pago.slice(0, 10) : '—'}</td>
    </tr>`;
  };

  const campOptions = camps.map(c =>
    `<option value="${_esc(c)}"${c === campSel ? ' selected' : ''}>${_esc(c)}</option>`
  ).join('');

  const cuotasFiltradas = cuotas.filter(q => campania(q.mes) === campSel);
  const contratosMap = {};
  contratos.forEach(c => { contratosMap[c.id] = c; });

  const haySoja = cuotasFiltradas.some(q => unidadesContrato(contratosMap[q.contrato_id]).producto === 'soja');

  const filas = cuotasFiltradas.map(q => {
    const c = contratosMap[q.contrato_id];
    return c ? fila(c, q) : '';
  }).join('');

  el.innerHTML = `
    <div style="display:flex;align-items:center;gap:12px;margin-bottom:14px">
      <label style="font-size:13px;font-weight:600;color:var(--texto-suave)">Campaña:</label>
      <select class="form-control" style="width:120px;font-size:13px" onchange="_alqCambiarCampResumen(this.value)">
        ${campOptions}
      </select>
    </div>

    <div class="resumen-box" style="margin-bottom:16px">
      <h4 style="margin:0 0 10px;font-size:13px">📊 Resumen campaña ${_esc(campSel)}</h4>
      <div class="resumen-grid">
        <div class="resumen-item">
          <div class="ri-label">Pagado (neto)</div>
          <div class="ri-value">${fmtPesos(r.pagado)}</div>
        </div>
        <div class="resumen-item">
          <div class="ri-label">Por pagar</div>
          <div class="ri-value" style="${r.porPagar > 0 ? 'color:var(--rojo)' : ''}">${fmtPesos(r.porPagar)}</div>
        </div>
        <div class="resumen-item">
          <div class="ri-label">Por cobrar</div>
          <div class="ri-value" style="${r.porCobrar > 0 ? 'color:var(--verde)' : ''}">${fmtPesos(r.porCobrar)}</div>
        </div>
        <div class="resumen-item">
          <div class="ri-label">Retenciones practicadas</div>
          <div class="ri-value">${fmtPesos(r.retenciones)}</div>
        </div>
      </div>
      ${faltantesVencidas.length ? `
        <div style="margin-top:8px;padding:8px 10px;background:var(--bordo-claro);border-radius:6px;font-size:12px">
          ⚠ Documentos faltantes en ${faltantesVencidas.length} cuota${faltantesVencidas.length > 1 ? 's' : ''} vencida${faltantesVencidas.length > 1 ? 's' : ''}:
          ${faltantesVencidas.map(x => `<strong>${_esc(x.contrato.nombre)}</strong> c${x.cuota.numero}: <span style="color:var(--rojo)">${x.faltantes.map(k => _alqNombreFaltante(k, x.contrato)).join(', ')}</span>`).join(' · ')}
        </div>` : ''}
    </div>

    ${proximasHtml}

    <div class="card">
      <div class="card-header"><h3>Detalle por cuota — ${_esc(campSel)}</h3></div>
      <div class="table-wrap">
        <table class="tabla-base" style="width:100%">
          <thead><tr>
            <th>Contrato</th><th>Sentido</th><th>N°</th><th>Mes</th>
            <th style="text-align:right">${haySoja ? 'Cantidad' : 'Kg'}</th>
            <th style="text-align:right">Total</th>
            <th style="text-align:right">Neto</th>
            <th style="text-align:right">Retención</th>
            <th>Estado</th>
            <th style="text-align:center">Fecha pago</th>
          </tr></thead>
          <tbody>${filas || '<tr><td colspan="10" style="text-align:center;color:var(--texto-suave)">Sin cuotas en esta campaña</td></tr>'}</tbody>
        </table>
      </div>
    </div>`;

  // Guardar datos en el DOM para el selector de campaña
  el._alqResumenData = { contratos, cuotas, docs, camps };
}

function _alqCambiarCampResumen(camp) {
  const el = document.getElementById('alq-panel-resumen');
  if (!el || !el._alqResumenData) return;
  const { contratos, cuotas, docs, camps } = el._alqResumenData;
  _alqRenderResumenCamp(el, contratos, cuotas, docs, camps, camp);
}

// ── Calendario de vencimientos ────────────────────────────────────────────────
async function _alqCargarCalendario() {
  const [cuotas, documentos, ajustes] = await Promise.all([
    sbTodo('alquiler_cuotas', '?order=mes.asc'),
    sbTodo('alquiler_documentos', '?select=cuota_id,tipo'),
    sbTodo('alquiler_ajustes', '?select=cuota_id,tipo,monto'),
  ]);
  _alqCalDatos = cuotas && documentos && ajustes ? { cuotas, documentos, ajustes } : null;
  _alqRenderCalendario(!_alqCalDatos);
}

function _alqRenderCalendario(fallo) {
  const el = document.getElementById('alq-calendario');
  if (!el) return;
  if (!_alqCalDatos) {
    el.innerHTML = fallo ? '<p style="color:var(--rojo);font-size:13px">No se pudieron cargar los vencimientos</p>' : '';
    return;
  }
  const meses = construirCalendario({ ..._alqCalDatos, contratos: _alqContratos, indices: _alqIndices,
    hoy: new Date(), desde: _alqCalDesde });
  const scroll = el.querySelector('.alq-cal-scroll');
  const x = scroll ? scroll.scrollLeft : 0;

  const columnas = meses.map(m => {
    const [año, mm] = m.mes.split('-');
    const resumen = [m.nPagar ? m.nPagar + ' a pagar' : '', m.nCobrar ? m.nCobrar + (m.nCobrar > 1 ? ' cobros' : ' cobro') : '']
      .filter(Boolean).join(' · ');
    const total = (m.totalPagar != null ? `<div class="alq-cal-total">Total <strong>${fmtMontoCorto(m.totalPagar).replace(/ /g, '&nbsp;')}</strong></div>` : '')
      + (m.nSinMonto ? `<div class="alq-cal-suave">+ ${m.nSinMonto} sin monto</div>` : '');
    return `
      <div class="alq-cal-mes${m.esActual ? ' actual' : ''}" data-mes="${m.mes}">
        <div class="alq-cal-titulo">${_alqFmtMes(m.mes + '-01').split(' ')[0]} ${año.slice(2)}${m.esActual ? '<span class="alq-cal-hoy">Hoy</span>' : ''}</div>
        <div class="alq-cal-suave">${resumen}</div>
        ${total}
        ${m.items.map(_alqItemCalendario).join('') || '<div class="alq-cal-suave" title="Sin vencimientos">—</div>'}
      </div>`;
  }).join('');

  el.innerHTML = `
    <div class="card" style="padding:10px 8px;margin-bottom:16px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px">
        <h4 style="margin:0;font-size:13px">Vencimientos de alquileres</h4>
        <div style="display:flex;gap:6px">
          <button class="btn-sm" onclick="alqCalMover(-1)" aria-label="Mes anterior">◀</button>
          <button class="btn-sm" onclick="alqCalHoy()">Hoy</button>
          <button class="btn-sm" onclick="alqCalMover(1)" aria-label="Mes siguiente">▶</button>
        </div>
      </div>
      <div class="alq-cal-scroll"><div class="alq-cal-grilla">${columnas}</div></div>
      <div class="alq-cal-leyenda">
        <span class="falta">Falta algo (índice, factura)</span><span class="estimada">Estimada</span>
        <span class="cobro">Cobro</span><span class="vencida">Vencida</span><span class="pagada">Pagada</span>
      </div>
    </div>`;
  const nuevo = el.querySelector('.alq-cal-scroll');
  if (nuevo) nuevo.scrollLeft = x;
}

function _alqItemCalendario(x) {
  const parte = _alqPartes.find(p => p.id === x.contrato.parte_id);
  const detalle = [
    x.contrato.nombre,
    'Contraparte: ' + (parte ? parte.nombre : '—'),
    (x.contrato.sentido === 'cobra' ? 'Cobra: ' : 'Paga: ') + x.contrato.entidad,
    'Cantidad: ' + x.cantidadTxt + (x.monto == null ? ' est.' : ''),
    'Monto: ' + (x.monto != null ? fmtPesos(x.monto) + (x.exacto ? '' : ' (estimado)') : 'sin índice'),
    'Estado: ' + x.etiqueta,
  ].join('\n');
  return `<button type="button" class="alq-cal-item ${x.estado}" title="${_esc(detalle)}" onclick="alqAbrirFicha('${_esc(x.cuota.id)}')">
    <span class="alq-cal-nombre">${_esc(x.contrato.nombre)}</span><span>${x.texto}</span></button>`;
}

function alqCalMover(n) { _alqCalDesde += n; _alqRenderCalendario(); }
function alqCalHoy()    { _alqCalDesde = -1; _alqRenderCalendario(); }

// ── Contratos ─────────────────────────────────────────────────────────────────
function _alqRenderContratos() {
  _alqCargarCalendario();
  const cont = document.getElementById('alq-lista-contratos');
  if (!cont) return;

  if (!_alqContratos.length) {
    cont.innerHTML = '<div class="empty-state"><div class="icon">📋</div><h3>Sin contratos</h3><p>Creá el primer contrato con el botón de arriba.</p></div>';
    return;
  }

  cont.innerHTML = _alqContratos.map(c => {
    const parte = _alqPartes.find(p => p.id === c.parte_id);
    const padre = c.contrato_padre_id ? _alqContratos.find(x => x.id === c.contrato_padre_id) : null;
    return `
    <div class="card" style="margin-bottom:12px;padding:14px 18px">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap">
        <div>
          <div style="font-weight:600;font-size:15px">${_esc(c.nombre)}</div>
          <div style="font-size:12px;color:var(--texto-suave);margin-top:2px">
            ${_esc(c.entidad)} · ${_esc(c.campo || '')} ${c.lotes ? '· Lotes: ' + _esc(c.lotes) : ''}
            ${padre ? '· <em>subalquiler de ' + _esc(padre.nombre) + '</em>' : ''}
          </div>
          <div style="font-size:12px;margin-top:4px">
            <span class="badge-${c.sentido === 'paga' ? 'rojo' : 'verde'}">${c.sentido === 'paga' ? 'Paga' : 'Cobra'}</span>
            &nbsp;${parte ? _esc(parte.nombre) : '—'}${parte && parte.cuit ? ' · CUIT ' + _esc(parte.cuit) : ''}
          </div>
        </div>
        <div style="display:flex;gap:6px;flex-shrink:0">
          ${c.sentido === 'paga' && c.base === 'anual' ? `<button class="btn-sm" onclick="alqRenovar('${c.id}')">🔄 Renovar campaña</button>` : ''}
          <button class="btn-sm" onclick="alqEditarContrato('${c.id}')">✏️ Editar</button>
          <button class="btn-sm btn-danger" onclick="alqDesactivarContrato('${c.id}',${!c.activo})">
            ${c.activo ? 'Desactivar' : 'Activar'}
          </button>
        </div>
      </div>
      <div style="display:flex;gap:24px;flex-wrap:wrap;margin-top:10px;font-size:13px">
        <span>📐 ${fmtCantidad(c.hectareas, c)} ha</span>
        <span>⚖️ ${fmtCantidad(c.kg_por_ha, c)} ${unidadesContrato(c).cantidad}/ha</span>
        <span>📅 ${c.base === 'anual' ? 'Anual' : 'Mensual'} · cada ${c.meses_entre_cuotas} mes${c.meses_entre_cuotas > 1 ? 'es' : ''}</span>
        <span>🔢 ${c.cantidad_cuotas} cuotas</span>
        <span>📊 Índice del mes ${c.indice_mes}</span>
        ${c.requiere_factura ? '<span>🧾 Con factura</span>' : ''}
        ${c.requiere_retencion ? '<span>📑 Con retención</span>' : ''}
        ${!c.activo ? '<span style="color:var(--rojo)">⚠️ Inactivo</span>' : ''}
      </div>
      <div style="margin-top:8px">
        <button class="btn-sm btn-outline" onclick="alqVerCuotas('${c.id}')">Ver cuotas</button>
      </div>
      <div id="alq-cuotas-${c.id}" style="display:none;margin-top:10px"></div>
    </div>`;
  }).join('');
}

// ── Ver cuotas de un contrato (lista con link "Abrir ficha") ──────────────────
async function alqVerCuotas(cid) {
  const el = document.getElementById('alq-cuotas-' + cid);
  if (!el) return;
  if (el.style.display !== 'none') { el.style.display = 'none'; return; }
  el.style.display = '';
  el.innerHTML = '<span style="color:var(--texto-suave)">Cargando…</span>';
  const cuotas = await sb('GET', 'alquiler_cuotas', '', `?contrato_id=eq.${cid}&order=numero.asc`);
  if (!cuotas || !cuotas.length) {
    el.innerHTML = '<span style="color:var(--texto-suave);font-size:13px">Sin cuotas generadas.</span>';
    return;
  }
  const contrato = _alqContratos.find(x => x.id === cid);
  el.innerHTML = `
    <table class="tabla-base" style="width:100%;font-size:12px">
      <thead><tr><th>N°</th><th>Mes</th><th>Mes índice</th><th>Campaña</th><th style="text-align:right">${unidadesContrato(contrato).cantidad === 'qq' ? 'qq' : 'Kg'}</th><th style="text-align:right">Índice</th><th style="text-align:right">Total</th><th style="text-align:right">Neto</th><th></th></tr></thead>
      <tbody>
        ${cuotas.map(c => `<tr>
          <td>${c.numero}</td>
          <td>${_alqFmtMes(c.mes)}</td>
          <td>${_alqFmtMes(c.mes_indice)}</td>
          <td>${c.campania || '—'}</td>
          <td style="text-align:right">${fmtCantidad(c.kg, contrato)}</td>
          <td style="text-align:right">${c.indice != null ? fmtNum(c.indice, 4) : '<span style="color:var(--texto-suave)">—</span>'}</td>
          <td style="text-align:right">${c.total != null ? fmtPesos(c.total) : '—'}</td>
          <td style="text-align:right">${c.neto != null ? fmtPesos(c.neto) : '—'}</td>
          <td><button class="btn-sm btn-outline" onclick="alqAbrirFicha('${c.id}')">Abrir ficha</button></td>
        </tr>`).join('')}
      </tbody>
    </table>`;
}

// ── Índices ───────────────────────────────────────────────────────────────────
async function _alqRenderIndices() {
  const cont = document.getElementById('alq-tabla-indices');
  if (!cont) return;

  // Cargar cuotas para "Se usa en" y detección de meses sin índice
  const todasCuotas = await sb('GET', 'alquiler_cuotas', '',
    '?select=contrato_id,numero,mes_indice&order=mes_indice.asc') || [];

  // Mes actual local (formato 'YYYY-MM-01') para clasificar meses vencidos vs futuros
  const _hoy = new Date();
  const _mesActual = `${_hoy.getFullYear()}-${String(_hoy.getMonth() + 1).padStart(2, '0')}-01`;

  // Una sección por serie. Con solo novillo se ve igual que siempre.
  const serieDeCuota = cta => {
    const c = _alqContratos.find(x => x.id === cta.contrato_id);
    return (c && c.serie_indice) || 'novillo_mag';
  };
  const series = Object.keys(ALQ_SERIES).filter(s =>
    _alqIndices.some(x => (x.serie || 'novillo_mag') === s) || todasCuotas.some(q => serieDeCuota(q) === s));

  if (!series.length) {
    cont.innerHTML = '<div class="empty-state"><div class="icon">📊</div><h3>Sin índices cargados</h3></div>';
    return;
  }

  cont.innerHTML = series.map(serie => {
    const titulo = series.length === 1 && serie === 'novillo_mag' ? ''
      : `<h4 style="margin:14px 0 6px;font-size:13px">${ALQ_SERIES[serie].etiquetaSerie}</h4>`;
    return titulo + _alqTablaIndices(serie,
      todasCuotas.filter(q => serieDeCuota(q) === serie),
      _alqIndices.filter(x => (x.serie || 'novillo_mag') === serie), _mesActual);
  }).join('');
}

function _alqTablaIndices(serie, cuotas, indices, _mesActual) {
  const u = ALQ_SERIES[serie];
  const usoPorMes = {};
  for (const cta of cuotas) {
    const mi = cta.mes_indice;
    if (!usoPorMes[mi]) usoPorMes[mi] = [];
    const contrato = _alqContratos.find(x => x.id === cta.contrato_id);
    const etiq = contrato ? `${_esc(contrato.nombre)} #${cta.numero}` : `#${cta.numero}`;
    usoPorMes[mi].push(etiq);
  }

  // Meses requeridos que NO tienen índice cargado
  const mesesConIndice = new Set(indices.map(x => x.mes));
  const mesesSinIndice = [...new Set(cuotas.map(c => c.mes_indice))]
    .filter(m => !mesesConIndice.has(m))
    .sort();

  let html = `
    <div class="table-wrap"><table class="tabla-base" style="width:100%">
      <thead><tr><th>Mes</th><th>Promedio ${u.precio}</th><th>Fuente</th><th>Captura</th><th>Se usa en</th><th></th></tr></thead>
      <tbody>`;

  // Primero filas de meses requeridos sin índice
  for (const m of mesesSinIndice) {
    const uso = (usoPorMes[m] || []).join(', ') || '—';
    const vencido = m < _mesActual;
    if (vencido) {
      html += `<tr style="background:var(--rojo-claro,#fde8e8)">
        <td style="color:var(--rojo);font-weight:600">${_alqFmtMes(m)} <span style="font-size:11px">Sin cargar</span></td>
        <td colspan="3" style="color:var(--rojo);font-size:12px">— índice no cargado —</td>
        <td style="font-size:12px">${uso}</td>
        <td><button class="btn-sm" onclick="alqNuevoIndiceParaMes('${m}','${serie}')">+ Cargar</button></td>
      </tr>`;
    } else {
      html += `<tr style="color:var(--texto-suave)">
        <td>${_alqFmtMes(m)} <span style="font-size:11px">A cargar a fin de mes</span></td>
        <td colspan="3" style="font-size:12px">—</td>
        <td style="font-size:12px">${uso}</td>
        <td><button class="btn-sm" onclick="alqNuevoIndiceParaMes('${m}','${serie}')">+ Cargar</button></td>
      </tr>`;
    }
  }

  // Luego los índices cargados
  for (const idx of indices) {
    const uso = (usoPorMes[idx.mes] || []).join(', ') || '<span style="color:var(--texto-suave)">—</span>';
    html += `<tr>
      <td>${_alqFmtMes(idx.mes)}</td>
      <td style="text-align:right;font-weight:600">${fmtNum(idx.promedio, 4)}${_alqDetalleSoja(idx)}</td>
      <td style="font-size:11px;color:var(--texto-suave)">${_esc(idx.fuente || '—')}</td>
      <td>${idx.captura_url
          ? `<a href="${idx.captura_url}" target="_blank" class="btn-sm">Ver</a>`
          : '<span style="color:var(--rojo);font-size:12px">Falta captura</span>'}</td>
      <td style="font-size:12px">${uso}</td>
      <td><button class="btn-sm" onclick="alqEditarIndice('${idx.id}')">✏️</button></td>
    </tr>`;
  }

  return html + '</tbody></table></div>';
}

// Línea chica de respaldo para índices de soja.
function _alqDetalleSoja(idx) {
  if (!idx || unidadesContrato(idx).producto !== 'soja' || !idx.periodo_desde) return '';
  const corta = f => f.slice(8, 10) + '/' + f.slice(5, 7);
  return `<div style="font-size:11px;font-weight:400;color:var(--texto-suave)">promedio del ${corta(idx.periodo_desde)} al ${corta(idx.periodo_hasta)} · ${fmtPesos(idx.valor_origen)}/tn · Granar</div>`;
}

// ── Modal nuevo contrato ───────────────────────────────────────────────────────
function alqNuevoContrato() {
  _alqAbrirModalContrato(null);
}

function alqEditarContrato(id) {
  const c = _alqContratos.find(x => x.id === id);
  if (c) _alqAbrirModalContrato(c);
}

function _alqAbrirModalContrato(c) {
  const esNuevo = !c;
  const partesOpts = _alqPartes.map(p =>
    `<option value="${p.id}" ${c && c.parte_id === p.id ? 'selected' : ''}>${_esc(p.nombre)}${p.cuit ? ' · ' + _esc(p.cuit) : ''}</option>`
  ).join('');
  const contratosOpts = _alqContratos
    .filter(x => x.sentido === 'paga')
    .map(x => `<option value="${x.id}" ${c && c.contrato_padre_id === x.id ? 'selected' : ''}>${_esc(x.nombre)}</option>`)
    .join('');

  // Entidad: si el contrato tiene un valor no estándar, mostrarlo como opción extra
  const entidadActual = c ? c.entidad : _ALQ_ENTIDADES[0];
  const entidadEsOtra = c && !_ALQ_ENTIDADES.includes(c.entidad);
  const entidadOpts = _ALQ_ENTIDADES.map(e =>
    `<option value="${_esc(e)}" ${entidadActual === e ? 'selected' : ''}>${_esc(e)}</option>`
  ).join('') + (entidadEsOtra
    ? `<option value="${_esc(c.entidad)}" selected>${_esc(c.entidad)}</option>`
    : `<option value="__otra__">Otra…</option>`);

  const html = `
  <div id="alq-modal-cont" class="modal-overlay" onclick="if(event.target===this)alqCerrarModalContrato()">
    <div class="modal-box" style="max-width:580px;max-height:90vh;overflow-y:auto">
      <div class="modal-header">
        <h3>${esNuevo ? 'Nuevo contrato' : 'Editar contrato'}</h3>
        <button class="modal-close" onclick="alqCerrarModalContrato()">✕</button>
      </div>
      <div style="padding:16px;display:flex;flex-direction:column;gap:10px">

        <div class="form-row">
          <label>Nombre interno *</label>
          <input id="alqc-nombre" value="${c ? _esc(c.nombre) : ''}" placeholder="Ej: Campo Azcona" style="width:100%">
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
          <div class="form-row">
            <label>Sentido *</label>
            <select id="alqc-sentido">
              <option value="paga"  ${!c || c.sentido==='paga'  ? 'selected':''}>Paga (arrendatario)</option>
              <option value="cobra" ${c && c.sentido==='cobra'  ? 'selected':''}>Cobra (arrendador)</option>
            </select>
          </div>
          <div class="form-row">
            <label>Entidad *</label>
            <select id="alqc-entidad" onchange="alqcEntidadChange(this)">
              ${entidadOpts}
            </select>
          </div>
        </div>

        <div id="alqc-entidad-otra-row" style="display:none" class="form-row">
          <label>Nombre de entidad</label>
          <input id="alqc-entidad-otra" placeholder="Escribí el nombre exacto" style="width:100%">
        </div>

        <div class="form-row">
          <label>Contraparte *</label>
          <div style="display:flex;gap:6px">
            <select id="alqc-parte" style="flex:1">
              <option value="">— elegir —</option>
              ${partesOpts}
            </select>
            <button class="btn-sm" onclick="alqNuevaParte()">+ Nueva</button>
          </div>
        </div>

        <div id="alqc-cuit-row" style="display:none" class="form-row">
          <label>CUIT contraparte</label>
          <input id="alqc-cuit-parte" placeholder="20-00000000-0" style="width:100%">
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
          <div class="form-row">
            <label>Campo</label>
            <input id="alqc-campo" value="${c ? _esc(c.campo || '') : ''}" style="width:100%">
          </div>
          <div class="form-row">
            <label>Lotes</label>
            <input id="alqc-lotes" value="${c ? _esc(c.lotes || '') : ''}" style="width:100%">
          </div>
        </div>

        <div class="form-row">
          <label>Se paga en *</label>
          <select id="alqc-serie" onchange="alqcSerieChange()" style="width:100%">
            <option value="novillo_mag" ${!c || !c.serie_indice || c.serie_indice==='novillo_mag' ? 'selected':''}>kg de novillo (índice MAG)</option>
            <option value="soja_semana" ${c && c.serie_indice==='soja_semana' ? 'selected':''}>qq de soja — promedio última semana hábil (Granar)</option>
            <option value="soja_mes"    ${c && c.serie_indice==='soja_mes'    ? 'selected':''}>qq de soja — promedio del mes (Granar)</option>
          </select>
        </div>

        <fieldset style="border:1px solid var(--gris-borde);border-radius:8px;padding:10px">
          <legend style="font-size:12px;color:var(--texto-suave);padding:0 4px">Superficie (opcional: desglose)</legend>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px">
            <div class="form-row"><label>Hectáreas totales</label>
              <input id="alqc-hastot" type="number" step="any" value="${c && c.has_totales != null ? c.has_totales : ''}" oninput="alqcSuperficie()" style="width:100%"></div>
            <div class="form-row"><label>Monte</label>
              <input id="alqc-monte" type="number" step="any" value="${c && c.has_monte != null ? c.has_monte : ''}" oninput="alqcSuperficie()" style="width:100%"></div>
            <div class="form-row"><label>Canal / Bajo</label>
              <input id="alqc-canal" type="number" step="any" value="${c && c.has_canal_bajo != null ? c.has_canal_bajo : ''}" oninput="alqcSuperficie()" style="width:100%"></div>
            <div class="form-row"><label>Parte del campo</label>
              <div style="display:flex;gap:4px;align-items:center">
                <input id="alqc-num" type="number" min="1" value="${c && c.fraccion_num != null ? c.fraccion_num : ''}" oninput="alqcSuperficie()" style="width:50%" aria-label="numerador">
                <span>/</span>
                <input id="alqc-den" type="number" min="1" value="${c && c.fraccion_den != null ? c.fraccion_den : ''}" oninput="alqcSuperficie()" style="width:50%" aria-label="denominador">
              </div></div>
          </div>
          <div id="alqc-sup-info" style="font-size:12px;color:var(--texto-suave);margin-top:6px"></div>
        </fieldset>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
          <div class="form-row">
            <label>Hectáreas *</label>
            <input id="alqc-has" type="number" step="any" value="${c ? c.hectareas : ''}" style="width:100%">
          </div>
          <div class="form-row">
            <label id="alqc-kgha-lbl">Kg/ha *</label>
            <input id="alqc-kgha" type="number" step="any" value="${c ? c.kg_por_ha : ''}" style="width:100%">
          </div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px">
          <div class="form-row">
            <label>Base *</label>
            <select id="alqc-base">
              <option value="anual"   ${!c || c.base==='anual'   ? 'selected':''}>Anual</option>
              <option value="mensual" ${c && c.base==='mensual'  ? 'selected':''}>Mensual</option>
            </select>
          </div>
          <div class="form-row">
            <label>Cada N meses *</label>
            <input id="alqc-cadames" type="number" min="1" value="${c ? c.meses_entre_cuotas : '3'}" style="width:100%">
          </div>
          <div class="form-row">
            <label>Cant. cuotas *</label>
            <input id="alqc-cuotas" type="number" min="1" value="${c ? c.cantidad_cuotas : '4'}" style="width:100%">
          </div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
          <div class="form-row">
            <label>Primer mes *</label>
            <input id="alqc-primer" type="month" value="${c ? c.primer_mes.slice(0,7) : ''}" style="width:100%">
          </div>
          <div class="form-row">
            <label>Índice del mes *</label>
            <select id="alqc-indmes">
              <option value="anterior" ${!c || c.indice_mes==='anterior' ? 'selected':''}>Anterior</option>
              <option value="mismo"    ${c && c.indice_mes==='mismo'     ? 'selected':''}>Mismo</option>
            </select>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
          <div class="form-row">
            <label>Vigencia desde</label>
            <input id="alqc-fini" type="date" value="${c && c.fecha_inicio ? c.fecha_inicio : ''}" style="width:100%">
          </div>
          <div class="form-row">
            <label>Vigencia hasta</label>
            <input id="alqc-ffin" type="date" value="${c && c.fecha_fin ? c.fecha_fin : ''}" style="width:100%">
          </div>
        </div>

        <div style="display:flex;gap:16px;flex-wrap:wrap">
          <label><input type="checkbox" id="alqc-factura" ${!c || c.requiere_factura ? 'checked':''}>  Requiere factura</label>
          <label><input type="checkbox" id="alqc-retencion" ${c && c.requiere_retencion ? 'checked':''}>  Requiere retención</label>
        </div>

        <div class="form-row">
          <label>Subalquiler de (opcional)</label>
          <select id="alqc-padre">
            <option value="">— ninguno —</option>
            ${contratosOpts}
          </select>
        </div>

        <div class="form-row">
          <label>Observaciones</label>
          <textarea id="alqc-obs" rows="2" style="width:100%">${c ? _esc(c.observaciones || '') : ''}</textarea>
        </div>

        <div style="display:flex;justify-content:flex-end;gap:8px;padding-top:8px">
          <button class="btn-secondary" onclick="alqCerrarModalContrato()">Cancelar</button>
          <button class="btn-primary" onclick="alqGuardarContrato('${c ? c.id : ''}')">
            ${esNuevo ? 'Crear contrato' : 'Guardar cambios'}
          </button>
        </div>
      </div>
    </div>
  </div>`;
  document.body.insertAdjacentHTML('beforeend', html);
  alqcSerieChange();
  alqcSuperficie();

  // Mostrar CUIT si la parte elegida no tiene cuit
  document.getElementById('alqc-parte').addEventListener('change', function() {
    const parte = _alqPartes.find(p => p.id === this.value);
    const row = document.getElementById('alqc-cuit-row');
    if (parte && !parte.cuit) {
      row.style.display = '';
      document.getElementById('alqc-cuit-parte').value = '';
    } else {
      row.style.display = 'none';
    }
  });

  // Si al abrir el modal la parte ya está seleccionada y no tiene CUIT, mostrarlo
  if (c) {
    const parte = _alqPartes.find(p => p.id === c.parte_id);
    if (parte && !parte.cuit) document.getElementById('alqc-cuit-row').style.display = '';
  }
}

function alqcSerieChange() {
  const u = unidadesContrato({ serie_indice: document.getElementById('alqc-serie').value });
  document.getElementById('alqc-kgha-lbl').textContent = (u.cantidad === 'qq' ? 'qq por ha' : 'Kg/ha') + ' *';
}

function _alqcDesglose() {
  const n = id => { const v = parseFloat(document.getElementById(id).value); return isNaN(v) ? null : v; };
  return { has_totales: n('alqc-hastot'), has_monte: n('alqc-monte'), has_canal_bajo: n('alqc-canal'),
           fraccion_num: n('alqc-num'), fraccion_den: n('alqc-den') };
}

// Con desglose cargado, las hectáreas se calculan y no se editan a mano.
function alqcSuperficie() {
  const d = _alqcDesglose();
  const hasEl = document.getElementById('alqc-has');
  const info = document.getElementById('alqc-sup-info');
  const completo = d.has_totales > 0 && (d.fraccion_num > 0) === (d.fraccion_den > 0);
  hasEl.readOnly = completo;
  if (!completo) {
    info.textContent = d.has_totales > 0 ? 'Completá numerador y denominador (o dejá los dos vacíos).' : '';
    return;
  }
  const pagables = hectareasPagables(d);
  const efectivas = d.has_totales - (d.has_monte || 0) - (d.has_canal_bajo || 0);
  const f = x => x.toLocaleString('es-AR', { maximumFractionDigits: 4 });
  hasEl.value = pagables;
  info.textContent = `Efectivas: ${f(efectivas)} ha · Le corresponden: ${f(pagables)} ha`;
}

function alqcEntidadChange(sel) {
  const row = document.getElementById('alqc-entidad-otra-row');
  if (sel.value === '__otra__') {
    row.style.display = '';
    document.getElementById('alqc-entidad-otra').focus();
  } else {
    row.style.display = 'none';
  }
}

function alqCerrarModalContrato() {
  const m = document.getElementById('alq-modal-cont');
  if (m) m.remove();
}

async function alqGuardarContrato(id) {
  const nombre   = document.getElementById('alqc-nombre').value.trim();
  const parte_id = document.getElementById('alqc-parte').value;
  const has      = parseFloat(document.getElementById('alqc-has').value);
  const kgha     = parseFloat(document.getElementById('alqc-kgha').value);
  const primer   = document.getElementById('alqc-primer').value;

  if (!nombre || !parte_id || !has || !kgha || !primer) {
    return toast('Completá los campos obligatorios', 'var(--rojo)');
  }

  // Resolver entidad (puede ser "Otra…" con texto libre)
  const entidadSel = document.getElementById('alqc-entidad').value;
  const entidad = entidadSel === '__otra__'
    ? (document.getElementById('alqc-entidad-otra').value.trim() || '')
    : entidadSel;
  if (!entidad) return toast('Indicá la entidad', 'var(--rojo)');

  const serie = document.getElementById('alqc-serie').value;
  const desglose = _alqcDesglose();
  const data = {
    nombre,
    serie_indice: serie,
    unidad_cuenta: unidadesContrato({ serie_indice: serie }).unidadCuenta,
    ...desglose,
    fecha_inicio: document.getElementById('alqc-fini').value || null,
    fecha_fin:    document.getElementById('alqc-ffin').value || null,
    sentido: document.getElementById('alqc-sentido').value,
    parte_id,
    entidad,
    campo:   document.getElementById('alqc-campo').value.trim() || null,
    lotes:   document.getElementById('alqc-lotes').value.trim() || null,
    hectareas: has,
    kg_por_ha: kgha,
    base: document.getElementById('alqc-base').value,
    meses_entre_cuotas: parseInt(document.getElementById('alqc-cadames').value),
    cantidad_cuotas:    parseInt(document.getElementById('alqc-cuotas').value),
    primer_mes: primer + '-01',
    indice_mes: document.getElementById('alqc-indmes').value,
    requiere_factura:   document.getElementById('alqc-factura').checked,
    requiere_retencion: document.getElementById('alqc-retencion').checked,
    contrato_padre_id:  document.getElementById('alqc-padre').value || null,
    observaciones:      document.getElementById('alqc-obs').value.trim() || null
  };

  // Actualizar CUIT de parte si se ingresó
  const cuitInput = document.getElementById('alqc-cuit-parte');
  if (cuitInput && cuitInput.value.trim()) {
    await sb('PATCH', 'partes', { cuit: cuitInput.value.trim() }, `?id=eq.${parte_id}`);
  }

  let cid = id;
  if (!id) {
    const r = await sb('POST', 'alquiler_contratos', data);
    if (!r || !r[0]) return toast('Error al guardar contrato', 'var(--rojo)');
    cid = r[0].id;
    const fallidas = await _alqCrearCuotas(cid, data, 1, data.cantidad_cuotas);
    if (fallidas) toast(`Contrato creado pero ${fallidas} cuota(s) no se guardaron`, 'var(--rojo)');
    else toast(`Contrato creado con ${data.cantidad_cuotas} cuotas`);
  } else {
    const upd = await sb('PATCH', 'alquiler_contratos', data, `?id=eq.${id}`);
    if (!upd) return toast('Error al guardar contrato', 'var(--rojo)');
    await _alqActualizarCuotas(id, data);
    toast('Contrato actualizado');
  }

  alqCerrarModalContrato();
  await _alqCargarContratos();
  await _alqCargarPartes();
  _alqRenderContratos();
  _alqRenderIndices();
}

// Genera N cuotas a partir de desdeNumero. Devuelve la cantidad de fallos.
async function _alqCrearCuotas(cid, contrato, desdeNumero, cantidad) {
  const cuotas = generarCuotas(
    { ...contrato, primer_mes: contrato.primer_mes },
    desdeNumero, cantidad
  );
  let fallos = 0;
  for (const c of cuotas) {
    const r = await sb('POST', 'alquiler_cuotas', {
      contrato_id: cid,
      numero: c.numero,
      mes: c.mes,
      mes_indice: c.mes_indice,
      campania: c.campania,
      kg: c.kg
    });
    if (!r || !r[0]) fallos++;
  }
  return fallos;
}

// En edición: recalcula cuotas que no tengan índice congelado
async function _alqActualizarCuotas(cid, contrato) {
  const todas = await sb('GET', 'alquiler_cuotas', '', `?contrato_id=eq.${cid}&order=numero.asc`);
  if (!todas) return;
  const congeladas = todas.filter(c => c.indice != null);
  const libres = todas.filter(c => c.indice == null);
  if (congeladas.length) {
    toast(`${congeladas.length} cuota(s) ya liquidadas no se recalcularon`);
  }
  const nuevas = generarCuotas({ ...contrato }, 1, contrato.cantidad_cuotas);
  for (const nueva of nuevas) {
    const existente = libres.find(c => c.numero === nueva.numero);
    if (existente) {
      await sb('PATCH', 'alquiler_cuotas', {
        mes: nueva.mes, mes_indice: nueva.mes_indice, campania: nueva.campania, kg: nueva.kg
      }, `?id=eq.${existente.id}`);
    } else if (nueva.numero > todas.length) {
      await sb('POST', 'alquiler_cuotas', {
        contrato_id: cid, numero: nueva.numero, mes: nueva.mes,
        mes_indice: nueva.mes_indice, campania: nueva.campania, kg: nueva.kg
      });
    }
  }
}

// ── Renovar campaña ────────────────────────────────────────────────────────────
async function alqRenovar(cid) {
  const c = _alqContratos.find(x => x.id === cid);
  if (!c) return;
  const todas = await sb('GET', 'alquiler_cuotas', '', `?contrato_id=eq.${cid}&order=numero.desc&limit=1`);
  const ultimaNum = (todas && todas[0]) ? todas[0].numero : 0;
  const nuevas = generarCuotas({ ...c }, ultimaNum + 1, c.cantidad_cuotas);
  if (!confirm(`Crear ${c.cantidad_cuotas} cuotas nuevas (${nuevas[0].campania} → …)?`)) return;
  const fallos = await _alqCrearCuotas(cid, c, ultimaNum + 1, c.cantidad_cuotas);
  if (fallos) toast(`${fallos} cuota(s) no se pudieron crear`, 'var(--rojo)');
  else toast(`${c.cantidad_cuotas} cuotas de renovación creadas`);
  await _alqCargarContratos();
  _alqRenderContratos();
  _alqRenderIndices();
}

// ── Desactivar contrato ────────────────────────────────────────────────────────
async function alqDesactivarContrato(id, activar) {
  const accion = activar ? 'activar' : 'desactivar';
  if (!confirm(`¿${accion.charAt(0).toUpperCase() + accion.slice(1)} este contrato?`)) return;
  await sb('PATCH', 'alquiler_contratos', { activo: activar }, `?id=eq.${id}`);
  await _alqCargarContratos();
  _alqRenderContratos();
}

// ── Nueva parte inline ─────────────────────────────────────────────────────────
function alqNuevaParte() {
  const nombre = prompt('Nombre de la contraparte:');
  if (!nombre) return;
  const cuit = prompt('CUIT (opcional, puede quedar vacío):');
  sb('POST', 'partes', { nombre: nombre.trim(), cuit: cuit ? cuit.trim() : null }).then(async r => {
    if (!r || !r[0]) return toast('Error al crear parte', 'var(--rojo)');
    await _alqCargarPartes();
    const sel = document.getElementById('alqc-parte');
    if (sel) {
      const opt = document.createElement('option');
      opt.value = r[0].id;
      opt.textContent = nombre.trim() + (cuit ? ' · ' + cuit : '');
      opt.selected = true;
      sel.appendChild(opt);
    }
    // Ocultar campo CUIT si la nueva parte ya lo tiene
    const row = document.getElementById('alqc-cuit-row');
    if (row && cuit) row.style.display = 'none';
    toast('Parte creada');
  });
}

// ── Modal de índice ────────────────────────────────────────────────────────────
function alqNuevoIndice() {
  _alqAbrirModalIndice(null, null, 'novillo_mag');
}

// Atajo desde el botón "Cargar" de la fila roja o de la ficha
function alqNuevoIndiceParaMes(mes, serie) {
  _alqAbrirModalIndice(null, mes, serie || 'novillo_mag');
}

function alqEditarIndice(id) {
  const idx = _alqIndices.find(x => x.id === id);
  if (idx) _alqAbrirModalIndice(idx, null, idx.serie || 'novillo_mag');
}

function _alqAbrirModalIndice(idx, preselMes, serie) {
  const v = x => x != null ? x : '';
  const mesValor = idx ? idx.mes.slice(0, 7) : (preselMes ? preselMes.slice(0, 7) : '');
  const html = `
  <div id="alq-modal-idx" class="modal-overlay" onclick="if(event.target===this)alqCerrarModalIndice()">
    <div class="modal-box" style="max-width:420px">
      <div class="modal-header">
        <h3>${idx ? 'Editar índice' : 'Nuevo índice'}</h3>
        <button class="modal-close" onclick="alqCerrarModalIndice()">✕</button>
      </div>
      <div style="padding:16px;display:flex;flex-direction:column;gap:10px">
        <div class="form-row">
          <label>Serie *</label>
          <select id="alqi-serie" onchange="alqiSerieChange()" ${idx ? 'disabled' : ''} style="width:100%">
            ${Object.keys(ALQ_SERIES).map(s => `<option value="${s}" ${s === serie ? 'selected' : ''}>${ALQ_SERIES[s].etiquetaSerie}</option>`).join('')}
          </select>
        </div>
        <div class="form-row">
          <label>Mes al que corresponde *</label>
          <input id="alqi-mes" type="month" value="${mesValor}" onchange="alqiCalcSoja()" style="width:100%">
        </div>
        <div class="form-row" id="alqi-novillo">
          <label>Promedio $/kg (4 decimales) *</label>
          <input id="alqi-prom" type="number" step="0.0001" value="${idx ? idx.promedio : ''}" style="width:100%">
        </div>
        <div id="alqi-soja" style="display:none;flex-direction:column;gap:10px">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
            <div class="form-row"><label>Desde *</label>
              <input id="alqi-desde" type="date" value="${v(idx && idx.periodo_desde)}" onchange="alqiCalcSoja()" style="width:100%"></div>
            <div class="form-row"><label>Hasta *</label>
              <input id="alqi-hasta" type="date" value="${v(idx && idx.periodo_hasta)}" onchange="alqiCalcSoja()" style="width:100%"></div>
          </div>
          <div class="form-row"><label>Promedio en $/tn *</label>
            <input id="alqi-tn" type="number" step="0.01" value="${v(idx && idx.valor_origen)}" oninput="alqiCalcSoja()" style="width:100%">
            <div id="alqi-qq" style="font-size:12px;margin-top:4px"></div>
            <div id="alqi-aviso" style="font-size:12px;color:var(--rojo);margin-top:2px"></div>
          </div>
        </div>
        <div class="form-row">
          <label>Captura (imagen o PDF)</label>
          <input id="alqi-file" type="file" accept="image/*,.pdf">
          ${idx && idx.captura_url ? `<div style="margin-top:4px;font-size:12px"><a href="${idx.captura_url}" target="_blank">Ver captura actual</a></div>` : ''}
        </div>
        <div class="form-row">
          <label>Fuente</label>
          <input id="alqi-fuente" value="${idx ? _esc(idx.fuente || '') : _esc(unidadesContrato({ serie }).fuente)}" style="width:100%">
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px;padding-top:8px">
          <button class="btn-secondary" onclick="alqCerrarModalIndice()">Cancelar</button>
          <button class="btn-primary" onclick="alqGuardarIndice('${idx ? idx.id : ''}')">Guardar</button>
        </div>
      </div>
    </div>
  </div>`;
  document.body.insertAdjacentHTML('beforeend', html);
  alqiSerieChange();
}

function alqiSerieChange() {
  const u = unidadesContrato({ serie: document.getElementById('alqi-serie').value });
  const soja = u.producto === 'soja';
  document.getElementById('alqi-soja').style.display = soja ? 'flex' : 'none';
  document.getElementById('alqi-novillo').style.display = soja ? 'none' : '';
  const fuente = document.getElementById('alqi-fuente');
  if (Object.values(ALQ_SERIES).some(s => s.fuente === fuente.value)) fuente.value = u.fuente;
  if (soja) alqiCalcSoja();
}

function alqiCalcSoja() {
  const serie = document.getElementById('alqi-serie').value;
  if (unidadesContrato({ serie }).producto !== 'soja') return;
  const tn = parseFloat(document.getElementById('alqi-tn').value);
  document.getElementById('alqi-qq').textContent = tn > 0 ? `= $${fmtNum(precioQqDesdeTn(tn), 4)} por qq` : '';
  const mes = document.getElementById('alqi-mes').value;
  document.getElementById('alqi-aviso').textContent = avisoRangoSoja(serie, mes ? mes + '-01' : '',
    document.getElementById('alqi-desde').value, document.getElementById('alqi-hasta').value) || '';
}

function alqCerrarModalIndice() {
  const m = document.getElementById('alq-modal-idx');
  if (m) m.remove();
}

async function alqGuardarIndice(id) {
  const mesVal = document.getElementById('alqi-mes').value;
  const serie  = document.getElementById('alqi-serie').value;
  const soja   = unidadesContrato({ serie }).producto === 'soja';
  const valor  = document.getElementById(soja ? 'alqi-tn' : 'alqi-prom').value;
  if (!mesVal || !valor) return toast('Completá mes y promedio', 'var(--rojo)');

  const num = parseFloat(valor);
  if (isNaN(num) || num <= 0) return toast('Promedio inválido', 'var(--rojo)');
  let extra = { unidad: '$/kg' };
  if (soja) {
    const desde = document.getElementById('alqi-desde').value;
    const hasta = document.getElementById('alqi-hasta').value;
    if (!desde || !hasta) return toast('Completá Desde y Hasta', 'var(--rojo)');
    if (hasta < desde) return toast('"Hasta" es anterior a "Desde"', 'var(--rojo)');
    if ((num < 100000 || num > 2000000) && !confirm(`El promedio ingresado es ${num} $/tn, que parece muy ${num < 100000 ? 'bajo' : 'alto'}. ¿Confirmar?`)) return;
    extra = { unidad: '$/qq', periodo_desde: desde, periodo_hasta: hasta, valor_origen: num, unidad_origen: '$/tn' };
  } else if (num < 100 && !confirm(`El promedio ingresado es ${num} $/kg, que parece muy bajo. ¿Confirmar?`)) return;
  const promedio = soja ? precioQqDesdeTn(num) : num;

  const mes = mesVal + '-01';

  // Subir archivo si hay
  let captura_url = id ? (_alqIndices.find(x => x.id === id) || {}).captura_url || null : null;
  const fileEl = document.getElementById('alqi-file');
  if (fileEl && fileEl.files[0]) {
    captura_url = await subirArchivo(fileEl.files[0]);
    if (!captura_url) return toast('Error al subir archivo', 'var(--rojo)');
  }

  const data = {
    serie,
    mes,
    promedio,
    captura_url,
    fuente: document.getElementById('alqi-fuente').value.trim() || null,
    ...extra
  };

  const dup = indiceDe(_alqIndices, { serie_indice: serie }, mes);
  if (dup && dup.id !== id) {
    return toast(`Ya existe un índice para ${_alqFmtMes(mes)}. Usá el lápiz para editarlo.`, 'var(--rojo)');
  }
  if (!id) {
    const r = await sb('POST', 'alquiler_indices', data);
    if (!r || !r[0]) return toast('Error al guardar índice', 'var(--rojo)');
    toast('Índice guardado');
  } else {
    const upd = await sb('PATCH', 'alquiler_indices', data, `?id=eq.${id}`);
    if (!upd) return toast('Error al guardar índice', 'var(--rojo)');
    toast('Índice actualizado');
  }

  alqCerrarModalIndice();
  await _alqCargarIndices();
  _alqRenderIndices();
  _alqRenderCalendario();

  // Si hay ficha abierta cuyo mes_indice coincide, refrescar indiceObj
  if (_alqFicha && _alqFicha.cuota && _alqFicha.cuota.mes_indice === mes) {
    _alqFicha.indiceObj = _alqIndiceDe(_alqFicha.contrato, mes);
    _alqRenderFicha();
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// FASE B — Ficha de cuota
// ══════════════════════════════════════════════════════════════════════════════

// Estado de la ficha activa (se reemplaza en cada apertura)
let _alqFicha = null; // { contrato, cuota, docs, indiceObj }

async function alqAbrirFicha(cuotaId) {
  // Cargar cuota, contrato, documentos e índice
  const cuotas = await sb('GET', 'alquiler_cuotas', '', `?id=eq.${cuotaId}`);
  if (!cuotas || !cuotas[0]) return toast('Cuota no encontrada', 'var(--rojo)');
  const cuota = cuotas[0];
  const contrato = _alqContratos.find(x => x.id === cuota.contrato_id);
  if (!contrato) return toast('Contrato no encontrado', 'var(--rojo)');
  const docs = await sb('GET', 'alquiler_documentos', '', `?cuota_id=eq.${cuotaId}&order=created_at.asc`) || [];
  const ajustes = await sb('GET', 'alquiler_ajustes', '', `?cuota_id=eq.${cuotaId}&order=created_at.asc`) || [];
  const indiceObj = _alqIndiceDe(contrato, cuota.mes_indice);

  _alqFicha = { contrato, cuota, docs, ajustes, indiceObj };

  // Ocultar paneles principales, mostrar ficha
  document.getElementById('alq-tabs').style.display = 'none';
  document.getElementById('alq-panel-contratos').style.display = 'none';
  document.getElementById('alq-panel-resumen').style.display = 'none';
  const fichaEl = document.getElementById('alq-panel-ficha');
  fichaEl.style.display = '';
  _alqRenderFicha();
}

function alqVolverDesFicha() {
  _alqFicha = null;
  document.getElementById('alq-tabs').style.display = '';
  document.getElementById('alq-panel-ficha').style.display = 'none';
  // Volver a la pestaña que estaba activa
  if (_alqTabActiva === 'resumen') {
    document.getElementById('alq-panel-resumen').style.display = '';
    _alqRenderResumen();
  } else {
    document.getElementById('alq-panel-contratos').style.display = '';
    _alqCargarCalendario();
  }
}

function _alqRenderFicha() {
  const { contrato, cuota, docs, indiceObj } = _alqFicha;
  const estado = estadoCuota(contrato, cuota, docs);
  const falt = faltantes(contrato, cuota, docs);
  const esPaga = contrato.sentido === 'paga';
  const parte = _alqPartes.find(p => p.id === contrato.parte_id);

  const badgeEstado = {
    'Pendiente':     'badge-gris',
    'Liquidada':     'badge-naranja',
    'Facturada':     'badge-naranja',
    'Con retención': 'badge-naranja',
    'Pagada':        'badge-verde',
    'Cobrada':       'badge-verde',
  }[estado] || 'badge-gris';

  // Cabecera + datos
  let html = `
  <div style="margin-bottom:16px;display:flex;gap:8px;flex-wrap:wrap;align-items:center">
    <button class="btn-sm" onclick="alqVolverDesFicha()">← Volver</button>
    <span style="flex:1"></span>
    <button class="btn-sm" onclick="alqSincronizarFicha()" title="Regularizar boleta y retención para esta cuota">↻ Sincronizar</button>
    <button id="alq-btn-gen-previa" class="btn-sm btn-outline" onclick="alqGenerarLiquidacion('previa')">Generar liquidación previa</button>
    ${contrato.sentido !== 'cobra' ? '<button id="alq-btn-gen-final" class="btn-sm btn-outline" onclick="alqGenerarLiquidacion(\'final\')">Generar liquidación final</button>' : ''}
  </div>
  <div class="card" style="padding:16px 20px;margin-bottom:16px">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:8px">
      <div>
        <div style="font-size:12px;color:var(--texto-suave)">${_esc(contrato.nombre)} › Cuota ${cuota.numero} · ${_alqFmtMes(cuota.mes)}</div>
        <div style="font-size:11px;color:var(--texto-suave);margin-top:2px">${_esc(parte ? parte.nombre : '')}${parte && parte.cuit ? ' · ' + _esc(parte.cuit) : ''} · ${_esc(contrato.entidad)}</div>
      </div>
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
        <span class="${badgeEstado}">${estado}</span>
        ${falt.length ? `<span style="color:var(--rojo);font-size:12px;font-weight:600">Incompleta · falta${falt.length > 1 ? 'n' : ''} ${falt.length} documento${falt.length > 1 ? 's' : ''}</span>` : '<span style="color:var(--verde);font-size:12px;font-weight:600">✓ Completa</span>'}
      </div>
    </div>
    <div style="display:flex;gap:24px;flex-wrap:wrap;margin-top:12px">
      <div style="text-align:center">
        <div style="font-size:11px;color:var(--texto-suave)">${unidadesContrato(contrato).cantidad === 'qq' ? 'qq de soja' : 'Kg'}</div>
        <div style="font-size:18px;font-weight:700">${fmtCantidad(cuota.kg, contrato)}</div>
      </div>
      ${(() => {
        // Usar valores congelados si existen; si no, calcular en vivo desde indiceObj
        const idx  = cuota.indice != null ? cuota.indice : (indiceObj ? indiceObj.promedio : null);
        const tot  = cuota.total  != null ? cuota.total  : (idx != null ? totalCuota(cuota.kg, idx) : null);
        const net  = cuota.neto   != null ? cuota.neto   : (tot != null ? _alqNeto(tot, cuota.retencion) : null);
        const est  = cuota.indice == null && idx != null; // estimado (no congelado)
        const lbl  = est ? ' <span style="font-size:9px;color:var(--texto-suave);vertical-align:middle">est.</span>' : '';
        return `
      <div style="text-align:center">
        <div style="font-size:11px;color:var(--texto-suave)">Índice (${_alqFmtMes(cuota.mes_indice)})</div>
        <div style="font-size:18px;font-weight:700">${idx != null ? fmtNum(idx, 4) + (unidadesContrato(contrato).producto === 'soja' ? ' $/qq' : '') + lbl : '<span style="color:var(--texto-suave)">—</span>'}</div>
        ${_alqDetalleSoja(indiceObj)}
      </div>
      <div style="text-align:center">
        <div style="font-size:11px;color:var(--texto-suave)">Total</div>
        <div style="font-size:18px;font-weight:700">${tot != null ? fmtPesos(tot) + lbl : '<span style="color:var(--texto-suave)">—</span>'}</div>
      </div>
      <div style="text-align:center">
        <div style="font-size:11px;color:var(--texto-suave)">Neto</div>
        <div style="font-size:18px;font-weight:700;color:var(--bordo)">${net != null ? fmtPesos(net) + lbl : '<span style="color:var(--texto-suave)">—</span>'}</div>
      </div>`;
      })()}
      ${cuota.neto != null && cuota.dolar ? `<div style="text-align:center">
        <div style="font-size:11px;color:var(--texto-suave)">Neto USD</div>
        <div style="font-size:18px;font-weight:700">U$D ${fmtNum(cuota.neto / cuota.dolar, 0)}</div>
      </div>` : ''}
    </div>
    ${_alqLineaSaldo()}
  </div>`;

  html += _alqBloqueAjustes();

  // Checklist
  html += '<div class="card" style="padding:16px 20px"><h4 style="margin:0 0 12px;font-size:13px">Checklist de documentos</h4>';

  const items = _alqChecklistItems(contrato, cuota, docs, indiceObj);
  for (const item of items) {
    html += _alqChecklistFila(item, contrato, cuota);
  }
  html += '</div>';

  document.getElementById('alq-panel-ficha').innerHTML = html;
}

function _alqLineaSaldo() {
  const { contrato, cuota, docs } = _alqFicha;
  if (cuota.neto == null) return '';
  const pagado = pagadoCuota(docs);
  const verbo = contrato.sentido === 'cobra' ? 'Cobrado' : 'Pagado';
  return `<div style="margin-top:10px;font-size:13px">${verbo} <strong>${fmtPesos(pagado)}</strong> de ${fmtPesos(cuota.neto)} · Saldo <strong>${fmtPesos(saldoCuota(cuota.neto, pagado))}</strong></div>`;
}

// Devuelve la lista de ítems del checklist según contrato
function _alqChecklistItems(contrato, cuota, docs, indiceObj) {
  const tiene = tipo => docs.find(d => d.tipo === tipo);
  const esPaga = contrato.sentido === 'paga';
  const items = [];

  // Ítem 1: índice MAG (siempre)
  // ok si la cuota tiene índice congelado O si indiceObj ya está cargado en alquiler_indices
  const indiceVivo = cuota.indice != null ? cuota.indice : (indiceObj ? indiceObj.promedio : null);
  const congelado  = cuota.indice != null;
  items.push({
    key: 'indice_mag',
    titulo: `Índice ${unidadesContrato(contrato).producto === 'soja' ? 'soja' : 'MAG'} · ${_alqFmtMes(cuota.mes_indice)}`,
    esDoc: false,
    ok: indiceVivo != null,
    congelado,
    detalle: indiceVivo != null
      ? `${fmtNum(indiceVivo, 4)} ${unidadesContrato(contrato).precio} · ${indiceObj ? _esc(indiceObj.fuente || '') : ''}${!congelado ? ' · <em style="color:var(--texto-suave)">estimado — se congela al generar liquidación</em>' : ''}`
      : null,
    urlCaptura: indiceObj ? indiceObj.captura_url : null,
  });

  if (esPaga) {
    items.push({ key: 'liq_previa',  titulo: 'Liquidación previa',      esDoc: true, doc: tiene('liq_previa')  });
    if (contrato.requiere_factura !== false)
      items.push({ key: 'factura',   titulo: 'Factura del locador',      esDoc: true, doc: tiene('factura')    });
    if (contrato.requiere_retencion)
      items.push({ key: 'retencion', titulo: 'Certificado de retención', esDoc: true, doc: tiene('retencion')  });
    items.push({ key: 'liq_final',   titulo: 'Liquidación final',        esDoc: true, doc: tiene('liq_final')  });
    // Comprobantes: puede haber varios
    const comprobantes = docs.filter(d => d.tipo === 'comprobante');
    items.push({ key: 'comprobante', titulo: 'Comprobante(s) de pago',   esDoc: true,
      doc: comprobantes.length ? comprobantes[comprobantes.length - 1] : null,
      todos: comprobantes });
  } else {
    items.push({ key: 'liq_previa',      titulo: 'Liquidación',               esDoc: true, doc: tiene('liq_previa') });
    if (tiene('liq_final'))
      items.push({ key: 'liq_final',     titulo: 'Liquidación final',          esDoc: true, doc: tiene('liq_final') });
    if (contrato.requiere_factura)
      items.push({ key: 'factura_emitida', titulo: 'Factura emitida',           esDoc: true, doc: tiene('factura_emitida') });
    const comprobantes = docs.filter(d => d.tipo === 'comprobante');
    items.push({ key: 'comprobante', titulo: 'Comprobante(s) de cobro',         esDoc: true,
      doc: comprobantes.length ? comprobantes[comprobantes.length - 1] : null,
      todos: comprobantes });
  }
  return items;
}

function _alqChecklistFila(item, contrato, cuota) {
  const cid = cuota.contrato_id;
  const qid = cuota.id;

  // Fila del índice MAG (no se sube, se toma de alquiler_indices)
  if (!item.esDoc) {
    const ok = item.ok;
    return `
    <div style="display:flex;align-items:flex-start;gap:12px;padding:10px 0;border-bottom:1px solid var(--gris-borde)">
      <div style="width:22px;height:22px;border-radius:50%;background:${ok ? 'var(--verde,#2d7a1b)' : 'var(--rojo,#c0392b)'};color:white;display:flex;align-items:center;justify-content:center;font-size:12px;flex-shrink:0">${ok ? '✓' : '✕'}</div>
      <div style="flex:1;min-width:0">
        <div style="font-weight:600;font-size:13px">${item.titulo}</div>
        ${ok
          ? `<div style="font-size:12px;color:var(--texto-suave)">${item.detalle || ''}${item.urlCaptura ? ` · <a href="${item.urlCaptura}" target="_blank">Ver captura</a>` : ''}</div>`
          : `<div style="font-size:12px;color:var(--rojo)">Sin índice cargado · <button class="btn-sm" onclick="alqNuevoIndiceParaMes('${cuota.mes_indice}','${contrato.serie_indice || 'novillo_mag'}')">Cargar índice de ${_alqFmtMes(cuota.mes_indice)}</button></div>`}
      </div>
    </div>`;
  }

  // Fila de documento(s)
  const todos = item.todos || (item.doc ? [item.doc] : []);
  const hayDocs = todos.length > 0;
  const faltaEsteItem = !hayDocs;
  const bgFila = faltaEsteItem ? 'background:var(--rojo-claro,#fde8e8);border-radius:8px;padding:10px;' : 'padding:10px 0;border-bottom:1px solid var(--gris-borde);';

  let botonesCarga = '';
  if (item.key === 'comprobante') {
    // Siempre se puede agregar otro comprobante
    botonesCarga = `<button class="btn-sm" onclick="alqSubirDoc('${cid}','${qid}','${item.key}')">+ Agregar comprobante</button>`;
  } else if (faltaEsteItem) {
    botonesCarga = `<button class="btn-sm" onclick="alqSubirDoc('${cid}','${qid}','${item.key}')">Subir</button>`;
  } else {
    botonesCarga = `<button class="btn-sm" onclick="alqSubirDoc('${cid}','${qid}','${item.key}',true)">Reemplazar</button>`;
  }

  let docsHTML = '';
  for (const d of todos) {
    const nombre = _esc(d.nombre || d.tipo);
    const nroDoc = d.numero ? ` · N° ${_esc(d.numero)}` : '';
    const fechaFmt = d.fecha ? ` · ${fmtFecha(d.fecha)}` : '';
    const montoFmt = d.monto != null ? ` · ${fmtPesos(d.monto)}` : '';
    const descarga = d.archivo_url ? `${d.archivo_url}${d.archivo_url.includes('?') ? '&' : '?'}download=${encodeURIComponent(d.nombre || (d.tipo + '.pdf'))}` : null;
    const esComprobante = d.tipo === 'comprobante';
    docsHTML += `<div style="font-size:12px;margin-top:4px;display:flex;gap:8px;align-items:center;flex-wrap:wrap">
      <span>${nombre}${nroDoc}${fechaFmt}${montoFmt}</span>
      ${d.archivo_url ? `<a href="${d.archivo_url}" target="_blank" class="btn-sm">Ver</a>
        <a href="${descarga}" target="_blank" class="btn-sm">Descargar</a>` : ''}
      ${esComprobante ? `<button class="btn-sm" onclick="alqEditarComprobante('${d.id}','${qid}')">Editar</button>` : ''}
      <button class="btn-sm btn-danger" onclick="alqBorrarDoc('${d.id}','${qid}')">Borrar</button>
    </div>`;
  }

  return `
  <div style="${bgFila}display:flex;align-items:flex-start;gap:12px;margin-bottom:4px">
    <div style="width:22px;height:22px;border-radius:50%;background:${hayDocs ? 'var(--verde,#2d7a1b)' : 'var(--rojo,#c0392b)'};color:white;display:flex;align-items:center;justify-content:center;font-size:12px;flex-shrink:0;margin-top:2px">${hayDocs ? '✓' : '✕'}</div>
    <div style="flex:1;min-width:0">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">
        <span style="font-weight:600;font-size:13px;${faltaEsteItem ? 'color:var(--rojo)' : ''}">${item.titulo}</span>
        <div style="display:flex;gap:6px;flex-wrap:wrap">${botonesCarga}</div>
      </div>
      ${docsHTML}
    </div>
  </div>`;
}

// Regularizar boleta y retención de la ficha abierta (para datos cargados antes de Fase D)
async function alqSincronizarFicha() {
  if (!_alqFicha) return;
  const { cuota, contrato, docs } = _alqFicha;
  await _alqSincronizarBoleta(cuota, contrato, docs);
  await _alqSincronizarRetencion(cuota, contrato, docs);
  // Recargar docs para reflejar boleta_id/retencion_id recién asociados
  _alqFicha.docs = await sb('GET', 'alquiler_documentos', '', `?cuota_id=eq.${cuota.id}&order=created_at.asc`) || [];
  toast('Sincronizado con Facturas y Retenciones');
  _alqRenderFicha();
}

// Volver a contratos y abrir pestaña de índices
function alqSwitchTabYVolver(tab) {
  alqVolverDesFicha();
  const btn = document.querySelector(`#alq-tabs .alq-tab:first-child`);
  alqSwitchTab(tab, btn);
}

// ── Subida de documento ────────────────────────────────────────────────────────
async function alqSubirDoc(cid, qid, tipo, esReemplazo) {
  if (esReemplazo && !confirm('¿Reemplazar el documento ya cargado?')) return;

  // Modal de subida
  const titulo = {
    liq_previa:      'Liquidación previa',
    factura:         'Factura del locador',
    factura_emitida: 'Factura emitida',
    retencion:       'Certificado de retención',
    liq_final:       'Liquidación final',
    comprobante:     'Comprobante de pago/cobro',
  }[tipo] || tipo;

  const html = `
  <div id="alq-modal-doc" class="modal-overlay" onclick="if(event.target===this)alqCerrarModalDoc()">
    <div class="modal-box" style="max-width:480px">
      <div class="modal-header">
        <h3>Subir · ${titulo}</h3>
        <button class="modal-close" onclick="alqCerrarModalDoc()">✕</button>
      </div>
      <div id="alq-doc-body" style="padding:16px;display:flex;flex-direction:column;gap:10px">
        <div class="form-row">
          <label>Archivo (PDF o imagen)</label>
          <input id="alqdoc-file" type="file" accept="image/*,.pdf" onchange="alqdocFileChange(this,'${tipo}','${cid}','${qid}')">
          <div id="alqdoc-ia-status" style="font-size:12px;color:var(--texto-suave);margin-top:4px"></div>
        </div>
        <div id="alqdoc-campos"></div>
        <div style="display:flex;justify-content:flex-end;gap:8px;padding-top:4px">
          <button class="btn-secondary" onclick="alqCerrarModalDoc()">Cancelar</button>
          <button id="alqdoc-btn-guardar" class="btn-primary" onclick="alqGuardarDoc('${cid}','${qid}','${tipo}')">Guardar</button>
        </div>
      </div>
    </div>
  </div>`;
  document.body.insertAdjacentHTML('beforeend', html);
  _alqDocDatos = {}; // reset datos IA
}

let _alqDocDatos = {};

async function alqdocFileChange(input, tipo, cid, qid) {
  const file = input.files[0];
  if (!file) return;
  const st = document.getElementById('alqdoc-ia-status');
  const campos = document.getElementById('alqdoc-campos');

  // Tipos con procesamiento IA
  const usaIA = ['factura', 'factura_emitida', 'retencion'].includes(tipo);

  if (!usaIA) {
    // Comprobante y liquidaciones: solo fecha + importe opcional
    campos.innerHTML = _alqDocCamposManuales(tipo);
    st.textContent = '';
    return;
  }

  if (file.size > 3.5 * 1024 * 1024) {
    st.innerHTML = `<span style="color:var(--rojo)">⚠ Archivo de ${(file.size/1048576).toFixed(1)} MB — máximo 3,5 MB. Cargá los datos a mano.</span>`;
    campos.innerHTML = _alqDocCamposManualesTopo(tipo);
    return;
  }

  st.textContent = '🤖 La IA está leyendo el documento…';
  campos.innerHTML = '';
  document.getElementById('alqdoc-btn-guardar').disabled = true;

  try {
    const cuota = _alqFicha.cuota;
    let datos;
    if (tipo === 'factura' || tipo === 'factura_emitida') {
      datos = await extraerDocIA(file,
        `Sos un asistente contable. Leé esta factura y extraé: número, fecha, CUIT del emisor, razón social del emisor, importe total (sin IVA), IVA, importe total con IVA, período que abarca. Devolvé SOLO este JSON: {"numero":"","fecha":"DD/MM/YYYY","cuit_emisor":"","razon_social":"","subtotal":0,"iva":0,"total":0,"periodo":""}`,
        'Extraé los datos de esta factura.');
    } else { // retencion
      datos = await extraerDocIA(file,
        `Sos un asistente contable. Leé este certificado de retención y extraé: número de certificado, fecha, régimen de retención, importe retenido, CUIT del agente de retención, razón social del agente. Devolvé SOLO este JSON: {"numero":"","fecha":"DD/MM/YYYY","regimen":"","importe":0,"cuit_agente":"","razon_agente":""}`,
        'Extraé los datos del certificado de retención.');
    }
    _alqDocDatos = datos;
    st.innerHTML = '<span style="color:var(--verde)">✓ Documento leído</span>';
    campos.innerHTML = _alqDocCamposConIA(tipo, datos, cuota);
  } catch(e) {
    st.innerHTML = `<span style="color:var(--rojo)">⚠ ${_esc(e.message)} — completá los datos a mano.</span>`;
    campos.innerHTML = _alqDocCamposManualesTopo(tipo);
  }
  document.getElementById('alqdoc-btn-guardar').disabled = false;
}

function _alqDocCamposConIA(tipo, datos, cuota) {
  if (tipo === 'factura' || tipo === 'factura_emitida') {
    const totalIA = Number(datos.total) || 0;
    // Usar total congelado o calcularlo desde índice si está disponible
    const indiceObj = _alqIndiceDe(_alqFicha.contrato, cuota.mes_indice);
    const totalRef = cuota.total != null ? cuota.total
      : (cuota.indice != null ? totalCuota(cuota.kg, cuota.indice)
        : (indiceObj ? totalCuota(cuota.kg, indiceObj.promedio) : null));
    const avisoImporte = totalRef != null && Math.abs(totalIA - totalRef) > 1
      ? `<div style="color:var(--rojo);font-size:12px;margin-top:4px">⚠ Importe IA ${fmtPesos(totalIA)} ≠ total cuota ${fmtPesos(totalRef)} (diferencia ${fmtPesos(Math.abs(totalIA - totalRef))}). Verificá antes de guardar.</div>` : '';
    return `
    <div class="form-row"><label>N° factura</label><input id="alqdoc-numero" value="${_esc(datos.numero||'')}" style="width:100%"></div>
    <div class="form-row"><label>Fecha</label><input id="alqdoc-fecha" type="date" value="${parseFechaIA(datos.fecha||'')}" style="width:100%"></div>
    <div class="form-row"><label>CUIT emisor</label><input id="alqdoc-cuit" value="${_esc(datos.cuit_emisor||'')}" style="width:100%"></div>
    <div class="form-row"><label>Razón social</label><input id="alqdoc-rs" value="${_esc(datos.razon_social||'')}" style="width:100%"></div>
    <div class="form-row"><label>Importe total</label><input id="alqdoc-monto" type="number" step="0.01" value="${datos.total||''}" style="width:100%">${avisoImporte}</div>`;
  } else { // retencion
    return `
    <div class="form-row"><label>N° certificado</label><input id="alqdoc-numero" value="${_esc(datos.numero||'')}" style="width:100%"></div>
    <div class="form-row"><label>Fecha</label><input id="alqdoc-fecha" type="date" value="${parseFechaIA(datos.fecha||'')}" style="width:100%"></div>
    <div class="form-row"><label>Régimen</label><input id="alqdoc-regimen" value="${_esc(datos.regimen||'')}" style="width:100%"></div>
    <div class="form-row"><label>Importe retenido</label><input id="alqdoc-monto" type="number" step="0.01" value="${datos.importe||''}" style="width:100%"></div>`;
  }
}

function _alqDocCamposManualesTopo(tipo) {
  if (tipo === 'factura' || tipo === 'factura_emitida') {
    return `
    <div class="form-row"><label>N° factura</label><input id="alqdoc-numero" style="width:100%"></div>
    <div class="form-row"><label>Fecha</label><input id="alqdoc-fecha" type="date" style="width:100%"></div>
    <div class="form-row"><label>CUIT emisor</label><input id="alqdoc-cuit" style="width:100%"></div>
    <div class="form-row"><label>Razón social</label><input id="alqdoc-rs" style="width:100%"></div>
    <div class="form-row"><label>Importe total</label><input id="alqdoc-monto" type="number" step="0.01" style="width:100%"></div>`;
  } else if (tipo === 'retencion') {
    return `
    <div class="form-row"><label>N° certificado</label><input id="alqdoc-numero" style="width:100%"></div>
    <div class="form-row"><label>Fecha</label><input id="alqdoc-fecha" type="date" style="width:100%"></div>
    <div class="form-row"><label>Régimen</label><input id="alqdoc-regimen" style="width:100%"></div>
    <div class="form-row"><label>Importe retenido</label><input id="alqdoc-monto" type="number" step="0.01" style="width:100%"></div>`;
  }
  return _alqDocCamposManuales(tipo);
}

function _alqDocCamposManuales(tipo) {
  if (tipo === 'comprobante') {
    const ultimoDolar = localStorage.getItem('dolar_cotiz') || '';
    const minFecha    = _alqFechaMinComprobante();
    const neto        = _alqFicha ? _alqFicha.cuota.neto : null;
    return `
    <div class="form-row"><label>Fecha de pago</label>
      <input id="alqdoc-fecha" type="date" ${minFecha ? `min="${minFecha}"` : ''} style="width:100%">
      ${minFecha ? `<div style="font-size:11px;color:var(--texto-suave);margin-top:2px">No anterior a la fecha de factura (${minFecha})</div>` : ''}
    </div>
    <div class="form-row"><label>Importe pagado</label>
      <input id="alqdoc-monto" type="number" step="0.01" style="width:100%"
        oninput="alqdocValidarMontoComprobante(this,${neto != null ? neto : 'null'})">
      <div id="alqdoc-monto-aviso" style="font-size:12px;margin-top:4px"></div>
    </div>
    <div class="form-row"><label>Dólar BNA vendedor (referencia)</label>
      <input id="alqdoc-dolar" type="number" step="0.01" value="${_esc(ultimoDolar)}" style="width:100%" placeholder="opcional">
    </div>`;
  }
  // liq_previa, liq_final
  return `<div class="form-row"><label>Fecha</label><input id="alqdoc-fecha" type="date" style="width:100%"></div>`;
}

function alqCerrarModalDoc() {
  const m = document.getElementById('alq-modal-doc');
  if (m) m.remove();
  _alqDocDatos = {};
}

// Editar importe/fecha de un comprobante ya cargado (sin re-subir el archivo)
function alqEditarComprobante(docId, qid) {
  const doc   = _alqFicha.docs.find(d => d.id === docId);
  const cuota = _alqFicha.cuota;
  if (!doc) return;

  const ultimoDolar = localStorage.getItem('dolar_cotiz') || '';
  const neto  = cuota.neto;
  const minFecha = _alqFechaMinComprobante();

  const html = `
  <div id="alq-modal-doc" class="modal-overlay" onclick="if(event.target===this)alqCerrarModalDoc()">
    <div class="modal-box" style="max-width:420px">
      <div class="modal-header">
        <h3>Editar comprobante</h3>
        <button class="modal-close" onclick="alqCerrarModalDoc()">✕</button>
      </div>
      <div style="padding:16px;display:flex;flex-direction:column;gap:10px">
        <div class="form-row"><label>Fecha de pago</label>
          <input id="alqdoc-fecha" type="date" value="${doc.fecha || ''}" ${minFecha ? `min="${minFecha}"` : ''} style="width:100%">
        </div>
        <div class="form-row"><label>Importe pagado</label>
          <input id="alqdoc-monto" type="number" step="0.01" value="${doc.monto != null ? doc.monto : ''}" style="width:100%"
            oninput="alqdocValidarMontoComprobante(this,${neto != null ? neto : 'null'})">
          <div id="alqdoc-monto-aviso" style="font-size:12px;margin-top:4px"></div>
        </div>
        <div class="form-row"><label>Dólar BNA vendedor (referencia)</label>
          <input id="alqdoc-dolar" type="number" step="0.01" value="${_esc(ultimoDolar)}" style="width:100%" placeholder="opcional">
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px;padding-top:4px">
          <button class="btn-secondary" onclick="alqCerrarModalDoc()">Cancelar</button>
          <button class="btn-primary" onclick="alqGuardarDocEdicion('${docId}','${qid}')">Guardar</button>
        </div>
      </div>
    </div>
  </div>`;
  document.body.insertAdjacentHTML('beforeend', html);
}

// Guarda solo fecha/monto/dolar en un comprobante existente (sin archivo)
async function alqGuardarDocEdicion(docId, qid) {
  const fechaEl = document.getElementById('alqdoc-fecha');
  const montoEl = document.getElementById('alqdoc-monto');
  const dolarEl = document.getElementById('alqdoc-dolar');
  const fecha   = fechaEl ? fechaEl.value || null : null;
  const monto   = montoEl ? (parseFloat(montoEl.value) || null) : null;
  const dolar   = dolarEl ? (parseFloat(dolarEl.value) || null) : null;

  const patch = {};
  if (fecha !== undefined) patch.fecha = fecha;
  if (monto !== null)      patch.monto = monto;

  await sb('PATCH', 'alquiler_documentos', patch, `?id=eq.${docId}`);

  if (dolar) localStorage.setItem('dolar_cotiz', String(dolar));

  const cuota     = _alqFicha.cuota;
  const cuotaPatch = {};
  if (dolar) cuotaPatch.dolar = dolar;
  const netoRef = cuota.neto;
  Object.assign(cuotaPatch, await _alqRecalcFechaPago(qid, cuota, netoRef, fecha));
  if (netoRef != null && cuotaPatch._sumaCierra === false) {
    toast(`⚠ Suma de comprobantes ≠ neto ${fmtPesos(netoRef)}`);
  }
  delete cuotaPatch._sumaCierra;
  if (Object.keys(cuotaPatch).length) {
    await sb('PATCH', 'alquiler_cuotas', cuotaPatch, `?id=eq.${qid}`);
    _alqFicha.cuota = { ..._alqFicha.cuota, ...cuotaPatch };
  }

  alqCerrarModalDoc();
  _alqFicha.docs = await sb('GET', 'alquiler_documentos', '', `?cuota_id=eq.${qid}&order=created_at.asc`) || [];
  await _alqSincronizarBoleta(_alqFicha.cuota, _alqFicha.contrato, _alqFicha.docs);
  toast('Comprobante actualizado');
  _alqRenderFicha();
}

// Devuelve la fecha mínima válida para un comprobante: fecha de la factura o null
function _alqFechaMinComprobante() {
  if (!_alqFicha) return null;
  const docFact = _alqFicha.docs.find(d => d.tipo === 'factura' || d.tipo === 'factura_emitida');
  return docFact && docFact.fecha ? docFact.fecha.slice(0, 10) : null;
}

// Validación en tiempo real del importe del comprobante
function alqdocValidarMontoComprobante(input, netoRef) {
  const aviso = document.getElementById('alqdoc-monto-aviso');
  if (!aviso) return;
  const v = parseFloat(input.value);
  if (netoRef && !isNaN(v) && v > 0 && v < netoRef * 0.01) {
    input.style.borderColor = 'var(--rojo)';
    aviso.innerHTML = `<span style="color:var(--rojo)">⚠ ¿Seguro? El neto de la cuota es ${fmtPesos(netoRef)}</span>`;
  } else {
    input.style.borderColor = '';
    aviso.textContent = '';
  }
}

async function alqGuardarDoc(cid, qid, tipo) {
  const cuota    = _alqFicha.cuota;
  const fileEl   = document.getElementById('alqdoc-file');
  const file     = fileEl ? fileEl.files[0] : null;
  const numero   = document.getElementById('alqdoc-numero')   ? document.getElementById('alqdoc-numero').value.trim()   : null;
  const fechaEl  = document.getElementById('alqdoc-fecha');
  const fecha    = fechaEl ? fechaEl.value || null : null;
  const montoEl  = document.getElementById('alqdoc-monto');
  const monto    = montoEl ? (parseFloat(montoEl.value) || null) : null;
  const regimenEl = document.getElementById('alqdoc-regimen');
  const regimen  = regimenEl ? regimenEl.value.trim() : null;
  const cuitEl   = document.getElementById('alqdoc-cuit');
  const rsEl     = document.getElementById('alqdoc-rs');

  // ── Validar antes de subir ─────────────────────────────────────────────────
  const idxLbl = unidadesContrato(_alqFicha.contrato).producto === 'soja' ? 'de soja' : 'MAG';
  if (tipo === 'liq_previa' && cuota.indice == null) {
    const indiceObj = _alqIndiceDe(_alqFicha.contrato, cuota.mes_indice);
    if (!indiceObj) {
      toast(`⚠ No hay índice cargado para este mes. Cargá el índice ${idxLbl} primero.`, 'var(--rojo)');
      return;
    }
  }
  if (tipo === 'retencion' && !monto) {
    toast('⚠ Ingresá el importe retenido.', 'var(--rojo)');
    return;
  }
  if (tipo === 'retencion' && cuota.indice == null) {
    const indiceObj = _alqIndiceDe(_alqFicha.contrato, cuota.mes_indice);
    if (!indiceObj) {
      toast(`⚠ No hay índice cargado para este mes. Cargá primero el índice ${idxLbl}.`, 'var(--rojo)');
      return;
    }
  }

  // ── Subir archivo ──────────────────────────────────────────────────────────
  let archivo_url = null;
  if (file) {
    archivo_url = await subirArchivo(file, `alquileres/${cid}/${qid}`);
    if (!archivo_url) return toast('Error al subir el archivo', 'var(--rojo)');
  }

  // ── Construir datos extra ──────────────────────────────────────────────────
  const datos = { ...(_alqDocDatos || {}) };
  if (cuitEl)   datos.cuit_emisor  = cuitEl.value.trim();
  if (rsEl)     datos.razon_social = rsEl.value.trim();
  if (regimen)  datos.regimen      = regimen;
  if (numero)   datos.numero       = numero;

  const docData = {
    cuota_id:   qid,
    tipo,
    archivo_url,
    nombre:     file ? file.name : (numero || tipo),
    numero:     numero || null,
    fecha:      fecha || null,
    monto,
    datos:      Object.keys(datos).length ? datos : null,
  };

  // ── Guardar o reemplazar documento ─────────────────────────────────────────
  // Para tipos únicos (no comprobante): si ya existe uno, hacer PATCH en lugar de POST
  let docGuardado = null;
  if (tipo !== 'comprobante') {
    const existentes = await sb('GET', 'alquiler_documentos', '', `?cuota_id=eq.${qid}&tipo=eq.${tipo}`) || [];
    if (existentes.length) {
      // Si no se eligió archivo nuevo, no pisar archivo_url ni nombre del original
      const patchData = { ...docData };
      if (!file) {
        delete patchData.archivo_url;
        delete patchData.nombre;
      }
      const r = await sb('PATCH', 'alquiler_documentos', patchData, `?id=eq.${existentes[0].id}&select=*`);
      docGuardado = r && r[0] ? r[0] : existentes[0];
    }
  }
  if (!docGuardado) {
    const r = await sb('POST', 'alquiler_documentos', docData);
    if (!r || !r[0]) return toast('Error al guardar el documento', 'var(--rojo)');
    docGuardado = r[0];
  }

  // ── Actualizar cuota (siempre después de guardar el documento) ─────────────
  const cuotaPatch = {};

  if (tipo === 'liq_previa' && cuota.indice == null) {
    const indiceObj = _alqIndiceDe(_alqFicha.contrato, cuota.mes_indice);
    cuotaPatch.indice = indiceObj.promedio;
    cuotaPatch.total  = totalCuota(cuota.kg, cuotaPatch.indice);
    cuotaPatch.neto   = _alqNeto(cuotaPatch.total, cuota.retencion);
  }

  if (tipo === 'retencion' && monto) {
    const indiceObj   = _alqIndiceDe(_alqFicha.contrato, cuota.mes_indice);
    cuotaPatch.indice = cuota.indice != null ? cuota.indice : indiceObj.promedio;
    cuotaPatch.total  = cuota.total  != null ? cuota.total  : totalCuota(cuota.kg, cuotaPatch.indice);
    cuotaPatch.retencion = monto;
    cuotaPatch.neto   = _alqNeto(cuotaPatch.total, monto);
    Object.assign(cuotaPatch, await _alqRecalcFechaPago(qid, cuota, cuotaPatch.neto, null));
  }

  if (tipo === 'comprobante') {
    const dolarEl = document.getElementById('alqdoc-dolar');
    const dolar = dolarEl ? (parseFloat(dolarEl.value) || null) : null;
    if (dolar) {
      localStorage.setItem('dolar_cotiz', String(dolar));
      cuotaPatch.dolar = dolar;
    }
    const netoRef = cuota.neto;
    Object.assign(cuotaPatch, await _alqRecalcFechaPago(qid, cuota, netoRef, fecha));
    // Avisar si no cierra
    if (netoRef != null && cuotaPatch._sumaCierra === false) {
      toast(`⚠ Suma de comprobantes ≠ neto ${fmtPesos(netoRef)}`);
    }
  }

  delete cuotaPatch._sumaCierra;
  if (Object.keys(cuotaPatch).length) {
    await sb('PATCH', 'alquiler_cuotas', cuotaPatch, `?id=eq.${qid}`);
    _alqFicha.cuota = { ..._alqFicha.cuota, ...cuotaPatch };
  }

  // Recargar docs antes de sincronizar (necesita boleta_id/retencion_id actualizados)
  _alqFicha.docs = await sb('GET', 'alquiler_documentos', '', `?cuota_id=eq.${qid}&order=created_at.asc`) || [];
  _alqFicha.indiceObj = _alqIndiceDe(_alqFicha.contrato, _alqFicha.cuota.mes_indice);

  // Fase D: sincronizar boleta y retención (idempotente — siempre)
  await _alqSincronizarBoleta(_alqFicha.cuota, _alqFicha.contrato, _alqFicha.docs);
  await _alqSincronizarRetencion(_alqFicha.cuota, _alqFicha.contrato, _alqFicha.docs);

  toast('Documento guardado');
  alqCerrarModalDoc();
  _alqRenderFicha();
}

// Recalcula fecha_pago según suma de comprobantes vs neto.
// Devuelve patch parcial: { fecha_pago } o {} ; agrega _sumaCierra:bool para comprobante.
async function _alqRecalcFechaPago(qid, cuota, netoRef, fechaNuevo) {
  if (netoRef == null) return {};
  const comprobantes = await sb('GET', 'alquiler_documentos', '', `?cuota_id=eq.${qid}&tipo=eq.comprobante`) || [];
  const suma = comprobantes.reduce((s, d) => s + (d.monto || 0), 0);
  const cierra = Math.abs(suma - netoRef) <= ALQ_TOLERANCIA_PAGO;
  if (cierra) {
    // Usar la fecha del último comprobante o la ingresada
    const ultimaFecha = fechaNuevo || (comprobantes.length ? comprobantes[comprobantes.length - 1].fecha : null);
    return { fecha_pago: ultimaFecha, _sumaCierra: true };
  }
  // No cierra: limpiar fecha_pago si había una
  if (cuota.fecha_pago) return { fecha_pago: null, _sumaCierra: false };
  return { _sumaCierra: false };
}

// ── Borrar documento ───────────────────────────────────────────────────────────
async function alqBorrarDoc(docId, qid) {
  if (!confirm('¿Borrar este documento? (el archivo en Storage no se borra en esta fase)')) return;

  const doc = _alqFicha.docs.find(d => d.id === docId);
  const delOk = await sb('DELETE', 'alquiler_documentos', '', `?id=eq.${docId}`);
  if (delOk === null) return toast('Error al borrar el documento', 'var(--rojo)');

  // Recalcular cuota según el tipo borrado
  const cuota = _alqFicha.cuota;
  const patch = {};
  if (doc) {
    if (doc.tipo === 'retencion') {
      // Retencion borrada: limpiar retencion, neto = total
      patch.retencion = null;
      if (cuota.total != null) patch.neto = _alqNeto(cuota.total, 0);
      // Recalc fecha_pago con neto nuevo
      const netoNuevo = patch.neto != null ? patch.neto : cuota.neto;
      Object.assign(patch, await _alqRecalcFechaPago(qid, cuota, netoNuevo, null));
    } else if (doc.tipo === 'comprobante') {
      // Recalcular si los comprobantes restantes cubren el neto
      Object.assign(patch, await _alqRecalcFechaPago(qid, { ...cuota, fecha_pago: cuota.fecha_pago }, cuota.neto, null));
    }
  }
  delete patch._sumaCierra;
  if (Object.keys(patch).length) {
    await sb('PATCH', 'alquiler_cuotas', patch, `?id=eq.${qid}`);
    _alqFicha.cuota = { ..._alqFicha.cuota, ...patch };
  }

  // Fase D: desvincular / borrar registros relacionados ANTES de recargar
  if (doc) {
    if (doc.tipo === 'factura') {
      await _alqDesvincularBoleta(doc);
    } else if (doc.tipo === 'retencion') {
      await _alqBorrarRetencionVinculada(doc);
    }
  }

  _alqFicha.docs = await sb('GET', 'alquiler_documentos', '', `?cuota_id=eq.${qid}&order=created_at.asc`) || [];
  _alqFicha.indiceObj = _alqIndiceDe(_alqFicha.contrato, _alqFicha.cuota.mes_indice);

  // Si se borró un comprobante, re-sincronizar boleta para actualizar estado pago/cobro
  if (doc && doc.tipo === 'comprobante') {
    await _alqSincronizarBoleta(_alqFicha.cuota, _alqFicha.contrato, _alqFicha.docs);
  }

  toast('Documento borrado');
  _alqRenderFicha();
}

// ══════════════════════════════════════════════════════════════════════════════
// FASE D — Enganche con Facturas, Retenciones, Proyecciones
// ══════════════════════════════════════════════════════════════════════════════

// Crea o actualiza la boleta de Facturas Recibidas/Emitidas para esta cuota.
// Llama a armarBoletaDeAlquiler() (pure, en alquileres_calc.js).
async function _alqSincronizarBoleta(cuota, contrato, docs) {
  const docFact = docs.find(d => d.tipo === 'factura' || d.tipo === 'factura_emitida');
  if (!docFact) return;

  // Monto: importe confirmado en el doc, con cuota.total solo como respaldo
  const monto = docFact.monto || cuota.total;
  if (!monto) return;

  // parte: buscar por contrato.parte_id (no por contrato_id — partes no tiene esa columna)
  const parte = _alqPartes ? _alqPartes.find(p => p.id === contrato.parte_id) : null;

  const datosFactura = {
    numero: docFact.numero || null,
    fecha:  docFact.fecha  || cuota.mes,
    monto,
  };
  const archivo_url = docFact.archivo_url || null;
  const boletaData  = armarBoletaDeAlquiler(contrato, cuota, parte, datosFactura, archivo_url);

  // Pago sincronizado según fecha_pago de cuota
  const obsObj = JSON.parse(boletaData.observaciones);
  if (cuota.fecha_pago) {
    if (contrato.sentido === 'paga') obsObj.pago  = 'Paga';
    else                             obsObj.cobro = 'Cobrada';
    boletaData.observaciones = JSON.stringify(obsObj);
  }

  // Buscar boleta_id: en el doc, o buscar por alquiler_cuota_id en boletas (anti-duplicado)
  let boletaId = docFact.boleta_id || null;
  if (!boletaId) {
    const existing = await sb('GET', 'boletas', '', `?observaciones=like.*"alquiler_cuota_id":"${cuota.id}"*&limit=1`) || [];
    if (existing.length) {
      boletaId = existing[0].id;
      await sb('PATCH', 'alquiler_documentos', { boleta_id: boletaId }, `?id=eq.${docFact.id}`);
    }
  }

  if (boletaId) {
    await sb('PATCH', 'boletas', boletaData, `?id=eq.${boletaId}`);
    return;
  }

  // Buscar duplicados antes de crear
  const numNorm = (docFact.numero || '').replace(/\D/g, '');
  const fechaDoc = datosFactura.fecha ? datosFactura.fecha.slice(0, 10) : null;
  const todasBoletas = await sbTodo('boletas', '?order=fecha.desc') || [];

  let boletaDup = null;
  if (numNorm && parte) {
    boletaDup = todasBoletas.find(b => {
      try {
        const o = JSON.parse(b.observaciones || '{}');
        const nB = (o.numero_comprobante || '').replace(/\D/g, '');
        return nB === numNorm && b.proveedor === (parte ? parte.nombre : contrato.entidad);
      } catch (e) { return false; }
    });
  }
  if (!boletaDup && fechaDoc) {
    const d0 = new Date(fechaDoc).getTime();
    boletaDup = todasBoletas.find(b => {
      try {
        if (b.categoria !== 'Arrendamientos Rurales') return false;
        const diff = Math.abs(new Date(b.fecha).getTime() - d0) / 86400000;
        return diff <= 3 && Math.abs((b.monto || 0) - monto) < 1;
      } catch (e) { return false; }
    });
  }

  if (boletaDup) {
    if (!confirm(
      `Ya existe una boleta similar (${boletaDup.proveedor || ''} · ${boletaDup.fecha || ''} · ${fmtPesos(boletaDup.monto || 0)}).\n¿Vincularla a esta cuota en lugar de crear una nueva?`
    )) return;
    // Vincular: agregar alquiler_cuota_id a sus observaciones sin pisar el resto
    let obsVinc = {};
    try { obsVinc = JSON.parse(boletaDup.observaciones || '{}'); } catch (e) { /**/ }
    obsVinc.alquiler_cuota_id = cuota.id;
    await sb('PATCH', 'boletas', { observaciones: JSON.stringify(obsVinc) }, `?id=eq.${boletaDup.id}`);
    await sb('PATCH', 'alquiler_documentos', { boleta_id: boletaDup.id }, `?id=eq.${docFact.id}`);
    return;
  }

  // Crear boleta nueva
  const r = await sb('POST', 'boletas', boletaData);
  if (!r || !r[0]) return;
  await sb('PATCH', 'alquiler_documentos', { boleta_id: r[0].id }, `?id=eq.${docFact.id}`);
}

// Crea o actualiza la fila en retenciones (practicadas) para la retención de esta cuota.
async function _alqSincronizarRetencion(cuota, contrato, docs) {
  if (contrato.sentido !== 'paga') return;
  const docRet = docs.find(d => d.tipo === 'retencion');
  if (!docRet || !cuota.retencion) return;

  // parte: buscar por contrato.parte_id
  const parte = _alqPartes ? _alqPartes.find(p => p.id === contrato.parte_id) : null;

  // Anti-duplicado: si el doc no tiene retencion_id, buscar por alquiler_cuota_id
  let retId = docRet.retencion_id || null;
  if (!retId) {
    const existentes = await sb('GET', 'retenciones', '', `?alquiler_cuota_id=eq.${cuota.id}&sentido=eq.practicada`) || [];
    if (existentes.length) {
      retId = existentes[0].id;
      await sb('PATCH', 'alquiler_documentos', { retencion_id: retId }, `?id=eq.${docRet.id}`);
    }
  }

  const retData = {
    fecha:            docRet.fecha || cuota.mes,
    tipo:             'Ganancias',
    origen:           'alquiler',
    monto:            cuota.retencion,
    comprobante:      docRet.numero || null,
    observaciones:    `Cuota ${cuota.numero} – ${contrato.nombre}`,
    sentido:          'practicada',
    contraparte:      parte ? parte.nombre : contrato.entidad,
    cuit_contraparte: parte ? parte.cuit   : null,
    archivo_url:      docRet.archivo_url   || null,
    alquiler_cuota_id: cuota.id,
  };

  if (retId) {
    await sb('PATCH', 'retenciones', retData, `?id=eq.${retId}`);
  } else {
    const r = await sb('POST', 'retenciones', retData);
    if (!r || !r[0]) return;
    await sb('PATCH', 'alquiler_documentos', { retencion_id: r[0].id }, `?id=eq.${docRet.id}`);
  }
}

// Elimina la fila de retenciones asociada al doc dado (con confirm).
async function _alqBorrarRetencionVinculada(doc) {
  const retId = doc.retencion_id;
  if (!retId) return;
  if (!confirm('¿Eliminar también la retención practicada registrada en Retenciones?')) return;
  await sb('DELETE', 'retenciones', '', `?id=eq.${retId}`);
}

// Desvincula boleta del doc factura y ofrece eliminarla.
async function _alqDesvincularBoleta(doc) {
  if (!doc || !doc.boleta_id) return;
  const boletaId = doc.boleta_id;
  // Desvincular primero
  await sb('PATCH', 'alquiler_documentos', { boleta_id: null }, `?id=eq.${doc.id}`);
  if (confirm('¿Eliminar también la boleta de Facturas vinculada a esta cuota?')) {
    await sb('DELETE', 'boletas', '', `?id=eq.${boletaId}`);
  }
}

// ── D3.2: Bloque "Retenciones practicadas" en sección Retenciones ─────────────
async function alqRenderRetPracticadas() {
  const bloque = document.getElementById('ret-practicadas-bloque');
  if (!bloque) return;
  bloque.innerHTML = '<div style="padding:12px 0 4px;color:var(--texto-suave);font-size:12px">Cargando retenciones practicadas…</div>';

  const hoy      = new Date();
  const campAct  = campania(`${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-01`);

  // Solo retenciones practicadas (alquileres) — sentido='practicada'
  const retenciones = await sb('GET', 'retenciones', '', '?sentido=eq.practicada&order=fecha.desc') || [];
  if (!retenciones.length) {
    bloque.innerHTML = '';
    return;
  }

  // Campañas disponibles: inferir desde alquiler_cuota_id → cuota.mes
  const cuotaIds = [...new Set(retenciones.filter(r => r.alquiler_cuota_id).map(r => r.alquiler_cuota_id))];
  let cuotasMap = {};
  if (cuotaIds.length) {
    const cuotas = await sb('GET', 'alquiler_cuotas', '', `?id=in.(${cuotaIds.join(',')})`) || [];
    cuotas.forEach(q => { cuotasMap[q.id] = q; });
  }

  const campDe = r => {
    const q = r.alquiler_cuota_id ? cuotasMap[r.alquiler_cuota_id] : null;
    return q ? campania(q.mes) : '—';
  };

  const camps = [...new Set(retenciones.map(campDe))].filter(c => c !== '—').sort().reverse();
  const campSel = camps.includes(campAct) ? campAct : (camps[0] || '—');

  _alqRenderRetPracticadasCamp(bloque, retenciones, cuotasMap, camps, campSel);
}

function _alqRenderRetPracticadasCamp(bloque, retenciones, cuotasMap, camps, campSel) {
  const campDe = r => {
    const q = r.alquiler_cuota_id ? cuotasMap[r.alquiler_cuota_id] : null;
    return q ? campania(q.mes) : '—';
  };

  const filas = retenciones.filter(r => campDe(r) === campSel);
  const total = filas.reduce((s, r) => s + (r.monto || 0), 0);

  const campOptions = camps.map(c =>
    `<option value="${_esc(c)}"${c === campSel ? ' selected' : ''}>${_esc(c)}</option>`
  ).join('');

  const tbodyHtml = filas.length ? filas.map(r => {
    const q = r.alquiler_cuota_id ? cuotasMap[r.alquiler_cuota_id] : null;
    const origenHtml = q
      ? `<a href="#" onclick="alqAbrirFichaDesdeCuota('${_esc(q.id)}');return false" style="color:var(--link)">Cuota ${q.numero} – ${_alqFmtMes(q.mes)}</a>`
      : _esc(r.origen || '—');
    const certHtml = r.archivo_url
      ? `<a href="${_esc(r.archivo_url)}" target="_blank" class="btn-sm">Ver</a>`
      : `<span style="color:var(--rojo);font-size:11px">Falta certificado</span>`;
    return `<tr>
      <td>${r.fecha ? fmtFecha(r.fecha) : '—'}</td>
      <td>${_esc(r.contraparte || '—')}${r.cuit_contraparte ? `<br><span style="font-size:11px;color:var(--texto-suave)">${_esc(r.cuit_contraparte)}</span>` : ''}</td>
      <td>${origenHtml}</td>
      <td>${certHtml}</td>
      <td style="text-align:right;font-weight:600">${fmtPesos(r.monto || 0)}</td>
    </tr>`;
  }).join('') : `<tr><td colspan="5" style="text-align:center;color:var(--texto-suave)">Sin retenciones practicadas en esta campaña</td></tr>`;

  bloque.innerHTML = `
    <div class="card" style="margin-top:4px">
      <div class="card-header" style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
        <h3 style="margin:0">📑 Retenciones practicadas — alquileres</h3>
        <select class="form-control" style="width:120px;font-size:13px" onchange="_alqCambiarCampRetPrac(this.value)">
          ${campOptions}
        </select>
        <span style="font-size:13px;color:var(--texto-suave)">Total ${_esc(campSel)}: <strong>${fmtPesos(total)}</strong></span>
      </div>
      <div class="table-wrap">
        <table class="tabla-base" style="width:100%">
          <thead><tr>
            <th>Fecha</th><th>Sujeto retenido</th><th>Origen</th><th>Certificado</th>
            <th style="text-align:right">Importe</th>
          </tr></thead>
          <tbody>${tbodyHtml}</tbody>
        </table>
      </div>
    </div>`;

  bloque._retData = { retenciones, cuotasMap, camps };
}

function _alqCambiarCampRetPrac(camp) {
  const bloque = document.getElementById('ret-practicadas-bloque');
  if (!bloque || !bloque._retData) return;
  const { retenciones, cuotasMap, camps } = bloque._retData;
  _alqRenderRetPracticadasCamp(bloque, retenciones, cuotasMap, camps, camp);
}

// Abre la ficha de una cuota dado su id (usado desde el bloque de retenciones).
async function alqAbrirFichaDesdeCuota(cuotaId) {
  // Asegurar que alquileres está cargado
  if (!_alqContratos.length) await cargarAlquileres();
  const cuota = await sb('GET', 'alquiler_cuotas', '', `?id=eq.${cuotaId}`) || [];
  if (!cuota[0]) return;
  const contrato = _alqContratos.find(c => c.id === cuota[0].contrato_id);
  if (!contrato) return;
  // Navegar a Alquileres y abrir ficha
  showSection('alquileres', document.querySelector('.nav-item[onclick*="alquileres"]'));
  await alqAbrirFicha(cuotaId);
}

// ── Helpers ────────────────────────────────────────────────────────────────────
const _ALQ_NOMBRES_FALTANTE = {
  indice_mag:      'Índice MAG',
  liq_previa:      'Liquidación previa',
  factura:         'Factura del locador',
  factura_emitida: 'Factura emitida',
  retencion:       'Certificado de retención',
  liq_final:       'Liquidación final',
  comprobante:     'Comprobante de pago',
};
function _alqNombreFaltante(key, contrato) {
  if (key === 'indice_mag' && unidadesContrato(contrato).producto === 'soja') return 'Índice soja';
  return _ALQ_NOMBRES_FALTANTE[key] || key;
}
// Claves sin traducir, como siempre; en soja no se muestra "indice_mag".
function _alqListaFaltantes(contrato, f) {
  const soja = unidadesContrato(contrato).producto === 'soja';
  return f.map(k => soja && k === 'indice_mag' ? 'indice_soja' : k).join(', ');
}

// ── Descuentos y ajustes de la cuota ──────────────────────────────────────────
function _alqBloqueAjustes() {
  const { cuota, ajustes, indiceObj } = _alqFicha;
  const idx = cuota.indice != null ? cuota.indice : (indiceObj ? indiceObj.promedio : null);
  const total = cuota.total != null ? cuota.total : (idx != null ? totalCuota(cuota.kg, idx) : null);
  const s = sumaAjustes(ajustes);
  const filas = (ajustes || []).map(a => `
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:13px;padding:6px 0;border-bottom:1px solid var(--gris-borde)">
      <span style="flex:1;min-width:160px">${_esc(a.concepto)}
        <span style="font-size:11px;color:var(--texto-suave)">· ${a.tipo === 'ajuste_favor' ? 'Ajuste a favor' : 'Descuento'}${a.fecha ? ' · ' + fmtFecha(a.fecha) : ''}${a.observaciones ? ' · ' + _esc(a.observaciones) : ''}</span></span>
      <strong>${a.tipo === 'ajuste_favor' ? '+' : '−'} ${fmtPesos(a.monto)}</strong>
      ${a.comprobante_url ? `<a href="${_esc(a.comprobante_url)}" target="_blank" class="btn-sm">Ver</a>` : ''}
      <button class="btn-sm btn-danger" onclick="alqBorrarAjuste('${a.id}')">Borrar</button>
    </div>`).join('');
  const cadena = total == null ? '' : `
    <div style="font-size:13px;margin-top:10px">Total ${fmtPesos(total)} − Retención ${fmtPesos(cuota.retencion || 0)} − Descuentos ${fmtPesos(s.descuentos)} + Ajustes ${fmtPesos(s.ajustesFavor)} = <strong>Neto ${fmtPesos(_alqNeto(total, cuota.retencion))}</strong></div>`;
  return `
  <div class="card" style="padding:16px 20px;margin-bottom:16px">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
      <h4 style="margin:0;font-size:13px">Descuentos y ajustes</h4>
      <button class="btn-sm" onclick="alqNuevoAjuste()">+ Agregar</button>
    </div>
    ${filas || '<div style="font-size:12px;color:var(--texto-suave);margin-top:8px">Sin descuentos ni ajustes.</div>'}
    ${cadena}
  </div>`;
}

function alqNuevoAjuste() {
  const html = `
  <div id="alq-modal-aj" class="modal-overlay" onclick="if(event.target===this)alqCerrarModalAjuste()">
    <div class="modal-box" style="max-width:420px;max-height:90vh;overflow-y:auto">
      <div class="modal-header">
        <h3>Descuento o ajuste</h3>
        <button class="modal-close" onclick="alqCerrarModalAjuste()">✕</button>
      </div>
      <div style="padding:16px;display:flex;flex-direction:column;gap:10px">
        <div class="form-row"><label>Tipo *</label>
          <select id="alqa-tipo" style="width:100%">
            <option value="descuento">Descuento (resta)</option>
            <option value="ajuste_favor">Ajuste a favor (suma)</option>
          </select></div>
        <div class="form-row"><label>Concepto *</label>
          <input id="alqa-concepto" list="alqa-sugerencias" style="width:100%">
          <datalist id="alqa-sugerencias"><option value="Impuesto inmobiliario rural"></option></datalist></div>
        <div class="form-row"><label>Monto *</label><input id="alqa-monto" type="number" step="0.01" min="0" style="width:100%"></div>
        <div class="form-row"><label>Fecha</label><input id="alqa-fecha" type="date" style="width:100%"></div>
        <div class="form-row"><label>Comprobante (opcional)</label><input id="alqa-file" type="file" accept="image/*,.pdf"></div>
        <div class="form-row"><label>Observaciones</label><input id="alqa-obs" style="width:100%"></div>
        <div style="display:flex;justify-content:flex-end;gap:8px">
          <button class="btn-secondary" onclick="alqCerrarModalAjuste()">Cancelar</button>
          <button id="alqa-guardar" class="btn-primary" onclick="alqGuardarAjuste()">Guardar</button>
        </div>
      </div>
    </div>
  </div>`;
  document.body.insertAdjacentHTML('beforeend', html);
}

function alqCerrarModalAjuste() {
  const m = document.getElementById('alq-modal-aj');
  if (m) m.remove();
}

async function alqGuardarAjuste() {
  const { contrato, cuota } = _alqFicha;
  const concepto = document.getElementById('alqa-concepto').value.trim();
  const monto = parseFloat(document.getElementById('alqa-monto').value);
  if (!concepto || !(monto > 0)) return toast('Completá concepto y monto', 'var(--rojo)');

  const btn = document.getElementById('alqa-guardar');
  btn.disabled = true;
  let comprobante_url = null;
  const file = document.getElementById('alqa-file').files[0];
  if (file) {
    comprobante_url = await subirArchivo(file, `alquileres/${contrato.id}/${cuota.id}`);
    if (!comprobante_url) { btn.disabled = false; return toast('Error al subir el archivo', 'var(--rojo)'); }
  }
  const r = await sb('POST', 'alquiler_ajustes', {
    cuota_id: cuota.id,
    tipo: document.getElementById('alqa-tipo').value,
    concepto,
    monto,
    fecha: document.getElementById('alqa-fecha').value || null,
    comprobante_url,
    observaciones: document.getElementById('alqa-obs').value.trim() || null,
    creado_por: USUARIO?.usuario || null,
  });
  if (!r || !r[0]) { btn.disabled = false; return toast('Error al guardar', 'var(--rojo)'); }
  alqCerrarModalAjuste();
  await _alqTrasCambioAjustes();
  toast('Guardado');
}

async function alqBorrarAjuste(id) {
  if (!confirm('¿Borrar este descuento o ajuste?')) return;
  const ok = await sb('DELETE', 'alquiler_ajustes', '', `?id=eq.${id}`);
  if (ok === null) return toast('Error al borrar', 'var(--rojo)');
  await _alqTrasCambioAjustes();
  toast('Borrado');
}

// Recarga los ajustes y, si la cuota ya tiene total, guarda el neto nuevo.
async function _alqTrasCambioAjustes() {
  const cuota = _alqFicha.cuota;
  _alqFicha.ajustes = await sb('GET', 'alquiler_ajustes', '', `?cuota_id=eq.${cuota.id}&order=created_at.asc`) || [];
  if (cuota.total != null) {
    const patch = { neto: _alqNeto(cuota.total, cuota.retencion) };
    Object.assign(patch, await _alqRecalcFechaPago(cuota.id, cuota, patch.neto, null));
    delete patch._sumaCierra;
    const upd = await sb('PATCH', 'alquiler_cuotas', patch, `?id=eq.${cuota.id}`);
    if (!upd) toast('No se pudo actualizar el neto de la cuota', 'var(--rojo)');
    else _alqFicha.cuota = { ...cuota, ...patch };
    await _alqSincronizarBoleta(_alqFicha.cuota, _alqFicha.contrato, _alqFicha.docs);
  }
  _alqRenderFicha();
}

function _alqFmtMes(mesStr) {
  if (!mesStr) return '—';
  const meses = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
  const [año, m] = mesStr.split('-');
  return `${meses[parseInt(m, 10) - 1]} ${año}`;
}

function _esc(s) {
  return (s || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// ══════════════════════════════════════════════════════════════════════════════
// FASE C — PDF de liquidación
// ══════════════════════════════════════════════════════════════════════════════

const _JSPDF_URL  = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
const _PDFLIB_URL = 'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js';

function _alqCargarLib(url) {
  return new Promise((resolve, reject) => {
    if (document.querySelector('script[src="' + url + '"]')) { resolve(); return; }
    const s = document.createElement('script');
    s.src = url;
    s.onload  = resolve;
    s.onerror = () => reject(new Error('No se pudo cargar ' + url));
    document.head.appendChild(s);
  });
}

async function _alqImgADataUrl(url) {
  const resp = await fetch(url);
  if (!resp.ok) throw new Error('HTTP ' + resp.status);
  const blob = await resp.blob();
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload  = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
}

async function _alqGetImgDims(dataUrl) {
  return new Promise(resolve => {
    const img = new Image();
    img.onload  = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => resolve({ w: 800, h: 600 });
    img.src     = dataUrl;
  });
}

function _alqSlug(s) {
  return (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
}

// ── Entrada: validar, reunir datos y orquestar ─────────────────────────────────
async function alqGenerarLiquidacion(tipoLiq) {
  const { contrato, cuota, docs, indiceObj } = _alqFicha;
  const esPaga = contrato.sentido === 'paga';

  // Validar índice disponible (congelado o en la tabla de índices)
  const _indiceDisp = cuota.indice != null || !!_alqIndiceDe(contrato, cuota.mes_indice);
  if (!_indiceDisp) {
    toast('Cargá primero el índice de ' + _alqFmtMes(cuota.mes_indice), 'var(--rojo)');
    return;
  }

  // Validar FINAL
  if (tipoLiq === 'final') {
    const faltaFact = contrato.requiere_factura !== false
      && !docs.some(d => d.tipo === 'factura' || d.tipo === 'factura_emitida');
    const faltaRet  = contrato.requiere_retencion && !docs.some(d => d.tipo === 'retencion');
    if (faltaFact || faltaRet) {
      const msgs = [];
      if (faltaFact) msgs.push('la factura');
      if (faltaRet)  msgs.push('el certificado de retención');
      toast('Falta cargar ' + msgs.join(' y '), 'var(--rojo)');
      return;
    }
  }

  const tipoDoc = tipoLiq === 'previa' ? 'liq_previa' : 'liq_final';
  const yaExiste = docs.find(d => d.tipo === tipoDoc);
  if (yaExiste && !confirm('¿Reemplazar la liquidación ya generada?')) return;

  const btn = document.getElementById('alq-btn-gen-' + tipoLiq);
  if (btn) { btn.disabled = true; btn.textContent = 'Generando...'; }

  try {
    // Congelar índice/total si aún no estaban (tanto previa como final)
    if (cuota.indice == null) {
      const idx = _alqIndiceDe(contrato, cuota.mes_indice);
      if (!idx) throw new Error('Sin índice para ' + _alqFmtMes(cuota.mes_indice));
      const indice = idx.promedio;
      const total  = totalCuota(cuota.kg, indice);
      const neto   = _alqNeto(total, cuota.retencion);
      await sb('PATCH', 'alquiler_cuotas', { indice, total, neto }, '?id=eq.' + cuota.id);
      _alqFicha.cuota = { ..._alqFicha.cuota, indice, total, neto };
      _alqFicha.indiceObj = idx;
    }
    const cuotaFinal = _alqFicha.cuota;
    if (!(cuotaFinal.total > 0))
      throw new Error('El total de la cuota es cero o no está calculado');

    // Cuotas de la misma campaña
    const todasCuotas = await sb('GET', 'alquiler_cuotas', '', '?contrato_id=eq.' + contrato.id + '&order=numero.asc') || [];
    const campAct = campania(cuotaFinal.mes);
    const cuotasCampania = todasCuotas.filter(c => campania(c.mes) === campAct);

    const docFactura   = tipoLiq === 'final'
      ? (docs.find(d => d.tipo === 'factura') || docs.find(d => d.tipo === 'factura_emitida')) : null;
    const docRetencion = tipoLiq === 'final' ? docs.find(d => d.tipo === 'retencion') : null;

    const hoyObj  = new Date();
    const fechaHoy = hoyObj.getFullYear() + '-'
      + String(hoyObj.getMonth() + 1).padStart(2, '0') + '-'
      + String(hoyObj.getDate()).padStart(2, '0');

    // Captura del índice
    let capturaDataUrl = null, capturaW = 0, capturaH = 0, capturaPdf = false;
    if (indiceObj && indiceObj.captura_url) {
      const ext = (indiceObj.captura_url.split('?')[0].split('.').pop() || '').toLowerCase();
      if (ext === 'pdf') {
        capturaPdf = true;
      } else {
        try {
          capturaDataUrl = await _alqImgADataUrl(indiceObj.captura_url);
          const dims = await _alqGetImgDims(capturaDataUrl);
          capturaW = dims.w; capturaH = dims.h;
        } catch(e) { toast('No se pudo descargar la captura del índice'); }
      }
    }

    const parte = _alqPartes.find(p => p.id === contrato.parte_id);
    const datos = { tipoLiq, contrato, cuota: cuotaFinal, parte, indiceObj,
      docFactura, docRetencion, cuotasCampania, fechaHoy,
      capturaDataUrl, capturaW, capturaH, capturaPdf, ajustes: _alqFicha.ajustes };

    // Cargar jsPDF (siempre)
    await _alqCargarLib(_JSPDF_URL);
    const necesitaPdfLib = capturaPdf || (docRetencion && docRetencion.archivo_url);
    if (necesitaPdfLib) await _alqCargarLib(_PDFLIB_URL);

    // Generar PDF
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    if (unidadesContrato(contrato).producto === 'soja') _alqArmarCuerpoSoja(doc, datos);
    else _alqArmarCuerpo(doc, datos);
    const cuerpoAB = doc.output('arraybuffer');

    let blobFinal;
    if (necesitaPdfLib) {
      blobFinal = await _alqAgregarPaginas(cuerpoAB, datos);
    } else {
      blobFinal = new Blob([cuerpoAB], { type: 'application/pdf' });
    }

    // Subir y registrar
    const slug     = _alqSlug(contrato.nombre);
    const mesStr   = cuotaFinal.mes.slice(0, 7);
    const fileName = 'Liquidacion_' + tipoLiq + '_' + slug + '_' + mesStr + '.pdf';
    const fileObj  = new File([blobFinal], fileName, { type: 'application/pdf' });
    const archivo_url = await subirArchivo(fileObj, 'alquileres/' + contrato.id + '/' + cuotaFinal.id);
    if (!archivo_url) throw new Error('Error al subir el archivo');

    const docData = { cuota_id: cuotaFinal.id, tipo: tipoDoc, archivo_url, nombre: fileName, fecha: fechaHoy, monto: null };
    if (yaExiste) {
      await sb('PATCH', 'alquiler_documentos', docData, '?id=eq.' + yaExiste.id);
    } else {
      const r = await sb('POST', 'alquiler_documentos', docData);
      if (!r || !r[0]) throw new Error('Error al registrar el documento');
    }

    _alqFicha.docs = await sb('GET', 'alquiler_documentos', '', '?cuota_id=eq.' + cuotaFinal.id + '&order=created_at.asc') || [];
    _alqFicha.indiceObj = _alqIndiceDe(_alqFicha.contrato, _alqFicha.cuota.mes_indice);
    _alqRenderFicha();
    const filaLabel = tipoLiq === 'previa'
      ? (contrato.sentido === 'cobra' ? 'Liquidación' : 'Liquidación previa')
      : 'Liquidación final';
    toast('Liquidación guardada en el checklist como “' + filaLabel + '”');

  } catch(e) {
    toast('Error al generar: ' + e.message, 'var(--rojo)');
    if (btn) { btn.disabled = false; btn.textContent = tipoLiq === 'previa' ? 'Generar liquidación previa' : 'Generar liquidación final'; }
  }
}

// ── PDF: agregar páginas adicionales con pdf-lib ───────────────────────────────
async function _alqAgregarPaginas(cuerpoAB, datos) {
  const { PDFDocument } = window.PDFLib;
  const pdfDoc = await PDFDocument.load(cuerpoAB);

  // Captura del índice en PDF
  if (datos.capturaPdf && datos.indiceObj && datos.indiceObj.captura_url) {
    try {
      const r = await fetch(datos.indiceObj.captura_url);
      if (r.ok) {
        const ab  = await r.arrayBuffer();
        const src = await PDFDocument.load(ab);
        const pgs = await pdfDoc.copyPages(src, src.getPageIndices());
        pgs.forEach(p => pdfDoc.addPage(p));
      }
    } catch(e) { toast('No se pudo adjuntar la captura PDF del índice'); }
  }

  // Certificado de retención
  if (datos.docRetencion && datos.docRetencion.archivo_url) {
    const url = datos.docRetencion.archivo_url;
    const ext = (url.split('?')[0].split('.').pop() || '').toLowerCase();
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const ab = await r.arrayBuffer();
      if (ext === 'pdf') {
        const src = await PDFDocument.load(ab);
        const pgs = await pdfDoc.copyPages(src, src.getPageIndices());
        pgs.forEach(p => pdfDoc.addPage(p));
      } else {
        const bytes = new Uint8Array(ab);
        const img   = ext === 'png' ? await pdfDoc.embedPng(bytes) : await pdfDoc.embedJpg(bytes);
        const pg    = pdfDoc.addPage([595.28, 841.89]);
        const sc    = Math.min(540 / img.width, 780 / img.height);
        pg.drawImage(img, {
          x: (595.28 - img.width * sc) / 2,
          y: (841.89 - img.height * sc) / 2,
          width: img.width * sc, height: img.height * sc,
        });
      }
    } catch(e) {
      if (!confirm('No se pudo descargar el certificado (' + e.message + '). ¿Generar igual sin él?'))
        throw new Error('Generación cancelada');
    }
  }

  const bytes = await pdfDoc.save();
  return new Blob([bytes], { type: 'application/pdf' });
}

// ── PDF: helpers de formato ────────────────────────────────────────────────────
const _PDF_M      = 14;
const _PDF_CW     = 182;   // content width (210 - 2*14)
const _PDF_BORDO  = '#5c0a1a';
const _PDF_ROSA   = '#f5e6e9';
const _PDF_GRIS   = '#f4f4f2';
const _PDF_TEXTO  = '#1a1a18';
const _PDF_SUAVE  = '#6b6b65';
const _PDF_BLANCO = '#ffffff';
const _MESES_LARGO = ['Enero','Febrero','Marzo','Abril','Mayo','Junio',
  'Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

// '2026-11-01' → 'noviembre 2026'
function _alqPdfMesLargo(mesStr) {
  const [a, m] = mesStr.split('-');
  return _MESES_LARGO[parseInt(m) - 1].toLowerCase() + ' ' + a;
}
// '2026-11-01' → 'Nov 2026'
function _alqPdfMesCorto(mesStr) {
  const [a, m] = mesStr.split('-');
  return _MESES_LARGO[parseInt(m) - 1].slice(0, 3) + ' ' + a;
}
// '2026-09-01' → '2026/2027'
function _alqPdfCampania(mesStr) {
  const [a, m] = mesStr.split('-');
  const año = parseInt(a), mes = parseInt(m);
  const ini = mes >= 7 ? año : año - 1;
  return ini + '/' + (ini + 1);
}
// 4165.7590 → '4.165,759'; 4373.77 → '4.373,77'
function _alqFmtIndice(n) {
  if (n == null) return '-';
  let raw = n.toFixed(4).replace(/(\.\d{2}[1-9]*)0+$/, '$1');
  const [ent, dec] = raw.split('.');
  return ent.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + dec;
}

function _alqPdfFmtFechaLarga(dStr) {
  // 'YYYY-MM-DD' → '9 de diciembre de 2026'
  const [a, m, d] = dStr.split('-');
  return parseInt(d) + ' de ' + _MESES_LARGO[parseInt(m) - 1].toLowerCase() + ' de ' + a;
}

function _alqPdfFmtDate(dStr) {
  // 'YYYY-MM-DD' → 'DD/MM/YYYY'
  if (!dStr) return '';
  const [a, m, d] = dStr.split('-');
  return d + '/' + m + '/' + a;
}

function _alqUltimoDiaMes(mesStr) {
  // '2026-11-01' → '2026-11-30'
  const [a, m] = mesStr.split('-');
  const ultimo = new Date(parseInt(a), parseInt(m), 0).getDate();
  return a + '-' + m + '-' + String(ultimo).padStart(2, '0');
}

function _alqPdfFoot(doc, tipoLiq, contrato) {
  const y = 297 - _PDF_M;
  doc.setDrawColor(_PDF_BORDO); doc.setLineWidth(0.3);
  doc.line(_PDF_M, y - 5, _PDF_M + _PDF_CW, y - 5);
  doc.setFontSize(7); doc.setFont('Helvetica', 'normal'); doc.setTextColor(_PDF_SUAVE);
  doc.text('Grupo Giraudo · Giraudo SH', _PDF_M, y - 2);
  const labelDer = tipoLiq === 'final'
    ? 'Liquidación final – neto de retenciones'
    : (contrato.sentido === 'cobra' ? 'Liquidación de cobro' : 'Liquidación previa');
  doc.text(labelDer, _PDF_M + _PDF_CW, y - 2, { align: 'right' });
}

// ── PDF: filas de la tabla "Detalle del cálculo" ───────────────────────────────
function _alqPdfFilasDetalle(contrato, cuota, tipoLiq, docFactura, docRetencion) {
  const rows = [];
  rows.push(['Superficie', fmtNum(contrato.hectareas) + ' ha']);

  if (contrato.base === 'anual') {
    const divisor = 12 / (contrato.meses_entre_cuotas || 3);
    const kgAnual = contrato.hectareas * contrato.kg_por_ha;
    rows.push(['Alquiler anual acordado',
      fmtNum(contrato.kg_por_ha) + ' kg de novillo / ha / año']);
    rows.push(['Kilos anuales (' + fmtNum(contrato.hectareas) + ' ha × ' + fmtNum(contrato.kg_por_ha) + ' kg)',
      fmtNum(kgAnual) + ' kg']);
    rows.push(['Kilos de esta cuota (' + fmtNum(kgAnual) + ' kg ÷ ' + divisor + ')',
      fmtNum(cuota.kg) + ' kg de novillo']);
  } else {
    const mult = contrato.meses_entre_cuotas || 1;
    rows.push(['Alquiler mensual acordado',
      fmtNum(contrato.kg_por_ha) + ' kg de novillo / ha / mes']);
    const concepto = mult > 1
      ? 'Kilos de esta cuota (' + fmtNum(contrato.hectareas) + ' ha × ' + fmtNum(contrato.kg_por_ha) + ' kg × ' + mult + ' meses)'
      : 'Kilos de esta cuota (' + fmtNum(contrato.hectareas) + ' ha × ' + fmtNum(contrato.kg_por_ha) + ' kg)';
    rows.push([concepto, fmtNum(cuota.kg) + ' kg de novillo']);
  }

  const mesIdx = _alqPdfMesLargo(cuota.mes_indice);
  rows.push(['Índice novillo arrendamiento – promedio ' + mesIdx + ' (MAG)',
    cuota.indice != null ? '$ ' + _alqFmtIndice(cuota.indice) + ' / kg' : '-']);
  rows.push(['Cuota total: ' + fmtNum(cuota.kg) + ' kg × $ ' + (cuota.indice != null ? _alqFmtIndice(cuota.indice) : '-'),
    cuota.total != null ? fmtPesos(cuota.total) : '-']);

  if (tipoLiq === 'final') {
    if (docFactura) {
      const nro  = docFactura.numero ? 'Factura A ' + docFactura.numero : 'Factura';
      const fDate = docFactura.fecha ? ' del ' + _alqPdfFmtDate(docFactura.fecha) : '';
      const per  = (docFactura.datos && docFactura.datos.periodo)
        ? ' (exenta) – período ' + docFactura.datos.periodo : ' (exenta)';
      rows.push([nro + fDate + per, docFactura.monto != null ? fmtPesos(docFactura.monto) : '-']);
    }
    if (docRetencion) {
      const nroR = docRetencion.numero
        ? 'Retención Impuesto a las Ganancias – Certificado SICORE ' + docRetencion.numero
        : 'Retención Impuesto a las Ganancias';
      rows.push([nroR, cuota.retencion != null ? '– ' + fmtPesos(cuota.retencion) : '-']);
    }
  }
  return rows;
}

// ── PDF: cuerpo para contratos de soja (contenido en bloquesLiquidacionSoja) ──
function _alqArmarCuerpoSoja(doc, datos) {
  const { tipoLiq, contrato, cuota, indiceObj, fechaHoy, capturaDataUrl, capturaW, capturaH, capturaPdf } = datos;
  const M = _PDF_M, CW = _PDF_CW;
  let y = M;
  const asegurar = alto => {
    if (y + alto <= 297 - M - 8) return;
    _alqPdfFoot(doc, tipoLiq, contrato);
    doc.addPage();
    y = M;
  };
  const fuente = (estilo, tam, color) => {
    doc.setFont('Helvetica', estilo); doc.setFontSize(tam); doc.setTextColor(color);
  };

  const BH = 20;
  doc.setFillColor(_PDF_BORDO); doc.rect(M, y, CW, BH, 'F');
  fuente('bold', 14, _PDF_BLANCO); doc.text('GRUPO GIRAUDO', M + 5, y + 8);
  fuente('normal', 8, _PDF_BLANCO); doc.text('Pozo del Molle, Córdoba', M + 5, y + 14);
  fuente('bold', 11, _PDF_BLANCO); doc.text('LIQUIDACIÓN DE ALQUILER', M + CW - 5, y + 8, { align: 'right' });
  fuente('normal', 8, _PDF_BLANCO);
  doc.text(_alqPdfFmtFechaLarga(fechaHoy) + ' · ' + (tipoLiq === 'final' ? 'FINAL' : 'PREVIA'), M + CW - 5, y + 14, { align: 'right' });
  y += BH + 6;

  for (const bloque of bloquesLiquidacionSoja(datos)) {
    asegurar(20);
    fuente('bold', 10, _PDF_BORDO); doc.text(bloque.titulo, M, y); y += 2;
    bloque.filas.forEach(([concepto, valor], i) => {
      fuente('normal', 8, _PDF_TEXTO);
      // Sin valor, el texto usa todo el ancho; con valor largo (partes), dos columnas parejas.
      const largo = valor.length > 30;
      const izq = doc.splitTextToSize(concepto, !valor ? CW - 6 : (largo ? 45 : CW * 0.66));
      const der = valor ? doc.splitTextToSize(valor, largo ? CW - 54 : CW * 0.3) : [];
      const alto = Math.max(izq.length, der.length) * 3.6 + 2;
      asegurar(alto);
      doc.setFillColor(i % 2 === 0 ? _PDF_GRIS : _PDF_BLANCO); doc.rect(M, y, CW, alto, 'F');
      doc.text(izq, M + 3, y + 3.9);
      if (der.length) doc.text(der, M + CW - 3, y + 3.9, { align: 'right' });
      y += alto;
    });
    y += 6;
  }

  const esPaga = contrato.sentido !== 'cobra';
  asegurar(22);
  y -= 3;
  doc.setFillColor(_PDF_BORDO); doc.rect(M, y, CW, 10, 'F');
  fuente('bold', 11, _PDF_BLANCO);
  doc.text('NETO A ' + (esPaga ? 'PAGAR' : 'COBRAR'), M + 5, y + 7);
  doc.text(fmtPesos(cuota.neto), M + CW - 5, y + 7, { align: 'right' });
  y += 14;
  fuente('normal', 8, _PDF_SUAVE);
  const letras = doc.splitTextToSize('Son pesos ' + importeEnLetras(cuota.neto || 0) + '.'
    + (tipoLiq === 'final' && cuota.retencion ? ' Se adjunta el certificado de retención.' : ''), CW);
  doc.text(letras, M, y); y += letras.length * 4 + 4;

  // Captura de la cotización
  let imgW = 0, imgH = 0;
  if (capturaDataUrl && capturaW > 0 && capturaH > 0) {
    const sc = Math.min(CW / capturaW, 45 / capturaH);
    imgW = capturaW * sc; imgH = capturaH * sc;
  }
  asegurar(imgH ? imgH + 16 : 26);
  fuente('bold', 10, _PDF_BORDO); doc.text('Respaldo de la cotización', M, y); y += 4;
  if (imgH) {
    try { doc.addImage(capturaDataUrl, M + (CW - imgW) / 2, y, imgW, imgH); }
    catch (e) { fuente('normal', 8, 'red'); doc.text('No se pudo incrustar la imagen', M, y + 5); }
    y += imgH + 4;
  } else {
    fuente('normal', 8, capturaPdf ? _PDF_SUAVE : 'red');
    doc.text(capturaPdf ? 'Ver captura adjunta (página siguiente)' : 'Captura del índice no cargada', M, y + 3);
    y += 8;
    if (!capturaPdf) toast('Liquidación generada sin captura del índice');
  }
  if (indiceObj && indiceObj.fuente) { fuente('normal', 7, _PDF_SUAVE); doc.text('Fuente: ' + indiceObj.fuente, M, y + 2); }

  _alqPdfFoot(doc, tipoLiq, contrato);
}

// ── PDF: cuerpo principal ──────────────────────────────────────────────────────
function _alqArmarCuerpo(doc, datos) {
  const { tipoLiq, contrato, cuota, parte, indiceObj,
    docFactura, docRetencion, cuotasCampania, fechaHoy,
    capturaDataUrl, capturaW, capturaH, capturaPdf } = datos;
  const esPaga = contrato.sentido === 'paga';
  const M = _PDF_M, CW = _PDF_CW;
  const TH = 6; // row height mm
  let y = M;

  function addPageIfNeeded(needed) {
    if (y + needed > 297 - M - 6) {
      _alqPdfFoot(doc, tipoLiq, datos.contrato);
      doc.addPage();
      y = M;
    }
  }

  // ── 1. Encabezado ───────────────────────────────────────────────────────────
  const BH = 22;
  doc.setFillColor(_PDF_BORDO); doc.rect(M, y, CW, BH, 'F');
  doc.setDrawColor('#3d0612'); doc.setLineWidth(0.8);
  doc.line(M, y + BH, M + CW, y + BH);

  doc.setTextColor(_PDF_BLANCO);
  doc.setFont('Helvetica', 'bold'); doc.setFontSize(14);
  doc.text('GRUPO GIRAUDO', M + 5, y + 9);
  doc.setFont('Helvetica', 'normal'); doc.setFontSize(8);
  doc.text('Giraudo SH  ·  Pozo del Molle, Córdoba', M + 5, y + 15);

  doc.setFont('Helvetica', 'bold'); doc.setFontSize(11);
  doc.text('LIQUIDACIÓN DE ALQUILER', M + CW - 5, y + 9, { align: 'right' });
  doc.setFont('Helvetica', 'normal'); doc.setFontSize(8);
  const mesN = parseInt(cuota.mes.split('-')[1]) - 1;
  const mesUp = _MESES_LARGO[mesN].toUpperCase();
  const añoCuota = cuota.mes.split('-')[0];
  doc.text('Cuota N.º ' + cuota.numero + ' · ' + _MESES_LARGO[mesN] + ' ' + añoCuota
    + ' · ' + (tipoLiq === 'final' ? 'FINAL' : 'PREVIA'), M + CW - 5, y + 15, { align: 'right' });
  y += BH + 4;

  // ── 2. Campo/campaña ─────────────────────────────────────────────────────────
  doc.setFont('Helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(_PDF_SUAVE);
  doc.text(contrato.nombre + ' · Campaña ' + _alqPdfCampania(cuota.mes), M + CW, y, { align: 'right' });
  y += 6;

  // ── 3. Caja de partes ────────────────────────────────────────────────────────
  const CAJA_H = 25;
  doc.setFillColor(_PDF_ROSA); doc.rect(M, y, CW, CAJA_H, 'F');
  doc.setFillColor(_PDF_BORDO); doc.rect(M, y, 2.5, CAJA_H, 'F');

  let arrNombre, arrCuit, arradorNombre, arradorCuit;
  if (esPaga) {
    arrNombre      = contrato.entidad;
    arrCuit        = contrato.entidad === 'Francisco J. Giraudo' ? CUIT_FJG : CUIT_GIRAUDO_SH;
    arradorNombre  = parte ? parte.nombre : '-';
    arradorCuit    = parte && parte.cuit ? parte.cuit : null;
  } else {
    arradorNombre  = contrato.entidad;
    arradorCuit    = contrato.entidad === 'Francisco J. Giraudo' ? CUIT_FJG : CUIT_GIRAUDO_SH;
    arrNombre      = parte ? parte.nombre : '-';
    arrCuit        = parte && parte.cuit ? parte.cuit : null;
  }

  const parteX = M + 7, derX = M + CW * 0.55;
  doc.setFontSize(8); doc.setTextColor(_PDF_TEXTO);
  doc.setFont('Helvetica', 'bold'); doc.text('Arrendatario:', parteX, y + 7);
  doc.setFont('Helvetica', 'normal'); doc.text(arrNombre, parteX + 27, y + 7);
  if (arrCuit) { doc.setFontSize(7); doc.setTextColor(_PDF_SUAVE); doc.text('CUIT ' + arrCuit, parteX + 27, y + 11.5); doc.setFontSize(8); doc.setTextColor(_PDF_TEXTO); }
  doc.setFont('Helvetica', 'bold'); doc.text('Arrendador:', parteX, y + 18);
  doc.setFont('Helvetica', 'normal'); doc.text(arradorNombre, parteX + 27, y + 18);
  if (arradorCuit) { doc.setFontSize(7); doc.setTextColor(_PDF_SUAVE); doc.text('CUIT ' + arradorCuit, parteX + 27, y + 22.5); doc.setFontSize(8); doc.setTextColor(_PDF_TEXTO); }

  const nTotal    = contrato.cantidad_cuotas || cuotasCampania.length;
  const mesCapit  = _MESES_LARGO[mesN] + ' ' + añoCuota;
  const mesIdxLbl = 'Promedio de ' + _alqPdfMesLargo(cuota.mes_indice);
  doc.setFont('Helvetica', 'bold'); doc.text('Fecha:', derX, y + 7);
  doc.setFont('Helvetica', 'normal'); doc.text(_alqPdfFmtFechaLarga(fechaHoy), derX + 20, y + 7);
  doc.setFont('Helvetica', 'bold'); doc.text('Cuota:', derX, y + 13);
  doc.setFont('Helvetica', 'normal'); doc.text(mesCapit + ' (' + cuota.numero + ' de ' + nTotal + ')', derX + 20, y + 13);
  doc.setFont('Helvetica', 'bold'); doc.text('Índice:', derX, y + 19);
  doc.setFont('Helvetica', 'normal'); doc.text(mesIdxLbl, derX + 20, y + 19);
  y += CAJA_H + 5;

  // ── 4. Tabla detalle ─────────────────────────────────────────────────────────
  doc.setFont('Helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(_PDF_BORDO);
  doc.text('Detalle del cálculo', M, y); y += 5;
  doc.setFillColor(_PDF_BORDO); doc.rect(M, y, CW, TH, 'F');
  doc.setTextColor(_PDF_BLANCO); doc.setFont('Helvetica', 'bold'); doc.setFontSize(8);
  doc.text('Concepto', M + 3, y + 4.5);
  doc.text('Valor', M + CW - 3, y + 4.5, { align: 'right' });
  y += TH;

  const filas = _alqPdfFilasDetalle(contrato, cuota, tipoLiq, docFactura, docRetencion);
  for (let i = 0; i < filas.length; i++) {
    const bg = i % 2 === 0 ? _PDF_BLANCO : _PDF_GRIS;
    doc.setFillColor(bg); doc.rect(M, y, CW, TH, 'F');
    doc.setTextColor(_PDF_TEXTO); doc.setFont('Helvetica', 'normal'); doc.setFontSize(8);
    // Texto largo: cortar si no entra
    const concepto = filas[i][0];
    const valor    = filas[i][1];
    const maxW = CW * 0.65;
    const lineas = doc.splitTextToSize(concepto, maxW);
    const h = Math.max(TH, lineas.length * 4 + 2);
    if (lineas.length > 1) {
      doc.setFillColor(bg); doc.rect(M, y, CW, h, 'F');
    }
    doc.text(lineas, M + 3, y + 4.5);
    doc.text(valor,  M + CW - 3, y + 4.5, { align: 'right' });
    y += h;
  }
  y += 2;

  // ── 5. Barra de neto ─────────────────────────────────────────────────────────
  addPageIfNeeded(20);
  const netoValor = tipoLiq === 'final' ? cuota.neto : cuota.total;
  const verbo     = esPaga ? (tipoLiq === 'final' ? 'PAGAR' : 'LIQUIDAR') : 'COBRAR';
  const netoLabel = (tipoLiq === 'final' ? 'NETO A ' : 'TOTAL A ') + verbo
    + ' – ' + mesUp + ' ' + añoCuota;
  doc.setFillColor(_PDF_BORDO); doc.rect(M, y, CW, 10, 'F');
  doc.setTextColor(_PDF_BLANCO); doc.setFont('Helvetica', 'bold'); doc.setFontSize(11);
  doc.text(netoLabel, M + 5, y + 7);
  doc.text(netoValor != null ? fmtPesos(netoValor) : '-', M + CW - 5, y + 7, { align: 'right' });
  y += 14; // barra mide 10 mm → texto empieza 4 mm debajo del borde inferior

  // ── 6. Importe en letras ──────────────────────────────────────────────────────
  doc.setFont('Helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(_PDF_SUAVE);
  let letras = 'Son pesos ' + importeEnLetras(netoValor || 0);
  if (tipoLiq === 'final' && cuota.retencion) {
    letras += ' (' + fmtPesos(cuota.total) + ' de cuota total – '
      + fmtPesos(cuota.retencion) + ' de retención). Se adjunta el certificado de retención.';
  } else {
    letras += '.';
  }
  const letrasLines = doc.splitTextToSize(letras, CW);
  doc.text(letrasLines, M, y);
  y += letrasLines.length * 4 + 2;

  // ── 7. Respaldo del índice ────────────────────────────────────────────────────
  // Altura real del bloque según tipo de captura
  // imagen: 5(título) + (imgH+4)(marco) + 2×3.5+3=10(fuente) = imgH+19
  // PDF/sin: 5 + 14 + 10 = 29
  const MAX_W = _PDF_CW, MAX_H = 38;
  let _rImgH = MAX_H;
  if (capturaDataUrl && capturaW > 0 && capturaH > 0) {
    const sc = Math.min(MAX_W / capturaW, MAX_H / capturaH);
    _rImgH = capturaH * sc;
  }
  const _altRespaldo = capturaDataUrl ? (5 + _rImgH + 7 + 10) : 29; // +7 = marco(4) + gap(3)
  addPageIfNeeded(_altRespaldo);

  doc.setFont('Helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(_PDF_BORDO);
  doc.text('Respaldo del índice utilizado', M, y); y += 5;

  if (capturaDataUrl) {
    let imgW = MAX_W, imgH = _rImgH;
    if (capturaW > 0 && capturaH > 0) {
      const sc = Math.min(MAX_W / capturaW, MAX_H / capturaH);
      imgW = capturaW * sc; imgH = capturaH * sc;
    }
    const xImg = M + (CW - imgW) / 2;
    doc.setDrawColor('#cccccc'); doc.setLineWidth(0.3);
    doc.rect(M, y, CW, imgH + 4, 'S');
    try { doc.addImage(capturaDataUrl, xImg, y + 2, imgW, imgH); } catch(e) {
      doc.setFont('Helvetica','normal'); doc.setFontSize(8); doc.setTextColor('red');
      doc.text('No se pudo incrustar la imagen', M + CW / 2, y + (imgH / 2), { align: 'center' });
    }
    y += imgH + 7; // 4 (marco) + 3 (gap antes de fuente)
  } else if (capturaPdf) {
    doc.setDrawColor('#cccccc'); doc.setLineWidth(0.3); doc.rect(M, y, CW, 12, 'S');
    doc.setFont('Helvetica','normal'); doc.setFontSize(8); doc.setTextColor(_PDF_SUAVE);
    doc.text('Ver captura adjunta (página siguiente)', M + CW / 2, y + 8, { align: 'center' });
    y += 14;
  } else {
    doc.setDrawColor('#cccccc'); doc.setLineWidth(0.3); doc.rect(M, y, CW, 12, 'S');
    doc.setFont('Helvetica','normal'); doc.setFontSize(8); doc.setTextColor('red');
    doc.text('Captura del índice no cargada', M + CW / 2, y + 8, { align: 'center' });
    y += 14;
    toast('Liquidación generada sin captura del índice');
  }

  if (indiceObj) {
    const primerDia = cuota.mes_indice;
    const ultimoDia = _alqUltimoDiaMes(cuota.mes_indice);
    let fuenteStr;
    if (indiceObj.fuente && indiceObj.fuente.startsWith('MAG')) {
      fuenteStr = 'Fuente: Mercado Agroganadero de Cañuelas (MAG), publicado en elrural.com –'
        + ' Precio promedio índice novillo arrendamiento mensual,'
        + ' período ' + _alqPdfFmtDate(primerDia) + ' al ' + _alqPdfFmtDate(ultimoDia) + '.';
    } else {
      fuenteStr = (indiceObj.fuente ? 'Fuente: ' + indiceObj.fuente + ' – p' : 'P')
        + 'eríodo ' + _alqPdfFmtDate(primerDia) + ' al ' + _alqPdfFmtDate(ultimoDia) + '.';
    }
    const fLines = doc.splitTextToSize(fuenteStr, CW);
    doc.setFont('Helvetica','normal'); doc.setFontSize(7); doc.setTextColor(_PDF_SUAVE);
    doc.text(fLines, M + CW / 2, y, { align: 'center' });
    y += fLines.length * 3.5 + 2;
  }

  // ── 8. Tabla cuotas de la campaña ─────────────────────────────────────────────
  // Altura: 5(título) + TH(encabezado) + n×TH(filas) + nota(si anual)
  const _tieneNota = contrato.base === 'anual' && contrato.cantidad_cuotas > 1;
  const _altTabla = 5 + TH * (cuotasCampania.length + 1) + (_tieneNota ? 13 : 3);
  addPageIfNeeded(_altTabla);
  doc.setFont('Helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(_PDF_BORDO);
  doc.text('Cuotas de la campaña ' + _alqPdfCampania(cuota.mes), M, y); y += 5;

  const COLS = [
    { label: 'Cuota',       pct: 0.11, right: false },
    { label: 'Índice', pct: 0.17, right: false },
    { label: 'Cuota total', pct: 0.20, right: true  },
    { label: 'Retención', pct: 0.17, right: true  },
    { label: 'Neto',        pct: 0.17, right: true  },
    { label: 'Estado',      pct: 0.18, right: false },
  ];
  doc.setFillColor(_PDF_BORDO); doc.rect(M, y, CW, TH, 'F');
  doc.setTextColor(_PDF_BLANCO); doc.setFont('Helvetica', 'bold'); doc.setFontSize(7.5);
  let cx = M;
  for (const col of COLS) {
    const w = CW * col.pct;
    col.right ? doc.text(col.label, cx + w - 2, y + 4.5, { align: 'right' })
              : doc.text(col.label, cx + 2, y + 4.5);
    cx += w;
  }
  y += TH;

  for (let i = 0; i < cuotasCampania.length; i++) {
    const c = cuotasCampania[i];
    const esCuotaActual = c.id === cuota.id;
    const bg = esCuotaActual ? _PDF_ROSA : (i % 2 === 0 ? _PDF_BLANCO : _PDF_GRIS);
    doc.setFillColor(bg); doc.rect(M, y, CW, TH, 'F');
    doc.setFont('Helvetica', esCuotaActual ? 'bold' : 'normal');
    doc.setTextColor(_PDF_TEXTO); doc.setFontSize(7.5);

    const mesC = _alqPdfMesCorto(c.mes);
    const mesI = c.mes_indice ? 'Prom. ' + _alqPdfMesLargo(c.mes_indice).split(' ')[0] : '-';
    const vals = [
      { v: mesC,   right: false },
      { v: mesI,   right: false },
      { v: c.total     != null ? fmtPesos(c.total)     : '-', right: true },
      { v: c.retencion != null ? fmtPesos(c.retencion) : '-', right: true },
      { v: c.neto      != null ? fmtPesos(c.neto)      : '-', right: true },
      { v: esCuotaActual       ? 'Esta liquidación'
          : (c.fecha_pago      ? (esPaga ? 'Pagada' : 'Cobrada')
          : (c.total != null   ? 'Liquidada' : 'Pendiente')), right: false },
    ];
    cx = M;
    for (let j = 0; j < COLS.length; j++) {
      const w = CW * COLS[j].pct;
      vals[j].right ? doc.text(vals[j].v, cx + w - 2, y + 4.5, { align: 'right' })
                    : doc.text(vals[j].v, cx + 2, y + 4.5);
      cx += w;
    }
    y += TH;
  }

  // Texto descriptivo
  if (contrato.base === 'anual' && contrato.cantidad_cuotas > 1) {
    y += 3;
    const indMes = contrato.indice_mes === 'anterior' ? 'del mes anterior' : 'del mismo mes';
    const descTxt = 'Alquiler anual de ' + fmtNum(contrato.kg_por_ha) + ' kg de novillo por hectárea, '
      + 'pagadero en ' + contrato.cantidad_cuotas + ' cuotas de ' + fmtNum(cuota.kg) + ' kg, '
      + 'con el promedio del índice novillo arrendamiento (MAG) ' + indMes + ' al pago. Campaña ' + _alqPdfCampania(cuota.mes) + '.';
    const dLines = doc.splitTextToSize(descTxt, CW);
    doc.setFont('Helvetica','normal'); doc.setFontSize(7); doc.setTextColor(_PDF_SUAVE);
    doc.text(dLines, M, y);
  }

  // Footer de la última página
  _alqPdfFoot(doc, tipoLiq, datos.contrato);
}
