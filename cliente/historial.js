// Ver cómo estaba una nota antes y volver a esa versión.
import { pedir } from './api.js';
import { $, elemento } from './ui.js';

/** Cambia solo el tramo distinto, para molestar lo menos posible a quien escribe. */
export function reemplazarTexto(ytexto, nuevo) {
  const viejo = ytexto.toString();
  const tope = Math.min(viejo.length, nuevo.length);
  let a = 0;
  while (a < tope && viejo[a] === nuevo[a]) a++;
  if (a && /[\uD800-\uDBFF]/.test(viejo[a - 1])) a--; // no partir un emoji
  let b = 0;
  while (b < tope - a && viejo[viejo.length - 1 - b] === nuevo[nuevo.length - 1 - b]) b++;
  if (b && /[\uDC00-\uDFFF]/.test(viejo[viejo.length - b])) b--;
  ytexto.doc.transact(() => {
    ytexto.delete(a, viejo.length - a - b);
    ytexto.insert(a, nuevo.slice(a, nuevo.length - b));
  });
}

const hora = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const dia = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short' });

function cuando(momento) {
  const fecha = new Date(momento);
  const hace = (dias) => new Date(Date.now() - dias * 86_400_000).toDateString() === fecha.toDateString();
  return `${hace(0) ? 'Hoy' : hace(1) ? 'Ayer' : dia.format(fecha)}, ${hora.format(fecha)}`;
}

export async function mostrarHistorial({ id, nombre, ytexto, puedeRestaurar }) {
  const dialogo = $('#dialogo-historial');
  const lista = $('#versiones');
  const muestra = $('#version-texto');
  const restaurar = $('#restaurar-version');
  const estado = $('#historial-estado');
  dialogo.querySelector('h2').textContent = `Historial de ${nombre}`;
  lista.replaceChildren();
  muestra.replaceChildren();
  restaurar.disabled = true;
  restaurar.hidden = true;
  estado.textContent = 'Buscando versiones…';
  dialogo.showModal();

  let elegida = null;
  async function ver(version, boton) {
    for (const otro of lista.querySelectorAll('button')) otro.removeAttribute('aria-current');
    boton.setAttribute('aria-current', 'true');
    restaurar.disabled = true;
    try {
      const { texto } = await pedir(`historial/${id}/${version.momento}`);
      if (boton.getAttribute('aria-current') !== 'true') return; // ya eligió otra
      elegida = texto;
      // Se resalta lo que la nota de hoy ya no tiene: eso es lo que se recupera.
      const deHoy = new Set(ytexto.toString().split('\n'));
      muestra.replaceChildren(...texto.split('\n').flatMap((linea) =>
        [linea.trim() && !deHoy.has(linea) ? elemento('mark', { textContent: linea }) : linea, '\n']));
      restaurar.disabled = false;
      estado.textContent = 'Resaltado: lo que ya no está en la nota.';
    } catch (error) {
      estado.textContent = error.message;
    }
  }

  restaurar.onclick = async () => {
    restaurar.disabled = true;
    try {
      await pedir(`historial/${id}`, { metodo: 'POST' }); // lo de ahora también queda guardado
      reemplazarTexto(ytexto, elegida);
      dialogo.close();
    } catch (error) {
      estado.textContent = error.message;
      restaurar.disabled = false;
    }
  };

  try {
    const versiones = await pedir(`historial/${id}`);
    restaurar.hidden = !puedeRestaurar || !versiones.length;
    estado.textContent = versiones.length ? '' : 'Todavía no hay versiones anteriores de esta nota.';
    const botones = versiones.map((v) => {
      const boton = elemento('button', { type: 'button' }, cuando(v.momento),
        elemento('small', { textContent: `${v.largo.toLocaleString('es-AR')} letras` }));
      boton.onclick = () => ver(v, boton);
      return boton;
    });
    lista.replaceChildren(...botones);
    botones[0]?.click();
  } catch (error) {
    estado.textContent = error.message;
  }
}
