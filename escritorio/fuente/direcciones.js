// La dirección del servidor, tal como la escribe una persona.
import os from 'node:os';

// Sin "http://" ni "https://": en una red de casa u oficina es http; un nombre de internet es https.
const esDeRedLocal = (escrito) => {
  const [anfitrion, puerto] = escrito.replace(/[/?#].*$/, '').split(/:(?=\d+$)/);
  return Boolean(puerto) || /^\d{1,3}(\.\d{1,3}){3}$/.test(anfitrion) || !anfitrion.includes('.') || /\.(local|lan|home|internal)$/i.test(anfitrion);
};

/** "192.168.1.23:3000" -> "http://192.168.1.23:3000". Tira un error en castellano si no sirve. */
export function normalizarDireccion(texto) {
  let escrito = String(texto ?? '').trim().slice(0, 300);
  if (!escrito) throw new Error('Escribí la dirección que te pasó tu equipo.');
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(escrito)) escrito = `${esDeRedLocal(escrito) ? 'http' : 'https'}://${escrito}`;
  let url;
  try {
    url = new URL(escrito);
  } catch {
    throw new Error('Esa dirección no parece válida. Se ve así: 192.168.1.23:3000');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('La dirección tiene que empezar con http:// o https://');
  }
  if (url.username || url.password) throw new Error('La dirección no puede llevar usuario ni clave.');
  return url.origin;
}

/**
 * Pregunta al servidor quién es. Devuelve la dirección final (por si pasó de http a https)
 * o tira un error que se le puede mostrar a la persona.
 */
export async function comprobarServidor(origen, buscar = fetch) {
  let respuesta;
  try {
    respuesta = await buscar(`${origen}/info`, {
      signal: AbortSignal.timeout(6000),
      redirect: 'follow',
      headers: { accept: 'application/json' },
    });
  } catch {
    throw new Error(
      `No pude conectarme a ${origen}. Revisá que la computadora del equipo tenga Colmena abierta, que estén en la misma red y que la dirección esté bien escrita.`,
    );
  }
  let info = null;
  try {
    if (respuesta.ok) info = await respuesta.json();
  } catch {
    // no era JSON
  }
  if (!info || typeof info.id !== 'string') throw new Error(`En ${origen} hay algo, pero no parece ser Colmena.`);
  // Si pasó de http a https, la dirección buena es la final. net.fetch a veces no informa la dirección final.
  return respuesta.url ? new URL(respuesta.url).origin : origen;
}

/** Las direcciones con las que otras computadoras de la misma red pueden entrar. */
export function direccionesDeRed(puerto) {
  return Object.values(os.networkInterfaces())
    .flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.'))
    .map((i) => `http://${i.address}:${puerto}`);
}
