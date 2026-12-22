// Tests del control contra ARCA (funciones puras)
const A = require('../js/contabilidad/control_arca_calc');

let pass = 0, fail = 0;
function ok(label, cond, extra) {
  if (cond) { pass++; console.log(`  ✅ ${label}`); }
  else { fail++; console.error(`  ❌ ${label}`, extra === undefined ? '' : JSON.stringify(extra)); }
}

const ENC = ['Fecha','Tipo','Punto de Venta','Número Desde','Número Hasta','Cód. Autorización','Tipo Doc. Emisor',
  'Nro. Doc. Emisor','Denominación Emisor','Tipo Doc. Receptor','Nro. Doc. Receptor','Tipo Cambio','Moneda',
  'Neto Grav. IVA 0%','IVA 2,5%','Neto Grav. IVA 2,5%','IVA 5%','Neto Grav. IVA 5%','IVA 10,5%','Neto Grav. IVA 10,5%',
  'IVA 21%','Neto Grav. IVA 21%','IVA 27%','Neto Grav. IVA 27%','Neto Gravado Total','Neto No Gravado','Op. Exentas',
  'Otros Tributos','Total IVA','Imp. Total'];
const COOP = ['30533440300', 'COOPERATIVA AGROPECUARIA POZO DEL MOLLE LIMITADA'];
function fila(fecha, tipo, pv, num, [cuit, nombre], total, extra = {}) {
  const v = { 'Fecha': fecha, 'Tipo': tipo, 'Punto de Venta': pv, 'Número Desde': num, 'Número Hasta': num,
    'Nro. Doc. Emisor': cuit, 'Denominación Emisor': nombre, 'Nro. Doc. Receptor': '30715991183',
    'Tipo Cambio': 1, 'Moneda': '$', 'Imp. Total': total, ...extra };
  return ENC.map(c => v[c] ?? '');
}
const TA = '81 - Tique Factura A';
// Sección 9 de la spec: Giraudo SH, noviembre 2026
const FILAS = [
  ['Mis Comprobantes Recibidos - CUIT 30715991183'], ENC,
  fila('03/11/2026', TA, 30, 38454, COOP, 22068.50),
  fila('04/11/2026', '11 - Factura C', 2, 633, ['20356681070', 'ALBORNOZ MAXIMILIANO DAVID'], 1100980),
  fila('08/11/2026', TA, 59, 20382, ['30645544265', 'GAS NATURAL COMPRIMIDO VILLA MARIA S A'], 85003.07),
  fila('11/11/2026', '1 - Factura A', 6, 32237, ['20208497651', 'MAGO GUSTAVO ENRIQUE'], 856728.60,
    { 'IVA 10,5%': 81408.60, 'Neto Grav. IVA 10,5%': 775320 }),
  fila('12/11/2026', TA, 30, 39040, COOP, 10594.38),
  fila('12/11/2026', TA, 30, 39094, COOP, 8360),
  fila('13/11/2026', TA, 30, 39198, COOP, 33202.50),
  fila('17/11/2026', TA, 12, 60846, ['30707518320', 'VALENTIN CAON S.R.L.'], 80007.93),
  fila('18/11/2026', '1 - Factura A', 4, 54, ['30716874709', 'PANGARA S.A.'], 11050000,
    { 'IVA 10,5%': 1050000, 'Neto Grav. IVA 10,5%': 10000000 }),
  fila(46356, '63 - Liquidaciónes A', 3, 79047, ['30999228565', 'BANCO DE LA PROVINCIA DE CORDOBA SA'], 69647.42,
    { 'IVA 10,5%': 18.38, 'Neto Grav. IVA 10,5%': 175.04, 'IVA 21%': 12054, 'Neto Grav. IVA 21%': 57400, 'Total IVA': 12072.38 }),
];
const boleta = (id, fecha, proveedor, monto, numero, extra = {}) => ({ id, fecha, proveedor, monto,
  observaciones: JSON.stringify({ tipo_factura: 'recibida', firma: 'Giraudo SH', numero_comprobante: numero, ...extra }) });
const BOLETAS = [
  boleta('a', '2026-11-04', 'ALBORNOZ', 1100980, '00002-00000633'),
  boleta('b', '2026-12-03', 'AZCONA, RAUL', 5000, '00003-00000063'),
];

console.log('\n── Lectura del Excel ──');
const { comprobantes } = A.parsearArca(FILAS);
ok('10 comprobantes, salteando título y encabezados', comprobantes?.length === 10);
ok('columnas por nombre aunque cambien de orden', A.parsearArca(FILAS.map((f, i) => (i ? [...f].reverse() : f))).comprobantes?.[0].total === 22068.50);
ok('fecha en texto y como número de serie', comprobantes[0].fecha === '2026-11-03' && comprobantes[9].fecha === '2026-11-30', comprobantes[9].fecha);
ok('código y nombre del tipo', comprobantes[9].tipoCod === '63' && comprobantes[9].tipoNombre === 'Liquidación A');
ok('importes con formato argentino', A.arcaNumero('1.100.980,50') === 1100980.5 && A.arcaNumero('22068.5') === 22068.5);
ok('archivo que no es de ARCA da error', !!A.parsearArca([['a', 'b']]).error);
const usd = A.parsearArca([ENC, fila('03/11/2026', '1 - Factura A', 1, 1, COOP, 100, { 'Moneda': 'USD', 'Tipo Cambio': 1450 })]).comprobantes[0];
ok('en dólares: total × tipo de cambio', usd.total === 145000 && usd.tipoCambio === 1450);

console.log('\n── Firma y período ──');
ok('detecta Giraudo SH', A.firmaDeArca(comprobantes)?.firma === 'Giraudo SH');
ok('detecta Francisco J.', A.firmaDeArca([{ receptor: '20162269047' }])?.firma === 'Francisco J. Giraudo');
ok('receptor desconocido o mezclado → null', !A.firmaDeArca([{ receptor: '1' }]) && !A.firmaDeArca([{ receptor: '30715991183' }, { receptor: '20162269047' }]));
ok('período: meses completos', JSON.stringify(A.periodoArca(comprobantes)) === '{"desde":"2026-11-01","hasta":"2026-11-30"}');

console.log('\n── Números cargados ──');
for (const [txt, pv, numero] of [['00003-00000063', 3, 63], ['0028-00015090', 28, 15090], ['2-2938', 2, 2938],
  ['A05020-00001229', 5020, 1229], ['0001 00003491', 1, 3491], ['A 0001-00001234', 1, 1234], ['9999999', null, 9999999], ['', null, null]]) {
  const n = A.normalizarNumeroCbte(txt);
  ok(`"${txt}" → (${pv}, ${numero})`, n.pv === pv && n.numero === numero, n);
}
ok('número de salida a 4 o 5 dígitos', A.numeroCbteArca({ pv: 3, numero: 79047 }) === '0003-00079047' && A.numeroCbteArca({ pv: 12345, numero: 1 }) === '12345-00000001');
ok('CUIT con guiones', A.cuitConGuiones('30533440300') === '30-53344030-0');

console.log('\n── Comparación ──');
const cargadas = A.agruparCargadas(BOLETAS, 'Giraudo SH');
const r = A.clasificarArca(comprobantes, cargadas, []);
ok('datos reales: 10 en ARCA · 1 coincide · 9 faltan · 0 no están',
  r.enArca === 10 && r.coinciden.length === 1 && r.faltan.length === 9 && r.noEnArca.length === 0,
  [r.enArca, r.coinciden.length, r.faltan.length, r.noEnArca.length]);
ok('coincide el 633 de Albornoz', r.coinciden[0].numero === 633 && !r.coinciden[0].difiere);
ok('faltan ordenados por fecha descendente', r.faltan[0].numero === 79047 && r.faltan[8].numero === 38454);
const porItems = A.agruparCargadas([boleta('1', '2026-11-18', 'Pangara', 6000000, '4-54'), boleta('2', '2026-11-18', 'Pangara', 5050000, '4-54')], 'Giraudo SH');
ok('suma los ítems de una factura', porItems.length === 1 && porItems[0].total === 11050000);
ok('otra firma no cuenta', A.agruparCargadas(BOLETAS, 'Francisco J. Giraudo').length === 0);
const media = A.clasificarArca(comprobantes, A.agruparCargadas([boleta('1', '2026-11-18', 'Pangara', 6000000, '4-54')], 'Giraudo SH'), []);
ok('total distinto: coincide y queda marcado', media.coinciden.length === 1 && media.coinciden[0].difiere);
const otroCuit = A.clasificarArca(comprobantes, A.agruparCargadas([boleta('1', '2026-11-18', 'Pangara', 11050000, '4-54', { cuit_proveedor: '20-11111111-1' })], 'Giraudo SH'), []);
ok('mismo número pero otro CUIT no coincide', otroCuit.coinciden.length === 0 && otroCuit.noEnArca.length === 1);
const soloGenerica = A.clasificarArca(comprobantes, A.agruparCargadas([boleta('1', '2026-11-03', 'Cooperativa de Tambos', 5, '30-38454')], 'Giraudo SH'), []);
ok('nombre genérico no alcanza', soloGenerica.coinciden.length === 0);
const ig = A.clasificarArca(comprobantes, cargadas, [{ cuit_emisor: '30716874709', tipo_cbte: '1', punto_venta: 4, numero: 54 }]);
ok('ignorado: sale de faltan', ig.faltan.length === 8 && ig.ignoradas.length === 1);
const conNota = A.parsearArca([...FILAS, fila('20/11/2026', '3 - Nota de Crédito A', 4, 9, COOP, 100)]).comprobantes;
const rn = A.clasificarArca(conNota, cargadas, []);
ok('las notas van aparte', rn.notas.length === 1 && rn.faltan.length === 9 && rn.enArca === 10);

console.log('\n── Ítems para el formulario ──');
const suma = c => Math.round(A.itemsDesdeArca(c).reduce((a, i) => a + i.total, 0) * 100) / 100;
ok('en todos, los ítems suman Imp. Total', comprobantes.filter(c => c.alicuotas.length).every(c => Math.abs(suma(c) - c.total) <= 0.05));
const liq = A.itemsDesdeArca(comprobantes[9]);
ok('Liquidación A: dos alícuotas', liq.length === 2 && liq[0].pct_iva === 10.5 && liq[0].subtotal === 175.04 && liq[1].pct_iva === 21 && liq[1].iva === 12054, liq);
const fc = A.itemsDesdeArca(comprobantes[1]);
ok('Factura C: un ítem sin IVA', fc.length === 1 && fc[0].total === 1100980 && fc[0].iva === 0 && fc[0].pct_iva === 0);
const mixto = A.parsearArca([ENC, fila('03/11/2026', '1 - Factura A', 1, 1, COOP, 1330,
  { 'IVA 21%': 210, 'Neto Grav. IVA 21%': 1000, 'Neto No Gravado': 50, 'Op. Exentas': 40, 'Otros Tributos': 30 })]).comprobantes[0];
const im = A.itemsDesdeArca(mixto);
ok('no gravado + exentas y percepciones aparte', im.length === 3 && im[1].total === 90 && im[2].total === 30 && suma(mixto) === 1330, im);

console.log('\n── Archivo con DNI y receptores vacíos ──');
const rec = r => ({ 'Nro. Doc. Receptor': r });
const PROV = ['20111111112', 'PROVEEDOR UNO'];
const FJ = [['Mis Comprobantes Recibidos - CUIT 20162269047'], ENC,
  fila('03/11/2026', '1 - Factura A', 1, 1, PROV, 4578655.13, rec('20162269047')),
  fila('04/11/2026', '1 - Factura A', 1, 2, PROV, 6646465.50, rec('20162269047')),
  fila('05/11/2026', '11 - Factura C', 1, 3, PROV, 100, rec('16226904')),
  fila('06/11/2026', '6 - Factura B', 1, 4, COOP, 100, rec('16226904')),
  fila('07/11/2026', '17 - Liquidación de Servicios Públicos clase A', 1, 5, PROV, 100, rec('')),
  fila('08/11/2026', '18 - Liquidación de Servicios Públicos clase B', 1, 6, PROV, 100, rec('')),
  fila('09/11/2026', '2 - Nota de Débito A', 1, 7, PROV, 100, rec('20162269047')),
  fila('10/11/2026', '3 - Nota de Crédito A', 1, 8, PROV, 100, rec('20162269047'))];
const fj = A.parsearArca(FJ);
const firmaDe = (filas, titulo) => { const d = A.parsearArca(filas); return A.firmaDeArca(d.comprobantes, titulo ?? d.titulo)?.firma || null; };
ok('parsearArca devuelve el título', fj.titulo.includes('CUIT 20162269047'), fj.titulo);
ok('firma = Francisco J. Giraudo', firmaDe(FJ) === 'Francisco J. Giraudo');
ok('sin título: el CUIT más repetido', firmaDe(FJ.slice(1)) === 'Francisco J. Giraudo');
ok('sin título y solo DNI', firmaDe([ENC, FJ[4]]) === 'Francisco J. Giraudo');
ok('título de otro CUIT se rechaza', firmaDe(FJ, 'Mis Comprobantes Recibidos - CUIT 20999999999') === null);
ok('título y receptores de firmas distintas se rechaza', firmaDe(FJ, 'CUIT 30715991183') === null);
ok('receptores de las dos firmas se rechaza', firmaDe([...FJ, fila('11/11/2026', TA, 1, 9, PROV, 1)]) === null);
const carg = A.agruparCargadas([boleta('1', '2026-11-03', 'Proveedor Uno', 4451779.41, '1-1'), boleta('2', '2026-11-04', 'Proveedor Uno', 6645019.92, '1-2')], 'Giraudo SH');
const rfj = A.clasificarArca(fj.comprobantes, carg, []);
ok('las notas van aparte y no cuentan en En ARCA', rfj.notas.length === 2 && rfj.enArca === 6, [rfj.notas.length, rfj.enArca]);
const dif = n => rfj.coinciden.find(c => c.numero === n)?.difiere;
ok('4.578.655,13 contra 4.451.779,41 → importe distinto', dif(1) === true);
ok('6.646.465,50 contra 6.645.019,92 → coincide', dif(2) === false);

console.log('\n── Historial ──');
const meses = A.arcaMeses('2026-12-18');
ok('12 meses, el actual primero', meses.length === 12 && meses[0] === '2026-12' && meses[11] === '2026-01', meses);
ok('cruza el año', A.arcaMeses('2027-02-01')[2] === '2026-12');
ok('clave firma + período', A.arcaClavePeriodo('Giraudo SH', '2026-11-01', '2026-11-30') === 'Giraudo SH|2026-11-01|2026-11-30'
  && A.arcaClavePeriodo('Giraudo SH', '2026-11-01', '2026-11-30') !== A.arcaClavePeriodo('Francisco J. Giraudo', '2026-11-01', '2026-11-30'));
const ctl = (firma, desde, hasta) => ({ firma, periodo_desde: desde, periodo_hasta: hasta, detalle: { comprobantes } });
const grilla = A.arcaGrilla([ctl('Giraudo SH', '2026-11-01', '2026-12-31'), ctl('Giraudo SH', '2026-11-01', '2026-11-30'),
  ctl('Francisco J. Giraudo', '2026-10-01', '2026-10-31'), ctl('Giraudo SH', '2025-12-01', '2025-12-31')], '2026-12-18');
ok('grilla: 12 filas, Francisco J. y SH', grilla.length === 12 && grilla[0].celdas.map(c => c.firma).join() === 'Francisco J. Giraudo,Giraudo SH');
ok('varios meses van bajo periodo_desde', grilla[1].celdas[1].controles.map(c => c.periodo_hasta).join() === '2026-11-30,2026-12-31' && !grilla[0].celdas[1].controles.length);
ok('cada firma en su columna', grilla[2].celdas[0].controles.length === 1 && !grilla[2].celdas[1].controles.length);
ok('más de 12 meses queda afuera', grilla.flatMap(f => f.celdas.flatMap(c => c.controles)).length === 3);
const vivo = A.arcaResumenControl(ctl('Giraudo SH', '2026-11-01', '2026-11-30'), BOLETAS,
  [{ firma: 'Giraudo SH', cuit_emisor: '30716874709', tipo_cbte: '1', punto_venta: 4, numero: 54 },
   { firma: 'Francisco J. Giraudo', cuit_emisor: '30999228565', tipo_cbte: '63', punto_venta: 3, numero: 79047 }]);
ok('números en vivo, solo ignorados de la firma', vivo.cant_arca === 10 && vivo.cant_cargadas === 1 && vivo.cant_faltan === 8 && vivo.cant_ignoradas === 1, vivo);

console.log('\n── Sin documento');
const D = require('../js/contabilidad/documento');
const bol = (fecha, categoria, cuit_proveedor, proveedor, extra = {}) => ({ fecha, categoria, proveedor, observaciones: JSON.stringify({ cuit_proveedor, ...extra }) });
const tique = { fecha: '2026-11-03', tipoCod: '81', tipoNombre: 'Tique Factura A', pv: 30, numero: 38454, cuit: '30533440300', denominacion: 'Cooperativa X', tipoCambio: 0,
  alicuotas: [{ pct: 21, neto: 100, iva: 21 }, { pct: 10.5, neto: 200, iva: 21 }], noGravado: 0, otros: 0, total: 342 };
const previas = [bol('2026-01-01', 'Repuestos', '30-53344030-0', 'Otro nombre'), bol('2026-05-01', 'Combustibles y Lubricantes', '30-53344030-0', 'Otro', { firma: 'Francisco J. Giraudo' }),
  bol('2026-09-01', 'Fletes', '', 'COOPERATIVA X')];
ok('rubro por CUIT: gana la más reciente', A.rubroSugerido(tique, previas) === 'Combustibles y Lubricantes');
ok('sin CUIT: por proveedor normalizado', A.rubroSugerido({ ...tique, cuit: '20111111112' }, previas) === 'Fletes');
ok('sin antecedente: vacío', A.rubroSugerido({ ...tique, cuit: '1', denominacion: 'Nadie' }, previas) === '');
ok('pago: tique 81 Paga, factura A Impaga', A.pagoPorDefecto(tique) === 'Paga' && A.pagoPorDefecto({ tipoCod: '1' }) === 'Impaga');
const { cab, items } = A.boletaSinDocumento(tique, { firma: 'Giraudo SH', rubro: 'Fletes', pago: 'Paga', campo: '' });
const filas = D.filasBoleta(cab, items, null, { sin_documento: true, origen: 'arca' });
const o = JSON.parse(filas[0].observaciones);
ok('una fila por alícuota con neto, IVA y total', filas.length === 2 && filas[0].monto === 121 && filas[1].monto === 221 && o.subtotal === 100 && o.iva === 21 && o.pct_iva === 21);
ok('datos de ARCA y marcas', filas[0].concepto === 'Tique Factura A · cargado desde ARCA' && filas[0].categoria === 'Fletes' && filas[0].archivo_url === null
  && o.numero_comprobante === '0030-00038454' && o.cuit_proveedor === '30-53344030-0' && o.sin_documento === true && o.origen === 'arca' && o.pago === 'Paga' && o.vencimiento === '');
ok('tipo C: un solo ítem por el total', A.boletaSinDocumento({ ...tique, tipoCod: '11' }, {}).items.length === 1);
const coop = { ...tique, alicuotas: [{ pct: 21, neto: 54802.48, iva: 11508.52 }], total: 75000.05 };
const sd = A.boletaSinDocumento(coop, { firma: 'Giraudo SH', rubro: 'Combustibles y Lubricantes' }).items;
ok('tique de combustible: ítem por la diferencia, mismo rubro y total de ARCA', sd.length === 2 && sd[1].total === 8689.05 && sd[1].subtotal === 8689.05 && sd[1].iva === 0 && sd[1].pct_iva === 0
  && sd[1].descripcion_a === 'Impuestos no discriminados (ARCA)' && sd[1].rubro === sd[0].rubro && Math.abs(sd[0].total + sd[1].total - 75000.05) < 0.001 && A.impuestosNoDiscriminados(coop) === 8689.05, sd);
ok('diferencia mayor al 30%: rechazado', A.itemsSinDocumento({ ...coop, total: 95000 }) === null);
ok('total menor que la suma: rechazado', A.itemsSinDocumento({ ...coop, total: 66000 }) === null);
ok('si ya sumaba, sin ítem extra', A.itemsSinDocumento(tique).length === 2 && A.impuestosNoDiscriminados(tique) === 0);
const nuevas = JSON.parse(D.obsConDocumento(filas[0].observaciones, '2026-12-22'));
ok('al adjuntar preserva el resto', JSON.stringify(nuevas) === JSON.stringify({ ...o, sin_documento: false, documento_agregado_el: '2026-12-22' }));
ok('agruparCargadas marca la que no tiene documento', A.agruparCargadas(filas.map((f, k) => ({ id: 'f' + k, ...f })), 'Giraudo SH')[0].sinDocId === 'f1');

(async () => {
  const db = filas.map((f, k) => ({ id: 'f' + k, ...f }));
  db.push({ ...db[0], id: 'otroProv', proveedor: 'Otro' });
  db.push({ ...db[0], id: 'otraFirma', observaciones: JSON.stringify({ ...o, firma: 'Francisco J. Giraudo' }) });
  const patches = [];
  global.sbTodo = async () => db;
  global.sb = async (m, t, data, q) => { patches.push([q, data.archivo_url]); return [data]; };
  const bien = await D.guardarDocumento('f0', 'http://x/a.png', '2026-12-22');
  ok('actualiza todas las filas de la misma factura y solo esas', bien && JSON.stringify(patches) === JSON.stringify([['?id=eq.f0', 'http://x/a.png'], ['?id=eq.f1', 'http://x/a.png']]), patches);
  
  console.log(`\n${pass} pasados · ${fail} fallidos`);
  if (fail > 0) process.exit(1);
})();
