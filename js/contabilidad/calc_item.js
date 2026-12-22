// calc_item.js — Autocálculo de las fichas de ítems (recibidas, emitidas y notas)

// campoEditado: 'cantidad' | 'costo' | 'moneda' | 'subtotal' | 'pct' | 'iva' | 'total'.
// Los montos vienen como texto o número; '' es un campo vacío. Lo que no se puede calcular queda como estaba.
function calcularItem({ campoEditado, cantidad, costo, moneda, tc, subtotal = '', subtotalAuto = false, pct, iva = '', total = '', ultimoMonto = '' }) {
  const n = v => parseFloat(v) || 0;
  const r2 = v => Math.round((v + Number.EPSILON) * 100) / 100;
  const vacio = v => v === '' || v === null || v === undefined;
  // ultimoMonto: el último monto que escribió la persona; decide qué queda fijo al cambiar el %
  const res = { subtotal, iva, total, subtotalAuto, ultimoMonto };
  if (['subtotal', 'iva', 'total'].includes(campoEditado)) res.ultimoMonto = campoEditado;
  const desdeTotal = () => {
    res.subtotal = r2(n(total) / (1 + n(pct) / 100));
    res.iva = r2(n(total) - res.subtotal);
    res.subtotalAuto = true;
  };
  const desdeSubtotal = () => {
    res.iva = r2(n(res.subtotal) * n(pct) / 100);
    res.total = r2(n(res.subtotal) + res.iva);
  };

  if (['cantidad', 'costo', 'moneda'].includes(campoEditado)) {
    const cambio = moneda === 'USD' ? n(tc) : 1;
    if (n(cantidad) > 0 && n(costo) > 0 && cambio > 0 && (vacio(subtotal) || subtotalAuto)) {
      res.subtotal = r2(n(cantidad) * n(costo) * cambio);
      res.subtotalAuto = true;
      res.ultimoMonto = campoEditado;
      desdeSubtotal();
    }
  } else if (campoEditado === 'pct' && ultimoMonto === 'total' && !vacio(total)) {
    desdeTotal();
  } else if (campoEditado === 'subtotal' || campoEditado === 'pct') {
    if (campoEditado === 'subtotal') res.subtotalAuto = false;
    if (n(subtotal)) desdeSubtotal();
  } else if (campoEditado === 'iva') {
    if (!vacio(subtotal)) res.total = r2(n(subtotal) + n(iva));
  } else if (campoEditado === 'total' && !vacio(total)) {
    desdeTotal();
  }
  return res;
}

const CAMPOS_CALC_ITEM = { cant: 'cantidad', costou: 'costo', mcu: 'moneda', sub: 'subtotal', pctiva: 'pct', iva: 'iva', total: 'total' };

// el: el campo que tocó la persona; pref: 'bi' | 'fi' | 'ni'. Asignar .value no dispara eventos
function aplicarCalculoItem(el, pref, tcId) {
  const item = el.closest('.bol-item, .fe-item, .nota-item');
  const q = c => item.querySelector(`.${pref}-${c}`);
  const sub = q('sub');
  const res = calcularItem({
    campoEditado: CAMPOS_CALC_ITEM[el.classList[0].slice(pref.length + 1)],
    cantidad: q('cant')?.value, costo: q('costou')?.value, moneda: q('mcu')?.value,
    tc: tcId ? document.getElementById(tcId).value : '',
    subtotal: sub.value, subtotalAuto: sub.dataset.auto === '1',
    pct: q('pctiva').value, iva: q('iva').value, total: q('total').value,
    ultimoMonto: item.dataset.ultimo || '',
  });
  // El campo que se está escribiendo no se toca
  for (const [campo, clave] of [['sub', 'subtotal'], ['iva', 'iva'], ['total', 'total']]) {
    const input = q(campo);
    if (input !== el && String(res[clave]) !== input.value) input.value = res[clave];
  }
  sub.dataset.auto = res.subtotalAuto ? '1' : '0';
  item.dataset.ultimo = res.ultimoMonto;
}

const NOTA_CALC_ITEM = '<div class="form-group full" style="font-size:12px;color:var(--texto-suave)">Si el precio del papel ya incluye IVA, cargá el Total y el resto se completa solo.</div>';

if (typeof module !== 'undefined') module.exports = { calcularItem };
