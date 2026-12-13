// Atajos para el DOM, para los módulos que dibujan a mano (grafo, historial).
export const $ = (selector) => document.querySelector(selector);

export function elemento(etiqueta, props = {}, ...hijos) {
  const e = Object.assign(document.createElement(etiqueta), props);
  e.append(...hijos);
  return e;
}
