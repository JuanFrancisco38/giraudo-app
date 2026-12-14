let tarifasTrabajos = [];
let tablaPrecios = []; // precios corregidos desde tabla_precios

async function cargarTarifas() {
  tarifasTrabajos = await sb('GET', 'tarifas_trabajos', '', '?order=tipo') || [];
  renderTarifas();
}

function renderTarifas() {
  const tbody = document.getElementById('tabla-tarifas');
  if (!tbody) return;
  if (!tarifasTrabajos.length) {
    tbody.innerHTML = `<tr><td colspan="3"><div class="empty-state"><div class="icon">💲</div><h3>Sin tarifas cargadas</h3></div></td></tr>`;
    return;
  }
  const TIPOS_POR_ROLLO_LOTES = new Set(['Enrollado', 'enrollado']);
  tbody.innerHTML = tarifasTrabajos.map(t => {
    const unidad = TIPOS_POR_ROLLO_LOTES.has(t.tipo) ? '$/rollo' : '$/ha';
    return `<tr>
      <td>${t.tipo}</td>
      <td>${t.tarifa_ha ? fmtMonto(t.tarifa_ha, 'ARS') + ' <span style="font-size:10px;color:#888">' + unidad + '</span>' : '—'}</td>
      <td><button class="btn btn-secondary" style="padding:4px 8px;font-size:12px" onclick="borrarTarifaTrabajo('${t.id}')">🗑️</button></td>
    </tr>`;
  }).join('');
}

async function guardarTarifaTrabajo() {
  const data = {
    tipo: document.getElementById('tar-tipo').value,
    tarifa_ha: parseFloat(document.getElementById('tar-precio').value) || null
  };
  const r = await sb('POST', 'tarifas_trabajos', data);
  if (r) {
    toast('✅ Tarifa registrada');
    toggleForm('form-tarifa');
    document.getElementById('tar-precio').value = '';
    cargarTarifas();
    renderLotes();
  } else toast('❌ Error', 'var(--rojo)');
}

async function borrarTarifaTrabajo(id) {
  if (!confirm('¿Borrar esta tarifa?')) return;
  await sb('DELETE', 'tarifas_trabajos', '', `?id=eq.${id}`);
  toast('🗑️ Tarifa borrada');
  cargarTarifas();
  renderLotes();
}

let lotesData = [];
let trabajosParaLotes = [];
let boletasParaLotes = [];
let liqGranosParaLotes = [];

async function cargarDatosCostosInsumos() {
  if (boletasParaLotes.length) return;
  const boletas = await sb('GET', 'boletas', '');
  boletasParaLotes = (boletas || []).filter(b => {
    try { return JSON.parse(b.observaciones || '{}').tipo_factura === 'recibida'; } catch(e) { return false; }
  });
}

let todosLotesGestion = [];

async function cargarLotes() {
  todosLotesGestion = await sb('GET', 'lotes', '', '?propietario_id=is.null&activo=eq.true&order=campo,lote') || [];
  renderGestionLotes();

  const [lotes, trabajos, boletas, liqs, precios] = await Promise.all([
    sb('GET', 'lotes', '', '?propietario_id=is.null&activo=eq.true&order=campo,lote'),
    sb('GET', 'trabajos_agricolas', '', '?tipo=neq.alimentacion'),
    sb('GET', 'boletas', ''),
    sb('GET', 'liquidaciones_granos', ''),
    sb('GET', 'tabla_precios', '', '')
  ]);
  lotesData = lotes || [];
  trabajosParaLotes = trabajos || [];
  boletasParaLotes = (boletas || []).filter(b => {
    try { return JSON.parse(b.observaciones || '{}').tipo_factura === 'recibida'; } catch(e) { return false; }
  });
  liqGranosParaLotes = liqs || [];
  tablaPrecios = precios || [];
  cargarTarifas();
  renderLotes();
}

function parseNumeroDeTexto(str) {
  const m = String(str || '').match(/[\d.,]+/);
  if (!m) return 0;
  let s = m[0];
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  return parseFloat(s) || 0;
}

function parseUnidadDeTexto(str) {
  const m = String(str || '').match(/[a-zA-Z]+/);
  return m ? m[0].toLowerCase() : '';
}

const EQUIVALENCIAS_UNIDAD = { kg:'kg', kgs:'kg', kilo:'kg', kilos:'kg', gr:'gr', grs:'gr', gramo:'gr', gramos:'gr', g:'gr', lt:'lt', lts:'lt', litro:'lt', litros:'lt', l:'lt', cc:'cc', ml:'cc', tn:'tn', ton:'tn', tonelada:'tn', toneladas:'tn' };
const FACTORES_A_BASE = { kg: 1, gr: 0.001, tn: 1000, lt: 1, cc: 0.001 };

function convertirCantidad(cantidad, unidadOrigen, unidadDestino) {
  const uo = EQUIVALENCIAS_UNIDAD[unidadOrigen] || unidadOrigen;
  const ud = EQUIVALENCIAS_UNIDAD[unidadDestino] || unidadDestino;
  if (!uo || !ud || uo === ud) return cantidad;
  const fo = FACTORES_A_BASE[uo], fd = FACTORES_A_BASE[ud];
  if (!fo || !fd) return cantidad;
  return cantidad * fo / fd;
}

function normalizarTexto(s) {
  return (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
}

function normalizarCampania(c) { return (c || '').split('/').map(p => p.trim().slice(-2)).join('/'); }

function campaniaAnio(c) { return parseInt(normalizarCampania(c).split('/')[0], 10) || 0; }

function buscarCostoUnitarioInsumo(descripcion, campania) {
  if (!descripcion) return null;
  const needle = normalizarTexto(descripcion);
  if (needle.length < 3) return null;

  // Primero buscar en tabla_precios (precios corregidos)
  const tc = (() => { try { return parseFloat(localStorage.getItem('tc_dolar') || '0') || 1; } catch(e) { return 1; } })();
  const campN = normalizarCampania(campania);
  const matchesTP = tablaPrecios.filter(p => normalizarTexto(p.producto || '').includes(needle));
  if (matchesTP.length) {
    const deCampania = matchesTP.filter(p => normalizarCampania(p.campania) === campN);
    let lista;
    if (deCampania.length) {
      lista = deCampania;
    } else {
      // Sin datos para esta campaña → usar la campaña más reciente disponible
      const camps = [...new Set(matchesTP.map(p => normalizarCampania(p.campania)).filter(Boolean))];
      camps.sort((a, b) => campaniaAnio(b) - campaniaAnio(a));
      const masReciente = camps[0];
      lista = masReciente ? matchesTP.filter(p => normalizarCampania(p.campania) === masReciente) : matchesTP;
    }
    const precios = lista.map(p => {
      const precio = p.moneda === 'USD' ? (p.precio || 0) * tc : (p.precio || 0);
      return { precio, unidad: EQUIVALENCIAS_UNIDAD[(p.unidad || '').toLowerCase()] || (p.unidad || '').toLowerCase() };
    }).filter(p => p.precio > 0);
    if (precios.length) {
      return {
        precio: precios.reduce((s, x) => s + x.precio, 0) / precios.length,
        unidad: precios.find(x => x.unidad)?.unidad || ''
      };
    }
  }

  // Fallback: buscar en boletas
  const porCampania = {};
  boletasParaLotes.forEach(b => {
    if (!normalizarTexto(b.concepto).includes(needle)) return;
    let obs;
    try { obs = JSON.parse(b.observaciones || '{}'); } catch(e) { return; }
    if (!obs.costo_unitario) return;
    const camp = obtenerCampaniaDeBoleta(b, obs);
    if (!camp) return;
    const precio = obs.moneda_costo === 'USD' ? obs.costo_unitario * (obs.tipo_cambio || 1) : obs.costo_unitario;
    const unidad = EQUIVALENCIAS_UNIDAD[(obs.unidad || '').toLowerCase()] || (obs.unidad || '').toLowerCase();
    if (!porCampania[camp]) porCampania[camp] = [];
    porCampania[camp].push({ precio, unidad });
  });

  const promediar = lista => ({
    precio: lista.reduce((s, x) => s + x.precio, 0) / lista.length,
    unidad: lista.find(x => x.unidad)?.unidad || ''
  });

  if (porCampania[campN]) return promediar(porCampania[campN]);

  // Sin facturas de esta campaña: usar el promedio de la campaña anterior más reciente que tenga datos.
  const anioTarget = campaniaAnio(campania);
  const anteriores = Object.keys(porCampania).filter(c => campaniaAnio(c) <= anioTarget).sort((a, b) => campaniaAnio(b) - campaniaAnio(a));
  const candidatas = anteriores.length ? anteriores : Object.keys(porCampania).sort((a, b) => campaniaAnio(a) - campaniaAnio(b));
  if (!candidatas.length) return null;
  return promediar(porCampania[candidatas[0]]);
}

function obtenerCampaniaDeBoleta(b, obs) {
  if (obs.campania) return normalizarCampania(obs.campania);
  const m = (b.concepto || '').match(/(20)?(\d{2})\s*[\/\-]\s*(20)?(\d{2})/);
  if (m) return `${m[2]}/${m[4]}`;
  if (b.fecha) {
    const f = new Date(b.fecha);
    const anio = f.getFullYear() % 100;
    const mes = f.getMonth() + 1;
    return mes >= 7 ? `${anio}/${anio + 1}` : `${anio - 1}/${anio}`;
  }
  return '';
}

const POOLS_ARRENDAMIENTO = [
  { campos: ['Don Alfredo (Azcona)'], proveedorMatch: 'azcona', hectareasTotales: 278 },
  { campos: ['Doña Vica', 'Sant-Yago'], excluirProveedor: 'azcona', hectareasTotales: 490 }
];

function poolDeCampo(campo) { return POOLS_ARRENDAMIENTO.find(p => p.campos.includes(campo)); }

function costoArrendamientoLote(campo, hectareasLote, campania) {
  const pool = poolDeCampo(campo);
  if (!pool || !hectareasLote) return 0;
  const campN = normalizarCampania(campania);
  const total = boletasParaLotes.reduce((s, b) => {
    if (b.categoria !== 'Arrendamientos Rurales') return s;
    const prov = (b.proveedor || '').toLowerCase();
    if (pool.proveedorMatch && !prov.includes(pool.proveedorMatch)) return s;
    if (pool.excluirProveedor && prov.includes(pool.excluirProveedor)) return s;
    let obs;
    try { obs = JSON.parse(b.observaciones || '{}'); } catch(e) { obs = {}; }
    if (obtenerCampaniaDeBoleta(b, obs) !== campN) return s;
    return s + (parseFloat(b.monto) || 0);
  }, 0);
  return (total / pool.hectareasTotales) * hectareasLote;
}

function precioPromedioGrano(grano, campania) {
  const filtradas = liqGranosParaLotes.filter(l => (l.grano || '').toLowerCase() === (grano || '').toLowerCase() && l.campania === campania && l.precio_tt);
  if (!filtradas.length) return null;
  const prom = filtradas.reduce((s, l) => s + parseFloat(l.precio_tt), 0) / filtradas.length;
  return prom / 1000;
}

function calcularResumenLote(campo, lote, campania, hectareasLote) {
  const trabs = trabajosParaLotes.filter(t => t.campo === campo && String(t.lote) === String(lote) && t.campania === campania);
  const costoArrendamiento = costoArrendamientoLote(campo, hectareasLote, campania);

  let costoInsumos = 0, sinPrecio = 0;
  const tarifaPorTipo = {};
  tarifasTrabajos.forEach(t => tarifaPorTipo[t.tipo] = t.tarifa_ha);
  const headersContados = new Set();
  let costoTarifas = 0;

  let ingresoRendimiento = 0;
  const rendimientos = [];

  trabs.forEach(t => {
    if (t.descripcion && (t.dosis || t.consumo_total)) {
      if (t.costo_total != null) {
        costoInsumos += t.costo_total;
      } else {
        let cantidad = parseNumeroDeTexto(t.consumo_total) || parseNumeroDeTexto(t.dosis) * (t.hectareas || 0);
        const unidadTrabajo = parseUnidadDeTexto(t.consumo_total) || parseUnidadDeTexto(t.dosis);
        const precioUnit = t.precio_unitario != null ? t.precio_unitario : (() => {
          const r = buscarCostoUnitarioInsumo(t.descripcion, campania);
          if (r && unidadTrabajo && r.unidad) cantidad = convertirCantidad(cantidad, unidadTrabajo, r.unidad);
          return r ? r.precio : null;
        })();
        if (precioUnit && cantidad) costoInsumos += precioUnit * cantidad;
        else sinPrecio++;
      }
    }
    const headerKey = `${t.fecha}|${t.tipo}`;
    if (t.contratista === 'Propio' && tarifaPorTipo[t.tipo] && !headersContados.has(headerKey)) {
      headersContados.add(headerKey);
      costoTarifas += tarifaPorTipo[t.tipo] * (t.hectareas || 0);
    }
    if (t.rendimiento) {
      const precio = t.precio_rendimiento || precioPromedioGrano(t.cultivo, campania);
      if (precio) ingresoRendimiento += t.rendimiento * precio;
      rendimientos.push(`${fmtNum(t.rendimiento)} ${t.rendimiento_unidad || ''} (${t.cultivo || t.tipo})`);
    }
  });

  const margenBruto = ingresoRendimiento - costoInsumos - costoTarifas - costoArrendamiento;
  return { cantTrabajos: trabs.length, costoInsumos, costoTarifas, costoArrendamiento, sinPrecio, ingresoRendimiento, rendimientos, margenBruto };
}

const colorPorCampo = { 'Don Alfredo (Azcona)': 'bordo', 'Doña Vica': 'cielo', 'Sant-Yago': 'tierra' };

let loteSeleccionado = null;

function verDetalleLote(campo, lote) {
  const key = `${campo}|${lote}`;
  loteSeleccionado = loteSeleccionado === key ? null : key;
  renderLotes();
  if (loteSeleccionado) {
    document.getElementById('lotes-detalle').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

function renderLotes() {
  const cont = document.getElementById('lotes-cards');
  if (!cont) return;
  const campania = document.getElementById('lotes-campania')?.value || '25/26';
  if (!lotesData.length) {
    cont.innerHTML = '<div class="empty-state"><div class="icon">🗺️</div><h3>Sin lotes cargados</h3></div>';
    return;
  }
  // Agrupar por campo
  const grupos = {};
  lotesData.forEach(l => {
    if (!grupos[l.campo]) grupos[l.campo] = [];
    grupos[l.campo].push(l);
  });

  cont.innerHTML = Object.entries(grupos).map(([campo, lotes]) => {
    const color = colorPorCampo[campo] || 'gray';
    const cards = lotes.map(l => {
      const key = `${l.campo}|${l.lote}`;
      const r = calcularResumenLote(l.campo, l.lote, campania, l.hectareas);
      const margenColor = r.margenBruto > 0 ? 'var(--verde)' : (r.margenBruto < 0 ? 'var(--rojo)' : 'var(--texto-suave)');
      const seleccionado = loteSeleccionado === key;
      return `<div onclick="verDetalleLote('${l.campo}', '${l.lote}')" style="cursor:pointer;background:var(--${color}-claro,#f5f5f5);border:2px solid ${seleccionado ? 'var(--' + color + ')' : 'var(--gris-borde)'};border-radius:8px;padding:14px;min-width:0">
        <div style="font-weight:600;font-size:13px;color:var(--${color});margin-bottom:4px">Lote ${l.lote}</div>
        <div style="font-size:12px;color:var(--texto-suave);margin-bottom:8px">${l.hectareas || '—'} has · ${l.tenencia || '—'}</div>
        <div style="font-size:12px;line-height:1.6">
          <div>Trabajos registrados: <strong>${r.cantTrabajos}</strong></div>
          <div>Costo insumos: <strong>${r.costoInsumos ? fmtMonto(r.costoInsumos, 'ARS') : '—'}</strong>${r.sinPrecio ? ` <span style="color:var(--tierra)">(${r.sinPrecio} sin precio)</span>` : ''}</div>
          <div>Costo trabajos propios: <strong>${r.costoTarifas ? fmtMonto(r.costoTarifas, 'ARS') : '—'}</strong></div>
          <div>Costo arrendamiento: <strong>${r.costoArrendamiento ? fmtMonto(r.costoArrendamiento, 'ARS') : '—'}</strong></div>
          <div>Rendimiento: <strong>${r.rendimientos.length ? r.rendimientos.join(', ') : '—'}</strong></div>
          <div>Ingreso estimado: <strong>${r.ingresoRendimiento ? fmtMonto(r.ingresoRendimiento, 'ARS') : '—'}</strong></div>
        </div>
        <div style="font-weight:600;font-size:13px;margin-top:8px;color:${margenColor}">Margen bruto estimado: ${fmtMonto(r.margenBruto, 'ARS')}</div>
      </div>`;
    }).join('');

    return `<div style="margin-bottom:20px">
      <div style="font-weight:700;font-size:13px;color:var(--${color});margin-bottom:8px;padding-left:2px;text-transform:uppercase;letter-spacing:0.5px">📍 ${campo}</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px">${cards}</div>
    </div>`;
  }).join('');

  renderDetalleLote(campania);
}

function inputEditableLote(id, campo, valor, ancho, placeholder) {
  return `<input type="text" value="${valor || ''}" placeholder="${placeholder || ''}" style="width:${ancho}px;border:1px solid var(--gris-borde);border-radius:4px;padding:3px 5px;font-size:12px" onchange="editarCampoTrabajoLote('${id}', '${campo}', this.value)">`;
}

async function editarCampoTrabajoLote(id, campo, valor) {
  const t = trabajosParaLotes.find(x => x.id === id);
  if (t) t[campo] = valor;
  const r = await sb('PATCH', 'trabajos_agricolas', { [campo]: valor }, `?id=eq.${id}`);
  if (r) toast('✅ Actualizado');
  else toast('❌ Error al actualizar', 'var(--rojo)');
  renderLotes();
}

function renderDetalleLote(campania) {
  const cont = document.getElementById('lotes-detalle');
  if (!cont) return;
  if (!loteSeleccionado) { cont.innerHTML = ''; return; }
  const [campo, lote] = loteSeleccionado.split('|');
  const trabs = trabajosParaLotes
    .filter(t => t.campo === campo && String(t.lote) === String(lote) && t.campania === campania)
    .sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
  const colors = {Siembra:'green',Pulverización:'blue',Fertilización:'yellow',Cosecha:'tierra',Henificación:'bordo'};
  cont.innerHTML = `<div class="card">
    <div class="card-header"><h3>🌾 Trabajos — ${campo}, Lote ${lote} (Campaña ${campania})</h3>
      <button class="btn btn-secondary" style="padding:4px 10px;font-size:12px" onclick="verDetalleLote('${campo}','${lote}')">✕ Cerrar</button>
    </div>
    <div class="table-wrap"><table><thead><tr><th>Fecha</th><th>Tipo</th><th>Cultivo</th><th>Contratista</th><th>Insumo</th><th>Dosis</th><th>Consumo total</th><th>$ Unitario</th><th>$ Total</th></tr></thead>
    <tbody>${trabs.length ? trabs.map(t => {
      let cantidad = parseNumeroDeTexto(t.consumo_total) || parseNumeroDeTexto(t.dosis) * (t.hectareas || 0);
      const unidadTrabajo = parseUnidadDeTexto(t.consumo_total) || parseUnidadDeTexto(t.dosis);
      const r = t.descripcion ? buscarCostoUnitarioInsumo(t.descripcion, campania) : null;
      if (r && unidadTrabajo && r.unidad) cantidad = convertirCantidad(cantidad, unidadTrabajo, r.unidad);
      const costoUnit = t.precio_unitario != null ? t.precio_unitario : (r ? r.precio : null);
      const costoTotal = t.costo_total != null ? t.costo_total : (costoUnit && cantidad ? costoUnit * cantidad : null);
      return `
      <tr>
        <td>${fmtFecha(t.fecha)}</td>
        <td><span class="badge badge-${colors[t.tipo] || 'gray'}">${t.tipo}</span></td>
        <td>${inputEditableLote(t.id, 'cultivo', t.cultivo, 70)}</td>
        <td>${inputEditableLote(t.id, 'contratista', t.contratista, 80)}</td>
        <td>${inputEditableLote(t.id, 'descripcion', t.descripcion, 130)}</td>
        <td>${inputEditableLote(t.id, 'dosis', t.dosis, 80, 'Ej: 3 lt/ha')}</td>
        <td>${inputEditableLote(t.id, 'consumo_total', t.consumo_total, 80, 'Ej: 270 lts')}</td>
        <td>${costoUnit ? fmtMonto(costoUnit, 'ARS') : '—'}</td>
        <td>${costoTotal ? fmtMonto(costoTotal, 'ARS') : '—'}</td>
      </tr>`;
    }).join('') : `<tr><td colspan="9"><div class="empty-state"><div class="icon">🌾</div><h3>Sin trabajos en este lote para esta campaña</h3></div></td></tr>`}</tbody></table></div>
  </div>`;
}

function renderGestionLotes() {
  const el = document.getElementById('lotes-gestion-lista');
  if (!el) return;
  if (!todosLotesGestion.length) { el.innerHTML = '<p style="color:var(--texto-suave)">Sin lotes cargados.</p>'; return; }
  const grupos = {};
  todosLotesGestion.forEach(l => {
    if (!grupos[l.campo]) grupos[l.campo] = [];
    grupos[l.campo].push(l);
  });
  el.innerHTML = Object.entries(grupos).map(([campo, lotes]) => `
    <div style="margin-bottom:10px">
      <div style="font-weight:600;font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--texto-suave);margin-bottom:4px">${campo}</div>
      <div style="display:flex;flex-wrap:wrap;gap:6px">
        ${lotes.map(l => {
          const inactivo = l.activo === false;
          return `<span style="display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:6px;font-size:12px;border:1px solid var(--gris-borde);background:${inactivo ? 'var(--gris-fondo,#f5f5f5)' : 'var(--bg)'};opacity:${inactivo ? '.6' : '1'}">
            <span style="${inactivo ? 'text-decoration:line-through;color:var(--texto-suave)' : ''}">Lote ${l.lote}${l.hectareas ? ' · ' + l.hectareas + ' ha' : ''}</span>
            <button onclick="toggleActivoLote('${l.id}', ${!inactivo})" style="border:none;background:none;cursor:pointer;font-size:11px;padding:0;color:${inactivo ? 'var(--verde)' : 'var(--rojo)'}" title="${inactivo ? 'Dar de alta' : 'Dar de baja'}">${inactivo ? 'Alta' : 'Baja'}</button>
          </span>`;
        }).join('')}
      </div>
    </div>`).join('');
}

async function toggleActivoLote(id, nuevoEstado) {
  const accion = nuevoEstado ? 'dar de alta' : 'dar de baja';
  if (!confirm(`¿Confirmar ${accion} este lote?`)) return;
  const r = await sb('PATCH', 'lotes', { activo: nuevoEstado }, `?id=eq.${id}`);
  if (r !== null) {
    toast(nuevoEstado ? '✅ Lote dado de alta' : '⚠️ Lote dado de baja');
    cargarLotes();
  } else toast('❌ Error', 'var(--rojo)');
}

async function guardarLoteNuevo() {
  const campo   = document.getElementById('lnuevo-campo')?.value?.trim();
  const lote    = document.getElementById('lnuevo-lote')?.value?.trim();
  const has     = parseFloat(document.getElementById('lnuevo-has')?.value) || null;
  const cultivo = document.getElementById('lnuevo-cultivo')?.value?.trim() || null;
  if (!campo || !lote) return toast('❌ Campo y lote son obligatorios', 'var(--rojo)');
  const r = await sb('POST', 'lotes', { campo, lote, hectareas: has, cultivo_actual: cultivo, activo: true });
  if (r) {
    toast('✅ Lote creado');
    toggleForm('form-lote-nuevo');
    document.getElementById('lnuevo-campo').value = '';
    document.getElementById('lnuevo-lote').value = '';
    document.getElementById('lnuevo-has').value = '';
    document.getElementById('lnuevo-cultivo').value = '';
    cargarLotes();
  } else toast('❌ Error al crear lote', 'var(--rojo)');
}
