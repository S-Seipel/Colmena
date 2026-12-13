// El diálogo "Proyecto nuevo": se elige la plantilla, el cliente, el nombre y qué servicios lleva
// (con quién los hace), y se crea la carpeta con su ficha, sus servicios y sus tareas.
// Los servicios de la plantilla se tildan o destildan; además se pueden agregar otros a mano.
import { useEffect, useReducer, useRef, useState } from 'preact/hooks';
import { crearNota } from '../../compartido/boveda.js';
import { PLANTILLA_EJEMPLO, RUTA_PLANTILLA_EJEMPLO, crearProyecto, plantillasDe } from '../../compartido/plantillas.js';
import { leerBoveda, tramo } from '../../compartido/proyectos.js';
import { plano } from '../../compartido/tareas.js';
import { avisar, estado } from '../estado.js';
import { Dialogo, cerrar } from './comun.jsx';

const limpio = (texto) => texto.replace(/\s+/g, ' ').trim();

/** Las filas que trae una plantilla: lo opcional viene destildado y el responsable, si hay una cuenta con ese nombre. */
function filasDe(plantilla, nombres) {
  return plantilla.servicios.map((s) => ({
    nombre: s.nombre,
    marcado: !s.opcional,
    responsable: nombres.find((n) => plano(n) === plano(s.responsable ?? '')) ?? '',
    propio: false,
  }));
}

/** Suma un servicio escrito a mano. Si ya estaba, lo deja tildado en vez de duplicarlo. */
function conAgregado(filas, escrito) {
  const nombre = tramo(limpio(escrito));
  const existente = filas.find((f) => plano(f.nombre) === plano(nombre));
  if (existente) {
    return {
      filas: filas.map((f) => (f === existente ? { ...f, marcado: true } : f)),
      aviso: `«${existente.nombre}» ya está en la lista; lo dejé tildado.`,
    };
  }
  return { filas: [...filas, { nombre, marcado: true, responsable: '', propio: true }], aviso: '' };
}

function FilaServicio({ fila, nombres, cambiar, quitar }) {
  return (
    <div class={fila.propio ? 'fila-servicio propio' : 'fila-servicio'} data-servicio={fila.nombre}>
      <label>
        <input type="checkbox" checked={fila.marcado} onChange={(e) => cambiar({ marcado: e.currentTarget.checked })} />
        {fila.nombre}
      </label>
      <select value={fila.responsable} disabled={!fila.marcado} aria-label={`Responsable de ${fila.nombre}`}
        onChange={(e) => cambiar({ responsable: e.currentTarget.value })}>
        <option value="">Sin asignar</option>
        {nombres.map((n) => <option key={n} value={n}>{n}</option>)}
      </select>
      {fila.propio && (
        <button type="button" class="quitar" title="Quitar este servicio" aria-label={`Quitar ${fila.nombre}`} onClick={quitar}>×</button>
      )}
    </div>
  );
}

function Formulario() {
  const [, redibujar] = useReducer((n) => n + 1, 0);
  estado.version.value; // por si cambian las plantillas desde otra pantalla
  const nombres = estado.equipo.value;
  const plantillas = plantillasDe(estado.doc);

  const [idPlantilla, setIdPlantilla] = useState('');
  const elegida = plantillas.find((p) => p.id === idPlantilla) ?? plantillas[0];
  const [filas, setFilas] = useState(() => (elegida ? filasDe(elegida.plantilla, nombres) : []));
  const [cliente, setCliente] = useState('');
  const [nombre, setNombre] = useState('');
  const [nuevo, setNuevo] = useState('');
  const [error, setError] = useState('');
  const campoNuevo = useRef(null);

  // Al aparecer la primera plantilla (se acaba de crear la de ejemplo) se cargan sus servicios.
  const cargada = useRef(elegida?.id ?? null);
  useEffect(() => {
    if (!elegida || cargada.current !== null) return;
    cargada.current = elegida.id;
    setFilas(filasDe(elegida.plantilla, nombres));
  }, [elegida?.id]);

  useEffect(() => {
    (elegida ? document.getElementById('proyecto-cliente') : document.getElementById('crear-plantilla'))?.focus();
  }, [Boolean(elegida)]);

  function cambiarPlantilla(id) {
    const nueva = plantillas.find((p) => p.id === id);
    if (!nueva) return;
    setIdPlantilla(id);
    setError('');
    // Un servicio agregado a mano que la plantilla nueva también trae pasa a ser el de la plantilla.
    const propios = filas.filter((f) => f.propio);
    const base = filasDe(nueva.plantilla, nombres).map((f) => {
      const repetido = propios.find((p) => plano(p.nombre) === plano(f.nombre));
      return repetido ? { ...f, marcado: true, responsable: repetido.responsable } : f;
    });
    setFilas([...base, ...propios.filter((p) => !base.some((f) => plano(f.nombre) === plano(p.nombre)))]);
  }

  function agregar() {
    if (!limpio(nuevo)) { campoNuevo.current?.focus(); return; }
    const { filas: nuevas, aviso } = conAgregado(filas, nuevo);
    setFilas(nuevas);
    setError(aviso);
    setNuevo('');
    campoNuevo.current?.focus();
  }

  function enviar(evento) {
    evento.preventDefault();
    if (!elegida) return;
    // Lo que quedó escrito sin tocar «Agregar» también cuenta.
    const finales = limpio(nuevo) ? conAgregado(filas, nuevo).filas : filas;
    const servicios = finales.filter((f) => f.marcado).map((f) => ({ nombre: f.nombre, responsable: f.responsable }));
    // Un cliente que ya existe se escribe como estaba ("aurora" y "Aurora" son el mismo): así no se parten sus proyectos.
    const escrito = limpio(cliente);
    const existente = leerBoveda(estado.doc).proyectos.find((p) => p.cliente && plano(p.cliente) === plano(escrito));
    try {
      const hecho = crearProyecto(estado.doc, elegida.plantilla, { cliente: existente?.cliente ?? escrito, nombre, servicios });
      estado.abiertos.proyectoNuevo.value = false;
      avisar(`Proyecto creado en ${hecho.carpeta} (${hecho.cantidad} notas).`);
    } catch (fallo) {
      setError(fallo.message);
    }
  }

  const clientes = [...new Set(leerBoveda(estado.doc).proyectos.map((p) => p.cliente).filter(Boolean))];
  const usados = new Set(filas.map((f) => plano(f.nombre)));
  const conocidos = new Map();
  for (const s of leerBoveda(estado.doc).servicios) if (!usados.has(plano(s.nombre))) conocidos.set(plano(s.nombre), s.nombre);

  const filaEn = (fila) => (
    <FilaServicio
      key={fila.nombre} fila={fila} nombres={nombres}
      cambiar={(cambio) => setFilas((actuales) => actuales.map((f) => (f === fila ? { ...f, ...cambio } : f)))}
      quitar={() => { setFilas((actuales) => actuales.filter((f) => f !== fila)); campoNuevo.current?.focus(); }}
    />
  );

  return (
    <form id="form-proyecto" onSubmit={enviar}>
      <h2>Proyecto nuevo</h2>
      {!elegida ? (
        <div id="proyecto-sin-plantilla">
          <p>Todavía no hay una plantilla. Es una nota que dice qué servicios tiene un proyecto y qué tareas lleva cada uno. Podés empezar con una de ejemplo y editarla después.</p>
          <button type="button" id="crear-plantilla" class="principal" onClick={() => {
            crearNota(estado.doc, RUTA_PLANTILLA_EJEMPLO, PLANTILLA_EJEMPLO);
            avisar('Listo: la plantilla está en la nota «Plantillas/Proyecto de cliente». Editala cuando quieras.');
            redibujar();
          }}>Crear la plantilla de ejemplo</button>
        </div>
      ) : (
        <div id="proyecto-campos">
          <label id="fila-plantilla" hidden={plantillas.length < 2}>Plantilla
            <select id="proyecto-plantilla" value={elegida.id} onChange={(e) => cambiarPlantilla(e.currentTarget.value)}>
              {plantillas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </select>
          </label>
          <label>Cliente
            <input id="proyecto-cliente" list="lista-clientes" maxLength={60} required autocomplete="off"
              value={cliente} onInput={(e) => setCliente(e.currentTarget.value)} />
          </label>
          <datalist id="lista-clientes">{clientes.map((c) => <option key={c} value={c} />)}</datalist>
          <label>Nombre del proyecto
            <input id="proyecto-nombre" maxLength={60} required autocomplete="off"
              value={nombre} onInput={(e) => setNombre(e.currentTarget.value)} />
          </label>
          <fieldset id="proyecto-servicios">
            <legend>Servicios y quién los hace</legend>
            <div id="servicios-plantilla">
              {filas.some((f) => !f.propio)
                ? filas.filter((f) => !f.propio).map(filaEn)
                : <p class="ayuda">La plantilla «{elegida.nombre}» no tiene servicios. Agregá los de este proyecto acá abajo.</p>}
            </div>
            <div id="servicios-propios">{filas.filter((f) => f.propio).map(filaEn)}</div>
            <div class="fila-agregar">
              <input id="servicio-nuevo" ref={campoNuevo} list="lista-servicios-nuevos" maxLength={60}
                placeholder="Agregar otro servicio…" aria-label="Nombre del servicio a agregar" autocomplete="off"
                value={nuevo} onInput={(e) => setNuevo(e.currentTarget.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); agregar(); } }} />
              <datalist id="lista-servicios-nuevos">{[...conocidos.values()].map((n) => <option key={n} value={n} />)}</datalist>
              <button type="button" id="agregar-servicio" onClick={agregar}>Agregar</button>
            </div>
          </fieldset>
          <p id="proyecto-carpeta">
            {limpio(cliente) && limpio(nombre) ? `Se guarda en Clientes/${tramo(limpio(cliente))}/${tramo(limpio(nombre))}` : ''}
          </p>
        </div>
      )}
      <p id="error-proyecto" role="alert">{error}</p>
      <div class="botones">
        {elegida && <button id="crear-proyecto" class="principal">Crear proyecto</button>}
        <button type="button" class="texto" data-cerrar onClick={cerrar(estado.abiertos.proyectoNuevo)}>Cancelar</button>
      </div>
    </form>
  );
}

export const DialogoProyectoNuevo = () => (
  <Dialogo abierto={estado.abiertos.proyectoNuevo} id="dialogo-proyecto-nuevo"><Formulario /></Dialogo>
);
