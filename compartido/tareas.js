// Una tarea es una nota común con un encabezado al principio:
//
//   ---
//   tipo: tarea
//   estado: en curso
//   responsable: Ana
//   vence: 2026-12-20
//   ---
//   # Preparar la demo
//
// Así sigue siendo un .md que Obsidian entiende, y el tablero no necesita nada
// aparte: lee estos campos de las notas, que ya están en el documento compartido.
import { listarNotas } from './boveda.js';

export const ESTADOS = Object.freeze([
  { id: 'por hacer', nombre: 'Por hacer' },
  { id: 'en curso', nombre: 'En curso' },
  { id: 'hecho', nombre: 'Hecho' },
]);

const CLAVES = ['tipo', 'estado', 'responsable', 'vence'];
const ENCABEZADO = /^---\n([\s\S]*?)\n---(?=\n|$)/; // el mismo que ya oculta la vista

const plano = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Acepta variantes ("Hecha", "en progreso") y deja siempre uno de los tres estados. */
export function normalizarEstado(valor) {
  const v = plano(valor ?? '');
  if (['hecho', 'hecha', 'listo', 'lista', 'terminado', 'terminada', 'completado', 'completada', 'done'].includes(v)) return 'hecho';
  if (['en curso', 'en progreso', 'haciendo', 'doing'].includes(v)) return 'en curso';
  return 'por hacer';
}

function fechaValida(valor) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor ?? '');
  if (!m) return '';
  const f = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return f.getUTCFullYear() === +m[1] && f.getUTCMonth() === +m[2] - 1 && f.getUTCDate() === +m[3] ? valor : '';
}

function leerValor(crudo) {
  const v = crudo.trim();
  if (v.startsWith('"')) {
    try {
      const texto = JSON.parse(v);
      if (typeof texto === 'string') return texto;
    } catch { /* queda como está */ }
  }
  if (v.length >= 2 && v.startsWith("'") && v.endsWith("'")) return v.slice(1, -1).replace(/''/g, "'");
  return v;
}

// Un nombre con ":" o "#" rompería el encabezado: se escribe entre comillas.
const escribirValor = (valor) => (/[:#"'[\]{}&*!|>%@`,]|^\s|\s$/.test(valor) ? JSON.stringify(valor) : valor);

function camposDe(cuerpo) {
  const campos = new Map();
  for (const linea of cuerpo.split('\n')) {
    const m = /^([\p{L}_-]+):[ \t]*(.*)$/u.exec(linea);
    // Si una clave se repite (dos personas la cambiaron a la vez) vale la primera, igual para todos.
    if (m && !campos.has(m[1].toLowerCase())) campos.set(m[1].toLowerCase(), leerValor(m[2]));
  }
  return campos;
}

/** { estado, responsable, vence } si el texto es una tarea; null si no. */
export function leerTarea(texto) {
  const m = ENCABEZADO.exec(texto);
  if (!m) return null;
  const campos = camposDe(m[1]);
  if (plano(campos.get('tipo') ?? '') !== 'tarea') return null;
  return {
    estado: normalizarEstado(campos.get('estado')),
    responsable: campos.get('responsable') ?? '',
    vence: fechaValida(campos.get('vence')),
  };
}

const porVencimiento = (a, b) =>
  (a.vence || '9999').localeCompare(b.vence || '9999') || a.ruta.localeCompare(b.ruta, 'es', { numeric: true });

/** Las tareas vivas del equipo, agrupadas por estado y ordenadas por fecha. */
export function tareasPorEstado(doc) {
  const columnas = new Map(ESTADOS.map((e) => [e.id, []]));
  for (const nota of listarNotas(doc)) {
    const tarea = leerTarea(nota.texto.toString());
    if (tarea) columnas.get(tarea.estado).push({ id: nota.id, ruta: nota.ruta, ...tarea });
  }
  for (const lista of columnas.values()) lista.sort(porVencimiento);
  return columnas;
}

// --- Escribir ----------------------------------------------------------------

/** Las líneas del encabezado con su posición en el texto, o null si no hay encabezado. */
function lineasDelEncabezado(texto) {
  const m = ENCABEZADO.exec(texto);
  if (!m) return null;
  const lineas = [];
  let desde = 4; // después de "---\n"
  for (const linea of m[1].split('\n')) {
    lineas.push({ desde, largo: linea.length, clave: /^([\p{L}_-]+):/u.exec(linea)?.[1].toLowerCase() ?? null });
    desde += linea.length + 1;
  }
  return { lineas, cuerpo: m[1], largoTotal: m[0].length };
}

/**
 * Cambia un campo del encabezado sin tocar el resto del texto. Con valor vacío lo saca.
 * Se reescribe la línea entera, con su salto de línea: si dos personas lo cambian a la vez
 * quedan dos líneas, todos ven la primera y el próximo cambio deja una sola.
 */
function ponerCampoEn(ytexto, clave, valor) {
  const texto = ytexto.toString();
  const nueva = valor === '' ? null : `${clave}: ${escribirValor(valor)}`;
  const enc = lineasDelEncabezado(texto);

  if (!enc) {
    if (nueva) ytexto.insert(0, `---\n${nueva}\n---\n`);
    return;
  }
  const mias = enc.lineas.filter((l) => l.clave === clave);
  if (nueva && mias.length === 1 && texto.slice(mias[0].desde, mias[0].desde + mias[0].largo) === nueva) return;

  const sacar = nueva ? mias.slice(1) : mias;
  const quedan = enc.lineas.length - sacar.length + (nueva && !mias.length ? 1 : 0);
  if (quedan <= 0) {
    // No va a quedar ninguna línea: el encabezado se va entero, con el salto que le sigue.
    ytexto.delete(0, enc.largoTotal + (texto[enc.largoTotal] === '\n' ? 1 : 0));
    return;
  }
  // De atrás para adelante: así las posiciones de las que faltan no se corren.
  for (const l of [...sacar].reverse()) {
    const ultima = l.desde + l.largo === 4 + enc.cuerpo.length;
    if (ultima) ytexto.delete(l.desde - 1, l.largo + 1); // con el salto de línea de antes
    else ytexto.delete(l.desde, l.largo + 1); // con el salto de después
  }
  if (!nueva) return;
  const primera = mias[0]; // las que se sacaron están después: su posición no cambió
  // Siempre con su salto de línea: si dos personas escriben a la vez en el mismo lugar,
  // cada una deja su línea entera y no se mezclan en una sola.
  if (primera) {
    ytexto.delete(primera.desde, primera.largo + 1);
    ytexto.insert(primera.desde, `${nueva}\n`);
  } else if (enc.cuerpo.trim() === '') {
    ytexto.insert(4, nueva); // el encabezado estaba vacío: ya tiene el salto de línea
  } else {
    ytexto.insert(4 + enc.cuerpo.length + 1, `${nueva}\n`);
  }
}

/** Cambia un campo ("estado", "responsable" o "vence") de una tarea. */
export function ponerCampo(ytexto, clave, valor) {
  if (!['estado', 'responsable', 'vence'].includes(clave)) throw new Error(`Campo desconocido: ${clave}`);
  const limpio = clave === 'estado' ? normalizarEstado(valor) : clave === 'vence' ? fechaValida(valor) : String(valor ?? '').trim();
  ytexto.doc.transact(() => ponerCampoEn(ytexto, clave, limpio));
}

/** Convierte una nota en tarea. No cambia nada si ya lo es. */
export function hacerTarea(ytexto, { estado = 'por hacer', responsable = '', vence = '' } = {}) {
  if (leerTarea(ytexto.toString())) return;
  ytexto.doc.transact(() => {
    ponerCampoEn(ytexto, 'tipo', 'tarea');
    ponerCampoEn(ytexto, 'estado', normalizarEstado(estado));
    if (responsable) ponerCampoEn(ytexto, 'responsable', responsable);
    if (fechaValida(vence)) ponerCampoEn(ytexto, 'vence', vence);
  });
}

/** Deja de ser tarea: saca los campos y, si el encabezado queda vacío, también el encabezado. */
export function quitarTarea(ytexto) {
  ytexto.doc.transact(() => {
    for (const clave of CLAVES) {
      // Se repite por si la clave quedó duplicada.
      for (let i = 0; i < 5 && lineasDelEncabezado(ytexto.toString())?.lineas.some((l) => l.clave === clave); i++) {
        ponerCampoEn(ytexto, clave, '');
      }
    }
  });
}

/** El texto de una tarea nueva. */
export function textoDeTarea(titulo, { estado = 'por hacer', responsable = '', vence = '' } = {}) {
  const lineas = ['tipo: tarea', `estado: ${normalizarEstado(estado)}`];
  if (responsable) lineas.push(`responsable: ${escribirValor(responsable)}`);
  if (fechaValida(vence)) lineas.push(`vence: ${vence}`);
  return `---\n${lineas.join('\n')}\n---\n# ${titulo}\n\n`;
}
