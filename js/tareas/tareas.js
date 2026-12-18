// tareas.js — Módulo Tareas (T3)
'use strict';

// ── Estado ────────────────────────────────────────────────────────────────────
let _tarTodas         = [];
let _tarSeccionActiva = 'todas';
let _tarVistaActiva   = 'pendientes';
let _tarFiltraMias    = false;
let _tarSelId         = null;
let _tarUltimaSeccion = 'mantenimiento';
let _tarLugaresUsados = [];

// ── Secciones visibles para el usuario actual ─────────────────────────────────
function _tarSeccionesVisibles() {
  return tareaSeccionesVisibles(USUARIO?.secciones_tareas || null, esAdmin());
}

// Solo las tareas de secciones que el usuario puede ver
function _tarTareasVisibles() {
  const ids = new Set(_tarSeccionesVisibles().map(s => s.id));
  return _tarTodas.filter(t => ids.has(t.seccion));
}

// ── Cargar ────────────────────────────────────────────────────────────────────
async function cargarTareas() {
  let qs = '?select=*,tarea_pasos(*),tarea_compras(*)&order=created_at.desc';
  // Para no admin, filtrar en el servidor sólo las secciones visibles
  if (!esAdmin()) {
    const secs = _tarSeccionesVisibles();
    if (secs.length) {
      const ids = secs.map(s => s.id).join(',');
      qs += `&seccion=in.(${ids})`;
    }
  }
  const data = await sb('GET', 'tareas', '', qs);
  _tarTodas = data || [];
  _tarActualizarLugares();
  _tarAjustarLayout();
  _tarRenderLista();
  if (_tarSelId) {
    const t = _tarTodas.find(x => x.id === _tarSelId);
    if (t) _tarRenderDetalle(t);
  }
}

function _tarActualizarLugares() {
  const set = new Set(['Ferretería', 'Agronomía', 'Repuestos']);
  _tarTodas.forEach(t => (t.tarea_compras || []).forEach(c => {
    if (c.lugar_compra) set.add(c.lugar_compra.trim());
  }));
  _tarLugaresUsados = [...set];
  const dl = document.getElementById('tar-lugares-dl');
  if (dl) dl.innerHTML = _tarLugaresUsados.map(l => `<option value="${_esc(l)}">`).join('');
}

// ── Render lista ──────────────────────────────────────────────────────────────
function _tarRenderLista() {
  _tarRenderTabs();
  _tarRenderContadorCompras();

  const hoy = hoyISO();
  const seccionesIds = new Set(_tarSeccionesVisibles().map(s => s.id));
  let lista = _tarTodas.filter(t => seccionesIds.has(t.seccion));

  // Filtrar por sección activa
  if (_tarSeccionActiva !== 'todas') {
    lista = lista.filter(t => t.seccion === _tarSeccionActiva);
  }

  // Filtrar por estado
  if (_tarVistaActiva === 'pendientes') {
    lista = lista.filter(t => t.estado === 'pendiente');
    lista = tareasOrdenar(lista, hoy);
  } else {
    lista = lista.filter(t => t.estado === 'hecha');
    lista = tareasOrdenarRealizadas(lista);
  }

  // Filtro "Mías"
  if (_tarFiltraMias) {
    lista = lista.filter(t => t.asignado_a === USUARIO?.usuario);
  }

  const cont = document.getElementById('tar-lista');
  if (!cont) return;

  if (!lista.length) {
    cont.innerHTML = `<div class="tar-empty">
      <div style="font-size:40px;margin-bottom:12px">${_tarVistaActiva === 'pendientes' ? '✅' : '📋'}</div>
      <p>${_tarFiltraMias ? 'No tenés tareas asignadas' : (_tarVistaActiva === 'pendientes' ? 'No hay tareas pendientes' : 'No hay tareas realizadas')}</p>
    </div>`;
    return;
  }

  cont.innerHTML = lista.map(t => _tarHtmlCard(t, hoy)).join('');
}

function _tarHtmlCard(t, hoy) {
  const sec = TAREAS_SECCIONES.find(s => s.id === t.seccion) || TAREAS_SECCIONES[0];
  const prog = tareaProgreso(t);
  const fechaInfo = tareaFechaLabel(t, hoy);
  const comprasSinComprar = (t.tarea_compras || []).filter(c => !c.comprado).length;
  const esSeleccionada = t.id === _tarSelId;
  const hecha = t.estado === 'hecha';
  const responsable = tarPersonaNombre(t.asignado_a);

  let fechaHtml = '';
  if (fechaInfo) {
    const color = fechaInfo.vencida ? '#B42318' : (fechaInfo.hoy ? 'var(--bordo)' : 'var(--tar-txt-sec)');
    fechaHtml = `<span style="color:${color};font-weight:600">${_esc(fechaInfo.texto)}</span>`;
  }

  return `<div class="tar-card${esSeleccionada ? ' tar-card-sel' : ''}${hecha ? ' tar-card-hecha' : ''}"
    onclick="tarSeleccionar('${t.id}')">
    <div class="tar-card-top">
      <span class="tar-chip" style="color:${sec.color};background:${sec.bg}">${sec.emoji} ${sec.label}</span>
      ${t.prioridad === 'urgente' ? '<span class="tar-chip tar-chip-urgente">⚠ Urgente</span>' : ''}
      ${hecha ? '<span style="color:#2F5D2B;font-size:12px;font-weight:600">✓ Realizada</span>' : ''}
    </div>
    <div class="tar-card-titulo">${_esc(t.titulo)}</div>
    <div class="tar-card-meta">
      ${fechaHtml ? fechaHtml + ' &nbsp;' : ''}
      ${responsable ? `<span>${_esc(responsable)}</span>` : ''}
      ${prog ? `<span>${prog.hechos}/${prog.total} pasos</span>` : ''}
      ${comprasSinComprar && !hecha ? `<span>🛒 ${comprasSinComprar} por comprar</span>` : ''}
      ${hecha && t.completada_at ? `<span style="color:var(--tar-txt-sec)">el ${fmtFechaCortaTar(t.completada_at.split('T')[0])}</span>` : ''}
    </div>
  </div>`;
}

function _tarRenderTabs() {
  const cont = document.getElementById('tar-tabs');
  if (!cont) return;
  const seccionesVisibles = _tarSeccionesVisibles();
  const seccionesIds = new Set(seccionesVisibles.map(s => s.id));
  const pendientes = _tarTodas.filter(t => t.estado === 'pendiente' && seccionesIds.has(t.seccion));
  const counts = { todas: pendientes.length };
  seccionesVisibles.forEach(s => {
    counts[s.id] = pendientes.filter(t => t.seccion === s.id).length;
  });

  const tabs = [{ id: 'todas', label: 'Todas' }, ...seccionesVisibles.map(s => ({ id: s.id, label: s.label }))];
  cont.innerHTML = tabs.map(tab => {
    const activa = tab.id === _tarSeccionActiva;
    const n = counts[tab.id] ?? 0;
    return `<button class="tar-tab${activa ? ' tar-tab-activa' : ''}" onclick="tarFiltrarSeccion('${tab.id}')">
      ${_esc(tab.label)}${_tarVistaActiva === 'pendientes' ? ` <span class="tar-tab-cnt">${n}</span>` : ''}
    </button>`;
  }).join('');
}

function _tarRenderContadorCompras() {
  const btn = document.getElementById('tar-btn-compras');
  if (!btn) return;
  const seccionesIds = new Set(_tarSeccionesVisibles().map(s => s.id));
  const total = _tarTodas
    .filter(t => t.estado === 'pendiente' && seccionesIds.has(t.seccion))
    .reduce((s, t) => s + (t.tarea_compras || []).filter(c => !c.comprado).length, 0);
  btn.textContent = `🛒 Lista de compras${total ? ' · ' + total : ''}`;
}

// ── Filtros / navegación ──────────────────────────────────────────────────────
function tarFiltrarSeccion(id) {
  _tarSeccionActiva = id;
  if (id !== 'todas') _tarUltimaSeccion = id;
  _tarRenderLista();
}

function tarCambiarVista(vista) {
  _tarVistaActiva = vista;
  document.querySelectorAll('.tar-vista-btn').forEach(b => {
    b.classList.toggle('tar-vista-activa', b.dataset.vista === vista);
  });
  _tarRenderLista();
}

function tarToggleMias() {
  _tarFiltraMias = !_tarFiltraMias;
  const btn = document.getElementById('tar-btn-mias');
  if (btn) btn.classList.toggle('tar-chip-mias-activo', _tarFiltraMias);
  _tarRenderLista();
}

function tarSeleccionar(id) {
  _tarSelId = id;
  const t = _tarTodas.find(x => x.id === id);
  if (!t) return;
  _tarUltimaSeccion = t.seccion;

  const isMobile = window.innerWidth <= 768;
  if (isMobile) {
    const panel = document.getElementById('tar-panel-detalle');
    if (panel) {
      panel.style.display = 'block';
      panel.classList.add('tar-panel-mobile');
    }
  } else {
    _tarRenderLista();
  }
  _tarRenderDetalle(t);
}

function tarVolverLista() {
  const panel = document.getElementById('tar-panel-detalle');
  if (panel) {
    panel.style.display = '';
    panel.classList.remove('tar-panel-mobile');
  }
  _tarSelId = null;
  _tarRenderLista();
}

// ── Nueva tarea ───────────────────────────────────────────────────────────────
function tarAbrirNueva() {
  _tarRenderFormNueva();
  const overlay = document.getElementById('tar-overlay-nueva');
  if (overlay) overlay.style.display = 'flex';
}

function tarCerrarNueva() {
  const overlay = document.getElementById('tar-overlay-nueva');
  if (overlay) overlay.style.display = 'none';
}

function _tarRenderFormNueva() {
  const cont = document.getElementById('tar-form-nueva');
  if (!cont) return;

  const seccionesVisibles = _tarSeccionesVisibles();
  // Sección preseleccionada: la activa si es visible, si no la última visible, si no la primera
  let secDefault = seccionesVisibles[0]?.id || 'mantenimiento';
  if (_tarSeccionActiva !== 'todas' && seccionesVisibles.some(s => s.id === _tarSeccionActiva)) {
    secDefault = _tarSeccionActiva;
  } else if (seccionesVisibles.some(s => s.id === _tarUltimaSeccion)) {
    secDefault = _tarUltimaSeccion;
  }

  cont.innerHTML = `
    <div class="tar-form-header">
      <span style="font-size:18px;font-weight:700;color:var(--tar-txt)">Nueva tarea</span>
      <button class="tar-btn-cerrar" onclick="tarCerrarNueva()">✕</button>
    </div>
    <div style="padding:16px;overflow-y:auto;flex:1">
      <div class="tar-form-grupo">
        <label class="tar-form-label">¿Qué hay que hacer?</label>
        <form class="tar-titulo-form" onsubmit="event.preventDefault(); tarCrearTarea(); return false">
          <input id="tar-nv-titulo" type="text" class="tar-form-input tar-titulo-input"
            placeholder="¿Qué hay que hacer?" autocomplete="off" style="font-size:18px"
            enterkeyhint="done" autocapitalize="sentences">
          <button type="submit" class="tar-add-btn">Agregar</button>
        </form>
      </div>
      <div class="tar-form-grupo">
        <label class="tar-form-label">Sección</label>
        <div class="tar-chips-sec">
          ${seccionesVisibles.map(s => `
            <button type="button" class="tar-chip-sec${s.id === secDefault ? ' tar-chip-sec-sel' : ''}"
              data-sec="${s.id}" onclick="tarToggleSecNueva('${s.id}')">
              ${s.emoji} ${_esc(s.label)}
            </button>`).join('')}
        </div>
      </div>
      <div class="tar-form-grupo">
        <label class="tar-form-label">Fecha (opcional)</label>
        <div class="tar-chips-fecha">
          ${['Sin fecha','Hoy','Mañana','Esta semana','Elegir fecha'].map((l, i) =>
            `<button type="button" class="tar-chip-fecha${i === 0 ? ' tar-chip-fecha-sel' : ''}"
              data-idx="${i}" onclick="tarToggleFechaNueva(${i})">${l}</button>`).join('')}
        </div>
        <input id="tar-nv-fecha-custom" type="date" class="tar-form-input" style="display:none;margin-top:8px" data-sin-default>
      </div>
      <div class="tar-form-grupo">
        <label class="tar-form-label">Asignada a (opcional)</label>
        <div class="tar-chips-persona">
          ${TAREAS_PERSONAS.map(p => `
            <button type="button" class="tar-chip-persona" data-usr="${p.usuario}"
              onclick="tarTogglePersonaNueva('${p.usuario}')">
              ${_esc(p.nombre)}
            </button>`).join('')}
        </div>
      </div>
      <div class="tar-form-grupo tar-urgente-row">
        <label class="tar-form-label" for="tar-nv-urgente">Es urgente</label>
        <label class="tar-switch">
          <input type="checkbox" id="tar-nv-urgente">
          <span class="tar-switch-track"></span>
        </label>
      </div>
    </div>
    <div class="tar-form-footer">
      <button id="tar-btn-crear" class="tar-btn-crear" onclick="tarCrearTarea()">Crear tarjeta</button>
      <div style="font-size:11px;color:var(--tar-txt-sec);margin-top:6px;text-align:center">
        Después agregás los pasos y lo que hay que comprar
      </div>
    </div>`;

  setTimeout(() => document.getElementById('tar-nv-titulo')?.focus(), 100);
}

function tarToggleSecNueva(id) {
  document.querySelectorAll('.tar-chip-sec').forEach(b => {
    b.classList.toggle('tar-chip-sec-sel', b.dataset.sec === id);
  });
}

function tarToggleFechaNueva(idx) {
  document.querySelectorAll('.tar-chip-fecha').forEach(b => {
    b.classList.toggle('tar-chip-fecha-sel', Number(b.dataset.idx) === idx);
  });
  const custom = document.getElementById('tar-nv-fecha-custom');
  if (custom) custom.style.display = idx === 4 ? '' : 'none';
}

function tarTogglePersonaNueva(usr) {
  document.querySelectorAll('.tar-chip-persona').forEach(b => {
    if (b.dataset.usr === usr) b.classList.toggle('tar-chip-persona-sel');
    else b.classList.remove('tar-chip-persona-sel');
  });
}

function _tarFechaDeChips() {
  const idx = Number(document.querySelector('.tar-chip-fecha-sel')?.dataset?.idx ?? 0);
  const hoy = hoyISO();
  if (idx === 0) return null;
  if (idx === 1) return hoy;
  if (idx === 2) {
    const d = new Date(); d.setDate(d.getDate() + 1);
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  }
  if (idx === 3) {
    const d = new Date(); d.setDate(d.getDate() + 7);
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  }
  return document.getElementById('tar-nv-fecha-custom')?.value || null;
}

let _tarCreando = false;

async function tarCrearTarea() {
  if (_tarCreando) return;
  const titulo = (document.getElementById('tar-nv-titulo')?.value || '').trim();
  if (!titulo) { toast('El título es obligatorio', 'var(--tierra)'); return; }

  const btnCrear = document.getElementById('tar-btn-crear');
  if (btnCrear) { btnCrear.disabled = true; btnCrear.textContent = 'Creando…'; }

  const secBtn = document.querySelector('.tar-chip-sec-sel');
  const seccion = secBtn?.dataset?.sec || _tarSeccionesVisibles()[0]?.id || 'mantenimiento';
  const fecha_limite = _tarFechaDeChips() || null;
  const personaBtn = document.querySelector('.tar-chip-persona-sel');
  const asignado_a = personaBtn?.dataset?.usr || null;
  const urgente = document.getElementById('tar-nv-urgente')?.checked || false;

  const payload = {
    titulo,
    seccion,
    prioridad: urgente ? 'urgente' : 'normal',
    fecha_limite: fecha_limite || null,
    asignado_a: asignado_a || null,
    creado_por: USUARIO?.usuario || null,
    estado: 'pendiente',
  };

  _tarCreando = true;
  const res = await _sbW('POST', 'tareas', payload, '?select=id', 'Crear tarea');
  _tarCreando = false;
  if (!res) {
    toast('No se pudo crear la tarea, probá de nuevo', 'var(--rojo)');
    if (btnCrear) { btnCrear.disabled = false; btnCrear.textContent = 'Crear tarjeta'; }
    return;
  }

  tarCerrarNueva();
  await cargarTareas();

  const nuevaId = Array.isArray(res) ? res[0]?.id : res?.id;
  if (nuevaId) tarSeleccionar(nuevaId);
}

// ── Detalle de tarjeta ────────────────────────────────────────────────────────
function _tarGuardarInputsDetalle() {
  return {
    paso: document.getElementById('tar-add-paso')?.value || '',
    item: document.getElementById('tar-add-item')?.value || '',
    cant: document.getElementById('tar-add-cant')?.value || '',
    lugar: document.getElementById('tar-add-lugar')?.value || '',
  };
}

function _tarRestaurarInputsDetalle(vals) {
  if (!vals) return;
  const paso = document.getElementById('tar-add-paso');
  if (paso && vals.paso) paso.value = vals.paso;
  const item = document.getElementById('tar-add-item');
  if (item && vals.item) {
    item.value = vals.item;
    const extra = document.getElementById('tar-compra-extra');
    if (extra && vals.item.trim()) extra.style.display = 'flex';
  }
  const cant = document.getElementById('tar-add-cant');
  if (cant && vals.cant) cant.value = vals.cant;
  const lugar = document.getElementById('tar-add-lugar');
  if (lugar && vals.lugar) lugar.value = vals.lugar;
}

function _tarRenderDetalle(t, optsExtra) {
  const cont = document.getElementById('tar-detalle-cont');
  if (!cont) return;

  const savedInputs = optsExtra?.preserveInputs ? _tarGuardarInputsDetalle() : null;

  const hoy = hoyISO();
  const sec = TAREAS_SECCIONES.find(s => s.id === t.seccion) || TAREAS_SECCIONES[0];
  const fechaInfo = tareaFechaLabel(t, hoy);
  const prog = tareaProgreso(t);
  const hecha = t.estado === 'hecha';
  const pasos = [...(t.tarea_pasos || [])].sort((a, b) => a.orden - b.orden);
  const compras = [...(t.tarea_compras || [])].sort((a, b) => a.orden - b.orden);
  const comprasSin = compras.filter(c => !c.comprado).length;

  const esCreador = !t.creado_por || t.creado_por === USUARIO?.usuario;
  const puedeEliminar = !hecha && (esCreador || esAdmin());

  let fechaHtml = '';
  if (fechaInfo) {
    const color = fechaInfo.vencida ? '#B42318' : (fechaInfo.hoy ? 'var(--bordo)' : 'var(--tar-txt)');
    fechaHtml = `<span class="tar-ficha-chip" style="color:${color}">${_esc(fechaInfo.texto)}</span>`;
  }

  cont.innerHTML = `
    <div class="tar-detalle-header" style="background:${sec.bg}">
      <div class="tar-detalle-chips">
        <span class="tar-chip" style="color:${sec.color};background:${sec.bg}">${sec.emoji} ${sec.label}</span>
        ${t.prioridad === 'urgente' ? '<span class="tar-chip tar-chip-urgente">⚠ Urgente</span>' : ''}
      </div>
      <div class="tar-detalle-titulo">${_esc(t.titulo)}</div>
      <div class="tar-detalle-fichas">
        ${fechaHtml}
        ${t.asignado_a ? `<span class="tar-ficha-chip">${_esc(tarPersonaNombre(t.asignado_a))}</span>` : ''}
      </div>
    </div>

    <div class="tar-detalle-body">
      ${t.descripcion ? `<div class="tar-bloque"><p style="font-size:14px;color:var(--tar-txt-sec)">${_esc(t.descripcion)}</p></div>` : ''}

      <div class="tar-bloque">
        <div class="tar-bloque-header">
          <span>Pasos</span>
          <span class="tar-bloque-cnt" id="tar-pasos-cnt"${prog ? '' : ' style="display:none"'}>${prog ? `${prog.hechos} de ${prog.total}` : ''}</span>
        </div>
        <div id="tar-pasos-lista">
          ${pasos.map(p => _tarHtmlPaso(p)).join('')}
        </div>
        ${!hecha ? `<form class="tar-add-row" onsubmit="event.preventDefault(); tarAgregarPaso(); return false">
          <span class="tar-add-icon">+</span>
          <input id="tar-add-paso" type="text" class="tar-add-input" placeholder="Agregar paso"
            autocomplete="off" enterkeyhint="done" autocapitalize="sentences">
          <button type="submit" class="tar-add-btn">Agregar</button>
        </form>` : ''}
      </div>

      <div class="tar-bloque">
        <div class="tar-bloque-header">
          <span>Para comprar</span>
          <span class="tar-bloque-cnt" id="tar-compras-cnt"${comprasSin ? '' : ' style="display:none"'}>${comprasSin ? `${comprasSin} sin comprar` : ''}</span>
        </div>
        <div id="tar-compras-lista">
          ${compras.map(c => _tarHtmlCompra(c)).join('')}
        </div>
        ${!hecha ? `<form onsubmit="event.preventDefault(); tarAgregarCompra(); return false">
          <div class="tar-add-row">
            <span class="tar-add-icon">+</span>
            <input id="tar-add-item" type="text" class="tar-add-input" placeholder="Agregar algo para comprar"
              autocomplete="off" enterkeyhint="done" autocapitalize="sentences">
            <button type="submit" class="tar-add-btn">Agregar</button>
          </div>
          <div class="tar-compra-extra" id="tar-compra-extra" style="display:none">
            <input id="tar-add-cant" type="text" class="tar-add-input" placeholder="Cantidad (opcional)"
              autocomplete="off" enterkeyhint="done">
            <input id="tar-add-lugar" type="text" class="tar-add-input" placeholder="Lugar (opcional)" list="tar-lugares-dl"
              enterkeyhint="done" autocapitalize="sentences">
          </div>
        </form>` : ''}
      </div>

      ${puedeEliminar ? `<div style="text-align:center;margin-top:8px">
        <button class="tar-btn-eliminar" onclick="tarEliminar('${t.id}')">🗑 Eliminar tarea</button>
      </div>` : ''}
    </div>

    <div class="tar-detalle-pie">
      ${!hecha
        ? `<button class="tar-btn-realizada" onclick="tarMarcarRealizada('${t.id}')">Marcar como realizada</button>`
        : `<div style="display:flex;gap:10px">
            <div style="flex:1;text-align:center;font-size:13px;color:var(--tar-txt-sec)">
              ✓ Realizada el ${t.completada_at ? fmtFechaCortaTar(t.completada_at.split('T')[0]) : ''}
              ${t.completada_por ? ` · ${_esc(tarPersonaNombre(t.completada_por))}` : ''}
            </div>
            <button class="tar-btn-reabrir" onclick="tarReabrir('${t.id}')">Reabrir</button>
          </div>`
      }
    </div>
  `;

  _tarActualizarBtnRealizada(t);

  const addItem = document.getElementById('tar-add-item');
  if (addItem) {
    addItem.addEventListener('input', () => {
      const extra = document.getElementById('tar-compra-extra');
      if (extra) extra.style.display = addItem.value.trim() ? 'flex' : 'none';
    });
  }

  if (savedInputs) _tarRestaurarInputsDetalle(savedInputs);
}

function _tarHtmlPaso(p) {
  const hecho = p.hecho;
  return `<div class="tar-item${hecho ? ' tar-item-hecho' : ''}">
    <label class="tar-check-wrap">
      <input type="checkbox" class="tar-check" ${hecho ? 'checked' : ''}
        onchange="tarTogglePaso('${p.id}',this.checked)">
      <span class="tar-check-box"></span>
    </label>
    <div class="tar-item-body">
      <span class="tar-item-txt">${_esc(p.texto)}</span>
      ${hecho && p.hecho_por ? `<span class="tar-item-meta">${_esc(tarPersonaNombre(p.hecho_por))} · ${fmtFechaHoraTar(p.hecho_at)}</span>` : ''}
    </div>
    <button class="tar-item-del" onclick="tarEliminarPaso('${p.id}')" title="Eliminar">×</button>
  </div>`;
}

function _tarHtmlCompra(c) {
  const comprado = c.comprado;
  const detalle = [c.cantidad, c.lugar_compra].filter(Boolean).join(' · ');
  return `<div class="tar-item${comprado ? ' tar-item-hecho' : ''}">
    <label class="tar-check-wrap">
      <input type="checkbox" class="tar-check" ${comprado ? 'checked' : ''}
        onchange="tarToggleCompra('${c.id}',this.checked)">
      <span class="tar-check-box"></span>
    </label>
    <div class="tar-item-body">
      <span class="tar-item-txt">${_esc(c.item)}</span>
      ${detalle ? `<span class="tar-item-meta">${_esc(detalle)}</span>` : ''}
    </div>
    <button class="tar-item-del" onclick="tarEliminarCompra('${c.id}')" title="Eliminar">×</button>
  </div>`;
}

function _tarActualizarBtnRealizada(t) {
  const btn = document.querySelector('.tar-btn-realizada');
  if (!btn) return;
  const pasos = t.tarea_pasos || [];
  const compras = t.tarea_compras || [];
  const todoHecho = pasos.every(p => p.hecho) && compras.every(c => c.comprado);
  btn.style.background = todoHecho ? '#2F5D2B' : 'var(--bordo)';
}

// ── Acciones de pasos ─────────────────────────────────────────────────────────
// Actualiza listas y contadores sin redibujar los formularios (el teclado del celular queda abierto)
function _tarRefrescarBloques(t) {
  _tarActualizarLugares();
  _tarRenderLista();
  if (t.id !== _tarSelId) return;
  const porOrden = (a, b) => a.orden - b.orden;
  const pasos = [...(t.tarea_pasos || [])].sort(porOrden);
  const compras = [...(t.tarea_compras || [])].sort(porOrden);
  const prog = tareaProgreso(t);
  const sin = compras.filter(c => !c.comprado).length;
  const poner = (id, html) => { const el = document.getElementById(id); if (el) el.innerHTML = html; return el; };
  poner('tar-pasos-lista', pasos.map(_tarHtmlPaso).join(''));
  poner('tar-compras-lista', compras.map(_tarHtmlCompra).join(''));
  const cp = poner('tar-pasos-cnt', prog ? `${prog.hechos} de ${prog.total}` : '');
  if (cp) cp.style.display = prog ? '' : 'none';
  const cc = poner('tar-compras-cnt', sin ? `${sin} sin comprar` : '');
  if (cc) cc.style.display = sin ? '' : 'none';
  _tarActualizarBtnRealizada(t);
}

// Orden del próximo ítem, contando las altas que todavía no respondieron
function _tarSigOrden(t, campo) {
  const clave = '_sig_' + campo;
  const orden = Math.max(t[clave] || 0, (t[campo] || []).length);
  t[clave] = orden + 1;
  return orden;
}

function _tarSumarFila(tareaId, campo, fila) {
  const t = _tarTodas.find(x => x.id === tareaId);
  if (!t) return;
  t[campo] = t[campo] || [];
  if (!t[campo].some(x => x.id === fila.id)) t[campo].push(fila);
  _tarRefrescarBloques(t);
}

// Devuelve al campo lo que no se pudo guardar, salvo que ya se esté escribiendo otra cosa
function _tarDevolverTexto(id, valor) {
  const el = document.getElementById(id);
  if (el && !el.value && valor) el.value = valor;
}

async function tarAgregarPaso() {
  const inp = document.getElementById('tar-add-paso');
  const texto = (inp?.value || '').trim();
  const tareaId = _tarSelId;
  const t = _tarTodas.find(x => x.id === tareaId);
  if (!texto || !t) return;

  const payload = { tarea_id: tareaId, texto, orden: _tarSigOrden(t, 'tarea_pasos'), creado_por: USUARIO?.usuario || null };
  inp.value = '';
  inp.focus();
  const res = await _sbW('POST', 'tarea_pasos', payload, '', 'Agregar paso');
  if (!res?.[0]) {
    toast('No se pudo agregar el paso', 'var(--rojo)');
    if (_tarSelId === tareaId) _tarDevolverTexto('tar-add-paso', texto);
    return;
  }
  _tarSumarFila(tareaId, 'tarea_pasos', res[0]);
}

async function tarTogglePaso(pasoId, checked) {
  const t = _tarTodas.find(x => x.id === _tarSelId);
  if (!t) return;
  const paso = (t.tarea_pasos || []).find(p => p.id === pasoId);
  if (!paso) return;
  const prev = paso.hecho;
  paso.hecho = checked;
  paso.hecho_at = checked ? new Date().toISOString() : null;
  paso.hecho_por = checked ? (USUARIO?.usuario || null) : null;
  _tarRenderDetalle(t, { preserveInputs: true });
  _tarRenderLista();

  const payload = {
    hecho: checked,
    hecho_at: checked ? new Date().toISOString() : null,
    hecho_por: checked ? (USUARIO?.usuario || null) : null,
  };
  const res = await _sbW('PATCH', 'tarea_pasos', payload, `?id=eq.${pasoId}`, 'Tachar paso');
  if (!res) {
    paso.hecho = prev; paso.hecho_at = null; paso.hecho_por = null;
    _tarRenderDetalle(t, { preserveInputs: true });
    _tarRenderLista();
    toast('No se pudo guardar, probá de nuevo', 'var(--rojo)');
  }
}

async function tarEliminarPaso(pasoId) {
  if (!confirm('¿Eliminar este paso?')) return;
  const res = await _sbW('DELETE', 'tarea_pasos', null, `?id=eq.${pasoId}`, 'Eliminar paso');
  if (!res) { toast('No se pudo eliminar', 'var(--rojo)'); return; }
  await cargarTareas();
  const t = _tarTodas.find(x => x.id === _tarSelId);
  if (t) { _tarRenderDetalle(t); _tarRenderLista(); }
}

// ── Acciones de compras ───────────────────────────────────────────────────────
async function tarAgregarCompra() {
  const inp = document.getElementById('tar-add-item');
  const cantEl = document.getElementById('tar-add-cant');
  const lugarEl = document.getElementById('tar-add-lugar');
  const item = (inp?.value || '').trim();
  const tareaId = _tarSelId;
  const t = _tarTodas.find(x => x.id === tareaId);
  if (!item || !t) return;
  const cantidad = (cantEl?.value || '').trim() || null;
  const lugar = (lugarEl?.value || '').trim() || null;
  const payload = { tarea_id: tareaId, item, cantidad, lugar_compra: lugar,
    orden: _tarSigOrden(t, 'tarea_compras'), creado_por: USUARIO?.usuario || null };

  inp.value = '';
  if (cantEl) cantEl.value = '';
  if (lugarEl) lugarEl.value = '';
  inp.focus();
  const extra = document.getElementById('tar-compra-extra');
  if (extra) extra.style.display = 'none';

  const res = await _sbW('POST', 'tarea_compras', payload, '', 'Agregar compra');
  if (!res?.[0]) {
    toast('No se pudo agregar', 'var(--rojo)');
    if (_tarSelId === tareaId) {
      _tarDevolverTexto('tar-add-item', item);
      _tarDevolverTexto('tar-add-cant', cantidad);
      _tarDevolverTexto('tar-add-lugar', lugar);
      if (extra) extra.style.display = 'flex';
    }
    return;
  }
  _tarSumarFila(tareaId, 'tarea_compras', res[0]);
}

async function tarToggleCompra(compraId, checked) {
  const t = _tarTodas.find(x => x.id === _tarSelId);
  if (!t) return;
  const compra = (t.tarea_compras || []).find(c => c.id === compraId);
  if (!compra) return;
  const prev = compra.comprado;
  compra.comprado = checked;
  _tarRenderDetalle(t, { preserveInputs: true });
  _tarRenderLista();

  const payload = {
    comprado: checked,
    comprado_at: checked ? new Date().toISOString() : null,
    comprado_por: checked ? (USUARIO?.usuario || null) : null,
  };
  const res = await _sbW('PATCH', 'tarea_compras', payload, `?id=eq.${compraId}`, 'Tachar compra');
  if (!res) {
    compra.comprado = prev;
    _tarRenderDetalle(t, { preserveInputs: true });
    _tarRenderLista();
    toast('No se pudo guardar, probá de nuevo', 'var(--rojo)');
  }
}

async function tarEliminarCompra(compraId) {
  if (!confirm('¿Eliminar este ítem?')) return;
  const res = await _sbW('DELETE', 'tarea_compras', null, `?id=eq.${compraId}`, 'Eliminar ítem');
  if (!res) { toast('No se pudo eliminar', 'var(--rojo)'); return; }
  await cargarTareas();
  const t = _tarTodas.find(x => x.id === _tarSelId);
  if (t) { _tarRenderDetalle(t); _tarRenderLista(); }
}

// ── Marcar realizada / reabrir ────────────────────────────────────────────────
async function tarMarcarRealizada(tareaId) {
  const t = _tarTodas.find(x => x.id === tareaId);
  if (!t) return;

  const pasosPend = (t.tarea_pasos || []).filter(p => !p.hecho).length;
  const comprasPend = (t.tarea_compras || []).filter(c => !c.comprado).length;
  const total = pasosPend + comprasPend;
  if (total > 0) {
    const partes = [];
    if (pasosPend) partes.push(`${pasosPend} paso${pasosPend > 1 ? 's' : ''} sin hacer`);
    if (comprasPend) partes.push(`${comprasPend} compra${comprasPend > 1 ? 's' : ''} sin tachar`);
    if (!confirm(`Quedan ${partes.join(' y ')}. ¿Marcar como realizada igual?`)) return;
  }

  const payload = {
    estado: 'hecha',
    completada_at: new Date().toISOString(),
    completada_por: USUARIO?.usuario || null,
  };
  const res = await _sbW('PATCH', 'tareas', payload, `?id=eq.${tareaId}`, 'Marcar realizada');
  if (!res) { toast('No se pudo guardar, probá de nuevo', 'var(--rojo)'); return; }
  await cargarTareas();
  const updated = _tarTodas.find(x => x.id === tareaId);
  if (updated) _tarRenderDetalle(updated);
  _tarRenderLista();
}

async function tarReabrir(tareaId) {
  const payload = { estado: 'pendiente', completada_at: null, completada_por: null };
  const res = await _sbW('PATCH', 'tareas', payload, `?id=eq.${tareaId}`, 'Reabrir tarea');
  if (!res) { toast('No se pudo reabrir', 'var(--rojo)'); return; }
  await cargarTareas();
  const updated = _tarTodas.find(x => x.id === tareaId);
  if (updated) _tarRenderDetalle(updated);
  _tarRenderLista();
}

// ── Eliminar tarjeta ──────────────────────────────────────────────────────────
async function tarEliminar(tareaId) {
  if (!confirm('¿Eliminar esta tarea y todos sus pasos y compras?')) return;
  const res = await _sbW('DELETE', 'tareas', null, `?id=eq.${tareaId}`, 'Eliminar tarea');
  if (!res) { toast('No se pudo eliminar', 'var(--rojo)'); return; }
  _tarSelId = null;
  tarVolverLista();
  await cargarTareas();
}

// ── Layout responsive ─────────────────────────────────────────────────────────
function _tarAjustarLayout() {
  const isMobile = window.innerWidth <= 768;
  const fab = document.getElementById('tar-fab');
  const btnDesk = document.getElementById('tar-btn-nueva-desk');
  const backRow = document.getElementById('tar-back-row-mobile');
  if (fab) fab.style.display = isMobile ? '' : 'none';
  if (btnDesk) btnDesk.style.display = isMobile ? 'none' : '';
  if (backRow) backRow.style.display = isMobile ? '' : 'none';
}
window.addEventListener('resize', _tarAjustarLayout);

// ── Recarga al volver a la pestaña ────────────────────────────────────────────
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && document.getElementById('section-tareas')?.classList?.contains('active')) {
    cargarTareas();
  }
});
