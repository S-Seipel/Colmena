// El diálogo "Proyecto nuevo": se elige la plantilla, el cliente, el nombre y qué servicios lleva
// (con quién los hace), y se crea la carpeta con su ficha, sus servicios y sus tareas.
// Los servicios de la plantilla se tildan o destildan; además se pueden agregar otros a mano.
import { crearNota } from '../compartido/boveda.js';
import { PLANTILLA_EJEMPLO, RUTA_PLANTILLA_EJEMPLO, crearProyecto, plantillasDe } from '../compartido/plantillas.js';
import { leerBoveda, tramo } from '../compartido/proyectos.js';
import { plano } from '../compartido/tareas.js';
import { $, elemento } from './ui.js';

/** doc(): la bóveda.  equipo(): nombres de las cuentas.  alCrear(carpeta, fichaId): se llama al terminar. */
export function prepararProyectoNuevo({ doc, equipo, alCrear, avisar }) {
  const dialogo = $('#dialogo-proyecto-nuevo');
  const formulario = $('#form-proyecto');
  let plantillas = [];

  const plantillaElegida = () => plantillas.find((p) => p.id === $('#proyecto-plantilla').value) ?? plantillas[0];

  // Una fila: casilla, nombre y quién lo hace. "quitar" solo en los que se agregaron a mano.
  function filaDeServicio(nombre, { marcado, responsable = '', quitar = false }) {
    const nombres = equipo();
    const marca = elemento('input', { type: 'checkbox', checked: marcado });
    const selector = elemento('select', {}, elemento('option', { value: '', textContent: 'Sin asignar' }),
      ...nombres.map((n) => elemento('option', { value: n, textContent: n })));
    selector.value = nombres.find((n) => plano(n) === plano(responsable)) ?? '';
    selector.disabled = !marcado;
    selector.setAttribute('aria-label', `Responsable de ${nombre}`);
    marca.onchange = () => { selector.disabled = !marca.checked; };
    const fila = elemento('div', { className: 'fila-servicio' }, elemento('label', {}, marca, nombre), selector);
    if (quitar) {
      fila.classList.add('propio');
      fila.append(elemento('button', {
        type: 'button', className: 'quitar', textContent: '×', title: 'Quitar este servicio', ariaLabel: `Quitar ${nombre}`,
        onclick: () => { fila.remove(); $('#servicio-nuevo').focus(); },
      }));
    }
    fila.dataset.servicio = nombre;
    return fila;
  }

  const filas = () => [...$('#proyecto-servicios').querySelectorAll('.fila-servicio')];
  const yaEsta = (nombre) => filas().find((fila) => plano(fila.dataset.servicio) === plano(nombre));

  function pintarServicios() {
    const { plantilla, nombre } = plantillaElegida();
    $('#error-proyecto').textContent = '';
    const delaPlantilla = $('#servicios-plantilla');
    if (!plantilla.servicios.length) {
      delaPlantilla.replaceChildren(elemento('p', { className: 'ayuda',
        textContent: `La plantilla «${nombre}» no tiene servicios. Agregá los de este proyecto acá abajo.` }));
    } else {
      delaPlantilla.replaceChildren(...plantilla.servicios.map((s) =>
        filaDeServicio(s.nombre, { marcado: !s.opcional, responsable: s.responsable })));
    }
    // Un servicio agregado a mano que la plantilla nueva también trae pasa a ser el de la plantilla.
    for (const fila of [...$('#servicios-propios').children]) {
      const repetido = [...delaPlantilla.children].find((f) => f.dataset.servicio && plano(f.dataset.servicio) === plano(fila.dataset.servicio));
      if (repetido) {
        repetido.querySelector('input').checked = true;
        repetido.querySelector('select').disabled = false;
        repetido.querySelector('select').value = fila.querySelector('select').value;
        fila.remove();
      }
    }
    // Sugerencias: los servicios que ya se usaron en otros proyectos y todavía no están en la lista.
    const usados = new Set(filas().map((f) => plano(f.dataset.servicio)));
    const conocidos = new Map();
    for (const s of leerBoveda(doc()).servicios) if (!usados.has(plano(s.nombre))) conocidos.set(plano(s.nombre), s.nombre);
    $('#lista-servicios-nuevos').replaceChildren(...[...conocidos.values()].map((n) => elemento('option', { value: n })));
  }

  function agregarServicio() {
    const campo = $('#servicio-nuevo');
    const escrito = campo.value.replace(/\s+/g, ' ').trim();
    if (!escrito) { campo.focus(); return; }
    const nombre = tramo(escrito);
    const existente = yaEsta(nombre);
    if (existente) {
      // Ya estaba: se lo tilda en vez de duplicarlo.
      existente.querySelector('input').checked = true;
      existente.querySelector('select').disabled = false;
      $('#error-proyecto').textContent = `«${existente.dataset.servicio}» ya está en la lista; lo dejé tildado.`;
    } else {
      $('#error-proyecto').textContent = '';
      $('#servicios-propios').append(filaDeServicio(nombre, { marcado: true, quitar: true }));
    }
    campo.value = '';
    campo.focus();
  }

  function pintarCarpeta() {
    const cliente = $('#proyecto-cliente').value.trim();
    const nombre = $('#proyecto-nombre').value.trim();
    $('#proyecto-carpeta').textContent = cliente && nombre ? `Se guarda en Clientes/${tramo(cliente)}/${tramo(nombre)}` : '';
  }

  function pintar() {
    plantillas = plantillasDe(doc());
    $('#proyecto-sin-plantilla').hidden = plantillas.length > 0;
    $('#proyecto-campos').hidden = plantillas.length === 0;
    $('#crear-proyecto').hidden = plantillas.length === 0;
    $('#error-proyecto').textContent = '';
    if (!plantillas.length) return;
    $('#fila-plantilla').hidden = plantillas.length < 2;
    $('#proyecto-plantilla').replaceChildren(...plantillas.map((p) => elemento('option', { value: p.id, textContent: p.nombre })));
    $('#lista-clientes').replaceChildren(
      ...[...new Set(leerBoveda(doc()).proyectos.map((p) => p.cliente).filter(Boolean))].map((c) => elemento('option', { value: c })));
    pintarServicios();
    pintarCarpeta();
  }

  $('#proyecto-plantilla').onchange = pintarServicios;
  $('#agregar-servicio').onclick = agregarServicio;
  // Enter en el campo agrega el servicio; no crea el proyecto.
  $('#servicio-nuevo').onkeydown = (evento) => {
    if (evento.key === 'Enter') { evento.preventDefault(); agregarServicio(); }
  };
  $('#proyecto-cliente').oninput = pintarCarpeta;
  $('#proyecto-nombre').oninput = pintarCarpeta;

  $('#crear-plantilla').onclick = () => {
    crearNota(doc(), RUTA_PLANTILLA_EJEMPLO, PLANTILLA_EJEMPLO);
    avisar('Listo: la plantilla está en la nota «Plantillas/Proyecto de cliente». Editala cuando quieras.');
    pintar();
  };

  formulario.onsubmit = (evento) => {
    evento.preventDefault();
    const elegida = plantillaElegida();
    if (!elegida) return;
    const escritoSinAgregar = $('#servicio-nuevo').value.trim();
    if (escritoSinAgregar) agregarServicio();   // lo que quedó escrito sin tocar «Agregar» también cuenta
    const servicios = filas()
      .filter((fila) => fila.querySelector('input').checked)
      .map((fila) => ({ nombre: fila.dataset.servicio, responsable: fila.querySelector('select').value }));
    // Un cliente que ya existe se escribe como estaba ("aurora" y "Aurora" son el mismo): así no se parten sus proyectos.
    const escrito = $('#proyecto-cliente').value.replace(/\s+/g, ' ').trim();
    const existente = leerBoveda(doc()).proyectos.find((p) => p.cliente && plano(p.cliente) === plano(escrito));
    try {
      const hecho = crearProyecto(doc(), elegida.plantilla, {
        cliente: existente?.cliente ?? escrito, nombre: $('#proyecto-nombre').value, servicios,
      });
      dialogo.close();
      alCrear(hecho);
    } catch (error) {
      $('#error-proyecto').textContent = error.message;
    }
  };

  return {
    mostrar() {
      formulario.reset();
      $('#servicios-propios').replaceChildren();
      pintar();
      dialogo.showModal();
      ($('#proyecto-sin-plantilla').hidden ? $('#proyecto-cliente') : $('#crear-plantilla')).focus();
    },
  };
}
