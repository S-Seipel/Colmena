// El tablero: una columna por estado, con una tarjeta por tarea.
// Las tarjetas se arrastran de una columna a otra; en pantallas táctiles y con teclado
// están los botones ‹ y › de cada tarjeta.
// Agrupado por servicio o por persona, cada servicio o persona es un carril con sus cuatro columnas.
import { useEffect, useReducer, useRef } from 'preact/hooks';
import { ESTADOS, plano } from '../../compartido/tareas.js';
import { carpetaDe, nombreDe } from '../../compartido/rutas.js';
import { abrirNotaDesde, crearTarea, moverTarea } from '../acciones.js';
import { anotar } from '../almacen.js';
import { diaCorto, hoy } from '../fechas.js';
import { estado } from '../estado.js';
import { CeldaDe, Dialogo, cerrar } from './comun.jsx';

const SIN_NOMBRE = { servicio: 'Sin servicio', persona: 'Sin responsable' };

function NuevaTarea({ etiqueta, alEnviar }) {
  const campo = useRef(null);
  const enviar = (evento) => {
    evento.preventDefault();
    const titulo = campo.current.value.trim();
    if (!titulo) return;
    campo.current.value = '';
    alEnviar(titulo);
  };
  return (
    <form class="nueva-tarea" onSubmit={enviar}>
      <input ref={campo} type="text" maxLength={120} placeholder="Añadir tarea…" autocomplete="off" aria-label={etiqueta} />
    </form>
  );
}

function Tarjeta({ tarea, opciones, arrastre, mover, abrir, recordarFoco }) {
  const indice = ESTADOS.findIndex((e) => e.id === tarea.estado);
  const contexto = [];
  if (tarea.proyecto) {
    if (!opciones.proyectoFijo) contexto.push(nombreDe(tarea.proyecto));
  } else if (carpetaDe(tarea.ruta)) {
    contexto.push(carpetaDe(tarea.ruta));
  }
  if (tarea.servicio && opciones.agrupar !== 'servicio') contexto.push(tarea.servicio);

  const vencida = tarea.vence && tarea.vence < hoy() && tarea.estado !== 'hecho';
  const conResponsable = tarea.responsable && opciones.agrupar !== 'persona';

  const botonMover = (hacia, texto, clase) => (
    <button
      type="button" class={`texto ${clase}`} data-foco={clase}
      aria-label={`Mover "${nombreDe(tarea.ruta)}" a ${ESTADOS[hacia].nombre}`}
      onClick={() => { recordarFoco(tarea.id, clase, tarea.estado); mover(tarea.id, ESTADOS[hacia].id); }}
    >{texto}</button>
  );

  return (
    <div
      class="tarjeta" draggable data-id={tarea.id}
      onDragStart={(evento) => {
        arrastre.actual = tarea.id;
        evento.dataTransfer.effectAllowed = 'move';
        evento.dataTransfer.setData('text/plain', nombreDe(tarea.ruta)); // Firefox no arrastra sin algún dato
        evento.currentTarget.classList.add('arrastrando');
      }}
      onDragEnd={(evento) => {
        evento.currentTarget.classList.remove('arrastrando');
        arrastre.terminar();
      }}
    >
      <button type="button" class="titulo" data-foco="titulo" onClick={() => abrir(tarea.id)}>{nombreDe(tarea.ruta)}</button>
      {contexto.length > 0 && <small>{contexto.join(' · ')}</small>}
      {(conResponsable || tarea.vence) && (
        <div class="pie-tarjeta">
          {conResponsable && <><CeldaDe nombre={tarea.responsable} /><span class="quien">{tarea.responsable}</span></>}
          {tarea.vence && <span class={vencida ? 'vence vencida' : 'vence'}>{vencida ? 'Venció' : 'Vence'} {diaCorto(tarea.vence)}</span>}
        </div>
      )}
      <div class="mover">
        {indice > 0 && botonMover(indice - 1, '‹', 'izq')}
        {indice < ESTADOS.length - 1 && botonMover(indice + 1, '›', 'der')}
      </div>
    </div>
  );
}

/** Donde se suelta una tarjeta: una columna (de un carril, si hay carriles). */
function Zona({ como: Etiqueta = 'div', estadoId, nombre, arrastre, mover, children }) {
  return (
    <Etiqueta
      class="columna" aria-label={nombre}
      onDragOver={(evento) => {
        if (!arrastre.actual) return;
        evento.preventDefault(); // sin esto el navegador no deja soltar acá
        evento.dataTransfer.dropEffect = 'move';
        evento.currentTarget.classList.add('sobre');
      }}
      onDragLeave={(evento) => {
        if (!evento.currentTarget.contains(evento.relatedTarget)) evento.currentTarget.classList.remove('sobre');
      }}
      onDrop={(evento) => {
        evento.preventDefault();
        evento.currentTarget.classList.remove('sobre');
        const id = arrastre.actual;
        arrastre.actual = null;
        if (id) mover(id, estadoId);
      }}
    >{children}</Etiqueta>
  );
}

const Vacia = () => <p class="vacia">Sin tareas</p>;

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

/**
 * tareas: las que se ven, ya filtradas.  agrupar: 'nada', 'servicio' o 'persona'.
 * proyectoFijo: el tablero ya muestra un solo proyecto (no hace falta repetirlo en cada tarjeta).
 * extras: servicios que tienen que tener carril aunque no tengan tareas.
 * abrir(id), mover(id, estado), crear(titulo, estado, carril): lo que pasa al tocar.
 */
export function Tablero(datos) {
  const arrastre = useRef({ actual: null });
  const ultimos = useRef(datos);
  const foco = useRef(null); // el botón de una tarjeta que se movió, para no perder el lugar con el teclado
  const [, redibujar] = useReducer((n) => n + 1, 0);

  // Redibujar en medio de un arrastre lo cortaría: se muestra lo de antes y, al soltar, lo nuevo.
  if (arrastre.current.actual) datos = ultimos.current;
  else ultimos.current = datos;
  arrastre.current.terminar = () => {
    arrastre.current.actual = null;
    for (const zona of document.querySelectorAll('#tablero .columna.sobre')) zona.classList.remove('sobre');
    redibujar();
  };

  const { tareas, agrupar = 'nada', proyectoFijo = false, extras = [], abrir, mover, crear } = datos;
  const opciones = { agrupar, proyectoFijo };
  const recordarFoco = (id, cual, estadoAntes) => { foco.current = { id, cual, estadoAntes }; };

  // La tarjeta que se movió es otra en pantalla (cambió de columna): el foco vuelve a su mismo botón.
  useEffect(() => {
    const f = foco.current;
    if (!f) return;
    const actual = tareas.find((t) => t.id === f.id);
    if (actual && actual.estado === f.estadoAntes) return; // todavía no se movió
    foco.current = null;
    const tarjeta = [...document.querySelectorAll('#tablero .tarjeta')].find((t) => t.dataset.id === f.id);
    const boton = tarjeta?.querySelector(`[data-foco="${f.cual}"]`);
    boton?.focus();
    // Los botones de mover se esconden hasta que la tarjeta tiene el foco o el mouse: se pasa primero por el título.
    if (document.activeElement !== boton) { tarjeta?.querySelector('.titulo')?.focus(); boton?.focus(); }
  });

  const tarjeta = (t) => (
    <Tarjeta key={t.id} tarea={t} opciones={opciones} arrastre={arrastre.current} mover={mover} abrir={abrir} recordarFoco={recordarFoco} />
  );

  if (agrupar === 'nada') {
    return ESTADOS.map((e) => {
      const deEstado = tareas.filter((t) => t.estado === e.id);
      return (
        <Zona key={e.id} como="section" estadoId={e.id} nombre={e.nombre} arrastre={arrastre.current} mover={mover}>
          <h3>{e.nombre}<span class="cuenta">{deEstado.length}</span></h3>
          <NuevaTarea etiqueta={`Añadir una tarea a ${e.nombre}`} alEnviar={(titulo) => crear(titulo, e.id, null)} />
          <div class="tarjetas">{deEstado.length ? deEstado.map(tarjeta) : <Vacia />}</div>
        </Zona>
      );
    });
  }

  const lista = carrilesDe(tareas, agrupar, extras);
  const nombreSin = SIN_NOMBRE[agrupar];
  return (
    <div class="interior">
      <div class="encabezados">
        {ESTADOS.map((e) => <h3 key={e.id}>{e.nombre}<span class="cuenta">{tareas.filter((t) => t.estado === e.id).length}</span></h3>)}
      </div>
      {lista.length ? lista.map(({ clave, nombre, carril, tareas: deCarril }) => {
        const hechas = deCarril.filter((t) => t.estado === 'hecho').length;
        const titulo = nombre || nombreSin;
        return (
          <section key={clave} class="carril" data-clave={clave}>
            <header class="cabecera-carril">
              <h3>{titulo}<span class="cuenta">{deCarril.length ? `${hechas} de ${deCarril.length}` : 'Sin tareas'}</span></h3>
              <NuevaTarea etiqueta={`Añadir una tarea a ${titulo}`} alEnviar={(texto) => crear(texto, 'por hacer', carril)} />
            </header>
            <div class="cuadricula">
              {ESTADOS.map((e) => (
                <Zona key={e.id} estadoId={e.id} nombre={`${titulo}: ${e.nombre}`} arrastre={arrastre.current} mover={mover}>
                  <div class="tarjetas">{deCarril.filter((t) => t.estado === e.id).map(tarjeta)}</div>
                </Zona>
              ))}
            </div>
          </section>
        );
      }) : <Vacia />}
    </div>
  );
}

// --- La ventana ---------------------------------------------------------------

function ContenidoTablero() {
  const { mias, agrupar, proyecto } = estado.tablero;
  const boveda = estado.boveda.value;
  const elegido = boveda.proyectos.some((p) => p.carpeta === proyecto.value) ? proyecto.value : '';
  const quien = estado.nombre.value.toLowerCase();

  let tareas = elegido ? boveda.tareas.filter((t) => t.proyecto === elegido) : boveda.tareas;
  if (mias.value) tareas = tareas.filter((t) => t.responsable.toLowerCase() === quien);
  // Mirando un proyecto agrupado por servicio, todos sus servicios tienen carril aunque todavía no tengan tareas.
  const extras = agrupar.value === 'servicio' && elegido
    ? boveda.servicios.filter((s) => s.proyecto === elegido).map((s) => s.nombre)
    : [];

  const contenedor = useRef(null);
  useEffect(() => {
    // Al abrirse: arriba de todo o, si vino desde un servicio, mostrando el carril de ese servicio.
    contenedor.current.scrollTo(0, 0);
    const servicio = estado.tablero.enfocar.peek();
    if (servicio) {
      estado.tablero.enfocar.value = null;
      const clave = plano(servicio);
      [...contenedor.current.querySelectorAll('.carril')].find((c) => c.dataset.clave === clave)?.scrollIntoView({ block: 'start' });
    }
  }, []);

  return (
    <>
      <header>
        <h2>Tablero</h2>
        <label>Proyecto
          <select id="tablero-proyecto" value={elegido} onChange={(e) => {
            proyecto.value = e.currentTarget.value;
            anotar('colmena-tablero-proyecto', e.currentTarget.value || null);
          }}>
            <option value="">Todos</option>
            {boveda.proyectos.map((p) => <option key={p.carpeta} value={p.carpeta}>{p.cliente ? `${p.cliente} · ${p.nombre}` : p.nombre}</option>)}
          </select>
        </label>
        <label>Agrupar
          <select id="tablero-agrupar" value={agrupar.value} onChange={(e) => {
            agrupar.value = e.currentTarget.value;
            anotar('colmena-tablero-agrupar', e.currentTarget.value === 'nada' ? null : e.currentTarget.value);
          }}>
            <option value="nada">Sin agrupar</option>
            <option value="servicio">Por servicio</option>
            <option value="persona">Por persona</option>
          </select>
        </label>
        <label class="casilla">
          <input id="tablero-mias" type="checkbox" checked={mias.value} onChange={(e) => {
            mias.value = e.currentTarget.checked;
            anotar('colmena-tablero-mias', e.currentTarget.checked ? '1' : null);
          }} /> Solo mis tareas
        </label>
        <button class="texto" data-cerrar onClick={cerrar(estado.abiertos.tablero)}>Cerrar</button>
      </header>
      <div id="tablero" ref={contenedor} class={agrupar.value === 'nada' ? '' : 'agrupado'}>
        <Tablero
          tareas={tareas} agrupar={agrupar.value} proyectoFijo={Boolean(elegido)} extras={extras}
          abrir={(id) => abrirNotaDesde(estado.abiertos.tablero, id)}
          mover={moverTarea}
          crear={(titulo, estadoNuevo, carril) => crearTarea({ titulo, estado: estadoNuevo, carril, proyecto: elegido })}
        />
      </div>
    </>
  );
}

export const DialogoTablero = () => (
  <Dialogo abierto={estado.abiertos.tablero} id="dialogo-tablero" class="grande"><ContenidoTablero /></Dialogo>
);
