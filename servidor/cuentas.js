// Las cuentas del equipo: una por persona, y una sola clave para todos.
//   datos/usuarios.json      quiénes pueden entrar: el nombre, desde cuándo y quién los sumó
//   datos/clave-equipo.json  la clave de todos, cifrada (scrypt). No se guarda en claro
//   datos/secreto.txt        con qué se firman las sesiones
//
// Se entra con el nombre y la clave del equipo. Las versiones anteriores tenían una clave por
// persona (sal y hash dentro de usuarios.json): esas cuentas siguen entrando con la suya hasta
// que alguien pone la clave del equipo; ahí pasan a entrar todos con la misma.
//
// La sesión es un texto firmado que incluye un "sello" de la cuenta: al quitar a alguien o
// cambiar la clave del equipo, las sesiones que ya estaban dejan de valer.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { leerSiExiste, escribirSeguro, leerOCrear, claveAleatoria } from './archivos.js';
import { Rechazo } from './rechazo.js';

const scrypt = promisify(crypto.scrypt);
const DIAS_DE_SESION = 30;
const MAXIMO_DE_CUENTAS = 200;

export function limpiarNombre(nombre) {
  const limpio = String(nombre ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
  return /^[\p{L}\p{N} ._-]{1,30}$/u.test(limpio) ? limpio : null;
}

const iguales = (a, b) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

export function abrirCuentas(datos) {
  fs.mkdirSync(datos, { recursive: true });
  const archivo = path.join(datos, 'usuarios.json');
  const archivoClave = path.join(datos, 'clave-equipo.json');
  const secreto = leerOCrear(path.join(datos, 'secreto.txt'), () => crypto.randomBytes(32).toString('hex'));

  // Se lee cada vez: así las altas, las bajas y la clave nueva valen sin reiniciar el servidor.
  const leer = () => JSON.parse(leerSiExiste(archivo)?.toString() ?? '[]');
  const guardar = (usuarios) => escribirSeguro(archivo, `${JSON.stringify(usuarios, null, 2)}\n`);
  const leerClave = () => {
    const texto = leerSiExiste(archivoClave)?.toString();
    return texto ? JSON.parse(texto) : null;
  };
  const buscar = (nombre, usuarios = leer()) => {
    const buscado = String(nombre).normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
    return usuarios.find((u) => u.nombre.toLowerCase() === buscado);
  };
  const cifrar = async (clave, sal) => (await scrypt(clave, sal, 32)).toString('hex');
  const nuevoSello = () => crypto.randomBytes(8).toString('hex');

  // Si cambia, las sesiones de esa cuenta dejan de valer: pasa al quitarla y al cambiar la clave del equipo.
  const sello = (usuario) =>
    crypto.createHash('sha256').update(`${usuario.sello ?? usuario.hash ?? ''}|${leerClave()?.hash ?? ''}`).digest('hex');
  const firma = (cuerpo, usuario) =>
    crypto.createHmac('sha256', secreto).update(`${cuerpo}.${sello(usuario)}`).digest('base64url');

  async function datosDeClave(clave = claveAleatoria()) {
    const sal = crypto.randomBytes(16).toString('hex');
    return { clave, sal, hash: await cifrar(clave, sal) };
  }

  function abrirPara(usuario) {
    const vence = Date.now() + DIAS_DE_SESION * 86_400_000;
    const cuerpo = Buffer.from(JSON.stringify([usuario.nombre, vence])).toString('base64url');
    return { nombre: usuario.nombre, sesion: `${cuerpo}.${firma(cuerpo, usuario)}` };
  }

  /** El usuario si la clave es la que corresponde (la del equipo, o la suya si todavía no hay), o null. */
  async function comprobar(nombre, clave) {
    const usuario = buscar(nombre);
    const esperada = leerClave() ?? (usuario?.hash ? usuario : null);
    // Si no existe se cifra igual, para no revelar por el tiempo qué nombres hay.
    const hash = await cifrar(clave, esperada?.sal ?? 'nadie');
    return usuario && esperada && iguales(hash, esperada.hash) ? usuario : null;
  }

  async function guardarClaveDelEquipo(clave) {
    const { sal, hash } = await datosDeClave(clave);
    escribirSeguro(archivoClave, `${JSON.stringify({ sal, hash })}\n`);
  }

  return {
    archivo,
    archivoClave,
    lista: () => leer().map((u) => u.nombre),
    hayClaveDelEquipo: () => Boolean(leerClave()),

    /**
     * Suma a una persona: desde ese momento entra con su nombre y la clave del equipo.
     * Solo en un servidor sin cuentas todavía, la primera suma también inventa esa clave y la devuelve.
     */
    async agregar(nombre, sumadaPor) {
      const limpio = limpiarNombre(nombre);
      if (!limpio) throw new Rechazo(400, 'El nombre puede tener letras, números, espacios, punto y guiones (hasta 30).');
      const primera = !leerClave() && leer().length === 0 ? await datosDeClave() : null;
      const usuarios = leer();
      if (buscar(limpio, usuarios)) throw new Rechazo(400, `Ya existe "${limpio}".`);
      if (usuarios.length >= MAXIMO_DE_CUENTAS) throw new Rechazo(400, `Ya hay ${MAXIMO_DE_CUENTAS} personas: es el máximo.`);
      if (!primera && !leerClave()) throw new Rechazo(400, 'Primero tiene que haber una clave del equipo.');
      if (primera) escribirSeguro(archivoClave, `${JSON.stringify({ sal: primera.sal, hash: primera.hash })}\n`);
      guardar([
        ...usuarios,
        { nombre: limpio, sello: nuevoSello(), desde: new Date().toISOString().slice(0, 10), ...(sumadaPor && { sumadaPor }) },
      ]);
      return primera ? { nombre: limpio, clave: primera.clave } : { nombre: limpio };
    },

    /**
     * Pone la clave del equipo (si no se da una, inventa una) y cierra todas las sesiones.
     * Si dice quién la cambia, le devuelve una sesión nueva para que no se quede afuera.
     */
    async ponerClaveDelEquipo(clave, quien) {
      const elegida = clave === undefined ? claveAleatoria() : String(clave).trim();
      if (elegida.length < 10 || elegida.length > 100) {
        throw new Rechazo(400, 'La clave tiene que tener entre 10 y 100 caracteres.');
      }
      await guardarClaveDelEquipo(elegida);
      // Las cuentas de antes tenían clave propia: desde ahora entran con la del equipo.
      const usuarios = leer();
      if (usuarios.some((u) => u.hash)) {
        guardar(usuarios.map(({ sal, hash, ...resto }) => ({ ...resto, sello: resto.sello ?? nuevoSello() })));
      }
      const yo = quien && buscar(quien);
      return { clave: elegida, ...(yo && { sesion: abrirPara(yo) }) };
    },

    /** Le saca el acceso. `quien` es quien lo pide: nadie se quita a sí mismo (para eso está Salir). */
    quitar(nombre, quien) {
      const usuarios = leer();
      const usuario = buscar(nombre, usuarios);
      if (!usuario) throw new Rechazo(404, `No existe "${nombre}".`);
      if (quien && buscar(quien, usuarios) === usuario) {
        throw new Rechazo(400, 'No podés quitarte a vos mismo. Para irte, usá Salir.');
      }
      guardar(usuarios.filter((u) => u !== usuario));
      return usuario.nombre;
    },

    /** Comprueba nombre y clave. Devuelve { nombre, sesion } o null. */
    async ingresar(nombre, clave) {
      const usuario = await comprobar(nombre, clave);
      return usuario && abrirPara(usuario);
    },

    /** Valida una sesión. Devuelve { usuario, sello, vence } o null. */
    abrirSesion(sesion) {
      // Las de verdad miden ~150: no gastar memoria leyendo textos enormes.
      if (typeof sesion !== 'string' || sesion.length > 500) return null;
      try {
        const [cuerpo, firmada] = sesion.split('.');
        const [nombre, vence] = JSON.parse(Buffer.from(cuerpo, 'base64url').toString());
        const usuario = buscar(nombre);
        if (!usuario || !(vence > Date.now()) || !iguales(firmada, firma(cuerpo, usuario))) return null;
        return { usuario: usuario.nombre, sello: sello(usuario), vence };
      } catch {
        return null;
      }
    },

    /** ¿Quien ya está conectado sigue teniendo acceso? */
    vigente: ({ usuario, sello: suyo, vence }) => {
      const cuenta = vence > Date.now() && buscar(usuario);
      return Boolean(cuenta) && sello(cuenta) === suyo;
    },
  };
}
