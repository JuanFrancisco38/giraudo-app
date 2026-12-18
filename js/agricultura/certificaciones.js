// Los datos del grano se guardan como JSON dentro de 'descripcion'
// para no requerir columnas nuevas en la tabla certificaciones.

let certArchivoActual = null;

async function procesarCertDoc(input) {
  const file = input.files[0];
  if (!file) return;
  certArchivoActual = file;
  const status = document.getElementById('cert-doc-status');
  status.textContent = `📄 Leyendo ${file.name}...`;
  try {
    const datos = await extraerDocIA(file,
      `Sos un asistente agropecuario argentino. Analizá este certificado de depósito de granos (C.O.E.) y extraé los datos. Devolvé SOLO este JSON válido sin backticks ni texto adicional:
{"fecha":"DD/MM/YYYY","coe":"string","grano":"Soja|Maíz|Trigo|Girasol|Sorgo","depositario":"string (acopio/cerealera donde está depositado)","ctgs":0,"kg_bruto":0,"merma":0,"kg_neto":0}
Los montos en números sin símbolos ni puntos de miles. Si un dato no está, poné 0 o "".`,
      'Extraé los datos de este certificado de depósito de granos.');

    if (datos.fecha) document.getElementById('cert-fecha').value = parseFechaIA(datos.fecha);
    if (datos.coe) document.getElementById('cert-coe').value = datos.coe;
    if (datos.grano) document.getElementById('cert-grano').value = datos.grano;
    if (datos.depositario) document.getElementById('cert-dep').value = datos.depositario;
    if (datos.ctgs) document.getElementById('cert-ctgs').value = datos.ctgs;
    if (datos.kg_bruto) document.getElementById('cert-bruto').value = datos.kg_bruto;
    if (datos.merma) document.getElementById('cert-merma').value = datos.merma;
    if (datos.kg_neto) document.getElementById('cert-neto').value = datos.kg_neto;

    status.textContent = `✅ ${file.name} leída — revisá los campos y guardá`;
    toast('✅ Documento leído — revisá y guardá');
  } catch(e) {
    console.error(e);
    status.textContent = '❌ ' + e.message;
    toast('❌ Error al leer el documento', 'var(--rojo)');
  }
}

async function guardarCertificacion() {
  const extra = {
    coe: document.getElementById('cert-coe').value,
    grano: document.getElementById('cert-grano').value,
    depositario: document.getElementById('cert-dep').value,
    ctgs: parseInt(document.getElementById('cert-ctgs').value) || null,
    kg_bruto: parseFloat(document.getElementById('cert-bruto').value) || null,
    merma: parseFloat(document.getElementById('cert-merma').value) || null,
    kg_neto: parseFloat(document.getElementById('cert-neto').value) || null,
    campania: '25/26'
  };
  const data = {
    fecha: document.getElementById('cert-fecha').value,
    tipo: 'deposito',
    descripcion: JSON.stringify(extra)
  };
  if (extra.coe) {
    const todas = await sb('GET', 'certificaciones', '', '?tipo=eq.deposito');
    const dup = (todas || []).some(c => parseCert(c).coe === extra.coe);
    if (dup && !confirm(`⚠️ Ya existe una certificación con el C.O.E. "${extra.coe}". ¿Querés guardarla igual?`)) {
      toast('Guardado cancelado — posible duplicado', 'var(--tierra)');
      return;
    }
  }
  if (certArchivoActual) {
    toast('⏳ Subiendo documento...');
    const url = await subirArchivo(certArchivoActual);
    if (url) { extra.archivo_url = url; data.descripcion = JSON.stringify(extra); }
    else toast('⚠️ No se pudo subir el documento (se guarda igual)', 'var(--tierra)');
  }
  const r = await sb('POST', 'certificaciones', data);
  if (r) {
    toast('✅ Certificación registrada');
    toggleForm('form-cert');
    document.getElementById('cert-archivo').value = '';
    certArchivoActual = null;
    cargarCertificaciones();
  } else toast('❌ Error', 'var(--rojo)');
}

function parseCert(c) {
  let extra = {};
  try { extra = c.descripcion ? JSON.parse(c.descripcion) : {}; } catch(e) {}
  return { fecha: c.fecha, ...extra };
}

let certTodas = [];
let certPagina = 1;
let certAnio = anioActual(); // '' = todos
let certLiqs = [];

const _certFecha = row => parseCert(row).fecha;
function certAlEntrar() { certAnio = anioActual(); certPagina = 1; }
function certElegirAnio(anio) { certAnio = anio; certPagina = 1; renderResumenCert(certTodas, certLiqs); renderCertificaciones(); }

function _certFiltradas({ sinAnio = false } = {}) {
  const fBusca = (document.getElementById('cert-filtro-busca')?.value || '').trim().toLowerCase();
  return filtrarPorAnio(certTodas, sinAnio ? '' : certAnio, _certFecha).filter(row => {
    const c = parseCert(row);
    return !fBusca || `${c.depositario || ''} ${c.coe || ''} ${c.grano || ''}`.toLowerCase().includes(fBusca);
  });
}

function irPaginaCert(p) { certPagina = p; renderCertificaciones(); window.scrollTo({ top: document.getElementById('section-certificaciones').offsetTop, behavior: 'smooth' }); }

async function cargarCertificaciones() {
  const [certs, liqs] = await Promise.all([
    sb('GET', 'certificaciones', '', '?tipo=eq.deposito&order=fecha.desc'),
    sb('GET', 'liquidaciones_granos', '', '?campania=eq.25/26')
  ]);
  certTodas = certs || [];
  certLiqs = liqs || [];
  renderResumenCert(certTodas, certLiqs);
  renderCertificaciones();
}

function renderResumenCert(certs, liqs) {
  const tbody = document.getElementById('tabla-cert-resumen');
  if (!tbody) return;
  const cultColors = {soja:'green',maiz:'yellow',trigo:'tierra',girasol:'amarillo'};
  const norm = s => (s || '').trim();

  // kg vendidos por grano (excluye ajuste calidad)
  const kgVendidoPorGrano = {};
  liqs.forEach(l => {
    if (l.observacion === 'Ajuste calidad') return;
    const g = norm(l.grano);
    kgVendidoPorGrano[g] = (kgVendidoPorGrano[g] || 0) + (parseFloat(l.kg) || 0);
  });

  // kg depositados por grano → depositario (del año elegido)
  const porGrano = {};
  // El stock es un saldo: descuenta las ventas de la campaña de todo lo depositado
  const depositadoTotal = {};
  certs.forEach(row => {
    const c = parseCert(row);
    const g = norm(c.grano) || 'Sin especificar';
    const dep = norm(c.depositario) || 'Sin depositario';
    const kg = parseFloat(c.kg_neto) || 0;
    if (!porGrano[g]) porGrano[g] = {};
    const delAnio = !certAnio || anioDe(c.fecha) === certAnio;
    porGrano[g][dep] = (porGrano[g][dep] || 0) + (delAnio ? kg : 0);
    depositadoTotal[g] = (depositadoTotal[g] || 0) + kg;
  });

  if (!Object.keys(porGrano).length) {
    tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;color:var(--texto-suave);padding:12px">Sin datos</td></tr>';
    return;
  }

  const filas = [];
  Object.entries(porGrano).forEach(([grano, deps]) => {
    const totalGrano = Object.values(deps).reduce((s, k) => s + k, 0);
    const stockRem = depositadoTotal[grano] - (kgVendidoPorGrano[grano] || 0);
    const depEntries = Object.entries(deps);
    depEntries.forEach(([dep, kg], i) => {
      const esUltimo = i === depEntries.length - 1;
      filas.push(`<tr>
        ${i === 0 ? `<td rowspan="${depEntries.length}" style="vertical-align:middle"><span class="badge badge-${cultColors[grano.toLowerCase()]||'gray'}">${grano}</span></td>` : ''}
        <td style="font-size:13px">${dep}</td>
        <td>${fmtKg(kg)}</td>
        <td>${esUltimo ? `<strong style="color:${stockRem < 0 ? 'var(--rojo)' : 'var(--verde)'}">${fmtKg(stockRem)}</strong>` : ''}</td>
        <td>${esUltimo ? `<strong>${fmtKg(totalGrano)}</strong>` : ''}</td>
      </tr>`);
    });
  });
  tbody.innerHTML = filas.join('');
}

function filtrarCertReset() { certPagina = 1; renderCertificaciones(); }

function renderCertificaciones() {
  const fBusca = (document.getElementById('cert-filtro-busca')?.value || '').trim().toLowerCase();
  pintarTarjetasAnio(document.getElementById('cert-anios'),
    resumenPorAnio(aniosDe(certTodas, _certFecha), _certFiltradas({ sinAnio: true }), { fecha: _certFecha, monto: row => parseCert(row).kg_neto }),
    certAnio, 'certElegirAnio', v => fmtKg(v), ['certificación', 'certificaciones']);
  const rows = _certFiltradas();
  const tbody = document.getElementById('tabla-cert');
  if (!tbody) return;
  const pag = document.getElementById('cert-paginador');
  if (!rows || !rows.length) {
    const v = !fBusca && vacioPorAnio('certificaciones', certAnio, certTodas.length);
    tbody.innerHTML = `<tr><td colspan="9"><div class="empty-state"><div class="icon">📋</div><h3>${v ? v.titulo : fBusca ? 'Sin resultados para la búsqueda' : 'Sin certificaciones'}</h3>${v ? `<p>${v.ayuda}</p>` : ''}</div></td></tr>`;
    if (pag) pag.innerHTML = '';
    return;
  }
  const totalPag = Math.ceil(rows.length / FILAS_POR_PAGINA) || 1;
  if (certPagina > totalPag) certPagina = totalPag;
  const pagina = rows.slice((certPagina - 1) * FILAS_POR_PAGINA, certPagina * FILAS_POR_PAGINA);
  if (pag) pag.innerHTML = htmlPaginador(certPagina, rows.length, 'irPaginaCert');
  const cultColors = {soja:'green',maiz:'yellow',trigo:'tierra',girasol:'amarillo'};
  tbody.innerHTML = pagina.map(row => {
    const c = parseCert(row);
    return `<tr>
      <td>${fmtFecha(c.fecha)}</td>
      <td>${c.coe || '—'}</td>
      <td><span class="badge badge-${cultColors[c.grano?.toLowerCase()] || 'gray'}">${c.grano || '—'}</span></td>
      <td>${c.ctgs || '—'}</td>
      <td>${c.kg_bruto ? fmtKg(c.kg_bruto) : '—'}</td>
      <td>${c.merma ? fmtKg(c.merma) : '—'}</td>
      <td><strong>${c.kg_neto ? fmtKg(c.kg_neto) : '—'}</strong></td>
      <td>${c.depositario || '—'}</td>
      <td style="white-space:nowrap">${c.archivo_url ? `<a class="btn btn-secondary" style="padding:4px 8px;font-size:12px;text-decoration:none" href="${c.archivo_url}" target="_blank" rel="noopener" title="Ver documento">👁️</a> ` : ''}<button class="btn btn-secondary" style="padding:4px 8px;font-size:12px" onclick="borrarCertificacion('${row.id}')">🗑️</button></td>
    </tr>`;
  }).join('');
}

async function borrarCertificacion(id) {
  if (!confirm('¿Borrar esta certificación? Esta acción no se puede deshacer.')) return;
  await sb('DELETE', 'certificaciones', '', `?id=eq.${id}`);
  toast('🗑️ Certificación borrada');
  cargarCertificaciones();
  if (typeof cargarResumenGranos === 'function') cargarResumenGranos();
}
