import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buscarActualizacion,
  compararVersiones,
  elegirInstalador,
  esDescargaDe,
  leerVersion,
  repositorioDe,
} from '../fuente/actualizaciones.js';

const REPO = 'S-Seipel/Colmena';
const descarga = (nombre, version = '0.5.0') => `https://github.com/${REPO}/releases/download/v${version}/${nombre}`;
const SHA = 'a'.repeat(64);
const archivos = (version = '0.5.0') =>
  ['Colmena-%-mac-arm64.dmg', 'Colmena-%-mac-x64.dmg', 'Colmena-%-win-x64.exe', 'latest.yml'].map((plantilla) => {
    const name = plantilla.replace('%', version);
    return { name, size: 123456, digest: `sha256:${SHA}`, browser_download_url: descarga(name, version) };
  });
const publicacion = (extra = {}) => ({
  tag_name: 'v0.5.0',
  html_url: `https://github.com/${REPO}/releases/tag/v0.5.0`,
  assets: archivos(),
  ...extra,
});
const responder = (cuerpo, status = 200) => async () => ({ ok: status >= 200 && status < 300, status, json: async () => cuerpo });
const buscar = (opciones = {}) =>
  buscarActualizacion({ repo: REPO, versionActual: '0.4.0', plataforma: 'darwin', arquitectura: 'arm64', ...opciones });

test('las versiones se leen y se comparan como números, no como texto', () => {
  assert.deepEqual(leerVersion('v0.4.10'), [0, 4, 10]);
  assert.equal(leerVersion('0.4'), null);
  assert.equal(leerVersion('v1.0.0-beta'), null);
  assert.equal(compararVersiones('0.4.10', '0.4.9'), 1);
  assert.equal(compararVersiones('0.10.0', '0.9.9'), 1);
  assert.equal(compararVersiones('v1.0.0', '1.0.0'), 0);
  assert.equal(compararVersiones('0.4.0', '0.4.1'), -1);
  assert.throws(() => compararVersiones('x', '1.0.0'), /No pude comparar/);
});

test('el repositorio se saca del package.json', () => {
  assert.equal(repositorioDe({ repository: { type: 'git', url: 'git+https://github.com/S-Seipel/Colmena.git' } }), REPO);
  assert.equal(repositorioDe({ repository: 'https://github.com/S-Seipel/Colmena' }), REPO);
  assert.equal(repositorioDe({ repository: 'git@github.com:S-Seipel/Colmena.git' }), REPO);
  assert.equal(repositorioDe({ repository: 'github:S-Seipel/Colmena' }), REPO);
  assert.equal(repositorioDe({ repository: 'S-Seipel/Colmena' }), REPO);
  assert.equal(repositorioDe({ repository: 'https://gitlab.com/a/b.git' }), null);
  assert.equal(repositorioDe({}), null);
});

test('solo se abren direcciones de los Releases del repositorio', () => {
  assert.equal(esDescargaDe(descarga('Colmena-0.5.0-win-x64.exe'), REPO), true);
  assert.equal(esDescargaDe(`https://github.com/${REPO}/releases/tag/v0.5.0`, REPO), true);
  assert.equal(esDescargaDe(`https://github.com/${REPO.toLowerCase()}/releases/latest`, REPO), true);
  for (const mala of [
    `http://github.com/${REPO}/releases/latest`, // sin https
    `https://github.com/otro/Colmena/releases/latest`, // otro repositorio
    `https://github.com/${REPO}/issues/1`, // otra sección
    `https://github.com/${REPO}/releases/../../malo/x/releases/a`, // se escapa con ..
    `https://github.com.malo.test/${REPO}/releases/latest`,
    `https://usuario@github.com/${REPO}/releases/latest`,
    `https://github.com:8443/${REPO}/releases/latest`,
    'file:///etc/passwd',
    'javascript:alert(1)',
    '',
    null,
  ]) {
    assert.equal(esDescargaDe(mala, REPO), false, String(mala));
  }
});

test('se elige el instalador de esta computadora', () => {
  const lista = archivos();
  assert.equal(elegirInstalador(lista, 'darwin', 'arm64').name, 'Colmena-0.5.0-mac-arm64.dmg');
  assert.equal(elegirInstalador(lista, 'darwin', 'x64').name, 'Colmena-0.5.0-mac-x64.dmg');
  assert.equal(elegirInstalador(lista, 'win32', 'x64').name, 'Colmena-0.5.0-win-x64.exe');
  assert.equal(elegirInstalador(lista, 'win32', 'arm64').name, 'Colmena-0.5.0-win-x64.exe'); // Windows ARM corre el de x64
  assert.equal(elegirInstalador(lista, 'linux', 'x64'), null);
  assert.equal(elegirInstalador([], 'darwin', 'arm64'), null);
  assert.equal(elegirInstalador(undefined, 'darwin', 'arm64'), null);
});

test('si hay una versión más nueva, avisa y da la descarga correcta', async () => {
  const mac = await buscar({ buscar: responder(publicacion()) });
  assert.deepEqual(mac, {
    estado: 'nueva',
    version: '0.5.0',
    pagina: `https://github.com/${REPO}/releases/tag/v0.5.0`,
    descarga: descarga('Colmena-0.5.0-mac-arm64.dmg'),
    archivo: { nombre: 'Colmena-0.5.0-mac-arm64.dmg', url: descarga('Colmena-0.5.0-mac-arm64.dmg'), tamano: 123456, sha256: SHA },
  });
  const windows = await buscar({ plataforma: 'win32', arquitectura: 'x64', buscar: responder(publicacion()) });
  assert.equal(windows.descarga, descarga('Colmena-0.5.0-win-x64.exe'));
});

test('con la misma versión, o una más vieja publicada, está al día', async () => {
  assert.equal((await buscar({ versionActual: '0.5.0', buscar: responder(publicacion()) })).estado, 'al-dia');
  assert.equal((await buscar({ versionActual: '0.6.0', buscar: responder(publicacion()) })).estado, 'al-dia');
});

test('el sha256 y el tamaño solo se aceptan si vienen en el formato esperado', async () => {
  const raros = archivos().map((a) => ({ ...a, size: -5, digest: 'md5:1234' }));
  const resultado = await buscar({ buscar: responder(publicacion({ assets: raros })) });
  assert.equal(resultado.archivo.sha256, null);
  assert.equal(resultado.archivo.tamano, null);
  const sinDatos = archivos().map(({ name, browser_download_url }) => ({ name, browser_download_url }));
  const otro = await buscar({ buscar: responder(publicacion({ assets: sinDatos })) });
  assert.equal(otro.archivo.sha256, null);
  assert.equal(otro.archivo.url, descarga('Colmena-0.5.0-mac-arm64.dmg'));
});

test('no confía en direcciones de descarga que no sean del repositorio', async () => {
  const ajena = publicacion({
    html_url: 'https://malo.test/colmena',
    assets: [{ name: 'Colmena-0.5.0-mac-arm64.dmg', browser_download_url: 'https://malo.test/Colmena-0.5.0-mac-arm64.dmg' }],
  });
  const resultado = await buscar({ buscar: responder(ajena) });
  assert.equal(resultado.descarga, null);
  assert.equal(resultado.archivo, null);
  assert.equal(resultado.pagina, `https://github.com/${REPO}/releases/latest`);
  // Sin instalador para esta computadora: queda la página de descargas.
  const sinArchivos = await buscar({ buscar: responder(publicacion({ assets: [] })) });
  assert.equal(sinArchivos.descarga, null);
  assert.equal(sinArchivos.pagina, `https://github.com/${REPO}/releases/tag/v0.5.0`);
});

test('los problemas se explican en castellano', async () => {
  assert.deepEqual(await buscar({ buscar: responder({ message: 'Not Found' }, 404) }), { estado: 'sin-publicaciones' });
  await assert.rejects(buscar({ buscar: responder({}, 403) }), /demasiados pedidos/);
  await assert.rejects(buscar({ buscar: responder({}, 429) }), /demasiados pedidos/);
  await assert.rejects(buscar({ buscar: responder({}, 500) }), /error \(500\)/);
  await assert.rejects(buscar({ buscar: async () => Promise.reject(new Error('sin red')) }), /conexión a internet/);
  await assert.rejects(buscar({ buscar: responder(publicacion({ tag_name: 'nightly' })) }), /número de versión/);
  await assert.rejects(
    buscar({ buscar: async () => ({ ok: true, status: 200, json: async () => Promise.reject(new SyntaxError('x')) }) }),
    /no entendí/,
  );
});

test('la consulta va al repositorio y a la dirección indicados', async () => {
  let pedido;
  await buscar({
    base: 'http://127.0.0.1:9999',
    buscar: async (url, opciones) => {
      pedido = { url, opciones };
      return { ok: true, status: 200, json: async () => publicacion() };
    },
  });
  assert.equal(pedido.url, `http://127.0.0.1:9999/repos/${REPO}/releases/latest`);
  assert.equal(pedido.opciones.headers.accept, 'application/vnd.github+json');
  assert.ok(pedido.opciones.signal);
});
