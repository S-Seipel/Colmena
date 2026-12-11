// Versiones anteriores de cada nota: datos/historial/<id>/<momento>.md
//
// Cada versión es cómo estaba la nota ANTES de un cambio. Se guarda una como
// mucho cada 5 minutos, y siempre que alguien borre una parte grande, de un
// golpe o de a poco.
import fs from 'node:fs';
import path from 'node:path';
import * as Y from 'yjs';
import { notasDe, listarNotas } from '../compartido/boveda.js';
import { leerSiExiste, escribirSeguro } from './archivos.js';

const CADA = 5 * 60_000;
const PEDAZO = 40; // borrar menos que esto entre dos guardados es corregir
const esMucho = (borrado, antes) => borrado > Math.min(1000, Math.max(80, antes.length * 0.3));
const PATRON_ID = /^[a-f0-9]{20}$/; // el id termina siendo una carpeta

export function abrirHistorial(datos, { ahora = Date.now } = {}) {
  const carpeta = path.join(datos, 'historial');
  const vistas = new Map(); // id -> { texto, momento } la última vez que se guardó
  const ultimaVersion = new Map(); // id -> cuándo se hizo la última versión
  const borrados = new Map(); // id -> letras borradas desde el último guardado
  const tandas = new Map(); // id -> cómo estaba antes de que empezaran a borrar

  const archivoDe = (id, momento) => path.join(carpeta, id, `${momento}.md`);

  /** Momentos guardados de una nota, del más nuevo al más viejo. */
  function momentos(id) {
    if (!PATRON_ID.test(id)) return [];
    try {
      return fs.readdirSync(path.join(carpeta, id))
        .filter((n) => /^\d+\.md$/.test(n))
        .map((n) => Number(n.slice(0, -3)))
        .sort((a, b) => b - a);
    } catch (error) {
      if (error.code === 'ENOENT') return [];
      throw error;
    }
  }

  const leer = (id, momento) =>
    PATRON_ID.test(id) ? leerSiExiste(archivoDe(id, momento))?.toString() ?? null : null;

  // Se quedan las 60 más nuevas y, de lo anterior, una por día (200 en total).
  function podar(id) {
    const dias = new Set();
    let quedan = 0;
    for (const momento of momentos(id)) {
      const dia = Math.floor(momento / 86_400_000);
      if (quedan < 200 && (quedan < 60 || !dias.has(dia))) quedan++;
      else fs.rmSync(archivoDe(id, momento), { force: true });
      dias.add(dia);
    }
  }

  function agregar(id, texto, momento) {
    if (!PATRON_ID.test(id) || !texto.trim()) return;
    const [ultimo] = momentos(id);
    if (ultimo !== undefined && leer(id, ultimo) === texto) return;
    fs.mkdirSync(path.join(carpeta, id), { recursive: true });
    while (fs.existsSync(archivoDe(id, momento))) momento++;
    escribirSeguro(archivoDe(id, momento), texto);
    ultimaVersion.set(id, ahora());
    podar(id);
  }

  const todas = (doc) => [...listarNotas(doc), ...listarNotas(doc, { borradas: true })];

  return {
    /** Al arrancar: anota cómo está todo, sin guardar nada todavía. */
    recordar(doc) {
      for (const { id, texto } of todas(doc)) vistas.set(id, { texto: texto.toString(), momento: ahora() });
    },

    /** Cuenta lo que se va borrando en el documento abierto. */
    observar(doc) {
      notasDe(doc).observeDeep((eventos) => {
        for (const { target, path: [id], delta } of eventos) {
          if (!(target instanceof Y.Text)) continue;
          const letras = delta.reduce((suma, cambio) => suma + (cambio.delete ?? 0), 0);
          if (letras) borrados.set(id, (borrados.get(id) ?? 0) + letras);
        }
      });
    },

    /** Se llama en cada guardado. */
    registrar(doc) {
      for (const { id, texto: ytexto } of todas(doc)) {
        const texto = ytexto.toString();
        const borrado = borrados.get(id) ?? 0;
        borrados.delete(id);
        const antes = vistas.get(id);
        if (antes?.texto === texto) continue;
        if (antes) {
          // Varios borrados seguidos forman una tanda: importa cómo estaba al empezar.
          let tanda = borrado >= PEDAZO ? tandas.get(id) ?? { ...antes, borrado: 0 } : null;
          if (tanda) tanda.borrado += borrado;
          if (tanda && esMucho(tanda.borrado, tanda.texto)) {
            agregar(id, tanda.texto, tanda.momento);
            tanda = null;
          }
          if (esMucho(borrado, antes.texto) || ahora() - (ultimaVersion.get(id) ?? 0) >= CADA) {
            agregar(id, antes.texto, antes.momento);
          }
          if (tanda) tandas.set(id, tanda);
          else tandas.delete(id);
        }
        vistas.set(id, { texto, momento: ahora() });
      }
    },

    guardarAhora: (id, texto) => agregar(id, texto, ahora()),
    lista: (id) => momentos(id).map((momento) => ({ momento, largo: leer(id, momento)?.length ?? 0 })),
    leer,
  };
}
