import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import vm from 'node:vm';
import {
  aplicarAspecto,
  ALTO_DE_RESPALDO,
  cssDeRespaldo,
  opcionesDeVentana,
  scriptDeMarcas,
  SEMAFOROS,
  versionMayor,
} from '../fuente/aspecto-mac.js';

test('el número de versión de macOS', () => {
  assert.equal(versionMayor('26.1.0'), 26);
  assert.equal(versionMayor('15.7'), 15);
  assert.equal(versionMayor('14'), 14);
  for (const raro of [undefined, null, '', 'macOS', NaN]) assert.equal(versionMayor(raro), 0, String(raro));
});

test('la ventana es de vidrio, sin barra de título y con los botones adentro de la barra', () => {
  const opciones = opcionesDeVentana();
  assert.equal(opciones.titleBarStyle, 'hidden');
  assert.deepEqual(opciones.trafficLightPosition, SEMAFOROS);
  assert.equal(opciones.vibrancy, 'sidebar');
  assert.equal(opciones.visualEffectState, 'active', 'sin esto el vidrio se apaga al perder el foco');
  // Si el fondo no es transparente, el material no se ve.
  assert.equal(opciones.backgroundColor, '#00000000');
});

/** Corre el script de marcas contra una página falsa y devuelve lo que hizo. */
function correrMarcas({ version, pantallaCompleta = false, conMeta = true }) {
  const dataset = {};
  const documento = {
    documentElement: { dataset },
    querySelector: (selector) => (conMeta && selector === 'meta[name="colmena-escritorio"]' ? {} : null),
  };
  const soportada = vm.runInNewContext(scriptDeMarcas({ version, pantallaCompleta }), { document: documento });
  return { dataset, soportada };
}

test('las marcas de la página: Mac, macOS nuevo y pantalla completa', () => {
  const nueva = correrMarcas({ version: '26.0.1', pantallaCompleta: true });
  assert.deepEqual(nueva.dataset, { escritorio: 'mac', macNueva: 'si', pantallaCompleta: 'si' });
  assert.equal(nueva.soportada, true);

  const vieja = correrMarcas({ version: '15.2' });
  assert.deepEqual(vieja.dataset, { escritorio: 'mac' });

  // Una web de otra versión, que no avisa que sabe dibujarse así
  assert.equal(correrMarcas({ version: '26.0', conMeta: false }).soportada, false);
});

test('al salir de la pantalla completa se saca la marca', () => {
  const dataset = { escritorio: 'mac', pantallaCompleta: 'si', macNueva: 'si' };
  const documento = { documentElement: { dataset }, querySelector: () => ({}) };
  vm.runInNewContext(scriptDeMarcas({ version: '26.0', pantallaCompleta: false }), { document: documento });
  assert.equal(dataset.pantallaCompleta, undefined);
  assert.equal(dataset.macNueva, 'si');
});

test('el respaldo deja una barra arriba del color de la página', () => {
  const css = cssDeRespaldo('#f4f0e8');
  assert.match(css, new RegExp(`padding-top: ${ALTO_DE_RESPALDO}px`));
  assert.match(css, /-webkit-app-region: drag/);
  assert.match(css, /#f4f0e8/);
  assert.ok(ALTO_DE_RESPALDO >= SEMAFOROS.y + 14, 'los botones de la ventana tienen que caber en la barra');
});

function ventanaFalsa({ completa = false } = {}) {
  const ventana = new EventEmitter();
  const contenido = new EventEmitter();
  const llamadas = { js: [], css: [] };
  contenido.respuesta = true;
  contenido.executeJavaScript = async (codigo) => {
    llamadas.js.push(codigo);
    if (contenido.falla) throw new Error('página caída');
    return contenido.respuesta;
  };
  contenido.insertCSS = async (css) => { llamadas.css.push(css); };
  Object.assign(ventana, { webContents: contenido, completa, destruida: false });
  ventana.isFullScreen = () => ventana.completa;
  ventana.isDestroyed = () => ventana.destruida;
  return { ventana, contenido, llamadas };
}
const esperar = () => new Promise((resolver) => setImmediate(resolver));

test('cada página que carga se marca; solo una web vieja recibe el respaldo', async () => {
  const { ventana, contenido, llamadas } = ventanaFalsa();
  aplicarAspecto(ventana, { version: '26.0', fondo: () => '#21121f' });

  contenido.emit('dom-ready');
  await esperar();
  assert.equal(llamadas.js.length, 1);
  assert.equal(llamadas.css.length, 0, 'una web que sabe dibujarse así no necesita respaldo');

  contenido.respuesta = false; // ahora carga una web de otra versión
  contenido.emit('dom-ready');
  await esperar();
  assert.equal(llamadas.css.length, 1);
  assert.match(llamadas.css[0], /#21121f/);
});

test('la pantalla completa se avisa a la página sin repetir el respaldo', async () => {
  const { ventana, llamadas } = ventanaFalsa();
  aplicarAspecto(ventana, { version: '26.0', fondo: () => '#f4f0e8' });
  ventana.completa = true;
  ventana.emit('enter-full-screen');
  await esperar();
  ventana.completa = false;
  ventana.emit('leave-full-screen');
  await esperar();
  assert.equal(llamadas.js.length, 2);
  assert.match(llamadas.js[0], /pantallaCompleta = 'si'/);
  assert.match(llamadas.js[1], /delete raiz\.dataset\.pantallaCompleta/);
  assert.equal(llamadas.css.length, 0);
});

test('una página que no carga o una ventana cerrada no rompen nada', async () => {
  const { ventana, contenido, llamadas } = ventanaFalsa();
  aplicarAspecto(ventana, { version: '26.0', fondo: () => '#f4f0e8' });
  contenido.falla = true;
  contenido.emit('dom-ready');
  await esperar();
  assert.equal(llamadas.css.length, 0);

  contenido.falla = false;
  ventana.destruida = true;
  contenido.emit('dom-ready');
  ventana.emit('enter-full-screen');
  await esperar();
  assert.equal(llamadas.js.length, 1, 'con la ventana destruida no se toca la página');
});
