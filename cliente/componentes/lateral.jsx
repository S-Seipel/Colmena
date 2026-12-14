// La barra de la izquierda: búsqueda, vistas, plugins, el árbol de notas y quién soy.
import { useRef, useMemo, useState } from 'preact/hooks';
import { listarNotas } from '../../compartido/boveda.js';
import { nombreDe } from '../../compartido/rutas.js';
import { abrir, abrirProyectos, abrirTablero, notaNueva, ocultarLateral, ponerAnchoLateral, verGrafo } from '../acciones.js';
import { ANCHO_LATERAL, estado } from '../estado.js';
import { salir } from '../sesion.js';
import { Celda } from './comun.jsx';

const plano = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function BotonNota({ id, texto, detalle }) {
  const aqui = estado.presentes.value.filter((o) => o.nota === id);
  return (
    <button class="nota" aria-current={id === estado.abierta.value ? 'page' : undefined} onClick={() => abrir(id)}>
      <span class="nombre">{texto}</span>
      {aqui.map((e, i) => <Celda key={i} usuario={e.user} />)}
      {detalle && <small>{detalle}</small>}
    </button>
  );
}

/** Las notas como carpetas anidadas. */
function ramas(notas) {
  const raiz = { carpetas: new Map(), notas: [] };
  for (const n of notas) {
    let nivel = raiz;
    for (const parte of n.ruta.split('/').slice(0, -1)) {
      if (!nivel.carpetas.has(parte)) nivel.carpetas.set(parte, { carpetas: new Map(), notas: [] });
      nivel = nivel.carpetas.get(parte);
    }
    nivel.notas.push(n);
  }
  return raiz;
}

function Rama({ nivel, prefijo }) {
  const cerradas = estado.cerradas.value;
  return (
    <>
      {[...nivel.carpetas].map(([nombre, hijo]) => {
        const ruta = prefijo ? `${prefijo}/${nombre}` : nombre;
        return (
          <details key={ruta} open={!cerradas.has(ruta)} onToggle={(e) => estado.alternarCarpeta(ruta, e.currentTarget.open)}>
            <summary>{nombre}</summary>
            <Rama nivel={hijo} prefijo={ruta} />
          </details>
        );
      })}
      {nivel.notas.map((n) => <BotonNota key={n.id} id={n.id} texto={nombreDe(n.ruta)} />)}
    </>
  );
}

function Resultados({ consulta }) {
  estado.version.value; // se busca en el texto: se repite cuando alguien escribe
  const q = plano(consulta);
  const encontradas = [];
  for (const n of listarNotas(estado.doc)) {
    const texto = n.texto.toString().normalize('NFC');
    const enTexto = plano(texto).indexOf(q);
    if (!plano(n.ruta).includes(q) && enTexto < 0) continue;
    const detalle = enTexto < 0 ? '' : texto.slice(Math.max(0, enTexto - 20), enTexto + 60).replace(/\s+/g, ' ');
    encontradas.push(<BotonNota key={n.id} id={n.id} texto={n.ruta} detalle={detalle} />);
  }
  return encontradas.length ? encontradas : <p>No hay notas con ese texto.</p>;
}

function Arbol() {
  const consulta = estado.consulta.value.trim();
  const notas = estado.notas.value;
  const papelera = estado.papelera.value;
  const arbol = useMemo(() => ramas(notas), [notas]);
  if (consulta) return <Resultados consulta={consulta} />;
  return (
    <>
      <Rama nivel={arbol} prefijo="" />
      {papelera.length > 0 && (
        <details class="papelera">
          <summary>Papelera ({papelera.length})</summary>
          {papelera.map((n) => <BotonNota key={n.id} id={n.id} texto={n.ruta} />)}
        </details>
      )}
    </>
  );
}

function Estado() {
  const { conectado, sinDisco, sinGuardar } = estado.conexion.value;
  const texto = !conectado ? 'Sin conexión. Seguí escribiendo, se sincroniza al volver.'
    : sinDisco ? 'El servidor no puede guardar. Avisá a quien lo administra.'
    : sinGuardar ? 'Guardando…' : 'Todo guardado';
  return <div id="estado" role="status" class={conectado && !sinDisco ? 'bien' : 'mal'}>{texto}</div>;
}

/**
 * La manija para ensanchar o achicar la barra (solo en pantallas anchas). Con el mouse o el dedo se arrastra;
 * con el teclado, flechas (con Mayús, de a más); doble clic la deja en el ancho de siempre.
 * Mientras se arrastra solo se cambia el ancho en la página, y recién al soltar se guarda.
 */
function Agarre() {
  const ancho = estado.anchoLateral.value;
  const arrastre = useRef(null); // { ancho } mientras se arrastra
  const ver = (px) => document.documentElement.style.setProperty('--ancho-lateral', `${px}px`);
  const terminar = () => {
    const actual = arrastre.current;
    if (!actual) return;
    arrastre.current = null;
    document.body.classList.remove('redimensionando');
    if (actual.ancho != null) ponerAnchoLateral(actual.ancho);
  };
  const cambiar = (px) => { ver(ponerAnchoLateral(px)); };
  return (
    <div
      class="agarre" role="separator" aria-orientation="vertical" tabindex="0"
      aria-label="Ancho de la barra lateral"
      aria-valuemin={ANCHO_LATERAL.min} aria-valuemax={ANCHO_LATERAL.max} aria-valuenow={ancho}
      title="Arrastrá para cambiar el ancho. Doble clic para volver al de siempre."
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        arrastre.current = { ancho: null };
        document.body.classList.add('redimensionando');
      }}
      onPointerMove={(e) => {
        if (!arrastre.current) return;
        const izquierda = document.getElementById('lateral').getBoundingClientRect().left;
        const px = Math.min(ANCHO_LATERAL.max, Math.max(ANCHO_LATERAL.min, Math.round(e.clientX - izquierda)));
        arrastre.current.ancho = px;
        ver(px);
      }}
      onPointerUp={terminar}
      onPointerCancel={terminar}
      onLostPointerCapture={terminar}
      onDblClick={() => cambiar(ANCHO_LATERAL.defecto)}
      onKeyDown={(e) => {
        const paso = e.shiftKey ? 64 : 16;
        const nuevo = { ArrowLeft: ancho - paso, ArrowRight: ancho + paso, Home: ANCHO_LATERAL.min, End: ANCHO_LATERAL.max }[e.key];
        if (nuevo == null) return;
        e.preventDefault();
        cambiar(nuevo);
      }}
    />
  );
}

export function Lateral() {
  const [saliendo, setSaliendo] = useState(false);
  const nombre = estado.nombre.value;
  return (
    <aside id="lateral">
      <div class="marca">
        <img src="icono.svg" alt="" width="22" height="22" /> Colmena
        <button id="plegar-lateral" class="icono-boton" aria-label="Esconder la barra lateral" title="Esconder la barra lateral" onClick={ocultarLateral}>
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="2" y="3" width="14" height="12" rx="2.5" />
            <path d="M7 3v12" />
          </svg>
        </button>
      </div>
      <input id="buscar" type="search" placeholder="Buscar (Ctrl+K)" aria-label="Buscar en las notas"
        value={estado.consulta.value} onInput={(e) => { estado.consulta.value = e.currentTarget.value; }} />
      <div class="acciones">
        <button id="nueva" class="principal" onClick={notaNueva}>Nota nueva</button>
      </div>
      <div class="vistas">
        <button id="ver-tablero" class="texto" onClick={() => abrirTablero()}>Tablero</button>
        <button id="ver-proyectos" class="texto" onClick={abrirProyectos}>Proyectos</button>
        <button id="ver-grafo" class="texto" onClick={verGrafo}>Grafo</button>
      </div>
      <div id="plugins" aria-label="Plugins">
        {estado.botonesDePlugins.value.map((b, i) => <button key={i} type="button" class="texto" onClick={b.alTocar}>{b.texto}</button>)}
      </div>
      <nav id="arbol" aria-label="Notas"><Arbol /></nav>
      <footer>
        <div class="yo">
          <Celda usuario={{ name: nombre, color: estado.miColor.value }} id="mi-celda" />
          <span id="mi-nombre">{nombre}</span>
          <button id="mi-equipo" class="texto" title="Quiénes entran y la clave del equipo" onClick={() => { estado.abiertos.equipo.value = true; }}>Equipo</button>
          <button id="salir" class="texto" disabled={saliendo} onClick={() => { setSaliendo(true); salir(); }}>Salir</button>
        </div>
        <Estado />
      </footer>
      <Agarre />
    </aside>
  );
}
