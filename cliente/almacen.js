// El almacenamiento del navegador puede estar bloqueado: la app anda igual.
export function leer(clave, almacen = 'localStorage') {
  try { return globalThis[almacen].getItem(clave); } catch { return null; }
}

export function anotar(clave, valor, almacen = 'localStorage') {
  try {
    if (valor == null) globalThis[almacen].removeItem(clave);
    else globalThis[almacen].setItem(clave, valor);
  } catch { /* sin almacenamiento */ }
}

/** Lo guardado como JSON, o `porDefecto` si no hay nada o está dañado. */
export function leerJson(clave, porDefecto) {
  try { return JSON.parse(leer(clave)) ?? porDefecto; } catch { return porDefecto; }
}
