// La ventana de proyectos: cada proyecto con sus servicios, quién los hace y cómo van.
import { elemento } from './ui.js';
import { diaCorto, hoy } from './tablero.js';

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

/**
 * contenedor: dónde se dibuja.  abrirNota(id), verTablero(carpeta, servicio) y asignar(carpeta, servicio, nombre):
 * lo que pasa al tocar.  celda(usuario) y colorDe(nombre): cómo se dibuja una persona.
 */
export function crearProyectos({ contenedor, abrirNota, verTablero, asignar, celda, colorDe }) {
  let firma = '';

  function fila(proyecto, servicio, nombres) {
    const sin = servicio.nombre === '';
    const partes = [];
    const nombreServicio = elemento('button', {
      type: 'button', className: 'texto nombre-servicio', textContent: sin ? 'Sin servicio' : servicio.nombre,
      title: 'Ver sus tareas en el tablero', onclick: () => verTablero(proyecto.carpeta, servicio.nombre),
    });
    partes.push(nombreServicio);

    if (!sin) {
      const todos = [...new Set([...nombres, ...(servicio.responsable ? [servicio.responsable] : [])])];
      const selector = elemento('select', {}, elemento('option', { value: '', textContent: 'Sin responsable' }),
        ...todos.map((n) => elemento('option', { value: n, textContent: n })));
      selector.value = servicio.responsable;
      selector.dataset.clave = `${proyecto.carpeta}|${servicio.nombre}`;
      selector.setAttribute('aria-label', `Responsable de ${servicio.nombre}`);
      selector.onchange = () => asignar(proyecto.carpeta, servicio.nombre, selector.value);
      partes.push(elemento('span', { className: 'responsable' },
        servicio.responsable ? celda({ name: servicio.responsable, color: colorDe(servicio.responsable) }) : '', selector));
    }

    const avance = elemento('span', { className: 'avance' },
      elemento('progress', { max: servicio.total || 1, value: servicio.hechas, ariaLabel: `${servicio.hechas} de ${servicio.total} tareas hechas` }),
      elemento('span', { textContent: servicio.total ? `${servicio.hechas} de ${servicio.total}` : 'Sin tareas' }));
    partes.push(avance);

    const marcas = [];
    if (servicio.esperando) {
      marcas.push(elemento('span', { className: 'etiqueta espera', textContent: `${servicio.esperando} ${servicio.esperando === 1 ? 'espera' : 'esperan'} al cliente` }));
    }
    if (servicio.vencidas) marcas.push(elemento('span', { className: 'etiqueta vencida', textContent: plural(servicio.vencidas, 'vencida', 'vencidas') }));
    if (servicio.proxima && !servicio.vencidas) marcas.push(elemento('span', { className: 'etiqueta', textContent: `Próxima: ${diaCorto(servicio.proxima)}` }));
    partes.push(elemento('span', { className: 'etiquetas' }, ...marcas));
    return elemento('li', { className: 'servicio' }, ...partes);
  }

  function tarjeta(proyecto, nombres) {
    const titulo = elemento('button', { type: 'button', className: 'titulo', textContent: proyecto.nombre, onclick: () => abrirNota(proyecto.id) });
    const marcas = [];
    if (proyecto.esperando) {
      marcas.push(elemento('span', { className: 'etiqueta espera', textContent: `${proyecto.esperando} ${proyecto.esperando === 1 ? 'espera' : 'esperan'} al cliente` }));
    }
    if (proyecto.vencidas) marcas.push(elemento('span', { className: 'etiqueta vencida', textContent: plural(proyecto.vencidas, 'vencida', 'vencidas') }));
    const avance = elemento('div', { className: 'avance-total' },
      elemento('progress', { max: proyecto.total || 1, value: proyecto.hechas, ariaLabel: `${proyecto.hechas} de ${proyecto.total} tareas hechas` }),
      elemento('span', { textContent: proyecto.total ? `${proyecto.hechas} de ${plural(proyecto.total, 'tarea hecha', 'tareas hechas')}` : 'Todavía sin tareas' }),
      ...marcas);
    const lista = proyecto.servicios.length
      ? elemento('ul', { className: 'servicios' }, ...proyecto.servicios.map((s) => fila(proyecto, s, nombres)))
      : elemento('p', { className: 'vacia', textContent: 'Todavía no tiene servicios ni tareas.' });
    const pie = elemento('div', { className: 'pie-proyecto' },
      elemento('button', { type: 'button', className: 'texto', textContent: 'Ver el tablero', onclick: () => verTablero(proyecto.carpeta, null) }),
      elemento('button', { type: 'button', className: 'texto', textContent: 'Abrir la ficha', onclick: () => abrirNota(proyecto.id) }));
    return elemento('article', { className: 'proyecto' }, titulo, avance, lista, pie);
  }

  /** resumen: lo que arma resumenDeProyectos.  nombres: las cuentas del equipo. */
  function pintar(resumen, nombres) {
    const nueva = JSON.stringify([hoy(), nombres, resumen]);
    if (nueva === firma) return;
    firma = nueva;

    const activo = document.activeElement;
    const foco = contenedor.contains(activo) ? activo.dataset.clave : null;

    if (!resumen.length) {
      contenedor.replaceChildren(elemento('div', { className: 'vacia' },
        elemento('strong', { textContent: 'Todavía no hay proyectos' }),
        elemento('span', { textContent: 'Un proyecto junta los servicios de un cliente, quién hace cada uno y sus tareas.' }),
        elemento('span', { textContent: 'Creá el primero con «Proyecto nuevo», arriba a la derecha.' })));
      return;
    }
    const clientes = new Map();
    for (const p of resumen) {
      if (!clientes.has(p.cliente)) clientes.set(p.cliente, []);
      clientes.get(p.cliente).push(p);
    }
    contenedor.replaceChildren(...[...clientes].map(([cliente, proyectos]) =>
      elemento('section', { className: 'cliente' },
        elemento('h3', {}, cliente || 'Sin cliente', elemento('span', { className: 'cuenta', textContent: plural(proyectos.length, 'proyecto', 'proyectos') })),
        elemento('div', { className: 'proyectos-cliente' }, ...proyectos.map((p) => tarjeta(p, nombres))))));

    if (foco) [...contenedor.querySelectorAll('select')].find((s) => s.dataset.clave === foco)?.focus();
  }

  return { pintar };
}
