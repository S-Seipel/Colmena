// Una cuenta por persona.
//   datos/usuarios.json  nombre + clave cifrada (scrypt). Las claves no se guardan.
//   datos/secreto.txt    con qué se firman las sesiones
//
// La sesión es un texto firmado que incluye la clave cifrada del usuario en la
// firma: al quitar a alguien o cambiarle la clave, sus sesiones dejan de valer.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { leerSiExiste, escribirSeguro, leerOCrear, claveAleatoria } from './archivos.js';
import { Rechazo } from './rechazo.js';

const scrypt = promisify(crypto.scrypt);
const DIAS_DE_SESION = 30;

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
  const secreto = leerOCrear(path.join(datos, 'secreto.txt'), () => crypto.randomBytes(32).toString('hex'));

  // Se lee cada vez: así las altas y bajas valen sin reiniciar el servidor.
  const leer = () => JSON.parse(leerSiExiste(archivo)?.toString() ?? '[]');
  const guardar = (usuarios) => escribirSeguro(archivo, `${JSON.stringify(usuarios, null, 2)}\n`);
  const buscar = (nombre, usuarios = leer()) => {
    const buscado = String(nombre).normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
    return usuarios.find((u) => u.nombre.toLowerCase() === buscado);
  };
  const cifrar = async (clave, sal) => (await scrypt(clave, sal, 32)).toString('hex');
  const firma = (cuerpo, usuario) =>
    crypto.createHmac('sha256', secreto).update(`${cuerpo}.${usuario.hash}`).digest('base64url');

  async function datosDeClave(clave = claveAleatoria()) {
    const sal = crypto.randomBytes(16).toString('hex');
    return { clave, sal, hash: await cifrar(clave, sal) };
  }

  function abrirPara(usuario) {
    const vence = Date.now() + DIAS_DE_SESION * 86_400_000;
    const cuerpo = Buffer.from(JSON.stringify([usuario.nombre, vence])).toString('base64url');
    return { nombre: usuario.nombre, sesion: `${cuerpo}.${firma(cuerpo, usuario)}` };
  }

  /** El usuario si la clave es la suya, o null. */
  async function comprobar(nombre, clave) {
    const usuario = buscar(nombre);
    // Si no existe se cifra igual, para no revelar por el tiempo qué nombres hay.
    const hash = await cifrar(clave, usuario?.sal ?? 'nadie');
    return usuario && iguales(hash, usuario.hash) ? usuario : null;
  }

  return {
    archivo,
    lista: () => leer().map((u) => u.nombre),

    async agregar(nombre) {
      const limpio = limpiarNombre(nombre);
      if (!limpio) throw new Error('El nombre puede tener letras, números, espacios, punto y guiones (hasta 30).');
      const { clave, sal, hash } = await datosDeClave();
      const usuarios = leer();
      if (buscar(limpio, usuarios)) throw new Error(`Ya existe "${limpio}".`);
      guardar([...usuarios, { nombre: limpio, sal, hash }]);
      return { nombre: limpio, clave };
    },

    async nuevaClave(nombre) {
      const { clave, sal, hash } = await datosDeClave();
      const usuarios = leer();
      const usuario = buscar(nombre, usuarios);
      if (!usuario) throw new Error(`No existe "${nombre}".`);
      Object.assign(usuario, { sal, hash });
      guardar(usuarios);
      return { nombre: usuario.nombre, clave };
    },

    quitar(nombre) {
      const usuarios = leer();
      const usuario = buscar(nombre, usuarios);
      if (!usuario) throw new Error(`No existe "${nombre}".`);
      guardar(usuarios.filter((u) => u !== usuario));
      return usuario.nombre;
    },

    /** Comprueba usuario y clave. Devuelve { nombre, sesion } o null. */
    async ingresar(nombre, clave) {
      const usuario = await comprobar(nombre, clave);
      return usuario && abrirPara(usuario);
    },

    /** Cada uno elige su clave. Devuelve una sesión nueva, o null si la actual está mal. */
    async cambiarClave(nombre, actual, nueva) {
      const elegida = String(nueva).trim(); // al entrar también se recortan los espacios
      if (elegida.length < 10 || elegida.length > 100) {
        throw new Rechazo(400, 'La clave nueva tiene que tener entre 10 y 100 caracteres.');
      }
      const antes = await comprobar(nombre, String(actual).trim());
      if (!antes) return null;
      const { sal, hash } = await datosDeClave(elegida);
      const usuarios = leer();
      const usuario = buscar(nombre, usuarios);
      if (usuario?.hash !== antes.hash) return null; // la cambiaron mientras tanto
      Object.assign(usuario, { sal, hash });
      guardar(usuarios);
      return abrirPara(usuario);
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
        return { usuario: usuario.nombre, sello: usuario.hash, vence };
      } catch {
        return null;
      }
    },

    /** ¿Quien ya está conectado sigue teniendo acceso? */
    vigente: ({ usuario, sello, vence }) => vence > Date.now() && buscar(usuario)?.hash === sello,
  };
}
