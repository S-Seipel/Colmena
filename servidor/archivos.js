// Utilidades de archivos compartidas por el servidor y el comando de usuarios.
import fs from 'node:fs';
import crypto from 'node:crypto';

export function leerSiExiste(archivo) {
  try {
    return fs.readFileSync(archivo);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

// Escribe a un archivo temporal y renombra: un corte de luz no deja nada a medias.
export function escribirSeguro(archivo, contenido) {
  const temporal = fs.openSync(`${archivo}.tmp`, 'w', 0o600);
  try {
    fs.writeFileSync(temporal, contenido);
    fs.fsyncSync(temporal); // que llegue al disco antes de reemplazar al anterior
  } finally {
    fs.closeSync(temporal);
  }
  fs.renameSync(`${archivo}.tmp`, archivo);
}

export function leerOCrear(archivo, generar) {
  const actual = leerSiExiste(archivo)?.toString().trim();
  if (actual) return actual;
  const nuevo = generar();
  escribirSeguro(archivo, `${nuevo}\n`);
  return nuevo;
}

export function claveAleatoria() {
  const letras = 'abcdefghjkmnpqrstuvwxyz23456789';
  const grupo = () => Array.from({ length: 4 }, () => letras[crypto.randomInt(letras.length)]).join('');
  return `${grupo()}-${grupo()}-${grupo()}`;
}
