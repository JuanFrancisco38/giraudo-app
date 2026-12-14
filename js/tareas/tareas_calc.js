'use strict';
// tareas_calc.js — funciones puras, sin DOM

const TAREAS_SECCIONES = [
  { id: 'mantenimiento', label: 'Mantenimiento', emoji: '🔧', color: '#9A3412', bg: '#FDECE0' },
  { id: 'campo',         label: 'Campo',          emoji: '🌾', color: '#2F5D2B', bg: '#E6F1E3' },
  { id: 'ganaderia',     label: 'Ganadería',      emoji: '🐄', color: '#1E4E79', bg: '#E2EEF8' },
  { id: 'compras',       label: 'Compras',         emoji: '🛒', color: '#6B3FA0', bg: '#EFE7F8' },
  { id: 'administracion',label: 'Administración',  emoji: '🗂️', color: '#4A4A4A', bg: '#ECEAE6' },
];

const TAREAS_PERSONAS = [
  { usuario: 'juan',      nombre: 'Juan'      },
  { usuario: 'francisco', nombre: 'Francisco' },
  { usuario: 'marcos',    nombre: 'Marcos'    },
  { usuario: 'juanw',     nombre: 'Juan W.'   },
];

function tareaProgreso(t) {
  const pasos = t.tarea_pasos || [];
  if (!pasos.length) return null;
  const hechos = pasos.filter(p => p.hecho).length;
  return { hechos, total: pasos.length };
}

function tareaVencida(t, hoyISO) {
  if (!t.fecha_limite) return false;
  return t.fecha_limite < hoyISO;
}

function tareaFechaLabel(t, hoyISO) {
  if (!t.fecha_limite) return null;
  if (t.fecha_limite === hoyISO) return { texto: 'Hoy', vencida: false, hoy: true };
  const manana = new Date(hoyISO);
  manana.setDate(manana.getDate() + 1);
  const mananaISO = manana.toISOString().split('T')[0];
  if (t.fecha_limite === mananaISO) return { texto: 'Mañana', vencida: false, hoy: false };
  if (t.fecha_limite < hoyISO) {
    const [y, m, d] = t.fecha_limite.split('-');
    return { texto: `Venció el ${d}/${m}`, vencida: true, hoy: false };
  }
  const [y, m, d] = t.fecha_limite.split('-');
  return { texto: `${d}/${m}`, vencida: false, hoy: false };
}

function tareasOrdenar(lista, hoyISO) {
  return [...lista].sort((a, b) => {
    // Urgentes primero
    if (a.prioridad === 'urgente' && b.prioridad !== 'urgente') return -1;
    if (b.prioridad === 'urgente' && a.prioridad !== 'urgente') return  1;
    // Sin fecha al final
    const aF = a.fecha_limite || '9999-99-99';
    const bF = b.fecha_limite || '9999-99-99';
    if (aF !== bF) return aF < bF ? -1 : 1;
    // Más nuevas primero
    return (b.created_at || '') > (a.created_at || '') ? 1 : -1;
  });
}

function tareasOrdenarRealizadas(lista) {
  return [...lista].sort((a, b) =>
    (b.completada_at || b.created_at || '') > (a.completada_at || a.created_at || '') ? 1 : -1
  );
}

function comprasAgrupar(tareas) {
  const grupos = {};
  tareas.forEach(t => {
    if (t.estado !== 'pendiente') return;
    (t.tarea_compras || []).forEach(c => {
      if (c.comprado) return;
      const lugar = (c.lugar_compra || '').trim() || '__sin_lugar__';
      if (!grupos[lugar]) grupos[lugar] = [];
      grupos[lugar].push({ ...c, _tareaId: t.id, _tareaTitulo: t.titulo });
    });
  });
  // Ordenar grupos: sin lugar al final
  const keys = Object.keys(grupos).sort((a, b) => {
    if (a === '__sin_lugar__') return 1;
    if (b === '__sin_lugar__') return -1;
    return a.localeCompare(b, 'es');
  });
  return keys.map(k => ({
    lugar: k === '__sin_lugar__' ? 'Sin lugar definido' : k,
    items: grupos[k],
  }));
}

function comprasTextoWhatsApp(grupos, fechaTxt) {
  let txt = `🛒 Compras pendientes (${fechaTxt})\n`;
  grupos.forEach(g => {
    txt += `\n${g.lugar}\n`;
    g.items.forEach(c => {
      const cant = c.cantidad ? `${c.cantidad} ` : '';
      txt += `- ${cant}${c.item} (${c._tareaTitulo})\n`;
    });
  });
  return txt.trim();
}

function tareaSeccionesVisibles(secciones_tareas, esAdminBool) {
  if (esAdminBool) return TAREAS_SECCIONES;
  // No admin: nunca ve 'administracion'
  const base = TAREAS_SECCIONES.filter(s => s.id !== 'administracion');
  if (!secciones_tareas || !secciones_tareas.length) return base;
  return base.filter(s => secciones_tareas.includes(s.id));
}

function hoyISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

function fmtFechaCortaTar(isoStr) {
  if (!isoStr) return '';
  const [y, m, d] = isoStr.split('-');
  return `${d}/${m}/${y}`;
}

function fmtHoraMinTar(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  return `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
}

function fmtFechaHoraTar(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  const dia = `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}`;
  const hora = `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
  return `${dia} ${hora}`;
}

function tarPersonaNombre(usuario) {
  const p = TAREAS_PERSONAS.find(x => x.usuario === usuario);
  return p ? p.nombre : (usuario || '');
}

if (typeof module !== 'undefined') {
  module.exports = {
    TAREAS_SECCIONES, TAREAS_PERSONAS,
    tareaProgreso, tareaVencida, tareaFechaLabel,
    tareasOrdenar, tareasOrdenarRealizadas,
    comprasAgrupar, comprasTextoWhatsApp,
    tareaSeccionesVisibles,
    hoyISO, fmtFechaCortaTar, fmtHoraMinTar, fmtFechaHoraTar, tarPersonaNombre,
  };
}
