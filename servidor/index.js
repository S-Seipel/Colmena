import fs from 'node:fs';
import net from 'node:net';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { Server } from '@hocuspocus/server';
import * as Y from 'yjs';
import { NOMBRE_DOC } from '../compartido/boveda.js';
import { abrirAlmacen } from './almacen.js';
import { abrirCuentas } from './cuentas.js';
import { abrirAdjuntos } from './adjuntos.js';
import { abrirHistorial } from './historial.js';
import { crearWeb } from './web.js';
import { ipDe, crearCupo } from './limites.js';

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const publico = path.join(raiz, 'publico');
const PUERTO = Number(process.env.PUERTO || process.env.PORT || 3000);
const DATOS = path.resolve(process.env.COLMENA_DATOS || path.join(raiz, 'datos'));
const DIRECCION = process.env.COLMENA_DIRECCION || '0.0.0.0';
const DETRAS_DE_PROXY = process.env.COLMENA_PROXY === '1';

// Antes de tocar los datos: si el puerto está ocupado, puede que Colmena ya esté
// abierta, y dos copias escribiendo la misma carpeta se pisan.
await new Promise((libre) => {
  const prueba = net.createServer();
  prueba.once('error', (error) => {
    console.error(
      error.code === 'EADDRINUSE'
        ? `El puerto ${PUERTO} está ocupado. ¿Colmena ya está abierta? Si no, usá otro con la variable PUERTO.`
        : error.message,
    );
    process.exit(1);
  });
  prueba.listen(PUERTO, DIRECCION, () => prueba.close(libre));
});

const megas = (variable, defecto) => Number(process.env[variable]) || defecto;
fs.mkdirSync(DATOS, { recursive: true });
const adjuntos = abrirAdjuntos(DATOS, {
  maximoMB: megas('COLMENA_MAX_ADJUNTO_MB', 20),
  totalMB: megas('COLMENA_MAX_ADJUNTOS_MB', 2048),
});
const historial = abrirHistorial(DATOS);
const almacen = abrirAlmacen(DATOS, { adjuntos, historial });
const cuentas = abrirCuentas(DATOS);
const carpetaPlugins = path.join(DATOS, 'plugins');
fs.mkdirSync(carpetaPlugins, { recursive: true });

const cupo = crearCupo();
// Quien todavía no mostró una sesión tiene un cupo mucho más chico y poco tiempo.
const sinSesion = crearCupo({ porIp: 10, total: 40 });
const esperandoSesion = new Map(); // id de conexión -> "ya entró"
let falloElDisco = false;

const atender = crearWeb({
  publico,
  id: almacen.id,
  cuentas,
  adjuntos,
  historial,
  carpetaPlugins,
  proxy: DETRAS_DE_PROXY,
  // La bóveda tal como está ahora, haya o no alguien conectado.
  documento: () => {
    const vivo = servidor.hocuspocus.documents.get(NOMBRE_DOC);
    if (vivo) return vivo;
    const copia = new Y.Doc();
    Y.applyUpdate(copia, almacen.leerEstado());
    return copia;
  },
});

// Escribe en disco y avisa a todos si no se puede (disco lleno, permisos).
function guardarEnDisco(document) {
  try {
    almacen.guardar(document);
  } catch (error) {
    console.error('NO PUDE GUARDAR LAS NOTAS EN EL DISCO:', error.message);
    falloElDisco = true;
    document.broadcastStateless('sin-disco');
    throw error;
  }
  if (!falloElDisco) return;
  falloElDisco = false;
  document.broadcastStateless('disco-ok');
}

const servidor = new Server({
  port: PUERTO,
  address: DIRECCION,
  quiet: true,
  debounce: 800,
  maxDebounce: 4000,

  // Topes para quien todavía no demostró tener sesión.
  authenticationTimeout: 10_000,
  maxPendingDocuments: 1,
  maxUnauthenticatedQueueSize: 512 * 1024,
  maxUnauthenticatedQueueMessages: 100,
  websocketOptions: { maxPayload: 4 * 1024 * 1024 },

  async onUpgrade({ request, socket }) {
    socket.on('error', () => {}); // un corte justo acá no debe tirar el servidor
    const ip = ipDe(request, DETRAS_DE_PROXY);
    const hayLugar = sinSesion.tomar(ip) && (cupo.tomar(ip) || (sinSesion.soltar(ip), false));
    if (!hayLugar) {
      socket.destroy();
      throw null;
    }
    const id = crypto.randomUUID();
    request.headers['x-colmena-conexion'] = id; // pisa lo que mande el navegador
    const reloj = setTimeout(() => socket.destroy(), 15_000);
    const entro = () => {
      if (!esperandoSesion.delete(id)) return;
      clearTimeout(reloj);
      sinSesion.soltar(ip);
    };
    esperandoSesion.set(id, entro);
    socket.once('close', () => {
      entro();
      cupo.soltar(ip);
    });
  },
  async onRequest({ request, response }) {
    try {
      atender(request, response);
    } catch (error) {
      console.error('Pedido que no pude atender:', error.message);
      response.destroy();
    }
    throw null; // así Hocuspocus no agrega su propia respuesta
  },
  async onAuthenticate({ token, documentName, requestHeaders }) {
    const sesion = documentName === NOMBRE_DOC ? cuentas.abrirSesion(token) : null;
    if (!sesion) throw new Error('Sesión inválida');
    esperandoSesion.get(requestHeaders.get('x-colmena-conexion'))?.();
    return sesion; // queda como "context" de la conexión
  },
  // Lo que ven los demás de cada uno: el nombre sale de la cuenta y el color
  // solo puede ser un color (termina dentro de un style).
  async beforeHandleAwareness({ states, context }) {
    for (const estado of states.values()) {
      if (estado?.user == null) continue;
      const pedido = estado.user.color;
      const color = typeof pedido === 'string' && /^#[0-9a-f]{6}$/i.test(pedido) ? pedido : '#475569';
      estado.user = { name: context?.usuario ?? '?', color, colorLight: `${color}33` };
    }
  },
  async onLoadDocument({ document }) {
    Y.applyUpdate(document, almacen.leerEstado());
    historial.observar(document);
  },
  async onStoreDocument({ document }) {
    guardarEnDisco(document);
  },
  async connected({ connection }) {
    if (falloElDisco) connection.sendStateless('sin-disco');
  },
  // El navegador lo pide antes de borrar su copia, al salir.
  async onStateless({ payload, document, connection }) {
    if (payload !== 'guardar') return;
    try {
      guardarEnDisco(document);
    } catch {
      return; // ya se avisó
    }
    connection.sendStateless('guardado');
  },
});

servidor.httpServer.headersTimeout = 10_000;
servidor.httpServer.requestTimeout = 5 * 60_000; // subir un adjunto con mala conexión tarda

// Al quitar a alguien (o cambiar la clave del equipo) se lo desconecta en el momento;
// las sesiones que vencen, en menos de un minuto.
function cortarSinAcceso() {
  for (const documento of servidor.hocuspocus.documents.values()) {
    for (const conexion of documento.getConnections()) {
      if (cuentas.vigente(conexion.context)) continue;
      conexion.readOnly = true;
      conexion.webSocket.close(4403, 'Sin acceso');
    }
  }
}
fs.watchFile(cuentas.archivo, { interval: 1000 }, cortarSinAcceso);
fs.watchFile(cuentas.archivoClave, { interval: 1000 }, cortarSinAcceso);
setInterval(cortarSinAcceso, 60_000).unref();

// Si falló una escritura, se reintenta aunque nadie esté escribiendo.
setInterval(() => {
  const documento = falloElDisco && servidor.hocuspocus.documents.get(NOMBRE_DOC);
  if (!documento) return;
  try { guardarEnDisco(documento); } catch { /* sigue fallando */ }
}, 15_000).unref();

await servidor.listen();

// La app de escritorio lo lanza con esto: cuando ella se cierra (o se cuelga), la
// entrada se corta y el servidor guarda todo antes de salir. En Windows las
// señales no sirven para pedir un apagado ordenado.
if (process.env.COLMENA_APAGAR_AL_CERRAR_ENTRADA === '1') {
  process.stdin.on('end', async () => {
    try {
      await servidor.destroy();
    } finally {
      process.exit(0);
    }
  });
  process.stdin.resume();
}

const enRed = Object.values(os.networkInterfaces())
  .flat()
  .filter((i) => i.family === 'IPv4' && !i.internal)
  .map((i) => `http://${i.address}:${PUERTO}`);

console.log(`
Colmena está andando.
${DETRAS_DE_PROXY ? '' : `
  En esta PC:          http://localhost:${PUERTO}
  Desde tu misma red:  ${enRed.join('\n                       ') || '(sin red)'}
`}
  Notas en .md:        ${almacen.carpetaNotas}${almacen.importadas ? `\n  Notas importadas:    ${almacen.importadas}` : ''}
  Cuentas:             ${cuentas.lista().join(', ') || '(ninguna todavía)'}

Para apagarla: Ctrl+C
`);

// Primera vez: crear tu cuenta ahí mismo.
if (!cuentas.lista().length) {
  const comando = 'npm run usuario -- agregar TuNombre';
  if (process.stdin.isTTY && process.stdout.isTTY) {
    const consola = readline.createInterface({ input: process.stdin, output: process.stdout });
    consola.on('SIGINT', () => process.kill(process.pid, 'SIGINT'));
    try {
      const { nombre, clave } = await cuentas.agregar(await consola.question('¿Cómo te llamás? Creo tu cuenta: '));
      console.log(`\n  Usuario: ${nombre}\n  Clave:   ${clave}\n\nEs la clave de todo el equipo: anotala, no se puede volver a ver. Cada compañero entra con su nombre y esa misma clave.\nPara sumarlos, en otra terminal:\n  npm run usuario -- agregar SuNombre\n`);
    } catch (error) {
      console.log(`${error.message}\nProbá en otra terminal: ${comando}`);
    }
    consola.close();
  } else {
    console.log(`Todavía no hay cuentas. Creá la primera con:\n  ${comando}\n`);
  }
}
