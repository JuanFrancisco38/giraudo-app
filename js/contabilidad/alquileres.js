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
      <thead><tr><th>N°</th><th>Mes</th><th>Mes índice</th><th>Campaña</th><th style="text-align:right">Kg</th><th style="text-align:right">Índice</th><th style="text-align:right">Total</th><th style="text-align:right">Neto</th><th></th></tr></thead>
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
          <td><button class="btn-sm btn-outline" onclick="alqAbrirFicha('${c.id}')">Abrir ficha</button></td>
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
    const vencido = m < _mesActual;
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
    return toast('Completá los campos obligatorios', 'var(--rojo)');
  }

  // Resolver entidad (puede ser "Otra…" con texto libre)
  const entidadSel = document.getElementById('alqc-entidad').value;
  const entidad = entidadSel === '__otra__'
    ? (document.getElementById('alqc-entidad-otra').value.trim() || '')
    : entidadSel;
  if (!entidad) return toast('Indicá la entidad', 'var(--rojo)');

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
    if (!r || !r[0]) return toast('Error al guardar contrato', 'var(--rojo)');
    cid = r[0].id;
    const fallidas = await _alqCrearCuotas(cid, data, 1, data.cantidad_cuotas);
    if (fallidas) toast(`Contrato creado pero ${fallidas} cuota(s) no se guardaron`, 'var(--rojo)');
    else toast(`Contrato creado con ${data.cantidad_cuotas} cuotas`);
  } else {
    await sb('PATCH', 'alquiler_contratos', data, `?id=eq.${id}`);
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
  if (!mesVal || !promVal) return toast('Completá mes y promedio', 'var(--rojo)');

  const promedio = parseFloat(promVal);
  if (isNaN(promedio) || promedio <= 0) return toast('Promedio inválido', 'var(--rojo)');

  const mes = mesVal + '-01';

  // Subir archivo si hay
  let captura_url = id ? (_alqIndices.find(x => x.id === id) || {}).captura_url || null : null;
  const fileEl = document.getElementById('alqi-file');
  if (fileEl && fileEl.files[0]) {
    captura_url = await subirArchivo(fileEl.files[0]);
    if (!captura_url) return toast('Error al subir archivo', 'var(--rojo)');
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
      return toast(`Ya existe un índice para ${_alqFmtMes(mes)}. Usá el lápiz para editarlo.`, 'var(--rojo)');
    }
    const r = await sb('POST', 'alquiler_indices', data);
    if (!r || !r[0]) return toast('Error al guardar índice', 'var(--rojo)');
    toast('Índice guardado');
  } else {
    await sb('PATCH', 'alquiler_indices', data, `?id=eq.${id}`);
    toast('Índice actualizado');
  }

  alqCerrarModalIndice();
  await _alqCargarIndices();
  _alqRenderIndices();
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
  const indiceObj = _alqIndices.find(x => x.mes === cuota.mes_indice) || null;

  _alqFicha = { contrato, cuota, docs, indiceObj };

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
  } else {
    document.getElementById('alq-panel-contratos').style.display = '';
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
  <div style="margin-bottom:16px">
    <button class="btn-sm" onclick="alqVolverDesFicha()">← Volver</button>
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
        <div style="font-size:11px;color:var(--texto-suave)">Kg</div>
        <div style="font-size:18px;font-weight:700">${fmtNum(cuota.kg)}</div>
      </div>
      <div style="text-align:center">
        <div style="font-size:11px;color:var(--texto-suave)">Índice (${_alqFmtMes(cuota.mes_indice)})</div>
        <div style="font-size:18px;font-weight:700">${cuota.indice != null ? fmtNum(cuota.indice, 4) : '<span style="color:var(--texto-suave)">—</span>'}</div>
      </div>
      <div style="text-align:center">
        <div style="font-size:11px;color:var(--texto-suave)">Total</div>
        <div style="font-size:18px;font-weight:700">${cuota.total != null ? fmtPesos(cuota.total) : '<span style="color:var(--texto-suave)">—</span>'}</div>
      </div>
      <div style="text-align:center">
        <div style="font-size:11px;color:var(--texto-suave)">Neto</div>
        <div style="font-size:18px;font-weight:700;color:var(--bordo)">${cuota.neto != null ? fmtPesos(cuota.neto) : '<span style="color:var(--texto-suave)">—</span>'}</div>
      </div>
      ${cuota.neto != null && cuota.dolar ? `<div style="text-align:center">
        <div style="font-size:11px;color:var(--texto-suave)">Neto USD</div>
        <div style="font-size:18px;font-weight:700">U$D ${fmtNum(cuota.neto / cuota.dolar, 0)}</div>
      </div>` : ''}
    </div>
  </div>`;

  // Checklist
  html += '<div class="card" style="padding:16px 20px"><h4 style="margin:0 0 12px;font-size:13px">Checklist de documentos</h4>';

  const items = _alqChecklistItems(contrato, cuota, docs, indiceObj);
  for (const item of items) {
    html += _alqChecklistFila(item, contrato, cuota);
  }
  html += '</div>';

  document.getElementById('alq-panel-ficha').innerHTML = html;
}

// Devuelve la lista de ítems del checklist según contrato
function _alqChecklistItems(contrato, cuota, docs, indiceObj) {
  const tiene = tipo => docs.find(d => d.tipo === tipo);
  const esPaga = contrato.sentido === 'paga';
  const items = [];

  // Ítem 1: índice MAG (siempre)
  items.push({
    key: 'indice_mag',
    titulo: `Índice MAG · ${_alqFmtMes(cuota.mes_indice)}`,
    esDoc: false,
    ok: cuota.indice != null,
    detalle: cuota.indice != null
      ? `${fmtNum(cuota.indice, 4)} $/kg · ${indiceObj ? _esc(indiceObj.fuente || '') : ''}`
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
          : `<div style="font-size:12px;color:var(--rojo)">Sin índice cargado · <button class="btn-sm" onclick="alqSwitchTabYVolver('contratos')">Cargar índice de ${_alqFmtMes(cuota.mes_indice)}</button></div>`}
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
    docsHTML += `<div style="font-size:12px;margin-top:4px;display:flex;gap:8px;align-items:center;flex-wrap:wrap">
      <span>${nombre}${nroDoc}${fechaFmt}${montoFmt}</span>
      ${d.archivo_url ? `<a href="${d.archivo_url}" target="_blank" class="btn-sm">Ver</a>
        <a href="${descarga}" target="_blank" class="btn-sm">Descargar</a>` : ''}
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
    const indiceObj = _alqIndices.find(x => x.mes === cuota.mes_indice);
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
    return `
    <div class="form-row"><label>Fecha de pago</label><input id="alqdoc-fecha" type="date" style="width:100%"></div>
    <div class="form-row"><label>Importe pagado</label><input id="alqdoc-monto" type="number" step="0.01" style="width:100%"></div>
    <div class="form-row"><label>Dólar BNA vendedor (referencia)</label><input id="alqdoc-dolar" type="number" step="0.01" value="${_esc(ultimoDolar)}" style="width:100%" placeholder="opcional"></div>`;
  }
  // liq_previa, liq_final
  return `<div class="form-row"><label>Fecha</label><input id="alqdoc-fecha" type="date" style="width:100%"></div>`;
}

function alqCerrarModalDoc() {
  const m = document.getElementById('alq-modal-doc');
  if (m) m.remove();
  _alqDocDatos = {};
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
  if (tipo === 'liq_previa' && cuota.indice == null) {
    const indiceObj = _alqIndices.find(x => x.mes === cuota.mes_indice);
    if (!indiceObj) {
      toast('⚠ No hay índice cargado para este mes. Cargá el índice MAG primero.', 'var(--rojo)');
      return;
    }
  }
  if (tipo === 'retencion' && !monto) {
    toast('⚠ Ingresá el importe retenido.', 'var(--rojo)');
    return;
  }
  if (tipo === 'retencion' && cuota.indice == null) {
    const indiceObj = _alqIndices.find(x => x.mes === cuota.mes_indice);
    if (!indiceObj) {
      toast('⚠ No hay índice cargado para este mes. Cargá primero el índice MAG.', 'var(--rojo)');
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
    const indiceObj = _alqIndices.find(x => x.mes === cuota.mes_indice);
    cuotaPatch.indice = indiceObj.promedio;
    cuotaPatch.total  = totalCuota(cuota.kg, cuotaPatch.indice);
    cuotaPatch.neto   = netoCuota(cuotaPatch.total, cuota.retencion);
  }

  if (tipo === 'retencion' && monto) {
    const indiceObj   = _alqIndices.find(x => x.mes === cuota.mes_indice);
    cuotaPatch.indice = cuota.indice != null ? cuota.indice : indiceObj.promedio;
    cuotaPatch.total  = cuota.total  != null ? cuota.total  : totalCuota(cuota.kg, cuotaPatch.indice);
    cuotaPatch.retencion = monto;
    cuotaPatch.neto   = netoCuota(cuotaPatch.total, monto);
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

  toast('Documento guardado');
  alqCerrarModalDoc();
  _alqFicha.docs = await sb('GET', 'alquiler_documentos', '', `?cuota_id=eq.${qid}&order=created_at.asc`) || [];
  _alqFicha.indiceObj = _alqIndices.find(x => x.mes === _alqFicha.cuota.mes_indice) || null;
  _alqRenderFicha();
}

// Recalcula fecha_pago según suma de comprobantes vs neto.
// Devuelve patch parcial: { fecha_pago } o {} ; agrega _sumaCierra:bool para comprobante.
async function _alqRecalcFechaPago(qid, cuota, netoRef, fechaNuevo) {
  if (netoRef == null) return {};
  const comprobantes = await sb('GET', 'alquiler_documentos', '', `?cuota_id=eq.${qid}&tipo=eq.comprobante`) || [];
  const suma = comprobantes.reduce((s, d) => s + (d.monto || 0), 0);
  const cierra = Math.abs(suma - netoRef) <= 1;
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
      if (cuota.total != null) patch.neto = cuota.total;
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

  toast('Documento borrado');
  _alqFicha.docs = await sb('GET', 'alquiler_documentos', '', `?cuota_id=eq.${qid}&order=created_at.asc`) || [];
  _alqFicha.indiceObj = _alqIndices.find(x => x.mes === _alqFicha.cuota.mes_indice) || null;
  _alqRenderFicha();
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
