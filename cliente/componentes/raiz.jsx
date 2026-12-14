// Todo junto: el ingreso, la app y los diálogos.
import { useLayoutEffect } from 'preact/hooks';
import { cerrarLateral } from '../acciones.js';
import { estado } from '../estado.js';
import { Centro } from './centro.jsx';
import { Avisos, DialogoEquipo, DialogoGrafo, DialogoHistorial, DialogoRuta } from './dialogos.jsx';
import { Ingreso } from './ingreso.jsx';
import { Lateral } from './lateral.jsx';
import { DialogoProyectoNuevo } from './proyecto-nuevo.jsx';
import { DialogoProyectos } from './proyectos.jsx';
import { DialogoTablero } from './tablero.jsx';

export function Raiz() {
  const dentro = estado.dentro.value;
  const lateral = estado.lateral.value;
  const modo = estado.modo.value;
  const plegado = estado.lateralPlegado.value;
  const ancho = estado.anchoLateral.value;
  // El CSS mira estas dos marcas en <body>.
  useLayoutEffect(() => { document.body.dataset.modo = modo; }, [modo]);
  useLayoutEffect(() => { document.body.classList.toggle('con-lateral', lateral); }, [lateral]);
  useLayoutEffect(() => { document.documentElement.style.setProperty('--ancho-lateral', `${ancho}px`); }, [ancho]);

  const rutaAbierta = estado.rutaAbierta.value;
  useLayoutEffect(() => {
    const nombre = rutaAbierta?.split('/').pop();
    document.title = nombre ? `${nombre} - Colmena` : 'Colmena';
  }, [rutaAbierta]);

  return (
    <>
      <Ingreso />
      <div id="app" hidden={!dentro} class={plegado ? 'plegado' : undefined}>
        {dentro && (
          <>
            <Lateral />
            <div id="velo" hidden={!lateral} onClick={cerrarLateral} />
            <Centro />
          </>
        )}
      </div>
      <DialogoRuta />
      <DialogoEquipo />
      <DialogoHistorial />
      <DialogoTablero />
      <DialogoProyectos />
      <DialogoProyectoNuevo />
      <DialogoGrafo />
      <Avisos />
    </>
  );
}
