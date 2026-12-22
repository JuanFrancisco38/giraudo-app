// documento.js — Facturas recibidas: armado de filas y documentos que llegan después

// Una fila de boletas por ítem. La usan guardarBoleta() y "Sin documento" del control con ARCA
function filasBoleta(cab, items, archivoUrl, extra = {}) {
  return items.map(it => ({
    fecha: cab.fecha,
    proveedor: cab.proveedor,
    concepto: it.descripcion_a,
    campo: cab.campo,
    monto: it.total,
    categoria: it.rubro,
    archivo_url: archivoUrl,
    observaciones: JSON.stringify({
      tipo_factura: 'recibida',
      firma: cab.firma,
      vencimiento: cab.vencimiento,
      cuit_proveedor: cab.cuit_proveedor,
      numero_comprobante: cab.numero_comprobante,
      tipo_cambio: cab.tipo_cambio,
      campania: cab.campania,
      pago: cab.pago,
      cantidad: it.cantidad,
      unidad: it.unidad,
      costo_unitario: it.costo_unitario,
      moneda_costo: it.moneda_costo,
      destino: it.destino,
      subtotal: it.subtotal,
      pct_iva: it.pct_iva,
      iva: it.iva,
      ...extra
    })
  }));
}

function obsBoleta(r) {
  try { return JSON.parse(r.observaciones || '{}') || {}; } catch (e) { return {}; }
}

const esSinDocumento = r => !r.archivo_url && obsBoleta(r).sin_documento === true;

function obsConDocumento(observaciones, hoy) {
  return JSON.stringify({ ...obsBoleta({ observaciones }), sin_documento: false, documento_agregado_el: hoy });
}

// Las filas de la misma factura: firma, N° y proveedor (dos proveedores pueden repetir un N°)
function filasMismaFactura(filas, id) {
  const base = filas.find(r => String(r.id) === String(id));
  if (!base) return [];
  const o = obsBoleta(base);
  if (!o.numero_comprobante) return [base];
  const prov = r => String(r.proveedor || '').trim().toLowerCase();
  return filas.filter(r => {
    const e = obsBoleta(r);
    return (!e.tipo_factura || e.tipo_factura === 'recibida') && e.firma === o.firma
      && e.numero_comprobante === o.numero_comprobante && prov(r) === prov(base);
  });
}

// Devuelve true si quedaron actualizadas todas las filas
async function guardarDocumento(id, url, hoy) {
  const filas = await sbTodo('boletas', '?select=id,proveedor,observaciones');
  const mias = filas ? filasMismaFactura(filas, id) : [];
  let ok = 0;
  for (const r of mias) {
    if (await sb('PATCH', 'boletas', { archivo_url: url, observaciones: obsConDocumento(r.observaciones, hoy) }, `?id=eq.${r.id}`)) ok++;
  }
  return mias.length > 0 && ok === mias.length;
}

function adjuntarDocumento(id) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*,.pdf';
  input.id = 'adjuntar-documento';
  input.hidden = true;
  document.getElementById(input.id)?.remove();
  input.onchange = async () => {
    const file = input.files[0];
    input.remove();
    if (!file) return;
    toast('⏳ Subiendo documento...');
    let url = null;
    try { url = await subirArchivo(file); } catch (e) { console.error(e); }
    if (!url) { toast('❌ No se pudo subir el documento', 'var(--rojo)'); return; }
    if (!await guardarDocumento(id, url, new Date().toLocaleDateString('sv'))) {
      toast('❌ No se pudo guardar el documento. Probá de nuevo', 'var(--rojo)');
    } else toast('✅ Documento adjuntado');
    await cargarBoletas();
    if (document.getElementById('arca-overlay')?.style.display === 'flex' && arcaCtl?.res) await arcaRefrescar();
  };
  document.body.appendChild(input);
  input.click();
}

const htmlSinDocumento = id => `<span class="doc-falta"><span class="badge badge-gray">Sin documento</span>
  <button type="button" class="btn btn-secondary doc-adjuntar" onclick="adjuntarDocumento('${id}')">Adjuntar documento</button></span>`;

if (typeof module !== 'undefined') {
  module.exports = { filasBoleta, esSinDocumento, obsConDocumento, filasMismaFactura, guardarDocumento };
}
