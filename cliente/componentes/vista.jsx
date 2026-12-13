// La nota ya convertida a HTML, a la derecha del editor, y las notas que la enlazan.
import { useLayoutEffect, useRef } from 'preact/hooks';
import { notaDe } from '../../compartido/boveda.js';
import { abrir, seguirEnlace } from '../acciones.js';
import { estado } from '../estado.js';
import { tildarTarea } from '../vista.js';

/** Pinta el HTML en `contenedor` sin tocar las imágenes ya cargadas (si no, parpadean con cada tecla). */
function pintar(contenedor, html, bloques) {
  const nuevo = Object.assign(document.createElement('template'), { innerHTML: html }).content;
  const cargadas = new Map([...contenedor.querySelectorAll('img')].map((i) => [i.getAttribute('src'), i]));
  for (const imagen of nuevo.querySelectorAll('img')) {
    const vieja = cargadas.get(imagen.getAttribute('src'));
    if (!vieja) continue;
    cargadas.delete(imagen.getAttribute('src'));
    vieja.alt = imagen.alt;
    imagen.replaceWith(vieja);
  }
  contenedor.replaceChildren(nuevo);

  if (!bloques.size) return;
  const nota = notaDe(estado.doc, estado.abierta.value);
  for (const codigo of contenedor.querySelectorAll('pre > code[class^="language-"]')) {
    const dibujar = bloques.get(codigo.className.slice('language-'.length));
    if (!dibujar) continue;
    const caja = Object.assign(document.createElement('div'), { className: 'bloque-plugin' });
    try {
      dibujar(codigo.textContent, caja, { ruta: nota.get('ruta'), texto: nota.get('texto').toString() });
      codigo.parentElement.replaceWith(caja);
    } catch (error) {
      console.error(error); // se muestra el bloque como código
    }
  }
}

export function Vista() {
  const raiz = useRef(null);
  const contenido = useRef(null);
  const id = estado.abierta.value;
  const html = estado.htmlAbierto.value;
  const bloques = estado.bloques.value;
  // Un plugin puede dibujar algo que depende de otras notas: con bloques, se repinta a cada cambio.
  const tic = bloques.size ? estado.version.value : 0;
  const enlazan = estado.enlazanAbierta.value;

  useLayoutEffect(() => { raiz.current.scrollTop = 0; }, [id]);
  useLayoutEffect(() => { pintar(contenido.current, html, bloques); }, [id, html, bloques, tic]);

  const alTocar = (evento) => {
    const enlace = evento.target.closest('a.enlace-nota');
    if (enlace) {
      evento.preventDefault();
      seguirEnlace(enlace.dataset.destino);
    } else if (evento.target.matches('input[data-linea]')) {
      tildarTarea(notaDe(estado.doc, id).get('texto'), Number(evento.target.dataset.linea), evento.target.checked);
    }
  };

  return (
    <article id="vista" ref={raiz}>
      <div id="contenido" ref={contenido} onClick={alTocar} />
      <div id="enlazan">
        {enlazan.length > 0 && <h2>Notas que enlazan a esta</h2>}
        {enlazan.map((n) => <button key={n.id} class="texto" onClick={() => abrir(n.id)}>{n.ruta}</button>)}
      </div>
    </article>
  );
}
