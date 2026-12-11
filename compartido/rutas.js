// Nombres de nota seguros: la ruta de cada nota termina siendo un archivo .md
// en el disco del servidor, así que tiene que servir en Windows, Mac y Linux.
const RESERVADOS = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i;

function limpiarSegmento(segmento) {
  let s = segmento
    .replace(/[\u0000-\u001f\u007f<>:"|?*\[\]#^]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  s = Array.from(s).slice(0, 60).join('');
  s = s.replace(/^[.\s]+|[.\s]+$/g, '').replace(/(\.md)+$/i, '').replace(/[.\s]+$/, '');
  return RESERVADOS.test(s) ? `_${s}` : s;
}

export function limpiarRuta(ruta) {
  const partes = String(ruta ?? '')
    .normalize('NFC')
    .split(/[/\\]+/)
    .map(limpiarSegmento)
    .filter(Boolean)
    .slice(0, 8);
  return partes.join('/') || 'Sin título';
}

export const nombreDe = (ruta) => ruta.slice(ruta.lastIndexOf('/') + 1);
export const carpetaDe = (ruta) => ruta.slice(0, Math.max(0, ruta.lastIndexOf('/')));
