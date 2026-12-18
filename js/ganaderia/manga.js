let rodeos = [];
let trabajosManga = [];
let animalesRodeo = [];
let criasInactivas = [];
let novedadesGanaderas = [];
let serviciosAnimal = [];
let sanidadAnimal = [];
let renspas = [];
let pesadasAnimal = [];
let campanias = [];

const TIPOS_REPRODUCTIVO = ['Inseminación (IATF)', 'Servicio'];
const TIPOS_SANIDAD = ['Vacunación', 'Desparasitación', 'Tratamiento', 'Caravana electrónica', 'Tacto / Preñez', 'Otro'];
let rodeoSeleccionado = null;
let animalSeleccionado = null;
let tabRodeoActiva = 'novedades';
let tabAnimalActiva = 'datos';
let paginaManga = 1;
let statFiltroActivo = null;

const CATS_MACHO = ['Ternero', 'Novillito', 'Novillo', 'Torito', 'Toro'];
const CATS_HEMBRA = ['Ternera', 'Vaquillona', 'Vaca'];
const esVaca = a => a.categoria === 'Vaca';

function caravanaDisplay(a) {
  return a.caravana_interna || a.caravana_electronica || 'S/N';
}

// Devuelve true si hay que cancelar la operación porque el usuario rechazó guardar la caravana duplicada.
// excludeId: id a ignorar (para edición del mismo animal).
function _confirmarCaravanaDuplicada(ref, tipo, excludeId) {
  if (!ref) return false;
  const existentes = animalesRodeo.filter(a => a.id !== excludeId &&
    (a.caravana_interna === ref || a.caravana_electronica === ref));
  if (!existentes.length) return false;
  const lista = existentes.map(a => {
    const rd = rodeos.find(r => r.id === a.rodeo_id);
    return `#${caravanaDisplay(a)} (${a.categoria || a.sexo}, ${rd?.nombre || '—'})`;
  }).join(', ');
  return !confirm(`La caravana ${tipo} "${ref}" ya existe en: ${lista}.\n¿Guardar igual?`);
}

function catsPorSexo(sexo) {
  return sexo === 'Macho' ? CATS_MACHO : CATS_HEMBRA;
}

function actualizarCats(sexoId, catId) {
  const sexo = document.getElementById(sexoId)?.value;
  const catEl = document.getElementById(catId);
  if (!catEl) return;
  const cats = catsPorSexo(sexo);
  catEl.innerHTML = cats.map(c => `<option>${c}</option>`).join('');
}

const COLORES_RODEO = {
  'Vacas': 'bordo', 'Vaquillonas': 'tierra',
  'Terneros': 'verde', 'Terneras': 'verde', 'Toros': 'cielo'
};

async function cargarManga() {
  let indicesCampania, indicesManuales;
  let campaniasCargadas;
  let _criasInact;
  [rodeos, trabajosManga, animalesRodeo, novedadesGanaderas, serviciosAnimal, sanidadAnimal, renspas, pesadasAnimal, indicesCampania, indicesManuales, campaniasCargadas, _criasInact] = await Promise.all([
    sb('GET', 'rodeos', null, '?order=created_at.asc&activo=eq.true'),
    sb('GET', 'trabajos_manga', null, '?order=fecha.desc'),
    sb('GET', 'animales_rodeo', null, '?activo=eq.true&order=caravana_interna.asc.nullslast'),
    sb('GET', 'novedades_ganaderas', null, '?order=fecha.desc'),
    sb('GET', 'servicios_animal', null, '?order=fecha.desc'),
    sb('GET', 'sanidad_animal', null, '?order=fecha.desc'),
    sb('GET', 'renspas', null, '?order=propietario.asc'),
    sb('GET', 'pesadas_animal', null, '?order=fecha.asc'),
    sb('GET', 'indices_campania', null, '?order=campania.desc'),
    sb('GET', 'indices_manuales', null, ''),
    sb('GET', 'campanias_rodeo', null, '?order=created_at.desc'),
    sb('GET', 'animales_rodeo', null, '?activo=eq.false&caravana_madre=not.is.null')
  ]);
  campanias = campaniasCargadas || [];
  rodeos = rodeos || [];
  trabajosManga = trabajosManga || [];
  window._indicesCampania = indicesCampania || [];
  window._indicesManuales = indicesManuales || [];
  animalesRodeo = animalesRodeo || [];
  criasInactivas = _criasInact || [];
  _rebuildMadreIdx();
  novedadesGanaderas = novedadesGanaderas || [];
  serviciosAnimal = serviciosAnimal || [];
  window._allServicios = serviciosAnimal;
  sanidadAnimal = sanidadAnimal || [];
  renspas = renspas || [];
  pesadasAnimal = pesadasAnimal || [];

  _poblarSelectsRodeo();
  _poblarSelectsRenspa();
  renderEstadisticasManga();
  renderRodeosManga();
  // Actualizar contador de Controles si el panel ya está abierto
  const _btnCtrl = document.getElementById('btn-controles-manga');
  if (_btnCtrl) {
    const _nCtrl = _calcularControles('').length;
    _btnCtrl.textContent = `🔎 Controles${_nCtrl ? ' (' + _nCtrl + ')' : ''}`;
  }
  renderControles();
}

function _poblarSelectsRenspa() {
  const opciones = '<option value="">— Propio —</option>' +
    renspas.map(r => `<option value="${r.id}">${r.propietario} · ${r.numero}</option>`).join('');
  ['ing-renspa', 'an-renspa', 'edit-renspa', 'f-renspa'].forEach(id => {
    const el = document.getElementById(id);
    if (el) { const prev = el.value; el.innerHTML = opciones; if (prev) el.value = prev; }
  });
}

function renspaLabel(renspaId) {
  if (!renspaId) return null;
  const r = renspas.find(x => x.id === renspaId);
  return r ? `${r.propietario} · ${r.numero}` : null;
}

function toggleFormRenspas() {
  const f = document.getElementById('form-renspas-wrap');
  f.style.display = f.style.display === 'none' ? '' : 'none';
  if (f.style.display !== 'none') renderListaRenspas();
}

function renderListaRenspas() {
  const el = document.getElementById('renspa-lista');
  if (!el) return;
  if (!renspas.length) { el.innerHTML = '<div style="font-size:13px;color:var(--texto-suave)">Sin RENSPAs cargados</div>'; return; }
  el.innerHTML = `<div class="table-wrap"><table>
    <thead><tr><th>RENSPA</th><th>Propietario / Firma</th><th>Observaciones</th><th>Animales</th><th></th></tr></thead>
    <tbody>${renspas.map(r => {
      const nAnim = animalesRodeo.filter(a => a.renspa_id === r.id).length;
      return `<tr>
        <td><strong>${r.numero}</strong></td>
        <td>${r.propietario}</td>
        <td>${r.observaciones || '—'}</td>
        <td>${nAnim}</td>
        <td><button class="btn btn-danger" style="padding:2px 8px;font-size:11px" onclick="borrarRenspa('${r.id}')">🗑️</button></td>
      </tr>`;
    }).join('')}</tbody>
  </table></div>`;
}

async function guardarRenspa() {
  const data = {
    numero: document.getElementById('renspa-numero').value.trim(),
    propietario: document.getElementById('renspa-propietario').value.trim(),
    observaciones: document.getElementById('renspa-obs').value.trim() || null
  };
  if (!data.numero || !data.propietario) { toast('Completá número y propietario', 'var(--rojo)'); return; }
  const r = await sb('POST', 'renspas', data);
  if (r) {
    toast('✅ RENSPA guardado');
    document.getElementById('renspa-numero').value = '';
    document.getElementById('renspa-propietario').value = '';
    document.getElementById('renspa-obs').value = '';
    await cargarManga();
    renderListaRenspas();
  } else toast('❌ Error', 'var(--rojo)');
}

async function borrarRenspa(id) {
  if (!confirm('¿Borrar este RENSPA? Los animales vinculados quedarán sin RENSPA asignado.')) return;
  await sb('DELETE', 'renspas', null, `?id=eq.${id}`);
  renspas = renspas.filter(r => r.id !== id);
  _poblarSelectsRenspa();
  renderListaRenspas();
}

function _poblarSelectsRodeo() {
  const opciones = '<option value="">— Seleccionar —</option>' +
    rodeos.map(r => `<option value="${r.id}">${r.nombre}</option>`).join('');
  ['nov-rodeo-main', 'traslado-rodeo-destino', 'cat-rodeo-destino', 'destete-rodeo-destino', 'rt-rodeo-destino'].forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      const prev = el.value;
      el.innerHTML = id === 'cat-rodeo-destino'
        ? '<option value="">— Mismo rodeo —</option>' + rodeos.map(r => `<option value="${r.id}">${r.nombre}</option>`).join('')
        : opciones;
      if (prev) el.value = prev;
    }
  });
}

// ── Stats ─────────────────────────────────────────────────

function renderEstadisticasManga() {
  const el = document.getElementById('manga-stats');
  if (!el) return;

  // Último servicio por animal
  const ultimoSrvPorAnimal = {};
  serviciosAnimal.forEach(s => {
    const prev = ultimoSrvPorAnimal[s.animal_id];
    if (!prev || new Date(s.fecha) > new Date(prev.fecha)) ultimoSrvPorAnimal[s.animal_id] = s;
  });

  // Conteo por categoría de animal (no de rodeo)
  const porCat = {};
  animalesRodeo.forEach(a => { porCat[a.categoria] = (porCat[a.categoria] || 0) + 1; });

  const vacasPreñadas = animalesRodeo.filter(a => esVaca(a) && ultimoSrvPorAnimal[a.id]?.resultado === 'Preñada').length;
  const vacasVacias = animalesRodeo.filter(a => esVaca(a) && ultimoSrvPorAnimal[a.id]?.resultado === 'Vacía').length;

  // Sub-texto RENSPA para un grupo de animales
  function subRenspa(lista) {
    if (!renspas.length) return `${lista.length} animal${lista.length !== 1 ? 'es' : ''}`;
    const porRenspa = {};
    lista.forEach(a => {
      const key = a.renspa_id ? (renspas.find(r => r.id === a.renspa_id)?.propietario || 'Otro') : 'Propio';
      porRenspa[key] = (porRenspa[key] || 0) + 1;
    });
    return Object.entries(porRenspa).map(([k, v]) => `${v} ${k}`).join(' · ');
  }

  const refsPorAnimal = {};
  animalesRodeo.forEach(a => { const r = a.caravana_interna || a.caravana_electronica; if (r) refsPorAnimal[r] = a.id; });
  const tieneCria = id => animalesRodeo.some(x => x.caravana_madre && (x.caravana_madre === animalesRodeo.find(a=>a.id===id)?.caravana_interna || x.caravana_madre === animalesRodeo.find(a=>a.id===id)?.caravana_electronica));

  const ORDEN_CATS = [
    { label: 'Vacas preñadas',    filtro: a => esVaca(a) && ultimoSrvPorAnimal[a.id]?.resultado === 'Preñada', color: 'verde' },
    { label: 'Vacas vacías',      filtro: a => esVaca(a) && ultimoSrvPorAnimal[a.id]?.resultado !== 'Preñada', color: 'rojo' },
    { label: 'Vacas en lactancia',filtro: a => esVaca(a) && tieneCria(a.id), color: 'cielo' },
    { label: 'Vaquillonas', filtro: a => a.categoria === 'Vaquillona', color: 'tierra' },
    { label: 'Terneras', filtro: a => a.categoria === 'Ternera', color: 'verde' },
    { label: 'Terneros', filtro: a => a.categoria === 'Ternero', color: 'verde' },
    { label: 'Novillitos', filtro: a => a.categoria === 'Novillito', color: 'cielo' },
    { label: 'Novillos', filtro: a => a.categoria === 'Novillo', color: 'cielo' },
    { label: 'Toritos', filtro: a => a.categoria === 'Torito', color: 'cielo' },
    { label: 'Toros', filtro: a => a.categoria === 'Toro', color: 'cielo' },
  ];

  const cardStyle = 'cursor:pointer;transition:box-shadow .15s;user-select:none';
  const selStyle = 'box-shadow:0 0 0 2px var(--bordo)';

  const cards = ORDEN_CATS.map(({ label, filtro, color }) => {
    const lista = animalesRodeo.filter(filtro);
    if (!lista.length) return '';
    const sel = statFiltroActivo === label;
    return `<div class="stat-card" style="min-width:120px;${cardStyle}${sel ? ';' + selStyle : ''}" onclick="toggleStatFiltro('${label}')">
      <div class="label">${label}</div>
      <div class="value" style="color:var(--${color})">${lista.length}</div>
      <div class="sub" style="font-size:10px;line-height:1.4">${subRenspa(lista)}</div>
    </div>`;
  }).join('');

  const selTotal = statFiltroActivo === 'total';
  el.innerHTML = `<div style="display:flex;gap:12px;flex-wrap:wrap;margin-bottom:16px">
    <div class="stat-card" style="min-width:120px;${cardStyle}${selTotal ? ';' + selStyle : ''}" onclick="toggleStatFiltro('total')">
      <div class="label">Total hacienda</div>
      <div class="value" style="color:var(--bordo)">${animalesRodeo.length}</div>
      <div class="sub" style="font-size:10px;line-height:1.4">${subRenspa(animalesRodeo)}</div>
    </div>
    ${cards}
  </div>
  <div id="manga-stat-lista"></div>`;

  if (statFiltroActivo) renderListaStatAnimales(statFiltroActivo, ultimoSrvPorAnimal);
}

// ── Rodeos ────────────────────────────────────────────────

function toggleStatFiltro(label) {
  statFiltroActivo = statFiltroActivo === label ? null : label;
  renderEstadisticasManga();
}

function renderListaStatAnimales(label, ultimoSrvPorAnimal) {
  const el = document.getElementById('manga-stat-lista');
  if (!el) return;

  const FILTROS = {
    'total': a => true,
    'Vacas preñadas': a => esVaca(a) && ultimoSrvPorAnimal[a.id]?.resultado === 'Preñada',
    'Vacas vacías': a => esVaca(a) && ultimoSrvPorAnimal[a.id]?.resultado !== 'Preñada',
    'Vacas en lactancia': a => esVaca(a) && animalesRodeo.some(x => x.caravana_madre && (x.caravana_madre === a.caravana_interna || x.caravana_madre === a.caravana_electronica)),
    'Vaquillonas': a => a.categoria === 'Vaquillona',
    'Terneras': a => a.categoria === 'Ternera',
    'Terneros': a => a.categoria === 'Ternero',
    'Novillitos': a => a.categoria === 'Novillito',
    'Novillos': a => a.categoria === 'Novillo',
    'Toritos': a => a.categoria === 'Torito',
    'Toros': a => a.categoria === 'Toro',
  };

  const animales = animalesRodeo.filter(FILTROS[label] || (() => false));
  const cardStyle = 'background:var(--fondo);border:1px solid var(--borde);border-radius:10px;padding:12px;cursor:pointer;transition:box-shadow .15s';

  el.innerHTML = `<div class="card" style="margin-bottom:16px">
    <div class="card-header" style="display:flex;justify-content:space-between;align-items:center">
      <h3>${label === 'total' ? 'Total hacienda' : label} <span style="font-size:13px;font-weight:400;color:var(--texto-suave)">(${animales.length})</span></h3>
      <button class="btn btn-secondary" style="font-size:12px" onclick="toggleStatFiltro('${label}')">✕ Cerrar</button>
    </div>
    <div class="card-body">
      ${animales.length ? `<div class="lotes-grid">${animales.map(a => {
        const color = a.sexo === 'Hembra' ? 'bordo' : 'cielo';
        const rodeo = rodeos.find(r => r.id === a.rodeo_id);
        const srv = ultimoSrvPorAnimal[a.id];
        const colRes = { 'Preñada':'verde','Vacía':'rojo','Repetidora':'tierra','Pendiente':'gray','Abortó':'tierra' };
        const bgColor = color === 'bordo' ? '#8B1A2F' : color === 'cielo' ? '#1a6fa8' : color === 'verde' ? '#2d7a3a' : color === 'tierra' ? '#7a5c1a' : '#555';
        const colResColor = { 'Preñada':'#2d7a3a','Vacía':'#c0392b','Repetidora':'#a06020','Pendiente':'#888','Abortó':'#c0392b' };
        const srvColor = srv ? (colResColor[srv.resultado] || '#888') : null;
        return `<div style="display:flex;flex-direction:column;align-items:center;cursor:pointer;margin:4px" onclick="seleccionarAnimalGlobal('${a.id}')">
          <!-- pestaña superior (remache) -->
          <div style="width:16px;height:16px;background:${bgColor};border-radius:50%;border:2px solid rgba(255,255,255,0.6);box-shadow:0 1px 4px rgba(0,0,0,0.3);margin-bottom:-6px;z-index:1;position:relative"></div>
          <!-- cuerpo caravana -->
          <div style="background:${bgColor};border-radius:12px 12px 50% 50% / 12px 12px 28px 28px;padding:10px 14px 14px;min-width:88px;max-width:110px;text-align:center;box-shadow:2px 4px 10px rgba(0,0,0,0.25);color:#fff;position:relative">
            <!-- orificio del remache -->
            <div style="width:6px;height:6px;background:rgba(0,0,0,0.35);border-radius:50%;margin:0 auto 6px;border:1px solid rgba(255,255,255,0.3)"></div>
            <div style="font-size:9px;font-weight:700;text-transform:uppercase;opacity:0.85;letter-spacing:.5px;margin-bottom:2px">${a.categoria || a.sexo}</div>
            <div style="font-size:18px;font-weight:800;line-height:1.1">#${caravanaDisplay(a)}</div>
            <div style="font-size:9px;opacity:0.75;margin-top:3px">${a.raza || ''}</div>
            ${srv ? `<div style="margin-top:5px;background:${srvColor};border-radius:20px;padding:1px 7px;font-size:9px;font-weight:700;display:inline-block">${srv.resultado}</div>` : ''}
            ${a.renspa_id ? `<div style="font-size:8px;opacity:0.8;margin-top:4px">🏷 ${renspaLabel(a.renspa_id)}</div>` : ''}
            ${rodeo ? `<div style="font-size:8px;opacity:0.6;margin-top:2px">${rodeo.nombre}</div>` : ''}
          </div>
        </div>`;
      }).join('')}</div>`
      : `<div class="empty-state" style="padding:24px"><p>Sin animales en esta categoría</p></div>`}
    </div>
  </div>`;

  setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
}

function seleccionarAnimalGlobal(animalId) {
  const a = animalesRodeo.find(x => x.id === animalId);
  if (!a) return;
  // Navegar al rodeo y abrir la ficha
  rodeoSeleccionado = a.rodeo_id;
  tabRodeoActiva = 'animales';
  animalSeleccionado = animalId;
  tabAnimalActiva = 'datos';
  statFiltroActivo = null;
  renderEstadisticasManga();
  renderRodeosManga();
  setTimeout(() => document.getElementById('ficha-animal')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
}

function renderRodeosManga() {
  const container = document.getElementById('manga-rodeos-cards');
  if (!container) return;
  if (!rodeos.length) {
    container.innerHTML = '<div class="empty-state"><div class="icon">🐄</div><h3>Sin rodeos cargados</h3><p>Usá "Nuevo rodeo" para agregar uno</p></div>';
  } else {
    container.innerHTML = rodeos.map(r => {
      const color = COLORES_RODEO[r.categoria] || 'gray';
      const nNov = novedadesGanaderas.filter(n => n.rodeo_id === r.id).length;
      const animalesDelRodeo = animalesRodeo.filter(a => a.rodeo_id === r.id);
      const nAnimales = animalesDelRodeo.length;
      const sel = rodeoSeleccionado === r.id;

      // Desglose por categoría
      const cats = {};
      animalesDelRodeo.forEach(a => { if (a.categoria) cats[a.categoria] = (cats[a.categoria] || 0) + 1; });
      const catHtml = Object.entries(cats).length
        ? `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px">
            ${Object.entries(cats).map(([cat, n]) => `<span style="font-size:13px;color:var(--texto-suave);background:var(--gris-fondo);border-radius:4px;padding:2px 8px">${cat}: <strong style="font-size:15px;color:var(--texto)">${n}</strong></span>`).join('')}
           </div>`
        : '';

      // Renglones de parición — dos grupos: campaña anterior (parición) + activa (servicio)
      const vacasRodeo = animalesDelRodeo.filter(a => esVaca(a) || a.categoria === 'Vaquillona');
      let paricionHtml = '';
      {
        const { paricion, servicio } = resumenParicion(vacasRodeo, r.id);
        const lineas = [];
        if (paricion) {
          const nomP = paricion.nombre ? `Parición ${paricion.nombre}: ` : 'Parición: ';
          lineas.push(`<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center">
            <span style="font-weight:600;color:var(--texto-suave)">${nomP}</span>
            <span>🐄 <strong style="color:#1a7a3a">${paricion.parieron}</strong> parieron</span>
            ${paricion.faltan ? `<span>· <strong style="color:#7a5a00">${paricion.faltan}</strong> ${paricion.faltan === 1 ? 'falta parir' : 'faltan parir'}${paricion.vencidas ? ` (${paricion.vencidas} vencidas)` : ''}</strong></span>` : ''}
            ${paricion.lactando ? `<span>· 🐣 <strong style="color:#1a5f8a">${paricion.lactando}</strong> al pie</span>` : ''}
          </div>`);
        }
        if (servicio) {
          const nomS = servicio.nombre ? `Servicio ${servicio.nombre}: ` : 'Servicio: ';
          lineas.push(`<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center">
            <span style="font-weight:600;color:var(--texto-suave)">${nomS}</span>
            <span><strong>${servicio.vacas}</strong> servidas</span>
            ${servicio.preniadas ? `<span>· <strong style="color:#1a7a3a">${servicio.preniadas}</strong> preñadas</span>` : ''}
            ${servicio.esperanTacto ? `<span>· <strong style="color:#7a5a00">${servicio.esperanTacto}</strong> esperan tacto</span>` : ''}
            ${servicio.vacias ? `<span>· <strong style="color:#999">${servicio.vacias}</strong> vacías</span>` : ''}
          </div>`);
        }
        if (lineas.length) {
          paricionHtml = `<div style="font-size:12px;margin-top:6px;color:var(--texto-suave);border-top:1px solid var(--gris-borde);padding-top:6px;display:flex;flex-direction:column;gap:4px">
            ${lineas.join('')}
          </div>`;
        }
      }

      return `<div onclick="seleccionarRodeoManga('${r.id}')" style="cursor:pointer;background:var(--fondo);border:2px solid ${sel ? 'var(--bordo)' : 'var(--gris-borde)'};border-radius:10px;padding:14px;display:flex;flex-direction:column;gap:4px;box-shadow:${sel ? '0 2px 8px rgba(128,0,32,0.15)' : '0 1px 3px rgba(0,0,0,0.05)'}">
        <div style="display:flex;justify-content:space-between;align-items:flex-start">
          <span class="badge badge-${color}">${r.categoria || 'Sin cat.'}</span>
          <span style="font-size:11px;color:var(--texto-suave)">${r.campo || ''}</span>
        </div>
        <div style="font-size:15px;font-weight:700;margin-top:4px">${r.nombre}</div>
        ${r.ubicacion ? `<div style="font-size:11px;color:var(--texto-suave)">📍 ${r.ubicacion}</div>` : ''}
        <div style="display:flex;gap:12px;font-size:13px;margin-top:6px;border-top:1px solid var(--gris-borde);padding-top:8px">
          <span><strong>${nAnimales}</strong> identificados</span>
          <span style="color:var(--texto-suave)">${nNov} novedad${nNov !== 1 ? 'es' : ''}</span>
        </div>
        ${catHtml}
        ${paricionHtml}
      </div>`;
    }).join('');
  }
  renderDetalleManga();
}

function seleccionarRodeoManga(id) {
  if (rodeoSeleccionado === id) { rodeoSeleccionado = null; animalSeleccionado = null; }
  else { rodeoSeleccionado = id; animalSeleccionado = null; tabRodeoActiva = 'novedades'; }
  renderRodeosManga();
  if (rodeoSeleccionado) setTimeout(() => document.getElementById('manga-detalle')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
}

function switchTabRodeo(tab) {
  tabRodeoActiva = tab;
  animalSeleccionado = null;
  renderDetalleManga();
}

// ── Detalle rodeo ─────────────────────────────────────────

function renderDetalleManga() {
  const detalle = document.getElementById('manga-detalle');
  if (!detalle) return;
  if (!rodeoSeleccionado) { renderVistaGlobal(); return; }

  const rodeo = rodeos.find(r => r.id === rodeoSeleccionado);
  const color = COLORES_RODEO[rodeo?.categoria] || 'bordo';
  const trabajos = trabajosManga.filter(t => t.rodeo_id === rodeoSeleccionado);
  const animales = animalesRodeo.filter(a => a.rodeo_id === rodeoSeleccionado);
  const novedades = novedadesGanaderas.filter(n => n.rodeo_id === rodeoSeleccionado);

  detalle.innerHTML = `
    <div class="card" style="margin-top:16px;border-top:3px solid var(--${color})">
      <div class="card-header" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
        <h3>${rodeo?.nombre || ''} <span class="badge badge-${color}" style="font-size:12px">${rodeo?.categoria || ''}</span>
          ${rodeo?.ubicacion ? `<span style="font-size:12px;font-weight:400;color:var(--texto-suave);margin-left:8px">📍 ${rodeo.ubicacion}</span>` : ''}
        </h3>
        <div style="display:flex;gap:8px">
          <button class="btn btn-primary" style="font-size:12px" onclick="abrirNuevoNovedad('${rodeo.id}')">+ Novedad</button>
          <button class="btn btn-secondary" style="font-size:12px" onclick="editarRodeo('${rodeo.id}')">✏️ Editar</button>
        </div>
      </div>
      <div class="tabs" style="border-bottom:1px solid var(--borde)">
        <div class="tab${tabRodeoActiva === 'novedades' ? ' active' : ''}" onclick="switchTabRodeo('novedades')">Novedades <span style="font-size:11px;color:var(--texto-suave)">(${novedades.length})</span></div>
        <div class="tab${tabRodeoActiva === 'trabajos' ? ' active' : ''}" onclick="switchTabRodeo('trabajos')">Trabajos anteriores <span style="font-size:11px;color:var(--texto-suave)">(${trabajos.length})</span></div>
        <div class="tab${tabRodeoActiva === 'animales' ? ' active' : ''}" onclick="switchTabRodeo('animales')">Animales <span style="font-size:11px;color:var(--texto-suave)">(${animales.length})</span></div>
        <div class="tab${tabRodeoActiva === 'indices' ? ' active' : ''}" onclick="switchTabRodeo('indices')">📋 Índices</div>
      </div>

      ${tabRodeoActiva === 'novedades' ? renderTabNovedades(novedades) : ''}
      ${tabRodeoActiva === 'trabajos' ? renderTabTrabajos(trabajos) : ''}
      ${tabRodeoActiva === 'animales' ? renderTabAnimales(rodeo.id, animales) : ''}
      ${tabRodeoActiva === 'indices' ? renderTabIndices(rodeo.id, novedades) : ''}
    </div>
    ${animalSeleccionado ? renderFichaAnimal(animalSeleccionado) : ''}`;
}

// ── Tab Novedades ─────────────────────────────────────────

const ICONOS_NOV = {
  'Trabajo de manga': '💉', 'Nacimiento': '🐣', 'Ingreso': '⬇️',
  'Destete': '🐂', 'Aborto': '⚠️', 'Muerte': '💀',
  'Entrada de toros': '🐂', 'Retiro de toros': '🔙', 'Venta / Salida': '🚛', 'Traslado': '🔄',
  'Cambio de categoría': '🔀', 'Pesada': '⚖️'
};

if (!window._campIndices)  window._campIndices  = {};
if (!window._tipoIndices) window._tipoIndices = {};
if (!window._indicesManuales) window._indicesManuales = [];

function cambiarCampaniaIndices(rodeoId, val) {
  window._campIndices[rodeoId] = val;
  renderDetalleManga();
}

function cambiarTipoIndices(rodeoId, val) {
  window._tipoIndices[rodeoId] = val;
  renderDetalleManga();
}

function renderTabIndices(rodeoId, novedades) {
  const novRodeo = novedades.filter(n => n.rodeo_id === rodeoId);

  // Campañas disponibles para el selector (formales primero, luego texto libre de novedades como fallback)
  const campsRodeo = campanias.filter(c => c.rodeo_id === rodeoId);
  const campActiva = campsRodeo.find(c => c.activa);
  const campSelec = window._campIndices[rodeoId] ?? (campActiva?.id || campsRodeo[0]?.id || '');

  // Filtrar por campaña seleccionada — usa campania_id en servicios_animal
  const campSelecObj = campsRodeo.find(c => c.id === campSelec);
  const novFilt = novRodeo; // novedades sin filtro formal de campaña por ahora

  // Servicios/ciclos desde ciclosDeAnimal (por animal del rodeo)
  const animalesDelRodeoIdx = animalesRodeo.filter(a => a.rodeo_id === rodeoId && (a.categoria === 'Vaca' || a.categoria === 'Vaquillona'));
  let inseminadasSrv = 0, prenadasSrv = 0;
  for (const vaca of animalesDelRodeoIdx) {
    const ciclosVaca = ciclosDeAnimal(vaca.id);
    for (const ciclo of ciclosVaca) {
      const ok = campSelec ? ciclo.campaniaId === campSelec : true;
      if (!ok) continue;
      if (ciclo.srv.metodo === 'IATF' || ciclo.srv.metodo === 'Toro' || ciclo.srv.metodo === 'Toro suelto') inseminadasSrv++;
      if (ciclo.estado === 'preñada' || ciclo.estado === 'parto') prenadasSrv++;
    }
  }

  // Fallback novedades si no hay ciclos individuales
  const inseminadasNov = novFilt
    .filter(n => n.tipo === 'Trabajo de manga' && n.subtipo && (n.subtipo.includes('IATF') || n.subtipo.includes('Inseminación') || n.subtipo.includes('Servicio')))
    .reduce((s, n) => s + (n.cantidad || 0), 0);
  const inseminadas = inseminadasSrv || inseminadasNov;
  const tactoNov = novFilt.find(n => n.tipo === 'Trabajo de manga' && n.subtipo && n.subtipo.includes('Tacto'));
  const prenNov  = tactoNov?.detalle?.prenadas || (tactoNov?.cantidad || 0);
  const totalPren = prenadasSrv || prenNov;

  // Nacimientos
  const nacimientos = novFilt.filter(n => n.tipo === 'Nacimiento').reduce((s,n) => s + (n.cantidad||1), 0);

  // Abortos
  const abortos = novFilt.filter(n => n.tipo === 'Aborto').reduce((s,n) => s + (n.cantidad||1), 0);

  // Muertes terneros
  const muertesTerneros = novFilt.filter(n => n.tipo === 'Muerte' && ['Terneros','Terneras','Ternero','Ternera'].includes(n.categoria)).reduce((s,n) => s + (n.cantidad||1), 0);

  // Destetes
  const destetes = novFilt.filter(n => n.tipo === 'Destete').reduce((s,n) => s + (n.cantidad||1), 0);

  const campSelectHTML = campsRodeo.length ? `<div style="display:flex;align-items:center;gap:6px">
    <span style="font-size:11px;color:#888">Campaña:</span>
    <select onchange="cambiarCampaniaIndices('${rodeoId}', this.value)" style="padding:4px 8px;border:1px solid #e0e0dc;border-radius:6px;font-size:12px;font-weight:600;min-width:120px">
      <option value="">Todas</option>
      ${campsRodeo.map(c => `<option value="${c.id}"${c.id === campSelec ? ' selected' : ''}>${c.nombre}${c.activa ? ' ✓' : ''}</option>`).join('')}
    </select>
  </div>` : '';

  const base = inseminadas || totalPren || nacimientos || 1;

  function idx(num, den) {
    if (!den || !num) return null;
    return (num / den * 100).toFixed(1);
  }

  function cardIndice(label, valor, num, den, color, icon, desc) {
    const pct = valor !== null ? valor + '%' : '—';
    const c = valor === null ? '#bbb' : parseFloat(valor) >= 85 ? '#27ae60' : parseFloat(valor) >= 70 ? '#d4a017' : '#c0392b';
    return `<div style="background:#fff;border:1px solid #e0e0dc;border-radius:12px;padding:16px 18px;min-width:160px;flex:1">
      <div style="font-size:20px;margin-bottom:4px">${icon}</div>
      <div style="font-size:11px;font-weight:600;color:var(--texto-suave);text-transform:uppercase;margin-bottom:6px">${label}</div>
      <div style="font-size:30px;font-weight:800;color:${c}">${pct}</div>
      <div style="font-size:11px;color:#888;margin-top:4px">${num ?? '—'} de ${den ?? '—'}</div>
      ${desc ? `<div style="font-size:10px;color:#aaa;margin-top:2px">${desc}</div>` : ''}
    </div>`;
  }

  const iPrenez   = idx(totalPren, inseminadas);
  const iParicion = idx(nacimientos, totalPren || inseminadas);
  const iAborto   = idx(abortos, totalPren || inseminadas);
  const iMuerte   = idx(muertesTerneros, nacimientos);
  const iDestete  = idx(destetes, inseminadas || totalPren);

  // Historial de campañas cerradas
  const historial = (window._indicesCampania || []).filter(h => h.rodeo_id === rodeoId)
    .sort((a,b) => (b.campania||'').localeCompare(a.campania||''));

  const histHTML = historial.length ? `
    <div style="margin-top:20px">
      <div style="font-size:12px;font-weight:700;color:var(--texto-suave);text-transform:uppercase;margin-bottom:10px">📁 Historial por campaña</div>
      <div style="overflow-x:auto">
        <table style="width:100%;border-collapse:collapse;font-size:12px">
          <thead><tr style="background:#f4f4f2;border-bottom:2px solid #e0e0dc">
            <th style="padding:8px 10px;text-align:left">Campaña</th>
            <th style="padding:8px 10px;text-align:center">Inseminadas</th>
            <th style="padding:8px 10px;text-align:center;color:#1a5f8b">% Preñez</th>
            <th style="padding:8px 10px;text-align:center;color:#27ae60">% Parición</th>
            <th style="padding:8px 10px;text-align:center;color:#e67e22">% Abortos</th>
            <th style="padding:8px 10px;text-align:center;color:#c0392b">% Mort.</th>
            <th style="padding:8px 10px;text-align:center;color:#8B1A2F">% Destete</th>
            <th style="padding:8px 10px;text-align:left">Obs.</th>
            <th style="padding:8px 10px"></th>
          </tr></thead>
          <tbody>${historial.map(h => {
            function col(v) { return v==null?'#bbb':v>=85?'#27ae60':v>=70?'#d4a017':'#c0392b'; }
            function fmt(v) { return v!=null ? `<span style="font-weight:700;color:${col(v)}">${v}%</span>` : '—'; }
            return `<tr style="border-bottom:1px solid #f0f0f0">
              <td style="padding:8px 10px;font-weight:700">${h.campania}</td>
              <td style="padding:8px 10px;text-align:center">${h.inseminadas??'—'}</td>
              <td style="padding:8px 10px;text-align:center">${fmt(h.pct_prenez)}</td>
              <td style="padding:8px 10px;text-align:center">${fmt(h.pct_paricion)}</td>
              <td style="padding:8px 10px;text-align:center">${fmt(h.pct_abortos)}</td>
              <td style="padding:8px 10px;text-align:center">${fmt(h.pct_mort_terneros)}</td>
              <td style="padding:8px 10px;text-align:center">${fmt(h.pct_destete)}</td>
              <td style="padding:8px 10px;font-size:11px;color:#888">${h.observaciones||'—'}</td>
              <td style="padding:8px 10px"><button onclick="eliminarIndiceCampania('${h.id}')" style="background:none;border:none;color:#c0392b;cursor:pointer;font-size:14px">🗑</button></td>
            </tr>`;
          }).join('')}</tbody>
        </table>
      </div>
    </div>` : `<div style="margin-top:16px;font-size:12px;color:#bbb;text-align:center">Sin campañas cerradas todavía.</div>`;

  const tipoActual = window._tipoIndices[rodeoId] || 'reproductivos';

  const selectorTipo = `
    <div style="display:flex;background:#f4f4f2;border-radius:8px;padding:3px;gap:2px">
      <button onclick="cambiarTipoIndices('${rodeoId}','reproductivos')" style="padding:5px 14px;border:none;border-radius:6px;font-size:12px;font-weight:600;cursor:pointer;background:${tipoActual==='reproductivos'?'#fff':'transparent'};color:${tipoActual==='reproductivos'?'var(--bordo)':'#888'};box-shadow:${tipoActual==='reproductivos'?'0 1px 4px rgba(0,0,0,0.1)':'none'}">🐄 Reproductivos (Cría)</button>
      <button onclick="cambiarTipoIndices('${rodeoId}','crecimiento')" style="padding:5px 14px;border:none;border-radius:6px;font-size:12px;font-weight:600;cursor:pointer;background:${tipoActual==='crecimiento'?'#fff':'transparent'};color:${tipoActual==='crecimiento'?'var(--bordo)':'#888'};box-shadow:${tipoActual==='crecimiento'?'0 1px 4px rgba(0,0,0,0.1)':'none'}">⚖️ Crecimiento y peso</button>
    </div>`;

  const headerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;flex-wrap:wrap;gap:8px">
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
        ${selectorTipo}
        ${campSelectHTML}
      </div>
      <button class="btn btn-primary" style="font-size:12px;padding:6px 14px" onclick="cerrarCampaniaIndices('${rodeoId}',${inseminadas},${totalPren},${nacimientos},${abortos},${muertesTerneros},${destetes},'${iPrenez||''}','${iParicion||''}','${iAborto||''}','${iMuerte||''}','${iDestete||''}')">
        📁 Cerrar campaña y guardar
      </button>
    </div>`;

  if (tipoActual === 'crecimiento') {
    return `<div class="card-body" style="padding:16px">
      ${headerHTML}
      ${renderIndicesCrecimiento(rodeoId, novFilt, campSelec)}
    </div>`;
  }

  return `<div class="card-body" style="padding:16px">
    ${headerHTML}
    <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px">
      ${cardIndice('Inseminadas', null, inseminadas, '—', '', '🐂', 'Entradas al servicio')}
      ${cardIndice('% Preñez', iPrenez, totalPren, inseminadas, '', '🔬', 'Preñadas / Inseminadas')}
      ${cardIndice('% Parición', iParicion, nacimientos, totalPren||inseminadas, '', '🐄', 'Nacidos / Preñadas')}
      ${cardIndice('% Abortos', iAborto, abortos, totalPren||inseminadas, '', '⚠️', 'Abortos / Preñadas')}
      ${cardIndice('% Mort. terneros', iMuerte, muertesTerneros, nacimientos, '', '💀', 'Muertes / Nacidos')}
      ${cardIndice('% Destete', iDestete, destetes, inseminadas||totalPren, '', '🐂', 'Destetados / Inseminadas')}
    </div>
    ${histHTML}
  </div>`;
}

function renderIndicesCrecimiento(rodeoId, novFilt, campSelec) {
  // Datos manuales guardados
  const man = (window._indicesManuales || []).find(m => m.rodeo_id === rodeoId && (m.campania || '') === (campSelec || '')) || {};

  // Automático: pesadas de animales del rodeo
  const animalesDelRodeo = animalesRodeo.filter(a => a.rodeo_id === rodeoId);
  const idsAnimales = new Set(animalesDelRodeo.map(a => a.id));
  const pesadasRodeo = pesadasAnimal.filter(p => idsAnimales.has(p.animal_id));

  // Peso al nacer: primera pesada de terneros/terneras
  const terneros = animalesDelRodeo.filter(a => a.categoria === 'Ternero' || a.categoria === 'Ternera');
  const idsTerneros = new Set(terneros.map(a => a.id));
  const pesadasTerneros = pesadasRodeo.filter(p => idsTerneros.has(p.animal_id));
  const primerasPesadas = {};
  pesadasTerneros.forEach(p => {
    if (!primerasPesadas[p.animal_id] || new Date(p.fecha) < new Date(primerasPesadas[p.animal_id].fecha))
      primerasPesadas[p.animal_id] = p;
  });
  const pesoNacerVals = Object.values(primerasPesadas).map(p => p.peso_kg).filter(Boolean);
  const pesoNacer = pesoNacerVals.length ? (pesoNacerVals.reduce((s,v) => s+v, 0) / pesoNacerVals.length).toFixed(1) : null;

  // Peso al destete: última pesada de terneros
  const ultimasPesadas = {};
  pesadasTerneros.forEach(p => {
    if (!ultimasPesadas[p.animal_id] || new Date(p.fecha) > new Date(ultimasPesadas[p.animal_id].fecha))
      ultimasPesadas[p.animal_id] = p;
  });
  const pesoDesteVals = Object.values(ultimasPesadas).filter(p => primerasPesadas[p.animal_id] && p.fecha !== primerasPesadas[p.animal_id]?.fecha).map(p => p.peso_kg).filter(Boolean);
  const pesoDestete = pesoDesteVals.length ? (pesoDesteVals.reduce((s,v) => s+v, 0) / pesoDesteVals.length).toFixed(1) : null;

  // GDP: (pesoDestete - pesoNacer) / días promedio entre primera y última pesada
  let gdp = null;
  if (pesoNacer && pesoDestete) {
    const diasArr = Object.keys(primerasPesadas).filter(aid => ultimasPesadas[aid] && ultimasPesadas[aid].fecha !== primerasPesadas[aid].fecha).map(aid => {
      return (new Date(ultimasPesadas[aid].fecha) - new Date(primerasPesadas[aid].fecha)) / 86400000;
    }).filter(d => d > 0);
    const diasProm = diasArr.length ? diasArr.reduce((s,v) => s+v,0)/diasArr.length : 180;
    gdp = ((parseFloat(pesoDestete) - parseFloat(pesoNacer)) / diasProm).toFixed(3);
  }

  // Cálculos derivados de manuales
  const nVacas = animalesDelRodeo.filter(a => esVaca(a)).length;
  const nToros = animalesDelRodeo.filter(a => a.categoria === 'Toro').length || (man.relacion_toro_vaca ? Math.round(nVacas / man.relacion_toro_vaca) : null);
  const cargaAnimal = man.hectareas && animalesDelRodeo.length ? (animalesDelRodeo.length / man.hectareas).toFixed(2) : null;
  const kgPorHa = man.hectareas && pesoDestete && pesoDesteVals.length ? ((parseFloat(pesoDestete) * pesoDesteVals.length) / man.hectareas).toFixed(1) : null;
  const efVaca = pesoDestete && man.peso_promedio_vaca ? ((parseFloat(pesoDestete) / man.peso_promedio_vaca) * 100).toFixed(1) : null;

  // Muertes de vientres
  const muertesVientres = novFilt.filter(n => n.tipo === 'Muerte' && (n.categoria === 'Vaca' || n.categoria === 'Vientres')).reduce((s,n) => s+(n.cantidad||1), 0);
  const pctMortVientres = nVacas ? (muertesVientres / nVacas * 100).toFixed(1) : null;

  function ref(ok, text) {
    return `<div style="font-size:10px;color:${ok?'#27ae60':'#888'};margin-top:3px">Ref: ${text}</div>`;
  }
  function cardC(label, valor, unidad, refText, refOk, icon) {
    const c = valor == null ? '#bbb' : (refOk == null ? '#1a5f8b' : refOk ? '#27ae60' : '#c0392b');
    return `<div style="background:#fff;border:1px solid #e0e0dc;border-radius:12px;padding:14px 16px;min-width:150px;flex:1">
      <div style="font-size:18px;margin-bottom:4px">${icon}</div>
      <div style="font-size:11px;font-weight:600;color:var(--texto-suave);text-transform:uppercase;margin-bottom:6px">${label}</div>
      <div style="font-size:26px;font-weight:800;color:${c}">${valor != null ? valor+' '+unidad : '—'}</div>
      ${refText ? ref(refOk, refText) : ''}
    </div>`;
  }

  const gdpOk = gdp ? parseFloat(gdp) >= 0.6 && parseFloat(gdp) <= 0.9 : null;
  const pesoNacerOk = pesoNacer ? parseFloat(pesoNacer) >= 30 && parseFloat(pesoNacer) <= 40 : null;
  const pesoDesteOk = pesoDestete ? parseFloat(pesoDestete) >= 170 && parseFloat(pesoDestete) <= 200 : null;
  const mortVientresOk = pctMortVientres ? parseFloat(pctMortVientres) < 2 : null;
  const efVacaOk = efVaca ? parseFloat(efVaca) >= 38 && parseFloat(efVaca) <= 45 : null;
  const cargaOk = cargaAnimal ? parseFloat(cargaAnimal) >= 0.8 && parseFloat(cargaAnimal) <= 1.2 : null;
  const kgHaOk = kgPorHa ? parseFloat(kgPorHa) >= 100 && parseFloat(kgPorHa) <= 160 : null;

  return `
    <div style="margin-bottom:16px">
      <div style="font-size:12px;font-weight:700;color:var(--texto-suave);text-transform:uppercase;margin-bottom:10px">📊 Automático desde pesadas</div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px">
        ${cardC('GDP al pie de la madre', gdp, 'kg/día', '0.6–0.9 kg/día', gdpOk, '📈')}
        ${cardC('Peso al nacer', pesoNacer, 'kg', '30–40 kg', pesoNacerOk, '🐣')}
        ${cardC('Peso al destete', pesoDestete, 'kg', '170–200 kg', pesoDesteOk, '⚖️')}
        ${cardC('% Mort. vientres', pctMortVientres, '%', '< 2%', mortVientresOk, '💀')}
      </div>
    </div>

    <div style="margin-bottom:16px">
      <div style="font-size:12px;font-weight:700;color:var(--texto-suave);text-transform:uppercase;margin-bottom:10px">🔢 Calculado (requiere datos manuales)</div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px">
        ${cardC('Índice eficiencia vaca', efVaca, '%', '38–45%', efVacaOk, '🐄')}
        ${cardC('Carga animal', cargaAnimal, 'EV/ha', '0.8–1.2 EV/ha', cargaOk, '🌾')}
        ${cardC('Kg ternero/ha/año', kgPorHa, 'kg/ha', '100–160 kg/ha', kgHaOk, '🏆')}
      </div>
    </div>

    <div style="background:#f8f8f8;border-radius:12px;padding:16px;margin-bottom:16px">
      <div style="font-size:12px;font-weight:700;color:var(--texto-suave);text-transform:uppercase;margin-bottom:12px">✏️ Datos manuales</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:12px">
        <div class="form-group"><label style="font-size:11px">Relación Toro/Vaca<br><span style="color:#888;font-weight:400">Ref: 1:25–30</span></label>
          <input type="number" step="0.1" id="im-rel-toro" value="${man.relacion_toro_vaca||''}" class="form-control" style="font-size:13px" placeholder="vacas por toro"></div>
        <div class="form-group"><label style="font-size:11px">Duración entore<br><span style="color:#888;font-weight:400">Ref: 60–90 días</span></label>
          <input type="number" id="im-entore" value="${man.duracion_entore||''}" class="form-control" style="font-size:13px" placeholder="días"></div>
        <div class="form-group"><label style="font-size:11px">Peso promedio vaca<br><span style="color:#888;font-weight:400">Para eficiencia</span></label>
          <input type="number" id="im-peso-vaca" value="${man.peso_promedio_vaca||''}" class="form-control" style="font-size:13px" placeholder="kg"></div>
        <div class="form-group"><label style="font-size:11px">Hectáreas del potrero<br><span style="color:#888;font-weight:400">Para carga y kg/ha</span></label>
          <input type="number" step="0.1" id="im-has" value="${man.hectareas||''}" class="form-control" style="font-size:13px" placeholder="ha"></div>
      </div>
      <div style="margin-top:12px;display:flex;align-items:center;gap:12px">
        <button class="btn btn-primary" style="font-size:12px" onclick="guardarIndicesManuales('${rodeoId}','${campSelec||''}')">💾 Guardar datos</button>
        ${man.id ? `<span style="font-size:11px;color:#888">Última actualización guardada</span>` : ''}
      </div>
    </div>

    <div style="display:flex;gap:10px;flex-wrap:wrap">
      ${cardC('Rel. Toro/Vaca', man.relacion_toro_vaca ? '1:'+man.relacion_toro_vaca : null, '', '1:25–30', man.relacion_toro_vaca ? man.relacion_toro_vaca >= 25 && man.relacion_toro_vaca <= 30 : null, '🐂')}
      ${cardC('Duración entore', man.duracion_entore||null, 'días', '60–90 días', man.duracion_entore ? man.duracion_entore >= 60 && man.duracion_entore <= 90 : null, '📅')}
    </div>`;
}

async function guardarIndicesManuales(rodeoId, campania) {
  const data = {
    rodeo_id: rodeoId,
    campania: campania || null,
    relacion_toro_vaca: parseFloat(document.getElementById('im-rel-toro')?.value) || null,
    duracion_entore:    parseInt(document.getElementById('im-entore')?.value)     || null,
    peso_promedio_vaca: parseFloat(document.getElementById('im-peso-vaca')?.value) || null,
    hectareas:          parseFloat(document.getElementById('im-has')?.value)       || null,
  };
  const existing = (window._indicesManuales || []).find(m => m.rodeo_id === rodeoId && (m.campania||'') === (campania||''));
  const ok = existing
    ? await sb('PATCH', 'indices_manuales', data, `?id=eq.${existing.id}`)
    : await sb('POST',  'indices_manuales', data);
  if (ok) {
    toast('✅ Datos guardados');
    // Actualizar en memoria
    const nuevo = ok[0] || { ...data, id: existing?.id };
    if (existing) Object.assign(existing, nuevo);
    else (window._indicesManuales = window._indicesManuales || []).push(nuevo);
    renderDetalleManga();
  } else toast('❌ Error al guardar', 'var(--rojo)');
}

// Texto de la base que va dentro de HTML
const _novTxt = v => _esc(String(v ?? ''));

function renderTabNovedades(novedades) {
  return `<div class="card-body" style="padding-top:12px">
    ${novedades.length ? `<div class="table-wrap"><table>
      <thead><tr><th>Fecha</th><th>Tipo</th><th>Detalle</th><th>Cant.</th><th></th></tr></thead>
      <tbody>${novedades.map(n => {
        const ico = ICONOS_NOV[n.tipo] || '📝';
        const det = n.subtipo ? `<span class="badge badge-gray" style="font-size:11px">${_novTxt(n.subtipo)}</span> ` : '';
        return `<tr>
          <td>${fmtFecha(n.fecha)}</td>
          <td>${ico} <strong>${_novTxt(n.tipo || '—')}</strong></td>
          <td>${det}${_novTxt(n.descripcion || '—')}</td>
          <td>${n.cantidad ?? '—'}</td>
          <td style="white-space:nowrap">
            <button class="btn btn-secondary" style="padding:2px 8px;font-size:11px" onclick="abrirResumenNovedad('${n.id}')">👁️</button>
            <button class="btn btn-secondary" style="padding:2px 8px;font-size:11px" onclick="abrirModalInforme('${n.id}')">📄</button>
            <button class="btn btn-secondary" style="padding:2px 8px;font-size:11px" onclick="verEditarNovedad('${n.id}')">✏️</button>
            <button class="btn btn-danger" style="padding:2px 8px;font-size:11px" onclick="borrarNovedadManga('${n.id}')">🗑️</button>
          </td>
        </tr>`;
      }).join('')}</tbody>
    </table></div>`
    : `<div class="empty-state" style="padding:24px"><div class="icon">📋</div><p>Sin novedades. Usá el botón "Novedad" para registrar.</p></div>`}
  </div>`;
}

// ── Tab Trabajos (histórico) ──────────────────────────────

function renderTabTrabajos(trabajos) {
  return `<div class="card-body" style="padding-top:12px">
    <div style="font-size:12px;color:var(--texto-suave);margin-bottom:8px">Trabajos de manga registrados antes de la actualización del sistema.</div>
    ${trabajos.length ? `<div class="table-wrap"><table>
      <thead><tr><th>Fecha</th><th>Tipo</th><th>Producto</th><th>Dosis</th><th>Cant.</th><th>Veterinario</th><th>Obs.</th><th></th></tr></thead>
      <tbody>${trabajos.map(t => `<tr>
        <td>${fmtFecha(t.fecha)}</td>
        <td><span class="badge badge-bordo">${_novTxt(t.tipo || '—')}</span></td>
        <td>${_novTxt(t.producto || '—')}</td><td>${_novTxt(t.dosis || '—')}</td>
        <td>${_novTxt(t.cantidad_animales || '—')}</td><td>${_novTxt(t.veterinario || '—')}</td>
        <td>${_novTxt(t.observaciones || '—')}</td>
        <td><button class="btn btn-danger" style="padding:2px 8px;font-size:11px" onclick="borrarTrabajoManga('${t.id}')">🗑️</button></td>
      </tr>`).join('')}</tbody>
    </table></div>`
    : `<div class="empty-state" style="padding:24px"><div class="icon">📋</div><p>Sin trabajos anteriores</p></div>`}
  </div>`;
}

// ── Tab Animales (cards) ──────────────────────────────────

function filtrarAnimales(rodeoId) {
  renderDetalleManga();
}


function renderTabAnimales(rodeoId, animales) {
  const cardStyle = 'border:1.5px solid #ccc;border-radius:10px;padding:12px;cursor:pointer;transition:box-shadow .15s,border-color .15s';

  // Leer filtros activos
  const fCar = (document.getElementById(`f-caravana-${rodeoId}`)?.value || '').toLowerCase().trim();
  const fSexo = document.getElementById(`f-sexo-${rodeoId}`)?.value || '';
  const fCat = document.getElementById(`f-cat-${rodeoId}`)?.value || '';
  const fRep = document.getElementById(`f-rep-${rodeoId}`)?.value || '';
  const fFechaDesde = document.getElementById(`f-fecha-desde-${rodeoId}`)?.value || '';
  const fFechaHasta = document.getElementById(`f-fecha-hasta-${rodeoId}`)?.value || '';
  const fRenspa = document.getElementById(`f-renspa-${rodeoId}`)?.value || '';

  let animalesFiltrados = animales;
  if (fCar) animalesFiltrados = animalesFiltrados.filter(a =>
    (a.caravana_interna || '').toLowerCase().includes(fCar) ||
    (a.caravana_electronica || '').toLowerCase().includes(fCar));
  if (fSexo) animalesFiltrados = animalesFiltrados.filter(a => a.sexo === fSexo);
  if (fCat) animalesFiltrados = animalesFiltrados.filter(a => a.categoria === fCat);
  if (fRep) animalesFiltrados = animalesFiltrados.filter(a => {
    if (!tieneVidaReproductiva(a)) return false;
    return estadoReprodAnimal(a.id) === fRep;
  });
  if (fFechaDesde) animalesFiltrados = animalesFiltrados.filter(a => a.fecha_nacimiento >= fFechaDesde);
  if (fFechaHasta) animalesFiltrados = animalesFiltrados.filter(a => a.fecha_nacimiento <= fFechaHasta);
  if (fRenspa) animalesFiltrados = animalesFiltrados.filter(a => a.renspa_id === fRenspa);

  const cats = [...new Set(animales.map(a => a.categoria).filter(Boolean))].sort();

  return `<div class="card-body" style="padding-top:12px">
    <div style="display:flex;gap:8px;margin-bottom:12px;align-items:center">
      <button class="btn btn-secondary" style="font-size:12px" onclick="toggleFormAnimalManga('${rodeoId}')">+ Agregar animal</button>
      <button class="btn btn-secondary" style="font-size:12px" onclick="abrirModalReporteAnimales('${rodeoId}')">📄 Reporte</button>
    </div>
    <div id="form-animal-${rodeoId}" style="display:none;background:var(--fondo);border-radius:8px;padding:12px;margin-bottom:16px">
      <div class="form-grid">
        <div class="form-group"><label>Caravana interna</label><input type="text" id="an-caravana-interna" placeholder="Ej: 12"></div>
        <div class="form-group"><label>Caravana electrónica</label><input type="text" id="an-caravana-electronica" placeholder="Ej: 982000123456789"></div>
        <div class="form-group"><label>Sexo</label><select id="an-sexo" onchange="actualizarCats('an-sexo','an-cat')"><option>Hembra</option><option>Macho</option></select></div>
        <div class="form-group"><label>Categoría</label><select id="an-cat">
          <option>Ternera</option><option>Vaquillona</option><option>Vaca</option>
        </select></div>
        <div class="form-group"><label>Raza</label><input type="text" id="an-raza" placeholder="Ej: Angus, Hereford"></div>
        <div class="form-group"><label>Fecha nac.</label><input type="date" id="an-nacimiento"></div>
        <div class="form-group"><label>Caravana madre</label><input type="text" id="an-madre" placeholder="Ej: 456"></div>
        <div class="form-group"><label>Padre (toro/semen)</label><input type="text" id="an-padre" placeholder="Ej: Tornado, ABS-1234"></div>
        <div class="form-group"><label>RENSPA / Propietario</label><select id="an-renspa"><option value="">— Propio —</option></select></div>
        <div class="form-group"><label>Observaciones</label><input type="text" id="an-obs" placeholder="Opcional"></div>
      </div>
      <button class="btn btn-primary" style="font-size:13px" onclick="guardarAnimalManga('${rodeoId}')">Guardar</button>
      <button class="btn btn-secondary" style="font-size:13px;margin-left:8px" onclick="toggleFormAnimalManga('${rodeoId}')">Cancelar</button>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;padding:10px;background:var(--fondo);border-radius:8px;border:1px solid var(--borde)">
      <input type="text" id="f-caravana-${rodeoId}" value="${fCar}" placeholder="🔍 Caravana" style="width:120px;font-size:13px;padding:5px 8px" oninput="renderDetalleManga()">
      <select id="f-sexo-${rodeoId}" style="font-size:13px;padding:5px 8px" onchange="renderDetalleManga()">
        <option value="" ${!fSexo?'selected':''}>Todos los sexos</option>
        <option ${fSexo==='Hembra'?'selected':''}>Hembra</option>
        <option ${fSexo==='Macho'?'selected':''}>Macho</option>
      </select>
      <select id="f-cat-${rodeoId}" style="font-size:13px;padding:5px 8px" onchange="renderDetalleManga()">
        <option value="" ${!fCat?'selected':''}>Todas las categorías</option>${cats.map(c => `<option ${fCat===c?'selected':''}>${c}</option>`).join('')}
      </select>
      <select id="f-rep-${rodeoId}" style="font-size:13px;padding:5px 8px" onchange="renderDetalleManga()">
        <option value="" ${!fRep?'selected':''}>Estado reproductivo</option>
        ${['Preñada','Vacía','Abortó','Pendiente','Sin registro'].map(v=>`<option ${fRep===v?'selected':''}>${v}</option>`).join('')}
      </select>
      <div style="display:flex;align-items:center;gap:4px;font-size:12px;color:var(--texto-suave)">
        Nac. desde <input type="date" id="f-fecha-desde-${rodeoId}" value="${fFechaDesde}" style="font-size:12px;padding:4px 6px" onchange="renderDetalleManga()">
        hasta <input type="date" id="f-fecha-hasta-${rodeoId}" value="${fFechaHasta}" style="font-size:12px;padding:4px 6px" onchange="renderDetalleManga()">
      </div>
      ${renspas.length ? `<select id="f-renspa-${rodeoId}" style="font-size:13px;padding:5px 8px" onchange="renderDetalleManga()">
        <option value="" ${!fRenspa?'selected':''}>Todos los RENSPA</option>
        <option value="__propio__" ${fRenspa==='__propio__'?'selected':''}>— Propio —</option>
        ${renspas.map(r => `<option value="${r.id}" ${fRenspa===r.id?'selected':''}>${r.propietario}</option>`).join('')}
      </select>` : ''}
      <span style="font-size:12px;color:var(--texto-suave);align-self:center">${animalesFiltrados.length} de ${animales.length}</span>
    </div>
    ${(() => {
      const porCat = {};
      animalesFiltrados.forEach(a => { if (a.categoria) porCat[a.categoria] = (porCat[a.categoria] || 0) + 1; });
      const entries = Object.entries(porCat);
      if (!entries.length) return '';
      return `<div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;font-size:12px">
        ${entries.map(([cat, n]) => `<span style="background:var(--fondo);border:1px solid var(--gris-borde);border-radius:6px;padding:3px 10px;color:var(--texto-suave)"><strong style="color:var(--texto)">${n}</strong> ${cat}</span>`).join('')}
      </div>`;
    })()}
    ${animalesFiltrados.length
      ? `<div class="lotes-grid">${animalesFiltrados.map(a => {
          const color = a.sexo === 'Hembra' ? 'bordo' : 'cielo';
          const repro = tieneVidaReproductiva(a);

          // Estado reproductivo (ciclos.js) — solo si tiene vida reproductiva
          let resUlt = '', cicloCard = null, vencidaCard = false, partoSinConfirmar = false;
          let estadoReprod = '', vencidaBorder = '', colReprod = '#666', bgReprod = '#f0f0f0';
          let fppHtml = '', tocaTactoHtml = '';
          let lactantesCard = [], estadoFisio = '', colFisio = '', bgFisio = '', fichaLactancia = '';
          let todosLosCiclosCard = [], cicloGestCard = null;

          if (repro) {
            ({ etiqueta: resUlt, ciclo: cicloCard, vencida: vencidaCard, partoSinConfirmar } = estadoReproductivo(a.id));
            estadoReprod = resUlt || '';
            vencidaBorder = (vencidaCard || partoSinConfirmar) ? ';border:2px solid #e67e22' : '';
            colReprod = resUlt === 'Preñada' ? '#1a7a3a' : resUlt === 'Vacía' ? '#b32b2b' : resUlt === 'Pendiente' ? '#7a5a00' : resUlt === 'Abortó' ? '#7a2020' : '#666';
            bgReprod  = resUlt === 'Preñada' ? '#d4edda' : resUlt === 'Vacía' ? '#fce8e8' : resUlt === 'Pendiente' ? '#fff3cd' : resUlt === 'Abortó' ? '#fce8e8' : '#f0f0f0';

            // Estado fisiológico
            lactantesCard = criasLactantes(a);
            if (lactantesCard.length > 0) {
              estadoFisio = 'En lactancia'; colFisio = '#1a5f8a'; bgFisio = '#d0eaf8';
              const cria0 = lactantesCard[0];
              const edadCria0 = edadAnimal(cria0.fecha_nacimiento);
              fichaLactancia = ` · cría #${caravanaDisplay(cria0)}${edadCria0 ? ` · ${edadCria0.texto}` : ''}`;
            } else if (a.categoria === 'Vaca') {
              // "Seca" solo para vacas; vaquillonas sin cría no muestran estado fisiológico
              estadoFisio = 'Seca'; colFisio = '#5a4a1a'; bgFisio = '#f5ecd5';
            }

            // Fecha probable / parió
            const fmtFP = d => { const dd=String(d.getDate()).padStart(2,'0'),mm=String(d.getMonth()+1).padStart(2,'0'),aa=String(d.getFullYear()).slice(-2); return `${dd}/${mm}/${aa}`; };
            const hoyCard = new Date(); hoyCard.setHours(0,0,0,0);
            todosLosCiclosCard = ciclosDeAnimal(a.id);
            cicloGestCard = todosLosCiclosCard.slice().reverse().find(c => c.enGestacion) || cicloCard;
            if (resUlt === 'Preñada') {
              const cicloSrc = cicloGestCard || cicloCard;
              if (cicloSrc?.fpp) {
                const diasG = cicloSrc.diasGest ?? 0;
                const diasR = cicloSrc.diasParaParto ?? 0;
                const flagVenc = vencidaCard ? `<span style="color:#e67e22;font-size:11px">⚠ Vencida</span>` : '';
                fppHtml = `<div style="margin-top:6px;text-align:center">
                  <div style="font-size:11px;color:#888;text-transform:uppercase;letter-spacing:.5px">Parto probable</div>
                  <div style="font-size:16px;font-weight:700;color:#1a7a3a">${fmtFP(cicloSrc.fpp)}</div>
                  <div style="font-size:13px;color:#555">${diasG} días gest. · ${diasR > 0 ? diasR + ' días' : flagVenc || '¡Vencida!'}</div>
                </div>`;
              }
            } else if (resUlt === 'Vacía' && cicloCard?.fechaPartoEfectiva) {
              const fParto = fechaLocal(cicloCard.fechaPartoEfectiva);
              const diasDesde = Math.floor((hoyCard - fParto) / 86400000);
              const sinConfirm = partoSinConfirmar ? `<div style="font-size:10px;color:#e67e22">parto sin confirmar</div>` : '';
              fppHtml = `<div style="margin-top:6px;text-align:center">
                <div style="font-size:11px;color:#888;text-transform:uppercase;letter-spacing:.5px">Parió</div>
                <div style="font-size:16px;font-weight:700;color:#1a7a3a">${fmtFP(fParto)}</div>
                <div style="font-size:13px;color:#555">hace ${diasDesde} días</div>
                ${sinConfirm}
              </div>`;
            }

            // Aviso "Toca tacto"
            tocaTactoHtml = (resUlt === 'Pendiente' && cicloGestCard?.diasGest != null && cicloGestCard.diasGest >= 40)
              ? `<div style="background:#fff3cd;color:#856404;border-radius:8px;padding:5px 10px;font-size:12px;font-weight:700;width:100%;margin-top:2px">🔔 Toca tacto</div>`
              : '';
          }

          // Datos de pesadas para la tarjeta
          const pesadasCard = pesadasAnimal.filter(p => p.animal_id === a.id).sort((x,y) => new Date(x.fecha)-new Date(y.fecha));
          const ultPesCard = pesadasCard.length ? pesadasCard[pesadasCard.length-1] : null;
          const pesadasCardHtml = (() => {
            if (!ultPesCard) return '';
            const nacC = a.fecha_nacimiento ? fechaLocal(a.fecha_nacimiento) : null;
            let gdpCard = '—';
            if (pesadasCard.length >= 2) {
              const primera = pesadasCard[0];
              const d = Math.floor((fechaLocal(ultPesCard.fecha) - fechaLocal(primera.fecha)) / 86400000);
              if (d > 0) gdpCard = ((ultPesCard.peso_kg - primera.peso_kg) / d).toFixed(2) + ' kg/día';
            } else if (nacC) {
              const d = Math.floor((fechaLocal(ultPesCard.fecha) - nacC) / 86400000);
              if (d > 0) gdpCard = (ultPesCard.peso_kg / d).toFixed(2) + ' kg/día';
            }
            return `<div style="display:flex;flex-direction:column;align-items:center;gap:4px;min-width:110px">
              <div style="text-align:center"><div style="font-size:11px;color:#888;text-transform:uppercase;letter-spacing:.5px">Último peso</div><div style="font-size:20px;font-weight:800;color:var(--verde)">${ultPesCard.peso_kg} kg</div></div>
              <div style="text-align:center"><div style="font-size:11px;color:#888;text-transform:uppercase;letter-spacing:.5px">GDP</div><div style="font-size:15px;font-weight:700;color:var(--tierra)">${gdpCard}</div></div>
            </div>`;
          })();

          const catAmarilla = ['Ternero','Novillito','Novillo'].includes(a.categoria);
          const catNaranja  = ['Ternera','Vaquillona'].includes(a.categoria);
          const bgCard = repro && resUlt === 'Pre\u00f1ada' ? '#f0faf3'
            : repro && (resUlt === 'Vac\u00eda' || resUlt === 'Abort\u00f3') ? '#fdf3f3'
            : repro && resUlt === 'Pendiente' ? '#fdfaf0'
            : repro && lactantesCard.length > 0 ? '#eef5fb'
            : catAmarilla ? '#fdfbe8'
            : catNaranja  ? '#fdf3e8'
            : '#fafafa';
          const borderCard = repro && resUlt === 'Pre\u00f1ada' ? '#7dc89a'
            : repro && (resUlt === 'Vac\u00eda' || resUlt === 'Abort\u00f3') ? '#e8a0a0'
            : repro && resUlt === 'Pendiente' ? '#d4c060'
            : repro && lactantesCard.length > 0 ? '#7ab0d8'
            : catAmarilla ? '#d4c840'
            : catNaranja  ? '#d4904a'
            : '#ccc';

          const bgMain = color === 'bordo' ? '#8B1A2F' : '#1a6fa8';
          return `<div style="display:flex;flex-direction:column;align-items:stretch;cursor:pointer;position:relative" onclick="seleccionarAnimal('${a.id}')">
            <button class="btn btn-danger" style="position:absolute;top:0;right:0;padding:2px 7px;font-size:11px;z-index:2;opacity:0.7" onclick="event.stopPropagation();borrarAnimalManga('${a.id}')">🗑️</button>
            <!-- remache superior -->
            <div style="display:flex;justify-content:center;margin-bottom:-6px;z-index:1">
              <div style="width:18px;height:18px;background:${bgMain};border-radius:50%;border:2px solid rgba(255,255,255,0.6);box-shadow:0 1px 4px rgba(0,0,0,0.3)"></div>
            </div>
            <!-- cuerpo caravana -->
            <div style="background:${bgCard};border:2px solid ${borderCard};border-radius:12px 12px 40% 40% / 12px 12px 22px 22px;padding:10px 12px 16px;box-shadow:2px 4px 10px rgba(0,0,0,0.15);display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:10px">
              <!-- orificio + ID -->
              <div style="flex:1;min-width:140px;overflow-wrap:anywhere">
                <div style="width:7px;height:7px;background:rgba(0,0,0,0.2);border-radius:50%;margin:0 auto 5px;border:1px solid ${borderCard}"></div>
                <div style="text-align:center;margin-bottom:6px">
                  <span style="background:${bgMain};color:#fff;border-radius:20px;padding:2px 10px;font-size:13px;font-weight:700">${a.categoria || a.sexo || '—'}</span>
                </div>
                <div style="font-size:22px;font-weight:800;color:${bgMain};margin-bottom:3px;text-align:center">#${caravanaDisplay(a)}</div>
                ${a.caravana_interna && a.caravana_electronica ? `<div style="font-size:13px;color:var(--texto-suave);text-align:center">E: ${a.caravana_electronica}</div>` : ''}
                <div style="font-size:14px;color:var(--texto-suave);text-align:center">${a.raza || ''}</div>
                ${a.caravana_madre ? `<div style="font-size:13px;color:var(--texto-suave);margin-top:3px;text-align:center">Madre: ${a.caravana_madre}</div>` : ''}
                ${(() => { const e = edadAnimal(a.fecha_nacimiento); return e ? `<div style="font-size:14px;color:var(--cielo);margin-top:3px;text-align:center">Edad: ${e.texto}</div>` : ''; })()}
                ${a.renspa_id ? `<div style="font-size:13px;color:var(--cielo);margin-top:3px;text-align:center">🏷️ ${renspaLabel(a.renspa_id) || ''}</div>` : ''}
                ${repro && lactantesCard.length ? `<div style="font-size:13px;color:var(--verde);margin-top:3px;text-align:center">🐣 cría activa</div>` : ''}
              </div>
              <!-- datos reproductivos / peso -->
              <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;flex:1;min-width:140px;text-align:center">
                ${repro && resUlt ? `<div style="background:${bgReprod};color:${colReprod};border-radius:8px;padding:6px 10px;font-size:17px;font-weight:800;width:100%${vencidaBorder}">${estadoReprod}${vencidaCard || partoSinConfirmar ? ' ⚠' : ''}</div>` : ''}
                ${repro && estadoFisio ? `<div style="background:${bgFisio};color:${colFisio};border-radius:8px;padding:5px 10px;font-size:14px;font-weight:700;width:100%;overflow-wrap:anywhere">${estadoFisio}${fichaLactancia}</div>` : ''}
                ${tocaTactoHtml}
                ${fppHtml}
                ${pesadasCardHtml}
              </div>
            </div>
          </div>`;
        }).join('')}</div>
        <div style="font-size:12px;color:var(--texto-suave);margin-top:8px">Tocá una tarjeta para ver la ficha del animal</div>`
      : `<div class="empty-state" style="padding:24px"><div class="icon">🐄</div><p>${animales.length ? 'Ningún animal coincide con los filtros' : 'Sin animales identificados en este rodeo.<br>Registrá un "Ingreso" o "Nacimiento" para cargarlos.'}</p></div>`}
  </div>`;
}

// ── Vista global (sin rodeo seleccionado) ─────────────────

function renderVistaGlobal() {
  const detalle = document.getElementById('manga-detalle');
  if (!detalle) return;
  const rows = novedadesGanaderas;
  if (!rows.length) {
    detalle.innerHTML = '<div class="card" style="margin-top:16px"><div class="card-body"><div class="empty-state"><div class="icon">📋</div><h3>Sin novedades registradas</h3><p>Tocá una tarjeta de rodeo para ver sus datos, o usá "+ Registrar novedad"</p></div></div></div>';
    return;
  }
  const desde = (paginaManga - 1) * FILAS_POR_PAGINA;
  const pag = rows.slice(desde, desde + FILAS_POR_PAGINA);
  const getNombre = id => (rodeos.find(r => r.id === id) || {}).nombre || '—';
  detalle.innerHTML = `<div class="card" style="margin-top:16px">
    <div class="card-header"><h3>Todas las novedades</h3></div>
    <div class="table-wrap"><table>
      <thead><tr><th>Fecha</th><th>Rodeo</th><th>Tipo</th><th>Detalle</th><th>Cant.</th><th></th></tr></thead>
      <tbody>${pag.map(n => {
        const ico = ICONOS_NOV[n.tipo] || '📝';
        const det = n.subtipo ? `<span class="badge badge-gray" style="font-size:11px">${_novTxt(n.subtipo)}</span> ` : '';
        return `<tr>
          <td>${fmtFecha(n.fecha)}</td><td>${_novTxt(getNombre(n.rodeo_id))}</td>
          <td>${ico} ${_novTxt(n.tipo || '—')}</td>
          <td>${det}${_novTxt(n.descripcion || '—')}</td>
          <td>${n.cantidad ?? '—'}</td>
          <td style="white-space:nowrap">
            <button class="btn btn-secondary" style="padding:2px 8px;font-size:11px" onclick="abrirResumenNovedad('${n.id}')">👁️</button>
            <button class="btn btn-secondary" style="padding:2px 8px;font-size:11px" onclick="abrirModalInforme('${n.id}')">📄</button>
            <button class="btn btn-secondary" style="padding:2px 8px;font-size:11px" onclick="verEditarNovedad('${n.id}')">✏️</button>
            <button class="btn btn-danger" style="padding:2px 8px;font-size:11px" onclick="borrarNovedadManga('${n.id}')">🗑️</button>
          </td>
        </tr>`;
      }).join('')}</tbody>
    </table></div>
    ${htmlPaginador(paginaManga, rows.length, 'cambiarPaginaManga')}
  </div>`;
}

function cambiarPaginaManga(p) { paginaManga = p; renderVistaGlobal(); }

// ── Ficha animal ──────────────────────────────────────────

function seleccionarAnimal(id) {
  animalSeleccionado = animalSeleccionado === id ? null : id;
  tabAnimalActiva = 'datos';
  renderDetalleManga();
  if (animalSeleccionado) setTimeout(() => document.getElementById('ficha-animal')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
}

function switchTabAnimal(tab) {
  tabAnimalActiva = tab;
  document.getElementById('ficha-animal-body').innerHTML = renderContenidoFicha(tab);
}

function renderFichaAnimal(animalId) {
  const a = animalesRodeo.find(x => x.id === animalId);
  if (!a) return '';
  const esHembra = tieneVidaReproductiva(a);
  const madre = animalesRodeo.find(x => x.caravana === a.caravana_madre);
  const cria_ref = a.caravana_interna || a.caravana_electronica;
  const crias = cria_ref ? animalesRodeo.filter(x => x.caravana_madre === cria_ref) : [];
  const servicios = serviciosAnimal.filter(s => s.animal_id === animalId);
  const sanidadDelAnimal = sanidadAnimal.filter(s => s.animal_id === animalId);
  const pesadasDelAnimal = pesadasAnimal.filter(p => p.animal_id === animalId).sort((x,y) => new Date(x.fecha)-new Date(y.fecha));

  window._fichaAnimal = { a, madre, crias, servicios, sanidadDelAnimal, esHembra, pesadasDelAnimal };

  return `<div id="ficha-animal" class="card" style="margin-top:12px;border-top:3px solid var(--cielo)">
    <div class="card-header" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
      <h3>🐄 #${caravanaDisplay(a)} <span class="badge badge-${a.sexo === 'Hembra' ? 'bordo' : 'cielo'}" style="font-size:12px">${a.categoria || a.sexo || ''}</span></h3>
      <div style="display:flex;gap:8px">
        <button class="btn btn-secondary" style="font-size:12px" onclick="toggleEditarAnimal('${a.id}')">✏️ Editar</button>
        <button class="btn btn-secondary" style="font-size:12px" onclick="animalSeleccionado=null;renderDetalleManga()">✕ Cerrar</button>
      </div>
    </div>
    <div class="tabs" style="border-bottom:1px solid var(--borde)">
      <div class="tab${tabAnimalActiva === 'datos' ? ' active' : ''}" onclick="switchTabAnimal('datos')">Datos</div>
      ${esHembra ? `<div class="tab${tabAnimalActiva === 'reproductivo' ? ' active' : ''}" onclick="switchTabAnimal('reproductivo')">Reproductivo <span style="font-size:11px;color:var(--texto-suave)">(${servicios.length})</span></div>` : ''}
      ${!esHembra && a.categoria === 'Toro' || a.categoria === 'Torito' ? `<div class="tab${tabAnimalActiva === 'servicios-toro' ? ' active' : ''}" onclick="switchTabAnimal('servicios-toro')">Servicios realizados</div>` : ''}
      <div class="tab${tabAnimalActiva === 'pesadas' ? ' active' : ''}" onclick="switchTabAnimal('pesadas')">Pesadas <span style="font-size:11px;color:var(--texto-suave)">(${pesadasDelAnimal.length})</span></div>
      <div class="tab${tabAnimalActiva === 'medico' ? ' active' : ''}" onclick="switchTabAnimal('medico')">Historial médico <span style="font-size:11px;color:var(--texto-suave)">(${sanidadDelAnimal.length})</span></div>
    </div>
    <div id="ficha-animal-body">${renderContenidoFicha(tabAnimalActiva)}</div>
  </div>`;
}

function renderContenidoFicha(tab) {
  const { a, madre, crias, servicios, sanidadDelAnimal, esHembra, pesadasDelAnimal } = window._fichaAnimal || {};
  if (!a) return '';

  if (tab === 'datos') {
    return `<div class="card-body">
      <div id="ficha-editar-${a.id}" style="display:none;background:var(--fondo);border-radius:8px;padding:12px;margin-bottom:16px">
        <div class="form-grid">
          <div class="form-group"><label>Caravana interna</label><input type="text" id="edit-caravana-interna" value="${a.caravana_interna || ''}"></div>
          <div class="form-group"><label>Caravana electrónica</label><input type="text" id="edit-caravana-electronica" value="${a.caravana_electronica || ''}"></div>
          <div class="form-group"><label>Sexo</label><select id="edit-sexo" onchange="actualizarCats('edit-sexo','edit-cat')">
            <option${a.sexo === 'Hembra' ? ' selected' : ''}>Hembra</option>
            <option${a.sexo === 'Macho' ? ' selected' : ''}>Macho</option>
          </select></div>
          <div class="form-group"><label>Categoría</label><select id="edit-cat">
            ${catsPorSexo(a.sexo || 'Hembra').map(c => `<option${a.categoria === c ? ' selected' : ''}>${c}</option>`).join('')}
          </select></div>
          <div class="form-group"><label>Raza</label><input type="text" id="edit-raza" value="${a.raza || ''}"></div>
          <div class="form-group"><label>Fecha nac.</label><input type="date" id="edit-nacimiento" value="${a.fecha_nacimiento || ''}"></div>
          <div class="form-group"><label>Caravana madre</label><input type="text" id="edit-madre" value="${a.caravana_madre || ''}"></div>
          <div class="form-group"><label>Padre (toro/semen)</label><input type="text" id="edit-padre" value="${a.caravana_padre || ''}"></div>
          <div class="form-group"><label>RENSPA / Propietario</label><select id="edit-renspa">
            <option value=""${!a.renspa_id ? ' selected' : ''}>— Propio —</option>
            ${renspas.map(r => `<option value="${r.id}"${a.renspa_id === r.id ? ' selected' : ''}>${r.propietario} · ${r.numero}</option>`).join('')}
          </select></div>
          <div class="form-group"><label>Observaciones</label><input type="text" id="edit-obs" value="${a.observaciones || ''}"></div>
        </div>
        <button class="btn btn-primary" style="font-size:13px" onclick="guardarEdicionAnimal('${a.id}')">Guardar cambios</button>
        <button class="btn btn-secondary" style="font-size:13px;margin-left:8px" onclick="toggleEditarAnimal('${a.id}')">Cancelar</button>
      </div>
      <div class="form-grid">
        <div class="form-group"><label style="font-size:11px;color:var(--texto-suave)">Caravana interna</label><div style="font-weight:600;font-size:15px">${a.caravana_interna || '—'}</div></div>
        <div class="form-group"><label style="font-size:11px;color:var(--texto-suave)">Caravana electrónica</label><div>${a.caravana_electronica || '—'}</div></div>
        <div class="form-group"><label style="font-size:11px;color:var(--texto-suave)">Sexo</label><div>${a.sexo || '—'}</div></div>
        <div class="form-group"><label style="font-size:11px;color:var(--texto-suave)">Categoría</label><div>${a.categoria || '—'}</div></div>
        <div class="form-group"><label style="font-size:11px;color:var(--texto-suave)">Raza</label><div>${a.raza || '—'}</div></div>
        <div class="form-group"><label style="font-size:11px;color:var(--texto-suave)">Fecha de nacimiento</label><div>${fmtFecha(a.fecha_nacimiento)}</div></div>
        <div class="form-group"><label style="font-size:11px;color:var(--texto-suave)">Madre</label>
          <div>${a.caravana_madre ? `<strong>${a.caravana_madre}</strong>${madre ? ` · ${madre.raza || ''}` : ''}` : '—'}</div>
        </div>
        <div class="form-group"><label style="font-size:11px;color:var(--texto-suave)">Padre (toro/semen)</label><div>${a.caravana_padre || '—'}</div></div>
        <div class="form-group"><label style="font-size:11px;color:var(--texto-suave)">RENSPA / Propietario</label><div>${renspaLabel(a.renspa_id) || '— Propio —'}</div></div>
        ${a.observaciones ? `<div class="form-group full"><label style="font-size:11px;color:var(--texto-suave)">Observaciones</label><div>${a.observaciones}</div></div>` : ''}
      </div>
      ${crias.length ? `<div style="margin-top:16px">
        <div style="font-size:12px;font-weight:600;color:var(--texto-suave);margin-bottom:8px;text-transform:uppercase;letter-spacing:.5px">Crías (${crias.length})</div>
        <div style="display:flex;flex-wrap:wrap;gap:6px">
          ${crias.map(c => `<span class="badge badge-${c.sexo === 'Hembra' ? 'tierra' : 'cielo'}" style="cursor:pointer" onclick="seleccionarAnimal('${c.id}')">${caravanaDisplay(c)} ${c.sexo === 'Hembra' ? '♀' : '♂'} ${fmtFecha(c.fecha_nacimiento)}</span>`).join('')}
        </div>
      </div>` : ''}
    </div>`;
  }

  if (tab === 'reproductivo' && esHembra) {
    // Usar ciclosDeAnimal de ciclos.js
    const ciclosFicha = ciclosDeAnimal(a.id);

    // Banner de gestación o lactancia
    const fmtD = d => (d instanceof Date) ? d.toLocaleDateString('es-AR', {day:'2-digit',month:'2-digit',year:'numeric'}) : fmtFecha(d);
    const cicloEnGest = [...ciclosFicha].reverse().find(c => c.enGestacion);
    const cicloEnLact = [...ciclosFicha].reverse().find(c => c.fase === 'lactancia');
    const bannerHtml = (() => {
      let partes = [];
      if (cicloEnGest) {
        const diasG = cicloEnGest.diasGest ?? 0;
        const diasR = cicloEnGest.diasParaParto ?? 0;
        const badge = diasG >= 270
          ? `<span class="badge badge-bordo" style="font-size:13px">¡Parto vencido!</span>`
          : diasR <= 30
            ? `<span class="badge badge-tierra" style="font-size:13px">Próxima al parto (${diasR} días)</span>`
            : `<span class="badge badge-verde" style="font-size:13px">En gestación</span>`;
        partes.push(`<div style="display:flex;flex-wrap:wrap;gap:16px;align-items:center">
          ${badge}
          <div style="display:flex;flex-wrap:wrap;gap:20px">
            <div style="text-align:center"><div style="font-size:11px;color:var(--texto-suave);text-transform:uppercase;letter-spacing:.5px">Servicio</div><div style="font-size:15px;font-weight:700">${fmtD(cicloEnGest.fechaServicio)}</div></div>
            <div style="text-align:center"><div style="font-size:11px;color:var(--texto-suave);text-transform:uppercase;letter-spacing:.5px">Días gestantes</div><div style="font-size:22px;font-weight:800;color:${diasG>=270?'var(--bordo)':'var(--verde)'}">${diasG}</div></div>
            ${cicloEnGest.fpp ? `<div style="text-align:center"><div style="font-size:11px;color:var(--texto-suave);text-transform:uppercase;letter-spacing:.5px">Parto probable</div><div style="font-size:15px;font-weight:700">${fmtD(cicloEnGest.fpp)}</div></div>` : ''}
          </div>
        </div>`);
      }
      if (cicloEnLact && cicloEnLact.cria) {
        const cria = cicloEnLact.cria;
        const hoyB = new Date(); hoyB.setHours(0,0,0,0);
        const edadCria = cria.fecha_nacimiento ? Math.floor((hoyB - new Date(cria.fecha_nacimiento)) / 86400000) : null;
        partes.push(`<div style="font-size:13px;color:#1a5f8a">🐣 En lactancia · cría #${caravanaDisplay(cria)}${edadCria != null ? ` · ${edadCria} días` : ''}</div>`);
      }
      if (!partes.length) return '';
      return `<div style="background:var(--fondo);border:1px solid var(--gris-borde);border-radius:8px;padding:12px 16px;margin-bottom:14px;display:flex;flex-direction:column;gap:8px">${partes.join('')}</div>`;
    })();

    // Tabla de ciclos
    const colRes = { 'Preñada':'verde','Vacía':'rojo','Repetidora':'tierra','Pendiente':'gray','Abortó':'bordo' };
    const ciclosHtml = ciclosFicha.length ? `<div class="table-wrap"><table>
      <thead><tr>
        <th style="width:28px">#</th>
        <th>Inseminación</th><th>Método</th><th>Toro / Semen</th>
        <th>Fecha tacto</th><th>Resultado</th>
        <th>Parto probable</th><th>Parición</th><th>Cría</th><th>Cierre</th>
        <th>Obs.</th><th></th>
      </tr></thead>
      <tbody>${[...ciclosFicha].reverse().map((c, i) => {
        const num = ciclosFicha.length - i;
        const ultimoTacto = c.tactos.length ? c.tactos[c.tactos.length - 1] : null;
        const resultado = c.resultado || '—';
        const fechaTacto = ultimoTacto?.fecha_tacto || ultimoTacto?.fecha || c.srv.fecha_tacto;
        const bgRow = resultado === 'Preñada' ? 'background:#f6fdf8'
          : resultado === 'Vacía' ? 'background:#fdf6f6'
          : resultado === 'Abortó' ? 'background:#fdf3f0'
          : c.fase === 'lactancia' ? 'background:#eef5fb'
          : '';
        const tactoExtra = c.tactos.length > 1
          ? c.tactos.slice(0, -1).map(t => `<div style="font-size:11px;color:var(--texto-suave);margin-top:2px">${fmtFecha(t.fecha_tacto || t.fecha)} → <span class="badge badge-${colRes[t.resultado]||'gray'}" style="font-size:9px">${t.resultado}</span></div>`).join('')
          : '';
        // Cierre
        let cierreTxt = '—';
        if (c.fase === 'lactancia') {
          cierreTxt = `<span style="color:#1a5f8a;font-size:11px">En lactancia</span>`;
        } else if (c.fechaCierre || c.cierreInferido) {
          const motivo = c.motivoCierre || '';
          const inferido = c.cierreInferido ? ' <span style="color:#e67e22;font-size:10px">· inferido</span>' : '';
          cierreTxt = `${motivo}${c.fechaCierre ? ' ' + fmtFecha(c.fechaCierre) : ''}${inferido}`;
        } else if (c.estado === 'aborto' || c.estado === 'vacia') {
          cierreTxt = c.motivoCierre || c.estado;
        }
        return `<tr style="${bgRow}">
          <td style="font-weight:700;color:var(--texto-suave);font-size:13px">${num}</td>
          <td style="font-weight:600">${fmtFecha(c.fechaServicio)}</td>
          <td><span class="badge badge-cielo" style="font-size:11px">${c.srv.metodo || '—'}</span></td>
          <td>${c.srv.toro || '—'}</td>
          <td>${fmtFecha(fechaTacto)}${tactoExtra}</td>
          <td><span class="badge badge-${colRes[resultado]||'gray'}">${resultado}</span></td>
          <td style="font-weight:600;color:var(--verde)">${c.fpp ? fmtFecha(c.fpp) : '—'}</td>
          <td style="font-weight:${c.fechaPartoEfectiva?'600':'400'};color:${c.fechaPartoEfectiva?'var(--verde)':'var(--texto-suave)'}">
            ${c.fechaPartoEfectiva ? fmtFecha(c.fechaPartoEfectiva) + (c.partoInferido ? '<div style="font-size:10px;color:#e67e22">sin confirmar</div>' : '') : (resultado === 'Preñada' ? '<span style="color:var(--verde);font-size:11px">Pendiente</span>' : '—')}
          </td>
          <td>${c.cria ? `<span class="badge badge-${c.cria.sexo==='Hembra'?'bordo':'cielo'}" style="font-size:11px;cursor:pointer" onclick="seleccionarAnimal('${c.cria.id}')">#${caravanaDisplay(c.cria)}</span>` : '—'}</td>
          <td style="font-size:12px;color:var(--texto-suave)">${cierreTxt}</td>
          <td style="font-size:12px;color:var(--texto-suave)">${c.srv.observaciones || '—'}</td>
          <td><button class="btn btn-danger" style="padding:2px 8px;font-size:11px" onclick="borrarServicio('${c.srv.id}')">🗑️</button></td>
        </tr>`;
      }).join('')}</tbody>
    </table></div>`
    : `<div class="empty-state" style="padding:24px"><div class="icon">🐄</div><p>Sin ciclos reproductivos registrados</p></div>`;

    return `<div class="card-body" style="padding-top:12px">
      <button class="btn btn-secondary" style="font-size:12px;margin-bottom:12px" onclick="toggleFormServicio()">+ Registrar servicio / tacto</button>
      <div id="form-servicio" style="display:none;background:var(--fondo);border-radius:8px;padding:12px;margin-bottom:16px">
        <div class="form-grid">
          <div class="form-group"><label>Fecha servicio</label><input type="date" id="srv-fecha"></div>
          <div class="form-group"><label>Método</label><select id="srv-metodo"><option>IATF</option><option>Toro</option><option>Tacto</option></select></div>
          <div class="form-group"><label>Toro / Semen</label><input type="text" id="srv-toro" placeholder="Ej: Tornado, ABS-1234"></div>
          <div class="form-group"><label>Resultado tacto</label><select id="srv-resultado">
            <option>Pendiente</option><option>Preñada</option><option>Vacía</option><option>Repetidora</option><option>Abortó</option>
          </select></div>
          <div class="form-group"><label>Fecha tacto</label><input type="date" id="srv-fecha-tacto"></div>
          <div class="form-group"><label>Observaciones</label><input type="text" id="srv-obs" placeholder="Opcional"></div>
        </div>
        <button class="btn btn-primary" style="font-size:13px" onclick="guardarServicio('${a.id}')">Guardar</button>
        <button class="btn btn-secondary" style="font-size:13px;margin-left:8px" onclick="toggleFormServicio()">Cancelar</button>
      </div>
      ${bannerHtml}
      ${ciclosHtml}
    </div>`;
  }

  if (tab === 'servicios-toro') {
    const carRef = a.caravana_interna || a.caravana_electronica;
    const historial = novedadesGanaderas.filter(n =>
      (n.tipo === 'Entrada de toros' || n.tipo === 'Retiro de toros') &&
      n.detalle?.toros?.includes(carRef)
    ).sort((x, y) => new Date(y.fecha) - new Date(x.fecha));

    return `<div class="card-body" style="padding-top:12px">
      ${historial.length ? `<div class="table-wrap"><table>
        <thead><tr><th>Fecha</th><th>Evento</th><th>Rodeo</th><th>Detalle</th></tr></thead>
        <tbody>${historial.map(n => {
          const rodeo = rodeos.find(r => r.id === n.rodeo_id);
          const ico = n.tipo === 'Entrada de toros' ? '🐂 Entrada' : '🔙 Retiro';
          const extra = n.tipo === 'Entrada de toros' && n.detalle?.fecha_retiro_estimada
            ? `Retiro est.: ${fmtFecha(n.detalle.fecha_retiro_estimada)}` : '';
          return `<tr>
            <td>${fmtFecha(n.fecha)}</td>
            <td><strong>${ico}</strong></td>
            <td>${rodeo?.nombre || '—'}</td>
            <td style="font-size:12px;color:var(--texto-suave)">${extra}</td>
          </tr>`;
        }).join('')}</tbody>
      </table></div>`
      : `<div class="empty-state" style="padding:24px"><div class="icon">🐂</div><p>Sin historial de servicios registrado</p></div>`}
    </div>`;
  }

  if (tab === 'pesadas') {
    const pesadas = pesadasDelAnimal || [];
    // Edad del animal
    const edadHtml = (() => {
      const edad = edadAnimal(a.fecha_nacimiento);
      if (!edad) return '';
      return `<div style="display:inline-flex;gap:16px;background:var(--fondo);border:1px solid var(--gris-borde);border-radius:8px;padding:10px 16px;margin-bottom:14px;align-items:center">
        <div style="text-align:center"><div style="font-size:11px;color:var(--texto-suave);text-transform:uppercase;letter-spacing:.5px">Edad</div><div style="font-size:20px;font-weight:800;color:var(--cielo)">${edad.texto}${edad.dias < 90 ? '' : ` <span style="font-size:14px;font-weight:500;color:var(--texto-suave)">(${edad.dias} días)</span>`}</div></div>
        ${pesadas.length ? (() => {
          const ult = pesadas[pesadas.length-1];
          const primera = pesadas[0];
          const nac = a.fecha_nacimiento ? fechaLocal(a.fecha_nacimiento) : null;
          let gdpTotal = '—';
          let gdpLabel = 'GDP promedio';
          if (pesadas.length >= 2) {
            const diasTotal = Math.floor((fechaLocal(ult.fecha) - fechaLocal(primera.fecha)) / 86400000);
            if (diasTotal > 0) gdpTotal = ((ult.peso_kg - primera.peso_kg) / diasTotal).toFixed(2);
          } else if (nac) {
            const diasDesdeNac = Math.floor((fechaLocal(ult.fecha) - nac) / 86400000);
            if (diasDesdeNac > 0) { gdpTotal = (ult.peso_kg / diasDesdeNac).toFixed(2); gdpLabel = 'GDP desde nac.'; }
          }
          return `<div style="text-align:center"><div style="font-size:11px;color:var(--texto-suave);text-transform:uppercase;letter-spacing:.5px">Último peso</div><div style="font-size:20px;font-weight:800;color:var(--verde)">${ult.peso_kg} kg</div><div style="font-size:11px;color:var(--texto-suave)">${fmtFecha(ult.fecha)}</div></div>
          <div style="text-align:center"><div style="font-size:11px;color:var(--texto-suave);text-transform:uppercase;letter-spacing:.5px">${gdpLabel}</div><div style="font-size:20px;font-weight:800;color:var(--tierra)">${gdpTotal !== '—' ? gdpTotal + ' kg/día' : '—'}</div></div>`;
        })() : ''}
      </div>`;
    })();

    const tablaPesadas = pesadas.length ? `<div class="table-wrap"><table>
      <thead><tr><th>Fecha</th><th>Peso (kg)</th><th>Días desde anterior</th><th>Ganancia</th><th>GDP</th><th>Obs.</th><th></th></tr></thead>
      <tbody>${pesadas.map((p, i) => {
        const prev = i > 0 ? pesadas[i-1] : null;
        const nacDate = a.fecha_nacimiento ? new Date(a.fecha_nacimiento) : null;
        // Primera pesada: calcular desde nacimiento si hay fecha
        const diasDesdeNac = !prev && nacDate ? Math.floor((new Date(p.fecha)-nacDate)/86400000) : null;
        const dias = prev ? Math.floor((new Date(p.fecha)-new Date(prev.fecha))/86400000) : (diasDesdeNac != null ? diasDesdeNac : '—');
        const gan = prev ? (p.peso_kg - prev.peso_kg).toFixed(1) : '—';
        const gdp = prev && dias > 0 ? ((p.peso_kg - prev.peso_kg) / dias).toFixed(2)
          : (!prev && diasDesdeNac > 0 ? (p.peso_kg / diasDesdeNac).toFixed(2) : '—');
        const gdpLabel = !prev && diasDesdeNac != null ? 'desde nac.' : 'kg/día';
        const colGan = prev ? (p.peso_kg >= prev.peso_kg ? 'color:var(--verde)' : 'color:var(--rojo)') : '';
        return `<tr>
          <td>${fmtFecha(p.fecha)}</td>
          <td style="font-weight:700">${p.peso_kg} kg</td>
          <td style="color:var(--texto-suave)">${dias}</td>
          <td style="${colGan};font-weight:600">${gan !== '—' ? (p.peso_kg >= (prev?.peso_kg||0) ? '+' : '') + gan + ' kg' : '—'}</td>
          <td style="font-weight:600">${gdp !== '—' ? gdp + ' ' + gdpLabel : '—'}</td>
          <td style="font-size:12px;color:var(--texto-suave)">${p.observaciones || '—'}</td>
          <td><button class="btn btn-danger" style="padding:2px 8px;font-size:11px" onclick="borrarPesadaAnimal('${p.id}','${a.id}')">🗑️</button></td>
        </tr>`;
      }).join('')}</tbody>
    </table></div>`
    : `<div class="empty-state" style="padding:24px"><div class="icon">⚖️</div><p>Sin pesadas registradas</p></div>`;

    return `<div class="card-body" style="padding-top:12px">
      ${edadHtml}
      ${tablaPesadas}
    </div>`;
  }

  if (tab === 'medico') {
    return `<div class="card-body" style="padding-top:12px">
      ${sanidadDelAnimal.length ? `<div class="table-wrap"><table>
        <thead><tr><th>Fecha</th><th>Tipo</th><th>Producto</th><th>Dosis</th><th>Veterinario</th><th>Obs.</th><th></th></tr></thead>
        <tbody>${sanidadDelAnimal.map(s => `<tr>
          <td>${fmtFecha(s.fecha)}</td>
          <td><span class="badge badge-bordo">${s.tipo || '—'}</span></td>
          <td>${s.producto || '—'}</td><td>${s.dosis || '—'}</td>
          <td>${s.veterinario || '—'}</td><td>${s.observaciones || '—'}</td>
          <td><button class="btn btn-danger" style="padding:2px 8px;font-size:11px" onclick="borrarSanidadAnimal('${s.id}')">🗑️</button></td>
        </tr>`).join('')}</tbody>
      </table></div>` : `<div class="empty-state" style="padding:24px"><div class="icon">💉</div><p>Sin tratamientos registrados</p></div>`}
    </div>`;
  }
  return '';
}

// ── Form novedad unificado ────────────────────────────────

function toggleFormNovedad() {
  const f = document.getElementById('form-novedad-wrap');
  const abriendo = f.style.display === 'none';
  f.style.display = abriendo ? '' : 'none';
  if (abriendo) {
    const fd = document.getElementById('nov-fecha-main');
    if (fd && !fd.value) fd.value = new Date().toISOString().split('T')[0];
    onChangeTipoNovedad();
    f.scrollIntoView({ behavior: 'smooth' });
  }
}

function abrirNuevoNovedad(rodeoId) {
  const f = document.getElementById('form-novedad-wrap');
  f.style.display = '';
  const fd = document.getElementById('nov-fecha-main');
  if (fd && !fd.value) fd.value = new Date().toISOString().split('T')[0];
  const sr = document.getElementById('nov-rodeo-main');
  if (sr) sr.value = rodeoId;
  onChangeTipoNovedad();
  f.scrollIntoView({ behavior: 'smooth' });
}

function onChangeTipoNovedad() {
  const tipo = document.getElementById('nov-tipo-main')?.value;
  const panels = ['nov-panel-trabajo', 'nov-panel-nacimiento', 'nov-panel-ingreso', 'nov-panel-destete', 'nov-panel-aborto', 'nov-panel-baja', 'nov-panel-traslado', 'nov-panel-categoria', 'nov-panel-entrada-toros', 'nov-panel-retiro-toros', 'nov-panel-pesada'];
  const mapa = {
    'Trabajo de manga': 'nov-panel-trabajo',
    'Nacimiento': 'nov-panel-nacimiento',
    'Ingreso': 'nov-panel-ingreso',
    'Destete': 'nov-panel-destete',
    'Aborto': 'nov-panel-aborto',
    'Muerte': 'nov-panel-baja',
    'Venta / Salida': 'nov-panel-baja',
    'Traslado': 'nov-panel-traslado',
    'Cambio de categoría': 'nov-panel-categoria',
    'Entrada de toros': 'nov-panel-entrada-toros',
    'Retiro de toros': 'nov-panel-retiro-toros',
    'Pesada': 'nov-panel-pesada'
  };
  panels.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
  });
  const target = mapa[tipo];
  if (target) {
    const el = document.getElementById(target);
    if (el) el.style.display = '';
  }
  if (tipo === 'Trabajo de manga') onChangeSubtipoNovedad();
  if (tipo === 'Pesada') {
    const rodeoId = document.getElementById('nov-rodeo-main')?.value;
    if (rodeoId) renderListaPesadaNov(rodeoId);
  }
}

function renderListaPesadaNov(rodeoId) {
  const lista = document.getElementById('nov-pesada-lista');
  if (!lista) return;
  const animales = animalesRodeo.filter(a => a.rodeo_id === rodeoId)
    .sort((a,b) => (a.caravana_interna||'').localeCompare(b.caravana_interna||'', undefined, {numeric:true}));
  if (!animales.length) { lista.innerHTML = '<div style="color:var(--texto-suave)">Sin animales identificados en este rodeo.</div>'; return; }
  lista.innerHTML = `<div class="table-wrap"><table>
    <thead><tr><th>Caravana</th><th>Categoría</th><th>Último peso</th><th>Peso hoy (kg)</th></tr></thead>
    <tbody>${animales.map(a => {
      const ultPes = pesadasAnimal.filter(p => p.animal_id === a.id).sort((x,y) => new Date(y.fecha)-new Date(x.fecha))[0];
      return `<tr>
        <td style="font-weight:700">#${caravanaDisplay(a)}</td>
        <td><span class="badge badge-${a.sexo==='Hembra'?'bordo':'cielo'}" style="font-size:11px">${a.categoria||a.sexo}</span></td>
        <td style="color:var(--texto-suave)">${ultPes ? ultPes.peso_kg + ' kg · ' + fmtFecha(ultPes.fecha) : '—'}</td>
        <td><input type="number" step="0.1" min="0" placeholder="kg" data-animal-id="${a.id}" class="pes-nov-input" style="width:90px;border:1px solid var(--gris-borde);border-radius:4px;padding:4px 6px;font-size:13px"></td>
      </tr>`;
    }).join('')}</tbody>
  </table></div>`;
}

function onChangeSubtipoNovedad() {
  const subtipo = document.getElementById('nov-subtipo')?.value;
  const esTacto = subtipo === 'Tacto / Preñez';
  const esInseminacion = subtipo === 'Inseminación (IATF)' || subtipo === 'Servicio';
  const esTactoOIns = esTacto || esInseminacion;
  const pp = document.getElementById('nov-panel-productos');
  const pt = document.getElementById('nov-panel-tacto');
  const pi = document.getElementById('nov-panel-inseminacion');
  if (pp) pp.style.display = esTactoOIns ? 'none' : '';
  if (pt) pt.style.display = esTacto ? '' : 'none';
  if (pi) pi.style.display = esInseminacion ? '' : 'none';
  // Ocultar campos redundantes para tacto e inseminación
  const fgCant = document.getElementById('nov-fg-cant-trab');
  const fgSel  = document.getElementById('nov-fg-sel-trab');
  if (fgCant) fgCant.style.display = esTactoOIns ? 'none' : '';
  if (fgSel)  fgSel.style.display  = esTactoOIns ? 'none' : '';
  // En tacto: cambiar la etiqueta del campo fecha a "Fecha del tacto"
  const labelFecha = document.querySelector('label[for="nov-fecha-main"]') ||
    document.querySelector('#nov-fecha-main')?.closest('.form-group')?.querySelector('label');
  if (labelFecha) labelFecha.textContent = esTacto ? 'Fecha del tacto' : 'Fecha';
  const rodeoId = document.getElementById('nov-rodeo-main')?.value;
  if (esTacto && rodeoId) renderListaTactoNov(rodeoId);
  if (esInseminacion && rodeoId) renderListaInseminacion(rodeoId, subtipo);
}

function renderListaInseminacion(rodeoId, subtipo) {
  const lista = document.getElementById('nov-inseminacion-lista');
  if (!lista) return;
  const hembras = animalesRodeo.filter(a => a.rodeo_id === rodeoId && a.sexo === 'Hembra');
  if (!hembras.length) {
    lista.innerHTML = '<div style="color:var(--texto-suave);font-size:13px">No hay hembras identificadas en este rodeo.</div>';
    return;
  }
  const metodo = subtipo === 'Inseminación (IATF)' ? 'IATF' : 'Toro';
  lista.innerHTML = `<div class="table-wrap"><table>
    <thead><tr><th>Caravana</th><th>Categoría</th><th>Último servicio</th><th>Incluir</th><th>Toro / Semen</th><th>Observaciones</th></tr></thead>
    <tbody>${hembras.map(a => {
      const ultimoSrv = serviciosAnimal.filter(s => s.animal_id === a.id).sort((x,y) => new Date(y.fecha)-new Date(x.fecha))[0];
      return `<tr>
        <td><strong>#${caravanaDisplay(a)}</strong></td>
        <td>${a.categoria || '—'}</td>
        <td>${ultimoSrv ? fmtFecha(ultimoSrv.fecha) + ' · ' + (ultimoSrv.resultado || '—') : '—'}</td>
        <td><input type="checkbox" class="ins-check" data-animal-id="${a.id}" checked style="width:18px;height:18px;cursor:pointer"></td>
        <td><input type="text" class="ins-toro" data-animal-id="${a.id}" placeholder="Ej: Tornado, ABS-123" style="font-size:12px;padding:4px 6px;width:140px"></td>
        <td><input type="text" class="ins-obs" data-animal-id="${a.id}" placeholder="Opcional" style="font-size:12px;padding:4px 6px;width:140px"></td>
      </tr>`;
    }).join('')}</tbody>
  </table></div>
  <div style="margin-top:8px;font-size:12px;color:var(--texto-suave)">Podés completar un toro/semen global arriba en "Observaciones" y sobreescribir individualmente acá. Destildá las que no fueron inseminadas.</div>`;
}

function onChangeRodeoNovedad() {
  ['sel-trab','sel-destete','sel-aborto','sel-et','sel-rt','sel-baja','sel-traslado','sel-cat'].forEach(id => {
    const el = document.getElementById(id);
    if (el) { el.innerHTML = ''; el.style.display = 'none'; }
  });
  poblarSelectCampania();
  onChangeTipoNovedad();
  const tipo = document.getElementById('nov-tipo-main')?.value;
  const rodeoId = document.getElementById('nov-rodeo-main')?.value;
  if (tipo === 'Pesada' && rodeoId) renderListaPesadaNov(rodeoId);
  if (tipo === 'Nacimiento' && rodeoId) {
    // Refrescar el select de madre en las filas de nacimiento ya abiertas
    const hembras = animalesRodeo.filter(a => a.rodeo_id === rodeoId && tieneVidaReproductiva(a));
    const preñadas = [], pendientes = [], otras = [];
    for (const h of hembras) {
      const ciclos = ciclosDeAnimal(h.id);
      const ult = ciclos.length ? ciclos[ciclos.length - 1] : null;
      if (ult?.estado === 'preñada') {
        const fppTxt = ult.fpp ? ' · FPP ' + fmtFecha(ult.fpp.toISOString().slice(0,10)) : '';
        preñadas.push(`<option value="${h.id}">#${caravanaDisplay(h)} · Preñada${fppTxt}</option>`);
      } else if (ult?.estado === 'pendiente') {
        pendientes.push(`<option value="${h.id}">#${caravanaDisplay(h)} · Pendiente</option>`);
      } else {
        otras.push(`<option value="${h.id}">#${caravanaDisplay(h)} · Sin preñez registrada</option>`);
      }
    }
    const opts = '<option value="">— Sin identificar —</option>' +
      preñadas.join('') + pendientes.join('') + otras.join('');
    document.querySelectorAll('.nacimiento-row .nac-madre').forEach(sel => { sel.innerHTML = opts; });
  }
}

function poblarSelectCampania() {
  const sel = document.getElementById('nov-campania');
  if (!sel) return;
  const rodeoId = document.getElementById('nov-rodeo-main')?.value;
  const camps = rodeoId ? campanias.filter(c => c.rodeo_id === rodeoId) : campanias;
  const activa = camps.find(c => c.activa);
  sel.innerHTML = '<option value="">— Sin campaña —</option>' +
    camps.map(c => `<option value="${c.id}"${c.activa ? ' selected' : ''}>${c.nombre}${c.activa ? ' ✓' : ''}</option>`).join('');
}

async function nuevaCampaniaRodeo() {
  const rodeoId = document.getElementById('nov-rodeo-main')?.value;
  if (!rodeoId) { toast('Seleccioná un rodeo primero', 'var(--tierra)'); return; }
  const nombre = prompt('Nombre de la campaña (ej: 26/27):');
  if (!nombre?.trim()) return;
  const fecha = document.getElementById('nov-fecha-main')?.value || new Date().toISOString().split('T')[0];
  // Marcar la anterior como inactiva
  const anterior = campanias.find(c => c.rodeo_id === rodeoId && c.activa);
  if (anterior) await sb('PATCH', 'campanias_rodeo', { activa: false }, `?id=eq.${anterior.id}`);
  const res = await sb('POST', 'campanias_rodeo', {
    rodeo_id: rodeoId, nombre: nombre.trim(), fecha_inicio_servicio: fecha, activa: true
  });
  if (res?.[0]) {
    if (anterior) anterior.activa = false;
    campanias.unshift(res[0]);
    poblarSelectCampania();
    document.getElementById('nov-campania').value = res[0].id;
    toast(`✅ Campaña "${nombre.trim()}" creada`);
  } else toast('❌ Error al crear campaña', 'var(--rojo)');
}

// ── Selector de animales para novedades ───────────────────

function toggleSelectorAnimalesNov(containerId, filtroSexo, filtroCategoria) {
  const cont = document.getElementById(containerId);
  if (!cont) return;
  const isHidden = cont.style.display === 'none';
  cont.style.display = isHidden ? '' : 'none';
  if (isHidden) {
    const rodeoId = document.getElementById('nov-rodeo-main')?.value;
    if (rodeoId) renderSelectorAnimalesNov(containerId, rodeoId, filtroSexo, filtroCategoria);
  }
}

function renderSelectorAnimalesNov(containerId, rodeoId, filtroSexo, filtroCategoria) {
  const cont = document.getElementById(containerId);
  if (!cont) return;

  // Para entrada de toros: mostrar todos los animales de TODOS los rodeos con categoría toro
  let lista;
  if (filtroCategoria && containerId === 'sel-et') {
    lista = animalesRodeo.filter(a => filtroCategoria.includes(a.categoria) && a.activo !== false);
  } else {
    lista = animalesRodeo.filter(a => a.rodeo_id === rodeoId && a.activo !== false);
    if (filtroSexo) lista = lista.filter(a => a.sexo === filtroSexo);
    if (filtroCategoria) lista = lista.filter(a => filtroCategoria.includes(a.categoria));
  }

  if (!lista.length) {
    cont.innerHTML = '<div style="padding:8px;font-size:12px;color:var(--texto-suave)">Sin animales en este rodeo con ese criterio</div>';
    return;
  }

  cont.innerHTML = `
    <div style="display:flex;gap:8px;margin-bottom:8px">
      <button type="button" class="btn btn-secondary" style="font-size:11px;padding:3px 10px" onclick="seleccionarTodosNov('${containerId}',true)">Todos</button>
      <button type="button" class="btn btn-secondary" style="font-size:11px;padding:3px 10px" onclick="seleccionarTodosNov('${containerId}',false)">Ninguno</button>
      <span id="${containerId}-resumen" style="font-size:12px;color:var(--texto-suave);align-self:center"></span>
    </div>
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:6px;max-height:220px;overflow-y:auto;padding:8px;border:1px solid var(--gris-borde);border-radius:6px;background:var(--fondo)">
      ${lista.map(a => {
        const car = caravanaDisplay(a);
        return `<label style="display:flex;align-items:center;gap:6px;font-size:12px;cursor:pointer;padding:4px 6px;border-radius:4px;background:var(--blanco,#fff)">
          <input type="checkbox" class="nov-animal-check" data-id="${a.id}" data-caravana="${car}" checked onchange="actualizarResumenSelector('${containerId}')">
          <span><strong>${car}</strong> <span style="color:var(--texto-suave);font-size:11px">${a.categoria || ''}</span></span>
        </label>`;
      }).join('')}
    </div>`;
  actualizarResumenSelector(containerId);
}

function seleccionarTodosNov(containerId, checked) {
  document.querySelectorAll(`#${containerId} .nov-animal-check`).forEach(cb => { cb.checked = checked; });
  actualizarResumenSelector(containerId);
}

function actualizarResumenSelector(containerId) {
  const total = document.querySelectorAll(`#${containerId} .nov-animal-check`).length;
  const sel = document.querySelectorAll(`#${containerId} .nov-animal-check:checked`).length;
  const res = document.getElementById(`${containerId}-resumen`);
  if (res) res.textContent = `${sel} de ${total} seleccionados`;
}

function getIdsSeleccionadosNov(containerId) {
  const cont = document.getElementById(containerId);
  if (!cont || cont.style.display === 'none') return []; // no abierto = todos
  const checks = [...document.querySelectorAll(`#${containerId} .nov-animal-check:checked`)];
  const total = document.querySelectorAll(`#${containerId} .nov-animal-check`).length;
  if (checks.length === total) return []; // todos = vacío
  return checks.map(cb => cb.dataset.id);
}

function getAnimalesPorSelector(containerId, rodeoId, filtroFn) {
  const ids = getIdsSeleccionadosNov(containerId);
  let base = animalesRodeo.filter(a => a.rodeo_id === rodeoId);
  if (filtroFn) base = base.filter(filtroFn);
  if (!ids.length) return base; // todos
  return base.filter(a => ids.includes(a.id));
}

function getCaravanaResumen(animales) {
  return animales.map(a => caravanaDisplay(a)).join(', ');
}

function renderListaTactoNov(rodeoId, mostrarTodas) {
  const lista = document.getElementById('nov-tacto-lista');
  if (!lista) return;
  const hembras = animalesRodeo.filter(a => a.rodeo_id === rodeoId && tieneVidaReproductiva(a));
  if (!hembras.length) {
    lista.innerHTML = '<div style="color:var(--texto-suave);font-size:13px">No hay vacas/vaquillonas identificadas en este rodeo. Cargalas primero desde la pestaña Animales.</div>';
    return;
  }

  // Clasificar por prioridad
  const conServicio = [], sinServicio = [];
  for (const a of hembras) {
    const ciclos = ciclosDeAnimal(a.id);
    const cicloGest = ciclos.slice().reverse().find(c => c.enGestacion);
    if (cicloGest) conServicio.push(a);
    else sinServicio.push(a);
  }
  const nEsperan = conServicio.length;
  // Si no se pasó mostrarTodas, leer el checkbox; sino usar el valor
  let mostrarTodasVal;
  if (mostrarTodas !== undefined) {
    mostrarTodasVal = mostrarTodas;
  } else {
    const chk = document.getElementById('tacto-mostrar-todas');
    mostrarTodasVal = chk ? chk.checked : (nEsperan === 0);
  }
  const hembrasVis = mostrarTodasVal ? hembras : conServicio;

  const rows = hembrasVis.map(a => {
    const ciclos = ciclosDeAnimal(a.id);
    const ult = ciclos.length ? ciclos[ciclos.length - 1] : null;

    // Ciclo abierto en gestación (puede haber dos ciclos: uno en lactancia + uno nuevo en gestación)
    const cicloGest = ciclos.slice().reverse().find(c => c.enGestacion) || null;
    const cicloLact = ciclos.slice().reverse().find(c => c.fase === 'lactancia') || null;

    let infoCiclo = '—';
    let srvId = '';
    let esToroCandidato = false; // animal sin ciclo en gestación: puede marcarse como toro suelto

    if (cicloGest) {
      const dias = cicloGest.diasGest != null ? ` · ${cicloGest.diasGest}d` : '';
      const toro = cicloGest.srv.toro ? ` · ${cicloGest.srv.toro}` : '';
      const res = cicloGest.resultado;
      infoCiclo = `${fmtFecha(cicloGest.fechaServicio)}${toro}${dias}`;
      srvId = cicloGest.id;
    } else {
      esToroCandidato = true;
      infoCiclo = cicloLact
        ? `<span style="color:var(--tierra);font-size:11px">En lactancia</span>`
        : '<span style="color:var(--texto-suave);font-size:11px">Sin servicio</span>';
    }

    const criaAlPie = cicloLact?.cria
      ? ` <span style="font-size:10px;color:var(--tierra)">🐣 cría #${caravanaDisplay(cicloLact.cria)}</span>`
      : '';

    const optsBase = `<option value="">— Sin cambio —</option>
      <option value="Preñada">Preñada</option>
      <option value="Vacía">Vacía</option>
      <option value="Repetidora">Repetidora</option>`;
    let optsExtra = '';
    if (esToroCandidato) {
      if (cicloLact?.partoInferido) {
        optsExtra += `<option value="_confirmar_parto">Confirmar parto (${fmtFecha(cicloLact.fechaPartoEfectiva)})</option>`;
      }
      optsExtra += `<option value="_toro_suelto">Preñada (toro suelto)</option>`;
    }

    return `<tr data-animal-id="${a.id}">
      <td><strong>#${caravanaDisplay(a)}</strong></td>
      <td>${a.categoria || '—'}</td>
      <td>${infoCiclo}${criaAlPie}</td>
      <td>
        <select data-animal-id="${a.id}" data-srv-id="${srvId}" data-lact-srv-id="${cicloLact?.id || ''}"
          data-parto-fecha="${cicloLact?.fechaPartoEfectiva || ''}" data-cria-id="${cicloLact?.cria?.id || ''}"
          class="tacto-resultado-nov"
          style="font-size:13px;padding:4px 8px"
          onchange="_onChangeTactoResultado(this)">
          ${optsBase}${optsExtra}
        </select>
        <select class="tacto-meses-nov" data-animal-id="${a.id}"
          style="font-size:13px;padding:4px 6px;display:none;margin-top:4px">
          <option value="">No sé</option>
          <option value="1">1 mes</option>
          <option value="2">2 meses</option>
          <option value="3">3 meses</option>
          <option value="4">4 meses</option>
          <option value="5">5 meses</option>
          <option value="6">6 meses</option>
          <option value="7">7 meses</option>
          <option value="8">8 meses</option>
          <option value="9">9 meses</option>
        </select>
        <div style="margin-top:4px">
          <span class="tacto-fecha-toggle" data-animal-id="${a.id}"
            style="font-size:11px;color:var(--cielo);cursor:pointer;text-decoration:underline"
            onclick="_toggleFechaTacto('${a.id}')">otra fecha</span>
          <input type="date" class="tacto-fecha-nov" data-animal-id="${a.id}"
            style="font-size:12px;padding:3px 6px;display:none;margin-left:4px">
        </div>
      </td>
      <td>
        <input type="text" class="tacto-obs-nov" data-animal-id="${a.id}"
          placeholder="opcional"
          style="font-size:12px;padding:3px 6px;width:140px;box-sizing:border-box">
      </td>
    </tr>`;
  }).join('');

  const sinServicioCount = sinServicio.length;
  const checkboxId = 'tacto-mostrar-todas';
  const checkedAttr = mostrarTodasVal ? 'checked' : '';
  const labelSin = sinServicioCount === 1 ? '1 animal sin servicio / en lactancia' : `${sinServicioCount} animales sin servicio / en lactancia`;

  lista.innerHTML = `
    <div style="margin-bottom:8px;display:flex;align-items:center;gap:12px;flex-wrap:wrap">
      <span style="font-size:13px;color:var(--texto-suave)"><strong>${nEsperan}</strong> ${nEsperan === 1 ? 'vaca espera' : 'vacas esperan'} tacto</span>
      ${sinServicioCount > 0 ? `<label style="font-size:12px;color:var(--texto-suave);cursor:pointer;display:flex;align-items:center;gap:5px">
        <input type="checkbox" id="${checkboxId}" ${checkedAttr}
          onchange="renderListaTactoNov(document.getElementById('nov-rodeo-main').value, this.checked)">
        Mostrar también ${labelSin}
      </label>` : ''}
    </div>
    <div style="margin-bottom:8px;display:flex;align-items:center;gap:8px;flex-wrap:wrap">
      <span style="font-size:12px;color:var(--texto-suave)">Poner todas en:</span>
      <button type="button" style="font-size:12px;padding:3px 10px;cursor:pointer"
        onclick="_tactoPonerTodas('')">— Sin cambio</button>
      <button type="button" style="font-size:12px;padding:3px 10px;cursor:pointer"
        onclick="_tactoPonerTodas('Preñada')">Preñada</button>
      <button type="button" style="font-size:12px;padding:3px 10px;cursor:pointer"
        onclick="_tactoPonerTodas('Vacía')">Vacía</button>
    </div>
    <div class="table-wrap"><table>
    <thead><tr><th>Caravana</th><th>Categoría</th><th>Ciclo abierto</th><th>Resultado</th><th>Observación</th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>
  <div id="tacto-contador-pie" style="margin-top:8px;font-size:12px;color:var(--texto-suave)"></div>`;
}

function _onChangeTactoResultado(sel) {
  const animalId = sel.dataset.animalId;
  const mesesInput = document.querySelector(`.tacto-meses-nov[data-animal-id="${animalId}"]`);
  if (mesesInput) mesesInput.style.display = sel.value === '_toro_suelto' ? '' : 'none';
  _tactoActualizarContador();
}

function _toggleFechaTacto(animalId) {
  const input = document.querySelector(`.tacto-fecha-nov[data-animal-id="${animalId}"]`);
  const toggle = document.querySelector(`.tacto-fecha-toggle[data-animal-id="${animalId}"]`);
  if (!input) return;
  const visible = input.style.display !== 'none';
  input.style.display = visible ? 'none' : '';
  if (toggle) toggle.style.display = visible ? '' : 'none';
  if (!visible && !input.value) {
    // Pre-llenar con la fecha de cabecera
    const fechaCab = document.getElementById('nov-fecha-main')?.value;
    if (fechaCab) input.value = fechaCab;
  }
}

function _tactoPonerTodas(valor) {
  document.querySelectorAll('.tacto-resultado-nov').forEach(sel => {
    sel.value = valor;
    _onChangeTactoResultado(sel);
  });
  _tactoActualizarContador();
}

function _tactoActualizarContador() {
  const pie = document.getElementById('tacto-contador-pie');
  if (!pie) return;
  let prenadas = 0, vacias = 0, sinCambio = 0;
  document.querySelectorAll('.tacto-resultado-nov').forEach(sel => {
    if (sel.value === 'Preñada' || sel.value === '_toro_suelto') prenadas++;
    else if (sel.value === 'Vacía') vacias++;
    else sinCambio++;
  });
  const partes = [];
  if (prenadas) partes.push(`<strong>${prenadas}</strong> preñada${prenadas !== 1 ? 's' : ''}`);
  if (vacias) partes.push(`<strong>${vacias}</strong> vacía${vacias !== 1 ? 's' : ''}`);
  if (sinCambio) partes.push(`<strong>${sinCambio}</strong> sin cambio`);
  pie.innerHTML = partes.join(' · ');
}

// Valida las filas del tacto sin tocar la DB. Retorna null si hay errores duros (ya marcados en UI),
// o { confirms: [] } para continuar (con o sin diálogos de confirmación).
function _prevalidarTactoNov(fechaCabecera) {
  const filas = document.querySelectorAll('.tacto-resultado-nov');
  const hoy = new Date(); hoy.setHours(23, 59, 59, 0);
  const erroresDuros = [];
  const confirms = [];

  for (const sel of filas) {
    const resultado = sel.value;
    const animalId = sel.dataset.animalId;
    const animal = animalesRodeo.find(a => a.id === animalId);
    const obs = document.querySelector(`.tacto-obs-nov[data-animal-id="${animalId}"]`)?.value.trim() || '';
    if (!resultado) {
      if (obs) { erroresDuros.push({ animalId, mensaje: 'tiene observación pero sin resultado' }); }
      continue;
    }
    if (resultado === '_confirmar_parto') continue; // solo confirma fecha_parto, sin validaciones adicionales
    const srvId = sel.dataset.srvId;
    const fechaTacto = document.querySelector(`.tacto-fecha-nov[data-animal-id="${animalId}"]`)?.value || fechaCabecera;

    if (fechaTacto && fechaLocal(fechaTacto) > hoy) {
      erroresDuros.push({ animalId, mensaje: 'fecha futura' }); continue;
    }
    if (srvId) {
      const srv = serviciosAnimal.find(s => s.id === srvId);
      if (srv?.fecha && fechaTacto && fechaLocal(fechaTacto) < fechaLocal(srv.fecha)) {
        erroresDuros.push({ animalId, mensaje: `tacto anterior al servicio del ${fmtFecha(srv.fecha)}` }); continue;
      }
      if (srv?.fecha && fechaTacto) {
        const dias = Math.floor((fechaLocal(fechaTacto) - fechaLocal(srv.fecha)) / 86400000);
        if (dias < 28) confirms.push(`#${caravanaDisplay(animal)}: solo ${dias}d desde el servicio (< 28)`);
      }
      if (resultado !== '_toro_suelto') {
        const resActual = srv?.resultado || 'Pendiente';
        if (resActual !== 'Pendiente' && resActual !== resultado)
          confirms.push(`#${caravanaDisplay(animal)}: cambia "${resActual}" → "${resultado}"`);
      }
    }
  }

  if (erroresDuros.length) {
    _marcarErroresTactoUI(erroresDuros);
    toast(`⚠️ ${erroresDuros.length} fila${erroresDuros.length !== 1 ? 's' : ''} inválida${erroresDuros.length !== 1 ? 's' : ''} — corregí antes de guardar`, 'var(--rojo)');
    return null;
  }
  return { confirms };
}

function _marcarErroresTactoUI(errors) {
  document.querySelectorAll('.tacto-error-msg').forEach(e => e.remove());
  document.querySelectorAll('tr[data-animal-id]').forEach(tr => { tr.style.background = ''; });
  for (const { animalId, mensaje } of errors) {
    const tr = document.querySelector(`tr[data-animal-id="${animalId}"]`);
    if (!tr) continue;
    tr.style.background = '#fce8e8';
    const msgEl = document.createElement('div');
    msgEl.className = 'tacto-error-msg';
    msgEl.style.cssText = 'font-size:11px;color:#c0392b;margin-top:3px;font-weight:600';
    msgEl.textContent = '⚠ ' + mensaje;
    const resultCell = tr.querySelector('.tacto-resultado-nov')?.closest('td');
    if (resultCell) resultCell.appendChild(msgEl);
  }
}

// Guarda las filas ya validadas. Retorna { actualizados, detalles, erroresRed }.
async function guardarTactoNov(cabecera, novedadId = null) {
  const filas = document.querySelectorAll('.tacto-resultado-nov');
  const campaniaId = document.getElementById('nov-campania')?.value || null;
  let actualizados = 0;
  const detalles = [];
  const erroresRed = [];

  for (const sel of filas) {
    const resultado = sel.value;
    if (!resultado) continue;
    const srvId = sel.dataset.srvId;
    const animalId = sel.dataset.animalId;
    const animal = animalesRodeo.find(a => a.id === animalId);
    const fechaTacto = document.querySelector(`.tacto-fecha-nov[data-animal-id="${animalId}"]`)?.value || cabecera.fecha;
    const obsNueva = document.querySelector(`.tacto-obs-nov[data-animal-id="${animalId}"]`)?.value.trim() || '';

    if (resultado === '_confirmar_parto') {
      const lactSrvId = sel.dataset.lactSrvId;
      if (lactSrvId) {
        const partoFecha = sel.dataset.partoFecha || null;
        const criaId = sel.dataset.criaId || null;
        const r = await sb('PATCH', 'servicios_animal',
          { fecha_parto: partoFecha, cria_id: criaId || undefined },
          `?id=eq.${lactSrvId}`);
        if (r) {
          detalles.push({ servicio_id: lactSrvId, creado: false, accion: 'confirmar_parto' });
          actualizados++;
        } else erroresRed.push(`#${caravanaDisplay(animal)} — error al confirmar parto`);
      }
    } else if (resultado === '_toro_suelto') {
      const mesesVal = document.querySelector(`.tacto-meses-nov[data-animal-id="${animalId}"]`)?.value;
      const meses = mesesVal ? parseInt(mesesVal) : null;
      let fEstStr;
      if (meses) {
        const fBase = fechaTacto ? fechaLocal(fechaTacto) : fechaLocal(cabecera.fecha);
        const fEst = new Date(fBase.getTime() - meses * 30.44 * 86400000);
        fEstStr = fEst.getFullYear() + '-' + String(fEst.getMonth()+1).padStart(2,'0') + '-' + String(fEst.getDate()).padStart(2,'0');
      } else {
        fEstStr = fechaTacto || cabecera.fecha; // sin meses conocidos: fecha del tacto
      }
      const r = await sb('POST', 'servicios_animal', {
        animal_id: animalId, fecha: fEstStr, metodo: 'Toro suelto',
        resultado: 'Preñada', fecha_tacto: fechaTacto,
        meses_gestacion_tacto: meses, novedad_id: novedadId,
        ...(obsNueva ? { observaciones: obsNueva } : {}),
        ...(campaniaId ? { campania_id: campaniaId } : {})
      });
      if (r?.[0]) {
        detalles.push({
          servicio_id: r[0].id, animal_id: animalId, creado: true,
          resultado_anterior: null, fecha_tacto_anterior: null,
          resultado_nuevo: 'Preñada', fecha_tacto_nueva: fechaTacto,
          observacion: obsNueva || null, meses: document.querySelector(`.tacto-meses-nov[data-animal-id="${animalId}"]`)?.value ? parseInt(document.querySelector(`.tacto-meses-nov[data-animal-id="${animalId}"]`).value) : null
        });
        actualizados++;
      } else erroresRed.push(`#${caravanaDisplay(animal)} — error al crear servicio`);
    } else if (srvId) {
      const srv = serviciosAnimal.find(s => s.id === srvId);
      const obsExistente = srv?.observaciones || '';
      const obsFinal = obsExistente && obsNueva
        ? obsExistente + ' | ' + obsNueva
        : (obsNueva || obsExistente || undefined);
      const patchData = { resultado, fecha_tacto: fechaTacto };
      if (obsFinal !== undefined) patchData.observaciones = obsFinal;
      const r = await sb('PATCH', 'servicios_animal', patchData, `?id=eq.${srvId}`);
      if (r) {
        detalles.push({
          servicio_id: srvId, animal_id: animalId, creado: false,
          resultado_anterior: srv?.resultado || 'Pendiente',
          fecha_tacto_anterior: srv?.fecha_tacto || null,
          resultado_nuevo: resultado, fecha_tacto_nueva: fechaTacto,
          observacion: obsNueva || null, meses: null
        });
        actualizados++;
      } else erroresRed.push(`#${caravanaDisplay(animal)} — error al guardar`);
    }
    // Sin srvId y no es toro suelto: vaca sin ciclo abierto, salteamos silenciosamente
  }

  return { actualizados, detalles, erroresRed };
}

function agregarInsumoManga() {
  const list = document.getElementById('nov-insumos-list') || document.getElementById('tm-insumos-list');
  if (!list) return;
  const div = document.createElement('div');
  div.className = 'insumo-row';
  div.style.cssText = 'display:grid;grid-template-columns:2fr 1fr 1fr auto;gap:8px;align-items:end;margin-bottom:8px';
  div.innerHTML = `
    <div class="form-group" style="margin:0"><label>Producto / Vacuna</label><input type="text" class="tm-producto" placeholder="Ej: Glipondin 4"></div>
    <div class="form-group" style="margin:0"><label>Dosis</label><input type="text" class="tm-dosis" placeholder="Ej: 5cc/animal"></div>
    <div class="form-group" style="margin:0"><label>Consumo total</label><input type="text" class="tm-consumo" placeholder="Ej: 250cc"></div>
    <button type="button" onclick="this.closest('.insumo-row').remove()" style="background:none;border:none;font-size:18px;cursor:pointer;color:var(--rojo);padding-bottom:6px;line-height:1">✕</button>`;
  list.appendChild(div);
}

function agregarNacimientoRow() {
  const list = document.getElementById('nov-nacimientos-list');
  if (!list) return;
  const rodeoId = document.getElementById('nov-rodeo-main')?.value;
  const hembras = rodeoId
    ? animalesRodeo.filter(a => a.rodeo_id === rodeoId && tieneVidaReproductiva(a))
    : [];

  // Clasificar por estado reproductivo (solo pista visual; el guardado hace fresh fetch)
  const preñadas = [], pendientes = [], otras = [];
  for (const h of hembras) {
    const ciclos = ciclosDeAnimal(h.id);
    const ult = ciclos.length ? ciclos[ciclos.length - 1] : null;
    if (ult?.estado === 'preñada') {
      const fppTxt = ult.fpp ? ' · FPP ' + fmtFecha(ult.fpp.toISOString().slice(0,10)) : '';
      preñadas.push(`<option value="${h.id}">#${caravanaDisplay(h)} · Preñada${fppTxt}</option>`);
    } else if (ult?.estado === 'pendiente') {
      pendientes.push(`<option value="${h.id}">#${caravanaDisplay(h)} · Pendiente</option>`);
    } else {
      otras.push(`<option value="${h.id}">#${caravanaDisplay(h)} · Sin preñez registrada</option>`);
    }
  }
  const opts = '<option value="">— Sin identificar —</option>' +
    preñadas.join('') + pendientes.join('') + otras.join('');

  const div = document.createElement('div');
  div.className = 'nacimiento-row';
  div.style.cssText = 'display:grid;grid-template-columns:1fr 1fr 1fr 1fr 100px auto;gap:8px;align-items:end;margin-bottom:8px;background:var(--fondo);padding:8px;border-radius:6px';
  div.innerHTML = `
    <div class="form-group" style="margin:0"><label>Sexo</label><select class="nac-sexo" onchange="this.closest('.nacimiento-row').querySelector('.nac-cat').innerHTML=catsPorSexo(this.value).map(c=>'<option>'+c+'</option>').join('')"><option>Macho</option><option>Hembra</option></select></div>
    <div class="form-group" style="margin:0"><label>Categoría</label><select class="nac-cat">${CATS_MACHO.map(c=>`<option>${c}</option>`).join('')}</select></div>
    <div class="form-group" style="margin:0"><label>Caravana (opc.)</label><input type="text" class="nac-caravana" placeholder="Ej: 06"></div>
    <div class="form-group" style="margin:0"><label>Madre</label><select class="nac-madre">${opts}</select></div>
    <div class="form-group" style="margin:0"><label style="font-size:11px">Nació muerto</label><div style="padding-top:6px"><input type="checkbox" class="nac-muerto" style="width:18px;height:18px;cursor:pointer"></div></div>
    <button type="button" onclick="this.closest('.nacimiento-row').remove()" style="background:none;border:none;font-size:18px;cursor:pointer;color:var(--rojo);padding-top:18px;line-height:1">✕</button>`;
  list.appendChild(div);
}

function resetFormNovedad() {
  document.getElementById('nov-fecha-main').value = '';
  document.getElementById('nov-rodeo-main').value = '';
  document.getElementById('nov-tipo-main').value = 'Trabajo de manga';
  ['sel-trab','sel-destete','sel-aborto','sel-et','sel-rt','sel-baja','sel-traslado','sel-cat'].forEach(id => {
    const el = document.getElementById(id);
    if (el) { el.innerHTML = ''; el.style.display = 'none'; }
  });
  ['nov-subtipo','nov-vet','nov-campania','nov-obs-trab',
   'ing-cantidad','ing-raza','ing-procedencia','ing-caravanas',
   'baja-motivo',
   'destete-cantidad','aborto-obs',
   'et-fecha-retiro','et-obs','rt-obs'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const nl = document.getElementById('nov-insumos-list');
  if (nl) nl.innerHTML = '';
  const nacl = document.getElementById('nov-nacimientos-list');
  if (nacl) nacl.innerHTML = '';
  onChangeTipoNovedad();
}

// ── Dispatcher guardarNovedad ─────────────────────────────

let _guardandoNovedad = false;

async function guardarNovedad() {
  if (_guardandoNovedad) return;
  const btn = document.querySelector('button[onclick="guardarNovedad()"]');
  const btnLabel = btn?.textContent;
  _guardandoNovedad = true;
  if (btn) { btn.disabled = true; btn.textContent = 'Guardando…'; }
  try {
    const tipo = document.getElementById('nov-tipo-main').value;
    const rodeoId = document.getElementById('nov-rodeo-main').value;
    const fecha = document.getElementById('nov-fecha-main').value;

    if (!rodeoId) { toast('Seleccioná un rodeo', 'var(--rojo)'); return; }
    if (!fecha) { toast('Ingresá la fecha', 'var(--rojo)'); return; }

    if (tipo === 'Trabajo de manga') await procesarNovTrabajoManga(rodeoId, fecha);
    else if (tipo === 'Nacimiento') await procesarNovNacimientos(rodeoId, fecha);
    else if (tipo === 'Ingreso') await procesarNovIngreso(rodeoId, fecha);
    else if (tipo === 'Destete') await procesarNovDestete(rodeoId, fecha);
    else if (tipo === 'Aborto') await procesarNovAborto(rodeoId, fecha);
    else if (tipo === 'Muerte' || tipo === 'Venta / Salida') await procesarNovBaja(rodeoId, fecha, tipo);
    else if (tipo === 'Traslado') await procesarNovTraslado(rodeoId, fecha);
    else if (tipo === 'Cambio de categoría') await procesarNovCambioCategoria(rodeoId, fecha);
    else if (tipo === 'Entrada de toros') await procesarNovEntradaToros(rodeoId, fecha);
    else if (tipo === 'Retiro de toros') await procesarNovRetiroToros(rodeoId, fecha);
    else if (tipo === 'Pesada') await procesarNovPesada(rodeoId, fecha);
  } finally {
    _guardandoNovedad = false;
    if (btn) { btn.disabled = false; btn.textContent = btnLabel; }
  }
}

function aplicarPesoPromedioATodos() {
  const val = document.getElementById('pes-promedio-global')?.value;
  if (!val || parseFloat(val) <= 0) { toast('Ingresá un peso promedio válido', 'var(--tierra)'); return; }
  document.querySelectorAll('.pes-nov-input').forEach(inp => inp.value = val);
}

async function procesarNovPesada(rodeoId, fecha) {
  const inputs = document.querySelectorAll('.pes-nov-input');
  const registros = [];
  inputs.forEach(inp => {
    const peso = parseFloat(inp.value);
    if (peso > 0) registros.push({ animal_id: inp.dataset.animalId, fecha, peso_kg: peso });
  });
  if (!registros.length) { toast('Ingresá al menos un peso', 'var(--tierra)'); return; }

  // Guardar novedad resumen
  const novRes = await sb('POST', 'novedades_ganaderas', {
    rodeo_id: rodeoId, fecha, tipo: 'Pesada',
    cantidad: registros.length,
    descripcion: `${registros.length} animal${registros.length !== 1 ? 'es' : ''} pesados`
  });

  // Guardar pesadas individuales
  const novedadId = novRes?.[0]?.id || null;
  let ok = 0;
  for (const r of registros) {
    const res = await sb('POST', 'pesadas_animal', { ...r, ...(novedadId ? { novedad_id: novedadId } : {}) });
    if (res) { pesadasAnimal.push(...(Array.isArray(res) ? res : [res])); ok++; }
  }

  toast(`✅ Pesada registrada · ${ok} animal${ok !== 1 ? 'es' : ''}`);
  resetFormNovedad();
  document.getElementById('form-novedad-wrap').style.display = 'none';
  tabRodeoActiva = 'novedades';
  await cargarManga();
}

// ── Procesadores por tipo ─────────────────────────────────

async function procesarNovTrabajoManga(rodeoId, fecha) {
  const subtipo = document.getElementById('nov-subtipo').value;
  const veterinario = document.getElementById('nov-vet').value.trim();
  const cant = parseInt(document.getElementById('nov-cant-trab').value) || null;
  const campania = document.getElementById('nov-campania').value.trim();
  const observaciones = document.getElementById('nov-obs-trab').value.trim();
  const esTacto = subtipo === 'Tacto / Preñez';

  // Guardar novedades_ganaderas
  const novData = {
    rodeo_id: rodeoId, fecha, tipo: 'Trabajo de manga', subtipo,
    cantidad: cant, descripcion: [veterinario, campania, observaciones].filter(Boolean).join(' · ') || null
  };

  if (esTacto) {
    // Paso 1: validar sin tocar la DB
    const precheck = _prevalidarTactoNov(fecha);
    if (precheck === null) return; // errores duros marcados en UI
    if (precheck.confirms.length) {
      if (!confirm(`Atención:\n${precheck.confirms.join('\n')}\n\n¿Guardar de todas formas?`)) return;
    }

    // Paso 2: crear novedad
    const novRes = await sb('POST', 'novedades_ganaderas', { ...novData });
    if (!novRes?.[0]) { toast('❌ Error al crear novedad', 'var(--rojo)'); return; }
    const novedadId = novRes[0].id;

    // Paso 3: guardar tactos
    const { actualizados, detalles, erroresRed } = await guardarTactoNov({ fecha, observaciones }, novedadId);
    await sb('PATCH', 'novedades_ganaderas',
      { cantidad: actualizados, detalle: { tactos: detalles } },
      `?id=eq.${novedadId}`);

    if (erroresRed.length && !actualizados) {
      toast(`❌ Todos fallaron: ${erroresRed.slice(0,2).join('; ')}`, 'var(--rojo)');
      return;
    }
    if (erroresRed.length) {
      toast(`⚠️ ${actualizados} ok · ${erroresRed.length} error(es): ${erroresRed.slice(0,2).join('; ')}`, 'var(--tierra)');
      return;
    }
    toast(`✅ Tacto registrado · ${actualizados} animal${actualizados !== 1 ? 'es' : ''} actualizado${actualizados !== 1 ? 's' : ''}`);
    resetFormNovedad();
    document.getElementById('form-novedad-wrap').style.display = 'none';
    tabRodeoActiva = 'novedades';
    await cargarManga();
    return;
  }

  // Productos
  const filas = document.querySelectorAll('#nov-insumos-list .insumo-row');
  let items = Array.from(filas).map(row => ({
    producto: row.querySelector('.tm-producto')?.value.trim() || '',
    dosis: row.querySelector('.tm-dosis')?.value.trim() || '',
    consumo_total: row.querySelector('.tm-consumo')?.value.trim() || ''
  })).filter(i => i.producto);
  if (!items.length) items = [{ producto: '', dosis: '', consumo_total: '' }];

  const idsSelTrab = getIdsSeleccionadosNov('sel-trab');
  const caravanasFiltro = idsSelTrab.length
    ? animalesRodeo.filter(a => idsSelTrab.includes(a.id)).map(a => a.caravana_interna || a.caravana_electronica).filter(Boolean)
    : [];

  // Si no se especificó cantidad, calcularla automáticamente
  let cantFinal = cant;
  if (!cantFinal) {
    // Para inseminación: contar exactamente los checkboxes marcados
    const checksIns = document.querySelectorAll('.ins-check:checked');
    if (checksIns.length) {
      cantFinal = checksIns.length;
    } else {
      let animalesDelRodeo = animalesRodeo.filter(a => a.rodeo_id === rodeoId);
      if (caravanasFiltro.length) animalesDelRodeo = animalesDelRodeo.filter(a =>
        caravanasFiltro.includes(a.caravana_interna) || caravanasFiltro.includes(a.caravana_electronica));
      cantFinal = animalesDelRodeo.length || null;
    }
  }

  const cabecera = { fecha, rodeo_id: rodeoId, tipo: subtipo, veterinario, cantidad_animales: cantFinal, campania, observaciones,
    campo: (rodeos.find(r => r.id === rodeoId) || {}).campo || null };

  let ok = true;
  const trabajosGuardados = [];
  for (const item of items) {
    const r = await sb('POST', 'trabajos_manga', { ...cabecera, ...item });
    if (r && r[0]) trabajosGuardados.push({ ...r[0], ...item });
    else ok = false;
  }

  const esInseminacion = subtipo === 'Inseminación (IATF)' || subtipo === 'Servicio';

  const desc = items.map(i => i.producto).filter(Boolean).join(', ') || observaciones || subtipo;
  const novRes = await sb('POST', 'novedades_ganaderas', { ...novData, descripcion: desc });
  const novedadId = novRes?.[0]?.id || null;

  if (ok && esInseminacion) {
    await guardarInseminacion(cabecera, novedadId, subtipo);
  } else if (ok && trabajosGuardados.length) {
    await distribuirTrabajoAAnimales(cabecera, trabajosGuardados, rodeoId, caravanasFiltro, novedadId);
  }

  if (ok) {
    toast(esInseminacion ? '✅ Inseminación registrada en las fichas seleccionadas' : '✅ Trabajo registrado y distribuido');
    resetFormNovedad();
    document.getElementById('form-novedad-wrap').style.display = 'none';
    tabRodeoActiva = 'novedades';
    await cargarManga();
  } else toast('❌ Error al guardar', 'var(--rojo)');
}

// Dado un array de servicios (DB fresca), devuelve el ciclo abierto (Preñada > Pendiente, más nuevo)
function _cicloAbiertoFresh(srvsDB) {
  const srvs = srvsDB.slice().sort((a, b) => {
    const da = fechaLocal(a.fecha), db = fechaLocal(b.fecha);
    if (da - db !== 0) return da - db;
    return (a.created_at || '') < (b.created_at || '') ? -1 : 1;
  });
  const ciclos = [];
  for (const s of srvs) {
    const esTacto = (s.metodo || '').toLowerCase() === 'tacto';
    if (!esTacto || !ciclos.length) {
      const n = { srv: s, tactos: [], filas: [s] };
      if (esTacto) n.tactos.push(s);
      ciclos.push(n);
    } else {
      ciclos[ciclos.length - 1].tactos.push(s);
      ciclos[ciclos.length - 1].filas.push(s);
    }
  }
  const abiertos = ciclos.filter(c => {
    const ut = c.tactos.length ? c.tactos[c.tactos.length - 1] : null;
    const res = ut?.resultado || c.srv.resultado || 'Pendiente';
    if (res !== 'Preñada' && res !== 'Pendiente') return false;
    return !c.filas.some(f => f.fecha_parto);
  });
  return (
    abiertos.slice().reverse().find(c => {
      const ut = c.tactos.length ? c.tactos[c.tactos.length - 1] : null;
      return (ut?.resultado || c.srv.resultado) === 'Preñada';
    }) ||
    abiertos[abiertos.length - 1] ||
    null
  );
}

async function procesarNovNacimientos(rodeoId, fecha) {
  const filas = document.querySelectorAll('.nacimiento-row');
  if (!filas.length) { toast('Agregá al menos un nacimiento', 'var(--tierra)'); return; }

  const rodeo = rodeos.find(r => r.id === rodeoId);
  const detalle_nacimientos = [];
  let ok_count = 0;
  const errores = [];

  // Crear novedad primero para tener el id (se actualiza al final)
  const novRes = await sb('POST', 'novedades_ganaderas', {
    rodeo_id: rodeoId, fecha, tipo: 'Nacimiento', cantidad: 0, descripcion: 'Procesando…', detalle: {}
  });
  if (!novRes?.[0]) { toast('❌ Error al crear la novedad', 'var(--rojo)'); return; }
  const novedadId = novRes[0].id;

  for (const fila of filas) {
    const sexo = fila.querySelector('.nac-sexo').value;
    const caravana = fila.querySelector('.nac-caravana').value.trim() || null;
    const madreId = fila.querySelector('.nac-madre').value || null;
    const nacioMuerto = fila.querySelector('.nac-muerto')?.checked || false;
    const categoria = fila.querySelector('.nac-cat')?.value || (sexo === 'Macho' ? 'Ternero' : 'Ternera');

    const madre = madreId ? animalesRodeo.find(a => a.id === madreId) : null;

    // Fresh fetch de servicios de la madre para encontrar ciclo abierto
    let cicloAbierto = null;
    let abiertosCount = 0;
    if (madre) {
      const srvsDB = await sb('GET', 'servicios_animal', null, `?animal_id=eq.${madre.id}&order=fecha.asc`);
      if (srvsDB?.length) {
        cicloAbierto = _cicloAbiertoFresh(srvsDB);
        // Contar cuántos abiertos hay (para advertir si hay más de uno)
        const srvs = srvsDB.slice().sort((a, b) => fechaLocal(a.fecha) - fechaLocal(b.fecha));
        const ciclosT = [];
        for (const s of srvs) {
          const esTacto = (s.metodo || '').toLowerCase() === 'tacto';
          if (!esTacto || !ciclosT.length) { ciclosT.push({ srv: s, tactos: [], filas: [s] }); if (esTacto) ciclosT[ciclosT.length-1].tactos.push(s); }
          else { ciclosT[ciclosT.length-1].tactos.push(s); ciclosT[ciclosT.length-1].filas.push(s); }
        }
        abiertosCount = ciclosT.filter(c => {
          const ut = c.tactos.length ? c.tactos[c.tactos.length-1] : null;
          const res = ut?.resultado || c.srv.resultado || 'Pendiente';
          return (res === 'Preñada' || res === 'Pendiente') && !c.filas.some(f => f.fecha_parto);
        }).length;
      }

      if (!cicloAbierto) {
        const ok = confirm(`La vaca #${caravanaDisplay(madre)} no figura preñada. ¿Registrar el parto de todas formas?`);
        if (!ok) continue;
      } else if (abiertosCount > 1) {
        toast(`⚠️ #${caravanaDisplay(madre)} tiene ${abiertosCount} ciclos abiertos, se usó el más reciente`, 'var(--tierra)');
      }
    }

    const servicioId = cicloAbierto?.srv?.id || null;
    let caravana_padre = cicloAbierto?.srv?.toro || null;

    if (nacioMuerto) {
      // Sin animal; cerrar el ciclo directamente
      if (servicioId) {
        const p = await sb('PATCH', 'servicios_animal',
          { fecha_parto: fecha, fecha_cierre: fecha, motivo_cierre: 'Cría muerta' },
          `?id=eq.${servicioId}`);
        if (p) {
          detalle_nacimientos.push({ cria_id: null, madre_id: madre?.id || null, servicio_id: servicioId, nacio_muerto: true, sexo, caravana });
          ok_count++;
        } else {
          errores.push(`#${caravanaDisplay(madre)} — error al cerrar ciclo`);
        }
      } else {
        // Sin ciclo y nació muerto: solo contar como registrado
        detalle_nacimientos.push({ cria_id: null, madre_id: madre?.id || null, servicio_id: null, nacio_muerto: true, sexo, caravana });
        ok_count++;
      }
      continue;
    }

    // Crear el animal
    if (_confirmarCaravanaDuplicada(caravana, 'interna de cría', null)) continue;
    const animalData = {
      rodeo_id: rodeoId, activo: true, sexo, categoria,
      caravana_interna: caravana || null,
      raza: rodeo?.raza || null,
      fecha_nacimiento: fecha,
      madre_id: madre?.id || null,
      caravana_madre: madre ? caravanaDisplay(madre) : null,
      caravana_padre: caravana_padre || null,
      renspa_id: madre?.renspa_id || null,
      novedad_id: novedadId
    };
    const animalRes = await sb('POST', 'animales_rodeo', animalData);
    if (!animalRes?.[0]) {
      errores.push(madre ? `#${caravanaDisplay(madre)} — error al crear cría` : 'Sin madre — error al crear cría');
      continue;
    }
    const criaId = animalRes[0].id;

    // Registrar el parto en el ciclo (queda en estado lactancia, no se cierra)
    if (servicioId) {
      const p = await sb('PATCH', 'servicios_animal',
        { fecha_parto: fecha, cria_id: criaId },
        `?id=eq.${servicioId}`);
      if (!p) {
        // Rollback: borrar la cría recién creada
        await sb('DELETE', 'animales_rodeo', null, `?id=eq.${criaId}`);
        errores.push(`#${caravanaDisplay(madre)} — error al registrar parto (cría eliminada)`);
        continue;
      }
    }

    detalle_nacimientos.push({ cria_id: criaId, madre_id: madre?.id || null, servicio_id: servicioId, sexo, caravana });
    ok_count++;
  }

  // Actualizar la novedad con resultados reales
  const desc = detalle_nacimientos.map(n => {
    const m = n.madre_id ? animalesRodeo.find(a => a.id === n.madre_id) : null;
    const sx = n.sexo === 'Macho' ? '♂' : '♀';
    const cr = n.caravana ? ` #${n.caravana}` : '';
    const mm = m ? ` (m:${caravanaDisplay(m)})` : '';
    return `${n.nacio_muerto ? '† ' : ''}${sx}${cr}${mm}`.trim();
  }).join(', ');
  await sb('PATCH', 'novedades_ganaderas',
    { cantidad: ok_count, descripcion: desc, detalle: { nacimientos: detalle_nacimientos } },
    `?id=eq.${novedadId}`);

  if (errores.length) {
    toast(`⚠️ ${ok_count} ok · ❌ ${errores.length} error(es): ${errores.slice(0,2).join('; ')}`, 'var(--tierra)');
  } else {
    toast(`✅ ${ok_count} nacimiento${ok_count !== 1 ? 's' : ''} registrado${ok_count !== 1 ? 's' : ''}`);
  }
  resetFormNovedad();
  document.getElementById('form-novedad-wrap').style.display = 'none';
  tabRodeoActiva = 'novedades';
  await cargarManga();
}

async function procesarNovIngreso(rodeoId, fecha) {
  const cantidad = parseInt(document.getElementById('ing-cantidad').value) || 1;
  const categoria = document.getElementById('ing-categoria').value;
  const sexo = document.getElementById('ing-sexo').value;
  const raza = document.getElementById('ing-raza').value.trim();
  const procedencia = document.getElementById('ing-procedencia').value.trim();
  const caravanasRaw = document.getElementById('ing-caravanas').value.trim();
  const caravanas = caravanasRaw ? caravanasRaw.split(',').map(s => s.trim()).filter(Boolean) : [];

  const n = caravanas.length || cantidad;
  const renspa_id = document.getElementById('ing-renspa')?.value || null;

  // Crear novedad primero para tener el id
  const desc = `${n} ${categoria.toLowerCase()}${n !== 1 ? 's' : ''}${procedencia ? ' de ' + procedencia : ''}${caravanasRaw ? ' · caravanas: ' + caravanasRaw : ''}`;
  const novRes = await sb('POST', 'novedades_ganaderas', {
    rodeo_id: rodeoId, fecha, tipo: 'Ingreso', cantidad: n, descripcion: desc, detalle: {}
  });
  if (!novRes?.[0]) { toast('❌ Error al crear novedad', 'var(--rojo)'); return; }
  const novedadId = novRes[0].id;

  const animales_detalle = [];
  let ok = true;
  for (let i = 0; i < n; i++) {
    const carElec = caravanas[i] || null;
    if (_confirmarCaravanaDuplicada(carElec, 'electrónica', null)) continue;
    const r = await sb('POST', 'animales_rodeo', {
      rodeo_id: rodeoId, fecha_nacimiento: null,
      caravana_electronica: carElec, sexo, categoria, raza: raza || null, activo: true,
      renspa_id: renspa_id || null, novedad_id: novedadId
    });
    if (r?.[0]) animales_detalle.push({ id: r[0].id, procedencia: procedencia || null });
    else ok = false;
  }

  if (animales_detalle.length) {
    await sb('PATCH', 'novedades_ganaderas',
      { cantidad: animales_detalle.length, detalle: { animales: animales_detalle } },
      `?id=eq.${novedadId}`);
  }

  if (ok) {
    toast(`✅ ${n} animal${n !== 1 ? 'es' : ''} ingresado${n !== 1 ? 's' : ''}`);
    resetFormNovedad();
    document.getElementById('form-novedad-wrap').style.display = 'none';
    tabRodeoActiva = 'novedades';
    await cargarManga();
  } else toast('❌ Algunos animales no se pudieron guardar', 'var(--rojo)');
}

async function procesarNovEntradaToros(rodeoId, fecha) {
  const fechaRetiro = document.getElementById('et-fecha-retiro').value;
  const observaciones = document.getElementById('et-obs').value.trim();

  const idsSelEt = getIdsSeleccionadosNov('sel-et');
  if (!idsSelEt.length && document.getElementById('sel-et')?.style.display !== 'none') {
    toast('Seleccioná al menos un toro de la lista', 'var(--rojo)'); return;
  }
  const toros = idsSelEt.length
    ? animalesRodeo.filter(a => idsSelEt.includes(a.id))
    : animalesRodeo.filter(a => ['Toro','Torito'].includes(a.categoria));
  if (!toros.length) { toast('No se encontraron toros', 'var(--rojo)'); return; }

  const rodeoOrigenId = toros[0]?.rodeo_id || null;
  const torosCaravanas = toros.map(t => caravanaDisplay(t));

  for (const t of toros) {
    await sb('PATCH', 'animales_rodeo', { rodeo_id: rodeoId }, `?id=eq.${t.id}`);
  }

  const desc = `${toros.length} toro${toros.length !== 1 ? 's' : ''}: ${torosCaravanas.join(', ')}${fechaRetiro ? ' · retiro estimado: ' + fmtFecha(fechaRetiro) : ''}`;
  await sb('POST', 'novedades_ganaderas', {
    rodeo_id: rodeoId, fecha, tipo: 'Entrada de toros',
    cantidad: toros.length, descripcion: desc,
    detalle: { toros: torosCaravanas, rodeo_origen_id: rodeoOrigenId, fecha_retiro_estimada: fechaRetiro || null, observaciones }
  });

  toast(`✅ Entrada de toros registrada · ${caravanas.length} toro${caravanas.length !== 1 ? 's' : ''} movidos al rodeo`);
  resetFormNovedad();
  document.getElementById('form-novedad-wrap').style.display = 'none';
  tabRodeoActiva = 'novedades';
  await cargarManga();
}

async function procesarNovRetiroToros(rodeoId, fecha) {
  const destinoId = document.getElementById('rt-rodeo-destino').value;
  const observaciones = document.getElementById('rt-obs').value.trim();
  if (!destinoId) { toast('Seleccioná el rodeo de destino', 'var(--rojo)'); return; }

  const toros = getAnimalesPorSelector('sel-rt', rodeoId, a => ['Toro','Torito'].includes(a.categoria));

  if (!toros.length) { toast('No se encontraron toros en este rodeo', 'var(--tierra)'); return; }

  for (const t of toros) {
    await sb('PATCH', 'animales_rodeo', { rodeo_id: destinoId }, `?id=eq.${t.id}`);
  }

  const destino = rodeos.find(r => r.id === destinoId);
  const torosCaravanas = toros.map(t => caravanaDisplay(t)).join(', ');
  const desc = `${toros.length} toro${toros.length !== 1 ? 's' : ''} → ${destino?.nombre || ''}: ${torosCaravanas}`;
  await sb('POST', 'novedades_ganaderas', {
    rodeo_id: rodeoId, fecha, tipo: 'Retiro de toros',
    cantidad: toros.length, descripcion: desc,
    detalle: { toros: toros.map(t => caravanaDisplay(t)), rodeo_destino_id: destinoId, observaciones }
  });

  toast(`✅ Retiro registrado · ${toros.length} toro${toros.length !== 1 ? 's' : ''} devueltos`);
  resetFormNovedad();
  document.getElementById('form-novedad-wrap').style.display = 'none';
  tabRodeoActiva = 'novedades';
  await cargarManga();
}

async function procesarNovAborto(rodeoId, fecha) {
  const observaciones = document.getElementById('aborto-obs').value.trim();
  const madres = getAnimalesPorSelector('sel-aborto', rodeoId, a => tieneVidaReproductiva(a));

  const abortos_detalle = [];
  const sinCiclo = [];

  for (const madre of madres) {
    const ciclos = ciclosDeAnimal(madre.id);
    const cicloAbierto = ciclos.slice().reverse().find(c => c.enGestacion) || null;
    if (!cicloAbierto) { sinCiclo.push(madre); continue; }

    const resultado_anterior = cicloAbierto.resultado;
    const ultimoTacto = cicloAbierto.tactos.length ? cicloAbierto.tactos[cicloAbierto.tactos.length - 1] : null;
    const fecha_tacto_anterior = ultimoTacto?.fecha_tacto || cicloAbierto.srv.fecha_tacto || null;

    const r = await sb('PATCH', 'servicios_animal',
      { resultado: 'Abortó', fecha_tacto: fecha, fecha_cierre: fecha, motivo_cierre: 'Aborto',
        ...(observaciones ? { observaciones } : {}) },
      `?id=eq.${cicloAbierto.id}`);
    if (r) abortos_detalle.push({ madre_id: madre.id, servicio_id: cicloAbierto.id, resultado_anterior, fecha_tacto_anterior });
  }

  if (!abortos_detalle.length) {
    const msg = sinCiclo.length
      ? `⚠️ Ninguna vaca tenía ciclo abierto: ${getCaravanaResumen(sinCiclo)}`
      : '⚠️ No se registró ningún aborto';
    toast(msg, 'var(--tierra)');
    return;
  }

  const madresResumen = getCaravanaResumen(madres.filter(m => abortos_detalle.some(a => a.madre_id === m.id)));
  const desc = `${abortos_detalle.length} aborto${abortos_detalle.length !== 1 ? 's' : ''} · madres: ${madresResumen}${observaciones ? ' · ' + observaciones : ''}`;
  const r = await sb('POST', 'novedades_ganaderas', {
    rodeo_id: rodeoId, fecha, tipo: 'Aborto', cantidad: abortos_detalle.length, descripcion: desc,
    detalle: { abortos: abortos_detalle }
  });

  if (r) {
    let msg = `✅ ${abortos_detalle.length} aborto${abortos_detalle.length !== 1 ? 's' : ''} registrado${abortos_detalle.length !== 1 ? 's' : ''}`;
    if (sinCiclo.length) msg += ` · ⚠️ ${sinCiclo.length} sin ciclo: ${getCaravanaResumen(sinCiclo)}`;
    toast(msg);
    resetFormNovedad();
    document.getElementById('form-novedad-wrap').style.display = 'none';
    tabRodeoActiva = 'novedades';
    await cargarManga();
  } else toast('❌ Error', 'var(--rojo)');
}

async function procesarNovDestete(rodeoId, fecha) {
  const destinoId = document.getElementById('destete-rodeo-destino').value;
  const nuevaCat = document.getElementById('destete-categoria').value;
  if (!destinoId) { toast('Seleccioná el rodeo destino', 'var(--rojo)'); return; }

  const terneros = getAnimalesPorSelector('sel-destete', rodeoId,
    a => ['Ternero','Ternera','Terneros','Terneras'].includes(a.categoria));

  if (!terneros.length) { toast('No se encontraron terneros en este rodeo', 'var(--tierra)'); return; }

  const destino = rodeos.find(r => r.id === destinoId);

  // Crear novedad primero para que, si falla algo al mover los animales, el registro quede
  const desc = `${terneros.length} ternero${terneros.length !== 1 ? 's' : ''} → ${destino?.nombre || destinoId}${nuevaCat ? ' como ' + nuevaCat : ''} · ${getCaravanaResumen(terneros)}`;
  const novRes = await sb('POST', 'novedades_ganaderas', {
    rodeo_id: rodeoId, fecha, tipo: 'Destete', cantidad: terneros.length, descripcion: desc, detalle: {}
  });
  if (!novRes?.[0]) { toast('❌ Error al crear novedad', 'var(--rojo)'); return; }
  const novedadId = novRes[0].id;

  const patch = { rodeo_id: destinoId };
  if (nuevaCat) patch.categoria = nuevaCat;

  const terneros_detalle = [];
  const ciclos_cerrados = [];
  const errores = [];

  for (const a of terneros) {
    const r = await sb('PATCH', 'animales_rodeo', patch, `?id=eq.${a.id}`);
    if (!r) { errores.push(caravanaDisplay(a)); continue; }

    terneros_detalle.push({ id: a.id, rodeo_id_origen: rodeoId, categoria_anterior: a.categoria || null });

    const madre = madreDe(a);
    if (madre) {
      const ciclos = ciclosDeAnimal(madre.id);
      const cicloLact = ciclos.slice().reverse().find(c => c.fase === 'lactancia' && c.cria?.id === a.id);
      if (cicloLact) {
        const rc = await sb('PATCH', 'servicios_animal',
          { fecha_cierre: fecha, motivo_cierre: 'Destete' },
          `?id=eq.${cicloLact.id}`);
        if (rc) ciclos_cerrados.push({ servicio_id: cicloLact.id, madre_id: madre.id, cria_id: a.id });
      }
    }
  }

  if (!terneros_detalle.length) {
    await sb('DELETE', 'novedades_ganaderas', null, `?id=eq.${novedadId}`);
    toast(`❌ No se pudo mover ningún ternero: ${errores.join(', ')}`, 'var(--rojo)');
    return;
  }

  await sb('PATCH', 'novedades_ganaderas',
    { cantidad: terneros_detalle.length, detalle: { terneros: terneros_detalle, ciclos_cerrados } },
    `?id=eq.${novedadId}`);

  if (errores.length) {
    toast(`⚠️ ${terneros_detalle.length} ok · ${errores.length} error(es): ${errores.join(', ')}`, 'var(--tierra)');
  } else {
    toast(`✅ Destete registrado · ${terneros_detalle.length} ternero${terneros_detalle.length !== 1 ? 's' : ''} trasladados`);
  }
  resetFormNovedad();
  document.getElementById('form-novedad-wrap').style.display = 'none';
  tabRodeoActiva = 'novedades';
  await cargarManga();
}

async function procesarNovBaja(rodeoId, fecha, tipo) {
  const motivo = document.getElementById('baja-motivo').value.trim();
  const animalesAfectados = getAnimalesPorSelector('sel-baja', rodeoId);
  if (!animalesAfectados.length) { toast('Seleccioná al menos un animal', 'var(--tierra)'); return; }

  const desc = `${animalesAfectados.length} animal${animalesAfectados.length !== 1 ? 'es' : ''}${motivo ? ': ' + motivo : ''} · ${getCaravanaResumen(animalesAfectados)}`;
  const cats = [...new Set(animalesAfectados.map(a => a.categoria).filter(Boolean))];
  const catNov = cats.length === 1 ? cats[0] : (cats.length ? 'Mixto' : null);

  // Crear novedad primero para que quede registro incluso si algo falla
  const novRes = await sb('POST', 'novedades_ganaderas', {
    rodeo_id: rodeoId, fecha, tipo, cantidad: animalesAfectados.length,
    descripcion: desc, categoria: catNov, detalle: {}
  });
  if (!novRes?.[0]) { toast('❌ Error al crear novedad', 'var(--rojo)'); return; }
  const novedadId = novRes[0].id;

  const animales_detalle = [];
  const ciclos_cerrados = [];

  for (const a of animalesAfectados) {
    const rBaja = await sb('PATCH', 'animales_rodeo', { activo: false, fecha_baja: fecha, motivo_baja: motivo || tipo }, `?id=eq.${a.id}`);
    if (rBaja) animales_detalle.push({ id: a.id });

    const madre = madreDe(a);
    if (madre) {
      const ciclos = ciclosDeAnimal(madre.id);
      const cicloLact = ciclos.slice().reverse().find(c => c.fase === 'lactancia' && c.cria?.id === a.id);
      if (cicloLact) {
        const motivoCierre = tipo === 'Muerte' ? 'Cría muerta' : 'Cría vendida';
        await sb('PATCH', 'servicios_animal',
          { fecha_cierre: fecha, motivo_cierre: motivoCierre },
          `?id=eq.${cicloLact.id}`);
        ciclos_cerrados.push({ servicio_id: cicloLact.id });
      }
    }
  }

  if (!animales_detalle.length) {
    await sb('DELETE', 'novedades_ganaderas', null, `?id=eq.${novedadId}`);
    toast(`❌ No se pudo registrar ninguna baja`, 'var(--rojo)');
    return;
  }

  await sb('PATCH', 'novedades_ganaderas',
    { cantidad: animales_detalle.length, detalle: { animales: animales_detalle, ciclos_cerrados } },
    `?id=eq.${novedadId}`);

  toast(`✅ ${tipo} registrada · ${animales_detalle.length} animal${animales_detalle.length !== 1 ? 'es' : ''}`);
  resetFormNovedad();
  document.getElementById('form-novedad-wrap').style.display = 'none';
  tabRodeoActiva = 'novedades';
  await cargarManga();
}

async function procesarNovTraslado(rodeoId, fecha) {
  const destinoId = document.getElementById('traslado-rodeo-destino').value;
  if (!destinoId) { toast('Seleccioná el rodeo destino', 'var(--rojo)'); return; }

  const animalesAfectados = getAnimalesPorSelector('sel-traslado', rodeoId);
  if (!animalesAfectados.length) { toast('No se encontraron animales', 'var(--tierra)'); return; }

  const destino = rodeos.find(r => r.id === destinoId);
  const animales_detalle = animalesAfectados.map(a => ({ id: a.id, rodeo_origen_id: rodeoId, rodeo_destino_id: destinoId }));

  for (const a of animalesAfectados) {
    await sb('PATCH', 'animales_rodeo', { rodeo_id: destinoId }, `?id=eq.${a.id}`);
  }

  const desc = `${animalesAfectados.length} animal${animalesAfectados.length !== 1 ? 'es' : ''} → ${destino?.nombre || destinoId} · ${getCaravanaResumen(animalesAfectados)}`;
  await sb('POST', 'novedades_ganaderas', {
    rodeo_id: rodeoId, fecha, tipo: 'Traslado', cantidad: animalesAfectados.length, descripcion: desc,
    detalle: { animales: animales_detalle }
  });

  toast(`✅ ${animalesAfectados.length} animal${animalesAfectados.length !== 1 ? 'es' : ''} trasladado${animalesAfectados.length !== 1 ? 's' : ''}`);
  resetFormNovedad();
  document.getElementById('form-novedad-wrap').style.display = 'none';
  tabRodeoActiva = 'novedades';
  await cargarManga();
}

async function procesarNovCambioCategoria(rodeoId, fecha) {
  const nuevaCat = document.getElementById('cat-nueva').value;
  const destinoId = document.getElementById('cat-rodeo-destino').value;

  const animalesAfectados = getAnimalesPorSelector('sel-cat', rodeoId);
  if (!animalesAfectados.length) { toast('No se encontraron animales', 'var(--tierra)'); return; }

  const patch = { categoria: nuevaCat };
  if (destinoId) patch.rodeo_id = destinoId;

  const animales_detalle = animalesAfectados.map(a => ({
    id: a.id,
    categoria_anterior: a.categoria || null,
    categoria_nueva: nuevaCat,
    rodeo_anterior_id: rodeoId,
    rodeo_destino_id: destinoId || null
  }));

  for (const a of animalesAfectados) {
    await sb('PATCH', 'animales_rodeo', patch, `?id=eq.${a.id}`);
  }

  const destino = destinoId ? rodeos.find(r => r.id === destinoId) : null;
  const desc = `${animalesAfectados.length} animal${animalesAfectados.length !== 1 ? 'es' : ''} → ${nuevaCat}${destino ? ' · rodeo: ' + destino.nombre : ''} · ${getCaravanaResumen(animalesAfectados)}`;
  await sb('POST', 'novedades_ganaderas', {
    rodeo_id: rodeoId, fecha, tipo: 'Cambio de categoría', cantidad: animalesAfectados.length, descripcion: desc,
    detalle: { animales: animales_detalle }
  });

  toast(`✅ Categoría actualizada para ${animalesAfectados.length} animal${animalesAfectados.length !== 1 ? 'es' : ''}`);
  resetFormNovedad();
  document.getElementById('form-novedad-wrap').style.display = 'none';
  tabRodeoActiva = 'novedades';
  await cargarManga();
}

// ── Formularios toggle ────────────────────────────────────

function toggleFormRodeo() {
  const f = document.getElementById('form-rodeo-wrap');
  const abriendo = f.style.display === 'none';
  f.style.display = abriendo ? '' : 'none';
  if (abriendo) {
    document.getElementById('rodeo-form-titulo').textContent = 'Nuevo rodeo';
    document.getElementById('rodeo-id-edit').value = '';
    ['rodeo-nombre', 'rodeo-ubi', 'rodeo-obs'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  }
}

function toggleFormAnimalManga(rodeoId) {
  const f = document.getElementById('form-animal-' + rodeoId);
  if (f) f.style.display = f.style.display === 'none' ? '' : 'none';
}

function toggleFormServicio() {
  const f = document.getElementById('form-servicio');
  if (!f) return;
  f.style.display = f.style.display === 'none' ? '' : 'none';
  const fd = document.getElementById('srv-fecha');
  if (fd && !fd.value) fd.value = new Date().toISOString().split('T')[0];
}

// ── Guardar rodeo ─────────────────────────────────────────

function editarRodeo(id) {
  const r = rodeos.find(x => x.id === id);
  if (!r) return;
  document.getElementById('rodeo-form-titulo').textContent = 'Editar rodeo';
  document.getElementById('rodeo-id-edit').value = r.id;
  document.getElementById('rodeo-nombre').value = r.nombre || '';
  document.getElementById('rodeo-cat').value = r.categoria || 'Vacas';
  document.getElementById('rodeo-campo').value = r.campo || 'Don Alfredo (Azcona)';
  document.getElementById('rodeo-ubi').value = r.ubicacion || '';
  document.getElementById('rodeo-obs').value = r.observaciones || '';
  document.getElementById('form-rodeo-wrap').style.display = '';
  document.getElementById('form-rodeo-wrap').scrollIntoView({ behavior: 'smooth' });
}

async function guardarRodeo() {
  const id = document.getElementById('rodeo-id-edit').value;
  const data = {
    nombre: document.getElementById('rodeo-nombre').value.trim(),
    categoria: document.getElementById('rodeo-cat').value,
    campo: document.getElementById('rodeo-campo').value,
    ubicacion: document.getElementById('rodeo-ubi').value.trim(),
    observaciones: document.getElementById('rodeo-obs').value.trim()
  };
  if (!data.nombre) { toast('Ingresá un nombre para el rodeo', 'var(--rojo)'); return; }
  const r = id ? await sb('PATCH', 'rodeos', data, `?id=eq.${id}`) : await sb('POST', 'rodeos', { ...data, activo: true });
  if (r) { toast('✅ Rodeo guardado'); toggleFormRodeo(); await cargarManga(); }
  else toast('❌ Error', 'var(--rojo)');
}

// ── Borrar ────────────────────────────────────────────────

async function borrarNovedadManga(id) {
  if (!confirm('¿Borrar esta novedad? Se revertirán los cambios en los animales afectados.')) return;

  const nov = novedadesGanaderas.find(n => n.id === id);

  if (nov?.tipo === 'Nacimiento' && nov.detalle?.nacimientos?.length) {
    // Undo nacimientos: borrar crías creadas y limpiar fecha_parto/cria_id del ciclo
    for (const n of nov.detalle.nacimientos) {
      if (n.cria_id) {
        // Advertir si la cría ya tiene pesadas o sanidad registradas
        const tienePesadas = pesadasAnimal.some(p => p.animal_id === n.cria_id);
        const tieneSanidad = sanidadAnimal.some(s => s.animal_id === n.cria_id);
        if (tienePesadas || tieneSanidad) {
          const cria = animalesRodeo.find(a => a.id === n.cria_id) ||
            (typeof criasInactivas !== 'undefined' ? criasInactivas.find(a => a.id === n.cria_id) : null);
          const txt = [];
          if (tienePesadas) txt.push('pesadas');
          if (tieneSanidad) txt.push('registros de sanidad');
          if (!confirm(`La cría #${caravanaDisplay(cria)} tiene ${txt.join(' y ')}. Al borrar el nacimiento se perderán esos datos. ¿Continuar?`)) continue;
        }
        await sb('DELETE', 'animales_rodeo', null, `?id=eq.${n.cria_id}`);
      }
      if (n.servicio_id) await sb('PATCH', 'servicios_animal',
        { fecha_parto: null, cria_id: null, fecha_cierre: null, motivo_cierre: null },
        `?id=eq.${n.servicio_id}`);
    }
  } else if (nov?.tipo === 'Aborto' && nov.detalle?.abortos?.length) {
    // Undo aborto: restaurar resultado y fecha_tacto anteriores
    for (const a of nov.detalle.abortos) {
      if (a.servicio_id) await sb('PATCH', 'servicios_animal',
        { resultado: a.resultado_anterior, fecha_tacto: a.fecha_tacto_anterior || null,
          fecha_cierre: null, motivo_cierre: null },
        `?id=eq.${a.servicio_id}`);
    }
  } else if (nov?.tipo === 'Destete' && nov.detalle?.terneros?.length) {
    // Undo destete: devolver terneros al rodeo origen (con categoría anterior si la hay) y reabrir ciclos
    for (const t of nov.detalle.terneros) {
      if (!t.id) continue;
      const patchRev = { rodeo_id: t.rodeo_id_origen };
      if (t.categoria_anterior) patchRev.categoria = t.categoria_anterior;
      await sb('PATCH', 'animales_rodeo', patchRev, `?id=eq.${t.id}`);
    }
    for (const c of (nov.detalle.ciclos_cerrados || [])) {
      if (c.servicio_id) await sb('PATCH', 'servicios_animal',
        { fecha_cierre: null, motivo_cierre: null },
        `?id=eq.${c.servicio_id}`);
    }
  } else if (nov?.tipo === 'Trabajo de manga' && nov.subtipo === 'Tacto / Preñez' && nov.detalle?.tactos?.length) {
    // Undo tacto: revertir cada fila según si fue creada, actualizada o confirmación de parto
    for (const t of nov.detalle.tactos) {
      if (!t.servicio_id) continue;
      if (t.accion === 'confirmar_parto') {
        await sb('PATCH', 'servicios_animal', { fecha_parto: null, cria_id: null }, `?id=eq.${t.servicio_id}`);
      } else if (t.creado) {
        await sb('DELETE', 'servicios_animal', null, `?id=eq.${t.servicio_id}`);
      } else {
        await sb('PATCH', 'servicios_animal',
          { resultado: t.resultado_anterior, fecha_tacto: t.fecha_tacto_anterior || null },
          `?id=eq.${t.servicio_id}`);
      }
    }
  } else if ((nov?.tipo === 'Muerte' || nov?.tipo === 'Venta / Salida') && nov.detalle?.animales?.length) {
    // Undo baja: reactivar animales y reabrir ciclos de lactancia cerrados
    for (const a of nov.detalle.animales) {
      if (a.id) await sb('PATCH', 'animales_rodeo',
        { activo: true, fecha_baja: null, motivo_baja: null },
        `?id=eq.${a.id}`);
    }
    for (const c of (nov.detalle.ciclos_cerrados || [])) {
      if (c.servicio_id) await sb('PATCH', 'servicios_animal',
        { fecha_cierre: null, motivo_cierre: null },
        `?id=eq.${c.servicio_id}`);
    }
  } else if (nov?.tipo === 'Traslado' && nov.detalle?.animales?.length) {
    // Undo traslado: volver cada animal a su rodeo origen
    for (const a of nov.detalle.animales) {
      if (a.id && a.rodeo_origen_id) {
        await sb('PATCH', 'animales_rodeo', { rodeo_id: a.rodeo_origen_id }, `?id=eq.${a.id}`);
      }
    }
  } else if (nov?.tipo === 'Cambio de categoría' && nov.detalle?.animales?.length) {
    // Undo cambio de categoría: restaurar categoría y rodeo anterior
    for (const a of nov.detalle.animales) {
      if (!a.id) continue;
      const patch = {};
      if (a.categoria_anterior) patch.categoria = a.categoria_anterior;
      if (a.rodeo_anterior_id) patch.rodeo_id = a.rodeo_anterior_id;
      if (Object.keys(patch).length) await sb('PATCH', 'animales_rodeo', patch, `?id=eq.${a.id}`);
    }
  } else {
    // Comportamiento general: confirmar si hay servicios con tacto/parto ya cargado (A5)
    const srvAfectados = serviciosAnimal.filter(s => s.novedad_id === id);
    const srvConDatos = srvAfectados.filter(s =>
      (s.resultado && s.resultado !== 'Pendiente') || s.fecha_parto || s.cria_id
    );
    if (srvConDatos.length) {
      const detalleConfirm = srvConDatos.map(s => {
        const a = animalesRodeo.find(x => x.id === s.animal_id);
        const txt = [];
        if (s.resultado && s.resultado !== 'Pendiente') txt.push(`resultado: ${s.resultado}`);
        if (s.fecha_parto) txt.push('tiene parto');
        if (s.cria_id) txt.push('tiene cría');
        return `#${caravanaDisplay(a)}: ${txt.join(', ')}`;
      });
      if (!confirm(`${srvConDatos.length} servicio${srvConDatos.length !== 1 ? 's' : ''} ya tiene${srvConDatos.length !== 1 ? 'n' : ''} tacto/parto cargado:\n${detalleConfirm.join('\n')}\n\nAl borrar se elimina ese historial. ¿Seguir?`)) return;
    }
    await Promise.all([
      sb('DELETE', 'servicios_animal', null, `?novedad_id=eq.${id}`),
      sb('DELETE', 'sanidad_animal', null, `?novedad_id=eq.${id}`)
    ]);
  }

  await sb('DELETE', 'novedades_ganaderas', null, `?id=eq.${id}`);
  novedadesGanaderas = novedadesGanaderas.filter(n => n.id !== id);
  serviciosAnimal = serviciosAnimal.filter(s => s.novedad_id !== id);
  sanidadAnimal = sanidadAnimal.filter(s => s.novedad_id !== id);
  if (rodeoSeleccionado) renderDetalleManga(); else renderVistaGlobal();
}

async function borrarTrabajoManga(id) {
  if (!confirm('¿Borrar este trabajo?')) return;
  await sb('DELETE', 'trabajos_manga', null, `?id=eq.${id}`);
  trabajosManga = trabajosManga.filter(t => t.id !== id);
  if (rodeoSeleccionado) renderDetalleManga(); else renderVistaGlobal();
}

async function guardarAnimalManga(rodeoId) {
  const _carInt = document.getElementById('an-caravana-interna').value.trim() || null;
  const _carElec = document.getElementById('an-caravana-electronica').value.trim() || null;
  if (_confirmarCaravanaDuplicada(_carInt, 'interna', null)) return;
  if (_confirmarCaravanaDuplicada(_carElec, 'electrónica', null)) return;
  const data = {
    rodeo_id: rodeoId, activo: true,
    caravana_interna: _carInt,
    caravana_electronica: _carElec,
    sexo: document.getElementById('an-sexo').value,
    categoria: document.getElementById('an-cat').value,
    raza: document.getElementById('an-raza').value.trim() || null,
    fecha_nacimiento: document.getElementById('an-nacimiento').value || null,
    caravana_madre: document.getElementById('an-madre').value.trim() || null,
    caravana_padre: document.getElementById('an-padre').value.trim() || null,
    observaciones: document.getElementById('an-obs').value.trim() || null,
    renspa_id: document.getElementById('an-renspa').value || null
  };
  const r = await sb('POST', 'animales_rodeo', data);
  if (r) { toast('✅ Animal registrado'); await cargarManga(); }
  else toast('❌ Error', 'var(--rojo)');
}

function toggleEditarAnimal(id) {
  const f = document.getElementById('ficha-editar-' + id);
  if (f) f.style.display = f.style.display === 'none' ? '' : 'none';
}

async function guardarEdicionAnimal(id) {
  const _carInt = document.getElementById('edit-caravana-interna').value.trim() || null;
  const _carElec = document.getElementById('edit-caravana-electronica').value.trim() || null;
  if (_confirmarCaravanaDuplicada(_carInt, 'interna', id)) return;
  if (_confirmarCaravanaDuplicada(_carElec, 'electrónica', id)) return;
  const data = {
    caravana_interna: _carInt,
    caravana_electronica: _carElec,
    sexo: document.getElementById('edit-sexo').value,
    categoria: document.getElementById('edit-cat').value,
    raza: document.getElementById('edit-raza').value.trim() || null,
    fecha_nacimiento: document.getElementById('edit-nacimiento').value || null,
    caravana_madre: document.getElementById('edit-madre').value.trim() || null,
    caravana_padre: document.getElementById('edit-padre').value.trim() || null,
    observaciones: document.getElementById('edit-obs').value.trim() || null,
    renspa_id: document.getElementById('edit-renspa').value || null
  };
  const r = await sb('PATCH', 'animales_rodeo', data, `?id=eq.${id}`);
  if (r) { toast('✅ Animal actualizado'); await cargarManga(); }
  else toast('❌ Error', 'var(--rojo)');
}

async function borrarAnimalManga(id) {
  if (!confirm('¿Borrar este animal?')) return;
  await sb('DELETE', 'animales_rodeo', null, `?id=eq.${id}`);
  animalesRodeo = animalesRodeo.filter(a => a.id !== id);
  if (animalSeleccionado === id) animalSeleccionado = null;
  renderDetalleManga();
}

async function guardarServicio(animalId) {
  const fecha = document.getElementById('srv-fecha').value;
  if (!fecha) { toast('La fecha del servicio es obligatoria', 'var(--rojo)'); return; }
  const hoyLimite = new Date(); hoyLimite.setHours(23, 59, 59, 0);
  if (fechaLocal(fecha) > hoyLimite) { toast('La fecha del servicio no puede ser futura', 'var(--rojo)'); return; }

  // Confirmar si el animal ya tiene un ciclo abierto
  const ciclosExistentes = ciclosDeAnimal(animalId);
  const cicloAbierto = ciclosExistentes.slice().reverse().find(c => c.enGestacion) || null;
  if (cicloAbierto) {
    if (!confirm(`Este animal ya tiene un ciclo abierto (${fmtFecha(cicloAbierto.fechaServicio)} · ${cicloAbierto.resultado}). ¿Agregar otro servicio de todas formas?`)) return;
  }

  const data = {
    animal_id: animalId, fecha,
    metodo: document.getElementById('srv-metodo').value,
    toro: document.getElementById('srv-toro').value.trim(),
    resultado: document.getElementById('srv-resultado').value,
    fecha_tacto: document.getElementById('srv-fecha-tacto').value || null,
    observaciones: document.getElementById('srv-obs').value.trim()
  };
  const r = await sb('POST', 'servicios_animal', data);
  if (r) { toast('✅ Servicio registrado'); await cargarManga(); }
  else toast('❌ Error', 'var(--rojo)');
}

// ── Ver / editar novedad ──────────────────────────────────

function verEditarNovedad(id) {
  const nov = novedadesGanaderas.find(n => n.id === id);
  if (!nov) { toast('No se encontró la novedad', 'var(--rojo)'); return; }
  const rodeo = rodeos.find(r => r.id === nov.rodeo_id);

  const html = `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:16px">
      <div class="form-group"><label>Fecha</label><input id="ven-fecha" type="date" value="${nov.fecha||''}" class="form-control"></div>
      <div class="form-group"><label>Campaña</label><input id="ven-campania" type="text" value="${nov.campania||''}" class="form-control" list="campanias-list"></div>
      <div class="form-group"><label>Tipo</label><input type="text" value="${nov.tipo||''}${nov.subtipo?' — '+nov.subtipo:''}" class="form-control" disabled style="background:#f5f5f5"></div>
      <div class="form-group"><label>Rodeo</label><input type="text" value="${rodeo?.nombre||'—'}" class="form-control" disabled style="background:#f5f5f5"></div>
      <div class="form-group"><label>Cantidad</label><input id="ven-cantidad" type="number" value="${nov.cantidad??''}" class="form-control"></div>
      <div class="form-group full"><label>Descripción / observaciones</label><input id="ven-desc" type="text" value="${(nov.descripcion||'').replace(/"/g,'&quot;')}" class="form-control"></div>
    </div>`;

  document.getElementById('ven-id').value = id;
  document.getElementById('ven-body').innerHTML = html;
  document.getElementById('modal-ver-novedad').style.display = 'flex';
}

async function guardarEdicionNovedad() {
  const id = document.getElementById('ven-id').value;
  const nov = novedadesGanaderas.find(n => n.id === id);
  if (!nov) return;

  const fecha    = document.getElementById('ven-fecha')?.value    || nov.fecha;
  const campania = document.getElementById('ven-campania')?.value ?? nov.campania;
  const desc     = document.getElementById('ven-desc')?.value     ?? nov.descripcion;
  const cantidad = parseInt(document.getElementById('ven-cantidad')?.value) || nov.cantidad;

  const url = `${SUPABASE_URL}/rest/v1/novedades_ganaderas?id=eq.${id}`;
  const res = await fetch(url, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()), 'Prefer': 'return=representation' },
    body: JSON.stringify({ fecha, campania, descripcion: desc, cantidad })
  });
  if (res.ok) {
    toast('✅ Novedad actualizada');
    document.getElementById('modal-ver-novedad').style.display = 'none';
    await cargarManga();
  } else {
    const errText = await res.text();
    console.error('Error PATCH novedad:', errText);
    toast('❌ ' + (JSON.parse(errText||'{}').message || errText || 'Error al guardar'), 'var(--rojo)');
  }
}

// ── Índices por campaña ───────────────────────────────────

async function cerrarCampaniaIndices(rodeoId, inseminadas, totalPren, nacimientos, abortos, muertesTerneros, destetes, iPrenez, iParicion, iAborto, iMuerte, iDestete) {
  const rodeo = rodeos.find(r => r.id === rodeoId);
  const campania = prompt('¿Qué campaña cerrar? (ej: 2024/2025)', rodeo?.campania || '');
  if (!campania) return;
  if (!confirm(`Guardar índices de campaña "${campania}" para el rodeo "${rodeo?.nombre}"?`)) return;

  const data = {
    rodeo_id: rodeoId,
    campania,
    inseminadas: inseminadas || null,
    prenadas: totalPren || null,
    nacimientos: nacimientos || null,
    abortos: abortos || null,
    muertes_terneros: muertesTerneros || null,
    destetes: destetes || null,
    pct_prenez:         iPrenez   ? parseFloat(iPrenez)   : null,
    pct_paricion:       iParicion ? parseFloat(iParicion) : null,
    pct_abortos:        iAborto   ? parseFloat(iAborto)   : null,
    pct_mort_terneros:  iMuerte   ? parseFloat(iMuerte)   : null,
    pct_destete:        iDestete  ? parseFloat(iDestete)  : null,
  };

  const r = await sb('POST', 'indices_campania', data);
  if (r) { toast('✅ Campaña guardada en historial'); await cargarManga(); }
  else toast('❌ Error al guardar', 'var(--rojo)');
}

async function eliminarIndiceCampania(id) {
  if (!confirm('¿Eliminar este registro histórico?')) return;
  await sb('DELETE', 'indices_campania', null, `?id=eq.${id}`);
  toast('Eliminado');
  await cargarManga();
}

async function borrarSanidadAnimal(id) {
  if (!confirm('¿Borrar este registro?')) return;
  await sb('DELETE', 'sanidad_animal', null, `?id=eq.${id}`);
  sanidadAnimal = sanidadAnimal.filter(s => s.id !== id);
  renderDetalleManga();
}

async function borrarServicio(id) {
  if (!confirm('¿Borrar este servicio?')) return;
  await sb('DELETE', 'servicios_animal', null, `?id=eq.${id}`);
  serviciosAnimal = serviciosAnimal.filter(s => s.id !== id);
  renderDetalleManga();
}

// ── Pesadas por animal ────────────────────────────────────

function toggleFormPesada() {
  const f = document.getElementById('form-pesada');
  if (f) f.style.display = f.style.display === 'none' ? 'block' : 'none';
}

async function guardarPesadaAnimal(animalId) {
  const fecha = document.getElementById('pes-fecha').value;
  const peso = parseFloat(document.getElementById('pes-peso').value);
  const obs = document.getElementById('pes-obs').value.trim();
  if (!fecha || !peso) { toast('Completá fecha y peso', 'var(--tierra)'); return; }
  const r = await sb('POST', 'pesadas_animal', { animal_id: animalId, fecha, peso_kg: peso, observaciones: obs || null });
  if (r) {
    pesadasAnimal.push(...(Array.isArray(r) ? r : [r]));
    pesadasAnimal.sort((a,b) => new Date(a.fecha)-new Date(b.fecha));
    window._fichaAnimal.pesadasDelAnimal = pesadasAnimal.filter(p => p.animal_id === animalId).sort((a,b) => new Date(a.fecha)-new Date(b.fecha));
    toast('✅ Pesada registrada');
    document.getElementById('ficha-animal-body').innerHTML = renderContenidoFicha('pesadas');
  } else toast('❌ Error al guardar', 'var(--rojo)');
}

async function borrarPesadaAnimal(id, animalId) {
  if (!confirm('¿Borrar esta pesada?')) return;
  await sb('DELETE', 'pesadas_animal', null, `?id=eq.${id}`);
  pesadasAnimal = pesadasAnimal.filter(p => p.id !== id);
  window._fichaAnimal.pesadasDelAnimal = pesadasAnimal.filter(p => p.animal_id === animalId).sort((a,b) => new Date(a.fecha)-new Date(b.fecha));
  document.getElementById('ficha-animal-body').innerHTML = renderContenidoFicha('pesadas');
}

// ── Distribuir trabajo a animales ─────────────────────────

async function guardarInseminacion(cabecera, novedadId, subtipo) {
  const checks = document.querySelectorAll('.ins-check');
  const metodo = subtipo === 'Inseminación (IATF)' ? 'IATF' : 'Toro';
  const campaniaId = document.getElementById('nov-campania')?.value || null;
  let guardados = 0;
  for (const chk of checks) {
    if (!chk.checked) continue;
    const animalId = chk.dataset.animalId;
    const toro = document.querySelector(`.ins-toro[data-animal-id="${animalId}"]`)?.value.trim() || cabecera.observaciones || '';
    const obs = document.querySelector(`.ins-obs[data-animal-id="${animalId}"]`)?.value.trim() || '';
    await sb('POST', 'servicios_animal', {
      animal_id: animalId, fecha: cabecera.fecha,
      metodo, toro, resultado: 'Pendiente',
      observaciones: obs, novedad_id: novedadId,
      ...(campaniaId ? { campania_id: campaniaId } : {})
    });
    guardados++;
  }
  return guardados;
}

async function distribuirTrabajoAAnimales(cabecera, trabajosGuardados, rodeoId, caravanasFiltro = [], novedadId = null) {
  let animalesDelRodeo = animalesRodeo.filter(a => a.rodeo_id === rodeoId);
  if (caravanasFiltro.length) {
    animalesDelRodeo = animalesDelRodeo.filter(a =>
      caravanasFiltro.includes(a.caravana_interna) || caravanasFiltro.includes(a.caravana_electronica));
  }
  if (!animalesDelRodeo.length) return;
  const esReproductivo = TIPOS_REPRODUCTIVO.includes(cabecera.tipo);
  const esSanidad = TIPOS_SANIDAD.includes(cabecera.tipo);
  for (const animal of animalesDelRodeo) {
    if (esReproductivo && animal.sexo === 'Hembra') {
      const toro = trabajosGuardados[0]?.producto || '';
      await sb('POST', 'servicios_animal', {
        animal_id: animal.id, fecha: cabecera.fecha,
        metodo: cabecera.tipo === 'Inseminación (IATF)' ? 'IATF' : 'Toro',
        toro, resultado: 'Pendiente', observaciones: cabecera.observaciones || '',
        novedad_id: novedadId
      });
    }
    if (esSanidad) {
      for (const trab of trabajosGuardados) {
        await sb('POST', 'sanidad_animal', {
          animal_id: animal.id, trabajo_manga_id: trab.id,
          fecha: cabecera.fecha, tipo: cabecera.tipo,
          producto: trab.producto || '', dosis: trab.dosis || '',
          veterinario: cabecera.veterinario || '', observaciones: cabecera.observaciones || '',
          novedad_id: novedadId
        });
      }
    }
  }
}

// ── Importar desde imagen / texto ─────────────────────────

function toggleImportarManga() {
  const f = document.getElementById('form-importar-manga');
  f.style.display = f.style.display === 'none' ? '' : 'none';
}

function switchTabImportarManga(tabEl, targetId) {
  tabEl.closest('.tabs').querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  tabEl.classList.add('active');
  ['manga-imp-imagen', 'manga-imp-texto'].forEach(id => {
    document.getElementById(id).style.display = id === targetId ? '' : 'none';
  });
}

function onDropManga(event) {
  event.preventDefault();
  const file = event.dataTransfer.files[0];
  if (file) procesarImagenManga(file);
}

async function procesarImagenManga(file) {
  if (!file) return;
  const status = document.getElementById('manga-ia-status');
  const dropzone = document.getElementById('manga-dropzone');
  status.style.display = '';
  status.textContent = '🔍 Analizando...';
  dropzone.style.opacity = '0.5';

  const rodesNombres = rodeos.map(r => r.nombre).join(', ');

  try {
    const datos = await extraerDocIA(file,
      `Sos un asistente ganadero. Extraés datos de planillas de campo. Devolvés SOLO JSON válido.
Rodeos disponibles: ${rodesNombres || 'no hay rodeos cargados'}.`,
      `Extraé los datos y devolvé este JSON exacto:
{
  "fecha": "DD/MM/AAAA o vacío",
  "rodeo": "nombre del rodeo o vacío",
  "subtipo": "Vacunación | Desparasitación | Inseminación (IATF) | Tacto / Preñez | Tratamiento | Servicio | Otro",
  "veterinario": "nombre o vacío",
  "cantidad_animales": número o null,
  "campania": "campaña o vacío",
  "observaciones": "observaciones o vacío",
  "productos": [{ "producto": "nombre", "dosis": "dosis", "consumo_total": "total" }]
}`
    );

    status.textContent = '✅ Listo — revisá los datos y confirmá';
    status.style.color = 'var(--verde)';
    document.getElementById('form-importar-manga').style.display = 'none';

    // Abrir form novedad en modo Trabajo de manga
    document.getElementById('form-novedad-wrap').style.display = '';
    document.getElementById('nov-tipo-main').value = 'Trabajo de manga';
    onChangeTipoNovedad();

    if (datos.fecha) document.getElementById('nov-fecha-main').value = parseFechaIA(datos.fecha);
    if (datos.subtipo) document.getElementById('nov-subtipo').value = datos.subtipo;
    if (datos.veterinario) document.getElementById('nov-vet').value = datos.veterinario;
    if (datos.cantidad_animales) document.getElementById('nov-cant-trab').value = datos.cantidad_animales;
    if (datos.campania) document.getElementById('nov-campania').value = datos.campania;
    if (datos.observaciones) document.getElementById('nov-obs-trab').value = datos.observaciones;
    if (datos.rodeo) {
      const r = rodeos.find(x => x.nombre.toLowerCase().includes(datos.rodeo.toLowerCase()) || datos.rodeo.toLowerCase().includes(x.nombre.toLowerCase()));
      if (r) document.getElementById('nov-rodeo-main').value = r.id;
    }

    const lista = document.getElementById('nov-insumos-list');
    lista.innerHTML = '';
    const prods = datos.productos?.length ? datos.productos : [{}];
    prods.forEach(p => {
      agregarInsumoManga();
      const filas = lista.querySelectorAll('.insumo-row');
      const ultima = filas[filas.length - 1];
      if (ultima) {
        ultima.querySelector('.tm-producto').value = p.producto || '';
        ultima.querySelector('.tm-dosis').value = p.dosis || '';
        ultima.querySelector('.tm-consumo').value = p.consumo_total || '';
      }
    });
    onChangeSubtipoNovedad();
    document.getElementById('form-novedad-wrap').scrollIntoView({ behavior: 'smooth' });

  } catch (e) {
    status.textContent = '❌ Error: ' + e.message;
    status.style.color = 'var(--rojo)';
  } finally {
    dropzone.style.opacity = '1';
    document.getElementById('manga-file-input').value = '';
  }
}

async function procesarTextoManga() {
  const texto = document.getElementById('manga-texto-ia').value.trim();
  if (!texto) { toast('Ingresá el texto primero', 'var(--tierra)'); return; }

  const btn = document.getElementById('btn-manga-texto');
  const status = document.getElementById('manga-texto-status');
  btn.disabled = true; btn.textContent = '⏳ Interpretando...';
  status.style.display = ''; status.textContent = 'Analizando el texto...';

  const rodesNombres = rodeos.map(r => r.nombre).join(', ');

  try {
    const res = await fetch('/api/claude', {
      method: 'POST',
      headers: await headersClaude(),
      body: JSON.stringify({
        model: 'claude-sonnet-4-5',
        max_tokens: 1200,
        temperature: 0,
        system: `Asistente ganadero Grupo Giraudo, Argentina. Extraés datos de WhatsApp o texto. Devolvés SOLO JSON.
Rodeos disponibles: ${rodesNombres || 'no hay rodeos cargados'}.`,
        messages: [{ role: 'user', content: `Extraé los datos y devolvé este JSON:
{
  "fecha": "YYYY-MM-DD o vacío",
  "rodeo": "nombre del rodeo o vacío",
  "subtipo": "Vacunación | Desparasitación | Inseminación (IATF) | Tacto / Preñez | Tratamiento | Servicio | Otro",
  "veterinario": "nombre o vacío",
  "cantidad_animales": número o null,
  "campania": "campaña o vacío",
  "observaciones": "observaciones o vacío",
  "productos": [{ "producto": "nombre", "dosis": "dosis", "consumo_total": "total" }]
}
Texto: ${texto}` }]
      })
    });

    const json = await res.json();
    let raw = json.content?.[0]?.text || '{}';
    raw = raw.replace(/```json|```/g, '').trim();
    const datos = JSON.parse(raw);

    document.getElementById('form-importar-manga').style.display = 'none';
    document.getElementById('form-novedad-wrap').style.display = '';
    document.getElementById('nov-tipo-main').value = 'Trabajo de manga';
    onChangeTipoNovedad();

    if (datos.fecha) document.getElementById('nov-fecha-main').value = datos.fecha;
    if (datos.subtipo) document.getElementById('nov-subtipo').value = datos.subtipo;
    if (datos.veterinario) document.getElementById('nov-vet').value = datos.veterinario;
    if (datos.cantidad_animales) document.getElementById('nov-cant-trab').value = datos.cantidad_animales;
    if (datos.campania) document.getElementById('nov-campania').value = datos.campania;
    if (datos.observaciones) document.getElementById('nov-obs-trab').value = datos.observaciones;
    if (datos.rodeo) {
      const r = rodeos.find(x => x.nombre.toLowerCase().includes(datos.rodeo.toLowerCase()) || datos.rodeo.toLowerCase().includes(x.nombre.toLowerCase()));
      if (r) document.getElementById('nov-rodeo-main').value = r.id;
    }

    const lista = document.getElementById('nov-insumos-list');
    lista.innerHTML = '';
    const prods = datos.productos?.length ? datos.productos : [{}];
    prods.forEach(p => {
      agregarInsumoManga();
      const filas = lista.querySelectorAll('.insumo-row');
      const ultima = filas[filas.length - 1];
      if (ultima) {
        ultima.querySelector('.tm-producto').value = p.producto || '';
        ultima.querySelector('.tm-dosis').value = p.dosis || '';
        ultima.querySelector('.tm-consumo').value = p.consumo_total || '';
      }
    });
    onChangeSubtipoNovedad();
    document.getElementById('form-novedad-wrap').scrollIntoView({ behavior: 'smooth' });
    document.getElementById('manga-texto-ia').value = '';
    toast('✅ Datos extraídos — revisá y confirmá');

  } catch (e) {
    status.textContent = '❌ Error: ' + e.message;
    status.style.color = 'var(--rojo)';
  } finally {
    btn.disabled = false;
    btn.textContent = 'Interpretar con IA';
  }
}

// ── Controles de datos ─────────────────────────────────────────────────────────

function _calcularControles(filtroRodeoId) {
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const controles = [];

  const hembras = animalesRodeo.filter(a =>
    tieneVidaReproductiva(a) && (!filtroRodeoId || a.rodeo_id === filtroRodeoId)
  );

  for (const animal of hembras) {
    const ciclos = ciclosDeAnimal(animal.id);
    if (!ciclos.length) continue;

    // Control: más de un ciclo en gestación
    const enGestacion = ciclos.filter(c => c.enGestacion);
    if (enGestacion.length >= 2) {
      controles.push({ tipo: 'doble_gestion', animal, ciclos: enGestacion });
    }

    for (const ciclo of ciclos) {
      // Control: parto vencido sin cría
      if (ciclo.estado === 'preñada' && ciclo.fpp) {
        const vencimientoControl = new Date(ciclo.fpp.getTime() + 20 * 86400000);
        if (hoy > vencimientoControl && !ciclo.cria) {
          const okHasta = ciclo.srv.control_ok_hasta ? fechaLocal(ciclo.srv.control_ok_hasta) : null;
          if (!okHasta || hoy > okHasta) {
            controles.push({ tipo: 'parto_vencido', animal, ciclo });
          }
        }
      }

      // Control: parto sin confirmar
      if (ciclo.partoInferido) {
        controles.push({ tipo: 'parto_sin_confirmar', animal, ciclo });
      }

      // Control: parto sin fecha_cierre explícita, sin cría vinculada Y sin ternero
      // activo al pie, o con cierreInferido (cría ya no al pie).
      // No avisar si la vaca tiene una cría activa al pie aunque no esté vinculada al ciclo.
      if (ciclo.estado === 'parto' && !ciclo.fechaCierre &&
          (ciclo.cierreInferido || (!ciclo.cria && criasLactantes(animal).length === 0))) {
        controles.push({ tipo: 'lactancia_sin_cerrar', animal, ciclo });
      }

      // Control: tacto que toca (Pendiente, 40-90 días)
      if (ciclo.estado === 'pendiente' && ciclo.diasGest != null && ciclo.diasGest >= 40 && ciclo.diasGest <= 90) {
        controles.push({ tipo: 'tacto_toca', animal, ciclo });
      }

      // Control: tacto atrasado (Pendiente, >90 días)
      if (ciclo.estado === 'pendiente' && ciclo.diasGest != null && ciclo.diasGest > 90) {
        controles.push({ tipo: 'tacto_atrasado', animal, ciclo });
      }

      // Control: tacto anterior al servicio
      if (ciclo.tactos.length) {
        const ultimoTacto = ciclo.tactos[ciclo.tactos.length - 1];
        const fTacto = ultimoTacto.fecha_tacto || ultimoTacto.fecha;
        if (fTacto && ciclo.fechaServicio && fechaLocal(fTacto) < fechaLocal(ciclo.fechaServicio)) {
          controles.push({ tipo: 'tacto_anterior', animal, ciclo, tacto: ultimoTacto });
        }
      }

      // Control: ciclo abierto en animal dado de baja.
      // Nota: animalesRodeo solo carga activos; este control solo dispara para
      // animales inactivos con ciclos cargados en la sesión anterior.
      if (!animal.activo && (ciclo.enGestacion || ciclo.fase === 'lactancia')) {
        controles.push({ tipo: 'ciclo_baja', animal, ciclo });
      }
    }
  }

  // Control: cría Ternero/Ternera activa con más de 330 días
  const terneros = animalesRodeo.filter(a =>
    (a.categoria === 'Ternero' || a.categoria === 'Ternera') &&
    a.activo !== false && a.fecha_nacimiento &&
    (!filtroRodeoId || a.rodeo_id === filtroRodeoId)
  );
  for (const t of terneros) {
    const dias = Math.floor((hoy - fechaLocal(t.fecha_nacimiento)) / 86400000);
    if (dias > 330) controles.push({ tipo: 'ternero_largo', animal: t, dias });
  }

  // Control: caravana_interna o electrónica repetida en el mismo rodeo
  {
    const porRef = new Map(); // ref → [animales]
    for (const a of animalesRodeo) {
      if (filtroRodeoId && a.rodeo_id !== filtroRodeoId) continue;
      for (const ref of [a.caravana_interna, a.caravana_electronica]) {
        if (!ref) continue;
        if (!porRef.has(ref)) porRef.set(ref, []);
        porRef.get(ref).push(a);
      }
    }
    for (const [ref, grupo] of porRef) {
      if (grupo.length >= 2) controles.push({ tipo: 'caravana_repetida', ref, grupo });
    }
  }

  // Control: cría con madre inexistente o ambigua (caravana_madre sin match único)
  const criasConCarMadre = animalesRodeo.filter(a =>
    a.caravana_madre && !a.madre_id && (!filtroRodeoId || a.rodeo_id === filtroRodeoId)
  );
  for (const c of criasConCarMadre) {
    const ref = c.caravana_madre;
    const idx = _madreIdx !== null ? _madreIdx : (_rebuildMadreIdx(), _madreIdx);
    const candidatas = idx.get(ref) || [];
    if (candidatas.length === 0) {
      controles.push({ tipo: 'madre_inexistente', animal: c });
    } else if (!madrePorTexto(c)) {
      // candidatas.length > 1 y ambigua (sin resolución por rodeo)
      controles.push({ tipo: 'madre_ambigua', animal: c, candidatas });
    }
  }

  // Control: registros reproductivos en animal que no corresponde
  // (machos, toros, terneros, o ternera con sexo Hembra pero no Vaquillona/Vaca)
  const animalesConSrvError = animalesRodeo.filter(a =>
    (!filtroRodeoId || a.rodeo_id === filtroRodeoId) &&
    !tieneVidaReproductiva(a) &&
    serviciosAnimal.some(s => s.animal_id === a.id)
  );
  for (const animal of animalesConSrvError) {
    const srvs = serviciosAnimal.filter(s => s.animal_id === animal.id)
      .sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
    controles.push({ tipo: 'repro_en_no_reproductivo', animal, srvs });
  }

  return controles;
}

function _labelTipoControl(tipo) {
  const labels = {
    parto_vencido:       '🚨 Parto vencido sin cría',
    parto_sin_confirmar: '⚠️ Parto sin confirmar',
    lactancia_sin_cerrar:'⚠️ Lactancia sin cerrar',
    doble_gestion:       '⚠️ Más de un ciclo en gestación',
    tacto_toca:          '📋 Toca tacto',
    tacto_atrasado:      '🔴 Tacto atrasado',
    tacto_anterior:      '❌ Tacto anterior al servicio',
    caravana_repetida:           '⚠️ Caravana repetida',
    madre_inexistente:           '❓ Cría con madre inexistente',
    madre_ambigua:               '❓ Cría con madre ambigua',
    ciclo_baja:                  '⚠️ Ciclo abierto en animal dado de baja',
    ternero_largo:               '📅 Ternero/a con más de 330 días',
    repro_en_no_reproductivo:    '⚠️ Registros reproductivos en animal que no corresponde',
  };
  return labels[tipo] || tipo;
}

function abrirControles() {
  const panel = document.getElementById('manga-controles');
  if (!panel) return;
  if (panel.style.display !== 'none') { panel.style.display = 'none'; return; }
  panel.style.display = '';
  renderControles();
}

function renderControles() {
  const panel = document.getElementById('manga-controles');
  if (!panel || panel.style.display === 'none') return;

  const filtroRodeoId = document.getElementById('controles-filtro-rodeo')?.value || '';
  const controles = _calcularControles(filtroRodeoId);

  // Actualizar contador en botón
  const btn = document.getElementById('btn-controles-manga');
  if (btn) btn.textContent = `🔎 Controles${controles.length ? ' (' + controles.length + ')' : ''}`;

  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);

  if (!controles.length) {
    panel.innerHTML = `
      <div style="background:var(--fondo);border:1px solid var(--gris-borde);border-radius:10px;padding:16px">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;flex-wrap:wrap;gap:8px">
          <strong style="font-size:15px">🔎 Controles de datos</strong>
          ${_htmlFiltroRodeoControles(filtroRodeoId)}
          <button onclick="abrirControles()" style="background:none;border:none;font-size:18px;cursor:pointer;color:var(--texto-suave)">×</button>
        </div>
        <div style="color:var(--verde);font-size:14px">✅ Todo en orden</div>
      </div>`;
    return;
  }

  // Agrupar por tipo
  const grupos = {};
  for (const c of controles) {
    if (!grupos[c.tipo]) grupos[c.tipo] = [];
    grupos[c.tipo].push(c);
  }

  const gruposHtml = Object.entries(grupos).map(([tipo, items]) => {
    const filas = items.map(c => _htmlFilaControl(tipo, c, hoy)).join('');
    return `<div style="margin-bottom:14px">
      <div style="font-size:13px;font-weight:700;color:var(--bordo);margin-bottom:6px">${_labelTipoControl(tipo)} <span style="font-weight:400;color:var(--texto-suave)">(${items.length})</span></div>
      <div style="display:flex;flex-direction:column;gap:6px">${filas}</div>
    </div>`;
  }).join('');

  panel.innerHTML = `
    <div style="background:var(--fondo);border:1px solid var(--gris-borde);border-radius:10px;padding:16px">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;flex-wrap:wrap;gap:8px">
        <strong style="font-size:15px">🔎 Controles de datos <span style="font-weight:400;color:var(--texto-suave);font-size:13px">${controles.length} ítem${controles.length !== 1 ? 's' : ''}</span></strong>
        ${_htmlFiltroRodeoControles(filtroRodeoId)}
        <button onclick="abrirControles()" style="background:none;border:none;font-size:18px;cursor:pointer;color:var(--texto-suave)">×</button>
      </div>
      ${gruposHtml}
    </div>`;
}

function _htmlFiltroRodeoControles(valorActual) {
  const opts = '<option value="">Todos los rodeos</option>' +
    rodeos.map(r => `<option value="${r.id}"${valorActual === r.id ? ' selected' : ''}>${r.nombre}</option>`).join('');
  return `<select id="controles-filtro-rodeo" onchange="renderControles()" style="font-size:12px;padding:4px 8px;border:1px solid var(--gris-borde);border-radius:6px">${opts}</select>`;
}

function _htmlFilaControl(tipo, c, hoy) {
  // caravana_repetida no tiene un solo animal sino un grupo
  if (tipo === 'caravana_repetida') {
    const rodeos_ = c.grupo.map(g => {
      const rd = rodeos.find(r => r.id === g.rodeo_id);
      return `${g.categoria || g.sexo} (${rd?.nombre || '—'})`;
    }).join(', ');
    const bots = c.grupo.map(g =>
      `<button class="btn btn-secondary" style="font-size:11px;padding:3px 8px" onclick="seleccionarAnimal('${g.id}')">Ver ${caravanaDisplay(g)}</button>`
    ).join('');
    return `<div style="background:var(--fondo-alt,var(--gris-fondo));border:1px solid var(--gris-borde);border-radius:7px;padding:10px 12px;display:flex;flex-wrap:wrap;align-items:center;gap:8px">
      <span style="font-weight:700;min-width:60px">#${c.ref}</span>
      <span style="font-size:12px;flex:1;min-width:100px">${rodeos_}</span>
      <div style="display:flex;flex-wrap:wrap;gap:6px">${bots}</div>
    </div>`;
  }

  const a = c.animal;
  const cara = `#${caravanaDisplay(a)}`;
  const rodeoNombre = rodeos.find(r => r.id === a.rodeo_id)?.nombre || '';

  let info = '';
  let botones = '';

  if (tipo === 'parto_vencido') {
    const dias = c.ciclo.diasGest ?? '?';
    const fpp = c.ciclo.fpp ? fmtFecha(c.ciclo.fpp.toISOString().split('T')[0]) : '—';
    info = `${fmtFecha(c.ciclo.fechaServicio)} · ${dias} días · FPP ${fpp}`;
    botones = `
      <button class="btn btn-primary" style="font-size:11px;padding:3px 8px" onclick="_ctrlRegistrarParto('${a.id}')">Registró parto</button>
      <button class="btn btn-secondary" style="font-size:11px;padding:3px 8px" onclick="_ctrlAborto('${c.ciclo.id}','${a.id}')">Abortó</button>
      <button class="btn btn-secondary" style="font-size:11px;padding:3px 8px" onclick="_ctrlVacia('${c.ciclo.id}','${a.id}')">Marcar vacía</button>
      <button class="btn btn-secondary" style="font-size:11px;padding:3px 8px" onclick="_ctrlSeguirEsperando('${c.ciclo.srv.id}')">Seguir esperando 30 días</button>`;
  } else if (tipo === 'parto_sin_confirmar') {
    const fNac = c.ciclo.cria?.fecha_nacimiento ? fmtFecha(c.ciclo.cria.fecha_nacimiento) : '—';
    const criaCara = c.ciclo.cria ? `#${caravanaDisplay(c.ciclo.cria)}` : '—';
    info = `Cría inferida: ${criaCara} · nacimiento ${fNac}`;
    const criaId = c.ciclo.cria?.id || '';
    const partoFecha = c.ciclo.cria?.fecha_nacimiento || '';
    botones = `<button class="btn btn-primary" style="font-size:11px;padding:3px 8px" onclick="_ctrlConfirmarParto('${c.ciclo.srv.id}','${partoFecha}','${criaId}')">Confirmar parto</button>`;
  } else if (tipo === 'lactancia_sin_cerrar') {
    const motivoLabel = c.ciclo.cierreInferido ? (c.ciclo.motivoCierre || 'Cría ya no al pie') : 'Sin cría registrada ni al pie';
    const fechaDef = c.ciclo.fechaPartoEfectiva || '';
    info = motivoLabel;
    botones = `
      <button class="btn btn-secondary" style="font-size:11px;padding:3px 8px" onclick="_ctrlCerrarLactancia('${c.ciclo.id}','${fechaDef}','Destete')">Cerrar: Destete</button>
      <button class="btn btn-secondary" style="font-size:11px;padding:3px 8px" onclick="_ctrlCerrarLactancia('${c.ciclo.id}','${fechaDef}','Cría muerta')">Cría muerta</button>
      <button class="btn btn-secondary" style="font-size:11px;padding:3px 8px" onclick="_ctrlCerrarLactancia('${c.ciclo.id}','${fechaDef}','Cría vendida')">Cría vendida</button>`;
  } else if (tipo === 'doble_gestion') {
    const ciclosLabel = c.ciclos.map(ci => `${fmtFecha(ci.fechaServicio)} (${ci.resultado})`).join(', ');
    info = ciclosLabel;
    // ciclosDeAnimal devuelve ascendente por fecha; el último es el más nuevo
    const idsViejos = c.ciclos.slice(0, -1).map(ci => ci.id).join(',');
    botones = `<button class="btn btn-secondary" style="font-size:11px;padding:3px 8px" onclick="_ctrlCerrarViejos('${idsViejos}')">Cerrar los viejos (Vacía)</button>`;
  } else if (tipo === 'tacto_toca') {
    info = `${c.ciclo.diasGest} días de gestación`;
    botones = `<button class="btn btn-primary" style="font-size:11px;padding:3px 8px" onclick="_ctrlCargarTacto('${a.rodeo_id}')">Cargar tacto</button>`;
  } else if (tipo === 'tacto_atrasado') {
    info = `${c.ciclo.diasGest} días de gestación (atrasado)`;
    botones = `<button class="btn btn-primary" style="font-size:11px;padding:3px 8px" onclick="_ctrlCargarTacto('${a.rodeo_id}')">Cargar tacto</button>`;
  } else if (tipo === 'tacto_anterior') {
    const fTacto = c.tacto.fecha_tacto || c.tacto.fecha;
    info = `Servicio ${fmtFecha(c.ciclo.fechaServicio)} · Tacto ${fmtFecha(fTacto)}`;
    botones = `<button class="btn btn-secondary" style="font-size:11px;padding:3px 8px" onclick="_ctrlCorregirFechaTacto('${c.tacto.id}','${c.ciclo.fechaServicio}')">Corregir fecha</button>`;
  } else if (tipo === 'madre_ambigua') {
    const cands = c.candidatas.map(m => {
      const rd = rodeos.find(r => r.id === m.rodeo_id);
      return `#${caravanaDisplay(m)} (${rd?.nombre || '—'})`;
    }).join(', ');
    info = `Caravana madre: ${a.caravana_madre} · posibles: ${cands}`;
    botones = `<button class="btn btn-secondary" style="font-size:11px;padding:3px 8px" onclick="_ctrlElegirMadre('${a.id}')">Elegir madre</button>`;
  } else if (tipo === 'madre_inexistente') {
    info = `Caravana madre: ${a.caravana_madre || '—'}`;
    botones = `<button class="btn btn-secondary" style="font-size:11px;padding:3px 8px" onclick="_ctrlElegirMadre('${a.id}')">Elegir madre</button>`;
  } else if (tipo === 'ciclo_baja') {
    info = `Ciclo ${c.ciclo.estado} · servicio ${fmtFecha(c.ciclo.fechaServicio)}`;
    botones = `<button class="btn btn-secondary" style="font-size:11px;padding:3px 8px" onclick="_ctrlCerrarCicloBaja('${c.ciclo.id}')">Cerrar ciclo</button>`;
  } else if (tipo === 'ternero_largo') {
    info = `${c.dias} días · nacido ${fmtFecha(a.fecha_nacimiento)}`;
    botones = `<button class="btn btn-secondary" style="font-size:11px;padding:3px 8px" onclick="_ctrlAbrirDestete('${a.rodeo_id}')">¿Se destetó?</button>`;
  } else if (tipo === 'repro_en_no_reproductivo') {
    const ultSrv = c.srvs[0];
    info = `${a.categoria || '—'}, ${a.sexo || '—'} · ${c.srvs.length} registro${c.srvs.length !== 1 ? 's' : ''} · último: ${fmtFecha(ultSrv?.fecha)}`;
    botones = `<button class="btn btn-secondary" style="font-size:11px;padding:3px 8px" onclick="seleccionarAnimal('${a.id}')">Ver ficha</button>`;
  }

  return `<div style="background:var(--fondo-alt,var(--gris-fondo));border:1px solid var(--gris-borde);border-radius:7px;padding:10px 12px;display:flex;flex-wrap:wrap;align-items:center;gap:8px">
    <span style="font-weight:700;min-width:60px">${cara}</span>
    <span style="font-size:12px;color:var(--texto-suave)">${rodeoNombre}</span>
    <span style="font-size:12px;flex:1;min-width:100px">${info}</span>
    <div style="display:flex;flex-wrap:wrap;gap:6px">${botones}</div>
  </div>`;
}

// ── Acciones de Controles ──────────────────────────────────────────────────────

// Helper: abre el formulario de novedad con tipo (y subtipo) ya elegidos
function _ctrlAbrirNovedad(rodeoId, tipo, subtipo) {
  abrirNuevoNovedad(rodeoId);
  const t = document.getElementById('nov-tipo-main');
  if (t) { t.value = tipo; onChangeTipoNovedad(); }
  if (subtipo) {
    const s = document.getElementById('nov-subtipo');
    if (s) { s.value = subtipo; onChangeSubtipoNovedad(); }
  }
}

function _ctrlRegistrarParto(animalId) {
  const animal = animalesRodeo.find(a => a.id === animalId);
  if (!animal) return;
  _ctrlAbrirNovedad(animal.rodeo_id, 'Nacimiento');
  // Pre-elegir la madre en la primera fila de nacimiento
  agregarNacimientoRow();
  const rows = document.querySelectorAll('.nacimiento-row');
  if (rows.length) {
    const sel = rows[rows.length - 1].querySelector('.nac-madre');
    if (sel) sel.value = animalId;
  }
}

async function _ctrlAborto(cicloId, animalId) {
  if (!confirm('¿Registrar este ciclo como Abortó?')) return;
  const fresh = await sb('GET', 'servicios_animal', null, `?id=eq.${cicloId}`);
  if (!fresh?.[0]) { toast('❌ No se encontró el servicio', 'var(--rojo)'); return; }
  const fTacto = fresh[0].fecha_tacto || fresh[0].fecha;
  const r = await sb('PATCH', 'servicios_animal',
    { resultado: 'Abortó', fecha_tacto: fTacto },
    `?id=eq.${cicloId}`);
  if (!r) { toast('❌ Error al guardar', 'var(--rojo)'); return; }
  toast('✅ Registrado como Abortó');
  await cargarManga();
  renderControles();
}

async function _ctrlVacia(cicloId, animalId) {
  if (!confirm('¿Marcar este ciclo como Vacía?')) return;
  const fresh = await sb('GET', 'servicios_animal', null, `?id=eq.${cicloId}`);
  if (!fresh?.[0]) { toast('❌ No se encontró el servicio', 'var(--rojo)'); return; }
  const fTacto = fresh[0].fecha_tacto || fresh[0].fecha;
  const r = await sb('PATCH', 'servicios_animal',
    { resultado: 'Vacía', fecha_tacto: fTacto },
    `?id=eq.${cicloId}`);
  if (!r) { toast('❌ Error al guardar', 'var(--rojo)'); return; }
  toast('✅ Marcada como Vacía');
  await cargarManga();
  renderControles();
}

async function _ctrlSeguirEsperando(srvId) {
  if (!confirm('Se pospondrá este control 30 días. ¿Continuar?')) return;
  const fresh = await sb('GET', 'servicios_animal', null, `?id=eq.${srvId}`);
  if (!fresh?.[0]) { toast('❌ No se encontró el servicio', 'var(--rojo)'); return; }
  const hoy = new Date();
  const okHasta = new Date(hoy.getTime() + 30 * 86400000);
  const okHastaStr = okHasta.getFullYear() + '-' + String(okHasta.getMonth()+1).padStart(2,'0') + '-' + String(okHasta.getDate()).padStart(2,'0');
  const r = await sb('PATCH', 'servicios_animal', { control_ok_hasta: okHastaStr }, `?id=eq.${srvId}`);
  if (!r) { toast('❌ Error al guardar', 'var(--rojo)'); return; }
  toast('✅ Control pospuesto 30 días');
  await cargarManga();
  renderControles();
}

async function _ctrlConfirmarParto(srvId, partoFecha, criaId) {
  if (!confirm(`¿Confirmar parto del ${fmtFecha(partoFecha)}${criaId ? ' y vincular la cría?' : '?'}`)) return;
  const fresh = await sb('GET', 'servicios_animal', null, `?id=eq.${srvId}`);
  if (!fresh?.[0]) { toast('❌ No se encontró el servicio', 'var(--rojo)'); return; }
  const payload = { fecha_parto: partoFecha || null };
  if (criaId) payload.cria_id = criaId;
  const r = await sb('PATCH', 'servicios_animal', payload, `?id=eq.${srvId}`);
  if (!r) { toast('❌ Error al guardar', 'var(--rojo)'); return; }
  toast('✅ Parto confirmado');
  await cargarManga();
  renderControles();
}

async function _ctrlCerrarLactancia(cicloId, fechaDef, motivo) {
  const hoyParts = new Date();
  const hoyStr = hoyParts.getFullYear() + '-' + String(hoyParts.getMonth()+1).padStart(2,'0') + '-' + String(hoyParts.getDate()).padStart(2,'0');
  const fechaProp = fechaDef || hoyStr;
  const fecha = prompt(`Fecha de cierre (YYYY-MM-DD):`, fechaProp);
  if (!fecha) return;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || isNaN(fechaLocal(fecha))) {
    toast('Formato de fecha inválido. Usá YYYY-MM-DD', 'var(--rojo)'); return;
  }
  if (fechaLocal(fecha) > fechaLocal(hoyStr)) {
    toast('La fecha de cierre no puede ser futura', 'var(--rojo)'); return;
  }
  if (fechaDef && fechaLocal(fecha) < fechaLocal(fechaDef)) {
    toast(`La fecha de cierre no puede ser anterior al parto (${fmtFecha(fechaDef)})`, 'var(--rojo)'); return;
  }
  if (!confirm(`¿Cerrar lactancia con motivo "${motivo}" el ${fmtFecha(fecha)}?`)) return;
  const fresh = await sb('GET', 'servicios_animal', null, `?id=eq.${cicloId}`);
  if (!fresh?.[0]) { toast('❌ No se encontró el servicio', 'var(--rojo)'); return; }
  const r = await sb('PATCH', 'servicios_animal',
    { fecha_cierre: fecha, motivo_cierre: motivo },
    `?id=eq.${cicloId}`);
  if (!r) { toast('❌ Error al guardar', 'var(--rojo)'); return; }
  toast(`✅ Lactancia cerrada: ${motivo}`);
  await cargarManga();
  renderControles();
}

async function _ctrlCerrarViejos(idsStr) {
  const ids = idsStr.split(',').filter(Boolean);
  if (!ids.length) return;
  if (!confirm(`¿Marcar ${ids.length} ciclo${ids.length !== 1 ? 's' : ''} viejo${ids.length !== 1 ? 's' : ''} como Vacía?`)) return;
  let ok = 0;
  for (const id of ids) {
    const fresh = await sb('GET', 'servicios_animal', null, `?id=eq.${id}`);
    if (!fresh?.[0]) continue;
    const fTacto = fresh[0].fecha_tacto || fresh[0].fecha;
    const r = await sb('PATCH', 'servicios_animal',
      { resultado: 'Vacía', fecha_tacto: fTacto },
      `?id=eq.${id}`);
    if (r) ok++;
  }
  if (!ok) { toast('❌ Error al guardar', 'var(--rojo)'); return; }
  toast(`✅ ${ok} ciclo${ok !== 1 ? 's' : ''} cerrado${ok !== 1 ? 's' : ''} como Vacía`);
  await cargarManga();
  renderControles();
}

function _ctrlCargarTacto(rodeoId) {
  _ctrlAbrirNovedad(rodeoId, 'Trabajo de manga', 'Tacto / Preñez');
}

async function _ctrlCorregirFechaTacto(tactoId, fechaServicio) {
  const nueva = prompt(`Nueva fecha del tacto (YYYY-MM-DD, debe ser >= ${fmtFecha(fechaServicio)}):`, fechaServicio);
  if (!nueva) return;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(nueva) || isNaN(fechaLocal(nueva))) {
    toast('Formato de fecha inválido. Usá YYYY-MM-DD', 'var(--rojo)'); return;
  }
  const hoyT = new Date(); hoyT.setHours(23,59,59,0);
  if (fechaLocal(nueva) > hoyT) {
    toast('La fecha del tacto no puede ser futura', 'var(--rojo)'); return;
  }
  if (fechaLocal(nueva) < fechaLocal(fechaServicio)) {
    toast('La fecha del tacto debe ser posterior al servicio', 'var(--rojo)'); return;
  }
  if (!confirm(`¿Corregir fecha del tacto a ${fmtFecha(nueva)}?`)) return;
  const fresh = await sb('GET', 'servicios_animal', null, `?id=eq.${tactoId}`);
  if (!fresh?.[0]) { toast('❌ No se encontró el servicio', 'var(--rojo)'); return; }
  // Filas con metodo='Tacto' guardan la fecha del tacto en `fecha`, no en `fecha_tacto`
  const esFila = (fresh[0].metodo || '').toLowerCase() === 'tacto';
  const payload = esFila ? { fecha: nueva } : { fecha_tacto: nueva };
  const r = await sb('PATCH', 'servicios_animal', payload, `?id=eq.${tactoId}`);
  if (!r) { toast('❌ Error al guardar', 'var(--rojo)'); return; }
  toast('✅ Fecha del tacto corregida');
  await cargarManga();
  renderControles();
}

async function _ctrlElegirMadre(criaId) {
  const madresDisp = animalesRodeo.filter(a => a.sexo === 'Hembra' && (a.categoria === 'Vaca' || a.categoria === 'Vaquillona'));
  if (!madresDisp.length) { toast('No hay hembras disponibles', 'var(--tierra)'); return; }
  const opciones = madresDisp.map(m => `${caravanaDisplay(m)} - ${m.categoria}`).join('\n');
  const caravana = prompt(`Ingresá la caravana de la madre:\n${opciones}`);
  if (!caravana) return;
  const madre = madresDisp.find(m => m.caravana_interna === caravana || m.caravana_electronica === caravana);
  if (!madre) { toast('No se encontró una hembra con esa caravana', 'var(--rojo)'); return; }
  if (!confirm(`¿Asignar madre #${caravanaDisplay(madre)} a esta cría?`)) return;
  const fresh = await sb('GET', 'animales_rodeo', null, `?id=eq.${criaId}`);
  if (!fresh?.[0]) { toast('❌ No se encontró la cría', 'var(--rojo)'); return; }
  const r = await sb('PATCH', 'animales_rodeo',
    { madre_id: madre.id, caravana_madre: caravanaDisplay(madre) },
    `?id=eq.${criaId}`);
  if (!r) { toast('❌ Error al guardar', 'var(--rojo)'); return; }
  toast('✅ Madre asignada');
  await cargarManga();
  renderControles();
}

async function _ctrlCerrarCicloBaja(cicloId) {
  const hoy = new Date().toISOString().split('T')[0];
  if (!confirm(`¿Cerrar este ciclo abierto? Se marcará como Vacía con fecha de hoy.`)) return;
  const fresh = await sb('GET', 'servicios_animal', null, `?id=eq.${cicloId}`);
  if (!fresh?.[0]) { toast('❌ No se encontró el servicio', 'var(--rojo)'); return; }
  const r = await sb('PATCH', 'servicios_animal',
    { resultado: 'Vacía', fecha_tacto: fresh[0].fecha_tacto || fresh[0].fecha },
    `?id=eq.${cicloId}`);
  if (!r) { toast('❌ Error al guardar', 'var(--rojo)'); return; }
  toast('✅ Ciclo cerrado');
  await cargarManga();
  renderControles();
}

function _ctrlAbrirDestete(rodeoId) {
  _ctrlAbrirNovedad(rodeoId, 'Destete');
}
