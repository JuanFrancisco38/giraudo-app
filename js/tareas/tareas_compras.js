// tareas_compras.js — T2: Lista de compras
'use strict';

// ── Estado ────────────────────────────────────────────────────────────────────
let _tcOverlayAbierto = false;

// ── Entrada (reemplaza el stub tarAbrirCompras) ───────────────────────────────
function tarAbrirCompras() {
  _tcOverlayAbierto = true;
  _tcRender();
  const overlay = document.getElementById('tc-overlay');
  if (overlay) overlay.style.display = 'flex';
}

function tarCerrarCompras() {
  _tcOverlayAbierto = false;
  const overlay = document.getElementById('tc-overlay');
  if (overlay) overlay.style.display = 'none';
}

// ── Render principal ──────────────────────────────────────────────────────────
function _tcRender() {
  const cont = document.getElementById('tc-cont');
  if (!cont) return;

  const grupos = comprasAgrupar(_tarTareasVisibles());
  const totalItems = grupos.reduce((s, g) => s + g.items.length, 0);

  if (!totalItems) {
    cont.innerHTML = `
      <div class="tc-empty">
        <div style="font-size:48px;margin-bottom:16px">🛒</div>
        <p style="font-size:16px;font-weight:600;margin:0 0 8px">No hay nada por comprar</p>
        <p style="font-size:14px;color:var(--tar-txt-sec);margin:0">Agregá ítems desde las tarjetas</p>
      </div>`;
    _tcActualizarBotones(0);
    return;
  }

  cont.innerHTML = grupos.map(g => _tcHtmlGrupo(g)).join('');
  _tcActualizarBotones(totalItems);
}

function _tcHtmlGrupo(g) {
  return `
    <div class="tc-grupo">
      <div class="tc-grupo-header">
        <span class="tc-lugar">${_esc(g.lugar)}</span>
        <span class="tc-lugar-cnt">${g.items.length}</span>
      </div>
      ${g.items.map(c => _tcHtmlItem(c)).join('')}
    </div>`;
}

function _tcHtmlItem(c) {
  const cant = c.cantidad ? `<span class="tc-item-cant">${_esc(c.cantidad)}</span>` : '';
  const tarea = `<span class="tc-item-tarea">${_esc(c._tareaTitulo)}</span>`;
  return `<div class="tc-item">
    <label class="tar-check-wrap" style="flex-shrink:0">
      <input type="checkbox" class="tar-check" onchange="tcToggleItem('${c.id}',this.checked)">
      <span class="tar-check-box"></span>
    </label>
    <div class="tc-item-body">
      <div class="tc-item-top">${cant}<span class="tc-item-nombre">${_esc(c.item)}</span></div>
      ${tarea}
    </div>
  </div>`;
}

function _tcActualizarBotones(total) {
  const footer = document.getElementById('tc-footer');
  if (!footer) return;
  if (!total) {
    footer.style.display = 'none';
    return;
  }
  footer.style.display = '';
}

// ── Tildar ítem (también tacha en la tarjeta) ─────────────────────────────────
async function tcToggleItem(compraId, checked) {
  // Actualización optimista en _tarTodas
  let tareaRef = null;
  for (const t of _tarTodas) {
    const c = (t.tarea_compras || []).find(x => x.id === compraId);
    if (c) {
      c.comprado = checked;
      tareaRef = t;
      break;
    }
  }

  _tcRender();
  _tarRenderContadorCompras(); // actualizar el botón del carrito en la lista

  const payload = {
    comprado: checked,
    comprado_at: checked ? new Date().toISOString() : null,
    comprado_por: checked ? (USUARIO?.usuario || null) : null,
  };
  const res = await _sbW('PATCH', 'tarea_compras', payload, `?id=eq.${compraId}`, 'Tachar compra');
  if (!res) {
    // Revertir
    if (tareaRef) {
      const c = (tareaRef.tarea_compras || []).find(x => x.id === compraId);
      if (c) c.comprado = !checked;
    }
    _tcRender();
    _tarRenderContadorCompras();
    toast('No se pudo guardar, probá de nuevo', 'var(--rojo)');
    return;
  }

  // Si la tarjeta seleccionada en el detalle es la misma, actualizar detalle también
  if (tareaRef && tareaRef.id === _tarSelId) {
    _tarRenderDetalle(tareaRef, { preserveInputs: true });
    _tarRenderLista();
  }
}

// ── Mandar por WhatsApp ───────────────────────────────────────────────────────
function tcMandarWhatsApp() {
  const grupos = comprasAgrupar(_tarTareasVisibles());
  if (!grupos.length) return;
  const hoy = new Date();
  const fechaTxt = `${String(hoy.getDate()).padStart(2,'0')}/${String(hoy.getMonth()+1).padStart(2,'0')}/${hoy.getFullYear()}`;
  const txt = comprasTextoWhatsApp(grupos, fechaTxt);
  const encoded = encodeURIComponent(txt);
  window.open(`https://wa.me/?text=${encoded}`, '_blank');
}

// ── Copiar al portapapeles ────────────────────────────────────────────────────
async function tcCopiar() {
  const grupos = comprasAgrupar(_tarTareasVisibles());
  if (!grupos.length) return;
  const hoy = new Date();
  const fechaTxt = `${String(hoy.getDate()).padStart(2,'0')}/${String(hoy.getMonth()+1).padStart(2,'0')}/${hoy.getFullYear()}`;
  const txt = comprasTextoWhatsApp(grupos, fechaTxt);
  try {
    await navigator.clipboard.writeText(txt);
    toast('Lista copiada al portapapeles', '#2F5D2B');
  } catch {
    toast('No se pudo copiar, intentá de nuevo', 'var(--rojo)');
  }
}

// ── Anotar algo para comprar (crea/usa tarjeta "Compras varias") ──────────────
let _tcAnotando = false;

async function tcAnotarItem() {
  const inp = document.getElementById('tc-anotar-input');
  const item = (inp?.value || '').trim();
  if (!item || _tcAnotando) return;
  inp.value = '';
  inp.focus();
  _tcAnotando = true;
  try {
    if (!await _tcGuardarItem(item) && !inp.value) inp.value = item;
  } finally {
    _tcAnotando = false;
  }
}

async function _tcGuardarItem(item) {

  // Elegir sección para "Compras varias": compras si visible, si no la primera visible
  const secsVis = _tarSeccionesVisibles();
  const secParaCompras = secsVis.find(s => s.id === 'compras')?.id || secsVis[0]?.id || 'compras';

  // Buscar tarjeta "Compras varias" entre las tareas visibles, estado pendiente
  let tarjeta = _tarTareasVisibles().find(t =>
    t.seccion === secParaCompras && t.titulo === 'Compras varias' && t.estado === 'pendiente'
  );

  if (!tarjeta) {
    // Crear la tarjeta
    const res = await _sbW('POST', 'tareas', {
      titulo: 'Compras varias',
      seccion: secParaCompras,
      prioridad: 'normal',
      estado: 'pendiente',
      creado_por: USUARIO?.usuario || null,
    }, '?select=id', 'Crear tarjeta Compras varias');
    if (!res) { toast('No se pudo crear la tarjeta', 'var(--rojo)'); return false; }
    const nuevaId = Array.isArray(res) ? res[0]?.id : res?.id;
    await cargarTareas();
    tarjeta = _tarTodas.find(t => t.id === nuevaId);
    if (!tarjeta) { toast('No se pudo crear la tarjeta', 'var(--rojo)'); return false; }
  }

  const orden = (tarjeta.tarea_compras?.length || 0);
  const payload = {
    tarea_id: tarjeta.id,
    item,
    orden,
    creado_por: USUARIO?.usuario || null,
  };
  const res2 = await _sbW('POST', 'tarea_compras', payload, '', 'Anotar compra');
  if (!res2) { toast('No se pudo agregar', 'var(--rojo)'); return false; }
  await cargarTareas();
  _tcRender();
  return true;
}
