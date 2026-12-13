// La ventana de proyectos: cada proyecto con sus servicios, quién los hace y cómo van.
import { abrirNotaDesde, abrirProyectoNuevo, abrirTablero, asignarResponsable } from '../acciones.js';
import { diaCorto } from '../fechas.js';
import { estado } from '../estado.js';
import { CeldaDe, Dialogo, cerrar, plural } from './comun.jsx';

const Esperan = ({ n }) => <span class="etiqueta espera">{n} {n === 1 ? 'espera' : 'esperan'} al cliente</span>;
const Vencidas = ({ n }) => <span class="etiqueta vencida">{plural(n, 'vencida', 'vencidas')}</span>;

function Servicio({ proyecto, servicio, nombres }) {
  const sin = servicio.nombre === '';
  const todos = [...new Set([...nombres, ...(servicio.responsable ? [servicio.responsable] : [])])];
  return (
    <li class="servicio">
      <button type="button" class="texto nombre-servicio" title="Ver sus tareas en el tablero"
        onClick={() => { estado.abiertos.proyectos.value = false; abrirTablero({ proyecto: proyecto.carpeta, agrupar: 'servicio', servicio: servicio.nombre }); }}>
        {sin ? 'Sin servicio' : servicio.nombre}
      </button>
      {!sin && (
        <span class="responsable">
          {servicio.responsable && <CeldaDe nombre={servicio.responsable} />}
          <select value={servicio.responsable} aria-label={`Responsable de ${servicio.nombre}`}
            onChange={(e) => asignarResponsable(proyecto.carpeta, servicio.nombre, e.currentTarget.value)}>
            <option value="">Sin responsable</option>
            {todos.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </span>
      )}
      <span class="avance">
        <progress max={servicio.total || 1} value={servicio.hechas} aria-label={`${servicio.hechas} de ${servicio.total} tareas hechas`} />
        <span>{servicio.total ? `${servicio.hechas} de ${servicio.total}` : 'Sin tareas'}</span>
      </span>
      <span class="etiquetas">
        {servicio.esperando > 0 && <Esperan n={servicio.esperando} />}
        {servicio.vencidas > 0 && <Vencidas n={servicio.vencidas} />}
        {servicio.proxima && !servicio.vencidas && <span class="etiqueta">Próxima: {diaCorto(servicio.proxima)}</span>}
      </span>
    </li>
  );
}

function Proyecto({ proyecto, nombres }) {
  const abrirFicha = () => abrirNotaDesde(estado.abiertos.proyectos, proyecto.id);
  const verTablero = () => { estado.abiertos.proyectos.value = false; abrirTablero({ proyecto: proyecto.carpeta, agrupar: 'servicio' }); };
  return (
    <article class="proyecto">
      <button type="button" class="titulo" onClick={abrirFicha}>{proyecto.nombre}</button>
      <div class="avance-total">
        <progress max={proyecto.total || 1} value={proyecto.hechas} aria-label={`${proyecto.hechas} de ${proyecto.total} tareas hechas`} />
        <span>{proyecto.total ? `${proyecto.hechas} de ${plural(proyecto.total, 'tarea hecha', 'tareas hechas')}` : 'Todavía sin tareas'}</span>
        {proyecto.esperando > 0 && <Esperan n={proyecto.esperando} />}
        {proyecto.vencidas > 0 && <Vencidas n={proyecto.vencidas} />}
      </div>
      {proyecto.servicios.length
        ? <ul class="servicios">{proyecto.servicios.map((s) => <Servicio key={s.nombre} proyecto={proyecto} servicio={s} nombres={nombres} />)}</ul>
        : <p class="vacia">Todavía no tiene servicios ni tareas.</p>}
      <div class="pie-proyecto">
        <button type="button" class="texto" onClick={verTablero}>Ver el tablero</button>
        <button type="button" class="texto" onClick={abrirFicha}>Abrir la ficha</button>
      </div>
    </article>
  );
}

function Lista() {
  const resumen = estado.resumen.value;
  const nombres = estado.equipo.value;
  if (!resumen.length) {
    return (
      <div class="vacia">
        <strong>Todavía no hay proyectos</strong>
        <span>Un proyecto junta los servicios de un cliente, quién hace cada uno y sus tareas.</span>
        <span>Creá el primero con «Proyecto nuevo», arriba a la derecha.</span>
      </div>
    );
  }
  const clientes = new Map();
  for (const p of resumen) {
    if (!clientes.has(p.cliente)) clientes.set(p.cliente, []);
    clientes.get(p.cliente).push(p);
  }
  return [...clientes].map(([cliente, proyectos]) => (
    <section key={cliente} class="cliente">
      <h3>{cliente || 'Sin cliente'}<span class="cuenta">{plural(proyectos.length, 'proyecto', 'proyectos')}</span></h3>
      <div class="proyectos-cliente">
        {proyectos.map((p) => <Proyecto key={p.carpeta} proyecto={p} nombres={nombres} />)}
      </div>
    </section>
  ));
}

export const DialogoProyectos = () => (
  <Dialogo abierto={estado.abiertos.proyectos} id="dialogo-proyectos" class="grande">
    <header>
      <h2>Proyectos</h2>
      <button id="proyecto-nuevo" class="principal" onClick={abrirProyectoNuevo}>Proyecto nuevo</button>
      <button class="texto" data-cerrar onClick={cerrar(estado.abiertos.proyectos)}>Cerrar</button>
    </header>
    <div id="proyectos"><Lista /></div>
  </Dialogo>
);
