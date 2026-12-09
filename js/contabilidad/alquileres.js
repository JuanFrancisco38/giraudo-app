// ── SECCIÓN ALQUILERES ─────────────────────────────────────────────────────────
// Fase A: contratos, índice MAG, generación de cuotas.

const _ALQ_ENTIDADES = ['Giraudo SH', 'Francisco J. Giraudo'];

let _alqContratos = [];
let _alqIndices   = [];
let _alqPartes    = [];
let _alqTabActiva = 'contratos';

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

// ── Resumen (placeholder fase A) ───────────────────────────────────────────────
async function _alqRenderResumen() {
  const el = document.getElementById('alq-panel-resumen');
  if (!el) return;
  // Mes local sin toISOString para evitar corrimiento de zona horaria
  const hoy = new Date();
  const mesHoy = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-01`;
  const cuotas = await sb('GET', 'alquiler_cuotas', '',
    '?order=mes.asc&mes=gte.' + mesHoy + '&limit=20&select=*,alquiler_contratos(nombre,sentido)');
  if (!cuotas || !cuotas.length) {
    el.innerHTML = '<p style="color:var(--texto-suave);padding:24px">Sin cuotas cargadas todavía. Cargá contratos en la pestaña correspondiente.</p>';
    return;
  }
  el.innerHTML = `
    <div style="padding:4px 0 12px;font-size:13px;color:var(--texto-suave)">Vista completa disponible en la fase D. Próximas cuotas:</div>
    <table class="tabla-base" style="width:100%">
      <thead><tr>
        <th>Contrato</th><th>Sentido</th><th>N°</th><th>Mes</th><th>Campaña</th><th>Kg</th><th>Total</th><th>Estado</th>
      </tr></thead>
      <tbody>
        ${cuotas.map(c => `<tr>
          <td>${_esc(c.alquiler_contratos ? c.alquiler_contratos.nombre : '—')}</td>
          <td><span class="badge-${c.alquiler_contratos && c.alquiler_contratos.sentido === 'paga' ? 'rojo' : 'verde'}">${c.alquiler_contratos ? c.alquiler_contratos.sentido : '—'}</span></td>
          <td>${c.numero}</td>
          <td>${_alqFmtMes(c.mes)}</td>
          <td>${c.campania || '—'}</td>
          <td style="text-align:right">${fmtNum(c.kg)}</td>
          <td style="text-align:right">${c.total != null ? fmtPesos(c.total) : '<span style="color:var(--texto-suave)">sin índice</span>'}</td>
          <td>${c.fecha_pago ? '<span class="badge-verde">Pagada</span>' : (c.total != null ? '<span class="badge-naranja">Pendiente</span>' : '<span class="badge-gris">Sin liquidar</span>')}</td>
        </tr>`).join('')}
      </tbody>
    </table>`;
}

// ── Contratos ─────────────────────────────────────────────────────────────────
function _alqRenderContratos() {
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
        <span>📐 ${fmtNum(c.hectareas)} ha</span>
        <span>⚖️ ${fmtNum(c.kg_por_ha)} kg/ha</span>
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

// ── Ver cuotas de un contrato ──────────────────────────────────────────────────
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
  el.innerHTML = `
    <table class="tabla-base" style="width:100%;font-size:12px">
      <thead><tr><th>N°</th><th>Mes</th><th>Mes índice</th><th>Campaña</th><th>Kg</th><th>Índice</th><th>Total</th><th>Neto</th></tr></thead>
      <tbody>
        ${cuotas.map(c => `<tr>
          <td>${c.numero}</td>
          <td>${_alqFmtMes(c.mes)}</td>
          <td>${_alqFmtMes(c.mes_indice)}</td>
          <td>${c.campania || '—'}</td>
          <td style="text-align:right">${fmtNum(c.kg)}</td>
          <td style="text-align:right">${c.indice != null ? fmtNum(c.indice, 4) : '<span style="color:var(--texto-suave)">—</span>'}</td>
          <td style="text-align:right">${c.total != null ? fmtPesos(c.total) : '—'}</td>
          <td style="text-align:right">${c.neto != null ? fmtPesos(c.neto) : '—'}</td>
        </tr>`).join('')}
      </tbody>
    </table>`;
}

// ── Índice MAG ────────────────────────────────────────────────────────────────
async function _alqRenderIndices() {
  const cont = document.getElementById('alq-tabla-indices');
  if (!cont) return;

  // Cargar cuotas para "Se usa en" y detección de meses sin índice
  const todasCuotas = await sb('GET', 'alquiler_cuotas', '',
    '?select=contrato_id,numero,mes_indice&order=mes_indice.asc') || [];

  // Mes actual local (formato 'YYYY-MM-01') para clasificar meses vencidos vs futuros
  const _hoy = new Date();
  const _mesActual = `${_hoy.getFullYear()}-${String(_hoy.getMonth() + 1).padStart(2, '0')}-01`;

  // Mapear mes_indice → lista de etiquetas "NombreContrato #N"
  const usoPorMes = {};
  for (const cta of todasCuotas) {
    const mi = cta.mes_indice;
    if (!usoPorMes[mi]) usoPorMes[mi] = [];
    const contrato = _alqContratos.find(x => x.id === cta.contrato_id);
    const etiq = contrato ? `${_esc(contrato.nombre)} #${cta.numero}` : `#${cta.numero}`;
    usoPorMes[mi].push(etiq);
  }

  // Meses requeridos que NO tienen índice cargado
  const mesesConIndice = new Set(_alqIndices.map(x => x.mes));
  const mesesSinIndice = [...new Set(todasCuotas.map(c => c.mes_indice))]
    .filter(m => !mesesConIndice.has(m))
    .sort();

  if (!_alqIndices.length && !mesesSinIndice.length) {
    cont.innerHTML = '<div class="empty-state"><div class="icon">📊</div><h3>Sin índices cargados</h3></div>';
    return;
  }

  let html = `
    <table class="tabla-base" style="width:100%">
      <thead><tr><th>Mes</th><th>Promedio $/kg</th><th>Fuente</th><th>Captura</th><th>Se usa en</th><th></th></tr></thead>
      <tbody>`;

  // Primero filas de meses requeridos sin índice
  for (const m of mesesSinIndice) {
    const uso = (usoPorMes[m] || []).join(', ') || '—';
    const vencido = m <= _mesActual;
    if (vencido) {
      html += `<tr style="background:var(--rojo-claro,#fde8e8)">
        <td style="color:var(--rojo);font-weight:600">${_alqFmtMes(m)} <span style="font-size:11px">Sin cargar</span></td>
        <td colspan="3" style="color:var(--rojo);font-size:12px">— índice no cargado —</td>
        <td style="font-size:12px">${uso}</td>
        <td><button class="btn-sm" onclick="alqNuevoIndiceParaMes('${m}')">+ Cargar</button></td>
      </tr>`;
    } else {
      html += `<tr style="color:var(--texto-suave)">
        <td>${_alqFmtMes(m)} <span style="font-size:11px">A cargar a fin de mes</span></td>
        <td colspan="3" style="font-size:12px">—</td>
        <td style="font-size:12px">${uso}</td>
        <td><button class="btn-sm" onclick="alqNuevoIndiceParaMes('${m}')">+ Cargar</button></td>
      </tr>`;
    }
  }

  // Luego los índices cargados
  for (const idx of _alqIndices) {
    const uso = (usoPorMes[idx.mes] || []).join(', ') || '<span style="color:var(--texto-suave)">—</span>';
    html += `<tr>
      <td>${_alqFmtMes(idx.mes)}</td>
      <td style="text-align:right;font-weight:600">${fmtNum(idx.promedio, 4)}</td>
      <td style="font-size:11px;color:var(--texto-suave)">${_esc(idx.fuente || '—')}</td>
      <td>${idx.captura_url
          ? `<a href="${idx.captura_url}" target="_blank" class="btn-sm">Ver</a>`
          : '<span style="color:var(--rojo);font-size:12px">Falta captura</span>'}</td>
      <td style="font-size:12px">${uso}</td>
      <td><button class="btn-sm" onclick="alqEditarIndice('${idx.id}')">✏️</button></td>
    </tr>`;
  }

  html += '</tbody></table>';
  cont.innerHTML = html;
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

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
          <div class="form-row">
            <label>Hectáreas *</label>
            <input id="alqc-has" type="number" step="0.01" value="${c ? c.hectareas : ''}" style="width:100%">
          </div>
          <div class="form-row">
            <label>Kg/ha *</label>
            <input id="alqc-kgha" type="number" step="0.01" value="${c ? c.kg_por_ha : ''}" style="width:100%">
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
    return showToast('Completá los campos obligatorios', 'error');
  }

  // Resolver entidad (puede ser "Otra…" con texto libre)
  const entidadSel = document.getElementById('alqc-entidad').value;
  const entidad = entidadSel === '__otra__'
    ? (document.getElementById('alqc-entidad-otra').value.trim() || '')
    : entidadSel;
  if (!entidad) return showToast('Indicá la entidad', 'error');

  const data = {
    nombre,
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
    if (!r || !r[0]) return showToast('Error al guardar contrato', 'error');
    cid = r[0].id;
    const fallidas = await _alqCrearCuotas(cid, data, 1, data.cantidad_cuotas);
    if (fallidas) showToast(`Contrato creado pero ${fallidas} cuota(s) no se guardaron`, 'error');
    else showToast(`Contrato creado con ${data.cantidad_cuotas} cuotas`, 'ok');
  } else {
    await sb('PATCH', 'alquiler_contratos', data, `?id=eq.${id}`);
    await _alqActualizarCuotas(id, data);
    showToast('Contrato actualizado', 'ok');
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
    showToast(`${congeladas.length} cuota(s) ya liquidadas no se recalcularon`, 'info');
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
  if (fallos) showToast(`${fallos} cuota(s) no se pudieron crear`, 'error');
  else showToast(`${c.cantidad_cuotas} cuotas de renovación creadas`, 'ok');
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
    if (!r || !r[0]) return showToast('Error al crear parte', 'error');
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
    showToast('Parte creada', 'ok');
  });
}

// ── Modal índice MAG ───────────────────────────────────────────────────────────
function alqNuevoIndice() {
  _alqAbrirModalIndice(null, null);
}

// Atajo desde el botón "Cargar" de la fila roja
function alqNuevoIndiceParaMes(mes) {
  _alqAbrirModalIndice(null, mes);
}

function alqEditarIndice(id) {
  const idx = _alqIndices.find(x => x.id === id);
  if (idx) _alqAbrirModalIndice(idx, null);
}

function _alqAbrirModalIndice(idx, preselMes) {
  const mesValor = idx ? idx.mes.slice(0, 7) : (preselMes ? preselMes.slice(0, 7) : '');
  const html = `
  <div id="alq-modal-idx" class="modal-overlay" onclick="if(event.target===this)alqCerrarModalIndice()">
    <div class="modal-box" style="max-width:420px">
      <div class="modal-header">
        <h3>${idx ? 'Editar índice' : 'Nuevo índice MAG'}</h3>
        <button class="modal-close" onclick="alqCerrarModalIndice()">✕</button>
      </div>
      <div style="padding:16px;display:flex;flex-direction:column;gap:10px">
        <div class="form-row">
          <label>Mes *</label>
          <input id="alqi-mes" type="month" value="${mesValor}" style="width:100%">
        </div>
        <div class="form-row">
          <label>Promedio $/kg (4 decimales) *</label>
          <input id="alqi-prom" type="number" step="0.0001" value="${idx ? idx.promedio : ''}" style="width:100%">
        </div>
        <div class="form-row">
          <label>Captura (imagen o PDF)</label>
          <input id="alqi-file" type="file" accept="image/*,.pdf">
          ${idx && idx.captura_url ? `<div style="margin-top:4px;font-size:12px"><a href="${idx.captura_url}" target="_blank">Ver captura actual</a></div>` : ''}
        </div>
        <div class="form-row">
          <label>Fuente</label>
          <input id="alqi-fuente" value="${idx ? _esc(idx.fuente || '') : 'MAG (Cañuelas) · elrural.com'}" style="width:100%">
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px;padding-top:8px">
          <button class="btn-secondary" onclick="alqCerrarModalIndice()">Cancelar</button>
          <button class="btn-primary" onclick="alqGuardarIndice('${idx ? idx.id : ''}')">Guardar</button>
        </div>
      </div>
    </div>
  </div>`;
  document.body.insertAdjacentHTML('beforeend', html);
}

function alqCerrarModalIndice() {
  const m = document.getElementById('alq-modal-idx');
  if (m) m.remove();
}

async function alqGuardarIndice(id) {
  const mesVal  = document.getElementById('alqi-mes').value;
  const promVal = document.getElementById('alqi-prom').value;
  if (!mesVal || !promVal) return showToast('Completá mes y promedio', 'error');

  const promedio = parseFloat(promVal);
  if (isNaN(promedio) || promedio <= 0) return showToast('Promedio inválido', 'error');

  const mes = mesVal + '-01';

  // Subir archivo si hay
  let captura_url = id ? (_alqIndices.find(x => x.id === id) || {}).captura_url || null : null;
  const fileEl = document.getElementById('alqi-file');
  if (fileEl && fileEl.files[0]) {
    captura_url = await subirArchivo(fileEl.files[0]);
    if (!captura_url) return showToast('Error al subir archivo', 'error');
  }

  const data = {
    mes,
    promedio,
    captura_url,
    fuente: document.getElementById('alqi-fuente').value.trim() || null
  };

  if (!id) {
    const dup = _alqIndices.find(x => x.mes === mes);
    if (dup) {
      return showToast(`Ya existe un índice para ${_alqFmtMes(mes)}. Usá el lápiz para editarlo.`, 'error');
    }
    const r = await sb('POST', 'alquiler_indices', data);
    if (!r || !r[0]) return showToast('Error al guardar índice', 'error');
    showToast('Índice guardado', 'ok');
  } else {
    await sb('PATCH', 'alquiler_indices', data, `?id=eq.${id}`);
    showToast('Índice actualizado', 'ok');
  }

  alqCerrarModalIndice();
  await _alqCargarIndices();
  _alqRenderIndices();
}

// ── Helpers ────────────────────────────────────────────────────────────────────
function _alqFmtMes(mesStr) {
  if (!mesStr) return '—';
  const meses = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
  const [año, m] = mesStr.split('-');
  return `${meses[parseInt(m, 10) - 1]} ${año}`;
}

function _esc(s) {
  return (s || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
