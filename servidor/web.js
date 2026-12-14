// Todo lo que va por HTTP (lo que no es la sincronización en vivo).
//
//   POST /entrar            usuario y clave -> sesión
//   POST /sesion, /salir    ponen y sacan la galleta que deja ver adjuntos y plugins
//   POST /clave             poner la clave del equipo (todos entran con la misma)
//   GET  /equipo            los nombres de quienes pueden entrar;  POST suma a alguien
//   POST /equipo/quitar     le saca el acceso;  GET /equipo/estado  si ya hay clave del equipo
//   POST /adjuntos          subir un archivo;  GET /adjuntos/<archivo>
//   GET  /historial/<nota>  versiones;  GET .../<momento>;  POST guarda una ahora
//   GET  /plugins           lista;  GET /plugins/<nombre>.js
//
// Todo menos /entrar e /info pide sesión. La galleta solo sirve para LEER
// adjuntos y plugins; lo que cambia algo exige la cabecera Authorization.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { pipeline } from 'node:stream';
import { setTimeout as esperar } from 'node:timers/promises';
import { notaDe } from '../compartido/boveda.js';
import { ipDe, crearIntentos } from './limites.js';
import { Rechazo } from './rechazo.js';

const PATRON_PLUGIN = /^[a-z0-9_-]{1,60}\.js$/i;
const TEXTO = 'text/plain; charset=utf-8';

const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};

const CABECERAS = {
  'Content-Security-Policy':
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https: data:; " +
    "connect-src 'self' ws: wss:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-cache',
};

// La app se carga en memoria al arrancar: así esos pedidos no tocan el disco.
function cargarApp(publico) {
  const estaticos = new Map();
  for (const nombre of fs.existsSync(publico) ? fs.readdirSync(publico, { recursive: true }) : []) {
    const tipo = TIPOS[path.extname(nombre)];
    if (!tipo) continue;
    const cuerpo = fs.readFileSync(path.join(publico, nombre));
    // Comprimido pesa un tercio; las fuentes e imágenes ya vienen comprimidas.
    const gzip = /\.(woff2|png)$/.test(nombre) ? null : zlib.gzipSync(cuerpo);
    estaticos.set(`/${nombre.split(path.sep).join('/')}`, { tipo, cuerpo, gzip });
  }
  estaticos.set('/', estaticos.get('/index.html'));
  return estaticos;
}

function responder(response, codigo, tipo, cuerpo, extra = {}) {
  response.writeHead(codigo, { ...CABECERAS, 'Content-Type': tipo, ...extra });
  response.end(cuerpo);
}

const responderJson = (response, codigo, datos, extra) =>
  responder(response, codigo, 'application/json; charset=utf-8', JSON.stringify(datos), {
    'Cache-Control': 'no-store',
    ...extra,
  });

const responderVacio = (response, extra) => {
  response.writeHead(204, { ...CABECERAS, 'Cache-Control': 'no-store', ...extra });
  response.end();
};

async function leerCuerpo(request, maximo = 2048) {
  const reloj = setTimeout(() => request.destroy(), 15_000);
  try {
    const partes = [];
    let largo = 0;
    for await (const parte of request) {
      largo += parte.length;
      if (largo > maximo) throw new Rechazo(413, 'Pedido demasiado grande.');
      partes.push(parte);
    }
    const datos = JSON.parse(Buffer.concat(partes).toString('utf8'));
    return datos && typeof datos === 'object' ? datos : {};
  } finally {
    clearTimeout(reloj);
  }
}

export function crearWeb({ publico, id, cuentas, adjuntos, historial, carpetaPlugins, documento, proxy }) {
  const estaticos = cargarApp(publico);
  const intentos = crearIntentos();
  let verificando = 0;
  let subiendo = 0;

  const galleta = `colmena_${id}`;
  const ponerGalleta = (request, valor, segundos) => {
    const segura = request.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
    const dura = segundos === undefined ? '' : `; Max-Age=${segundos}`;
    return { 'Set-Cookie': `${galleta}=${valor}; HttpOnly; SameSite=Strict${segura}${dura}` };
  };
  const leerGalleta = (request) =>
    request.headers.cookie?.split(';').map((c) => c.trim())
      .find((c) => c.startsWith(`${galleta}=`))?.slice(galleta.length + 1);
  const portador = (request) => /^Bearer (\S+)$/.exec(request.headers.authorization ?? '')?.[1];

  // Donde se prueba una clave va el freno de intentos.
  async function conFreno(request, response, [codigo, mensaje], probar) {
    const ip = ipDe(request, proxy);
    const espera = intentos.tomar(ip);
    if (espera) {
      const minutos = Math.ceil(espera / 60);
      return responderJson(response, 429,
        { error: `Demasiados intentos. Probá de nuevo en ${minutos} ${minutos === 1 ? 'minuto' : 'minutos'}.` },
        { 'Retry-After': String(espera) });
    }
    if (verificando >= 8) {
      intentos.devolver(ip);
      return responderJson(response, 503, { error: 'El servidor está ocupado. Probá en unos segundos.' });
    }
    verificando++;
    let resultado;
    try {
      resultado = await probar();
    } catch (error) {
      intentos.devolver(ip);
      throw error;
    } finally {
      verificando--;
    }
    if (!resultado) {
      console.warn(`Clave incorrecta desde ${ip}`);
      await esperar(500);
      return responderJson(response, codigo, { error: mensaje });
    }
    intentos.devolver(ip);
    responderJson(response, 200, resultado);
  }

  function enviarAdjunto(request, response, nombre) {
    const adjunto = adjuntos.abrir(nombre);
    if (!adjunto) throw new Rechazo(404, 'No existe');
    // El archivo no cambia nunca, pero el navegador pregunta cada vez: así, al
    // salir o perder el acceso, la copia guardada deja de mostrarse.
    const guarda = { ETag: `"${nombre}"`, 'Cache-Control': 'private, no-cache' };
    if (request.headers['if-none-match'] === guarda.ETag) {
      response.writeHead(304, guarda);
      return response.end();
    }
    response.writeHead(200, {
      ...guarda,
      'Content-Type': adjunto.tipo,
      'Content-Length': adjunto.largo,
      'X-Content-Type-Options': 'nosniff',
      // Lo subió una persona: nunca se ejecuta como parte de la app.
      'Content-Security-Policy': "default-src 'none'; sandbox",
      ...(!adjunto.imagen && { 'Content-Disposition': `attachment; filename="${nombre.slice(13)}"` }),
    });
    if (request.method === 'HEAD') return response.end();
    pipeline(fs.createReadStream(adjunto.ruta), response, () => {});
  }

  async function api(request, response, ruta, consulta) {
    const metodo = request.method;
    const lee = metodo === 'GET' || metodo === 'HEAD';

    if (ruta === '/info' && lee) return responderJson(response, 200, { id, maximoAdjunto: adjuntos.maximo });
    if (ruta === '/entrar' && metodo === 'POST') {
      const { usuario, clave } = await leerCuerpo(request);
      if (typeof usuario !== 'string' || typeof clave !== 'string') throw new Rechazo(400, 'Faltan datos.');
      return conFreno(request, response, [401, 'El nombre o la clave no son correctos.'],
        () => cuentas.ingresar(usuario, clave));
    }

    const esArchivo = /^\/(adjuntos|plugins)\//.test(ruta);
    const token = portador(request) ?? (esArchivo && lee ? leerGalleta(request) : undefined);
    const yo = cuentas.abrirSesion(token);
    if (!yo) throw new Rechazo(401, 'Tu sesión ya no vale. Entrá de nuevo.');

    if (ruta === '/sesion' && metodo === 'POST') {
      const { recordar } = await leerCuerpo(request);
      const segundos = recordar ? Math.max(0, Math.floor((yo.vence - Date.now()) / 1000)) : undefined;
      return responderVacio(response, ponerGalleta(request, token, segundos));
    }
    if (ruta === '/salir' && metodo === 'POST') return responderVacio(response, ponerGalleta(request, '', 0));

    // Cualquiera que ya entró puede cambiar la clave del equipo, sumar gente y quitarla.
    // Cambiar la clave cierra las sesiones de todos menos la de quien la cambia.
    if (ruta === '/clave' && metodo === 'POST') {
      const { nueva } = await leerCuerpo(request);
      if (typeof nueva !== 'string') throw new Rechazo(400, 'Faltan datos.');
      const { sesion } = await cuentas.ponerClaveDelEquipo(nueva, yo.usuario);
      console.log(`${yo.usuario} cambió la clave del equipo`);
      return responderJson(response, 200, sesion);
    }

    if (ruta === '/equipo' && lee) return responderJson(response, 200, cuentas.lista());
    if (ruta === '/equipo/estado' && lee) {
      return responderJson(response, 200, { claveDelEquipo: cuentas.hayClaveDelEquipo() });
    }
    if (ruta === '/equipo' && metodo === 'POST') {
      const { nombre } = await leerCuerpo(request);
      if (typeof nombre !== 'string') throw new Rechazo(400, 'Faltan datos.');
      const suma = await cuentas.agregar(nombre, yo.usuario);
      console.log(`${yo.usuario} sumó a ${suma.nombre}`);
      return responderJson(response, 200, cuentas.lista());
    }
    if (ruta === '/equipo/quitar' && metodo === 'POST') {
      const { nombre } = await leerCuerpo(request);
      if (typeof nombre !== 'string') throw new Rechazo(400, 'Faltan datos.');
      const quitada = cuentas.quitar(nombre, yo.usuario);
      console.log(`${yo.usuario} quitó a ${quitada}`);
      return responderJson(response, 200, cuentas.lista());
    }

    if (ruta === '/adjuntos' && metodo === 'POST') {
      if (Number(request.headers['content-length']) > adjuntos.maximo) {
        throw new Rechazo(413, `El archivo pesa más de ${adjuntos.maximo / 1024 / 1024} MB.`);
      }
      if (subiendo >= 4) throw new Rechazo(503, 'Hay muchas subidas a la vez. Probá en un momento.');
      subiendo++;
      try {
        const archivo = await adjuntos.guardar(request, consulta.get('nombre') ?? 'archivo');
        return responderJson(response, 200, { archivo });
      } finally {
        subiendo--;
      }
    }
    if (ruta.startsWith('/adjuntos/') && lee) return enviarAdjunto(request, response, ruta.slice(10));

    const version = /^\/historial\/([a-f0-9]{20})(?:\/(\d{1,15}))?$/.exec(ruta);
    if (version) {
      const [, nota, momento] = version;
      if (lee && !momento) return responderJson(response, 200, historial.lista(nota));
      if (lee) {
        const texto = historial.leer(nota, Number(momento));
        if (texto === null) throw new Rechazo(404, 'Esa versión ya no está.');
        return responderJson(response, 200, { texto });
      }
      if (metodo === 'POST' && !momento) {
        const actual = notaDe(documento(), nota);
        if (!actual) throw new Rechazo(404, 'La nota no existe.');
        historial.guardarAhora(nota, actual.get('texto').toString());
        return responderVacio(response);
      }
    }

    if (ruta === '/plugins' && lee) {
      const nombres = fs.readdirSync(carpetaPlugins).filter((n) => PATRON_PLUGIN.test(n)).sort();
      return responderJson(response, 200, nombres);
    }
    const plugin = ruta.startsWith('/plugins/') && lee ? ruta.slice(9) : '';
    if (PATRON_PLUGIN.test(plugin)) {
      const archivo = path.join(carpetaPlugins, plugin);
      if (!fs.existsSync(archivo)) throw new Rechazo(404, 'No existe');
      return responder(response, 200, TIPOS['.js'], fs.readFileSync(archivo), { 'Cache-Control': 'no-store' });
    }

    throw new Rechazo(404, 'No existe');
  }

  return function atender(request, response) {
    // Si ya se contestó y siguen mandando datos, se corta. El socket se guarda
    // ahora: más tarde el pedido puede haberlo soltado.
    const { socket } = request;
    response.once('finish', () => {
      if (!request.complete) setTimeout(() => { if (!request.complete) socket.destroy(); }, 2000).unref();
    });

    let ruta, consulta;
    try {
      const url = new URL(request.url, 'http://local');
      ruta = decodeURIComponent(url.pathname);
      consulta = url.searchParams;
    } catch {
      return responder(response, 400, TEXTO, 'Dirección inválida');
    }

    if (/^\/(info|entrar|sesion|salir|clave|equipo|adjuntos|historial|plugins)(\/|$)/.test(ruta)) {
      api(request, response, ruta, consulta).catch((error) => {
        const esperado = error instanceof Rechazo || error instanceof SyntaxError;
        if (!esperado && !request.destroyed) console.error(`${request.method} ${ruta}:`, error.message);
        if (response.headersSent || response.destroyed) return;
        const codigo = error instanceof Rechazo ? error.codigo : error instanceof SyntaxError ? 400 : 500;
        const mensaje = error instanceof Rechazo ? error.message : 'No se pudo completar el pedido.';
        responderJson(response, codigo, { error: mensaje }, { Connection: 'close' });
      });
      return;
    }

    const estatico = estaticos.get(ruta);
    if (!estatico) return responder(response, 404, TEXTO, 'No existe');
    if (estatico.gzip && /\bgzip\b/.test(request.headers['accept-encoding'] ?? '')) {
      return responder(response, 200, estatico.tipo, estatico.gzip, { 'Content-Encoding': 'gzip' });
    }
    responder(response, 200, estatico.tipo, estatico.cuerpo);
  };
}
