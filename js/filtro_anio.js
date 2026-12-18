// filtro_anio.js — Filtro por año calendario con tarjetas-botón, reutilizable en cualquier sección.
// El año elegido es '' para "Todos" o 'yyyy'. No se guarda: cada sección lo resetea al entrar.

const anioActual = (hoy = new Date()) => String(hoy.getFullYear());
const anioDe = fecha => (String(fecha || '').match(/^\d{4}(?=-)/) || [''])[0];
const _fechaDe = r => r.fecha;

function filtrarPorAnio(lista, anio, fecha = _fechaDe) {
  return anio ? lista.filter(r => anioDe(fecha(r)) === anio) : lista;
}

// El año en curso está siempre, aunque no tenga datos
function aniosDe(lista, fecha = _fechaDe, hoy = new Date()) {
  return [...new Set([anioActual(hoy), ...lista.map(r => anioDe(fecha(r))).filter(Boolean)])].sort().reverse();
}

// anios: qué tarjetas mostrar · lista: lo que se cuenta (ya con los demás filtros)
function resumenPorAnio(anios, lista, { fecha = _fechaDe, monto = r => r.monto } = {}) {
  return [...anios, ''].map(anio => {
    const filas = filtrarPorAnio(lista, anio, fecha);
    return { anio, filas, cant: filas.length, total: filas.reduce((s, r) => s + (Number(monto(r)) || 0), 0) };
  });
}

// onElegir: nombre de la función global que recibe el año
function pintarTarjetasAnio(contenedor, resumen, activo, onElegir, formatear, [uno, varios] = ['ítem', 'ítems']) {
  if (!contenedor) return;
  const scroll = contenedor.scrollLeft;
  contenedor.innerHTML = resumen.map(t => `<button type="button" class="anio-card${t.anio === activo ? ' activa' : ''}" data-anio="${t.anio}" aria-pressed="${t.anio === activo}" onclick="${onElegir}('${t.anio}')">
    <strong>${t.anio || 'Todos'}</strong><small>${t.cant} ${t.cant !== 1 ? varios : uno} · ${formatear(t.total, t)}</small></button>`).join('');
  contenedor.scrollLeft = scroll;
}

// Para los saldos que suman todos los años (Adeudado, Pendiente de cobro):
// cuánto es de otros años que el elegido. null si no hay nada que aclarar.
function deOtrosAnios(filas, anio, { fecha = _fechaDe, monto = r => r.monto } = {}) {
  const otras = anio ? filas.filter(r => anioDe(fecha(r)) !== anio) : [];
  if (!otras.length) return null;
  return {
    total: otras.reduce((s, r) => s + (Number(monto(r)) || 0), 0),
    cuales: otras.every(r => anioDe(fecha(r)) < anio) ? 'años anteriores' : 'otros años',
  };
}

// Cartel de tabla vacía: que no parezca que se perdieron los datos
function vacioPorAnio(cosa, anio, hayDatos) {
  return anio && hayDatos ? { titulo: `Sin ${cosa} en ${anio}`, ayuda: 'Las de otros años están en las tarjetas de arriba' } : null;
}

if (typeof module !== 'undefined') {
  module.exports = { anioActual, anioDe, filtrarPorAnio, aniosDe, resumenPorAnio, pintarTarjetasAnio, deOtrosAnios, vacioPorAnio };
}
