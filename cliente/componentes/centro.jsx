// La parte de la derecha: cabecera, aviso de papelera, datos de la tarea, editor y vista.
import { useState } from 'preact/hooks';
import { notaDe } from '../../compartido/boveda.js';
import { carpetaDe, nombreDe } from '../../compartido/rutas.js';
import { ESTADOS, plano as claveDe } from '../../compartido/tareas.js';
import {
  abrir, borrarAbierta, cambiarCampoDeLaTarea, dejarDeSerTarea, hacerTareaLaAbierta,
  mostrarLateral, notaNueva, ponerModo, renombrarAbierta, restaurarAbierta, subir, verHistorial,
} from '../acciones.js';
import { estado } from '../estado.js';
import { Campo, Celda } from './comun.jsx';
import { Editor } from './editor.jsx';
import { Vista } from './vista.jsx';

const MODOS = [['escribir', 'Escribir'], ['dividido', 'Dividido'], ['leer', 'Leer']];

function Presentes() {
  estado.notas.value; // los nombres de las notas donde están
  return (
    <div id="presentes" aria-label="Quiénes están conectados">
      {estado.presentes.value.map((e, i) => {
        const donde = e.nota && notaDe(estado.doc, e.nota)?.get('ruta');
        const texto = donde ? `${e.user.name} está en ${donde}` : e.user.name;
        return <Celda key={i} como="button" usuario={e.user} title={texto} aria-label={texto} onClick={() => donde && abrir(e.nota)} />;
      })}
    </div>
  );
}

function Cabecera({ hayNota, borrada, ruta }) {
  const modo = estado.modo.value;
  const carpeta = ruta && carpetaDe(ruta);
  return (
    <header>
      <button id="menu" class="texto" aria-label="Mostrar notas" onClick={mostrarLateral}>☰</button>
      <button id="titulo" title="Cambiar nombre o carpeta" disabled={!hayNota || borrada} onClick={renombrarAbierta}>
        {hayNota && carpeta && <span>{`${carpeta} / `}</span>}
        {hayNota && nombreDe(ruta)}
      </button>
      <Presentes />
      <button id="adjuntar" class="texto" title="También podés pegar o arrastrar archivos" hidden={!hayNota || borrada}
        onClick={() => document.getElementById('elegir-archivo').click()}>Adjuntar</button>
      <input id="elegir-archivo" type="file" multiple hidden onChange={(e) => {
        const archivos = [...e.currentTarget.files];
        e.currentTarget.value = '';
        if (estado.modo.value === 'leer') ponerModo('escribir');
        subir(archivos);
      }} />
      <button id="hacer-tarea" class="texto" hidden={!hayNota || borrada || Boolean(estado.tareaAbierta.value)}
        title="Le suma estado, responsable y fecha, y la muestra en el tablero" onClick={hacerTareaLaAbierta}>Hacer tarea</button>
      <button id="ver-historial" class="texto" hidden={!hayNota} onClick={verHistorial}>Historial</button>
      <div id="modos" role="group" aria-label="Vista">
        {MODOS.map(([valor, nombre]) => (
          <button key={valor} data-modo={valor} aria-pressed={String(modo === valor)} onClick={() => ponerModo(valor)}>{nombre}</button>
        ))}
      </div>
      <button id="borrar" class="texto" hidden={!hayNota || borrada} onClick={borrarAbierta}>Borrar</button>
    </header>
  );
}

function BarraTarea() {
  const tarea = estado.tareaAbierta.value;
  const [servicios, setServicios] = useState([]);
  const datos = tarea ?? { estado: ESTADOS[0].id, responsable: '', servicio: '', vence: '' };
  const nombres = [...new Set([...estado.equipo.value, ...(datos.responsable ? [datos.responsable] : [])])];
  // Los servicios que ya existen se ofrecen al tocar el campo (así no se recorren todas las notas a cada tecla).
  const cargarServicios = () => {
    const todos = new Map();
    for (const t of estado.boveda.value.tareas) if (t.servicio) todos.set(claveDe(t.servicio), t.servicio);
    setServicios([...todos.values()].sort((a, b) => a.localeCompare(b, 'es')));
  };
  return (
    <div id="barra-tarea" role="group" aria-label="Datos de la tarea" hidden={!tarea}>
      <label>Estado
        <select id="tarea-estado" value={datos.estado} onChange={(e) => cambiarCampoDeLaTarea('estado', e.currentTarget.value)}>
          {ESTADOS.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
        </select>
      </label>
      <label>Responsable
        <select id="tarea-responsable" value={datos.responsable} onChange={(e) => cambiarCampoDeLaTarea('responsable', e.currentTarget.value)}>
          <option value="">Sin responsable</option>
          {nombres.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
      <label>Servicio
        <Campo id="tarea-servicio" list="lista-servicios" maxlength="60" autocomplete="off" valor={datos.servicio}
          onFocus={cargarServicios} alCambiar={(v) => cambiarCampoDeLaTarea('servicio', v)} />
      </label>
      <datalist id="lista-servicios">{servicios.map((s) => <option key={s} value={s} />)}</datalist>
      <label>Vence
        <Campo id="tarea-vence" type="date" valor={datos.vence} alCambiar={(v) => cambiarCampoDeLaTarea('vence', v)} />
      </label>
      <button id="quitar-tarea" class="texto" title="Saca estado, responsable y fecha. La nota queda como estaba"
        onClick={dejarDeSerTarea}>Dejar de ser tarea</button>
    </div>
  );
}

export function Centro() {
  const ruta = estado.rutaAbierta.value; // solo cambia si se abre otra nota o se la renombra
  const borrada = estado.borradaAbierta.value;
  const nota = ruta != null;
  return (
    <section id="centro">
      <Cabecera hayNota={nota} borrada={borrada} ruta={ruta} />
      <div id="aviso" hidden={!borrada}>
        <span>{borrada ? 'Esta nota está en la papelera.' : ''}</span>
        <button class="texto" onClick={restaurarAbierta}>{borrada ? 'Restaurar' : ''}</button>
      </div>
      <BarraTarea />
      <div id="paneles" hidden={!nota}>
        <Editor />
        <Vista />
      </div>
      <div id="vacio" hidden={nota}>
        <p>No hay ninguna nota abierta.</p>
        <button class="principal" data-accion="nueva" onClick={notaNueva}>Crear una nota</button>
      </div>
    </section>
  );
}
