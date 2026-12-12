// Una tarea es una nota común con un encabezado al principio:
//
//   ---
//   tipo: tarea
//   estado: en curso
//   responsable: Ana
//   servicio: Landing
//   vence: 2026-12-20
//   ---
//   # Preparar la demo
//
// Así sigue siendo un .md que Obsidian entiende, y el tablero no necesita nada
// aparte: lee estos campos de las notas, que ya están en el documento compartido.

export const ESTADOS = Object.freeze([
  { id: 'por hacer', nombre: 'Por hacer' },
  { id: 'en curso', nombre: 'En curso' },
  { id: 'esperando cliente', nombre: 'Esperando al cliente' },
  { id: 'hecho', nombre: 'Hecho' },
]);

const CLAVES = ['tipo', 'estado', 'responsable', 'servicio', 'vence'];
const ENCABEZADO = /^---\n([\s\S]*?)\n---(?=\n|$)/; // el mismo que ya oculta la vista

export const plano = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Acepta variantes ("Hecha", "en progreso", "esperando") y deja siempre uno de los cuatro estados. */
export function normalizarEstado(valor) {
  const v = plano(valor ?? '');
  if (['hecho', 'hecha', 'listo', 'lista', 'terminado', 'terminada', 'completado', 'completada', 'done'].includes(v)) return 'hecho';
  if (['en curso', 'en progreso', 'haciendo', 'doing'].includes(v)) return 'en curso';
  if (['esperando cliente', 'esperando al cliente', 'esperando', 'esperando respuesta', 'en espera', 'bloqueado', 'bloqueada'].includes(v)) {
    return 'esperando cliente';
  }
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
export const escribirValor = (valor) => (/[:#"'[\]{}&*!|>%@`,]|^\s|\s$/.test(valor) ? JSON.stringify(valor) : valor);

function camposDe(cuerpo) {
  const campos = new Map();
  for (const linea of cuerpo.split('\n')) {
    const m = /^([\p{L}_-]+):[ \t]*(.*)$/u.exec(linea);
    // Si una clave se repite (dos personas la cambiaron a la vez) vale la primera, igual para todos.
    if (m && !campos.has(m[1].toLowerCase())) campos.set(m[1].toLowerCase(), leerValor(m[2]));
  }
  return campos;
}

/** Los campos del encabezado como un Map (claves en minúscula), o null si la nota no tiene encabezado. */
export function camposDelEncabezado(texto) {
  const m = ENCABEZADO.exec(texto);
  return m ? camposDe(m[1]) : null;
}

/** La tarea que describen esos campos: { estado, responsable, servicio, vence }; null si no es una tarea. */
export function tareaDeCampos(campos) {
  if (!campos || plano(campos.get('tipo') ?? '') !== 'tarea') return null;
  return {
    estado: normalizarEstado(campos.get('estado')),
    responsable: (campos.get('responsable') ?? '').trim(),
    servicio: (campos.get('servicio') ?? '').trim(),
    vence: fechaValida(campos.get('vence')),
  };
}

/** { estado, responsable, servicio, vence } si el texto es una tarea; null si no. */
export const leerTarea = (texto) => tareaDeCampos(camposDelEncabezado(texto));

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

/** Cambia un campo ("estado", "responsable", "servicio" o "vence") del encabezado de una nota. */
export function ponerCampo(ytexto, clave, valor) {
  if (!['estado', 'responsable', 'servicio', 'vence'].includes(clave)) throw new Error(`Campo desconocido: ${clave}`);
  const limpio = clave === 'estado' ? normalizarEstado(valor) : clave === 'vence' ? fechaValida(valor) : String(valor ?? '').trim();
  ytexto.doc.transact(() => ponerCampoEn(ytexto, clave, limpio));
}

/** Convierte una nota en tarea. No cambia nada si ya lo es. */
export function hacerTarea(ytexto, { estado = 'por hacer', responsable = '', servicio = '', vence = '' } = {}) {
  if (leerTarea(ytexto.toString())) return;
  ytexto.doc.transact(() => {
    ponerCampoEn(ytexto, 'tipo', 'tarea');
    ponerCampoEn(ytexto, 'estado', normalizarEstado(estado));
    if (responsable) ponerCampoEn(ytexto, 'responsable', responsable);
    if (servicio.trim()) ponerCampoEn(ytexto, 'servicio', servicio.trim());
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
export function textoDeTarea(titulo, { estado = 'por hacer', responsable = '', servicio = '', vence = '' } = {}) {
  const lineas = ['tipo: tarea', `estado: ${normalizarEstado(estado)}`];
  if (responsable) lineas.push(`responsable: ${escribirValor(responsable)}`);
  if (servicio.trim()) lineas.push(`servicio: ${escribirValor(servicio.trim())}`);
  if (fechaValida(vence)) lineas.push(`vence: ${vence}`);
  return `---\n${lineas.join('\n')}\n---\n# ${titulo}\n\n`;
}
