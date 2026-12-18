// ── AUTOCOMPLETE ──────────────────────────────────────────────
let _acCache = {};

async function cargarCacheAutocomplete() {
  if (_acCache._cargado) return;
  const rows = await sb('GET', 'trabajos_agricolas', '', '?order=fecha.desc&limit=500') || [];
  const boletas = await sb('GET', 'boletas', '', '?order=fecha.desc&limit=500') || [];
  const uniq = (arr) => [...new Set(arr.filter(Boolean))].sort();
  _acCache.contratista  = uniq(rows.map(r => r.contratista).filter(c => c && c !== 'Propio'));
  _acCache.cultivo      = uniq(rows.map(r => r.cultivo));
  _acCache.cliente      = uniq(rows.map(r => r.cliente));
  _acCache.campo_tercero= uniq(rows.map(r => r.cliente ? r.campo : null));
  _acCache.tarifa       = uniq(rows.filter(r => r.tarifa_cobrada).map(r => String(r.tarifa_cobrada)));
  // insumos: de trabajos + descripciones de boletas agroquímicos/semillas/fertilizantes
  const insTrabajos = rows.map(r => r.descripcion).filter(Boolean);
  const insBoletas  = boletas.filter(b => ['Agroquímicos','Semillas','Fertilizantes'].includes(b.categoria))
    .map(b => { try { return JSON.parse(b.observaciones||'[]'); } catch(e){ return []; } })
    .flat().map(i => i.descripcion_a).filter(Boolean);
  _acCache.insumo = uniq([...insTrabajos, ...insBoletas]);
  _acCache._cargado = true;
}

function mostrarSugerencias(input, lista) {
  cerrarSugerencias();
  const q = input.value.trim().toLowerCase();
  const sugs = q
    ? lista.filter(v => v.toLowerCase().includes(q)).slice(0, 8)
    : lista.slice(0, 8);
  if (!sugs.length) return;
  const rect = input.getBoundingClientRect();
  const div = document.createElement('div');
  div.id = 'ac-dropdown';
  div.style.cssText = `position:fixed;top:${rect.bottom+2}px;left:${rect.left}px;width:${rect.width}px;background:#fff;border:1px solid #ccc;border-radius:6px;box-shadow:0 4px 12px rgba(0,0,0,0.15);z-index:99999;max-height:200px;overflow-y:auto`;
  sugs.forEach(v => {
    const item = document.createElement('div');
    item.textContent = v;
    item.style.cssText = 'padding:7px 12px;font-size:13px;cursor:pointer;border-bottom:1px solid #f0f0f0';
    item.onmousedown = (e) => { e.preventDefault(); input.value = v; input.dispatchEvent(new Event('input')); cerrarSugerencias(); };
    item.onmouseover = () => item.style.background = '#f5f5f5';
    item.onmouseout  = () => item.style.background = '';
    div.appendChild(item);
  });
  document.body.appendChild(div);
}

function cerrarSugerencias() {
  document.getElementById('ac-dropdown')?.remove();
}

function acInput(input, key) {
  mostrarSugerencias(input, _acCache[key] || []);
}

document.addEventListener('click', e => { if (!e.target.closest('#ac-dropdown')) cerrarSugerencias(); });
// ── FIN AUTOCOMPLETE ───────────────────────────────────────────

function filaInsumoModalHTML() {
  return `<div class="insumo-row mtr-insumo-row">
    <div class="mtr-ins-nombre" style="display:flex;flex-direction:column;gap:3px"><label style="font-size:11px;color:#555;font-weight:600">Insumo / Producto</label><input type="text" class="ins-desc" style="border:1px solid #ccc;border-radius:5px;padding:5px 7px;font-size:13px" oninput="acInput(this,'insumo')" onfocus="acInput(this,'insumo')" onblur="cerrarSugerencias()"></div>
    <div style="display:flex;flex-direction:column;gap:3px"><label style="font-size:11px;color:#555;font-weight:600">Dosis</label><input type="text" class="ins-dosis" placeholder="3 lt/ha" style="border:1px solid #ccc;border-radius:5px;padding:5px 7px;font-size:13px" oninput="calcConsumoInsumo(this)"></div>
    <div style="display:flex;flex-direction:column;gap:3px"><label style="font-size:11px;color:#555;font-weight:600">Consumo total</label><input type="text" class="ins-consumo" placeholder="Auto" style="border:1px solid #ccc;border-radius:5px;padding:5px 7px;font-size:13px;background:#f8f8f8" readonly></div>
    <div style="display:flex;flex-direction:column;gap:3px"><label style="font-size:11px;color:#555;font-weight:600">Moneda</label>${mtrSelectorMoneda('onchange="mtrInsumoMonedaCambio(this)" aria-label="Moneda del insumo"').replace('class="mtr-moneda"', 'class="mtr-moneda ins-moneda"')}</div>
    <div class="mtr-importe" style="display:flex;flex-direction:column;gap:3px"><label class="ins-precio-label" style="font-size:11px;color:#555;font-weight:600">$ Unitario</label><input type="number" class="ins-precio" placeholder="0" style="border:1px solid #ccc;border-radius:5px;padding:5px 7px;font-size:13px" oninput="calcTotalInsumo(this)"><div class="mtr-conv"></div></div>
    <div class="mtr-importe" style="display:flex;flex-direction:column;gap:3px"><label class="ins-total-label" style="font-size:11px;color:#555;font-weight:600">$ Total</label><input type="number" class="ins-total" placeholder="0" style="border:1px solid #ccc;border-radius:5px;padding:5px 7px;font-size:13px;background:#f8f8f8" readonly><div class="mtr-conv"></div></div>
    <button type="button" onclick="this.closest('.insumo-row').remove()" style="padding:5px 8px;border:1px solid #ccc;background:#fff;border-radius:5px;cursor:pointer;font-size:14px;color:#999;align-self:flex-end">🗑️</button>
  </div>`;
}

function agregarFilaInsumoModal() {
  document.getElementById('mtr-insumos-list').insertAdjacentHTML('beforeend', filaInsumoModalHTML());
}

function getTotalHectareas() {
  const principal = parseFloat(document.getElementById('mtr-has')?.value) || 0;
  const filas = [...document.querySelectorAll('#mtr-lotes-list .lote-row')];
  const adicionales = filas.reduce((s, f) => s + (parseFloat(f.querySelector('.lot-has').value) || 0), 0);
  return principal + adicionales;
}

// Función pura de reparto proporcional. Exportable y testeable en Node.
function repartirPorHectareas(total, hectareas) {
  if (!total || !hectareas.length) return hectareas.map(() => 0);
  const hasTot = hectareas.reduce((s, h) => s + h, 0);
  if (!hasTot) throw new Error('hectáreas totales son 0');
  let acum = 0;
  return hectareas.map((h, i) => {
    if (i === hectareas.length - 1) return Math.round(total - acum);
    const parte = Math.round(total * h / hasTot);
    acum += parte;
    return parte;
  });
}

// Dispara todos los cálculos que dependen de las hectáreas totales
function mtrRecalcTotales() {
  recalcularTodosInsumos();
  mtrCalcRindeHa();
  mtrOnTarifaChange();
  mtrCalcCobro();
  mtrCalcFactura();
  mtrActualizarLineaReparto();
}

// Línea de reparto bajo Rinde/ha cuando hay varios lotes
function mtrActualizarLineaReparto() {
  const el = document.getElementById('mtr-reparto-info');
  if (!el) return;
  const rendTotal = parseFloat(document.getElementById('mtr-rendimiento')?.value) || 0;
  if (!rendTotal) { el.textContent = ''; return; }

  const principal = parseFloat(document.getElementById('mtr-has')?.value) || 0;
  const adicFils  = [...document.querySelectorAll('#mtr-lotes-list .lote-row')];
  if (!adicFils.length) { el.textContent = ''; return; }

  const hasTot = getTotalHectareas();
  if (!hasTot) { el.textContent = ''; return; }

  // Armar lista: lote principal + adicionales
  const lotesId   = [document.getElementById('mtr-lote-id')?.value, ...adicFils.map(f => f.querySelector('.lot-id')?.value)];
  const hectareas = [principal, ...adicFils.map(f => parseFloat(f.querySelector('.lot-has')?.value) || 0)];
  const repartos  = repartirPorHectareas(rendTotal, hectareas);

  const partes = lotesId.map((lid, i) => {
    const lote = _mtrLotes.find(l => l.id === lid);
    const nombre = lote ? lote.lote : (i === 0 ? 'principal' : `lote ${i+1}`);
    return `${nombre} (${hectareas[i]} ha) ${fmtNum(repartos[i])} kg`;
  }).filter((_, i) => hectareas[i] > 0);

  el.textContent = `Se reparte por ha: ${partes.join(' · ')}`;
}

function recalcularTodosInsumos() {
  document.querySelectorAll('#mtr-insumos-list .insumo-row').forEach(row => {
    const dosisInput = row.querySelector('.ins-dosis');
    if (dosisInput.value) calcConsumoInsumo(dosisInput);
  });
}

function calcConsumoInsumo(input) {
  const row = input.closest('.insumo-row');
  const dosis = parseNumeroDeTexto(input.value) || 0;
  const unidad = (input.value.match(/[a-zA-Z]+/) || [''])[0];
  const has = getTotalHectareas();
  const consumo = dosis && has ? dosis * has : 0;
  row.querySelector('.ins-consumo').value = consumo ? `${consumo} ${unidad}`.trim() : '';
  calcTotalInsumo(row.querySelector('.ins-precio'));
}

function calcTotalInsumo(input) {
  const row = input.closest('.insumo-row');
  const consumoRaw = row.querySelector('.ins-consumo').value;
  const precio = parseFloat(input.value) || 0;
  const cantidad = parseNumeroDeTexto(consumoRaw) || 0;
  const usd = row.querySelector('.ins-moneda').value === 'USD';
  row.querySelector('.ins-total').value = precio && cantidad
    ? (usd ? redondearUsd(precio * cantidad) : Math.round(precio * cantidad)) : '';
  mtrRefrescarConversiones();
}

// Filtro por tipo_labor → usa columna tipo_labor_asociado de la tabla maquinaria

let maquinariaModalCache = [];
let _mtrTipo = null;
let _mtrLotes = [];
let _mtrLoteSeleccionado = null;
let _mtrEsTercero = false;
let _mtrCamposPropiasActivos = [];
let _mtrTodosCampos = [];
let _mtrEditandoId = null; // null = nuevo, string = edición

async function cargarMaquinariaModal() {
  if (typeof maquinas !== 'undefined' && maquinas.length) {
    maquinariaModalCache = maquinas;
    return maquinariaModalCache;
  }
  if (maquinariaModalCache.length) return maquinariaModalCache;
  const rows = await sb('GET', 'maquinaria', null, '?order=categoria,nombre');
  maquinariaModalCache = rows || [];
  return maquinariaModalCache;
}

function normCat(s) {
  return (s || '').toLowerCase()
    .replace(/á/g,'a').replace(/é/g,'e').replace(/í/g,'i').replace(/ó/g,'o').replace(/ú/g,'u').replace(/ñ/g,'n').trim();
}

function actualizarSelectMaquinaria(tipo) {
  const sel = document.getElementById('mtr-herramienta');
  if (!sel) return;
  let filtradas = maquinariaModalCache;
  if (tipo) {
    // Filtrar por tipo_labor_asociado de la columna DB
    const porTipo = maquinariaModalCache.filter(m => m.tipo_labor_asociado === tipo);
    if (porTipo.length) filtradas = porTipo;
    // Si no hay máquinas con ese tipo_labor_asociado → muestra todas (fertilizacion, movimiento_suelos, etc.)
  }

  sel.innerHTML = '<option value="">— Sin especificar —</option>';
  // Agrupar por categoría
  const grupos = {};
  filtradas.forEach(m => {
    const c = m.categoria || 'Otro';
    if (!grupos[c]) grupos[c] = [];
    grupos[c].push(m);
  });
  Object.entries(grupos).forEach(([cat, items]) => {
    const og = document.createElement('optgroup');
    og.label = cat;
    items.forEach(m => {
      const opt = document.createElement('option');
      opt.value = m.id;
      opt.dataset.nombre = m.nombre;
      opt.textContent = m.nombre;
      og.appendChild(opt);
    });
    sel.appendChild(og);
  });
}

function filaLoteModalHTML() {
  const campo = document.getElementById('mtr-campo-txt')?.value || '';
  const lotesFiltrados = campo ? _mtrLotes.filter(l => l.campo === campo) : _mtrLotes;
  const optsLote = '<option value="">— Elegir lote —</option>' +
    lotesFiltrados.map(l => `<option value="${l.id}">${l.lote}${l.hectareas ? ' ('+l.hectareas+' ha)' : ''}</option>`).join('');
  return `<div class="lote-row" style="display:grid;grid-template-columns:1fr 1fr auto;gap:6px;margin-bottom:6px;align-items:flex-end">
    <div style="display:flex;flex-direction:column;gap:3px"><label style="font-size:11px;color:#555;font-weight:600">Lote adicional</label>
      <select class="lot-id" onchange="mtrLoteAdicionalChange(this)" style="border:1px solid #ccc;border-radius:5px;padding:5px 7px;font-size:13px">${optsLote}</select></div>
    <div style="display:flex;flex-direction:column;gap:3px"><label style="font-size:11px;color:#555;font-weight:600">Hectáreas</label><input type="number" class="lot-has" placeholder="Ej: 78" style="border:1px solid #ccc;border-radius:5px;padding:5px 7px;font-size:13px" oninput="mtrRecalcTotales()"></div>
    <button type="button" onclick="this.closest('.lote-row').remove();mtrRecalcTotales()" style="padding:5px 8px;border:1px solid #ccc;background:#fff;border-radius:5px;cursor:pointer;font-size:14px;color:#999;align-self:flex-end">🗑️</button>
  </div>`;
}

function mtrLoteAdicionalChange(sel) {
  const row = sel.closest('.lote-row');
  const lote = _mtrLotes.find(l => l.id === sel.value);
  const hasInput = row.querySelector('.lot-has');
  if (hasInput && !hasInput.value && lote?.hectareas) {
    hasInput.value = lote.hectareas;
  }
  mtrRecalcTotales();
}

function agregarFilaLoteModal() {
  document.getElementById('mtr-lotes-list').insertAdjacentHTML('beforeend', filaLoteModalHTML());
}

let _boletasInsumos = null;
let _rubroActivoPanel = 'Agroquímicos';

async function cargarPanelPreciosInsumos() {
  if (!_boletasInsumos) {
    const rubros = ['Agroquímicos', 'Semillas', 'Fertilizantes'];
    const todas = await sb('GET', 'boletas', '', '?order=fecha.desc') || [];
    _boletasInsumos = todas.filter(b => rubros.includes(b.categoria)).map(b => {
      let obs = {};
      try { obs = JSON.parse(b.observaciones || '[]'); } catch(e) {}
      // observaciones puede ser array de items o un objeto
      const items = Array.isArray(obs) ? obs : (obs.items || [obs]);
      return items.map(it => ({
        descripcion_a: it.descripcion_a || b.concepto || '—',
        costo_unitario: it.costo_unitario ?? null,
        unidad: it.unidad || '',
        moneda: it.moneda_costo || 'ARS',
        campania: it.campania || b.campania || null,
        fecha: b.fecha,
        categoria: b.categoria,
      }));
    }).flat().filter(i => i.descripcion_a && i.descripcion_a !== '—');
    // Poblar select de campañas
    const camps = [...new Set(_boletasInsumos.map(b => b.campania).filter(Boolean))].sort().reverse();
    const sel = document.getElementById('panel-insumos-camp');
    if (sel) camps.forEach(c => sel.insertAdjacentHTML('beforeend', `<option value="${c}">${c}</option>`));
  }
  renderPanelInsumos();
}

function toggleRubroPanel(rubro) {
  _rubroActivoPanel = rubro;
  ['Agroquímicos','Semillas','Fertilizantes'].forEach(r => {
    const ids = {'Agroquímicos':'btn-pi-agro','Semillas':'btn-pi-semi','Fertilizantes':'btn-pi-fert'};
    const btn = document.getElementById(ids[r]);
    if (!btn) return;
    const activo = r === rubro;
    btn.style.background = activo ? '#8B1A2F' : '#fff';
    btn.style.color = activo ? '#fff' : '#555';
    btn.style.border = activo ? '1px solid #8B1A2F' : '1px solid #ccc';
  });
  renderPanelInsumos();
}

function renderPanelInsumos() {
  const lista = document.getElementById('panel-insumos-lista');
  if (!lista) return;
  const q = (document.getElementById('panel-insumos-busca')?.value || '').toLowerCase().trim();
  const camp = document.getElementById('panel-insumos-camp')?.value || '';
  const items = (_boletasInsumos || []).filter(b => {
    if (b.categoria !== _rubroActivoPanel) return false;
    if (camp && b.campania !== camp) return false;
    if (q && !(b.descripcion_a || '').toLowerCase().includes(q)) return false;
    return true;
  });
  if (!items.length) {
    lista.innerHTML = `<div style="padding:20px;text-align:center;color:#aaa;font-size:13px">Sin resultados</div>`;
    return;
  }
  lista.innerHTML = items.map(b => {
    const precioUnit = b.costo_unitario;
    const unidad = b.unidad || '';
    const moneda = b.moneda || 'ARS';
    const campania = b.campania || '—';
    return `<div style="padding:8px 14px;border-bottom:1px solid #f0f0f0;font-size:12px">
      <div style="font-weight:600;color:#222;margin-bottom:2px">${b.descripcion_a}</div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;color:#555">
        <span style="color:#2a6f2a;font-weight:600">${precioUnit != null ? fmtMonto(precioUnit, moneda) + (unidad ? '/' + unidad : '') : '—'}</span>
        <span style="color:#888">📅 ${campania}</span>
        <span style="color:#aaa">${fmtFecha(b.fecha)}</span>
      </div>
    </div>`;
  }).join('');
}

function filtrarPanelInsumos() {
  renderPanelInsumos();
}

const _MTR_TIPO_MAQ = {
  siembra:'Siembra', pulverizacion:'Pulverización', fertilizacion:'Fertilización',
  cosecha:'Cosecha', enrollado:'Henificación', recoleccion_rollos:'Henificación',
  corte:'Henificación', rastrillado:'Labranza', movimiento_suelos:'Labranza', picado:'Labranza'
};

// Mapa tipo_labor → label en tarifas_trabajos
const MTR_TIPO_A_TARIFA_LABEL = {
  siembra:'Siembra', pulverizacion:'Pulverización', fertilizacion:'Fertilización',
  cosecha:'Cosecha', corte:'Corte', rastrillado:'Rastrillo',
  enrollado:'Enrollado', movimiento_suelos:'Labranza', picado:'Picado',
  recoleccion_rollos:'Enrollado'
};

// ── BLOQUE RASTRILLADO ────────────────────────────────────────────────────────
// Devuelve opciones <option> de máquinas con tipo_labor_asociado = 'rastrillado'
function _mtrRastrilloMaqOpts() {
  const rastrillos = maquinariaModalCache.filter(m => m.tipo_labor_asociado === 'rastrillado');
  if (!rastrillos.length) return '<option value="">— Sin especificar —</option>';
  return '<option value="">— Sin especificar —</option>' +
    rastrillos.map(m => `<option value="${m.id}">${m.nombre}</option>`).join('');
}

function _mtrRastrilloMostrar() {
  const wrap = document.getElementById('mtr-wrap-rastrillado');
  if (!wrap) return;
  wrap.style.display = '';
  // Opciones de máquinas (actualiza sin rerender el bloque completo)
  const selMaq = document.getElementById('mtr-rastrillo-maquina');
  if (selMaq && !selMaq.dataset.cargado) {
    selMaq.innerHTML = _mtrRastrilloMaqOpts();
    // Preseleccionar si hay una sola máquina rastrillo
    const rastrillos = maquinariaModalCache.filter(m => m.tipo_labor_asociado === 'rastrillado');
    if (rastrillos.length === 1) selMaq.value = rastrillos[0].id;
    selMaq.dataset.cargado = '1';
  }
  // Preseleccionar operario igual al del enrollado si no fue tocado a mano
  mtrRastrilloSeguirOperario();
}

function mtrRastrilloSeguirOperario() {
  const selOp = document.getElementById('mtr-rastrillo-operario');
  if (!selOp || selOp.dataset.tocado) return;
  const opEnrollado = document.getElementById('mtr-operario-id')?.value || '';
  selOp.value = opEnrollado;
}

// Cuando el operario del enrollado cambia, seguir si el rastrillado no fue tocado
function _mtrEnrolladoOperarioChange() {
  mtrRastrilloSeguirOperario();
  mtrEjecutorChange();
}
// ── FIN BLOQUE RASTRILLADO ────────────────────────────────────────────────────

function mtrSeleccionarTipo(tipo) {
  _mtrTipo = tipo;
  document.querySelectorAll('.mtr-tipo-btn').forEach(b => {
    const sel = b.dataset.tipo === tipo;
    b.style.background  = sel ? '#8B1A2F' : '#fff';
    b.style.color       = sel ? '#fff'    : '#333';
    b.style.borderColor = sel ? '#8B1A2F' : '#ddd';
  });
  document.getElementById('mtr-resto').style.display = '';
  const esRollos  = ['enrollado','recoleccion_rollos'].includes(tipo);
  const esCosecha = tipo === 'cosecha';
  const esInsumos = ['siembra','pulverizacion','fertilizacion'].includes(tipo);
  document.getElementById('mtr-wrap-rollos').style.display     = esRollos  ? '' : 'none';
  document.getElementById('mtr-wrap-rendimiento').style.display = esCosecha ? '' : 'none';
  document.getElementById('mtr-wrap-insumos').style.display     = esInsumos ? '' : 'none';
  if (esInsumos && !document.querySelector('#mtr-insumos-list .insumo-row')) agregarFilaInsumoModal();
  const labelEl = document.getElementById('mtr-tarifa-unidad');
  if (labelEl) labelEl.textContent = esRollos ? 'rollo' : 'ha';

  // Mostrar/ocultar bloque rastrillado (solo enrollado, no recoleccion_rollos)
  const wrapRast = document.getElementById('mtr-wrap-rastrillado');
  if (wrapRast) {
    if (tipo === 'enrollado') _mtrRastrilloMostrar();
    else wrapRast.style.display = 'none';
  }

  // Precargar tarifa unificada desde tarifas_trabajos
  const tarifaHaEl = document.getElementById('mtr-tarifa-ha');
  if (tarifaHaEl && !tarifaHaEl.value) {
    const label = MTR_TIPO_A_TARIFA_LABEL[tipo] || '';
    const fila  = (tarifasTrabajos || []).find(t => t.tipo === label);
    if (fila?.tarifa_ha) {
      tarifaHaEl.dataset.sugerida = fila.tarifa_ha;
      if (_mtrMon('mtr-tarifa-moneda') === 'ARS') tarifaHaEl.value = fila.tarifa_ha;
    }
    mtrOnTarifaChange();
  }

  // Mantener compatibilidad con mtr-tarifa-lts para cálculo de gasoil (lts/ha fijo)
  const tarifaLtsEl = document.getElementById('mtr-tarifa-lts');
  if (tarifaLtsEl && !tarifaLtsEl.value) {
    if (esRollos)          tarifaLtsEl.value = 10;
    else if (tipo === 'corte') tarifaLtsEl.value = 23;
  }

  actualizarSelectMaquinaria(tipo);
  mtrMostrarCobro();
  mtrCalcCobro();
}

const MTR_TIPO_GASOIL   = new Set(['corte','enrollado','recoleccion_rollos','rastrillado','movimiento_suelos','picado']);
const MTR_TIPO_FACTURA  = new Set(['cosecha','siembra','pulverizacion','fertilizacion']);
const MTR_TIPOS_POR_ROLLO = new Set(['enrollado']); // tarifa $/rollo, total = tarifa × rollos

function mtrSetTercero(esTercero) {
  _mtrEsTercero = esTercero;

  // Toggle botones
  document.getElementById('mtr-btn-propio').style.cssText   = esTercero
    ? 'padding:9px 22px;border:2px solid #ddd;border-radius:8px;background:#fff;color:#333;cursor:pointer;font-size:13px;font-weight:600'
    : 'padding:9px 22px;border:2px solid #8B1A2F;border-radius:8px;background:#8B1A2F;color:#fff;cursor:pointer;font-size:13px;font-weight:600';
  document.getElementById('mtr-btn-tercero').style.cssText  = esTercero
    ? 'padding:9px 22px;border:2px solid #8B1A2F;border-radius:8px;background:#8B1A2F;color:#fff;cursor:pointer;font-size:13px;font-weight:600'
    : 'padding:9px 22px;border:2px solid #ddd;border-radius:8px;background:#fff;color:#333;cursor:pointer;font-size:13px;font-weight:600';

  // A terceros el servicio se hace siempre con máquinas propias
  const titulo = document.getElementById('mtr-ejecutor-titulo');
  if (titulo) titulo.textContent = esTercero ? '6. ¿Con qué maquinaria lo hicimos?' : '6. ¿Quién lo ejecuta?';
  const optCont = document.getElementById('mtr-ejecutor-cont-label');
  if (optCont) optCont.style.display = esTercero ? 'none' : 'flex';
  const radioPropio = document.querySelector('input[name="mtr-ejecutor"][value="propio"]');
  if (esTercero && radioPropio) radioPropio.checked = true;
  mtrEjecutorChange();

  // Limpiar campo/lote al cambiar modo
  const campoEl = document.getElementById('mtr-campo-txt');
  if (campoEl) campoEl.value = '';
  const loteEl = document.getElementById('mtr-lote-id');
  if (loteEl) loteEl.innerHTML = '<option value="">— Elegir lote —</option>';
  _mtrLoteSeleccionado = null;

  // Actualizar nota de tarifa
  mtrActualizarNotaTarifa();
  mtrMostrarCobro();
}

function mtrActualizarNotaTarifa() {
  const nota = document.getElementById('mtr-tarifa-nota');
  const label = document.getElementById('mtr-tarifa-ref-label');
  const tarifaLabel = document.getElementById('mtr-tarifa-label');
  if (!nota) return;
  const esPorRollo = MTR_TIPOS_POR_ROLLO.has(_mtrTipo);
  const sym = _mtrMon('mtr-tarifa-moneda') === 'USD' ? 'U$S' : '$';
  if (tarifaLabel) tarifaLabel.textContent = esPorRollo ? `Tarifa (${sym}/rollo)` : `Tarifa (${sym}/ha)`;
  const ejecutor = document.querySelector('input[name="mtr-ejecutor"]:checked')?.value || 'propio';
  if (_mtrEsTercero) {
    nota.textContent = MTR_TIPO_FACTURA.has(_mtrTipo)
      ? (esPorRollo ? 'Alimenta la factura formal ($/rollo × rollos = subtotal).' : 'Alimenta la factura formal ($/ha × has = subtotal).')
      : 'Referencia de cobro en pesos. El cobro real va en gasoil (paso 7).';
    if (label) label.textContent = '';
  } else if (ejecutor === 'contratista') {
    nota.textContent = 'Se vuelca al costo del contratista (editable).';
    if (label) label.textContent = '← costo contratista';
  } else {
    nota.textContent = 'Solo referencia — no genera cobro ni pago.';
    if (label) label.textContent = '(referencia)';
  }
}

function mtrBaseTarifa() {
  return MTR_TIPOS_POR_ROLLO.has(_mtrTipo) ? _mtrNum('mtr-rollos') : getTotalHectareas();
}

// Total en pesos, factura y conversiones (no toca el costo del contratista)
function mtrCalcTarifaTotal() {
  const tarifa = mtrTarifaPesos();
  const base = mtrBaseTarifa();
  const totalEl = document.getElementById('mtr-tarifa-total');
  if (totalEl) totalEl.value = tarifa && base ? Math.round(tarifa * base) : '';
  if (_mtrEsTercero && MTR_TIPO_FACTURA.has(_mtrTipo)) mtrCalcFactura();
  mtrRefrescarConversiones();
}

function mtrOnTarifaChange() {
  // Precarga costo contratista, en la misma moneda que la tarifa
  const tarifa = _mtrNum('mtr-tarifa-ha');
  const base = mtrBaseTarifa();
  const ejecutor = document.querySelector('input[name="mtr-ejecutor"]:checked')?.value;
  if (!_mtrEsTercero && ejecutor === 'contratista' && tarifa && base) {
    const moneda = _mtrMon('mtr-tarifa-moneda');
    const costoEl = document.getElementById('mtr-contratista-costo');
    if (costoEl) {
      costoEl.value = moneda === 'USD' ? redondearUsd(tarifa * base) : Math.round(tarifa * base);
      document.getElementById('mtr-contratista-moneda').value = moneda;
    }
  }
  mtrCalcTarifaTotal();
}

// Al pasar a U$S la tarifa sugerida (en pesos) no se toma como dólares
function mtrTarifaMonedaCambio() {
  const el = document.getElementById('mtr-tarifa-ha');
  const usd = _mtrMon('mtr-tarifa-moneda') === 'USD';
  if (usd && el.dataset.sugerida && el.value === el.dataset.sugerida) el.value = '';
  else if (!usd && !el.value && el.dataset.sugerida) el.value = el.dataset.sugerida;
  mtrActualizarNotaTarifa();
  mtrOnTarifaChange();
}

function mtrMostrarCobro() {
  const usaGasoil  = _mtrEsTercero && _mtrTipo && MTR_TIPO_GASOIL.has(_mtrTipo);
  const usaFactura = _mtrEsTercero && _mtrTipo && MTR_TIPO_FACTURA.has(_mtrTipo);

  const panelGas  = document.getElementById('mtr-panel-cobro');
  const panelFact = document.getElementById('mtr-panel-factura');
  if (panelGas)  panelGas.style.display  = usaGasoil  ? '' : 'none';
  if (panelFact) panelFact.style.display = usaFactura ? '' : 'none';

  mtrActualizarNotaTarifa();
}

function mtrLoteChange() {
  const loteId = document.getElementById('mtr-lote-id')?.value;
  _mtrLoteSeleccionado = _mtrLotes.find(l => l.id === loteId) || null;
  // Auto-fill hectareas
  const hasEl = document.getElementById('mtr-has');
  if (hasEl && !hasEl.value && _mtrLoteSeleccionado?.hectareas) {
    hasEl.value = _mtrLoteSeleccionado.hectareas;
  }
  mtrMostrarCobro();
  mtrRecalcTotales();
}

function mtrCampoChange(campo) {
  const sel = document.getElementById('mtr-lote-id');
  if (!sel) return;
  const filtrados = campo ? _mtrLotes.filter(l => l.campo === campo) : [];
  sel.innerHTML = '<option value="">— Elegir lote —</option>' +
    filtrados.map(l => `<option value="${l.id}">${l.lote}${l.hectareas ? ' — '+l.hectareas+' ha' : ''}</option>`).join('');
  _mtrLoteSeleccionado = null;
  mtrMostrarCobro();
}

function mtrEstabInput(input) {
  const q = input.value.trim().toLowerCase();
  // Modo tercero: busca entre campos con propietario; modo propio: solo propios activos
  const camposTerceros = [...new Set(_mtrLotes.filter(l => l.propietario_id).map(l => l.campo))].sort();
  const baseDefault = _mtrEsTercero ? camposTerceros : _mtrCamposPropiasActivos;
  const base = q ? (_mtrEsTercero ? camposTerceros : _mtrTodosCampos) : baseDefault;
  const matches = q ? base.filter(c => c.toLowerCase().includes(q)) : base;

  cerrarSugerencias();
  const rect = input.getBoundingClientRect();
  const div = document.createElement('div');
  div.id = 'ac-dropdown';
  div.style.cssText = `position:fixed;top:${rect.bottom+2}px;left:${rect.left}px;width:${rect.width}px;background:#fff;border:1px solid #ccc;border-radius:6px;box-shadow:0 4px 12px rgba(0,0,0,.15);z-index:99999;max-height:220px;overflow-y:auto`;

  matches.slice(0, 10).forEach(v => {
    const esPropio = _mtrCamposPropiasActivos.includes(v);
    const item = document.createElement('div');
    item.style.cssText = 'padding:7px 12px;font-size:13px;cursor:pointer;border-bottom:1px solid #f0f0f0';
    item.innerHTML = `${v}${esPropio ? ' <span style="font-size:10px;color:#aaa">· propio</span>' : ''}`;
    item.onmousedown = e => { e.preventDefault(); input.value = v; cerrarSugerencias(); mtrCampoChange(v); };
    item.onmouseover = () => item.style.background = '#f5f5f5';
    item.onmouseout  = () => item.style.background = '';
    div.appendChild(item);
  });

  // "+ Agregar" si no hay coincidencia exacta y hay texto
  const exact = base.some(c => c.toLowerCase() === q);
  if (q && !exact) {
    const addItem = document.createElement('div');
    addItem.textContent = `+ Agregar "${input.value.trim()}" como nuevo cliente`;
    addItem.style.cssText = 'padding:7px 12px;font-size:13px;cursor:pointer;color:#8B1A2F;font-weight:600;border-top:1px solid #eee';
    addItem.onmousedown = e => { e.preventDefault(); mtrAgregarNuevoCliente(input.value.trim()); cerrarSugerencias(); };
    addItem.onmouseover = () => addItem.style.background = '#fff5f5';
    addItem.onmouseout  = () => addItem.style.background = '';
    div.appendChild(addItem);
  }

  if (div.children.length) document.body.appendChild(div);
}

async function mtrAgregarNuevoCliente(nombre) {
  // Crear la parte en la base de datos y luego un lote "General" con esa parte
  const parte = await sb('POST', 'partes', { nombre }, '?select=id');
  if (!parte?.[0]?.id) { toast('Error al crear el cliente', 'var(--rojo)'); return; }
  const parteId = parte[0].id;
  await sb('POST', 'lotes', { campo: nombre, lote: 'General', propietario_id: parteId, activo: true });
  // Recargar lotes y actualizar caché
  const lotes = await sb('GET', 'lotes', '', '?select=id,campo,lote,propietario_id,hectareas,partes(nombre)&order=campo,lote');
  _mtrLotes = lotes || [];
  _mtrTodosCampos = [...new Set(_mtrLotes.map(l => l.campo))].sort();
  document.getElementById('mtr-campo-txt').value = nombre;
  mtrCampoChange(nombre);
  toast(`"${nombre}" agregado como nuevo cliente`);
}

function mtrActualizarCampania() {
  const fecha = document.getElementById('mtr-fecha')?.value;
  if (!fecha) return;
  const d = new Date(fecha), m = d.getMonth()+1, y = d.getFullYear();
  const from = m >= 7 ? y : y-1;
  const camp = `${String(from).slice(2)}/${String(from+1).slice(2)}`;
  const el = document.getElementById('mtr-campania');
  if (el && !el.dataset.editado) el.value = camp;
}

function mtrCalcCobro() {
  const tarifa = parseFloat(document.getElementById('mtr-tarifa-lts')?.value) || 0;
  const esRollos = ['enrollado','recoleccion_rollos'].includes(_mtrTipo);
  const qty = esRollos
    ? parseFloat(document.getElementById('mtr-rollos')?.value) || 0
    : getTotalHectareas();
  const el = document.getElementById('mtr-cobro-lts');
  if (el) el.value = tarifa && qty ? (tarifa * qty).toFixed(1) : '';
  mtrCalcCobroPesos();
}

function mtrCalcCobroPesos() {
  const lts    = parseFloat(document.getElementById('mtr-cobro-lts')?.value)     || 0;
  const precio = parseFloat(document.getElementById('mtr-precio-gasoil')?.value) || 0;
  const el     = document.getElementById('mtr-cobro-pesos');
  if (el) el.value = lts && precio ? Math.round(lts * precio) : '';
}

function mtrCalcFactura() {
  const tarifa   = mtrTarifaPesos();
  const esPorRollo = MTR_TIPOS_POR_ROLLO.has(_mtrTipo);
  const base     = esPorRollo
    ? (parseFloat(document.getElementById('mtr-rollos')?.value) || 0)
    : getTotalHectareas();
  const ivaPct   = parseFloat(document.getElementById('mtr-fact-iva-pct')?.value) || 0;
  const tc       = parseFloat(document.getElementById('mtr-fact-tc')?.value)      || 0;

  const subtotal  = tarifa * base;
  const ivaMonto  = subtotal * ivaPct / 100;
  const total     = subtotal + ivaMonto;
  const totalUsd  = tc > 0 ? total / tc : 0;

  const set = (id, val) => { const e = document.getElementById(id); if (e) e.value = val ? Math.round(val) : ''; };
  set('mtr-fact-subtotal',   subtotal);
  set('mtr-fact-iva-monto',  ivaMonto);
  set('mtr-fact-total',      total);
  const usdEl = document.getElementById('mtr-fact-total-usd');
  if (usdEl) usdEl.value = totalUsd ? totalUsd.toFixed(2) : '';
}

function mtrCalcRindeHa() {
  const total = parseFloat(document.getElementById('mtr-rendimiento')?.value) || 0;
  const has   = getTotalHectareas();
  const el    = document.getElementById('mtr-rinde-ha');
  if (el) el.value = total && has ? fmtNum(Math.round(total / has)) + ' kg/ha' : '';
  mtrActualizarLineaReparto();
}

function mtrEjecutorChange() {
  const val = document.querySelector('input[name="mtr-ejecutor"]:checked')?.value;
  const pp = document.getElementById('mtr-panel-propio');
  const pc = document.getElementById('mtr-panel-contratista');
  if (pp) pp.style.display = val === 'propio'      ? '' : 'none';
  if (pc) pc.style.display = val === 'contratista' ? '' : 'none';
  if (val === 'propio' && _mtrTipo) actualizarSelectMaquinaria(_mtrTipo);
  mtrActualizarNotaTarifa();
  mtrOnTarifaChange(); // recalcula costo contratista si corresponde

  // Adaptar panel interno del bloque rastrillado según ejecutor
  const panProp  = document.getElementById('mtr-rastrillado-panel-propio');
  const panOpera = document.getElementById('mtr-rastrillado-panel-operario');
  const panCont  = document.getElementById('mtr-rastrillado-panel-cont');
  const txtCheck = document.getElementById('mtr-rastrillado-check-txt');
  if (panProp && panOpera && panCont) {
    if (val === 'contratista') {
      panProp.style.display  = 'none';
      panOpera.style.display = 'none';
      panCont.style.display  = '';
      if (txtCheck) txtCheck.textContent = 'También registrar el rastrillado (mismo lote, mismas hectáreas, misma fecha, mismo contratista)';
    } else {
      panProp.style.display  = '';
      panOpera.style.display = '';
      panCont.style.display  = 'none';
      if (txtCheck) txtCheck.textContent = 'También registrar el rastrillado (mismo lote, mismas hectáreas, misma fecha)';
    }
  }
}

function mtrRastrilladoCheckChange() {
  const checked = document.getElementById('mtr-rastrillado-check')?.checked;
  const detalle = document.getElementById('mtr-rastrillado-detalle');
  if (detalle) detalle.style.display = checked ? 'grid' : 'none';
}

function mtrRecalcInsumos() {
  mtrRecalcTotales();
}

async function abrirModalTrabajo() {
  _mtrTipo = null;
  _mtrLoteSeleccionado = null;
  _mtrEsTercero = false;

  const [lotes, empleados, partes] = await Promise.all([
    sb('GET', 'lotes', '', '?select=id,campo,lote,propietario_id,activo,hectareas,partes(nombre)&order=campo,lote'),
    sb('GET', 'empleados', '', '?activo=eq.true&order=nombre'),
    sb('GET', 'partes', '', '?order=nombre'),
    cargarMaquinariaModal(),
  ]);
  _mtrLotes = lotes || [];
  _mtrCamposPropiasActivos = [...new Set(_mtrLotes.filter(l => !l.propietario_id && l.activo !== false).map(l => l.campo))].sort();
  _mtrTodosCampos = [...new Set(_mtrLotes.map(l => l.campo))].sort();

  cargarPanelPreciosInsumos();
  cargarCacheAutocomplete();

  // Opciones maquinaria agrupadas por categoría
  const porCat = {};
  for (const m of maquinariaModalCache) {
    const c = m.categoria || 'Otro';
    if (!porCat[c]) porCat[c] = [];
    porCat[c].push(m);
  }
  const maqOpts = `<option value="">— Sin especificar —</option>` +
    Object.entries(porCat).map(([cat, items]) =>
      `<optgroup label="${cat}">${items.map(m => `<option value="${m.id}">${m.nombre}</option>`).join('')}</optgroup>`
    ).join('');

  const empOpts = (empleados || []).map(e => `<option value="${e.id}">${e.nombre}</option>`).join('');
  const partesOpts = (partes || []).map(p => `<option value="${p.nombre}">`).join('');

  const hoy = new Date().toISOString().split('T')[0];
  const TIPOS = [
    {k:'siembra',label:'🌱 Siembra'},
    {k:'pulverizacion',label:'💧 Pulverización'},
    {k:'fertilizacion',label:'🌿 Fertilización'},
    {k:'cosecha',label:'🌾 Cosecha'},
    {k:'corte',label:'✂️ Corte'},
    {k:'rastrillado',label:'〰️ Rastrillado'},
    {k:'enrollado',label:'🟤 Enrollado'},
    {k:'recoleccion_rollos',label:'📦 Recolección'},
    {k:'picado',label:'⚙️ Picado (silaje)'},
    {k:'movimiento_suelos',label:'🪚 Mov. suelos'},
  ];
  const tipoBtns = TIPOS.map(t =>
    `<button class="mtr-tipo-btn" data-tipo="${t.k}" onclick="mtrSeleccionarTipo('${t.k}')"
      style="padding:10px 6px;border:1.5px solid #ddd;border-radius:8px;background:#fff;cursor:pointer;font-size:12px;font-weight:600;text-align:center;line-height:1.3;transition:all .15s">
      ${t.label}
    </button>`
  ).join('');

  document.getElementById('mtr-form-contenido').innerHTML = `
    <div style="padding:20px 24px 16px;border-bottom:2px solid #8B1A2F;display:flex;justify-content:space-between;align-items:center;position:sticky;top:0;background:#fff;z-index:1">
      <h3 style="margin:0;color:#8B1A2F;font-size:17px">✚ Nuevo trabajo de campo</h3>
      <button onclick="cerrarModalTrabajo()" style="background:none;border:none;font-size:22px;cursor:pointer;color:#666;line-height:1">✕</button>
    </div>
    <div style="padding:20px 24px">
      <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#8B1A2F;letter-spacing:.5px;margin-bottom:10px">1. Tipo de trabajo</div>
      <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin-bottom:22px">${tipoBtns}</div>

      <div id="mtr-resto" style="display:none">
        <div style="margin-bottom:18px">
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#8B1A2F;letter-spacing:.5px;margin-bottom:10px">2. ¿Es un trabajo que se salió a hacer afuera?</div>
          <div style="display:flex;gap:10px">
            <button id="mtr-btn-propio" onclick="mtrSetTercero(false)"
              style="padding:9px 22px;border:2px solid #8B1A2F;border-radius:8px;background:#8B1A2F;color:#fff;cursor:pointer;font-size:13px;font-weight:600">
              No — campo propio
            </button>
            <button id="mtr-btn-tercero" onclick="mtrSetTercero(true)"
              style="padding:9px 22px;border:2px solid #ddd;border-radius:8px;background:#fff;color:#333;cursor:pointer;font-size:13px;font-weight:600">
              Sí — servicio a tercero
            </button>
          </div>
        </div>

        <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#8B1A2F;letter-spacing:.5px;margin-bottom:10px">3. Datos generales</div>
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;margin-bottom:16px">
          <div class="form-group" style="margin:0"><label>Fecha</label>
            <input type="date" id="mtr-fecha" value="${hoy}" oninput="mtrActualizarCampania()"></div>
          <div class="form-group" style="margin:0"><label>Establecimiento</label>
            <input type="text" id="mtr-campo-txt" placeholder="Buscar campo..." autocomplete="off"
              oninput="mtrEstabInput(this)" onfocus="mtrEstabInput(this)" onblur="setTimeout(cerrarSugerencias,150)"
              style="width:100%"></div>
          <div class="form-group" style="margin:0"><label>Hectáreas trabajadas</label>
            <input type="number" id="mtr-has" placeholder="Ej: 78" oninput="mtrRecalcTotales()"></div>
          <div class="form-group" style="margin:0"><label>Lote</label>
            <select id="mtr-lote-id" onchange="mtrLoteChange()" style="width:100%">
              <option value="">— Elegir lote —</option>
            </select></div>
          <div class="form-group" style="margin:0"><label>Cultivo</label>
            <input type="text" id="mtr-cultivo" placeholder="Ej: Soja, Maíz, Alfalfa"></div>
          <div class="form-group" style="margin:0"><label>Campaña</label>
            <input type="text" id="mtr-campania" placeholder="Auto" oninput="this.dataset.editado='1'"></div>
        </div>

        <div style="margin-bottom:14px">
          <div id="mtr-lotes-list"></div>
          <button type="button" onclick="agregarFilaLoteModal()" style="padding:6px 12px;font-size:12px;border:1px dashed #8B1A2F;background:none;color:#8B1A2F;border-radius:6px;cursor:pointer">+ Agregar lote adicional</button>
        </div>

        <div id="mtr-wrap-rollos" style="display:none;margin-bottom:16px">
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#8B1A2F;letter-spacing:.5px;margin-bottom:8px">4. Producción</div>
          <div class="form-group" style="margin:0;max-width:220px"><label>Cantidad de rollos</label>
            <input type="number" id="mtr-rollos" placeholder="Ej: 120" oninput="mtrCalcCobro();mtrOnTarifaChange()"></div>
        </div>

        <div id="mtr-wrap-rendimiento" style="display:none;margin-bottom:16px">
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#8B1A2F;letter-spacing:.5px;margin-bottom:8px">4. Producción cosechada</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;max-width:420px">
            <div class="form-group" style="margin:0"><label>Total cosechado (kg)</label>
              <input type="number" id="mtr-rendimiento" placeholder="Ej: 195000" oninput="mtrCalcRindeHa();mtrActualizarLineaReparto()"></div>
            <div class="form-group" style="margin:0"><label>Rinde/ha (auto)</label>
              <input type="text" id="mtr-rinde-ha" readonly style="background:#f5f5f5" placeholder="—"></div>
          </div>
          <div id="mtr-reparto-info" style="font-size:11px;color:#888;margin-top:5px"></div>
        </div>

        <div id="mtr-wrap-insumos" style="display:none;margin-bottom:16px">
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#8B1A2F;letter-spacing:.5px;margin-bottom:8px">4. Insumos / Productos</div>
          <p style="font-size:12px;color:#888;margin:0 0 8px">Un insumo por fila. El consumo total se calcula solo si cargás la dosis y las hectáreas.</p>
          <div id="mtr-insumos-list"></div>
          <button type="button" onclick="agregarFilaInsumoModal()" style="margin-top:6px;padding:6px 12px;font-size:12px;border:1px dashed #8B1A2F;background:none;color:#8B1A2F;border-radius:6px;cursor:pointer">+ Agregar insumo</button>
        </div>

        <div class="mtr-dolar-row">
          <label for="mtr-dolar">Dólar ($ por U$S)</label>
          <input type="number" id="mtr-dolar" placeholder="0" step="any" value="${_getTCRef() || ''}" oninput="mtrCalcTarifaTotal()">
        </div>

        <div style="margin-bottom:16px">
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#8B1A2F;letter-spacing:.5px;margin-bottom:10px">5. Tarifa</div>
          <div style="display:flex;flex-wrap:wrap;align-items:flex-start;gap:12px;max-width:420px">
            <div class="form-group mtr-importe" style="margin:0;flex:1 1 190px"><label id="mtr-tarifa-label">Tarifa ($/ha)</label>
              <div class="mtr-monto">${mtrSelectorMoneda('id="mtr-tarifa-moneda" onchange="mtrTarifaMonedaCambio()" aria-label="Moneda de la tarifa"')}
              <input type="number" id="mtr-tarifa-ha" placeholder="0" step="any"
                oninput="mtrOnTarifaChange()"></div><div class="mtr-conv"></div></div>
            <div class="form-group" style="margin:0;flex:1 1 130px"><label>Total ($) <span id="mtr-tarifa-ref-label" style="font-size:10px;color:#888;font-weight:400"></span></label>
              <input type="number" id="mtr-tarifa-total" readonly style="background:#f5f5f5;width:100%"></div>
          </div>
          <div id="mtr-tarifa-nota" style="font-size:11px;color:#888;margin-top:5px"></div>
        </div>

        <div id="mtr-wrap-ejecutor" style="margin-bottom:14px">
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#8B1A2F;letter-spacing:.5px;margin-bottom:10px" id="mtr-ejecutor-titulo">6. ¿Quién lo ejecuta?</div>
          <div style="display:flex;gap:20px;margin-bottom:12px">
            <label style="display:flex;align-items:center;gap:6px;cursor:pointer;font-size:13px;font-weight:500">
              <input type="radio" name="mtr-ejecutor" value="propio" checked onchange="mtrEjecutorChange()"> Maquinaria propia
            </label>
            <label id="mtr-ejecutor-cont-label" style="display:flex;align-items:center;gap:6px;cursor:pointer;font-size:13px;font-weight:500">
              <input type="radio" name="mtr-ejecutor" value="contratista" onchange="mtrEjecutorChange()"> Contratista externo
            </label>
          </div>
          <div id="mtr-panel-propio" style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
            <div class="form-group" style="margin:0"><label>Maquinaria</label>
              <select id="mtr-herramienta" style="width:100%">${maqOpts}</select></div>
            <div class="form-group" style="margin:0"><label>Operario</label>
              <select id="mtr-operario-id" style="width:100%" onchange="mtrRastrilloSeguirOperario()"><option value="">— Sin especificar —</option>${empOpts}</select></div>
          </div>
          <div id="mtr-panel-contratista" style="display:none;grid-template-columns:1fr 1fr;gap:10px">
            <div class="form-group" style="margin:0"><label>Contratista</label>
              <input type="text" id="mtr-contratista-nombre" list="mtr-partes-list" placeholder="Nombre" style="width:100%">
              <datalist id="mtr-partes-list">${partesOpts}</datalist></div>
            <div class="form-group mtr-importe" style="margin:0"><label>Costo</label>
              <div class="mtr-monto">${mtrSelectorMoneda('id="mtr-contratista-moneda" onchange="mtrRefrescarConversiones()" aria-label="Moneda del costo"')}
              <input type="number" id="mtr-contratista-costo" placeholder="0" step="any" oninput="mtrRefrescarConversiones()"></div><div class="mtr-conv"></div></div>
          </div>
        </div>

        <div id="mtr-wrap-rastrillado" style="display:none;margin-bottom:14px;background:#f8f4f0;border:1px solid #d4b896;border-radius:8px;padding:12px">
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#7a4a1a;letter-spacing:.5px;margin-bottom:10px">〰️ Rastrillado</div>
          <label id="mtr-rastrillado-check-label" style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:13px;font-weight:500;margin-bottom:10px">
            <input type="checkbox" id="mtr-rastrillado-check" checked onchange="mtrRastrilladoCheckChange()">
            <span id="mtr-rastrillado-check-txt">También registrar el rastrillado (mismo lote, mismas hectáreas, misma fecha)</span>
          </label>
          <div id="mtr-rastrillado-detalle" style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
            <!-- Panel maquinaria propia (se muestra/oculta según ejecutor) -->
            <div id="mtr-rastrillado-panel-propio">
              <div class="form-group" style="margin:0"><label>Rastrillo</label>
                <select id="mtr-rastrillo-maquina" style="width:100%"><option value="">— Sin especificar —</option></select>
              </div>
            </div>
            <div id="mtr-rastrillado-panel-operario">
              <div class="form-group" style="margin:0"><label>Operario rastrillo</label>
                <select id="mtr-rastrillo-operario" style="width:100%" onchange="this.dataset.tocado='1'"><option value="">— Sin especificar —</option>${empOpts}</select>
              </div>
            </div>
            <!-- Panel contratista (oculto por defecto) -->
            <div id="mtr-rastrillado-panel-cont" style="display:none;grid-column:1/-1">
              <span style="font-size:12px;color:#888">El rastrillado se registra con el mismo contratista. El costo del contratista se carga solo en el enrollado.</span>
            </div>
          </div>
        </div>

        <div id="mtr-panel-cobro" style="display:none;background:#eef5ff;border:1px solid #6699cc;border-radius:8px;padding:12px;margin-bottom:14px">
          <div style="font-size:11px;font-weight:700;color:#1a4a80;margin-bottom:8px">7. 💰 Cobro al tercero (en litros de gasoil)</div>
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr 1fr;gap:10px">
            <div class="form-group" style="margin:0"><label>Tarifa (lts/<span id="mtr-tarifa-unidad">ha</span>)</label>
              <input type="number" id="mtr-tarifa-lts" placeholder="0" step="0.1" oninput="mtrCalcCobro()" style="width:100%"></div>
            <div class="form-group" style="margin:0"><label>Total a cobrar (lts)</label>
              <input type="number" id="mtr-cobro-lts" readonly style="background:#f5f5f5;width:100%"></div>
            <div class="form-group" style="margin:0"><label>Precio gasoil ($/lt)</label>
              <input type="number" id="mtr-precio-gasoil" placeholder="0" step="1" oninput="mtrCalcCobroPesos()" style="width:100%"></div>
            <div class="form-group" style="margin:0"><label>Total trabajo ($)</label>
              <input type="number" id="mtr-cobro-pesos" readonly style="background:#f5f5f5;width:100%"></div>
          </div>
          <div style="font-size:11px;color:#555;margin-top:8px">Tarifas estándar: enrollado 10 lts/rollo · corte 23 lts/ha</div>
        </div>

        <div id="mtr-panel-factura" style="display:none;background:#f0fff4;border:1px solid #52c41a;border-radius:8px;padding:12px;margin-bottom:14px">
          <div style="font-size:11px;font-weight:700;color:#237804;margin-bottom:8px">7. 🧾 Factura al tercero</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px">
            <div class="form-group" style="margin:0"><label>Subtotal ($) <span style="font-size:10px;color:#888">(tarifa × has del paso 5)</span></label>
              <input type="number" id="mtr-fact-subtotal" readonly style="background:#f5f5f5;width:100%"></div>
            <div class="form-group" style="margin:0"><label>IVA %</label>
              <input type="number" id="mtr-fact-iva-pct" value="10.5" step="0.5" oninput="mtrCalcFactura()" style="width:100%"></div>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px">
            <div class="form-group" style="margin:0"><label>IVA ($)</label>
              <input type="number" id="mtr-fact-iva-monto" readonly style="background:#f5f5f5;width:100%"></div>
            <div class="form-group" style="margin:0"><label>Total ($)</label>
              <input type="number" id="mtr-fact-total" readonly style="background:#f5f5f5;width:100%"></div>
            <div class="form-group" style="margin:0"><label>Tipo de cambio ($/USD)</label>
              <input type="number" id="mtr-fact-tc" placeholder="0" step="1" oninput="mtrCalcFactura()" style="width:100%"></div>
          </div>
          <div style="display:grid;grid-template-columns:1fr 2fr;gap:10px;margin-top:10px">
            <div class="form-group" style="margin:0"><label>Total (USD)</label>
              <input type="number" id="mtr-fact-total-usd" readonly style="background:#f5f5f5;width:100%"></div>
            <div style="font-size:11px;color:#555;align-self:end;padding-bottom:6px">IVA agro: 10,5% · 21% según cliente</div>
          </div>
        </div>
      </div>
    </div>
    <div style="padding:16px 24px;border-top:1px solid #e0e0e0;display:flex;gap:10px;justify-content:flex-end;position:sticky;bottom:0;background:#fff">
      <button onclick="cerrarModalTrabajo()" style="padding:8px 20px;border:1px solid #ccc;background:#fff;border-radius:7px;cursor:pointer;font-size:14px">Cancelar</button>
      <button onclick="guardarTrabajoModal()" style="padding:8px 22px;background:#8B1A2F;color:#fff;border:none;border-radius:7px;cursor:pointer;font-size:14px;font-weight:600">💾 Guardar</button>
    </div>`;

  document.getElementById('modal-trabajo-overlay').style.display = 'block';
  document.getElementById('modal-trabajo').style.display = 'flex';
  mtrActualizarCampania();
}

function toggleTerceroModal() {} // conservado por compatibilidad

function cerrarModalTrabajo() {
  _mtrEditandoId = null;
  document.getElementById('modal-trabajo-overlay').style.display = 'none';
  document.getElementById('modal-trabajo').style.display = 'none';
}

async function editarTrabajo(id) {
  const t = trabajosTodos.find(x => x.id === id);
  if (!t) return;

  await abrirModalTrabajo();
  _mtrEditandoId = id;

  // Cambiar título y botón guardar
  const h3 = document.querySelector('#mtr-form-contenido h3');
  if (h3) h3.textContent = '✏️ Editar trabajo de campo';
  const btnGuardar = document.querySelector('#mtr-form-contenido button[onclick="guardarTrabajoModal()"]');
  if (btnGuardar) btnGuardar.textContent = '💾 Guardar cambios';

  // 1. Tipo de trabajo (precarga tarifa sugerida; se sobrescribe abajo con el valor guardado)
  if (t.tipo_labor) mtrSeleccionarTipo(t.tipo_labor);

  // Dólar guardado con el trabajo, si algo se cargó en U$S
  const tcGuardado = t.tarifa_tc
    || t.trabajo_contratista?.[0]?.tc_ingreso
    || (t.trabajo_insumos || []).find(i => i.tc_ingreso)?.tc_ingreso;
  if (tcGuardado) document.getElementById('mtr-dolar').value = tcGuardado;

  // Sobrescribir tarifa con el valor guardado en el registro (no el sugerido)
  if (t.tarifa_ha) {
    const tarifaEl = document.getElementById('mtr-tarifa-ha');
    const usd = t.tarifa_moneda === 'USD';
    document.getElementById('mtr-tarifa-moneda').value = usd ? 'USD' : 'ARS';
    if (tarifaEl) { tarifaEl.value = usd ? t.tarifa_ingreso : t.tarifa_ha; mtrOnTarifaChange(); }
  }

  // 2. Propio vs tercero
  const propietario = t.lotes?.partes?.nombre;
  mtrSetTercero(!!propietario);

  // 3. Campos generales
  const setVal = (id, v) => { const el = document.getElementById(id); if (el && v != null) el.value = v; };
  setVal('mtr-fecha',    t.fecha);
  setVal('mtr-cultivo',  t.cultivo);
  setVal('mtr-campania', t.campania);
  if (t.campania) document.getElementById('mtr-campania').dataset.editado = '1';

  // 4. Campo + lote
  const campo = t.lotes?.campo;
  const loteNum = t.lotes?.lote;
  if (campo) {
    setVal('mtr-campo-txt', campo);
    // Filtrar lotes del campo y seleccionar el que corresponde
    const lotesDelCampo = _mtrLotes.filter(l => l.campo === campo);
    const selLote = document.getElementById('mtr-lote-id');
    if (selLote) {
      selLote.innerHTML = '<option value="">— Elegir lote —</option>' +
        lotesDelCampo.map(l => `<option value="${l.id}">${l.lote}${l.hectareas ? ' ('+l.hectareas+' ha)' : ''}</option>`).join('');
      const match = lotesDelCampo.find(l => l.lote === loteNum);
      if (match) {
        selLote.value = match.id;
        _mtrLoteSeleccionado = match;
        setVal('mtr-has', t.hectareas ?? match.hectareas);
      }
    }
  }
  if (t.hectareas) setVal('mtr-has', t.hectareas);

  // 5. Producción
  setVal('mtr-rollos',      t.cantidad_rollos);
  setVal('mtr-rendimiento', t.rendimiento);
  if (t.rendimiento && t.hectareas) mtrCalcRindeHa();
  mtrOnTarifaChange(); // recalcular total de tarifa con rollos ya cargados (enrollado)
  mtrCalcCobro();      // recalcular cobro gasoil con rollos ya cargados

  // 6. Ejecutor
  const contRow = t.trabajo_contratista?.[0];
  const maqRow  = t.trabajo_maquinaria?.[0];
  if (contRow?.partes?.nombre) {
    // Trabajo viejo a tercero con contratista: mostrarlo para no borrarlo al guardar
    document.getElementById('mtr-ejecutor-cont-label').style.display = 'flex';
    document.querySelector('input[name="mtr-ejecutor"][value="contratista"]').checked = true;
    mtrEjecutorChange();
    setVal('mtr-contratista-nombre', contRow.partes.nombre);
    const contUsd = contRow.moneda_ingreso === 'USD';
    document.getElementById('mtr-contratista-moneda').value = contUsd ? 'USD' : 'ARS';
    setVal('mtr-contratista-costo',  contUsd ? contRow.costo_ingreso : contRow.costo);
  } else if (maqRow) {
    document.querySelector('input[name="mtr-ejecutor"][value="propio"]').checked = true;
    mtrEjecutorChange();
    if (maqRow.maquinaria?.nombre) {
      const maqMatch = maquinariaModalCache.find(m => m.nombre === maqRow.maquinaria.nombre);
      if (maqMatch) setVal('mtr-herramienta', maqMatch.id);
    }
    if (maqRow.empleados?.nombre) {
      const sel = document.getElementById('mtr-operario-id');
      if (sel) [...sel.options].forEach(o => { if (o.text === maqRow.empleados.nombre) sel.value = o.value; });
    }
  }

  // Cobro en gasoil guardado (no la tarifa sugerida de hoy)
  if (propietario && MTR_TIPO_GASOIL.has(t.tipo_labor)) {
    document.getElementById('mtr-tarifa-lts').value = maqRow?.tarifa_gasoil ?? '';
    document.getElementById('mtr-precio-gasoil').value = maqRow?.precio_gasoil_ars ?? '';
    mtrCalcCobro();
  }

  // 7. Rastrillado vinculado (solo enrollado)
  if (t.tipo_labor === 'enrollado') {
    const rastrillado = trabajosTodos.find(x => x.trabajo_origen_id === t.id);
    const checkEl = document.getElementById('mtr-rastrillado-check');
    if (checkEl) {
      checkEl.checked = !!rastrillado;
      mtrRastrilladoCheckChange();
    }
    if (rastrillado) {
      // Máquina rastrillo
      const rastMaq = rastrillado.trabajo_maquinaria?.[0]?.maquinaria?.nombre;
      if (rastMaq) {
        const selMaq = document.getElementById('mtr-rastrillo-maquina');
        if (selMaq) {
          const match = maquinariaModalCache.find(m => m.nombre === rastMaq);
          if (match) selMaq.value = match.id;
        }
      }
      // Operario rastrillo
      const rastOp = rastrillado.trabajo_maquinaria?.[0]?.empleados?.nombre;
      if (rastOp) {
        const selOp = document.getElementById('mtr-rastrillo-operario');
        if (selOp) {
          [...selOp.options].forEach(o => { if (o.text === rastOp) selOp.value = o.value; });
          selOp.dataset.tocado = '1';
        }
      }
    }
  }

  // 8. Insumos
  const insumos = t.trabajo_insumos || [];
  if (insumos.length && ['siembra','pulverizacion','fertilizacion'].includes(t.tipo_labor)) {
    const lista = document.getElementById('mtr-insumos-list');
    if (lista) {
      lista.innerHTML = '';
      insumos.forEach(i => {
        agregarFilaInsumoModal();
        const row = lista.lastElementChild;
        row.querySelector('.ins-desc').value    = i.insumo || '';
        row.querySelector('.ins-dosis').value   = i.dosis_ha || i.dosis || '';
        row.querySelector('.ins-consumo').value = i.cantidad || '';
        const usd = i.moneda_ingreso === 'USD';
        row.querySelector('.ins-moneda').value  = usd ? 'USD' : 'ARS';
        row.querySelector('.ins-precio').value  = (usd ? i.precio_unit_ingreso : i.precio_unit) || '';
        row.querySelector('.ins-total').value   = (usd ? i.total_ingreso : i.costo_total) || '';
      });
    }
  }
  mtrActualizarNotaTarifa();
  mtrRefrescarConversiones();
}

async function guardarTrabajoModal() {
  if (!_mtrTipo) { toast('Elegí un tipo de trabajo primero', 'var(--tierra)'); return; }

  const fecha    = document.getElementById('mtr-fecha')?.value;
  const loteId   = document.getElementById('mtr-lote-id')?.value;
  const has      = parseFloat(document.getElementById('mtr-has')?.value) || null;
  const cultivo  = document.getElementById('mtr-cultivo')?.value || null;
  const campania = document.getElementById('mtr-campania')?.value || null;

  if (!fecha)  { toast('Completá la fecha', 'var(--tierra)'); return; }
  if (!loteId) { toast('Elegí un lote', 'var(--tierra)'); return; }

  const lote      = _mtrLotes.find(l => l.id === loteId);
  const esTercero = _mtrEsTercero;

  const cantRollos  = parseFloat(document.getElementById('mtr-rollos')?.value)     || null;
  const rendimiento = parseFloat(document.getElementById('mtr-rendimiento')?.value) || null;

  const ejecutor           = document.querySelector('input[name="mtr-ejecutor"]:checked')?.value || 'propio';
  const maquinaId          = document.getElementById('mtr-herramienta')?.value || null;
  const operarioId         = document.getElementById('mtr-operario-id')?.value || null;
  const contratistaNombre  = document.getElementById('mtr-contratista-nombre')?.value?.trim() || null;
  const dolar              = mtrDolar();
  const contMoneda         = _mtrMon('mtr-contratista-moneda');
  const contIngreso        = _mtrNum('mtr-contratista-costo') || null;
  const contratistaCosto   = monedaAPesos(contIngreso, contMoneda, dolar);
  const tarifaMoneda       = _mtrMon('mtr-tarifa-moneda');
  const tarifaIngreso      = _mtrNum('mtr-tarifa-ha') || null;
  const tarifaHa           = monedaAPesos(tarifaIngreso, tarifaMoneda, dolar);
  const tarifaCampos       = tarifaMonedaCampos(tarifaMoneda, tarifaIngreso, dolar);
  const tarifaLts          = parseFloat(document.getElementById('mtr-tarifa-lts')?.value)        || null;
  const cobroLts           = parseFloat(document.getElementById('mtr-cobro-lts')?.value)         || null;
  const precioGasoil       = parseFloat(document.getElementById('mtr-precio-gasoil')?.value)     || null;
  const cobroPesos         = parseFloat(document.getElementById('mtr-cobro-pesos')?.value)       || null;

  // Datos de factura (cosecha/siembra a terceros)
  const factTarifa    = tarifaHa;
  const factSubtotal  = parseFloat(document.getElementById('mtr-fact-subtotal')?.value)  || null;
  const factIvaPct    = parseFloat(document.getElementById('mtr-fact-iva-pct')?.value)   || null;
  const factIvaMonto  = parseFloat(document.getElementById('mtr-fact-iva-monto')?.value) || null;
  const factTotal     = parseFloat(document.getElementById('mtr-fact-total')?.value)     || null;
  const factTc        = parseFloat(document.getElementById('mtr-fact-tc')?.value)        || null;
  const factTotalUsd  = parseFloat(document.getElementById('mtr-fact-total-usd')?.value) || null;

  const insFilas = [...document.querySelectorAll('#mtr-insumos-list .insumo-row')];
  const insumos = insFilas.map(f => ({
    insumo:        f.querySelector('.ins-desc')?.value?.trim() || '',
    dosis:         f.querySelector('.ins-dosis')?.value?.trim() || '',
    cantidad:      f.querySelector('.ins-consumo')?.value?.trim() || '',
    moneda:        f.querySelector('.ins-moneda')?.value || 'ARS',
    precio:        parseFloat(f.querySelector('.ins-precio')?.value) || null,
    total:         parseFloat(f.querySelector('.ins-total')?.value) || null,
  })).filter(i => i.insumo).map(i => ({
    ...i,
    dosisNum:    parseNumeroDeTexto(i.dosis) || 0,
    unidad:      (i.dosis.match(/[a-zA-Z]+/) || [''])[0],
    precio_unit: monedaAPesos(i.precio, i.moneda, dolar),
    costo_total: monedaAPesos(i.total, i.moneda, dolar),
  }));

  // El cobro en gasoil viaja en trabajo_maquinaria, aunque no se elija máquina
  const cobraGasoil = esTercero && MTR_TIPO_GASOIL.has(_mtrTipo);
  const guardaMaq = ejecutor === 'propio' && !!(maquinaId || operarioId || (cobraGasoil && (tarifaLts || cobroPesos)));

  const hayUsd = (tarifaMoneda === 'USD' && tarifaIngreso)
    || (ejecutor === 'contratista' && contMoneda === 'USD' && contIngreso)
    || insumos.some(i => i.moneda === 'USD' && (i.precio || i.total));
  if (hayUsd && !(dolar > 0)) { toast('Cargá el dólar para convertir', 'var(--rojo)'); return; }

  // ── MODO EDICIÓN ──────────────────────────────────────────────
  if (_mtrEditandoId) {
    const tid = _mtrEditandoId;
    const tExist = trabajosTodos.find(x => x.id === tid);

    await sb('PATCH', 'trabajos', {
      fecha, tipo_labor: _mtrTipo, lote_id: loteId,
      hectareas: has, tarifa_ha: tarifaHa || null, ...tarifaCampos, cultivo, campania,
      cantidad_rollos: cantRollos, rendimiento
    }, `?id=eq.${tid}`);

    // Borrar y reescribir relaciones
    await sb('DELETE', 'trabajo_insumos',    null, `?trabajo_id=eq.${tid}`);
    await sb('DELETE', 'trabajo_contratista',null, `?trabajo_id=eq.${tid}`);
    await sb('DELETE', 'trabajo_maquinaria', null, `?trabajo_id=eq.${tid}`);

    if (guardaMaq) {
      await sb('POST', 'trabajo_maquinaria', {
        trabajo_id: tid, maquina_id: maquinaId || undefined, operario_id: operarioId || undefined,
        tarifa_gasoil: cobraGasoil ? tarifaLts : null,
        precio_gasoil_ars: cobraGasoil ? precioGasoil : null,
        cobro_total_pesos: cobraGasoil ? cobroPesos : null,
      });
    } else if (ejecutor === 'contratista' && contratistaNombre) {
      const contId = await resolverParteId(contratistaNombre);
      if (contId) await sb('POST', 'trabajo_contratista', { trabajo_id: tid, contratista_id: contId, costo: contratistaCosto,
        ...contratistaMonedaCampos(contMoneda, contIngreso, dolar) });
    }

    for (const ins of insumos) {
      await sb('POST', 'trabajo_insumos', {
        trabajo_id: tid, insumo: ins.insumo,
        cantidad: ins.cantidad, costo_total: ins.costo_total,
        ...insumoMonedaCampos(ins.moneda, ins.precio, ins.total, dolar),
      });
    }

    // Actualizar legacy si existe origen_id
    if (tExist?.origen_id) {
      await sb('PATCH', 'trabajos_agricolas', { fecha, tipo_labor: _mtrTipo, hectareas: has, cultivo, campania }, `?id=eq.${tExist.origen_id}`);
    }

    // Sincronizar rastrillado vinculado (solo enrollado)
    if (_mtrTipo === 'enrollado') {
      const rastrillado = trabajosTodos.find(x => x.trabajo_origen_id === tid);
      const casillaTildada = document.getElementById('mtr-rastrillado-check')?.checked;

      if (casillaTildada && rastrillado) {
        // Actualizar rastrillado existente
        await sb('PATCH', 'trabajos', { fecha, lote_id: loteId, hectareas: has, cultivo, campania }, `?id=eq.${rastrillado.id}`);
        // Actualizar maquinaria del rastrillado
        await sb('DELETE', 'trabajo_maquinaria',  null, `?trabajo_id=eq.${rastrillado.id}`);
        await sb('DELETE', 'trabajo_contratista', null, `?trabajo_id=eq.${rastrillado.id}`);
        const rastMaqId = document.getElementById('mtr-rastrillo-maquina')?.value  || null;
        const rastOpId  = document.getElementById('mtr-rastrillo-operario')?.value || null;
        if (ejecutor === 'propio' && (rastMaqId || rastOpId)) {
          await sb('POST', 'trabajo_maquinaria', { trabajo_id: rastrillado.id, maquina_id: rastMaqId || undefined, operario_id: rastOpId || undefined, tarifa_gasoil: null, precio_gasoil_ars: null, cobro_total_pesos: null });
        } else if (ejecutor === 'contratista' && contratistaNombre) {
          const contIdRast = await resolverParteId(contratistaNombre);
          if (contIdRast) await sb('POST', 'trabajo_contratista', { trabajo_id: rastrillado.id, contratista_id: contIdRast, costo: null });
        }
        if (rastrillado.origen_id) {
          await sb('PATCH', 'trabajos_agricolas', { fecha, hectareas: has, cultivo, campania }, `?id=eq.${rastrillado.origen_id}`);
        }
      } else if (casillaTildada && !rastrillado) {
        // Crear rastrillado nuevo
        const rastTarifaRow = (tarifasTrabajos || []).find(r => r.tipo === 'Rastrillo');
        const rRes = await sb('POST', 'trabajos', { fecha, tipo_labor: 'rastrillado', lote_id: loteId, hectareas: has, tarifa_ha: rastTarifaRow?.tarifa_ha || null, cultivo, campania, cantidad_rollos: null, rendimiento: null, trabajo_origen_id: tid });
        if (rRes?.[0]) {
          const rid = rRes[0].id;
          const rastMaqId = document.getElementById('mtr-rastrillo-maquina')?.value  || null;
          const rastOpId  = document.getElementById('mtr-rastrillo-operario')?.value || null;
          if (ejecutor === 'propio' && (rastMaqId || rastOpId)) {
            await sb('POST', 'trabajo_maquinaria', { trabajo_id: rid, maquina_id: rastMaqId || undefined, operario_id: rastOpId || undefined, tarifa_gasoil: null, precio_gasoil_ars: null, cobro_total_pesos: null });
          } else if (ejecutor === 'contratista' && contratistaNombre) {
            const contIdRast2 = await resolverParteId(contratistaNombre);
            if (contIdRast2) await sb('POST', 'trabajo_contratista', { trabajo_id: rid, contratista_id: contIdRast2, costo: null });
          }
          const loteObj = _mtrLotes.find(l => l.id === loteId);
          await sb('POST', 'trabajos_agricolas', { tipo: 'Rastrillo', fecha, campo: loteObj?.campo || '', lote: loteObj?.lote || '', hectareas: has, cultivo, campania, maquina_id: ejecutor === 'propio' ? (document.getElementById('mtr-rastrillo-maquina')?.value || null) : null, contratista: ejecutor === 'contratista' ? (contratistaNombre || 'Propio') : 'Propio', cliente: null, tarifa_cobrada: null, precio_gasoil_ars: null, total_pesos: null });
        }
      } else if (!casillaTildada && rastrillado) {
        // Borrar rastrillado vinculado
        if (rastrillado.origen_id) await sb('DELETE', 'trabajos_agricolas', null, `?id=eq.${rastrillado.origen_id}`);
        await sb('DELETE', 'trabajos', null, `?id=eq.${rastrillado.id}`);
      }
    }

    toast('✅ Trabajo actualizado');
    _mtrEditandoId = null;
    cerrarModalTrabajo();
    cargarTrabajos();
    return;
  }
  // ── FIN MODO EDICIÓN ──────────────────────────────────────────

  // Construir lista de lotes a guardar: el principal + los adicionales
  const lotesAdicionales = [...document.querySelectorAll('#mtr-lotes-list .lote-row')]
    .map(row => ({
      loteId: row.querySelector('.lot-id')?.value || null,
      has:    parseFloat(row.querySelector('.lot-has')?.value) || null,
    }))
    .filter(l => l.loteId);

  const lotesAGuardar = [
    { loteId, has },
    ...lotesAdicionales,
  ].filter(l => l.loteId);

  if (!lotesAGuardar.length) { toast('Elegí al menos un lote', 'var(--tierra)'); return; }

  // Validar que todos los lotes tengan hectáreas cuando hay más de uno
  if (lotesAGuardar.length > 1) {
    const sinHas = lotesAGuardar.some(l => !l.has || l.has <= 0);
    if (sinHas) { toast('Completá las hectáreas de cada lote antes de guardar', 'var(--tierra)'); return; }
  }

  // ── Reparto proporcional por hectáreas ────────────────────────
  const hasTotales = lotesAGuardar.reduce((s, l) => s + (l.has || 0), 0);
  const hectareasPorLote = lotesAGuardar.map(l => l.has || 0);

  // Reparte un monto total entre los lotes según sus hectáreas (enteros, el último absorbe resto)
  const repartir = (total) => {
    if (!total || lotesAGuardar.length === 1) return lotesAGuardar.map(() => total);
    return repartirPorHectareas(total, hectareasPorLote);
  };

  // Para cobro gasoil (lts/ha × has_lote): calcular por lote directamente
  const cobroLtsPorLote = lotesAGuardar.map(l => {
    if (!tarifaLts) return null;
    const esRollos = ['enrollado','recoleccion_rollos'].includes(_mtrTipo);
    if (esRollos) return null; // se reparte del total de rollos
    return Math.round(tarifaLts * (l.has || 0) * 10) / 10;
  });
  const cobroRollosPorLote = repartir(parseFloat(document.getElementById('mtr-cobro-lts')?.value) || 0);

  const rendimientoPorLote  = repartir(rendimiento || 0);
  const rollosPorLote       = repartir(cantRollos  || 0);
  // En U$S se reparte en centavos y cada lote se convierte, así editarlo no le cambia el costo
  const contIngresoPorLote  = repartir(Math.round((contIngreso || 0) * 100)).map(v => v / 100);
  const costContratistaPorLote = contMoneda === 'USD'
    ? contIngresoPorLote.map(v => monedaAPesos(v, 'USD', dolar))
    : repartir(contratistaCosto || 0);
  const cobroPesosPorLote   = repartir(cobroPesos  || 0);
  // ──────────────────────────────────────────────────────────────

  // Resolver contratista una sola vez si aplica
  let contId = null;
  if (ejecutor === 'contratista' && contratistaNombre) {
    contId = await resolverParteId(contratistaNombre);
  }

  const TIPO_INV = {
    siembra:'Siembra', pulverizacion:'Pulverización', fertilizacion:'Fertilización',
    cosecha:'Cosecha', enrollado:'Henificación', corte:'Segadora',
    rastrillado:'Rastrillo', movimiento_suelos:'Labranza',
    recoleccion_rollos:'Enrollado', picado:'Picado'
  };

  for (let ei = 0; ei < lotesAGuardar.length; ei++) {
    const entry = lotesAGuardar[ei];
    const entryLote = _mtrLotes.find(l => l.id === entry.loteId);

    // Valores prorrateados de este lote
    const entryRend    = rendimientoPorLote[ei]        || null;
    const entryRollos  = rollosPorLote[ei]             || null;
    const entryCostCont= costContratistaPorLote[ei]    || null;
    const entryPesos   = cobroPesosPorLote[ei]         || null;
    const esRollosT    = ['enrollado','recoleccion_rollos'].includes(_mtrTipo);
    const entryCobroLts = esRollosT ? (cobroRollosPorLote[ei] || null) : (cobroLtsPorLote[ei] || null);

    // 1. Insertar TRABAJOS
    const tRes = await sb('POST', 'trabajos', {
      fecha, tipo_labor: _mtrTipo, lote_id: entry.loteId,
      hectareas: entry.has, tarifa_ha: tarifaHa || null, ...tarifaCampos, cultivo, campania,
      cantidad_rollos: entryRollos, rendimiento: entryRend,
    });
    if (!tRes?.[0]) { toast('❌ Error al guardar (lote ' + (entryLote?.lote || entry.loteId) + ')', 'var(--rojo)'); continue; }
    const tid = tRes[0].id;

    // 2. Ejecutor
    if (guardaMaq) {
      await sb('POST', 'trabajo_maquinaria', {
        trabajo_id: tid,
        maquina_id:   maquinaId || undefined,
        operario_id:  operarioId || undefined,
        tarifa_gasoil:      cobraGasoil ? tarifaLts    : null,
        precio_gasoil_ars:  cobraGasoil ? precioGasoil : null,
        cobro_total_pesos:  cobraGasoil ? entryPesos   : null,
      });
    } else if (contId) {
      await sb('POST', 'trabajo_contratista', { trabajo_id: tid, contratista_id: contId, costo: entryCostCont,
        ...contratistaMonedaCampos(contMoneda, contIngresoPorLote[ei] || null, dolar) });
    }

    // 3. Factura a tercero (cosecha/siembra) — subtotal = tarifa × has_lote
    if (esTercero && MTR_TIPO_FACTURA.has(_mtrTipo) && factTarifa) {
      const entrySubtotal  = factTarifa * (entry.has || 0);
      const entryIvaMonto  = entrySubtotal * (factIvaPct || 0) / 100;
      const entryTotal     = entrySubtotal + entryIvaMonto;
      const entryTotalUsd  = factTc > 0 ? entryTotal / factTc : 0;
      await sb('POST', 'trabajo_factura', {
        trabajo_id: tid,
        tarifa_ha: factTarifa, subtotal: Math.round(entrySubtotal),
        iva_pct: factIvaPct, iva_monto: Math.round(entryIvaMonto),
        total: Math.round(entryTotal), tipo_cambio: factTc,
        total_usd: entryTotalUsd ? parseFloat(entryTotalUsd.toFixed(2)) : null,
      });
    }

    // 4. Insumos — cantidad y costo proporcionales a las has del lote
    for (const ins of insumos) {
      await sb('POST', 'trabajo_insumos', {
        trabajo_id: tid, insumo: ins.insumo,
        ...insumoDeLote(ins, entry.has, dolar, total => repartir(total)[ei]),
      });
    }

    // 5. Dual-write a trabajos_agricolas (legacy)
    const entryCobroLeg = esRollosT ? entryCobroLts : (tarifaLts ? tarifaLts * (entry.has || 0) : null);
    const legBase = {
      tipo: TIPO_INV[_mtrTipo] || _mtrTipo,
      fecha, campo: entryLote?.campo || '', lote: entryLote?.lote || '',
      hectareas: entry.has, cultivo, campania,
      maquina_id: maquinaId || null,
      contratista: ejecutor === 'contratista' ? (contratistaNombre || 'Propio') : 'Propio',
      cliente: esTercero ? entryLote?.partes?.nombre : null,
      tarifa_cobrada:    esTercero ? entryCobroLeg : null,
      precio_gasoil_ars: esTercero ? precioGasoil  : null,
      total_pesos:       esTercero ? entryPesos    : null,
    };
    if (insumos.length) {
      for (const ins of insumos) {
        const dosis  = parseNumeroDeTexto(ins.dosis) || 0;
        const unidad = (ins.dosis.match(/[a-zA-Z]+/) || [''])[0];
        const cant   = dosis && entry.has ? dosis * entry.has : null;
        const cantStr= cant ? `${cant} ${unidad}`.trim() : (ins.cantidad || null);
        await sb('POST', 'trabajos_agricolas', {
          ...legBase, descripcion: ins.insumo, dosis: ins.dosis,
          consumo_total: cantStr, precio_unitario: ins.precio_unit
        });
      }
    } else {
      await sb('POST', 'trabajos_agricolas', legBase);
    }

    // 6. Rastrillado automático (solo enrollado con casilla tildada)
    if (_mtrTipo === 'enrollado' && document.getElementById('mtr-rastrillado-check')?.checked) {
      const rastMaqId  = document.getElementById('mtr-rastrillo-maquina')?.value  || null;
      const rastOpId   = document.getElementById('mtr-rastrillo-operario')?.value || null;
      const rastTarifaRow = (tarifasTrabajos || []).find(r => r.tipo === 'Rastrillo');
      const rastTarifaHa  = rastTarifaRow?.tarifa_ha || null;

      const rRes = await sb('POST', 'trabajos', {
        fecha, tipo_labor: 'rastrillado', lote_id: entry.loteId,
        hectareas: entry.has, tarifa_ha: rastTarifaHa, cultivo, campania,
        cantidad_rollos: null, rendimiento: null,
        trabajo_origen_id: tid,
      });
      if (rRes?.[0]) {
        const rid = rRes[0].id;
        if (ejecutor === 'propio' && (rastMaqId || rastOpId)) {
          await sb('POST', 'trabajo_maquinaria', {
            trabajo_id: rid,
            maquina_id: rastMaqId || undefined,
            operario_id: rastOpId || undefined,
            tarifa_gasoil: null, precio_gasoil_ars: null, cobro_total_pesos: null,
          });
        } else if (ejecutor === 'contratista' && contId) {
          await sb('POST', 'trabajo_contratista', { trabajo_id: rid, contratista_id: contId, costo: null });
        }
        await sb('POST', 'trabajos_agricolas', {
          tipo: 'Rastrillo',
          fecha, campo: entryLote?.campo || '', lote: entryLote?.lote || '',
          hectareas: entry.has, cultivo, campania,
          maquina_id: ejecutor === 'propio' ? (rastMaqId || null) : null,
          contratista: ejecutor === 'contratista' ? (contratistaNombre || 'Propio') : 'Propio',
          cliente: esTercero ? entryLote?.partes?.nombre : null,
          tarifa_cobrada: null, precio_gasoil_ars: null, total_pesos: null,
        });
      }
    }
  }

  // Toast diferenciado
  const cantidad = lotesAGuardar.length;
  const conRast = _mtrTipo === 'enrollado' && document.getElementById('mtr-rastrillado-check')?.checked;
  if (conRast) {
    toast(`✅ ${cantidad === 1 ? 'Enrollado y rastrillado guardados' : cantidad + ' enrollados y rastrillados guardados'}`);
  } else {
    toast(`✅ ${cantidad === 1 ? 'Trabajo guardado' : cantidad + ' trabajos guardados'}`);
  }
  cerrarModalTrabajo();
  cargarTrabajos();
}

async function guardarTrabajo() {
  const header = {
    tipo: document.getElementById('tr-tipo').value,
    fecha: document.getElementById('tr-fecha').value,
    campo: document.getElementById('tr-campo').value,
    lote: document.getElementById('tr-lote').value,
    hectareas: parseFloat(document.getElementById('tr-has').value) || null,
    cultivo: document.getElementById('tr-cultivo').value,
    contratista: document.getElementById('tr-cont').value || 'Propio',
    campania: document.getElementById('tr-campania').value,
    rendimiento: parseFloat(document.getElementById('tr-rend').value) || null,
    rendimiento_unidad: document.getElementById('tr-rendunidad').value,
    precio_rendimiento: parseFloat(document.getElementById('tr-rendprecio').value) || null
  };
  const filas = [...document.querySelectorAll('#tr-insumos-list .insumo-row')];
  const insumos = filas.map(f => ({
    descripcion: f.querySelector('.ins-desc').value,
    dosis: f.querySelector('.ins-dosis').value,
    consumo_total: f.querySelector('.ins-consumo').value
  })).filter(i => i.descripcion || i.dosis || i.consumo_total);

  const registros = insumos.length ? insumos.map(i => ({ ...header, ...i })) : [{ ...header, descripcion: '', dosis: '', consumo_total: '' }];

  let ok = 0;
  for (const data of registros) {
    const r = await sb('POST', 'trabajos_agricolas', data);
    if (r) ok++;
  }
  if (ok) {
    toast(`✅ ${ok > 1 ? ok + ' renglones registrados' : 'Trabajo registrado'}`);
    toggleForm('form-trab');
    document.getElementById('tr-insumos-list').innerHTML = '';
    agregarInsumoTrabajo();
    cargarTrabajos();
  } else toast('❌ Error', 'var(--rojo)');
}

let trabajosTodos = [];
let trabajosPagina = 1;

// ── TC REFERENCIA ─────────────────────────────────────────────────────────────
function _getTCRef() {
  // tipoCambioHoy viene de tabla-precios.js; fallback a localStorage
  if (typeof tipoCambioHoy !== 'undefined' && tipoCambioHoy > 0) return tipoCambioHoy;
  try { return parseFloat(localStorage.getItem('tc_dolar') || '0') || 0; } catch(e) { return 0; }
}

function fmtDualMoneda(ars) {
  if (!ars && ars !== 0) return '<span style="color:#aaa">—</span>';
  const tc = _getTCRef();
  const usd = tc > 0 ? Math.round(ars / tc) : null;
  return `<span style="font-size:13px;font-weight:600">${fmtMonto(ars,'ARS')}</span>`
    + (usd !== null ? `<br><small style="color:#aaa;font-size:10px">U$S ${fmtNum(usd)}</small>` : '');
}

// ── COLUMNAS PERSONALIZABLES ──────────────────────────────────────────────────
const TRAB_COL_GROUPS = {
  'DATOS GENERALES':   { color: '#2E5496', text: '#fff' },
  'TRABAJO':           { color: '#7B3F00', text: '#fff' },
  'INSUMO/PRODUCTO':   { color: '#166534', text: '#fff' },
  'COSTOS':            { color: '#7B0000', text: '#fff' },
  'COSECHA/ENROLLADO': { color: '#5C4A00', text: '#fff' },
  'OPERARIO':          { color: '#374151', text: '#fff' },
};

const TRAB_COLS_ALL = [
  // DATOS GENERALES
  { key: 'campania',     label: 'Campaña',        group: 'DATOS GENERALES',   editType: 'text',     filterType: 'select' },
  { key: 'fecha',        label: 'Fecha',           group: 'DATOS GENERALES',   editType: 'date',     filterType: 'text'   },
  { key: 'propietario',  label: 'Propietario',     group: 'DATOS GENERALES',   editType: 'readonly', filterType: 'select' },
  { key: 'campo',        label: 'Establecimiento', group: 'DATOS GENERALES',   editType: 'readonly', filterType: 'select' },
  { key: 'cultivo',      label: 'Cultivo',         group: 'DATOS GENERALES',   editType: 'text',     filterType: 'select' },
  { key: 'lote',         label: 'Lote',            group: 'DATOS GENERALES',   editType: 'readonly', filterType: 'select' },
  { key: 'hectareas',    label: 'Has',             group: 'DATOS GENERALES',   editType: 'number',   filterType: 'text'   },
  // TRABAJO
  { key: 'tipo_labor',   label: 'Tipo',            group: 'TRABAJO',           editType: 'select',   filterType: 'select' },
  { key: 'contratista',  label: 'Contratista',     group: 'TRABAJO',           editType: 'readonly', filterType: 'select' },
  { key: 'tarifa_ha',    label: 'Tarifa/ha',       group: 'TRABAJO',           editType: 'readonly', filterType: 'text',   money: true },
  { key: 'tarifa_total', label: 'Tarifa total',    group: 'TRABAJO',           editType: 'readonly', filterType: 'text',   money: true },
  // INSUMO/PRODUCTO
  { key: 'insumos',      label: 'Insumo/Producto', group: 'INSUMO/PRODUCTO',   editType: 'readonly', filterType: 'select' },
  { key: 'dosis_ha',     label: 'Dosis/ha',        group: 'INSUMO/PRODUCTO',   editType: 'readonly', filterType: 'text'   },
  { key: 'dosis_total',  label: 'Dosis total',     group: 'INSUMO/PRODUCTO',   editType: 'readonly', filterType: 'text'   },
  // COSTOS
  { key: 'costo_ha',     label: 'Costo/ha',        group: 'COSTOS',            editType: 'readonly', filterType: 'text',   money: true },
  { key: 'total',        label: 'Costo lote',      group: 'COSTOS',            editType: 'readonly', filterType: 'text',   money: true },
  // COSECHA/ENROLLADO
  { key: 'rendimiento_ha',    label: 'Rinde/ha',        group: 'COSECHA/ENROLLADO', editType: 'readonly', filterType: 'text' },
  { key: 'cantidad_rollos',   label: 'Rollos',           group: 'COSECHA/ENROLLADO', editType: 'number',   filterType: 'text' },
  { key: 'rendimiento',       label: 'Total cosechado',  group: 'COSECHA/ENROLLADO', editType: 'number',   filterType: 'text' },
  // OPERARIO
  { key: 'operario',     label: 'Operario',        group: 'OPERARIO',          editType: 'readonly', filterType: 'select' },
  { key: 'porcentaje',   label: 'Porcentaje',      group: 'OPERARIO',          editType: 'number',   filterType: 'text'   },
];
const TRAB_COLS_DEFAULT = ['fecha','tipo_labor','campo','lote','hectareas','cultivo','campania','contratista','insumos','total'];

function _loadColConfig() {
  try {
    const raw = localStorage.getItem('trabColConfig');
    if (raw) {
      const parsed = JSON.parse(raw);
      // Solo mantener keys que aún existen en TRAB_COLS_ALL
      const validKeys = TRAB_COLS_ALL.map(c => c.key);
      return parsed.filter(k => validKeys.includes(k));
    }
  } catch(e) {}
  return [...TRAB_COLS_DEFAULT];
}

function _saveColConfig(cols) {
  try { localStorage.setItem('trabColConfig', JSON.stringify(cols)); } catch(e) {}
}

let _trabColsActivas = _loadColConfig();

// Estado de orden: NO persiste en localStorage (siempre vuelve a fecha desc al recargar)
let _trabOrden = { key: 'fecha', dir: 'desc' };

// Extrae el valor comparable de un trabajo para una columna dada
function _trabValorOrden(t, key) {
  const tl = t.tipo_labor || '';
  const tha = t.tarifa_ha
    || (tarifasTrabajos || []).find(r => normTipoTrab(r.tipo) === normTipoTrab(tl))?.tarifa_ha
    || 0;
  switch (key) {
    case 'fecha':          return t.fecha || null;
    case 'campania':       return t.campania || null;
    case 'tipo_labor':     return TIPO_LABEL_TRAB[tl] || tl || null;
    case 'campo':          return t.lotes?.campo || null;
    case 'lote':           return t.lotes?.lote || null;
    case 'cultivo':        return t.cultivo || null;
    case 'propietario':    return t.lotes?.partes?.nombre || null;
    case 'contratista':    return t.trabajo_contratista?.[0]?.partes?.nombre || null;
    case 'operario':       return t.trabajo_maquinaria?.[0]?.empleados?.nombre || null;
    case 'insumos':        return (t.trabajo_insumos || []).map(i => i.insumo || '').join(', ') || null;
    case 'hectareas':      return t.hectareas != null ? Number(t.hectareas) : null;
    case 'cantidad_rollos':return t.cantidad_rollos != null ? Number(t.cantidad_rollos) : null;
    case 'rendimiento':    return t.rendimiento != null ? Number(t.rendimiento) : null;
    case 'rendimiento_ha': return (t.rendimiento && t.hectareas) ? t.rendimiento / t.hectareas : null;
    case 'tarifa_ha': {
      const esPorRolloOrd = MTR_TIPOS_POR_ROLLO.has(tl);
      return tha || null;
    }
    case 'tarifa_total': {
      const esPorRolloOrd2 = MTR_TIPOS_POR_ROLLO.has(tl);
      const baseOrd = esPorRolloOrd2 ? (t.cantidad_rollos || 0) : (t.hectareas || 0);
      return tha && baseOrd ? Math.round(tha * baseOrd) : null;
    }
    case 'costo_ha': {
      const ins = t.trabajo_insumos || [];
      const cosIns = ins.reduce((s, i) => s + (i.costo_total || 0), 0);
      const contC = t.trabajo_contratista?.[0]?.costo || 0;
      const esPorRolloC2 = MTR_TIPOS_POR_ROLLO.has(tl);
      const baseC2 = esPorRolloC2 ? (t.cantidad_rollos || 0) : (t.hectareas || 0);
      const tar = contC || (tha && baseC2 ? tha * baseC2 : 0);
      const tot = cosIns + tar;
      return tot && t.hectareas ? tot / t.hectareas : null;
    }
    case 'total': {
      const ins2 = t.trabajo_insumos || [];
      const cosIns2 = ins2.reduce((s, i) => s + (i.costo_total || 0), 0);
      const contC2 = t.trabajo_contratista?.[0]?.costo || 0;
      const esPorRolloT2 = MTR_TIPOS_POR_ROLLO.has(tl);
      const baseT2 = esPorRolloT2 ? (t.cantidad_rollos || 0) : (t.hectareas || 0);
      const tar2 = contC2 || (tha && baseT2 ? tha * baseT2 : 0);
      return cosIns2 + tar2 || null;
    }
    case 'dosis_ha':    return (t.trabajo_insumos || [])[0]?.dosis_ha || null;
    case 'dosis_total': return (t.trabajo_insumos || [])[0]?.cantidad || null;
    case 'porcentaje':  return t.porcentaje != null ? Number(t.porcentaje) : null;
    default:            return null;
  }
}

// Columnas numéricas (comparar como número)
const _TRAB_COLS_NUM = new Set([
  'hectareas','cantidad_rollos','rendimiento','rendimiento_ha',
  'tarifa_ha','tarifa_total','costo_ha','total','dosis_ha','dosis_total','porcentaje'
]);

// Función pura de comparación para ordenar trabajos
// Desempate estable: fecha desc, luego created_at/id desc
function _trabComparar(a, b, key, dir) {
  const va = _trabValorOrden(a, key);
  const vb = _trabValorOrden(b, key);
  // Nulos siempre al final (en ambos sentidos)
  if (va == null && vb == null) return _trabDesempate(a, b);
  if (va == null) return 1;
  if (vb == null) return -1;
  let cmp;
  if (_TRAB_COLS_NUM.has(key)) {
    const na = Number(va), nb = Number(vb);
    if (!isNaN(na) && !isNaN(nb)) {
      cmp = na - nb;
    } else {
      // valor no numérico (ej. texto en dosis_total) → comparar como texto
      cmp = String(va).localeCompare(String(vb), 'es', { numeric: true, sensitivity: 'base' });
    }
  } else {
    cmp = String(va).localeCompare(String(vb), 'es', { numeric: true, sensitivity: 'base' });
  }
  if (cmp !== 0) return dir === 'asc' ? cmp : -cmp;
  return _trabDesempate(a, b);
}

function _trabDesempate(a, b) {
  // fecha desc
  const fd = (b.fecha || '').localeCompare(a.fecha || '');
  if (fd !== 0) return fd;
  // created_at desc (si existe), si no id desc
  const ca = b.created_at || b.id || '';
  const cb = a.created_at || a.id || '';
  return String(ca).localeCompare(String(cb));
}

function _trabOrdenar(key) {
  if (_trabOrden.key === key) {
    _trabOrden.dir = _trabOrden.dir === 'asc' ? 'desc' : 'asc';
  } else {
    // Al cambiar de columna: fecha empieza desc, resto asc
    _trabOrden = { key, dir: key === 'fecha' ? 'desc' : 'asc' };
  }
  trabajosPagina = 1;
  renderTrabajos();
}

function toggleColPicker() {
  const panel = document.getElementById('col-picker-panel');
  if (!panel) return;
  const open = panel.style.display !== 'none';
  panel.style.display = open ? 'none' : 'block';
  if (!open) renderColPickerList();
}

function renderColPickerList() {
  const list = document.getElementById('col-picker-list');
  if (!list) return;
  list.innerHTML = _trabColsActivas.map((key, idx) => {
    const col = TRAB_COLS_ALL.find(c => c.key === key);
    if (!col) return '';
    const gc = TRAB_COL_GROUPS[col.group] || {};
    const dot = gc.color ? `<span style="width:8px;height:8px;border-radius:50%;background:${gc.color};display:inline-block;flex-shrink:0"></span>` : '';
    return `<div style="display:flex;align-items:center;gap:6px;padding:5px 14px;font-size:13px" data-key="${key}">
      <span style="cursor:grab;color:#ccc;font-size:14px">⣿</span>
      <input type="checkbox" checked onchange="toggleColVisible('${key}', this.checked)" style="cursor:pointer">
      ${dot}<span style="flex:1">${col.label}</span>
      <button onclick="moverCol('${key}',-1)" style="border:none;background:none;cursor:pointer;color:#aaa;padding:0 3px;font-size:12px" ${idx===0?'disabled':''}>▲</button>
      <button onclick="moverCol('${key}',1)" style="border:none;background:none;cursor:pointer;color:#aaa;padding:0 3px;font-size:12px" ${idx===_trabColsActivas.length-1?'disabled':''}>▼</button>
    </div>`;
  }).join('') +
  TRAB_COLS_ALL.filter(c => !_trabColsActivas.includes(c.key)).map(col => {
    const gc = TRAB_COL_GROUPS[col.group] || {};
    const dot = gc.color ? `<span style="width:8px;height:8px;border-radius:50%;background:${gc.color};display:inline-block;flex-shrink:0;opacity:.4"></span>` : '';
    return `<div style="display:flex;align-items:center;gap:6px;padding:5px 14px;font-size:13px;color:#aaa" data-key="${col.key}">
      <span style="cursor:grab;color:#eee;font-size:14px">⣿</span>
      <input type="checkbox" onchange="toggleColVisible('${col.key}', this.checked)" style="cursor:pointer">
      ${dot}<span style="flex:1">${col.label}</span>
    </div>`;
  }).join('');
}

function toggleColVisible(key, visible) {
  if (visible) {
    if (!_trabColsActivas.includes(key)) _trabColsActivas.push(key);
  } else {
    _trabColsActivas = _trabColsActivas.filter(k => k !== key);
  }
  _saveColConfig(_trabColsActivas);
  renderColPickerList();
  renderTrabajos();
}

function moverCol(key, dir) {
  const idx = _trabColsActivas.indexOf(key);
  if (idx < 0) return;
  const newIdx = idx + dir;
  if (newIdx < 0 || newIdx >= _trabColsActivas.length) return;
  [_trabColsActivas[idx], _trabColsActivas[newIdx]] = [_trabColsActivas[newIdx], _trabColsActivas[idx]];
  _saveColConfig(_trabColsActivas);
  renderColPickerList();
  renderTrabajos();
}

function resetColConfig() {
  _trabColsActivas = [...TRAB_COLS_DEFAULT];
  _saveColConfig(_trabColsActivas);
  renderColPickerList();
  renderTrabajos();
}

// Cerrar picker al click fuera
document.addEventListener('click', e => {
  if (!e.target.closest('#col-picker-panel') && !e.target.closest('#btn-col-picker')) {
    const panel = document.getElementById('col-picker-panel');
    if (panel) panel.style.display = 'none';
  }
});
// ── FIN COLUMNAS ──────────────────────────────────────────────────────────────

function filtrarTrabajosReset() { trabajosPagina = 1; renderTrabajos(); }
function irPaginaTrabajos(p) { trabajosPagina = p; renderTrabajos(); window.scrollTo({ top: document.getElementById('section-trabajos_agri').offsetTop, behavior: 'smooth' }); }

// Resuelve o crea un lote en la tabla lotes por campo+numero
async function resolverLoteId(campo, loteNum, hectareas) {
  if (!campo || !loteNum) return null;
  const rows = await sb('GET', 'lotes', '', `?campo=eq.${encodeURIComponent(campo)}&lote=eq.${encodeURIComponent(loteNum)}`);
  if (rows && rows.length) return rows[0].id;
  const r = await sb('POST', 'lotes', { campo, lote: loteNum, hectareas: hectareas || null });
  return r?.[0]?.id || null;
}

// Resuelve o crea una parte (tercero) por nombre
async function resolverParteId(nombre) {
  if (!nombre || nombre === 'Propio') return null;
  const rows = await sb('GET', 'partes', '', `?nombre=eq.${encodeURIComponent(nombre)}`);
  if (rows && rows.length) return rows[0].id;
  const r = await sb('POST', 'partes', { nombre });
  return r?.[0]?.id || null;
}

async function cargarTrabajos() {
  const [rows] = await Promise.all([
    sb('GET', 'trabajos', '', '?select=id,fecha,created_at,tipo_labor,hectareas,tarifa_ha,cultivo,campania,cantidad_rollos,rendimiento,origen_id,trabajo_origen_id,tarifa_moneda,tarifa_ingreso,tarifa_tc,lotes(campo,lote,partes(nombre)),trabajo_insumos(*),trabajo_contratista(costo,moneda_ingreso,costo_ingreso,tc_ingreso,partes(nombre)),trabajo_maquinaria(horas,tarifa_gasoil,precio_gasoil_ars,cobro_total_pesos,maquinaria(nombre),empleados(nombre))&order=fecha.desc,id.desc'),
    cargarDatosCostosInsumos()
  ]);
  trabajosTodos = rows || [];
  renderTrabajos();
}

const TIPO_LABEL_TRAB = {
  siembra:'Siembra', pulverizacion:'Pulverización', fertilizacion:'Fertilización',
  cosecha:'Cosecha', enrollado:'Enrollado', corte:'Corte', rastrillado:'Rastrillado',
  movimiento_suelos:'Labranza', otro:'Otro'
};
const TIPO_COLORS_TRAB = {
  siembra:'green', pulverizacion:'blue', fertilizacion:'yellow',
  cosecha:'tierra', enrollado:'bordo', corte:'bordo', rastrillado:'gris',
  movimiento_suelos:'tierra'
};

function normTipoTrab(s) {
  return (s || '').toLowerCase()
    .replace(/á/g,'a').replace(/é/g,'e').replace(/í/g,'i').replace(/ó/g,'o').replace(/ú/g,'u').replace(/ñ/g,'n').trim();
}

// Texto de la base que va dentro de HTML
const _trabTxt = v => _esc(String(v ?? ''));

function _celda(t, key) {
  const tl = t.tipo_labor || '';
  switch(key) {
    case 'fecha':
      return `<span style="font-size:13px">${t.fecha ? fmtFecha(t.fecha) : '—'}</span>`;
    case 'tipo_labor': {
      const labelTl = TIPO_LABEL_TRAB[tl] || tl || '—';
      const hint = t.trabajo_origen_id ? ' <span style="font-size:10px;color:#aaa">· con enrollado</span>' : '';
      return `<span style="font-size:13px">${_trabTxt(labelTl)}${hint}</span>`;
    }
    case 'propietario':
      return `<span style="font-size:13px">${_trabTxt(t.lotes?.partes?.nombre || '—')}</span>`;
    case 'campo':
      return `<span style="font-size:13px">${_trabTxt(t.lotes?.campo || '—')}</span>`;
    case 'lote':
      return `<span style="font-size:13px">${_trabTxt(t.lotes?.lote || '—')}</span>`;
    case 'hectareas':
      return `<span style="font-size:13px">${t.hectareas != null ? t.hectareas : '—'}</span>`;
    case 'cultivo':
      return `<span style="font-size:13px">${_trabTxt(t.cultivo || '—')}</span>`;
    case 'campania':
      return `<span style="font-size:13px">${_trabTxt(t.campania || '—')}</span>`;
    case 'contratista':
    {
      // A terceros, mostrar con qué máquina se hizo
      const maq = t.lotes?.partes?.nombre ? t.trabajo_maquinaria?.[0]?.maquinaria?.nombre : null;
      return `<span style="font-size:13px">${_trabTxt(t.trabajo_contratista?.[0]?.partes?.nombre || 'Propio')}</span>`
        + (maq ? `<div style="font-size:11px;color:#777">${_trabTxt(maq)}</div>` : '');
    }
    case 'tarifa_ha': {
      const val = t.tarifa_ha
        || (tarifasTrabajos || []).find(r => normTipoTrab(r.tipo) === normTipoTrab(tl))?.tarifa_ha
        || null;
      return val ? fmtDualMoneda(val) : '<span style="color:#aaa">—</span>';
    }
    case 'tarifa_total': {
      const tha2 = t.tarifa_ha
        || (tarifasTrabajos || []).find(r => normTipoTrab(r.tipo) === normTipoTrab(tl))?.tarifa_ha
        || 0;
      const esPorRolloTT = MTR_TIPOS_POR_ROLLO.has(tl);
      const baseTT = esPorRolloTT ? (t.cantidad_rollos || 0) : (t.hectareas || 0);
      const val = tha2 && baseTT ? Math.round(tha2 * baseTT) : null;
      return val ? fmtDualMoneda(val) : '<span style="color:#aaa">—</span>';
    }
    case 'insumos': {
      const insList = t.trabajo_insumos || [];
      return insList.length
        ? `<span style="font-size:12px;line-height:1.8">${insList.map(i => {
            const precio = i.costo_total ? ` <span style="color:#666;font-size:11px">$${fmtNum(i.costo_total)}</span>` : i.cantidad ? ` <span style="color:#aaa;font-size:11px">(${_trabTxt(i.cantidad)})</span>` : '';
            return `${_trabTxt(i.insumo)}${precio}`;
          }).join('<br>')}</span>`
        : '<span style="color:#aaa;font-size:12px">—</span>';
    }
    case 'dosis_ha': {
      const insList = t.trabajo_insumos || [];
      if (!insList.length) return '<span style="color:#aaa">—</span>';
      return `<span style="font-size:11px;line-height:1.8;color:#555">${insList.map(i => _trabTxt(i.dosis_ha || i.dosis || '—')).join('<br>')}</span>`;
    }
    case 'dosis_total': {
      const insList = t.trabajo_insumos || [];
      if (!insList.length) return '<span style="color:#aaa">—</span>';
      return `<span style="font-size:11px;line-height:1.8;color:#555">${insList.map(i => _trabTxt(i.cantidad || '—')).join('<br>')}</span>`;
    }
    case 'costo_ha': {
      const insList = t.trabajo_insumos || [];
      const costoIns = insList.reduce((s, i) => s + (i.costo_total || 0), 0);
      const contCosto2 = t.trabajo_contratista?.[0]?.costo || 0;
      const tha2b = t.tarifa_ha || (tarifasTrabajos || []).find(r => normTipoTrab(r.tipo) === normTipoTrab(tl))?.tarifa_ha || 0;
      const esPorRolloCH = MTR_TIPOS_POR_ROLLO.has(tl);
      const baseCH = esPorRolloCH ? (t.cantidad_rollos || 0) : (t.hectareas || 0);
      const tarifa2 = contCosto2 || (tha2b && baseCH ? tha2b * baseCH : 0);
      const costoTotal2 = costoIns + tarifa2;
      const has = t.hectareas || 0;
      const val = costoTotal2 && has ? costoTotal2 / has : null;
      return val ? fmtDualMoneda(Math.round(val)) : '<span style="color:#aaa">—</span>';
    }
    case 'total': {
      const insList = t.trabajo_insumos || [];
      const costoIns = insList.reduce((s, i) => s + (i.costo_total || 0), 0);
      const contCosto = t.trabajo_contratista?.[0]?.costo || 0;
      const tha = t.tarifa_ha || (tarifasTrabajos || []).find(r => normTipoTrab(r.tipo) === normTipoTrab(tl))?.tarifa_ha || 0;
      const esPorRolloTOT = MTR_TIPOS_POR_ROLLO.has(tl);
      const baseTOT = esPorRolloTOT ? (t.cantidad_rollos || 0) : (t.hectareas || 0);
      const tarifa = contCosto || (tha && baseTOT ? tha * baseTOT : 0);
      const costoTotal = costoIns + tarifa;
      return costoTotal ? fmtDualMoneda(costoTotal) : '<span style="color:#aaa">—</span>';
    }
    case 'rendimiento_ha': {
      const val = t.rendimiento && t.hectareas ? Math.round(t.rendimiento / t.hectareas) : null;
      return val ? `<span style="font-size:13px">${fmtNum(val)} kg/ha</span>` : '<span style="color:#aaa">—</span>';
    }
    case 'cantidad_rollos':
      return `<span style="font-size:13px">${t.cantidad_rollos != null ? t.cantidad_rollos : '—'}</span>`;
    case 'rendimiento':
      return `<span style="font-size:13px">${t.rendimiento != null ? fmtNum(t.rendimiento) + ' kg' : '—'}</span>`;
    case 'operario': {
      const maqRows = t.trabajo_maquinaria || [];
      const nombre = maqRows[0]?.empleados?.nombre || null;
      return nombre ? `<span style="font-size:13px">${_trabTxt(nombre)}</span>` : '<span style="color:#aaa">—</span>';
    }
    case 'porcentaje':
      return `<span style="font-size:13px">${t.porcentaje != null ? t.porcentaje + '%' : '—'}</span>`;
    default: return '—';
  }
}

function _buildTrabHead(cols, filterOptions) {
  // Fila 1: grupos con colspan y colores
  const grupos = [];
  cols.forEach(k => {
    const col = TRAB_COLS_ALL.find(c => c.key === k);
    const g = col?.group || '';
    if (grupos.length && grupos[grupos.length - 1].name === g) {
      grupos[grupos.length - 1].count++;
    } else {
      grupos.push({ name: g, count: 1 });
    }
  });
  const row1 = grupos.map(g => {
    const cfg = TRAB_COL_GROUPS[g.name] || { color: '#555', text: '#fff' };
    return `<th colspan="${g.count}" style="background:${cfg.color};color:${cfg.text};font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.5px;padding:5px 8px;text-align:center;border-right:2px solid rgba(255,255,255,.3)">${g.name || ''}</th>`;
  }).join('') + `<th style="background:#222;padding:5px 4px"></th>`;

  // Fila 2: labels clickeables (orden) + filtro en cada columna
  const row2 = cols.map(k => {
    const col = TRAB_COLS_ALL.find(c => c.key === k);
    const lbl = col?.label || k;
    const isActive = _trabOrden.key === k;
    const indic = isActive ? ((_trabOrden.dir === 'asc') ? ' ▲' : ' ▼') : '';
    const lblStyle = `font-size:11px;font-weight:700;color:var(--texto-principal);margin-bottom:3px;cursor:pointer;user-select:none;${isActive ? 'text-decoration:underline dotted' : ''}`;
    let filtro;
    if (col?.filterType === 'select') {
      const opts = (filterOptions?.[k] || []);
      const optHtml = `<option value="">Todos</option>` + opts.map(v => `<option value="${_trabTxt(v)}">${_trabTxt(v)}</option>`).join('');
      filtro = `<select data-col-filter="${k}" onchange="filtrarTrabajosReset()" style="width:90px;max-width:100%;border:1px solid var(--gris-borde);border-radius:4px;padding:2px 4px;font-size:10px">${optHtml}</select>`;
    } else {
      filtro = `<input type="text" data-col-filter="${k}" placeholder="Filtrar…" oninput="filtrarTrabajosReset()" style="width:80px;max-width:100%;border:1px solid var(--gris-borde);border-radius:4px;padding:2px 4px;font-size:10px;font-weight:400">`;
    }
    return `<th style="white-space:nowrap;padding:4px 6px;vertical-align:bottom">
      <div style="${lblStyle}" onclick="_trabOrdenar('${k}')">${lbl}${indic}</div>
      ${filtro}
    </th>`;
  }).join('') + `<th style="padding:4px 6px"></th>`;

  return `<tr>${row1}</tr><tr>${row2}</tr>`;
}

function renderTrabajos() {
  const tbody = document.getElementById('tabla-trabajos');
  const thead = document.getElementById('thead-trabajos');
  if (!tbody) return;

  const cols = _trabColsActivas;

  // Capturar valores de filtros por columna antes de reconstruir thead
  const _savedFilters = {};
  document.querySelectorAll('[data-col-filter]').forEach(inp => {
    if (inp.value) _savedFilters[inp.dataset.colFilter] = inp.value;
  });

  // Calcular opciones únicas para columnas select (sobre todos los datos, no filtrados)
  const uniq = arr => [...new Set(arr.filter(v => v != null && v !== ''))].sort();
  const filterOptions = {
    campania:    uniq(trabajosTodos.map(t => t.campania)),
    propietario: uniq(trabajosTodos.map(t => t.lotes?.partes?.nombre)),
    campo:       uniq(trabajosTodos.map(t => t.lotes?.campo)),
    cultivo:     uniq(trabajosTodos.map(t => t.cultivo)),
    lote:        uniq(trabajosTodos.map(t => t.lotes?.lote)),
    tipo_labor:  uniq(trabajosTodos.map(t => TIPO_LABEL_TRAB[t.tipo_labor] || t.tipo_labor)),
    contratista: uniq(trabajosTodos.map(t => t.trabajo_contratista?.[0]?.partes?.nombre || 'Propio')),
    insumos:     uniq(trabajosTodos.flatMap(t => (t.trabajo_insumos || []).map(i => i.insumo).filter(Boolean))),
    operario:    uniq(trabajosTodos.map(t => t.trabajo_maquinaria?.[0]?.empleados?.nombre)),
  };

  if (thead) {
    thead.innerHTML = _buildTrabHead(cols, filterOptions);
    // Restaurar valores de filtros seleccionados
    Object.entries(_savedFilters).forEach(([k, v]) => {
      const el = thead.querySelector(`[data-col-filter="${k}"]`);
      if (el) el.value = v;
    });
  }

  const fBusca = (document.getElementById('trab-filtro-busca')?.value || '').trim().toLowerCase();
  const fTipo  = normTipoTrab(document.getElementById('trab-filtro-tipo')?.value || '');

  // Leer filtros por columna (con valores ya restaurados)
  const colFilters = {};
  Object.entries(_savedFilters).forEach(([k, v]) => {
    if (v.trim()) colFilters[k] = v.trim().toLowerCase();
  });

  const rows = trabajosTodos.filter(t => {
    const tl = normTipoTrab(t.tipo_labor);
    if (fTipo && tl !== fTipo) return false;
    const lote = t.lotes?.lote || '';
    const campo = t.lotes?.campo || '';
    const cultivo = t.cultivo || '';
    const cont = t.trabajo_contratista?.[0]?.partes?.nombre || 'Propio';
    if (fBusca && !`${campo} ${lote} ${cultivo} ${cont} ${t.campania || ''} ${t.cultivo || ''}`.toLowerCase().includes(fBusca)) return false;

    // Filtros por columna
    for (const [k, q] of Object.entries(colFilters)) {
      let v = '';
      switch(k) {
        case 'fecha':        v = t.fecha || ''; break;
        case 'tipo_labor':   v = TIPO_LABEL_TRAB[t.tipo_labor] || t.tipo_labor || ''; break;
        case 'campania':     v = t.campania || ''; break;
        case 'campo':        v = campo; break;
        case 'lote':         v = lote; break;
        case 'cultivo':      v = cultivo; break;
        case 'contratista':  v = cont; break;
        case 'propietario':  v = t.lotes?.partes?.nombre || ''; break;
        case 'operario':     v = t.trabajo_maquinaria?.[0]?.empleados?.nombre || ''; break;
        case 'insumos':      v = (t.trabajo_insumos || []).map(i => i.insumo || '').join(' '); break;
        default: v = String(t[k] ?? '');
      }
      // Para selects: comparación exacta; para texto: includes
      const col = TRAB_COLS_ALL.find(c => c.key === k);
      if (col?.filterType === 'select') {
        if (v.toLowerCase() !== q) return false;
      } else {
        if (!v.toLowerCase().includes(q)) return false;
      }
    }
    return true;
  });

  // Ordenar antes de paginar
  rows.sort((a, b) => _trabComparar(a, b, _trabOrden.key, _trabOrden.dir));

  const pag = document.getElementById('trab-paginador');
  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="${cols.length + 1}"><div class="empty-state"><div class="icon">🌾</div><h3>${fBusca || fTipo ? 'Sin resultados para el filtro' : 'Sin trabajos'}</h3></div></td></tr>`;
    if (pag) pag.innerHTML = '';
    return;
  }

  const totalPag = Math.ceil(rows.length / FILAS_POR_PAGINA) || 1;
  if (trabajosPagina > totalPag) trabajosPagina = totalPag;
  const pagina = rows.slice((trabajosPagina - 1) * FILAS_POR_PAGINA, trabajosPagina * FILAS_POR_PAGINA);
  if (pag) pag.innerHTML = htmlPaginador(trabajosPagina, rows.length, 'irPaginaTrabajos');

  tbody.innerHTML = pagina.map(t => _renderFilaTrabajo(t, cols)).join('');
}

// Columnas que varían por insumo (aparecen en cada sub-renglón)
const INSUMO_COLS = new Set(['insumos', 'dosis_ha', 'dosis_total', 'costo_ha', 'total']);

function _celdaInsumo(ins, k, t) {
  switch (k) {
    case 'insumos': {
      const costo = ins.costo_total ? ` <span style="color:#666;font-size:11px">$${fmtNum(ins.costo_total)}</span>` : '';
      return `<span style="font-size:12px">${_trabTxt(ins.insumo || '—')}${costo}</span>`;
    }
    case 'dosis_ha':
      return `<span style="font-size:11px;color:#555">${_trabTxt(ins.dosis_ha || ins.dosis || '—')}</span>`;
    case 'dosis_total':
      return `<span style="font-size:11px;color:#555">${_trabTxt(ins.cantidad || '—')}</span>`;
    case 'costo_ha': {
      const has = t?.hectareas || 0;
      const val = ins.costo_total && has ? Math.round(ins.costo_total / has) : null;
      return val ? fmtDualMoneda(val) : '<span style="color:#aaa">—</span>';
    }
    case 'total':
      return ins.costo_total ? fmtDualMoneda(ins.costo_total) : '<span style="color:#aaa">—</span>';
    default:
      return '—';
  }
}

function _renderFilaTrabajo(t, cols) {
  const insList = t.trabajo_insumos || [];
  const N = insList.length;
  const btnTd = (rs) => `<td${rs ? ` rowspan="${rs}"` : ''} style="white-space:nowrap;vertical-align:top">
    <button class="btn btn-secondary" style="padding:4px 8px;font-size:12px;margin-right:2px" onclick="abrirResumenTrabajo('${t.id}')">👁️</button>
    <button class="btn btn-secondary" style="padding:4px 8px;font-size:12px;margin-right:2px" onclick="editarTrabajo('${t.id}')">✏️</button>
    <button class="btn btn-secondary" style="padding:4px 8px;font-size:12px" onclick="borrarTrabajo('${t.id}')">🗑️</button>
  </td>`;

  const trClick = `style="cursor:pointer" onclick="if(!event.target.closest('button'))abrirResumenTrabajo('${t.id}')"`;
  if (N <= 1) {
    return `<tr ${trClick}>${cols.map(k => `<td>${_celda(t, k)}</td>`).join('')}${btnTd()}</tr>`;
  }

  // Multi-insumo: N sub-renglones de insumo + 1 fila de total = N+1 filas totales
  const rowspan = N + 1;
  const bgStripe = 'background:rgba(139,26,47,.04)';
  const borderTop = 'border-top:2px solid rgba(139,26,47,.18)';
  const cellBorder = 'border-bottom:1px solid #f0f0f0';

  // Fila 1: columnas estáticas con rowspan + primer insumo
  const firstRow = `<tr style="${borderTop};cursor:pointer" onclick="if(!event.target.closest('button'))abrirResumenTrabajo('${t.id}')">` +
    cols.map(k => INSUMO_COLS.has(k)
      ? `<td style="${cellBorder}">${_celdaInsumo(insList[0], k, t)}</td>`
      : `<td rowspan="${rowspan}" style="vertical-align:top;${bgStripe}">${_celda(t, k)}</td>`
    ).join('') +
    btnTd(rowspan) +
    `</tr>`;

  // Filas 2..N: solo columnas de insumo
  const insumoCols = cols.filter(k => INSUMO_COLS.has(k));
  const subRows = insList.slice(1).map(ins =>
    `<tr style="${bgStripe}">` +
    insumoCols.map(k => `<td style="${cellBorder}">${_celdaInsumo(ins, k, t)}</td>`).join('') +
    `</tr>`
  ).join('');

  // Fila de total: tarifa + todos los insumos sumados
  const totalRow = `<tr style="background:rgba(139,26,47,.12);font-weight:700;border-bottom:2px solid rgba(139,26,47,.2)">` +
    insumoCols.map(k => {
      if (k === 'insumos') return `<td><span style="font-size:11px;color:#8B1A2F;letter-spacing:.3px">TOTAL</span></td>`;
      if (k === 'dosis_ha' || k === 'dosis_total') return `<td></td>`;
      return `<td>${_celda(t, k)}</td>`; // costo_ha y total: _celda ya suma tarifa + insumos
    }).join('') +
    `</tr>`;

  return firstRow + subRows + totalRow;
}


async function editarCampoTrabajo(id, campo, valor) {
  const t = trabajosTodos.find(x => x.id === id);
  if (t) t[campo] = valor;
  const r = await sb('PATCH', 'trabajos', { [campo]: valor }, `?id=eq.${id}`);
  if (r) {
    if (t?.origen_id) await sb('PATCH', 'trabajos_agricolas', { [campo]: valor }, `?id=eq.${t.origen_id}`);
    toast('✅ Actualizado');
  } else toast('❌ Error al actualizar', 'var(--rojo)');
}

async function borrarTrabajo(id) {
  const t = trabajosTodos.find(x => x.id === id);
  // Detectar si tiene rastrillado vinculado
  const tieneRastrillado = trabajosTodos.some(x => x.trabajo_origen_id === id);
  const msg = tieneRastrillado
    ? '¿Borrar este enrollado? Se borra también el rastrillado vinculado. Esta acción no se puede deshacer.'
    : '¿Borrar este trabajo? Esta acción no se puede deshacer.';
  if (!confirm(msg)) return;

  // Si el enrollado tiene rastrillado, borrar su espejo legacy (el cascade de la DB borra el rastrillado de trabajos)
  if (tieneRastrillado) {
    const rastrillado = trabajosTodos.find(x => x.trabajo_origen_id === id);
    if (rastrillado?.origen_id) {
      await sb('DELETE', 'trabajos_agricolas', null, `?id=eq.${rastrillado.origen_id}`);
    }
  }
  // Borrar de tabla nueva (cascade a insumos/contratista y al rastrillado vinculado por on delete cascade)
  await sb('DELETE', 'trabajos', null, `?id=eq.${id}`);
  // Borrar espejo legacy del enrollado
  if (t?.origen_id) await sb('DELETE', 'trabajos_agricolas', null, `?id=eq.${t.origen_id}`);
  toast('🗑️ Trabajo borrado');
  cargarTrabajos();
}

async function procesarTrabajoImagen(input) {
  const file = input.files[0];
  if (!file) return;
  const campo = document.getElementById('trt-campo').value;
  const fecha = document.getElementById('trt-fecha').value;
  const status = document.getElementById('trt-img-status');
  const result = document.getElementById('trt-result');
  status.textContent = `📷 Leyendo ${file.name}...`;
  result.style.display = 'block'; result.innerHTML = 'Analizando...';

  try {
    const datos = await extraerDocIA(file,
      `Sos un asistente agropecuario del Grupo Giraudo, Argentina. Analizá esta foto o PDF de una planilla / cuaderno de campo con trabajos agrícolas anotados (a mano o impresos) y extraé cada trabajo. Devolvé SOLO este JSON válido sin backticks ni texto adicional:
{"trabajos":[{"tipo":"Siembra|Pulverización|Fertilización|Cosecha|Henificación|Enrollado|Labranza|Otro","fecha":"DD/MM/YYYY","campo":"string","lote":"string","hectareas":0,"cultivo":"string","contratista":"string","dosis":"string (ej: 3 lt/ha)","consumo_total":"string (ej: 270 lts)","campania":"string (ej: 25/26)","descripcion":"string"}]}
Campo por defecto si no se aclara: "${campo}". Fecha por defecto si no se aclara: "${fecha ? fecha.split('-').reverse().join('/') : ''}". Si hay varios trabajos anotados, devolvé un objeto por cada uno. Si un dato no está, poné "" o 0. Si NO se menciona contratista (es decir, si la planilla no aclara que el trabajo lo hizo un tercero/contratista), poné "Propio" en ese campo, asumiendo que lo hizo el Grupo Giraudo con maquinaria/personal propio.

EQUIVALENCIAS DE CAMPO: "AZ" o "Azcona" = "Don Alfredo (Azcona)". "DV", "Vica" o "Doña Vica" = "Doña Vica". "SY", "Sant-Yago" o "Santiago" = "Sant-Yago". Usá siempre el nombre completo del campo tal como figura en estas equivalencias.

LOTE: los lotes de Grupo Giraudo son SIEMPRE numéricos, sin letras. Si en la planilla aparece como "LT6", "Lote 6", "L6" o similar, extraé solo el número: "6". Nunca incluyas "LT", "L" ni "Lote" en el campo "lote".

REGLA OBLIGATORIA SOBRE PRODUCTOS MÚLTIPLES: nunca pongas más de un producto/insumo en el campo "descripcion", y nunca sumes o concatenes dosis de distintos productos en "dosis" ni "consumo_total". Si un mismo trabajo (misma fecha/campo/lote/tipo) usó VARIOS productos (ej: una pulverización con dos herbicidas, o una siembra con semilla + fertilizante), tenés que devolver UN OBJETO POR CADA PRODUCTO, repitiendo fecha/campo/lote/hectareas/cultivo/contratista/campania en cada uno, y usando "descripcion" para el nombre de ESE producto puntual con su propia "dosis" y "consumo_total". Ejemplo: "Pulverización lote 1, 78has, glifosato 2lt/ha (160lts), 2,4-D 0.8lt/ha (60lts) y Finesse 1050gr" → TRES objetos (mismo lote/fecha/has): uno con descripcion "Glifosato", dosis "2 lt/ha", consumo_total "160 lts"; otro con descripcion "2,4-D", dosis "0.8 lt/ha", consumo_total "60 lts"; otro con descripcion "Finesse", dosis "1050 gr", consumo_total "1050 gr". NUNCA un solo objeto con todos los productos mezclados.`,
      'Extraé todos los trabajos de campo que figuren en esta imagen/PDF.');

    let ok = 0, fail = 0;
    for (const t of (datos.trabajos || [])) {
      const r = await sb('POST', 'trabajos_agricolas', {
        tipo: t.tipo, fecha: parseFechaIA(t.fecha) || fecha, campo: t.campo || campo,
        lote: t.lote, hectareas: t.hectareas || null, cultivo: t.cultivo,
        contratista: t.contratista, dosis: t.dosis, consumo_total: t.consumo_total, campania: t.campania, descripcion: t.descripcion
      });
      if (r) ok++; else fail++;
    }

    result.innerHTML = ok ? `✅ ${ok} trabajo${ok > 1 ? 's' : ''} registrado${ok > 1 ? 's' : ''}` + (fail ? `<br>❌ ${fail} con error` : '') : '❌ No se encontraron trabajos en la imagen.';
    status.textContent = ok ? `✅ ${file.name} leída` : '';
    if (ok) { toast(`✅ ${ok} trabajo${ok > 1 ? 's' : ''} registrado${ok > 1 ? 's' : ''}`); input.value = ''; cargarTrabajos(); }
  } catch(e) {
    console.error(e);
    status.textContent = '❌ ' + e.message;
    result.innerHTML = '❌ Error al procesar la imagen.';
    toast('❌ Error al leer la imagen', 'var(--rojo)');
  }
}

async function importarTrabajoTexto() {
  const texto = document.getElementById('trt-texto').value.trim();
  const campo = document.getElementById('trt-campo').value;
  const fecha = document.getElementById('trt-fecha').value;
  if (!texto) { toast('Describí el trabajo primero', 'var(--tierra)'); return; }

  const btn = document.getElementById('btn-trab-texto');
  btn.disabled = true; btn.textContent = '⏳ Procesando...';
  document.getElementById('trt-status').textContent = 'La IA está interpretando...';
  const result = document.getElementById('trt-result');
  result.style.display = 'block'; result.innerHTML = 'Analizando...';

  try {
    const res = await fetch('/api/claude', {
      method: 'POST',
      headers: await headersClaude(),
      body: JSON.stringify({
        model: 'claude-sonnet-4-5',
        max_tokens: 1500,
        temperature: 0,
        system: `Sos un asistente agropecuario del Grupo Giraudo, Argentina. El usuario describe trabajos de campo. Extraé cada trabajo y devolvé SOLO JSON válido sin backticks:
{"trabajos":[{"tipo":"Siembra|Pulverización|Fertilización|Cosecha|Henificación|Enrollado|Labranza|Otro","fecha":"YYYY-MM-DD","campo":"string","lote":"string","hectareas":null,"cultivo":"string","contratista":"string","dosis":"string (ej: 3 lt/ha)","consumo_total":"string (ej: 270 lts)","campania":"string (ej: 25/26)","descripcion":"string","detalle":{}}]}
Campo por defecto: "${campo}". Fecha por defecto: "${fecha || new Date().toISOString().split('T')[0]}". Si hay varios trabajos en el texto, creá un objeto por cada uno. Si NO se menciona contratista (no se aclara que lo hizo un tercero), poné "Propio" en ese campo, asumiendo que lo hizo el Grupo Giraudo con maquinaria/personal propio.

EQUIVALENCIAS DE CAMPO: "AZ" o "Azcona" = "Don Alfredo (Azcona)". "DV", "Vica" o "Doña Vica" = "Doña Vica". "SY", "Sant-Yago" o "Santiago" = "Sant-Yago". Usá siempre el nombre completo del campo tal como figura en estas equivalencias.

LOTE: los lotes de Grupo Giraudo son SIEMPRE numéricos, sin letras. Si en la planilla aparece como "LT6", "Lote 6", "L6" o similar, extraé solo el número: "6". Nunca incluyas "LT", "L" ni "Lote" en el campo "lote".

REGLA OBLIGATORIA SOBRE PRODUCTOS MÚLTIPLES: nunca pongas más de un producto/insumo en el campo "descripcion", y nunca sumes o concatenes dosis de distintos productos en "dosis" ni "consumo_total". Si un mismo trabajo (misma fecha/campo/lote/tipo) menciona VARIOS productos, tenés que devolver UN OBJETO JSON POR CADA PRODUCTO, repitiendo fecha/campo/lote/hectareas/cultivo/contratista/campania en cada uno, y usando "descripcion" para el nombre de ESE producto puntual con su propia "dosis" y "consumo_total".
Ejemplo: si el texto dice "Pulverización lote 1, 78has, glifosato 2lt/ha (160lts), 2,4-D 0.8lt/ha (60lts) y Finesse 1050gr" tenés que devolver TRES objetos de trabajos (mismo lote/fecha/has), cada uno con su propio producto en "descripcion": uno con descripcion "Glifosato", dosis "2 lt/ha", consumo_total "160 lts"; otro con descripcion "2,4-D", dosis "0.8 lt/ha", consumo_total "60 lts"; otro con descripcion "Finesse", dosis "1050 gr", consumo_total "1050 gr". NUNCA un solo objeto con todos los productos mezclados.`,
        messages: [{ role: 'user', content: texto }]
      })
    });

    const json = await res.json();
    let raw = json.content?.[0]?.text || '{}';
    raw = raw.replace(/```json|```/g, '').trim();
    const p = JSON.parse(raw);

    let summary = [], errors = [];
    for (const t of (p.trabajos || [])) {
      const r = await sb('POST', 'trabajos_agricolas', {
        tipo: t.tipo, fecha: t.fecha, campo: t.campo || campo,
        lote: t.lote, hectareas: t.hectareas, cultivo: t.cultivo,
        contratista: t.contratista, dosis: t.dosis, consumo_total: t.consumo_total, campania: t.campania, descripcion: t.descripcion, detalle: t.detalle || {}
      });
      if (r) summary.push(`✅ ${t.tipo} — ${t.cultivo || ''} ${t.lote || ''}`);
      else errors.push(`❌ Error: ${t.tipo}`);
    }

    result.innerHTML = [...summary, ...errors].join('<br>') || 'No se encontraron datos.';
    if (summary.length) {
      toast(`✅ ${summary.length} trabajo${summary.length > 1 ? 's' : ''} registrado${summary.length > 1 ? 's' : ''}`);
      document.getElementById('trt-texto').value = '';
      cargarTrabajos();
    }
  } catch(e) {
    result.innerHTML = '❌ Error al procesar. Verificá tu conexión.';
    console.error(e);
  }
  btn.disabled = false; btn.textContent = '🤖 Interpretar y cargar con IA';
  document.getElementById('trt-status').textContent = '';
}
