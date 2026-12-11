// El mapa de las notas y sus [[enlaces]]. Cada nota es una celda.
import { enlacesEntre } from '../compartido/boveda.js';
import { nombreDe } from '../compartido/rutas.js';
import { $ } from './ui.js';
import { acomodar } from './acomodar.js';

const SVG = 'http://www.w3.org/2000/svg';
function crear(etiqueta, atributos = {}) {
  const e = document.createElementNS(SVG, etiqueta);
  for (const [k, v] of Object.entries(atributos)) e.setAttribute(k, v);
  return e;
}
const hexagono = (r) =>
  Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i - Math.PI / 2;
    return `${(r * Math.cos(a)).toFixed(1)},${(r * Math.sin(a)).toFixed(1)}`;
  }).join(' ');

let caja = null; // lo que se ve: { x, y, ancho, alto }

export function mostrarGrafo({ notas, actual, presentes, abrir }) {
  const dialogo = $('#dialogo-grafo');
  const svg = $('#grafo');
  const indice = new Map(notas.map((n, i) => [n.id, i]));
  const pares = enlacesEntre(notas).map(([a, b]) => [indice.get(a), indice.get(b)]);
  const lugares = acomodar(notas.length, pares);
  const vecinos = notas.map(() => new Set());
  for (const [a, b] of pares) { vecinos[a].add(b); vecinos[b].add(a); }

  $('#grafo-ayuda').textContent = pares.length
    ? `${notas.length} notas y ${pares.length} ${pares.length === 1 ? 'enlace' : 'enlaces'}`
    : 'Enlazá notas escribiendo [[ para verlas conectadas.';

  const lineas = pares.map(([a, b]) =>
    crear('line', { x1: lugares[a].x, y1: lugares[a].y, x2: lugares[b].x, y2: lugares[b].y }));

  const celdas = notas.map((nota, i) => {
    const radio = 8 + Math.min(10, vecinos[i].size * 1.5);
    const g = crear('g', {
      transform: `translate(${lugares[i].x} ${lugares[i].y})`,
      tabindex: 0,
      role: 'button',
      'aria-label': nota.ruta,
      class: ['celda-nota', nota.id === actual && 'actual', (vecinos[i].size > 2 || notas.length <= 80) && 'con-nombre']
        .filter(Boolean).join(' '),
    });
    const forma = crear('polygon', { points: hexagono(radio) });
    const quien = presentes.get(nota.id);
    if (quien) forma.style.stroke = quien;
    const texto = crear('text', { y: radio + 13, 'text-anchor': 'middle' });
    texto.textContent = nombreDe(nota.ruta);
    g.append(forma, texto);

    const resaltar = (si) => {
      svg.classList.toggle('resaltando', si);
      for (const j of [i, ...vecinos[i]]) celdas[j].classList.toggle('cerca', si);
      pares.forEach(([a, b], k) => lineas[k].classList.toggle('cerca', si && (a === i || b === i)));
    };
    g.addEventListener('pointerenter', () => resaltar(true));
    g.addEventListener('pointerleave', () => resaltar(false));
    g.addEventListener('focus', () => resaltar(true));
    g.addEventListener('blur', () => resaltar(false));
    const ir = () => { dialogo.close(); abrir(nota.id); };
    g.addEventListener('click', ir);
    g.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      ir();
    });
    return g;
  });

  svg.classList.remove('resaltando');
  svg.replaceChildren(...lineas, ...celdas);
  dialogo.showModal();
  centrar(lugares);
  $('#grafo-centrar').onclick = () => centrar(lugares);
}

function mirar() {
  $('#grafo').setAttribute('viewBox', `${caja.x} ${caja.y} ${caja.ancho} ${caja.alto}`);
}

function centrar(lugares) {
  const xs = lugares.map((p) => p.x);
  const ys = lugares.map((p) => p.y);
  const marco = $('#grafo').getBoundingClientRect();
  // Con pocas notas no se agranda de más.
  const ancho = Math.max(Math.max(0, ...xs) - Math.min(0, ...xs) + 140, marco.width * 0.7);
  const alto = Math.max(Math.max(0, ...ys) - Math.min(0, ...ys) + 100, marco.height * 0.7);
  const cx = (Math.max(...xs, 0) + Math.min(...xs, 0)) / 2;
  const cy = (Math.max(...ys, 0) + Math.min(...ys, 0)) / 2;
  caja = { x: cx - ancho / 2, y: cy - alto / 2, ancho, alto };
  mirar();
}

/** Punto de la pantalla -> punto del dibujo. */
function enDibujo(x, y) {
  return new DOMPoint(x, y).matrixTransform($('#grafo').getScreenCTM().inverse());
}

function acercar(factor, x, y) {
  const centro = x === undefined ? { x: caja.x + caja.ancho / 2, y: caja.y + caja.alto / 2 } : enDibujo(x, y);
  const ancho = Math.min(40_000, Math.max(120, caja.ancho * factor));
  const f = ancho / caja.ancho;
  caja = { x: centro.x - (centro.x - caja.x) * f, y: centro.y - (centro.y - caja.y) * f, ancho, alto: caja.alto * f };
  mirar();
}

export function prepararGrafo() {
  const svg = $('#grafo');
  $('#grafo-mas').onclick = () => acercar(0.8);
  $('#grafo-menos').onclick = () => acercar(1.25);
  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    acercar(e.deltaY > 0 ? 1.12 : 0.89, e.clientX, e.clientY);
  }, { passive: false });

  // Arrastrar el fondo mueve el mapa; con dos dedos se acerca.
  const dedos = new Map();
  svg.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.celda-nota')) return;
    svg.setPointerCapture(e.pointerId);
    dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
  });
  svg.addEventListener('pointermove', (e) => {
    const antes = dedos.get(e.pointerId);
    if (!antes) return;
    const ahora = { x: e.clientX, y: e.clientY };
    if (dedos.size === 2) {
      const [, otro] = [...dedos].find(([id]) => id !== e.pointerId);
      const distancia = (p) => Math.hypot(p.x - otro.x, p.y - otro.y) || 1;
      acercar(distancia(antes) / distancia(ahora), (ahora.x + otro.x) / 2, (ahora.y + otro.y) / 2);
    } else {
      const a = enDibujo(antes.x, antes.y);
      const b = enDibujo(ahora.x, ahora.y);
      caja = { ...caja, x: caja.x - (b.x - a.x), y: caja.y - (b.y - a.y) };
      mirar();
    }
    dedos.set(e.pointerId, ahora);
  });
  for (const fin of ['pointerup', 'pointercancel']) svg.addEventListener(fin, (e) => dedos.delete(e.pointerId));
}
