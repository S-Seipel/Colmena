// Todo lo que el servidor guarda vive en la carpeta "datos":
//   boveda.yjs   estado completo (lo que se sincroniza)
//   notas/       copia legible en .md de cada nota (no editar: se reescribe sola)
//   respaldos/   una copia de notas/ por día, los últimos 30
//   adjuntos/    imágenes y archivos (ver adjuntos.js)
//   historial/   versiones anteriores de cada nota (ver historial.js)
//   importar/    poné acá tus .md y reiniciá para sumarlos
//   usuarios.json  cuentas del equipo (ver cuentas.js)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import * as Y from 'yjs';
import { crearNota, listarNotas } from '../compartido/boveda.js';
import { limpiarRuta } from '../compartido/rutas.js';
import { enlaceA } from '../compartido/adjuntos.js';
import { NOTAS_INICIALES } from './bienvenida.js';
import { leerSiExiste, escribirSeguro, leerOCrear } from './archivos.js';

function* recorrer(carpeta, prefijo = '') {
  for (const entrada of fs.readdirSync(carpeta, { withFileTypes: true })) {
    if (entrada.name.startsWith('.')) continue; // .obsidian, .trash, etc.
    const completa = path.join(carpeta, entrada.name);
    const relativa = prefijo ? `${prefijo}/${entrada.name}` : entrada.name;
    if (entrada.isDirectory()) yield* recorrer(completa, relativa);
    else if (entrada.isFile()) yield { completa, relativa };
  }
}

const clave = (ruta) => ruta.normalize('NFC').toLowerCase();

// Bloques y tramos de código: lo que está adentro no se toca.
const CODIGO = /^[ \t]*(```|~~~)[\s\S]*?(?:^[ \t]*\1.*$|(?![\s\S]))|`[^`\n]+`/gm;

// Los ![[foto.png]] y ![](carpeta/foto.png) de Obsidian pasan a ser adjuntos.
export function traerAdjuntos(contenido, carpetaDeLaNota, buscar) {
  const cambiar = (todo, incrustado, texto, destino) => {
    if (/\.md$/i.test(destino)) return todo;
    const archivo = buscar(destino, carpetaDeLaNota);
    if (!archivo) return todo;
    const enlace = enlaceA(texto || path.posix.basename(destino), archivo);
    return incrustado ? enlace : enlace.replace(/^!/, ''); // un enlace sigue siendo enlace
  };
  const tramo = (parte) => parte
    // En las tablas Obsidian escribe la barra como \|. En un ![[..|300]] eso es el tamaño.
    .replace(/(!?)\[\[([^[\]\n|#\\]+\.[a-z0-9]{1,8})(?:\\?\|([^[\]\n]*))?\]\]/gi,
      (todo, incrustado, destino, alias) => cambiar(todo, incrustado, incrustado ? '' : alias, destino))
    .replace(/(!?)\[([^[\]\n]*)\]\((<[^>\n]+>|[^)\s]+)(?:\s+"[^"\n]*")?\)/g, (todo, incrustado, texto, url) => {
      if (/^([a-z][a-z0-9+.-]*:|#|\/)/i.test(url)) return todo;
      let destino = url.replace(/^<|>$/g, '');
      try { destino = decodeURIComponent(destino); } catch { /* queda como está */ }
      return cambiar(todo, incrustado, texto, destino);
    });

  let salida = '';
  let desde = 0;
  for (const codigo of contenido.matchAll(CODIGO)) {
    salida += tramo(contenido.slice(desde, codigo.index)) + codigo[0];
    desde = codigo.index + codigo[0].length;
  }
  return salida + tramo(contenido.slice(desde));
}

export function abrirAlmacen(datos, { adjuntos, historial }) {
  const estado = path.join(datos, 'boveda.yjs');
  const carpetaNotas = path.join(datos, 'notas');
  const carpetaRespaldos = path.join(datos, 'respaldos');
  const carpetaImportar = path.join(datos, 'importar');
  const manifiesto = path.join(datos, 'manifiesto.json');
  for (const c of [datos, carpetaNotas, carpetaImportar]) fs.mkdirSync(c, { recursive: true });

  function respaldoDiario() {
    const hoy = new Date().toISOString().slice(0, 10);
    const destino = path.join(carpetaRespaldos, hoy);
    if (fs.existsSync(destino) || fs.readdirSync(carpetaNotas).length === 0) return;
    fs.mkdirSync(carpetaRespaldos, { recursive: true });
    fs.cpSync(carpetaNotas, destino, { recursive: true });
    for (const viejo of fs.readdirSync(carpetaRespaldos).sort().slice(0, -30)) {
      fs.rmSync(path.join(carpetaRespaldos, viejo), { recursive: true, force: true });
    }
  }

  function exportarMarkdown(doc) {
    const archivos = new Map();
    const usados = new Set();
    for (const nota of listarNotas(doc)) {
      const base = limpiarRuta(nota.ruta);
      let relativa = `${base}.md`;
      for (let i = 2; usados.has(relativa.toLowerCase()); i++) relativa = `${base} ${i}.md`;
      usados.add(relativa.toLowerCase());
      archivos.set(relativa, nota.texto.toString());
    }

    // Solo se borra lo que Colmena escribió antes, nunca otros archivos.
    const previos = JSON.parse(leerSiExiste(manifiesto)?.toString() ?? '[]');
    for (const relativa of previos) {
      if (archivos.has(relativa)) continue;
      const completa = path.join(carpetaNotas, relativa);
      if (!completa.startsWith(carpetaNotas + path.sep)) continue;
      fs.rmSync(completa, { force: true });
      for (let dir = path.dirname(completa); dir !== carpetaNotas; dir = path.dirname(dir)) {
        try { fs.rmdirSync(dir); } catch { break; } // no está vacía
      }
    }

    for (const [relativa, contenido] of archivos) {
      const completa = path.join(carpetaNotas, relativa);
      if (leerSiExiste(completa)?.toString() === contenido) continue;
      fs.mkdirSync(path.dirname(completa), { recursive: true });
      fs.writeFileSync(completa, contenido);
    }
    escribirSeguro(manifiesto, JSON.stringify([...archivos.keys()]));
  }

  function guardar(doc) {
    escribirSeguro(estado, Y.encodeStateAsUpdate(doc));
    // La copia en .md es secundaria: si falla (p. ej. un archivo abierto en otro
    // programa), la nota ya quedó guardada en boveda.yjs.
    try {
      respaldoDiario();
      exportarMarkdown(doc);
    } catch (error) {
      console.error('No pude actualizar la copia en .md:', error.message);
    }
    try {
      historial.registrar(doc);
    } catch (error) {
      console.error('No pude guardar la versión anterior:', error.message);
    }
  }

  function importar(doc) {
    const todos = [...recorrer(carpetaImportar)];
    const archivos = todos.filter((a) => /\.md$/i.test(a.relativa));

    // Un adjunto se busca por su ruta, desde la carpeta de la nota o por su nombre.
    const porRuta = new Map(todos.map((a) => [clave(a.relativa), a.completa]));
    const porNombre = new Map(todos.map((a) => [clave(path.posix.basename(a.relativa)), a.completa]));
    const copiados = new Map();
    const buscar = (destino, carpeta) => {
      const origen =
        porRuta.get(clave(path.posix.join(carpeta, destino))) ??
        porRuta.get(clave(destino)) ??
        porNombre.get(clave(path.posix.basename(destino)));
      if (!origen) return null;
      if (!copiados.has(origen)) copiados.set(origen, adjuntos.copiar(origen));
      return copiados.get(origen);
    };

    for (const { completa, relativa } of archivos) {
      const contenido = fs.readFileSync(completa, 'utf8').replace(/^﻿/, '').replace(/\r\n/g, '\n');
      crearNota(doc, relativa, traerAdjuntos(contenido, path.posix.dirname(relativa), buscar));
    }
    if (archivos.length) {
      const sello = new Date().toISOString().replace(/[:.]/g, '-');
      try {
        fs.renameSync(carpetaImportar, path.join(datos, `importado-${sello}`));
        fs.mkdirSync(carpetaImportar);
      } catch {
        console.warn(`Importé las notas pero no pude mover ${carpetaImportar}. Vaciala para no importarlas dos veces.`);
      }
    }
    return archivos.length;
  }

  // Preparación al arrancar. Se guarda enseguida para que las notas iniciales
  // existan una sola vez, aunque nadie escriba nada antes de reiniciar.
  const doc = new Y.Doc();
  const previo = leerSiExiste(estado);
  if (previo) Y.applyUpdate(doc, previo);
  else for (const [ruta, contenido] of NOTAS_INICIALES) crearNota(doc, ruta, contenido);
  historial.recordar(doc);
  const importadas = importar(doc);
  guardar(doc);
  doc.destroy();

  return {
    importadas,
    carpetaNotas,
    id: leerOCrear(path.join(datos, 'id.txt'), () => crypto.randomBytes(8).toString('hex')),
    leerEstado: () => fs.readFileSync(estado),
    guardar,
  };
}
