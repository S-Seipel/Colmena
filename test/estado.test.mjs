// La capa de estado de la interfaz: se prueba sin navegador, con un documento de Yjs de verdad.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { effect, signal } from '@preact/signals';
import * as Y from 'yjs';
import { borrarNota, crearNota, renombrarNota } from '../compartido/boveda.js';
import { ANCHO_LATERAL, crearEstado, estable, limitarAncho } from '../cliente/estado.js';

const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

/** Una presencia mínima: lo que usa el estado de `proveedor.awareness`. */
function presenciaFalsa() {
  const escuchas = new Set();
  const estados = new Map();
  return {
    awareness: {
      on: (_, f) => escuchas.add(f),
      off: (_, f) => escuchas.delete(f),
      getStates: () => estados,
    },
    poner(cliente, valor) { estados.set(cliente, valor); for (const f of escuchas) f(); },
  };
}

function armar() {
  const doc = new Y.Doc();
  const estado = crearEstado();
  const presencia = presenciaFalsa();
  estado.conectar({ doc, proveedor: { awareness: presencia.awareness }, nombre: 'Ana' });
  return { doc, estado, presencia, cerrar: () => estado.desconectar() };
}

test('estable: mismo objeto mientras el contenido no cambia, y otro cuando cambia', () => {
  const fuente = signal({ n: 1, ruido: 'a' });
  const e = estable(() => ({ n: fuente.value.n }));
  const primero = e.value;
  fuente.value = { n: 1, ruido: 'b' };
  assert.equal(e.value, primero);
  fuente.value = { n: 2, ruido: 'b' };
  assert.notEqual(e.value, primero);
  assert.deepEqual(e.value, { n: 2 });
});

test('las notas se actualizan como mucho una vez cada 80 ms, aunque cambien muchas', async (t) => {
  const { doc, estado, cerrar } = armar();
  t.after(cerrar);
  let veces = 0;
  const parar = effect(() => { estado.notas.value; veces++; });
  t.after(parar);
  assert.deepEqual(estado.notas.value, []);
  const antes = veces;
  for (let i = 0; i < 20; i++) crearNota(doc, `Nota ${i}`, 'texto');
  await esperar(250);
  assert.equal(estado.notas.value.length, 20);
  assert.ok(veces - antes <= 2, `se redibujó ${veces - antes} veces`);
});

test('escribir en la nota abierta no avisa a quien solo mira su ruta ni a la lista de notas', async (t) => {
  const { doc, estado, cerrar } = armar();
  t.after(cerrar);
  const id = crearNota(doc, 'Ideas/Plan', 'hola');
  await esperar(150);
  estado.abierta.value = id;
  let rutas = 0;
  let listas = 0;
  let html = 0;
  t.after(effect(() => { estado.rutaAbierta.value; rutas++; }));
  t.after(effect(() => { estado.notas.value; listas++; }));
  t.after(effect(() => { estado.htmlAbierto.value; html++; }));
  const [r, l, h] = [rutas, listas, html];
  doc.getMap('notas').get(id).get('texto').insert(4, ' mundo');
  await esperar(250);
  assert.equal(rutas, r);
  assert.equal(listas, l);
  assert.equal(html, h + 1);
  assert.match(estado.htmlAbierto.value, /hola mundo/);
});

test('renombrar, borrar y restaurar se ven en la ruta, la lista y la papelera', async (t) => {
  const { doc, estado, cerrar } = armar();
  t.after(cerrar);
  const id = crearNota(doc, 'Plan');
  estado.abierta.value = id;
  await esperar(150);
  assert.equal(estado.rutaAbierta.value, 'Plan');
  renombrarNota(doc, id, 'Ideas/Plan');
  await esperar(150);
  assert.equal(estado.rutaAbierta.value, 'Ideas/Plan');
  assert.deepEqual(estado.notas.value, [{ id, ruta: 'Ideas/Plan' }]);
  borrarNota(doc, id);
  await esperar(150);
  assert.equal(estado.borradaAbierta.value, true);
  assert.deepEqual(estado.notas.value, []);
  assert.deepEqual(estado.papelera.value, [{ id, ruta: 'Ideas/Plan' }]);
});

test('las notas que enlazan a la abierta y el HTML con enlaces resueltos', async (t) => {
  const { doc, estado, cerrar } = armar();
  t.after(cerrar);
  const a = crearNota(doc, 'A', 'ver [[B]] y [[No existe]]');
  const b = crearNota(doc, 'B', 'fin');
  estado.abierta.value = b;
  await esperar(150);
  assert.deepEqual(estado.enlazanAbierta.value, [{ id: a, ruta: 'A' }]);
  estado.abierta.value = a;
  assert.match(estado.htmlAbierto.value, /class="enlace-nota" href="#" data-destino="B"/);
  assert.match(estado.htmlAbierto.value, /enlace-nota falta" href="#" data-destino="No existe"/);
});

test('el estado de la tarea abierta cambia solo cuando cambian sus datos', async (t) => {
  const { doc, estado, cerrar } = armar();
  t.after(cerrar);
  const id = crearNota(doc, 'T', '---\ntipo: tarea\nestado: por hacer\n---\n# T\n');
  estado.abierta.value = id;
  await esperar(150);
  const primera = estado.tareaAbierta.value;
  assert.equal(primera.estado, 'por hacer');
  doc.getMap('notas').get(id).get('texto').insert(doc.getMap('notas').get(id).get('texto').length, 'más texto');
  await esperar(150);
  assert.equal(estado.tareaAbierta.value, primera); // mismo objeto: no redibuja la barra
});

test('la bóveda (proyectos, servicios, tareas) y el resumen salen del documento', async (t) => {
  const { doc, estado, cerrar } = armar();
  t.after(cerrar);
  crearNota(doc, 'Clientes/Aurora/Torre/Ficha', '---\ntipo: proyecto\ncliente: Aurora\n---\n# Torre\n');
  crearNota(doc, 'Clientes/Aurora/Torre/Diseño/Logo', '---\ntipo: tarea\nestado: hecho\nservicio: Diseño\n---\n# Logo\n');
  await esperar(150);
  assert.equal(estado.boveda.value.proyectos.length, 1);
  assert.equal(estado.boveda.value.tareas.length, 1);
  assert.deepEqual([estado.resumen.value[0].nombre, estado.resumen.value[0].hechas, estado.resumen.value[0].total], ['Torre', 1, 1]);
});

test('la presencia lista a los otros y no a uno mismo', (t) => {
  const { doc, estado, presencia, cerrar } = armar();
  t.after(cerrar);
  presencia.poner(doc.clientID, { user: { name: 'Ana', color: '#c2410c' }, nota: 'x' });
  presencia.poner(doc.clientID + 1, { user: { name: 'Beto', color: '#0f766e' }, nota: 'y' });
  presencia.poner(doc.clientID + 2, { cursor: null }); // sin usuario: se ignora
  assert.deepEqual(estado.presentes.value, [{ user: { name: 'Beto', color: '#0f766e' }, nota: 'y' }]);
});

test('alternar carpetas y avisos', async (t) => {
  const { estado, cerrar } = armar();
  t.after(cerrar);
  estado.alternarCarpeta('Ideas', false);
  assert.ok(estado.cerradas.value.has('Ideas'));
  estado.alternarCarpeta('Ideas', true);
  assert.ok(!estado.cerradas.value.has('Ideas'));
  estado.avisar('Hola');
  assert.deepEqual(estado.avisos.value.map((a) => a.texto), ['Hola']);
});

test('el ancho de la barra lateral se mantiene entre el mínimo y el máximo', () => {
  assert.equal(limitarAncho(300), 300);
  assert.equal(limitarAncho(300.4), 300);
  assert.equal(limitarAncho(10), ANCHO_LATERAL.min);
  assert.equal(limitarAncho(5000), ANCHO_LATERAL.max);
  // Lo que no es un número (o no hay nada guardado) vuelve al ancho de siempre.
  for (const raro of [null, undefined, '', 'ancho', NaN, 0, -20, Infinity]) assert.equal(limitarAncho(raro), ANCHO_LATERAL.defecto, String(raro));
  assert.equal(limitarAncho('340'), 340);
  const { estado, cerrar } = armar();
  assert.equal(estado.anchoLateral.value, ANCHO_LATERAL.defecto);
  assert.equal(estado.lateralPlegado.value, false);
  cerrar();
});
