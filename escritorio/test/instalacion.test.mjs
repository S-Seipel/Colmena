import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  argumentosDelInstalador,
  dejarGuionDeReemplazoMac,
  descargar,
  GUION_DE_REEMPLAZO_MAC,
  lanzarInstalador,
  lanzarReemplazoMac,
  prepararReemplazoMac,
  rutaDeLaAppMac,
  soporteDeInstalacion,
} from '../fuente/instalacion.js';

const carpeta = () => fs.mkdtempSync(path.join(os.tmpdir(), 'colmena-test-'));
const sha = (datos) => crypto.createHash('sha256').update(datos).digest('hex');

/** Una respuesta de fetch falsa que entrega los datos en pedazos. */
function respuesta(datos, { pedazo = 4, estado = 200, cabecera = true } = {}) {
  let desde = 0;
  return {
    ok: estado >= 200 && estado < 300,
    status: estado,
    headers: { get: (nombre) => (cabecera && nombre.toLowerCase() === 'content-length' ? String(datos.length) : null) },
    body: {
      getReader: () => ({
        read: async () => {
          if (desde >= datos.length) return { done: true };
          const value = datos.subarray(desde, desde + pedazo);
          desde += pedazo;
          return { done: false, value };
        },
      }),
    },
  };
}

// ---------------------------------------------------------------- soporte

test('rutaDeLaAppMac saca la .app del ejecutable', () => {
  assert.equal(rutaDeLaAppMac('/Applications/Colmena.app/Contents/MacOS/Colmena'), '/Applications/Colmena.app');
  assert.equal(rutaDeLaAppMac('/Users/ana/Apps/Colmena.app/Contents/MacOS/Colmena'), '/Users/ana/Apps/Colmena.app');
  assert.equal(rutaDeLaAppMac('/usr/bin/node'), null);
  assert.equal(rutaDeLaAppMac(undefined), null);
});

test('soporteDeInstalacion: Windows instalado sí, Mac según dónde esté', () => {
  const escribible = () => {};
  const bloqueado = () => {
    throw new Error('EACCES');
  };
  assert.equal(soporteDeInstalacion({ plataforma: 'win32', empaquetada: true }).si, true);
  assert.equal(soporteDeInstalacion({ plataforma: 'win32', empaquetada: false }).si, false);
  assert.equal(soporteDeInstalacion({ plataforma: 'linux', empaquetada: true }).si, false);
  assert.equal(soporteDeInstalacion({ plataforma: 'darwin', empaquetada: true, rutaApp: '/Applications/Colmena.app', acceso: escribible }).si, true);
  assert.equal(soporteDeInstalacion({ plataforma: 'darwin', empaquetada: true, rutaApp: null, acceso: escribible }).si, false);
  const disco = soporteDeInstalacion({ plataforma: 'darwin', empaquetada: true, rutaApp: '/Volumes/Colmena/Colmena.app', acceso: escribible });
  assert.equal(disco.si, false);
  assert.match(disco.motivo, /Arrastrala a Aplicaciones/);
  assert.equal(soporteDeInstalacion({ plataforma: 'darwin', empaquetada: true, rutaApp: '/private/var/AppTranslocation/X/d/Colmena.app', acceso: escribible }).si, false);
  const sinPermiso = soporteDeInstalacion({ plataforma: 'darwin', empaquetada: true, rutaApp: '/Applications/Colmena.app', acceso: bloqueado });
  assert.equal(sinPermiso.si, false);
  assert.match(sinPermiso.motivo, /\/Applications/);
  assert.equal(soporteDeInstalacion({ plataforma: 'darwin', empaquetada: false, rutaApp: '/Applications/Colmena.app', acceso: escribible }).si, false);
});

// ---------------------------------------------------------------- descargar

test('descargar baja, informa el avance, comprueba tamaño y sha256 y deja el archivo', async () => {
  const dir = carpeta();
  const datos = crypto.randomBytes(1000);
  const avances = [];
  const resultado = await descargar({
    url: 'https://github.com/x/y/releases/download/v1/a.exe',
    destino: path.join(dir, 'sub', 'a.exe'),
    tamano: 1000,
    sha256: sha(datos),
    buscar: async () => respuesta(datos),
    alProgresar: (a) => avances.push(a),
  });
  assert.equal(resultado.bytes, 1000);
  assert.deepEqual(fs.readFileSync(resultado.ruta), datos);
  assert.equal(fs.existsSync(`${resultado.ruta}.parte`), false);
  assert.equal(avances.at(-1).recibido, 1000);
  assert.equal(avances.at(-1).total, 1000);
  assert.ok(avances.length > 10, 'avisa por partes');
  fs.rmSync(dir, { recursive: true });
});

test('descargar sin cabecera de largo usa el tamaño publicado', async () => {
  const dir = carpeta();
  const datos = Buffer.from('hola colmena');
  let total;
  await descargar({ url: 'u', destino: path.join(dir, 'a'), tamano: datos.length, sha256: sha(datos), buscar: async () => respuesta(datos, { cabecera: false }), alProgresar: (a) => (total = a.total) });
  assert.equal(total, datos.length);
  fs.rmSync(dir, { recursive: true });
});

test('descargar descarta el archivo si el sha256 no coincide', async () => {
  const dir = carpeta();
  const datos = Buffer.from('algo distinto');
  await assert.rejects(
    descargar({ url: 'u', destino: path.join(dir, 'a'), tamano: datos.length, sha256: 'f'.repeat(64), buscar: async () => respuesta(datos) }),
    /no es el que publicó GitHub/,
  );
  assert.deepEqual(fs.readdirSync(dir), [], 'no queda ni el parcial ni el final');
  fs.rmSync(dir, { recursive: true });
});

test('descargar descarta el archivo si el tamaño no coincide', async () => {
  const dir = carpeta();
  const datos = Buffer.from('corto');
  await assert.rejects(descargar({ url: 'u', destino: path.join(dir, 'a'), tamano: 999, sha256: sha(datos), buscar: async () => respuesta(datos) }), /incompleta/);
  assert.deepEqual(fs.readdirSync(dir), []);
  fs.rmSync(dir, { recursive: true });
});

test('descargar explica los errores de red y de GitHub', async () => {
  const dir = carpeta();
  await assert.rejects(descargar({ url: 'u', destino: path.join(dir, 'a'), buscar: async () => Promise.reject(new Error('ENOTFOUND')) }), /Revisá tu conexión/);
  await assert.rejects(descargar({ url: 'u', destino: path.join(dir, 'a'), buscar: async () => respuesta(Buffer.alloc(0), { estado: 404 }) }), /respondió 404/);
  const cortada = {
    ok: true,
    status: 200,
    headers: { get: () => null },
    body: { getReader: () => ({ read: async () => Promise.reject(new Error('socket hang up')) }) },
  };
  await assert.rejects(descargar({ url: 'u', destino: path.join(dir, 'a'), buscar: async () => cortada }), /Se cortó la descarga/);
  assert.deepEqual(fs.readdirSync(dir), []);
  fs.rmSync(dir, { recursive: true });
});

test('descargar se puede cancelar', async () => {
  const dir = carpeta();
  const control = new AbortController();
  const error = await descargar({
    url: 'u',
    destino: path.join(dir, 'a'),
    buscar: async () => ({
      ok: true,
      status: 200,
      headers: { get: () => null },
      body: {
        getReader: () => ({
          read: async () => {
            control.abort();
            throw Object.assign(new Error('abortado'), { name: 'AbortError' });
          },
        }),
      },
    }),
    senal: control.signal,
  }).catch((e) => e);
  assert.equal(error.name, 'AbortError');
  assert.deepEqual(fs.readdirSync(dir), []);
  fs.rmSync(dir, { recursive: true });
});

// ---------------------------------------------------------------- Windows

test('lanzarInstalador lo lanza separado y con los argumentos de electron-builder', () => {
  assert.deepEqual(argumentosDelInstalador(), ['--updated', '/S', '--force-run']);
  const llamadas = [];
  let separado = false;
  lanzarInstalador('C:\\tmp\\Colmena-setup.exe', (...args) => {
    llamadas.push(args);
    return { on() {}, unref: () => (separado = true) };
  });
  assert.deepEqual(llamadas, [['C:\\tmp\\Colmena-setup.exe', ['--updated', '/S', '--force-run'], { detached: true, stdio: 'ignore' }]]);
  assert.equal(separado, true);
});

// ---------------------------------------------------------------- Mac: preparar

function plist(version) {
  return `<?xml version="1.0"?><plist><dict><key>CFBundleName</key><string>Colmena</string>\n<key>CFBundleShortVersionString</key>\n<string>${version}</string></dict></plist>`;
}

/** hdiutil y ditto falsos: "montar" copia una carpeta preparada al punto de montaje. */
function comandosFalsos({ version = '0.5.0', apps = ['Colmena.app'], fallaDitto = false } = {}) {
  const registro = [];
  const ejecutar = async (comando, args) => {
    registro.push([comando, ...args]);
    if (comando === 'hdiutil' && args[0] === 'attach') {
      const punto = args[args.indexOf('-mountpoint') + 1];
      for (const app of apps) {
        fs.mkdirSync(path.join(punto, app, 'Contents'), { recursive: true });
        fs.writeFileSync(path.join(punto, app, 'Contents', 'Info.plist'), plist(version));
      }
    }
    if (comando === 'hdiutil' && args[0] === 'detach') {
      for (const nombre of fs.readdirSync(args[1])) fs.rmSync(path.join(args[1], nombre), { recursive: true }); // desmontar deja el punto vacío
    }
    if (comando === 'ditto') {
      if (fallaDitto) throw new Error('ditto falló');
      fs.cpSync(args[0], args[1], { recursive: true });
    }
    return { stdout: '', stderr: '' };
  };
  return { ejecutar, registro };
}

test('prepararReemplazoMac copia la app nueva al lado de la instalada y comprueba la versión', async () => {
  const dir = carpeta();
  const instalada = path.join(dir, 'Aplicaciones', 'Colmena.app');
  fs.mkdirSync(instalada, { recursive: true });
  const { ejecutar, registro } = comandosFalsos();
  const listo = await prepararReemplazoMac({ dmg: '/tmp/x.dmg', rutaApp: instalada, versionEsperada: '0.5.0', ejecutar, temporal: dir, pid: 4242 });
  assert.equal(listo.staging, path.join(dir, 'Aplicaciones', '.Colmena-nueva-4242'));
  assert.equal(listo.nueva, path.join(listo.staging, 'Colmena.app'));
  assert.equal(listo.anterior, path.join(listo.staging, 'anterior.app'));
  assert.ok(fs.existsSync(path.join(listo.nueva, 'Contents', 'Info.plist')));
  const [attach, , detach] = [registro[0], registro[1], registro.at(-1)];
  assert.deepEqual(attach.slice(0, 2), ['hdiutil', 'attach']);
  assert.ok(attach.includes('-nobrowse') && attach.includes('-readonly') && attach.includes('-noautoopen'));
  assert.deepEqual(detach.slice(0, 2), ['hdiutil', 'detach']);
  assert.ok(fs.existsSync(instalada), 'no toca la instalada');
  assert.deepEqual(fs.readdirSync(dir).filter((n) => n.startsWith('colmena-dmg-')), [], 'borra el punto de montaje vacío');
  fs.rmSync(dir, { recursive: true });
});

test('prepararReemplazoMac rechaza una versión distinta y limpia lo que armó', async () => {
  const dir = carpeta();
  const instalada = path.join(dir, 'Aplicaciones', 'Colmena.app');
  fs.mkdirSync(instalada, { recursive: true });
  const { ejecutar, registro } = comandosFalsos({ version: '0.4.9' });
  await assert.rejects(
    prepararReemplazoMac({ dmg: 'x', rutaApp: instalada, versionEsperada: '0.5.0', ejecutar, temporal: dir, pid: 1 }),
    /dice ser la versión 0\.4\.9 y se esperaba la 0\.5\.0/,
  );
  assert.deepEqual(fs.readdirSync(path.join(dir, 'Aplicaciones')), ['Colmena.app'], 'no deja la carpeta de trabajo');
  assert.deepEqual(registro.at(-1).slice(0, 2), ['hdiutil', 'detach'], 'desmonta igual');
  fs.rmSync(dir, { recursive: true });
});

test('prepararReemplazoMac rechaza un dmg sin una sola app y desmonta aunque falle la copia', async () => {
  const dir = carpeta();
  const instalada = path.join(dir, 'Aplicaciones', 'Colmena.app');
  fs.mkdirSync(instalada, { recursive: true });
  await assert.rejects(
    prepararReemplazoMac({ dmg: 'x', rutaApp: instalada, versionEsperada: '0.5.0', ejecutar: comandosFalsos({ apps: ['A.app', 'B.app'] }).ejecutar, temporal: dir }),
    /una sola aplicación/,
  );
  const falla = comandosFalsos({ fallaDitto: true });
  await assert.rejects(prepararReemplazoMac({ dmg: 'x', rutaApp: instalada, versionEsperada: '0.5.0', ejecutar: falla.ejecutar, temporal: dir }), /ditto falló/);
  assert.deepEqual(falla.registro.at(-1).slice(0, 2), ['hdiutil', 'detach']);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'Aplicaciones')), ['Colmena.app']);
  fs.rmSync(dir, { recursive: true });
});

// ---------------------------------------------------------------- Mac: lanzar

test('lanzarReemplazoMac solo acepta la carpeta de trabajo que armó prepararReemplazoMac', () => {
  const lanzar = () => ({ on() {}, unref() {} });
  const base = { guion: '/tmp/g.sh', pid: 7, rutaApp: '/Applications/Colmena.app', nueva: '/Applications/.Colmena-nueva-7/Colmena.app', anterior: '/Applications/.Colmena-nueva-7/anterior.app', registro: '/tmp/log', lanzar };
  assert.throws(() => lanzarReemplazoMac({ ...base, staging: '/Applications' }), /no es la esperada/);
  assert.throws(() => lanzarReemplazoMac({ ...base, staging: '/' }), /no es la esperada/);
  assert.throws(() => lanzarReemplazoMac({ ...base, staging: '/tmp/.Colmena-nueva-7' }), /no es la esperada/);
  const llamadas = [];
  lanzarReemplazoMac({ ...base, staging: '/Applications/.Colmena-nueva-7', lanzar: (...a) => (llamadas.push(a), { on() {}, unref() {} }) });
  assert.deepEqual(llamadas[0].slice(0, 2), ['/bin/sh', ['/tmp/g.sh', '7', '/Applications/Colmena.app', '/Applications/.Colmena-nueva-7/Colmena.app', '/Applications/.Colmena-nueva-7/anterior.app', '/Applications/.Colmena-nueva-7', '/tmp/log']]);
  assert.deepEqual(llamadas[0][2], { detached: true, stdio: 'ignore' });
});

// ---------------------------------------------------------------- Mac: el guion de verdad, con "open" y "xattr" falsos

/** Arma una carpeta con "Aplicaciones/Colmena.app" vieja, la nueva en staging y stubs de open/xattr en el PATH. */
function escenario({ anteriorEn = null } = {}) {
  const dir = carpeta();
  const apps = path.join(dir, 'Aplicaciones');
  const rutaApp = path.join(apps, 'Colmena.app');
  const staging = path.join(apps, '.Colmena-nueva-1');
  const nueva = path.join(staging, 'Colmena.app');
  const anterior = anteriorEn ?? path.join(staging, 'anterior.app');
  fs.mkdirSync(rutaApp, { recursive: true });
  fs.writeFileSync(path.join(rutaApp, 'version'), 'vieja');
  fs.mkdirSync(nueva, { recursive: true });
  fs.writeFileSync(path.join(nueva, 'version'), 'nueva');
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  const abiertas = path.join(dir, 'abiertas.txt');
  fs.writeFileSync(path.join(bin, 'open'), `#!/bin/sh\necho "$1 $(cat "$1/version" 2>/dev/null)" >> "${abiertas}"\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'xattr'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  const guion = path.join(dir, 'guion.sh');
  fs.writeFileSync(guion, GUION_DE_REEMPLAZO_MAC, { mode: 0o700 });
  const registro = path.join(dir, 'actualizacion.log');
  const entorno = { ...process.env, PATH: `${bin}:${process.env.PATH}` };
  const argumentos = (pid) => [guion, String(pid), rutaApp, nueva, anterior, staging, registro];
  const correr = (pid) => spawnSync('/bin/sh', argumentos(pid), { env: entorno, encoding: 'utf8', timeout: 60000 });
  // Asíncrona: hace falta cuando el proceso que se espera es hijo de esta misma prueba (si no, queda "zombi" y nunca desaparece).
  const correrAsync = (pid) =>
    new Promise((resolver) => {
      const hijo = spawn('/bin/sh', argumentos(pid), { env: entorno });
      let stderr = '';
      hijo.stderr.on('data', (d) => (stderr += d));
      hijo.on('close', (status) => resolver({ status, stderr }));
    });
  return { dir, apps, rutaApp, staging, nueva, abiertas, registro, correr, correrAsync };
}

const PID_QUE_NO_EXISTE = 2 ** 22 + 12345;
const leer = (ruta) => fs.readFileSync(ruta, 'utf8');

test('el guion de reemplazo pone la app nueva, limpia y la abre', () => {
  const e = escenario();
  const resultado = e.correr(PID_QUE_NO_EXISTE);
  assert.equal(resultado.status, 0, resultado.stderr);
  assert.equal(leer(path.join(e.rutaApp, 'version')), 'nueva');
  assert.deepEqual(fs.readdirSync(e.apps), ['Colmena.app'], 'borra la carpeta de trabajo con la versión vieja');
  assert.equal(leer(e.abiertas).trim(), `${e.rutaApp} nueva`);
  assert.match(leer(e.registro), /Listo: versión nueva puesta/);
  fs.rmSync(e.dir, { recursive: true });
});

test('el guion espera a que Colmena se cierre antes de cambiar nada', async () => {
  const e = escenario();
  const vivo = spawn('sleep', ['1.5']);
  const inicio = Date.now();
  const resultado = await e.correrAsync(vivo.pid);
  assert.equal(resultado.status, 0, resultado.stderr);
  assert.ok(Date.now() - inicio >= 1400, 'esperó a que terminara el proceso');
  assert.equal(leer(path.join(e.rutaApp, 'version')), 'nueva');
  fs.rmSync(e.dir, { recursive: true });
});

test('si no puede poner la nueva, devuelve la anterior y la abre', () => {
  const e = escenario();
  fs.rmSync(e.nueva, { recursive: true }); // la nueva "desaparece" a mitad de camino
  const resultado = e.correr(PID_QUE_NO_EXISTE);
  assert.equal(resultado.status, 1);
  assert.equal(leer(path.join(e.rutaApp, 'version')), 'vieja', 'la versión vieja vuelve a su lugar');
  assert.deepEqual(fs.readdirSync(e.apps), ['Colmena.app']);
  assert.equal(leer(e.abiertas).trim(), `${e.rutaApp} vieja`);
  assert.match(leer(e.registro), /vuelvo a la anterior/);
  fs.rmSync(e.dir, { recursive: true });
});

test('si no puede apartar la instalada, no cambia nada y la vuelve a abrir', () => {
  const e = escenario({ anteriorEn: '/no/existe/anterior.app' }); // el destino no existe: el "mv" falla aunque se corra como root
  const resultado = e.correr(PID_QUE_NO_EXISTE);
  assert.equal(resultado.status, 1);
  assert.equal(leer(path.join(e.rutaApp, 'version')), 'vieja');
  assert.deepEqual(fs.readdirSync(e.apps), ['Colmena.app'], 'limpia la carpeta de trabajo');
  assert.equal(leer(e.abiertas).trim(), `${e.rutaApp} vieja`);
  assert.match(leer(e.registro), /no se cambió nada/);
  fs.rmSync(e.dir, { recursive: true });
});

test('dejarGuionDeReemplazoMac escribe el guion ejecutable', async () => {
  const dir = carpeta();
  const guion = await dejarGuionDeReemplazoMac({ pid: 9, temporal: dir });
  assert.equal(path.basename(guion), 'colmena-reemplazo-9.sh');
  assert.equal(leer(guion), GUION_DE_REEMPLAZO_MAC);
  assert.ok(fs.statSync(guion).mode & 0o100, 'ejecutable');
  execFileSync('/bin/sh', ['-n', guion]); // sintaxis válida
  fs.rmSync(dir, { recursive: true });
});
