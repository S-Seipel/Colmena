// Junta en escritorio/app todo lo que lleva la app de escritorio:
// el código de la ventana, el servidor y la web ya armada, con solo las dependencias que el servidor usa.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const raiz = path.join(aqui, '..');
const destino = path.join(aqui, 'app');
const donde = (...partes) => path.join(...partes);

const paquete = JSON.parse(fs.readFileSync(donde(raiz, 'package.json'), 'utf8'));

// 1. La web (a la carpeta publico/ de la raíz). Hace falta haber corrido "npm ci" en la raíz.
if (!fs.existsSync(donde(raiz, 'node_modules', 'esbuild'))) {
  throw new Error('Falta instalar las dependencias de la raíz: corré "npm ci" en la carpeta de Colmena.');
}
execSync('node build.mjs', { cwd: raiz, stdio: 'inherit' });

// 2. Carpeta limpia con nuestro código, el servidor y la web.
fs.rmSync(destino, { recursive: true, force: true });
fs.mkdirSync(destino, { recursive: true });
fs.cpSync(donde(aqui, 'fuente'), destino, { recursive: true });
for (const carpeta of ['servidor', 'compartido', 'publico']) {
  fs.cpSync(donde(raiz, carpeta), donde(destino, carpeta), { recursive: true });
}
fs.copyFileSync(donde(aqui, 'build', 'icon.png'), donde(destino, 'icono.png'));
fs.copyFileSync(donde(raiz, 'LICENSE'), donde(destino, 'LICENSE'));

// 3. Solo lo que el servidor necesita para andar (las versiones salen del package-lock de la raíz).
const dependencias = Object.fromEntries(
  ['@hocuspocus/server', 'yjs'].map((nombre) => {
    if (!paquete.dependencies[nombre]) throw new Error(`${nombre} ya no está en las dependencias de la raíz.`);
    return [nombre, paquete.dependencies[nombre]];
  }),
);
fs.writeFileSync(
  donde(destino, 'package.json'),
  `${JSON.stringify(
    {
      name: 'colmena',
      productName: 'Colmena',
      version: paquete.version,
      description: paquete.description,
      author: 'Colmena',
      repository: paquete.repository,
      license: 'MIT',
      type: 'module',
      main: 'principal.js',
      dependencies: dependencias,
    },
    null,
    2,
  )}\n`,
);
fs.copyFileSync(donde(raiz, 'package-lock.json'), donde(destino, 'package-lock.json'));
execSync('npm install --omit=dev --no-audit --no-fund --ignore-scripts', { cwd: destino, stdio: 'inherit' });

// 4. El empaquetador (electron-builder) se deja afuera partes de estas dependencias (y-protocols, crossws...).
//    Por eso el package.json final no las declara y electron-builder.yml copia node_modules entera
//    a resources/node_modules, donde el servidor la encuentra. Acá se comprueba que esté todo.
const arbol = JSON.parse(execSync('npm ls --omit=dev --all --json --long=false', { cwd: destino, encoding: 'utf8' }));
const faltan = [];
(function revisar(nodo) {
  for (const [nombre, hijo] of Object.entries(nodo.dependencies ?? {})) {
    if (hijo.missing || hijo.problems) faltan.push(nombre);
    revisar(hijo);
  }
})(arbol);
if (faltan.length) throw new Error(`Faltan dependencias del servidor: ${[...new Set(faltan)].join(', ')}`);
// Los atajos de .bin no hacen falta para que ande el servidor y los enlaces simbólicos complican la firma en Mac.
fs.rmSync(donde(destino, 'node_modules', '.bin'), { recursive: true, force: true });
const sinDependencias = JSON.parse(fs.readFileSync(donde(destino, 'package.json'), 'utf8'));
delete sinDependencias.dependencies;
fs.writeFileSync(donde(destino, 'package.json'), `${JSON.stringify(sinDependencias, null, 2)}\n`);

console.log(`\nLista la carpeta ${path.relative(process.cwd(), destino) || destino}`);
