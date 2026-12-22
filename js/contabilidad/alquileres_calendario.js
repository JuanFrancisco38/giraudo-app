// Calendario de vencimientos de alquileres — puro, sin DOM ni red.
// En el navegador usa las globales de alquileres_calc.js; en node las carga acá.
if (typeof module !== 'undefined' && typeof indiceDe === 'undefined') {
  Object.assign(globalThis, require('./alquileres_calc.js'));
}

function montoCuotaCalendario({ contrato, cuota, indiceObj, ajustes }) {
  const a = sumaAjustes(ajustes);
  if (cuota.indice != null) {
    const monto = cuota.neto != null ? cuota.neto
      : netoCuota(cuota.total != null ? cuota.total : totalCuota(cuota.kg, cuota.indice),
          cuota.retencion || 0, a.descuentos, a.ajustesFavor);
    return { monto, exacto: true };
  }
  if (indiceObj) {
    return { monto: netoCuota(totalCuota(cuota.kg, indiceObj.promedio), 0, a.descuentos, a.ajustesFavor), exacto: false };
  }
  return { monto: null, exacto: false };
}

// `mesActual` es 'YYYY-MM-01'. Devuelve { estado, etiqueta }.
function estadoCalendario({ contrato, cuota, documentos, indiceObj, mesActual }) {
  const cobra = contrato.sentido === 'cobra';
  if (cuota.fecha_pago) return { estado: 'pagada', etiqueta: cobra ? 'Cobrada' : 'Pagada' };
  if (cuota.mes < mesActual) return { estado: 'vencida', etiqueta: 'Vencida' };
  if (cobra) return { estado: 'cobro', etiqueta: 'A cobrar' };
  if (cuota.mes <= sumarMeses(mesActual, 1)) {
    // Solo cuentan el índice y la factura; liquidación final y comprobante no.
    const f = faltantes(contrato, cuota, documentos);
    const faltan = [];
    if (cuota.indice == null && !indiceObj) faltan.push('Falta índice');
    if (f.includes('factura') || f.includes('factura_emitida')) faltan.push('Falta factura');
    if (faltan.length) return { estado: 'falta', etiqueta: faltan.join(' · ') };
    return { estado: 'pendiente', etiqueta: estadoCuota(contrato, cuota, documentos) };
  }
  return { estado: 'estimada', etiqueta: 'Estimada' };
}

// $ 6,79 M · $ 850 mil · $ 950
function fmtMontoCorto(n) {
  if (n == null) return '—';
  const signo = n < 0 ? '-' : '';
  const v = Math.abs(n);
  if (Math.round(v / 1000) >= 1000)
    return '$ ' + signo + (v / 1e6).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' M';
  if (v >= 1000) return '$ ' + signo + Math.round(v / 1000) + ' mil';
  return '$ ' + signo + Math.round(v);
}

// `hoy` es un Date (fecha local). `desde` = meses respecto del actual.
function construirCalendario({ contratos, cuotas, documentos, ajustes, indices, hoy, desde = -1, cantidad = 12 }) {
  const mesActual = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-01`;
  const activos = new Map((contratos || []).filter(c => c.activo).map(c => [c.id, c]));
  const porCuota = filas => {
    const m = new Map();
    (filas || []).forEach(f => { if (!m.has(f.cuota_id)) m.set(f.cuota_id, []); m.get(f.cuota_id).push(f); });
    return m;
  };
  const docsDe = porCuota(documentos), ajustesDe = porCuota(ajustes);

  const meses = [];
  for (let i = 0; i < cantidad; i++) {
    const mes = sumarMeses(mesActual, desde + i);
    const items = (cuotas || []).filter(q => q.mes === mes && activos.has(q.contrato_id)).map(cuota => {
      const contrato = activos.get(cuota.contrato_id);
      const indiceObj = indiceDe(indices, contrato, cuota.mes_indice);
      const { monto, exacto } = montoCuotaCalendario({ contrato, cuota, indiceObj, ajustes: ajustesDe.get(cuota.id) });
      const { estado, etiqueta } = estadoCalendario({ contrato, cuota, documentos: docsDe.get(cuota.id), indiceObj, mesActual });
      const cantidadTxt = fmtCantidad(cuota.kg, contrato) + ' ' + unidadesContrato(contrato).cantidad;
      const texto = monto == null ? cantidadTxt + ' est.' : fmtMontoCorto(monto) + (exacto ? '' : ' est.');
      return { contrato, cuota, monto, exacto, estado, etiqueta, cantidadTxt, texto };
    }).sort((a, b) => (a.contrato.nombre || '').localeCompare(b.contrato.nombre || '', 'es'));

    const pagar = items.filter(x => x.contrato.sentido === 'paga');
    const conMonto = pagar.filter(x => x.monto != null);
    meses.push({
      mes: mes.slice(0, 7),
      esActual: mes === mesActual,
      items,
      totalPagar: conMonto.length ? Math.round(conMonto.reduce((s, x) => s + x.monto, 0) * 100) / 100 : null,
      nSinMonto: pagar.length - conMonto.length,
      nPagar: pagar.length,
      nCobrar: items.length - pagar.length,
    });
  }
  return meses;
}

if (typeof module !== 'undefined') {
  module.exports = { construirCalendario, montoCuotaCalendario, estadoCalendario, fmtMontoCorto };
}
