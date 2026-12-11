// La "bóveda" es un único documento de Yjs con todas las notas del equipo.
// Cada nota es un Y.Map { ruta: string, texto: Y.Text, borrada?: number }.
import * as Y from 'yjs';
import { limpiarRuta, nombreDe } from './rutas.js';

export const NOMBRE_DOC = 'colmena';

export const notasDe = (doc) => doc.getMap('notas');

// Cualquier miembro puede escribir en el documento: lo que no sea una nota se ignora.
const esNota = (n) =>
  n instanceof Y.Map && typeof n.get('ruta') === 'string' && n.get('texto') instanceof Y.Text;
export const notaDe = (doc, id) => {
  const nota = notasDe(doc).get(id);
  return esNota(nota) ? nota : null;
};

function nuevoId() {
  // getRandomValues (y no randomUUID) porque también anda por http:// en la red local.
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function listarNotas(doc, { borradas = false } = {}) {
  const lista = [];
  for (const [id, nota] of notasDe(doc)) {
    if (!esNota(nota) || Boolean(nota.get('borrada')) !== borradas) continue;
    lista.push({ id, ruta: nota.get('ruta'), texto: nota.get('texto') });
  }
  return lista.sort((a, b) => a.ruta.localeCompare(b.ruta, 'es', { numeric: true }));
}

/** Devuelve la ruta pedida, o "ruta 2", "ruta 3"... si ya está ocupada. */
export function rutaLibre(doc, ruta, exceptoId = null) {
  const base = limpiarRuta(ruta);
  const usadas = new Set(
    listarNotas(doc).filter((n) => n.id !== exceptoId).map((n) => n.ruta.toLowerCase()),
  );
  let candidata = base;
  for (let i = 2; usadas.has(candidata.toLowerCase()); i++) candidata = `${base} ${i}`;
  return candidata;
}

export function crearNota(doc, ruta, contenido = '') {
  const id = nuevoId();
  doc.transact(() => {
    const nota = new Y.Map();
    nota.set('ruta', rutaLibre(doc, ruta));
    nota.set('texto', new Y.Text(contenido));
    notasDe(doc).set(id, nota);
  });
  return id;
}

export function borrarNota(doc, id) {
  notaDe(doc, id)?.set('borrada', Date.now());
}

export function restaurarNota(doc, id) {
  const nota = notaDe(doc, id);
  if (!nota) return;
  doc.transact(() => {
    nota.set('ruta', rutaLibre(doc, nota.get('ruta'), id));
    nota.delete('borrada');
  });
}

// --- Enlaces [[así]] -------------------------------------------------------

export const PATRON_ENLACE = /\[\[([^[\]\n]+?)\]\]/g;

/** "Carpeta/Nota#Sección|texto visible" -> { destino, seccion, alias } */
export function partirEnlace(interior) {
  const barra = interior.indexOf('|');
  const antes = (barra < 0 ? interior : interior.slice(0, barra)).trim();
  const alias = barra < 0 ? '' : interior.slice(barra + 1).trim();
  const numeral = antes.indexOf('#');
  return {
    destino: (numeral < 0 ? antes : antes.slice(0, numeral)).trim(),
    seccion: numeral < 0 ? '' : antes.slice(numeral),
    alias,
  };
}

export function resolverEnlace(destino, notas) {
  const buscado = destino.replace(/\.md$/i, '').normalize('NFC').toLowerCase();
  if (!buscado) return null;
  const exacta = notas.find((n) => n.ruta.toLowerCase() === buscado);
  if (exacta) return exacta;
  return (
    notas
      .filter((n) => nombreDe(n.ruta).toLowerCase() === buscado)
      .sort((a, b) => a.ruta.length - b.ruta.length)[0] ?? null
  );
}

function enlacesDe(contenido) {
  return Array.from(contenido.matchAll(PATRON_ENLACE), (m) => ({
    indice: m.index,
    interior: m[1],
    ...partirEnlace(m[1]),
  }));
}

/** Pares [desde, hasta] de notas conectadas, sin repetir (para el grafo). */
export function enlacesEntre(notas) {
  const pares = new Map();
  for (const nota of notas) {
    for (const { destino } of enlacesDe(nota.texto.toString())) {
      const otra = resolverEnlace(destino, notas);
      if (otra && otra.id !== nota.id) pares.set([nota.id, otra.id].sort().join(), [nota.id, otra.id]);
    }
  }
  return [...pares.values()];
}

export function notasQueEnlazan(doc, id) {
  const notas = listarNotas(doc);
  return notas.filter(
    (n) =>
      n.id !== id &&
      enlacesDe(n.texto.toString()).some((e) => resolverEnlace(e.destino, notas)?.id === id),
  );
}

/** Renombra o mueve una nota y actualiza los [[enlaces]] que apuntaban a ella. */
export function renombrarNota(doc, id, rutaPedida) {
  const nota = notaDe(doc, id);
  if (!nota) return null;
  const antes = listarNotas(doc);
  const ruta = rutaLibre(doc, rutaPedida, id);
  if (ruta === nota.get('ruta')) return ruta;

  const nombre = nombreDe(ruta);
  const nombreRepetido = antes.some(
    (n) => n.id !== id && nombreDe(n.ruta).toLowerCase() === nombre.toLowerCase(),
  );

  doc.transact(() => {
    for (const otra of antes) {
      const apuntan = enlacesDe(otra.texto.toString()).filter(
        (e) => resolverEnlace(e.destino, antes)?.id === id,
      );
      // De atrás para adelante, así las posiciones anteriores no se corren.
      for (const e of apuntan.reverse()) {
        const nuevo = e.destino.includes('/') || nombreRepetido ? ruta : nombre;
        const desde = e.indice + 2 + e.interior.indexOf(e.destino);
        otra.texto.delete(desde, e.destino.length);
        otra.texto.insert(desde, nuevo);
      }
    }
    nota.set('ruta', ruta);
  });
  return ruta;
}
