// Cosas chicas que usan varias pantallas.
export const $ = (selector) => document.querySelector(selector);

export function elemento(etiqueta, props = {}, ...hijos) {
  const e = Object.assign(document.createElement(etiqueta), props);
  e.append(...hijos);
  return e;
}

/** Un mensaje corto abajo de la pantalla, que se va solo. */
export function avisar(mensaje) {
  const aviso = elemento('p', { textContent: String(mensaje) });
  $('#avisos').append(aviso);
  setTimeout(() => aviso.remove(), 6000);
}
