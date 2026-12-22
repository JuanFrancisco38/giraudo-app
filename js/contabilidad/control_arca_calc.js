// control_arca_calc.js — Control contra "Mis Comprobantes Recibidos" de ARCA (funciones puras)

const ARCA_ALICUOTAS = [0, 2.5, 5, 10.5, 21, 27];
const ARCA_CODIGOS_NOTA = new Set(['2','3','7','8','12','13','20','21','37','38','45','46','47','48','52','53',
  '110','112','113','114','115','116','117','119','120','202','203','207','208','212','213']);
const ARCA_CODIGOS_C = new Set(['11','15','111','211']);
// Palabras que no identifican a un proveedor
const ARCA_GENERICAS = new Set(['sas','srl','ltda','limitada','del','los','las','cooperativa','agropecuaria','banco',
  'provincia','cia','compania','sociedad','anonima','hnos','hijos','servicios','estacion','agro']);

const _arcaPlano = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const _arcaClaveCol = s => _arcaPlano(s).replace(/[\s.]/g, '');
const _arcaRedondo = v => Math.round(v * 100) / 100;
const arcaDigitos = s => String(s ?? '').replace(/\D/g, '');

function arcaNumero(v) {
  if (typeof v === 'number') return v;
  let s = String(v ?? '').replace(/[$\s]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  return parseFloat(s) || 0;
}

// dd/mm/yyyy, yyyy-mm-dd o número de serie de Excel → yyyy-mm-dd
function arcaFecha(v) {
  if (typeof v === 'number') return new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10);
  const s = String(v ?? '').trim();
  let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = s.match(/^\d{4}-\d{2}-\d{2}/);
  return m ? m[0] : '';
}

// filas: matriz (header:1) de la hoja
function parsearArca(filas) {
  const iEnc = (filas || []).findIndex(f => (f || []).some(c => _arcaClaveCol(c) === 'puntodeventa'));
  if (iEnc < 0) return { error: 'No parece el Excel de "Mis Comprobantes Recibidos"' };
  const col = {};
  filas[iEnc].forEach((c, i) => { col[_arcaClaveCol(c)] = i; });
  const faltan = ['fecha','tipo','puntodeventa','numerodesde','nrodocemisor','imptotal'].filter(k => col[k] === undefined);
  if (faltan.length) return { error: 'Al archivo le faltan columnas: ' + faltan.join(', ') };

  const comprobantes = [];
  for (const f of filas.slice(iEnc + 1)) {
    const v = k => (col[k] === undefined ? '' : f?.[col[k]] ?? '');
    const fecha = arcaFecha(v('fecha'));
    if (!fecha) continue;
    const tipoTxt = String(v('tipo')).trim();
    const moneda = String(v('moneda')).trim();
    const enPesos = !moneda || ['$', 'PES', 'ARS'].includes(moneda.toUpperCase());
    const tc = enPesos ? 1 : arcaNumero(v('tipocambio')) || 1;
    const imp = k => _arcaRedondo(arcaNumero(v(k)) * tc);
    const c = {
      fecha,
      tipoCod: (tipoTxt.match(/^\d+/) || [''])[0],
      tipoNombre: tipoTxt.replace(/^\d+\s*-\s*/, '').replace(/Liquidaciónes/i, 'Liquidación'),
      pv: parseInt(arcaDigitos(v('puntodeventa')), 10) || 0,
      numero: parseInt(arcaDigitos(v('numerodesde')), 10) || 0,
      cuit: arcaDigitos(v('nrodocemisor')),
      denominacion: String(v('denominacionemisor')).trim(),
      receptor: arcaDigitos(v('nrodocreceptor')),
      tipoCambio: enPesos ? 0 : tc,
      alicuotas: ARCA_ALICUOTAS.map(pct => {
        const p = String(pct).replace('.', ',') + '%';
        return { pct, neto: imp('netograviva' + p), iva: pct ? imp('iva' + p) : 0 };
      }).filter(a => a.neto || a.iva),
      noGravado: _arcaRedondo(imp('netonogravado') + imp('opexentas')),
      otros: imp('otrostributos'),
      total: imp('imptotal'),
    };
    c.esNota = ARCA_CODIGOS_NOTA.has(c.tipoCod);
    comprobantes.push(c);
  }
  if (!comprobantes.length) return { error: 'El archivo no tiene comprobantes' };
  // "Mis Comprobantes Recibidos - CUIT 20162269047", arriba de los encabezados
  const titulo = filas.slice(0, iEnc).map(f => (f || []).join(' ').trim()).filter(Boolean).join(' ');
  return { comprobantes, titulo };
}

function _arcaFirmas() {
  const k = typeof module !== 'undefined' && typeof require === 'function'
    ? require('./alquileres_calc') : { CUIT_FJG, CUIT_GIRAUDO_SH };
  return { [arcaDigitos(k.CUIT_GIRAUDO_SH)]: ['Giraudo SH', k.CUIT_GIRAUDO_SH], [arcaDigitos(k.CUIT_FJG)]: ['Francisco J. Giraudo', k.CUIT_FJG] };
}

// La firma sale del título; sin título, del CUIT receptor más repetido.
// ARCA mezcla en el mismo archivo comprobantes al DNI y sin receptor.
function firmaDeArca(comprobantes, titulo) {
  const firmas = _arcaFirmas();
  const cuits = [], porDni = [];
  for (const c of comprobantes) {
    const r = c.receptor || '';
    if (r.length === 11) cuits.push(r);
    else if (r.length === 7 || r.length === 8) {
      const cuit = Object.keys(firmas).find(k => k.slice(2, 10) === r.padStart(8, '0'));
      if (cuit) porDni.push(cuit);
    }
  }
  if (new Set(cuits.filter(c => firmas[c])).size > 1) return null;
  const veces = new Map();
  for (const c of cuits.length ? cuits : porDni) veces.set(c, (veces.get(c) || 0) + 1);
  const frecuente = [...veces].sort((a, b) => b[1] - a[1])[0]?.[0];
  const delTitulo = String(titulo || '').match(/CUIT\D*(\d{2}-?\d{8}-?\d)/i)?.[1];
  const indicados = [...new Set([delTitulo && arcaDigitos(delTitulo), frecuente].filter(Boolean))];
  const f = indicados.length === 1 ? firmas[indicados[0]] : null;
  return f ? { firma: f[0], cuit: f[1] } : null;
}

// Diferencias chicas son redondeo (sobre todo en facturas en dólares)
const arcaImporteDistinto = (cargado, arca) => Math.abs(cargado - arca) > Math.max(1, Math.abs(arca) * 0.001);

function periodoArca(comprobantes) {
  const fechas = comprobantes.map(c => c.fecha).sort();
  const [y, m] = fechas[fechas.length - 1].split('-').map(Number);
  return { desde: fechas[0].slice(0, 8) + '01', hasta: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) };
}

// Los dos últimos grupos de dígitos son punto de venta y número
function normalizarNumeroCbte(txt) {
  const g = String(txt ?? '').match(/\d+/g);
  if (!g) return { pv: null, numero: null };
  if (g.length < 2) return { pv: null, numero: Number(g[0]) };
  return { pv: Number(g[g.length - 2]), numero: Number(g[g.length - 1]) };
}

// Filas de boletas (una por ítem) → una entrada por factura de la firma
function agruparCargadas(filas, firma) {
  const grupos = new Map();
  for (const r of filas || []) {
    let o = {};
    try { o = JSON.parse(r.observaciones || '{}') || {}; } catch (e) { /* sin datos */ }
    if ((o.tipo_factura && o.tipo_factura !== 'recibida') || o.firma !== firma) continue;
    const numero = String(o.numero_comprobante || '').trim();
    const proveedor = String(r.proveedor || '').trim();
    // Sin número no se puede saber qué filas van juntas
    const clave = numero ? `${numero}|${_arcaPlano(proveedor)}` : `id:${r.id}`;
    const g = grupos.get(clave) || { numeroTxt: numero, ...normalizarNumeroCbte(numero), proveedor, cuit: '', fecha: r.fecha || '', total: 0 };
    if (!g.cuit && arcaDigitos(o.cuit_proveedor).length === 11) g.cuit = arcaDigitos(o.cuit_proveedor);
    g.total = _arcaRedondo(g.total + (Number(r.monto) || 0));
    if (o.sin_documento === true && !r.archivo_url) g.sinDocId = r.id;
    grupos.set(clave, g);
  }
  return [...grupos.values()];
}

function arcaNombreParecido(a, b) {
  const tokens = s => _arcaPlano(s).split(/[^a-z0-9]+/).filter(t => t.length > 2 && !ARCA_GENERICAS.has(t));
  const tb = new Set(tokens(b));
  return tokens(a).some(t => tb.has(t));
}

const claveArca = c => `${c.cuit}|${c.tipoCod}|${c.pv}|${c.numero}`;

function clasificarArca(comprobantes, cargadas, ignorados) {
  const usadas = new Set();
  const ign = new Set((ignorados || []).map(i => `${i.cuit_emisor}|${i.tipo_cbte}|${i.punto_venta}|${i.numero}`));
  const res = { coinciden: [], faltan: [], ignoradas: [], notas: [], noEnArca: [] };
  const buscar = c => cargadas.find(g => {
    if (usadas.has(g) || g.pv !== c.pv || g.numero !== c.numero) return false;
    if (g.cuit) return g.cuit === c.cuit;
    return arcaNombreParecido(g.proveedor, c.denominacion) || Math.abs(g.total - c.total) <= 1;
  });
  for (const c of comprobantes) {
    const g = buscar(c);
    if (g) usadas.add(g);
    if (c.esNota) res.notas.push(c);
    else if (g) res.coinciden.push({ ...c, cargada: g, difiere: arcaImporteDistinto(g.total, c.total) });
    else if (ign.has(claveArca(c))) res.ignoradas.push(c);
    else res.faltan.push(c);
  }
  const { desde, hasta } = periodoArca(comprobantes);
  res.noEnArca = cargadas.filter(g => !usadas.has(g) && g.fecha >= desde && g.fecha <= hasta);
  const porFecha = (a, b) => b.fecha.localeCompare(a.fecha) || (b.numero || 0) - (a.numero || 0);
  Object.values(res).forEach(l => l.sort(porFecha));
  res.enArca = comprobantes.length - res.notas.length;
  return res;
}

// ── Historial ───────────────────────────────────────────────────────────────

const ARCA_FIRMAS_HISTORIAL = ['Francisco J. Giraudo', 'Giraudo SH'];
const arcaClavePeriodo = (firma, desde, hasta) => `${firma}|${desde}|${hasta}`;

// Los últimos n meses como 'yyyy-mm', el actual primero
function arcaMeses(hoy, n = 12) {
  const [y, m] = hoy.split('-').map(Number);
  return Array.from({ length: n }, (_, i) => new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 7));
}

// Cada control cae en el mes de periodo_desde; una casilla puede tener más de un rango
function arcaGrilla(controles, hoy) {
  return arcaMeses(hoy).map(mes => ({
    mes,
    celdas: ARCA_FIRMAS_HISTORIAL.map(firma => ({
      firma,
      controles: (controles || []).filter(c => c.firma === firma && String(c.periodo_desde).slice(0, 7) === mes)
        .sort((a, b) => String(a.periodo_hasta).localeCompare(String(b.periodo_hasta))),
    })),
  }));
}

// Números de un control guardado contra lo cargado hoy
function arcaResumenControl(control, boletas, ignorados) {
  const res = clasificarArca(control.detalle?.comprobantes || [], agruparCargadas(boletas, control.firma),
    (ignorados || []).filter(i => i.firma === control.firma));
  return { res, ...arcaCantidades(res) };
}

function arcaCantidades(res) {
  return {
    cant_arca: res.enArca, cant_cargadas: res.coinciden.length, cant_faltan: res.faltan.length,
    cant_importe_distinto: res.coinciden.filter(c => c.difiere).length,
    cant_no_en_arca: res.noEnArca.length, cant_ignoradas: res.ignoradas.length,
  };
}

function itemsDesdeArca(c) {
  const item = (descripcion_a, neto, pct_iva, iva) => ({
    rubro: '', descripcion_a, subtotal: neto, pct_iva, iva, total: _arcaRedondo(neto + iva),
  });
  if (ARCA_CODIGOS_C.has(c.tipoCod)) return [item('', c.total, 0, 0)];
  const items = c.alicuotas.map(a => item('', a.neto, a.pct, a.iva));
  if (c.noGravado) items.push(item('No gravado / exento', c.noGravado, 0, 0));
  if (c.otros) items.push(item('Otros tributos (percepciones)', c.otros, 0, 0));
  return items.length ? items : [item('', c.total, 0, 0)];
}

// Rubro de la última boleta del mismo CUIT o, si no hay, del mismo proveedor (cualquier firma)
function rubroSugerido(c, boletas) {
  const nombre = s => _arcaPlano(s).replace(/[^a-z0-9]/g, '');
  const previas = (boletas || []).map(r => {
    let o = {};
    try { o = JSON.parse(r.observaciones || '{}') || {}; } catch (e) { /* sin datos */ }
    return { r, o };
  }).filter(({ r, o }) => r.categoria && (!o.tipo_factura || o.tipo_factura === 'recibida'))
    .sort((a, b) => String(b.r.fecha || '').localeCompare(String(a.r.fecha || '')));
  const hallada = previas.find(({ o }) => c.cuit && arcaDigitos(o.cuit_proveedor) === c.cuit)
    || previas.find(({ r }) => nombre(c.denominacion) && nombre(r.proveedor) === nombre(c.denominacion));
  return hallada?.r.categoria || '';
}

// Los tiques se pagan en el momento
const ARCA_CODIGOS_TIQUE = new Set([81, 82, 83, 111, 112, 113, 114]);
const pagoPorDefecto = c => (ARCA_CODIGOS_TIQUE.has(Number(c.tipoCod)) ? 'Paga' : 'Impaga');

// ARCA no informa los impuestos al combustible: en los tiques el total supera a neto + IVA.
// Devuelve los ítems para cargar sin documento, o null si hay que revisar con "Cargar"
const ARCA_MAX_NO_DISCRIMINADO = 0.3;
const ARCA_NO_DISCRIMINADO = 'Impuestos no discriminados (ARCA)';
function itemsSinDocumento(c) {
  const items = itemsDesdeArca(c);
  const dif = _arcaRedondo(c.total - items.reduce((a, it) => a + it.total, 0));
  if (Math.abs(dif) <= 0.05) return items;
  if (dif < 0 || dif > c.total * ARCA_MAX_NO_DISCRIMINADO) return null;
  return [...items, { rubro: '', descripcion_a: ARCA_NO_DISCRIMINADO, subtotal: dif, pct_iva: 0, iva: 0, total: dif }];
}
const impuestosNoDiscriminados = c => itemsSinDocumento(c)?.find(it => it.descripcion_a === ARCA_NO_DISCRIMINADO)?.total || 0;

// Cabecera e ítems de una factura cargada sin documento, con el formato del formulario
function boletaSinDocumento(c, { firma, rubro, pago, campo }) {
  return {
    cab: { fecha: c.fecha, firma, proveedor: c.denominacion, cuit_proveedor: cuitConGuiones(c.cuit), numero_comprobante: numeroCbteArca(c),
      vencimiento: '', tipo_cambio: c.tipoCambio || 0, campania: '', pago, campo },
    items: (itemsSinDocumento(c) || []).map(it => ({ ...it, rubro, descripcion_a: it.descripcion_a || `${c.tipoNombre} · cargado desde ARCA`,
      cantidad: 0, unidad: '', costo_unitario: 0, moneda_costo: 'ARS', destino: '' })),
  };
}

function numeroCbteArca(c) {
  return `${String(c.pv).padStart(c.pv > 9999 ? 5 : 4, '0')}-${String(c.numero).padStart(8, '0')}`;
}

function cuitConGuiones(d) {
  return d.length === 11 ? `${d.slice(0, 2)}-${d.slice(2, 10)}-${d.slice(10)}` : d;
}

if (typeof module !== 'undefined') {
  module.exports = { arcaNumero, arcaFecha, parsearArca, firmaDeArca, periodoArca, normalizarNumeroCbte,
    agruparCargadas, arcaNombreParecido, claveArca, clasificarArca, itemsDesdeArca, numeroCbteArca, cuitConGuiones,
    arcaClavePeriodo, arcaMeses, arcaGrilla, arcaResumenControl, arcaCantidades,
    rubroSugerido, pagoPorDefecto, itemsSinDocumento, impuestosNoDiscriminados, boletaSinDocumento };
}
