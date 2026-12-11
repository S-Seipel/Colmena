// Baja el instalador de una versión nueva y lo deja puesto, en Mac y en Windows.
// No usa nada de Electron: lo que toca el sistema (comandos, procesos) entra como parámetro, para poder probarlo.
import { execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const ejecutarReal = promisify(execFile);
const borrar = (ruta) => fs.promises.rm(ruta, { force: true, recursive: true }).catch(() => {});

// ---------------------------------------------------------------- qué sistema puede actualizarse solo

/** "/Applications/Colmena.app/Contents/MacOS/Colmena" -> "/Applications/Colmena.app" */
export function rutaDeLaAppMac(rutaEjecutable) {
  const marca = '.app/Contents/MacOS/';
  const lugar = String(rutaEjecutable ?? '').lastIndexOf(marca);
  return lugar === -1 ? null : rutaEjecutable.slice(0, lugar + '.app'.length);
}

/** Dice si esta copia de Colmena puede reemplazarse sola. Si no, el motivo es para mostrarle a la persona. */
export function soporteDeInstalacion({ plataforma, empaquetada, rutaApp = null, acceso = fs.accessSync }) {
  if (plataforma !== 'darwin' && plataforma !== 'win32') {
    return { si: false, motivo: 'Por ahora Colmena solo se actualiza sola en Mac y en Windows.' };
  }
  if (!empaquetada) return { si: false, motivo: 'Esta copia de Colmena no está instalada, así que no la puedo reemplazar.' };
  if (plataforma === 'win32') return { si: true, motivo: null };
  if (!rutaApp) return { si: false, motivo: 'No encuentro dónde está instalada esta copia de Colmena.' };
  if (rutaApp.startsWith('/Volumes/') || rutaApp.includes('/AppTranslocation/')) {
    return { si: false, motivo: 'Colmena está abierta desde la imagen de disco. Arrastrala a Aplicaciones, abrila desde ahí y probá de nuevo.' };
  }
  try {
    acceso(path.dirname(rutaApp), fs.constants.W_OK);
  } catch {
    return { si: false, motivo: `No tengo permiso para cambiar archivos en ${path.dirname(rutaApp)}.` };
  }
  return { si: true, motivo: null };
}

// ---------------------------------------------------------------- bajar y comprobar

/**
 * Baja una dirección a un archivo, informando el avance, y comprueba que sea el que publicó GitHub.
 * Si el tamaño o el sha256 no coinciden, el archivo se borra y se avisa: nunca queda algo a medias para instalar.
 */
export async function descargar({ url, destino, tamano = null, sha256 = null, buscar = fetch, alProgresar = () => {}, senal } = {}) {
  let respuesta;
  try {
    respuesta = await buscar(url, { signal: senal });
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new Error('No pude conectarme para bajar la actualización. Revisá tu conexión a internet.');
  }
  if (!respuesta.ok || !respuesta.body) throw new Error(`No pude bajar la actualización (GitHub respondió ${respuesta.status}).`);

  const total = Number(respuesta.headers?.get?.('content-length')) || tamano || 0;
  const parcial = `${destino}.parte`;
  await fs.promises.mkdir(path.dirname(destino), { recursive: true });
  const salida = fs.createWriteStream(parcial);
  const huella = crypto.createHash('sha256');
  let recibido = 0;
  try {
    const lector = respuesta.body.getReader();
    for (;;) {
      const { done, value } = await lector.read();
      if (done) break;
      huella.update(value);
      recibido += value.length;
      if (!salida.write(value)) await once(salida, 'drain'); // si la escritura falla, "once" tira el error
      alProgresar({ recibido, total });
    }
    await new Promise((listo, mal) => {
      salida.once('error', mal);
      salida.once('close', listo); // "close" y no "finish": en Windows no se puede mover un archivo que sigue abierto
      salida.end();
    });
  } catch (error) {
    // Hay que esperar a que se cierre: si el archivo todavía se está abriendo, aparece justo después de borrarlo.
    if (!salida.closed) await new Promise((listo) => { salida.once('close', listo); salida.destroy(); });
    await borrar(parcial);
    if (error?.name === 'AbortError') throw error;
    throw new Error('Se cortó la descarga. Probá de nuevo.');
  }
  if (tamano && recibido !== tamano) {
    await borrar(parcial);
    throw new Error('La descarga quedó incompleta. Probá de nuevo.');
  }
  if (sha256 && huella.digest('hex') !== sha256) {
    await borrar(parcial);
    throw new Error('El archivo que se bajó no es el que publicó GitHub, así que lo descarté. No se instaló nada.');
  }
  await fs.promises.rename(parcial, destino);
  return { ruta: destino, bytes: recibido };
}

// ---------------------------------------------------------------- Windows

/** Los mismos argumentos con los que electron-updater lanza el instalador de electron-builder. */
export const argumentosDelInstalador = () => ['--updated', '/S', '--force-run'];

/** Lanza el instalador separado de Colmena: sigue andando cuando Colmena se cierra y la vuelve a abrir al terminar. */
export function lanzarInstalador(ruta, lanzar = spawn) {
  const hijo = lanzar(ruta, argumentosDelInstalador(), { detached: true, stdio: 'ignore' });
  hijo.on?.('error', () => {});
  hijo.unref?.();
  return hijo;
}

// ---------------------------------------------------------------- Mac

async function versionDeLaApp(rutaApp) {
  const plist = await fs.promises.readFile(path.join(rutaApp, 'Contents', 'Info.plist'), 'utf8');
  return /<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/.exec(plist)?.[1] ?? null;
}

/**
 * Abre el .dmg, copia la app nueva al lado de la instalada (en la misma carpeta, para poder cambiarla de un golpe)
 * y comprueba que sea la versión esperada. No toca todavía la app instalada.
 */
export async function prepararReemplazoMac({ dmg, rutaApp, versionEsperada, ejecutar = ejecutarReal, temporal = os.tmpdir(), pid = process.pid }) {
  const montaje = await fs.promises.mkdtemp(path.join(temporal, 'colmena-dmg-'));
  const staging = path.join(path.dirname(rutaApp), `.Colmena-nueva-${pid}`);
  let montado = false;
  try {
    await ejecutar('hdiutil', ['attach', dmg, '-nobrowse', '-readonly', '-noautoopen', '-quiet', '-mountpoint', montaje]);
    montado = true;
    const apps = (await fs.promises.readdir(montaje)).filter((nombre) => nombre.endsWith('.app'));
    if (apps.length !== 1) throw new Error('El instalador no trae una sola aplicación, así que no lo uso.');
    await borrar(staging);
    await fs.promises.mkdir(staging);
    const nueva = path.join(staging, 'Colmena.app');
    await ejecutar('ditto', [path.join(montaje, apps[0]), nueva]);
    const version = await versionDeLaApp(nueva).catch(() => null);
    if (version !== versionEsperada) {
      throw new Error(`La aplicación nueva dice ser la versión ${version ?? 'desconocida'} y se esperaba la ${versionEsperada}. No la instalo.`);
    }
    return { nueva, anterior: path.join(staging, 'anterior.app'), staging };
  } catch (error) {
    await borrar(staging);
    throw error;
  } finally {
    if (montado) await ejecutar('hdiutil', ['detach', montaje, '-force', '-quiet']).catch(() => {});
    await fs.promises.rmdir(montaje).catch(() => {}); // sin "recursive": si quedó montado, no borra nada
  }
}

/**
 * Corre cuando Colmena ya se cerró: aparta la versión vieja, pone la nueva y la abre.
 * Si algo falla, devuelve la vieja a su lugar. Todo queda anotado en el registro.
 */
export const GUION_DE_REEMPLAZO_MAC = `#!/bin/sh
# Argumentos: pid de Colmena, app instalada, app nueva, dónde apartar la vieja, carpeta de trabajo, registro
PID="$1"; APP="$2"; NUEVA="$3"; ANTERIOR="$4"; TRABAJO="$5"; REGISTRO="$6"
anotar() { printf '%s %s\\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$1" >> "$REGISTRO"; }
limpiar() { rm -rf "$TRABAJO"; }

espera=0
while kill -0 "$PID" 2>/dev/null; do
  espera=$((espera + 1))
  if [ "$espera" -gt 300 ]; then anotar "Colmena no se cerró a tiempo: no se cambió nada"; limpiar; exit 1; fi
  sleep 0.1
done
sleep 1

anotar "Reemplazando $APP"
if ! mv "$APP" "$ANTERIOR"; then
  anotar "No pude apartar la versión instalada: no se cambió nada"
  limpiar
  [ -d "$APP" ] && open "$APP"
  exit 1
fi
if ! mv "$NUEVA" "$APP"; then
  anotar "No pude poner la versión nueva: vuelvo a la anterior"
  mv "$ANTERIOR" "$APP"
  limpiar
  open "$APP"
  exit 1
fi
xattr -cr "$APP" 2>/dev/null
limpiar
anotar "Listo: versión nueva puesta"
open "$APP"
`;

/** Escribe el guion en una carpeta temporal. Se hace antes de cerrar Colmena, porque después ya no hay tiempo. */
export async function dejarGuionDeReemplazoMac({ pid = process.pid, temporal = os.tmpdir() } = {}) {
  const guion = path.join(temporal, `colmena-reemplazo-${pid}.sh`);
  await fs.promises.writeFile(guion, GUION_DE_REEMPLAZO_MAC, { mode: 0o700 });
  return guion;
}

/** Lanza el guion separado de Colmena. Es instantáneo: se usa cuando Colmena ya se está cerrando. */
export function lanzarReemplazoMac({ guion, pid = process.pid, rutaApp, nueva, anterior, staging, registro, lanzar = spawn }) {
  // El guion borra la carpeta de trabajo al terminar: que sea siempre la que armó prepararReemplazoMac.
  if (!path.basename(staging).startsWith('.Colmena-nueva-') || path.dirname(staging) !== path.dirname(rutaApp)) {
    throw new Error('La carpeta de trabajo de la actualización no es la esperada.');
  }
  const hijo = lanzar('/bin/sh', [guion, String(pid), rutaApp, nueva, anterior, staging, registro], { detached: true, stdio: 'ignore' });
  hijo.on?.('error', () => {});
  hijo.unref?.();
  return hijo;
}
