// Arma la app web en la carpeta "publico".
import fs from 'node:fs';
import path from 'node:path';

if (Number(process.versions.node.split('.')[0]) < 22) {
  console.error(`Colmena necesita Node.js 22 o más nuevo (tenés ${process.version}). Bajalo de https://nodejs.org`);
  process.exit(1);
}

const { build } = await import('esbuild');

fs.mkdirSync('publico/fuentes', { recursive: true });
await build({
  entryPoints: ['cliente/principal.js'],
  bundle: true,
  minify: true,
  format: 'esm',
  target: 'es2022',
  jsx: 'automatic',            // los componentes (.jsx) son Preact
  jsxImportSource: 'preact',
  outfile: 'publico/app.js',
  logLevel: 'warning',
});

const copiados = ['index.html', 'estilos.css', 'icono.svg', 'manifest.webmanifest',
  'icono-180.png', 'icono-192.png', 'icono-512.png', 'icono-recortable-512.png'];
for (const archivo of copiados) {
  fs.copyFileSync(path.join('cliente', archivo), path.join('publico', archivo));
}

const fuentes = 'node_modules/@fontsource-variable/atkinson-hyperlegible-next';
for (const nombre of fs.readdirSync(path.join(fuentes, 'files'))) {
  fs.copyFileSync(path.join(fuentes, 'files', nombre), path.join('publico/fuentes', nombre));
}
fs.copyFileSync(path.join(fuentes, 'LICENSE'), 'publico/fuentes/LICENSE.txt');
