// El diálogo "Proyecto nuevo": se elige la plantilla, el cliente, el nombre y qué servicios lleva
// (con quién los hace), y se crea la carpeta con su ficha, sus servicios y sus tareas.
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

  function pintarServicios() {
    const { plantilla, nombre } = plantillaElegida();
    const caja = $('#proyecto-servicios');
    $('#error-proyecto').textContent = '';
    if (!plantilla.servicios.length) {
      caja.replaceChildren(elemento('legend', { textContent: 'Servicios y quién los hace' }),
        elemento('p', { textContent: `La plantilla «${nombre}» no tiene servicios. Agregale títulos como «## Servicio: Landing».` }));
      $('#crear-proyecto').disabled = true;
      return;
    }
    $('#crear-proyecto').disabled = false;
    const nombres = equipo();
    caja.replaceChildren(
      elemento('legend', { textContent: 'Servicios y quién los hace' }),
      ...plantilla.servicios.map((s, i) => {
        const marca = elemento('input', { type: 'checkbox', id: `servicio-${i}`, checked: !s.opcional });
        const selector = elemento('select', {}, elemento('option', { value: '', textContent: 'Sin asignar' }),
          ...nombres.map((n) => elemento('option', { value: n, textContent: n })));
        selector.value = nombres.find((n) => plano(n) === plano(s.responsable)) ?? '';
        selector.disabled = !marca.checked;
        selector.setAttribute('aria-label', `Responsable de ${s.nombre}`);
        marca.onchange = () => { selector.disabled = !marca.checked; };
        const fila = elemento('div', { className: 'fila-servicio' },
          elemento('label', { htmlFor: marca.id }, marca, s.nombre), selector);
        fila.dataset.servicio = s.nombre;
        return fila;
      }));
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
    const servicios = [...$('#proyecto-servicios').querySelectorAll('.fila-servicio')]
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
      pintar();
      dialogo.showModal();
      ($('#proyecto-sin-plantilla').hidden ? $('#proyecto-cliente') : $('#crear-plantilla')).focus();
    },
  };
}
