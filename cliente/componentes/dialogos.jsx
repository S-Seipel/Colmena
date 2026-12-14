// Los diálogos chicos (nombre de nota, equipo y su clave), los que se dibujan a mano (historial, grafo) y los avisos.
import { Component } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { cargarEquipo } from '../acciones.js';
import { pedir } from '../api.js';
import { cambiarClaveDelEquipo } from '../sesion.js';
import { estado } from '../estado.js';
import { prepararGrafo } from '../grafo.js';
import { Dialogo, cerrar, cerrarElDeAdentro } from './comun.jsx';

/** Pregunta el nombre de una nota (o su carpeta). Lo que se eligió vuelve por estado.pedido.resolver. */
export function DialogoRuta() {
  return (
    <Dialogo abierto={estado.abiertos.ruta} id="dialogo" alCerrar={(dialogo) => {
      const pedido = estado.pedido.value;
      const campo = dialogo.querySelector('input');
      const resultado = dialogo.returnValue === 'ok' && campo?.value.trim() ? campo.value : null;
      dialogo.returnValue = '';
      estado.pedido.value = null;
      pedido?.resolver(resultado);
    }}>
      <FormularioRuta pedido={estado.pedido.value} />
    </Dialogo>
  );
}

function FormularioRuta({ pedido }) {
  const campo = useRef(null);
  useEffect(() => { campo.current?.select(); }, []);
  if (!pedido) return null;
  return (
    <form method="dialog">
      <h2>{pedido.titulo}</h2>
      <input ref={campo} name="ruta" maxlength="200" autocomplete="off" aria-label="Nombre de la nota" required defaultValue={pedido.valor} />
      <p>Para guardarla en una carpeta usá una barra, por ejemplo <code>Ideas/App de turnos</code>.</p>
      <div class="botones">
        {/* "ok" va primero: es el botón que se activa al apretar Enter */}
        <button value="ok" class="principal">{pedido.accion}</button>
        <button value="cancelar" formnovalidate class="texto">Cancelar</button>
      </div>
    </form>
  );
}

/** Quiénes pueden entrar y la clave que usan todos. Cualquiera que ya entró puede sumar, quitar y cambiar la clave. */
export function DialogoEquipo() {
  return (
    <Dialogo abierto={estado.abiertos.equipo} id="dialogo-equipo">
      <Equipo />
    </Dialogo>
  );
}

function Equipo() {
  const nombres = estado.equipo.value;
  const yo = estado.nombre.value;
  const [hayClave, setHayClave] = useState(true); // false: cada uno todavía entra con la clave que tenía
  const [seguro, setSeguro] = useState(null); // a quién se le está por quitar el acceso
  const [error, setError] = useState('');
  const [errorClave, setErrorClave] = useState('');
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    cargarEquipo();
    pedir('equipo/estado').then((datos) => setHayClave(datos?.claveDelEquipo !== false)).catch(() => {});
  }, []);

  const actualizar = (lista) => { estado.equipo.value = lista.filter((n) => typeof n === 'string'); };

  const sumar = async (evento) => {
    evento.preventDefault();
    const campo = evento.currentTarget.elements.nombre;
    if (!campo.value.trim()) return;
    setError('');
    setOcupado(true);
    try {
      actualizar(await pedir('equipo', { metodo: 'POST', json: { nombre: campo.value } }));
      campo.value = '';
    } catch (fallo) {
      setError(fallo.message);
    } finally {
      setOcupado(false);
    }
  };

  const quitar = async (nombre) => {
    if (seguro !== nombre) return setSeguro(nombre); // la primera vez pide confirmar
    setError('');
    setSeguro(null);
    try {
      actualizar(await pedir('equipo/quitar', { metodo: 'POST', json: { nombre } }));
    } catch (fallo) {
      setError(fallo.message);
    }
  };

  const cambiarClave = async (evento) => {
    evento.preventDefault();
    const { nueva, repetida } = evento.currentTarget.elements;
    if (nueva.value !== repetida.value) return setErrorClave('Las dos claves no coinciden.');
    setErrorClave('');
    setOcupado(true);
    try {
      await cambiarClaveDelEquipo(nueva.value);
    } catch (fallo) {
      setOcupado(false);
      setErrorClave(fallo.message);
    }
  };

  return (
    <div id="equipo">
      <h2>Equipo</h2>
      <p>Cada uno entra con su nombre y la misma clave del equipo.</p>
      <ul id="lista-equipo">
        {nombres.map((nombre) => (
          <li key={nombre}>
            <span>{nombre}{nombre === yo ? ' (vos)' : ''}</span>
            {nombre !== yo && (
              <button type="button" class="texto quitar-persona" aria-label={`Quitar a ${nombre}`} onClick={() => quitar(nombre)} onBlur={() => setSeguro(null)}>
                {seguro === nombre ? '¿Seguro?' : 'Quitar'}
              </button>
            )}
          </li>
        ))}
      </ul>
      <form id="form-sumar" class="sumar" onSubmit={sumar}>
        <input name="nombre" maxlength="30" autocomplete="off" spellcheck={false} placeholder="Nombre de quien entra" aria-label="Nombre de quien entra" />
        <button class="principal" disabled={ocupado}>Agregar</button>
      </form>
      <p id="error-equipo" role="alert">{error}</p>

      <h3>Clave del equipo</h3>
      <p>
        {hayClave
          ? 'La usan todos para entrar. Si la cambiás, los demás tienen que volver a entrar con la nueva.'
          : 'Todavía cada uno entra con la clave que tenía. Poné una clave del equipo y desde ese momento entran todos con la misma.'}
      </p>
      <form id="form-clave" onSubmit={cambiarClave}>
        <input name="usuario" autocomplete="username" hidden value={yo} readOnly />
        <label>Clave nueva <input name="nueva" type="password" required minlength="10" maxlength="100" autocomplete="new-password" /></label>
        <label>Repetila <input name="repetida" type="password" required maxlength="100" autocomplete="new-password" /></label>
        <p id="error-clave" role="alert">{errorClave}</p>
        <button class="principal" disabled={ocupado}>{hayClave ? 'Cambiar la clave' : 'Poner la clave'}</button>
      </form>
      <div class="botones">
        <button type="button" class="texto" data-cerrar onClick={cerrar(estado.abiertos.equipo)}>Cerrar</button>
      </div>
    </div>
  );
}

/**
 * El historial y el grafo se dibujan a mano (SVG, listas de versiones) dentro de diálogos que ya están en la página:
 * Preact los crea una vez y no los vuelve a tocar.
 */
class Fijo extends Component {
  shouldComponentUpdate() { return false; }
  render({ children }) { return children; }
}

export function DialogoHistorial() {
  return (
    <Fijo>
      <dialog id="dialogo-historial" class="grande">
        <header><h2></h2><button class="texto" data-cerrar onClick={cerrarElDeAdentro}>Cerrar</button></header>
        <div class="historial">
          <nav id="versiones" aria-label="Versiones"></nav>
          <pre id="version-texto" tabindex="0"></pre>
        </div>
        <footer>
          <p id="historial-estado" role="status"></p>
          <button id="restaurar-version" class="principal">Restaurar esta versión</button>
        </footer>
      </dialog>
    </Fijo>
  );
}

export function DialogoGrafo() {
  useEffect(() => { prepararGrafo(); }, []);
  return (
    <Fijo>
      <dialog id="dialogo-grafo" class="grande">
        <header>
          <h2>Grafo</h2>
          <p id="grafo-ayuda"></p>
          <button id="grafo-menos" class="texto" aria-label="Alejar">−</button>
          <button id="grafo-mas" class="texto" aria-label="Acercar">+</button>
          <button id="grafo-centrar" class="texto">Centrar</button>
          <button class="texto" data-cerrar onClick={cerrarElDeAdentro}>Cerrar</button>
        </header>
        <svg id="grafo" aria-label="Notas y sus enlaces"></svg>
      </dialog>
    </Fijo>
  );
}

export function Avisos() {
  return (
    <div id="avisos" role="status">
      {estado.avisos.value.map((a) => <p key={a.id}>{a.texto}</p>)}
    </div>
  );
}
