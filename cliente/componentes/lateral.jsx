// La barra de la izquierda: búsqueda, vistas, plugins, el árbol de notas y quién soy.
import { useMemo, useState } from 'preact/hooks';
import { listarNotas } from '../../compartido/boveda.js';
import { nombreDe } from '../../compartido/rutas.js';
import { abrir, abrirProyectos, abrirTablero, notaNueva, verGrafo } from '../acciones.js';
import { estado } from '../estado.js';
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

export function Lateral() {
  const [saliendo, setSaliendo] = useState(false);
  const nombre = estado.nombre.value;
  return (
    <aside id="lateral">
      <div class="marca"><img src="icono.svg" alt="" width="22" height="22" /> Colmena</div>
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
          <button id="mi-clave" class="texto" title="Cambiar tu clave" onClick={() => { estado.abiertos.clave.value = true; }}>Clave</button>
          <button id="salir" class="texto" disabled={saliendo} onClick={() => { setSaliendo(true); salir(); }}>Salir</button>
        </div>
        <Estado />
      </footer>
    </aside>
  );
}
