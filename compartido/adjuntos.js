// Archivos adjuntos: nombres y enlaces, usado por el cliente y el servidor.

// Solo estos se muestran dentro de una nota; cualquier otro se descarga.
export const IMAGENES = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
};

export const PATRON_ADJUNTO = /^[a-f0-9]{12}-[a-z0-9-]{1,40}(\.[a-z0-9]{1,8})?$/;

export const extensionDe = (nombre) => /\.([a-z0-9]{1,8})$/i.exec(nombre)?.[1].toLowerCase() ?? '';
export const esImagen = (nombre) => Object.hasOwn(IMAGENES, extensionDe(nombre));

/** "Captura de pantalla.PNG" -> "captura-de-pantalla" */
export function baseDe(nombre) {
  const sinExtension = String(nombre).replace(/\.[a-z0-9]{1,8}$/i, '');
  const base = sinExtension
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 40)
    .replace(/^-+|-+$/g, '');
  return base || 'archivo';
}

/** El texto Markdown que se escribe en la nota. */
export function enlaceA(nombreOriginal, archivo) {
  const texto = String(nombreOriginal).replace(/[[\]()\s]+/g, ' ').trim() || 'archivo';
  return `${esImagen(archivo) ? '!' : ''}[${texto}](adjuntos/${archivo})`;
}
