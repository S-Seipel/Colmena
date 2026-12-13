// Los diálogos chicos (nombre de nota, cambiar clave), los que se dibujan a mano (historial, grafo) y los avisos.
import { Component } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { cambiarClave } from '../sesion.js';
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

export function DialogoClave() {
  return (
    <Dialogo abierto={estado.abiertos.clave} id="dialogo-clave">
      <FormularioClave />
    </Dialogo>
  );
}

function FormularioClave() {
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const alEnviar = async (evento) => {
    evento.preventDefault();
    const { actual, nueva, repetida } = evento.currentTarget.elements;
    if (nueva.value !== repetida.value) return setError('Las dos claves nuevas no coinciden.');
    setOcupado(true);
    try {
      await cambiarClave({ actual: actual.value, nueva: nueva.value });
    } catch (fallo) {
      setOcupado(false);
      setError(fallo.message);
    }
  };
  return (
    <form id="form-clave" onSubmit={alEnviar}>
      <h2>Cambiar tu clave</h2>
      <input name="usuario" autocomplete="username" hidden value={estado.nombre.value} readOnly />
      <label>Clave actual <input name="actual" type="password" required maxlength="100" autocomplete="current-password" /></label>
      <label>Clave nueva <input name="nueva" type="password" required minlength="10" maxlength="100" autocomplete="new-password" /></label>
      <label>Repetí la clave nueva <input name="repetida" type="password" required maxlength="100" autocomplete="new-password" /></label>
      <p>Usá 10 caracteres o más. Una frase corta que recuerdes sirve.</p>
      <p id="error-clave" role="alert">{error}</p>
      <div class="botones">
        <button class="principal" disabled={ocupado}>Cambiar clave</button>
        <button type="button" class="texto" data-cerrar onClick={cerrar(estado.abiertos.clave)}>Cancelar</button>
      </div>
    </form>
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
