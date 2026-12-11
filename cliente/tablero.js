// El tablero: una columna por estado, con una tarjeta por tarea.
// Las tarjetas se arrastran de una columna a otra; en pantallas táctiles y con teclado
// están los botones ‹ y › de cada tarjeta.
import { ESTADOS } from '../compartido/tareas.js';
import { carpetaDe, nombreDe } from '../compartido/rutas.js';
import { elemento } from './ui.js';

const formatoDia = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' });

function hoy() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function diaCorto(iso) {
  const [anio, mes, dia] = iso.split('-').map(Number);
  return formatoDia.format(new Date(anio, mes - 1, dia)).replace('.', '');
}

/**
 * contenedor: dónde se dibuja.  abrir(id), mover(id, estado), crear(titulo, estado): lo que pasa al tocar.
 * celda(usuario) y colorDe(nombre): cómo se dibuja una persona.
 */
export function crearTablero({ contenedor, abrir, mover, crear, celda, colorDe }) {
  let arrastrado = null; // id de la tarjeta que se está moviendo
  let enEspera = null; // lo que llegó mientras se arrastraba
  let firma = '';
  const columnas = new Map();

  ESTADOS.forEach((estado, indice) => {
    const cuenta = elemento('span', { className: 'cuenta' });
    const campo = elemento('input', {
      type: 'text', maxLength: 120, placeholder: 'Añadir tarea…', autocomplete: 'off',
      ariaLabel: `Añadir una tarea a ${estado.nombre}`,
    });
    const formulario = elemento('form', { className: 'nueva-tarea' }, campo);
    formulario.onsubmit = (evento) => {
      evento.preventDefault();
      const titulo = campo.value.trim();
      if (!titulo) return;
      campo.value = '';
      crear(titulo, estado.id);
    };
    const lista = elemento('div', { className: 'tarjetas' });
    const seccion = elemento('section', { className: 'columna' },
      elemento('h3', {}, estado.nombre, cuenta), formulario, lista);
    seccion.setAttribute('aria-label', estado.nombre);

    seccion.addEventListener('dragover', (evento) => {
      if (!arrastrado) return;
      evento.preventDefault(); // sin esto el navegador no deja soltar acá
      evento.dataTransfer.dropEffect = 'move';
      seccion.classList.add('sobre');
    });
    seccion.addEventListener('dragleave', (evento) => {
      if (!seccion.contains(evento.relatedTarget)) seccion.classList.remove('sobre');
    });
    seccion.addEventListener('drop', (evento) => {
      evento.preventDefault();
      seccion.classList.remove('sobre');
      const id = arrastrado;
      arrastrado = null;
      if (id) mover(id, estado.id);
    });

    columnas.set(estado.id, { seccion, lista, cuenta, indice });
  });
  contenedor.replaceChildren(...[...columnas.values()].map((c) => c.seccion));

  function tarjeta(tarea, indice) {
    const botonMover = (hacia, texto, clase) => {
      const boton = elemento('button', { type: 'button', className: `texto ${clase}`, textContent: texto, onclick: () => mover(tarea.id, ESTADOS[hacia].id) });
      boton.dataset.foco = clase;
      boton.setAttribute('aria-label', `Mover "${nombreDe(tarea.ruta)}" a ${ESTADOS[hacia].nombre}`);
      return boton;
    };

    const titulo = elemento('button', { type: 'button', className: 'titulo', textContent: nombreDe(tarea.ruta), onclick: () => abrir(tarea.id) });
    titulo.dataset.foco = 'titulo';

    const partes = [titulo];
    if (carpetaDe(tarea.ruta)) partes.push(elemento('small', { textContent: carpetaDe(tarea.ruta) }));

    const pie = [];
    if (tarea.responsable) {
      pie.push(celda({ name: tarea.responsable, color: colorDe(tarea.responsable) }),
        elemento('span', { className: 'quien', textContent: tarea.responsable }));
    }
    if (tarea.vence) {
      const vencida = tarea.vence < hoy() && tarea.estado !== 'hecho';
      pie.push(elemento('span', {
        className: vencida ? 'vence vencida' : 'vence',
        textContent: `${vencida ? 'Venció' : 'Vence'} ${diaCorto(tarea.vence)}`,
      }));
    }
    if (pie.length) partes.push(elemento('div', { className: 'pie-tarjeta' }, ...pie));

    const botones = [];
    if (indice > 0) botones.push(botonMover(indice - 1, '‹', 'izq'));
    if (indice < ESTADOS.length - 1) botones.push(botonMover(indice + 1, '›', 'der'));
    partes.push(elemento('div', { className: 'mover' }, ...botones));

    const caja = elemento('div', { className: 'tarjeta', draggable: true }, ...partes);
    caja.dataset.id = tarea.id;
    caja.addEventListener('dragstart', (evento) => {
      arrastrado = tarea.id;
      evento.dataTransfer.effectAllowed = 'move';
      evento.dataTransfer.setData('text/plain', nombreDe(tarea.ruta)); // Firefox no arrastra sin algún dato
      caja.classList.add('arrastrando');
    });
    caja.addEventListener('dragend', () => {
      arrastrado = null;
      caja.classList.remove('arrastrando');
      for (const { seccion } of columnas.values()) seccion.classList.remove('sobre');
      if (enEspera) {
        const datos = enEspera;
        enEspera = null;
        pintar(datos);
      }
    });
    return caja;
  }

  /** porEstado: Map estado -> lista de tareas, como la arma tareasPorEstado. */
  function pintar(porEstado) {
    if (arrastrado) {
      enEspera = porEstado; // redibujar ahora cortaría el arrastre
      return;
    }
    const nueva = JSON.stringify([hoy(), [...porEstado]]); // con el día: a medianoche las tareas pasan a vencidas
    if (nueva === firma) return;
    firma = nueva;

    // Si el foco estaba en una tarjeta, vuelve al mismo botón de la tarjeta (esté donde esté ahora).
    const activo = document.activeElement;
    const foco = contenedor.contains(activo) ? { id: activo.closest('.tarjeta')?.dataset.id, cual: activo.dataset.foco } : null;

    for (const [estado, { lista, cuenta }] of columnas) {
      const tareas = porEstado.get(estado) ?? [];
      cuenta.textContent = tareas.length;
      const indice = ESTADOS.findIndex((e) => e.id === estado);
      lista.replaceChildren(...(tareas.length
        ? tareas.map((t) => tarjeta(t, indice))
        : [elemento('p', { className: 'vacia', textContent: 'Sin tareas' })]));
    }

    if (foco?.id) {
      const tarjetaNueva = contenedor.querySelector(`.tarjeta[data-id="${foco.id}"]`);
      (tarjetaNueva?.querySelector(`[data-foco="${foco.cual}"]`) ?? tarjetaNueva?.querySelector('.titulo'))?.focus();
    }
  }

  return { pintar };
}
