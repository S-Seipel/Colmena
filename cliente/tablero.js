// El tablero: una columna por estado, con una tarjeta por tarea.
// Las tarjetas se arrastran de una columna a otra; en pantallas táctiles y con teclado
// están los botones ‹ y › de cada tarjeta.
// Agrupado por servicio o por persona, cada servicio o persona es un carril con sus cuatro columnas.
import { ESTADOS, plano } from '../compartido/tareas.js';
import { carpetaDe, nombreDe } from '../compartido/rutas.js';
import { elemento } from './ui.js';

const formatoDia = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' });

export function hoy() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function diaCorto(iso) {
  const [anio, mes, dia] = iso.split('-').map(Number);
  return formatoDia.format(new Date(anio, mes - 1, dia)).replace('.', '');
}

const SIN_NOMBRE = { servicio: 'Sin servicio', persona: 'Sin responsable' };

/**
 * contenedor: dónde se dibuja.  abrir(id), mover(id, estado), crear(titulo, estado, carril): lo que pasa al tocar.
 * carril es null sin agrupar, { servicio } agrupando por servicio y { responsable } agrupando por persona.
 * celda(usuario) y colorDe(nombre): cómo se dibuja una persona.
 */
export function crearTablero({ contenedor, abrir, mover, crear, celda, colorDe }) {
  let arrastrado = null; // id de la tarjeta que se está moviendo
  let enEspera = null; // lo que llegó mientras se arrastraba
  let firma = '';
  let construido = null; // 'columnas' o 'carriles': lo que hay dibujado ahora
  let columnas = new Map();
  let opciones = { agrupar: 'nada', proyectoFijo: false };

  const zonas = () => contenedor.querySelectorAll('.columna');
  const soltarSobre = (zona, estado) => {
    zona.addEventListener('dragover', (evento) => {
      if (!arrastrado) return;
      evento.preventDefault(); // sin esto el navegador no deja soltar acá
      evento.dataTransfer.dropEffect = 'move';
      zona.classList.add('sobre');
    });
    zona.addEventListener('dragleave', (evento) => {
      if (!zona.contains(evento.relatedTarget)) zona.classList.remove('sobre');
    });
    zona.addEventListener('drop', (evento) => {
      evento.preventDefault();
      zona.classList.remove('sobre');
      const id = arrastrado;
      arrastrado = null;
      if (id) mover(id, estado);
    });
  };

  function formulario(etiqueta, alEnviar, clave) {
    const campo = elemento('input', {
      type: 'text', maxLength: 120, placeholder: 'Añadir tarea…', autocomplete: 'off', ariaLabel: etiqueta,
    });
    campo.dataset.clave = clave;
    const form = elemento('form', { className: 'nueva-tarea' }, campo);
    form.onsubmit = (evento) => {
      evento.preventDefault();
      const titulo = campo.value.trim();
      if (!titulo) return;
      campo.value = '';
      alEnviar(titulo);
    };
    return form;
  }

  function armarColumnas() {
    columnas = new Map();
    for (const estado of ESTADOS) {
      const cuenta = elemento('span', { className: 'cuenta' });
      const lista = elemento('div', { className: 'tarjetas' });
      const seccion = elemento('section', { className: 'columna' },
        elemento('h3', {}, estado.nombre, cuenta),
        formulario(`Añadir una tarea a ${estado.nombre}`, (titulo) => crear(titulo, estado.id, null), estado.id),
        lista);
      seccion.setAttribute('aria-label', estado.nombre);
      soltarSobre(seccion, estado.id);
      columnas.set(estado.id, { lista, cuenta });
    }
    contenedor.classList.remove('agrupado');
    contenedor.replaceChildren(...[...columnas.values()].map((c) => c.lista.parentElement));
    construido = 'columnas';
  }

  function tarjeta(tarea) {
    const indice = ESTADOS.findIndex((e) => e.id === tarea.estado);
    const botonMover = (hacia, texto, clase) => {
      const boton = elemento('button', { type: 'button', className: `texto ${clase}`, textContent: texto, onclick: () => mover(tarea.id, ESTADOS[hacia].id) });
      boton.dataset.foco = clase;
      boton.setAttribute('aria-label', `Mover "${nombreDe(tarea.ruta)}" a ${ESTADOS[hacia].nombre}`);
      return boton;
    };

    const titulo = elemento('button', { type: 'button', className: 'titulo', textContent: nombreDe(tarea.ruta), onclick: () => abrir(tarea.id) });
    titulo.dataset.foco = 'titulo';

    const partes = [titulo];
    const contexto = [];
    if (tarea.proyecto) {
      if (!opciones.proyectoFijo) contexto.push(nombreDe(tarea.proyecto));
    } else if (carpetaDe(tarea.ruta)) {
      contexto.push(carpetaDe(tarea.ruta));
    }
    if (tarea.servicio && opciones.agrupar !== 'servicio') contexto.push(tarea.servicio);
    if (contexto.length) partes.push(elemento('small', { textContent: contexto.join(' · ') }));

    const pie = [];
    if (tarea.responsable && opciones.agrupar !== 'persona') {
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
      for (const zona of zonas()) zona.classList.remove('sobre');
      if (enEspera) {
        const datos = enEspera;
        enEspera = null;
        pintar(datos);
      }
    });
    return caja;
  }

  const vacia = () => elemento('p', { className: 'vacia', textContent: 'Sin tareas' });

  function pintarColumnas(tareas) {
    for (const estado of ESTADOS) {
      const { lista, cuenta } = columnas.get(estado.id);
      const deEstado = tareas.filter((t) => t.estado === estado.id);
      cuenta.textContent = deEstado.length;
      lista.replaceChildren(...(deEstado.length ? deEstado.map(tarjeta) : [vacia()]));
    }
  }

  /** Los carriles: { clave, nombre, carril, tareas } en orden, el de "sin ..." al final. */
  function carrilesDe(tareas, agrupar, extras) {
    const mapa = new Map();
    const carril = (nombre) => {
      const clave = plano(nombre);
      if (!mapa.has(clave)) {
        mapa.set(clave, { clave, nombre, tareas: [], carril: agrupar === 'servicio' ? { servicio: nombre } : { responsable: nombre } });
      }
      return mapa.get(clave);
    };
    for (const t of tareas) carril(agrupar === 'servicio' ? t.servicio : t.responsable).tareas.push(t);
    if (agrupar === 'servicio') for (const nombre of extras) if (nombre) carril(nombre);
    return [...mapa.values()].sort((a, b) =>
      (a.nombre === '') - (b.nombre === '') || a.nombre.localeCompare(b.nombre, 'es', { numeric: true }));
  }

  function pintarCarriles(tareas, extras) {
    const lista = carrilesDe(tareas, opciones.agrupar, extras);
    const nombreSin = SIN_NOMBRE[opciones.agrupar];
    const encabezados = elemento('div', { className: 'encabezados' }, ...ESTADOS.map((estado) =>
      elemento('h3', {}, estado.nombre, elemento('span', { className: 'cuenta', textContent: tareas.filter((t) => t.estado === estado.id).length }))));

    const carriles = lista.map(({ clave, nombre, carril, tareas: deCarril }) => {
      const hechas = deCarril.filter((t) => t.estado === 'hecho').length;
      const titulo = elemento('h3', {}, nombre || nombreSin,
        elemento('span', { className: 'cuenta', textContent: deCarril.length ? `${hechas} de ${deCarril.length}` : 'Sin tareas' }));
      const cabecera = elemento('header', { className: 'cabecera-carril' }, titulo,
        formulario(`Añadir una tarea a ${nombre || nombreSin}`, (texto) => crear(texto, 'por hacer', carril), `carril:${clave}`));
      const celdas = ESTADOS.map((estado) => {
        const deEstado = deCarril.filter((t) => t.estado === estado.id);
        const zona = elemento('div', { className: 'columna' }, elemento('div', { className: 'tarjetas' }, ...deEstado.map(tarjeta)));
        zona.setAttribute('aria-label', `${nombre || nombreSin}: ${estado.nombre}`);
        soltarSobre(zona, estado.id);
        return zona;
      });
      const seccion = elemento('section', { className: 'carril' }, cabecera, elemento('div', { className: 'cuadricula' }, ...celdas));
      seccion.dataset.clave = clave;
      return seccion;
    });

    const interior = elemento('div', { className: 'interior' }, encabezados,
      ...(carriles.length ? carriles : [vacia()]));
    contenedor.classList.add('agrupado');
    contenedor.replaceChildren(interior);
    columnas = new Map();
    construido = 'carriles';
  }

  /**
   * tareas: las que se ven, ya filtradas.  agrupar: 'nada', 'servicio' o 'persona'.
   * proyectoFijo: el tablero ya muestra un solo proyecto (no hace falta repetirlo en cada tarjeta).
   * extras: servicios que tienen que tener carril aunque no tengan tareas.
   */
  function pintar(datos) {
    if (arrastrado) {
      enEspera = datos; // redibujar ahora cortaría el arrastre
      return;
    }
    const { tareas, agrupar = 'nada', proyectoFijo = false, extras = [] } = datos;
    const nueva = JSON.stringify([hoy(), agrupar, proyectoFijo, extras, tareas]); // con el día: a medianoche las tareas pasan a vencidas
    if (nueva === firma) return;
    firma = nueva;
    opciones = { agrupar, proyectoFijo };

    // Lo que alguien estaba escribiendo o tocando se conserva aunque se redibuje.
    const activo = document.activeElement;
    const escritos = new Map([...contenedor.querySelectorAll('input[data-clave]')].map((i) => [i.dataset.clave, i.value]));
    const foco = contenedor.contains(activo)
      ? { id: activo.closest('.tarjeta')?.dataset.id, cual: activo.dataset.foco, clave: activo.dataset.clave }
      : null;

    if (agrupar === 'nada') {
      if (construido !== 'columnas') armarColumnas();
      pintarColumnas(tareas);
    } else {
      pintarCarriles(tareas, extras);
    }

    for (const campo of contenedor.querySelectorAll('input[data-clave]')) {
      if (escritos.get(campo.dataset.clave)) campo.value = escritos.get(campo.dataset.clave);
    }
    if (foco?.clave) {
      const campo = [...contenedor.querySelectorAll('input[data-clave]')].find((i) => i.dataset.clave === foco.clave);
      campo?.focus();
    } else if (foco?.id) {
      const tarjetaNueva = contenedor.querySelector(`.tarjeta[data-id="${foco.id}"]`);
      (tarjetaNueva?.querySelector(`[data-foco="${foco.cual}"]`) ?? tarjetaNueva?.querySelector('.titulo'))?.focus();
    }
  }

  armarColumnas();
  return { pintar };
}
