// Busca en GitHub Releases si hay una versión de Colmena más nueva que la instalada.
// No descarga ni instala nada por su cuenta: solo avisa y manda al navegador a bajar el instalador.

const VERSION = /^v?(\d+)\.(\d+)\.(\d+)$/;

/** "v0.4.1" -> [0, 4, 1]. Devuelve null si no es una versión de tres números. */
export function leerVersion(texto) {
  const partes = VERSION.exec(String(texto ?? '').trim());
  return partes ? [Number(partes[1]), Number(partes[2]), Number(partes[3])] : null;
}

/** -1 si a es más vieja que b, 0 si son iguales, 1 si a es más nueva. */
export function compararVersiones(a, b) {
  const x = leerVersion(a);
  const y = leerVersion(b);
  if (!x || !y) throw new Error(`No pude comparar las versiones "${a}" y "${b}".`);
  for (let i = 0; i < 3; i += 1) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  return 0;
}

/** El "dueño/repositorio" de GitHub que figura en el package.json, o null. */
export function repositorioDe(paquete) {
  const crudo = typeof paquete?.repository === 'string' ? paquete.repository : paquete?.repository?.url;
  const texto = String(crudo ?? '').trim();
  const completo = /github\.com[/:]([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/.exec(texto);
  const corto = /^(?:github:)?([A-Za-z0-9_-]+)\/([A-Za-z0-9_.-]+)$/.exec(texto);
  const partes = completo ?? corto;
  return partes ? `${partes[1]}/${partes[2]}` : null;
}

/** Solo se abren direcciones de la sección Releases del repositorio de Colmena. */
export function esDescargaDe(url, repo) {
  try {
    const destino = new URL(url);
    return (
      destino.protocol === 'https:' &&
      destino.hostname === 'github.com' &&
      !destino.port &&
      !destino.username &&
      !destino.password &&
      destino.pathname.toLowerCase().startsWith(`/${repo.toLowerCase()}/releases/`)
    );
  } catch {
    return false;
  }
}

/** El archivo que corresponde a esta computadora, o null si no hay instalador para ella. */
export function elegirInstalador(archivos, plataforma, arquitectura) {
  const sufijo =
    plataforma === 'darwin' ? (arquitectura === 'arm64' ? '-mac-arm64.dmg' : '-mac-x64.dmg') : plataforma === 'win32' ? '-win-x64.exe' : null;
  if (!sufijo || !Array.isArray(archivos)) return null;
  return archivos.find((a) => typeof a?.name === 'string' && a.name.startsWith('Colmena-') && a.name.endsWith(sufijo)) ?? null;
}

/**
 * Pregunta cuál es la última versión publicada. Devuelve uno de:
 *   { estado: 'nueva', version, pagina, descarga, archivo }   descarga y archivo pueden ser null (se usa la página)
 *       archivo = { nombre, url, tamano, sha256 }: el instalador de esta computadora, con lo necesario para verificarlo
 *   { estado: 'al-dia', version }
 *   { estado: 'sin-publicaciones' }
 * o tira un error en castellano que se le puede mostrar a la persona.
 */
export async function buscarActualizacion({ repo, versionActual, plataforma, arquitectura, buscar = fetch, base = 'https://api.github.com' }) {
  let respuesta;
  try {
    respuesta = await buscar(`${base}/repos/${repo}/releases/latest`, {
      signal: AbortSignal.timeout(8000),
      headers: { accept: 'application/vnd.github+json' },
    });
  } catch {
    throw new Error('No pude conectarme a GitHub para buscar versiones nuevas. Revisá tu conexión a internet.');
  }
  if (respuesta.status === 404) return { estado: 'sin-publicaciones' };
  if (respuesta.status === 403 || respuesta.status === 429) {
    throw new Error('GitHub no me dejó consultar ahora porque se hicieron demasiados pedidos. Probá de nuevo en un rato.');
  }
  if (!respuesta.ok) throw new Error(`GitHub respondió con un error (${respuesta.status}). Probá de nuevo más tarde.`);

  let datos;
  try {
    datos = await respuesta.json();
  } catch {
    throw new Error('GitHub respondió algo que no entendí. Probá de nuevo más tarde.');
  }
  const publicada = leerVersion(datos?.tag_name)?.join('.');
  if (!publicada) throw new Error('La última publicación no tiene un número de versión que pueda leer.');
  if (compararVersiones(publicada, versionActual) <= 0) return { estado: 'al-dia', version: publicada };

  const pagina = esDescargaDe(datos.html_url, repo) ? datos.html_url : `https://github.com/${repo}/releases/latest`;
  const instalador = elegirInstalador(datos.assets, plataforma, arquitectura);
  const descarga = instalador && esDescargaDe(instalador.browser_download_url, repo) ? instalador.browser_download_url : null;
  // GitHub calcula el sha256 de cada archivo publicado; con eso se comprueba lo que se baja.
  const sha256 = /^sha256:([0-9a-f]{64})$/.exec(String(instalador?.digest ?? ''))?.[1] ?? null;
  const tamano = Number.isInteger(instalador?.size) && instalador.size > 0 ? instalador.size : null;
  const archivo = descarga ? { nombre: instalador.name, url: descarga, tamano, sha256 } : null;
  return { estado: 'nueva', version: publicada, pagina, descarga, archivo };
}
