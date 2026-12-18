// trabajos_moneda.js — Cargar importes del formulario de trabajo en $ o en U$S.
// En la base todo importe se sigue guardando en pesos.

function redondearUsd(v) { return Math.round(v * 100) / 100; }

// null si no hay importe, o si está en U$S y no hay dólar
function monedaAPesos(monto, moneda, tc) {
  if (monto == null || monto === '' || !isFinite(monto)) return null;
  if (moneda !== 'USD') return Number(monto);
  return tc > 0 ? Math.round(monto * tc) : null;
}

function insumoMonedaCampos(moneda, precioUnit, total, tc) {
  const usd = moneda === 'USD';
  return {
    moneda_ingreso:      usd ? 'USD' : 'ARS',
    precio_unit_ingreso: usd ? precioUnit ?? null : null,
    total_ingreso:       usd ? total ?? null : null,
    tc_ingreso:          usd ? tc : null,
  };
}

function tarifaMonedaCampos(moneda, monto, tc) {
  const usd = moneda === 'USD' && !!monto;
  return { tarifa_moneda: usd ? 'USD' : 'ARS', tarifa_ingreso: usd ? monto : null, tarifa_tc: usd ? tc : null };
}

function contratistaMonedaCampos(moneda, monto, tc) {
  const usd = moneda === 'USD' && !!monto;
  return { moneda_ingreso: usd ? 'USD' : 'ARS', costo_ingreso: usd ? monto : null, tc_ingreso: usd ? tc : null };
}

// Cantidad y costo de un insumo para un lote. parteTotal(total) reparte cuando no hay dosis.
function insumoDeLote(ins, has, tc, parteTotal) {
  const dosis = ins.dosisNum || 0;
  const cant = dosis && has ? dosis * has : null;
  const cantidad = cant ? `${cant} ${ins.unidad || ''}`.trim() : (ins.cantidad || null);
  const usd = ins.moneda === 'USD';
  let total = null;
  if (ins.precio && cant) total = usd ? redondearUsd(ins.precio * cant) : Math.round(ins.precio * cant);
  else if (ins.total) total = usd ? redondearUsd(parteTotal(ins.total * 100) / 100) : parteTotal(ins.total);
  return {
    cantidad,
    costo_total: total ? monedaAPesos(total, ins.moneda, tc) : null,
    ...insumoMonedaCampos(ins.moneda, ins.precio, total, tc),
  };
}

// ── Formulario ────────────────────────────────────────────────────────────────

const _mtrNum = id => parseFloat(document.getElementById(id)?.value) || 0;
const _mtrMon = id => document.getElementById(id)?.value || 'ARS';
const mtrDolar = () => _mtrNum('mtr-dolar');
const mtrTarifaPesos = () => monedaAPesos(_mtrNum('mtr-tarifa-ha'), _mtrMon('mtr-tarifa-moneda'), mtrDolar()) || 0;

function mtrSelectorMoneda(attrs) {
  return `<select ${attrs} class="mtr-moneda"><option value="ARS">$</option><option value="USD">U$S</option></select>`;
}

// Letra chica "= $5.800" bajo cada importe en U$S
function mtrRefrescarConversiones() {
  const tc = mtrDolar();
  const poner = (input, moneda) => {
    const el = input?.closest('.mtr-importe')?.querySelector('.mtr-conv');
    if (!el) return;
    const v = parseFloat(input.value) || 0;
    el.textContent = moneda === 'USD' && v ? (tc > 0 ? `= $${fmtNum(Math.round(v * tc))}` : 'falta el dólar') : '';
  };
  document.querySelectorAll('#mtr-insumos-list .insumo-row').forEach(row => {
    const moneda = row.querySelector('.ins-moneda').value;
    const sym = moneda === 'USD' ? 'U$S' : '$';
    row.querySelector('.ins-precio-label').textContent = `${sym} Unitario`;
    row.querySelector('.ins-total-label').textContent = `${sym} Total`;
    poner(row.querySelector('.ins-precio'), moneda);
    poner(row.querySelector('.ins-total'), moneda);
  });
  poner(document.getElementById('mtr-tarifa-ha'), _mtrMon('mtr-tarifa-moneda'));
  poner(document.getElementById('mtr-contratista-costo'), _mtrMon('mtr-contratista-moneda'));
}

function mtrInsumoMonedaCambio(sel) {
  const row = sel.closest('.insumo-row');
  const precio = row.querySelector('.ins-precio');
  const total = row.querySelector('.ins-total');
  const tc = mtrDolar();
  if (parseFloat(precio.value)) calcTotalInsumo(precio);
  // Total cargado sin precio unitario (trabajo viejo): convertirlo, no reinterpretarlo
  else if (parseFloat(total.value) && tc > 0) {
    total.value = sel.value === 'USD' ? redondearUsd(total.value / tc) : Math.round(total.value * tc);
  }
  mtrRefrescarConversiones();
}

if (typeof module !== 'undefined') {
  module.exports = { redondearUsd, monedaAPesos, insumoMonedaCampos, tarifaMonedaCampos, contratistaMonedaCampos, insumoDeLote };
}
