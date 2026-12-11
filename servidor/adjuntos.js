// Imágenes y archivos que se pegan en las notas: datos/adjuntos/
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { IMAGENES, PATRON_ADJUNTO, baseDe, extensionDe, esImagen } from '../compartido/adjuntos.js';
import { Rechazo } from './rechazo.js';

const MB = 1024 * 1024;

export function abrirAdjuntos(datos, { maximoMB = 20, totalMB = 2048 } = {}) {
  const carpeta = path.join(datos, 'adjuntos');
  fs.mkdirSync(carpeta, { recursive: true });
  const maximo = maximoMB * MB;
  const total = totalMB * MB;

  let usado = 0;
  for (const nombre of fs.readdirSync(carpeta)) {
    const ruta = path.join(carpeta, nombre);
    if (nombre.endsWith('.subiendo')) fs.rmSync(ruta, { force: true }); // quedó a medias
    else usado += fs.statSync(ruta).size;
  }

  const nombrar = (original) => {
    const extension = extensionDe(original);
    return `${crypto.randomBytes(6).toString('hex')}-${baseDe(original)}${extension ? `.${extension}` : ''}`;
  };

  return {
    maximo,

    /** Guarda lo que llega por "flujo" sin tenerlo entero en memoria. */
    async guardar(flujo, original) {
      const nombre = nombrar(original);
      const temporal = path.join(carpeta, `${nombre}.subiendo`);
      let largo = 0;
      const medir = new Transform({
        transform(parte, _, listo) {
          largo += parte.length;
          if (largo > maximo) return listo(new Rechazo(413, `El archivo pesa más de ${maximoMB} MB.`));
          if (usado + largo > total) return listo(new Rechazo(507, 'No queda lugar para más adjuntos en el servidor.'));
          listo(null, parte);
        },
      });
      try {
        await pipeline(flujo, medir, fs.createWriteStream(temporal, { flags: 'wx', mode: 0o600 }));
        if (!largo) throw new Rechazo(400, 'El archivo está vacío.');
        fs.renameSync(temporal, path.join(carpeta, nombre));
      } catch (error) {
        fs.rmSync(temporal, { force: true });
        throw error;
      }
      usado += largo;
      return nombre;
    },

    /** Para la importación: copia un archivo que ya está en el disco. */
    copiar(origen) {
      const nombre = nombrar(path.basename(origen));
      fs.copyFileSync(origen, path.join(carpeta, nombre));
      usado += fs.statSync(origen).size;
      return nombre;
    },

    abrir(nombre) {
      if (!PATRON_ADJUNTO.test(nombre)) return null;
      const ruta = path.join(carpeta, nombre);
      const info = fs.statSync(ruta, { throwIfNoEntry: false });
      if (!info?.isFile()) return null;
      const imagen = esImagen(nombre);
      return {
        ruta,
        imagen,
        largo: info.size,
        tipo: imagen ? IMAGENES[extensionDe(nombre)] : 'application/octet-stream',
      };
    },
  };
}
