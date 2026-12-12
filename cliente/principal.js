import * as Y from 'yjs';
import { HocuspocusProvider } from '@hocuspocus/provider';
import { IndexeddbPersistence } from 'y-indexeddb';
import {
  NOMBRE_DOC, notasDe, notaDe, listarNotas, crearNota, borrarNota, restaurarNota,
  renombrarNota, resolverEnlace, notasQueEnlazan,
} from '../compartido/boveda.js';
import { nombreDe, carpetaDe, limpiarRuta } from '../compartido/rutas.js';
import { ESTADOS, hacerTarea, leerTarea, plano as claveDe, ponerCampo, quitarTarea, textoDeTarea } from '../compartido/tareas.js';
import { asignarServicio, contextoDeRuta, leerBoveda, resumenDeProyectos, responsableDeServicio, tramo } from '../compartido/proyectos.js';
import { crearEditor } from './editor.js';
import { aHtml, tildarTarea } from './vista.js';
import { $, elemento, avisar } from './ui.js';
import { pedir, usarSesion } from './api.js';
import { adjuntar } from './adjuntos.js';
import { mostrarHistorial } from './historial.js';
import { mostrarGrafo, prepararGrafo } from './grafo.js';
import { crearTablero, hoy } from './tablero.js';
import { crearProyectos } from './proyectos.js';
import { prepararProyectoNuevo } from './proyecto-nuevo.js';
import { cargarPlugins } from './plugins.js';
const COLORES = ['#c2410c', '#0f766e', '#6d28d9', '#be185d', '#1d4ed8', '#4d7c0f', '#a16207', '#475569'];

let doc, proveedor, editor, local;
let maximoAdjunto = 20 * 1024 * 1024;
let cambiandoClave = false;
const bloques = new Map(); // lenguaje -> función de un plugin que lo dibuja
let abierta = null; // id de la nota en pantalla
let sinDisco = false; // el servidor avisó que no puede escribir
let firmaArbol = '';
let firmaBarra = ''; // lo último que se dibujó en la barra de la tarea
let equipo = []; // nombres de las cuentas, para elegir responsable
const cerradas = new Set(JSON.parse(leer('colmena-cerradas') ?? '[]'));

// El almacenamiento del navegador puede estar bloqueado: la app anda igual.
function leer(clave, almacen = 'localStorage') {
  try { return window[almacen].getItem(clave); } catch { return null; }
}
function anotar(clave, valor, almacen = 'localStorage') {
  try {
    if (valor == null) window[almacen].removeItem(clave);
    else window[almacen].setItem(clave, valor);
  } catch { /* sin almacenamiento */ }
}

// --- Ingreso ---------------------------------------------------------------

const formulario = $('#form-ingreso');

function mostrarIngreso(mensaje = '') {
  $('#app').hidden = true;
  $('#ingreso').hidden = false;
  $('#error-ingreso').textContent = mensaje;
  formulario.querySelector('button').disabled = false;
}

function olvidarSesion() {
  anotar('colmena-sesion', null);
  anotar('colmena-sesion', null, 'sessionStorage');
}

function sesionGuardada() {
  for (const donde of ['sessionStorage', 'localStorage']) {
    try {
      const dato = JSON.parse(leer('colmena-sesion', donde));
      if (dato?.sesion) return { dato, donde };
    } catch { /* dato dañado */ }
  }
  return null;
}

// La clave se usa una sola vez para pedir una sesión; el navegador no la guarda.
formulario.addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const datos = new FormData(formulario);
  const boton = formulario.querySelector('button');
  boton.disabled = true;
  $('#error-ingreso').textContent = '';
  let respuesta, cuerpo;
  try {
    respuesta = await fetch('entrar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usuario: datos.get('usuario').trim(), clave: datos.get('clave').trim() }),
    });
    cuerpo = await respuesta.json();
  } catch {
    return mostrarIngreso('No encuentro el servidor. Revisá que Colmena esté prendida.');
  }
  if (!respuesta.ok) return mostrarIngreso(cuerpo.error);
  formulario.clave.value = '';
  entrar(cuerpo, datos.has('recordar') ? 'localStorage' : 'sessionStorage');
});

/** sesion: { nombre, sesion } tal como la devuelve el servidor. */
async function entrar(sesion, dondeGuardar) {
  formulario.querySelector('button').disabled = true;
  $('#error-ingreso').textContent = '';

  let info;
  try {
    info = await (await fetch('info')).json();
  } catch {
    return mostrarIngreso('No encuentro el servidor. Revisá que Colmena esté prendida.');
  }

  maximoAdjunto = info.maximoAdjunto ?? maximoAdjunto;
  usarSesion(sesion.sesion);
  doc = new Y.Doc();
  let adentro = false;
  const demora = setTimeout(() => {
    $('#error-ingreso').textContent = 'Todavía no logro conectarme. Sigo intentando.';
  }, 8000);
  proveedor = new HocuspocusProvider({
    url: `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`,
    name: NOMBRE_DOC,
    document: doc,
    token: sesion.sesion,
    onAuthenticationFailed() {
      if (cambiandoClave) return; // la sesión vieja muere sola; enseguida se recarga
      clearTimeout(demora);
      proveedor.destroy();
      const otra = sesionGuardada();
      if (otra && otra.dato.sesion !== sesion.sesion) return location.reload(); // cambiada en otra pestaña
      olvidarSesion();
      const motivo = 'Tu sesión ya no vale. Entrá de nuevo.';
      if (!adentro) return mostrarIngreso(motivo);
      anotar('colmena-aviso', motivo, 'sessionStorage'); // para mostrarlo tras recargar
      location.reload();
    },
    onStateless({ payload }) {
      if (payload === 'sin-disco') sinDisco = true;
      else if (payload === 'disco-ok') sinDisco = false;
      pintarEstado();
    },
    onStatus: () => pintarEstado(),
    onUnsyncedChanges: () => pintarEstado(),
    onSynced() {
      if (adentro) return pintarEstado();
      adentro = true;
      clearTimeout(demora);
      anotar('colmena-sesion', JSON.stringify(sesion), dondeGuardar);
      // Copia local: si se corta la conexión o cerrás la pestaña, no perdés nada.
      local = new IndexeddbPersistence(`colmena-${info.id}`, doc);
      let arrancada = false;
      const arrancarUnaVez = () => { if (!arrancada) { arrancada = true; arrancar(sesion.nombre); } };
      // La galleta deja que el navegador muestre las imágenes y cargue los plugins.
      const galleta = pedir('sesion', { metodo: 'POST', json: { recordar: dondeGuardar === 'localStorage' } })
        .catch(() => {});
      local.once('synced', () => galleta.then(arrancarUnaVez));
      setTimeout(arrancarUnaVez, 1500); // por si el navegador no permite guardar
    },
  });
}

// --- App -------------------------------------------------------------------

function arrancar(nombre) {
  $('#ingreso').hidden = true;
  $('#app').hidden = false;

  $('#mi-nombre').textContent = nombre;
  ajustarColor(nombre);

  // Como mucho un redibujo cada 80 ms, aunque alguien escriba sin parar.
  let pendiente = null;
  notasDe(doc).observeDeep(() => {
    pendiente ??= setTimeout(() => { pendiente = null; refrescar(); }, 80);
  });
  proveedor.awareness.on('change', () => { ajustarColor(nombre); pintarArbol(); pintarPresentes(); });

  const inicial = location.hash.slice(1);
  const notas = listarNotas(doc);
  const primera = notaDe(doc, inicial)
    ? inicial
    : (notas.find((n) => n.ruta === 'Bienvenida') ?? notas[0])?.id;
  ponerModo(leer('colmena-modo') ?? (innerWidth > 900 ? 'dividido' : 'escribir'));
  abrir(primera ?? null);
  pintarPresentes();
  pintarEstado();

  const listo = leer('colmena-listo', 'sessionStorage');
  if (listo) avisar(listo);
  anotar('colmena-listo', null, 'sessionStorage');
  cargarPlugins(apiDePlugins(nombre));
  cargarEquipo();
}

/** Lo que un plugin puede hacer. */
function apiDePlugins(nombre) {
  const notaVisible = () => (abierta ? notaDe(doc, abierta) : null);
  const colmena = Object.freeze({
    usuario: nombre,
    avisar,
    boton(texto, alHacerClic) {
      const onclick = async () => {
        try {
          await alHacerClic();
        } catch (error) {
          console.error(error);
          avisar(`"${texto}" falló. Mirá la consola.`);
        }
        cerrarLateral();
      };
      $('#plugins').append(elemento('button', { type: 'button', className: 'texto', textContent: texto, onclick }));
    },
    bloque(lenguaje, dibujar) {
      bloques.set(lenguaje, dibujar);
      pintarNota();
    },
    notaActual() {
      const nota = notaVisible();
      return nota ? { ruta: nota.get('ruta'), texto: nota.get('texto').toString() } : null;
    },
    notas: () => listarNotas(doc).map((n) => ({ ruta: n.ruta, texto: n.texto.toString() })),
    insertar(texto) {
      if (!editor || notaVisible()?.get('borrada')) return false;
      if (document.body.dataset.modo === 'leer') ponerModo('escribir');
      editor.dispatch(editor.state.replaceSelection(String(texto)));
      editor.focus();
      return true;
    },
    abrir: (ruta) => seguirEnlace(String(ruta)),
  });
  return colmena;
}

// Un color por persona. Si dos coinciden, cambia quien tiene el número de cliente
// más alto, así no se quedan alternando.
function ajustarColor(nombre) {
  const antes = [...proveedor.awareness.getStates()]
    .filter(([cliente, e]) => cliente < doc.clientID && e.user)
    .map(([, e]) => e.user);
  let suma = 0;
  for (const letra of nombre.toLowerCase()) suma = (suma * 31 + letra.codePointAt(0)) >>> 0;
  const candidatos = COLORES.map((_, i) => COLORES[(suma + i) % COLORES.length]);
  const color =
    antes.find((u) => u.name === nombre)?.color ?? // la misma persona en otra pestaña
    candidatos.find((c) => !antes.some((u) => u.color === c)) ??
    candidatos[0];
  if (proveedor.awareness.getLocalState()?.user?.color === color) return;
  proveedor.awareness.setLocalStateField('user', { name: nombre, color, colorLight: `${color}33` });
  $('#mi-celda').replaceWith(celda({ name: nombre, color }, { id: 'mi-celda' }));
}

function abrir(id) {
  if (id && id === abierta) return cerrarLateral();
  const nota = id ? notaDe(doc, id) : null;
  proveedor.awareness.setLocalStateField('cursor', null);
  editor?.destroy();
  editor = null;
  abierta = nota ? id : null;
  proveedor.awareness.setLocalStateField('nota', abierta);
  history.replaceState(null, '', abierta ? `#${abierta}` : location.pathname);
  cerrarLateral();

  $('#paneles').hidden = !nota;
  $('#vacio').hidden = Boolean(nota);
  if (nota) {
    editor = crearEditor({
      contenedor: $('#editor'),
      texto: nota.get('texto'),
      presencia: proveedor.awareness,
      sugerencias: () => {
        const notas = listarNotas(doc);
        return notas.map((n) =>
          notas.filter((o) => nombreDe(o.ruta) === nombreDe(n.ruta)).length > 1 ? n.ruta : nombreDe(n.ruta));
      },
      seguirEnlace,
      adjuntar: subir,
    });
    // Abrir las carpetas que la contienen, para que se vea en el árbol.
    const partes = nota.get('ruta').split('/');
    for (let i = 1; i < partes.length; i++) cerradas.delete(partes.slice(0, i).join('/'));
    $('#vista').scrollTop = 0;
  }
  refrescar();
}

function refrescar() {
  pintarArbol();
  pintarNota();
  pintarTablero();
  pintarProyectos();
}

function pintarNota() {
  const nota = abierta ? notaDe(doc, abierta) : null;
  const borrada = Boolean(nota?.get('borrada'));
  const titulo = $('#titulo');
  titulo.textContent = '';
  titulo.disabled = !nota || borrada;
  $('#borrar').hidden = !nota || borrada;
  $('#adjuntar').hidden = !nota || borrada;
  $('#ver-historial').hidden = !nota;
  $('#aviso').hidden = !borrada;
  pintarBarraTarea(nota, borrada);
  if (!nota) {
    document.title = 'Colmena';
    return;
  }
  const ruta = nota.get('ruta');
  if (carpetaDe(ruta)) titulo.append(elemento('span', { textContent: `${carpetaDe(ruta)} / ` }));
  titulo.append(nombreDe(ruta));
  document.title = `${nombreDe(ruta)} - Colmena`;

  if (borrada) {
    $('#aviso span').textContent = 'Esta nota está en la papelera.';
    const boton = $('#aviso button');
    boton.textContent = 'Restaurar';
    boton.onclick = () => restaurarNota(doc, abierta);
  }

  const notas = listarNotas(doc);
  pintarContenido(aHtml(nota.get('texto').toString(), (d) => resolverEnlace(d, notas)), ruta, nota);

  const enlazan = notasQueEnlazan(doc, abierta);
  $('#enlazan').replaceChildren();
  if (enlazan.length) {
    $('#enlazan').append(
      elemento('h2', { textContent: 'Notas que enlazan a esta' }),
      ...enlazan.map((n) => elemento('button', { className: 'texto', textContent: n.ruta, onclick: () => abrir(n.id) })),
    );
  }
}

// --- Tareas ----------------------------------------------------------------

async function cargarEquipo() {
  try {
    const nombres = await pedir('equipo');
    if (Array.isArray(nombres)) {
      equipo = nombres.filter((n) => typeof n === 'string');
      firmaBarra = '';
      refrescar();
    }
  } catch { /* sin la lista se usan los nombres que ya figuran en las tareas */ }
}

/** Los datos de la tarea (estado, responsable, fecha) arriba de la nota, si es una tarea. */
function pintarBarraTarea(nota, borrada) {
  const tarea = nota && !borrada ? leerTarea(nota.get('texto').toString()) : null;
  $('#barra-tarea').hidden = !tarea;
  $('#hacer-tarea').hidden = !nota || borrada || Boolean(tarea);
  if (!tarea) {
    firmaBarra = '';
    return;
  }
  // Solo se toca lo dibujado si cambió algo: así no se cierra un menú abierto a cada tecla de otra persona.
  const firma = JSON.stringify([abierta, tarea, equipo]);
  if (firma === firmaBarra) return;
  firmaBarra = firma;
  const nombres = [...new Set([...equipo, ...(tarea.responsable ? [tarea.responsable] : [])])];
  $('#tarea-estado').value = tarea.estado;
  $('#tarea-responsable').replaceChildren(
    elemento('option', { value: '', textContent: 'Sin responsable' }),
    ...nombres.map((n) => elemento('option', { value: n, textContent: n })),
  );
  $('#tarea-responsable').value = tarea.responsable;
  $('#tarea-servicio').value = tarea.servicio;
  $('#tarea-vence').value = tarea.vence;
}

const textoAbierto = () => {
  const nota = abierta ? notaDe(doc, abierta) : null;
  return nota && !nota.get('borrada') ? nota.get('texto') : null;
};

// Lo que el tablero está mostrando: un proyecto (su carpeta) o todos, y cómo se agrupa.
let firmaProyectos = '';
const proyectoDelTablero = () => $('#tablero-proyecto').value;

function pintarSelectorDeProyectos(proyectos) {
  const firma = JSON.stringify(proyectos.map((p) => [p.carpeta, p.cliente, p.nombre]));
  if (firma === firmaProyectos) return;
  firmaProyectos = firma;
  const actual = $('#tablero-proyecto').value;
  $('#tablero-proyecto').replaceChildren(
    elemento('option', { value: '', textContent: 'Todos' }),
    ...proyectos.map((p) => elemento('option', { value: p.carpeta, textContent: p.cliente ? `${p.cliente} · ${p.nombre}` : p.nombre })));
  $('#tablero-proyecto').value = proyectos.some((p) => p.carpeta === actual) ? actual : '';
}

function pintarTablero() {
  if (!$('#dialogo-tablero').open) return;
  const boveda = leerBoveda(doc);
  pintarSelectorDeProyectos(boveda.proyectos);
  const proyecto = proyectoDelTablero();
  const agrupar = $('#tablero-agrupar').value;
  let tareas = proyecto ? boveda.tareas.filter((t) => t.proyecto === proyecto) : boveda.tareas;
  if ($('#tablero-mias').checked) {
    const yo = $('#mi-nombre').textContent.toLowerCase();
    tareas = tareas.filter((t) => t.responsable.toLowerCase() === yo);
  }
  // Mirando un proyecto agrupado por servicio, todos sus servicios tienen carril aunque todavía no tengan tareas.
  const extras = agrupar === 'servicio' && proyecto ? boveda.servicios.filter((s) => s.proyecto === proyecto).map((s) => s.nombre) : [];
  tablero.pintar({ tareas, agrupar, proyectoFijo: Boolean(proyecto), extras });
}

function pintarProyectos() {
  if (!$('#dialogo-proyectos').open) return;
  proyectos.pintar(resumenDeProyectos(leerBoveda(doc), hoy()), equipo);
}

// El mismo color que le toca a esa persona entre quienes están conectados (salvo choques).
function colorDeNombre(nombre) {
  let suma = 0;
  for (const letra of nombre.toLowerCase()) suma = (suma * 31 + letra.codePointAt(0)) >>> 0;
  return COLORES[suma % COLORES.length];
}

const tablero = crearTablero({
  contenedor: $('#tablero'),
  celda,
  colorDe: colorDeNombre,
  abrir(id) {
    $('#dialogo-tablero').close();
    abrir(id);
  },
  mover(id, estado) {
    const nota = notaDe(doc, id);
    if (nota && !nota.get('borrada')) ponerCampo(nota.get('texto'), 'estado', estado);
  },
  crear(titulo, estado, carril) {
    const limpio = titulo.replace(/[\\/]+/g, '-').trim(); // sin barras: no se arman carpetas por error
    const proyecto = proyectoDelTablero();
    const servicio = carril?.servicio ?? '';
    // Con "solo mis tareas" prendido, la tarea nueva es de quien la crea: si no, no la vería.
    // Si no, es de la persona del carril o, en un servicio, de quien lo tiene a cargo.
    const mias = $('#tablero-mias').checked;
    const responsable = mias ? $('#mi-nombre').textContent
      : carril?.responsable ?? (servicio && proyecto ? responsableDeServicio(leerBoveda(doc), proyecto, servicio) : '');
    const carpeta = proyecto ? (servicio ? `${proyecto}/${tramo(servicio)}` : proyecto) : 'Tareas';
    crearNota(doc, `${carpeta}/${limpio}`, textoDeTarea(limpio, { estado, responsable, servicio }));
  },
});

const proyectos = crearProyectos({
  contenedor: $('#proyectos'),
  celda,
  colorDe: colorDeNombre,
  abrirNota(id) {
    $('#dialogo-proyectos').close();
    abrir(id);
  },
  verTablero(carpeta, servicio) {
    $('#dialogo-proyectos').close();
    abrirTablero({ proyecto: carpeta, agrupar: 'servicio', servicio });
  },
  asignar(carpeta, servicio, nombre) {
    asignarServicio(doc, { proyecto: carpeta, servicio, responsable: nombre });
  },
});

const proyectoNuevo = prepararProyectoNuevo({
  doc: () => doc,
  equipo: () => equipo,
  avisar,
  alCrear: ({ carpeta, cantidad }) => avisar(`Proyecto creado en ${carpeta} (${cantidad} notas).`),
});

function pintarContenido(html, ruta, nota) {
  const nuevo = elemento('template', { innerHTML: html }).content;
  // Las imágenes ya cargadas se reusan: si no, parpadean con cada tecla.
  const cargadas = new Map([...$('#contenido').querySelectorAll('img')].map((i) => [i.getAttribute('src'), i]));
  for (const imagen of nuevo.querySelectorAll('img')) {
    const vieja = cargadas.get(imagen.getAttribute('src'));
    if (!vieja) continue;
    cargadas.delete(imagen.getAttribute('src'));
    vieja.alt = imagen.alt;
    imagen.replaceWith(vieja);
  }
  $('#contenido').replaceChildren(nuevo);

  for (const codigo of $('#contenido').querySelectorAll('pre > code[class^="language-"]')) {
    const dibujar = bloques.get(codigo.className.slice('language-'.length));
    if (!dibujar) continue;
    const caja = elemento('div', { className: 'bloque-plugin' });
    try {
      dibujar(codigo.textContent, caja, { ruta, texto: nota.get('texto').toString() });
      codigo.parentElement.replaceWith(caja);
    } catch (error) {
      console.error(error); // se muestra el bloque como código
    }
  }
}

function subir(archivos) {
  const nota = abierta ? notaDe(doc, abierta) : null;
  if (!nota || nota.get('borrada')) return;
  adjuntar({ editor, ytexto: nota.get('texto'), archivos, maximo: maximoAdjunto });
}

function seguirEnlace(destino) {
  if (!destino) return;
  const existente = resolverEnlace(destino, listarNotas(doc));
  abrir(existente ? existente.id : crearNota(doc, destino, `# ${nombreDe(limpiarRuta(destino))}\n\n`));
}

// --- Árbol, búsqueda y presencia ------------------------------------------

function otros() {
  return [...proveedor.awareness.getStates()]
    .filter(([cliente, e]) => cliente !== doc.clientID && e.user)
    .map(([, e]) => e);
}

/** Cada persona es una celda (hexágono) de su color. */
function celda(usuario, props = {}, etiqueta = 'span') {
  const e = elemento(etiqueta, {
    className: 'celda',
    textContent: Array.from(usuario.name)[0]?.toUpperCase() ?? '?',
    title: usuario.name,
    ...props,
  });
  e.style.background = /^#[0-9a-f]{6}$/i.test(usuario.color) ? usuario.color : '#5e687a';
  return e;
}

function pintarPresentes() {
  $('#presentes').replaceChildren(
    ...otros().map((e) => {
      const donde = e.nota && notaDe(doc, e.nota)?.get('ruta');
      const texto = donde ? `${e.user.name} está en ${donde}` : e.user.name;
      return celda(e.user, { title: texto, ariaLabel: texto, onclick: () => donde && abrir(e.nota) }, 'button');
    }),
  );
}

function botonNota(id, texto, detalle) {
  const boton = elemento('button', { className: 'nota', onclick: () => abrir(id) });
  if (id === abierta) boton.setAttribute('aria-current', 'page');
  boton.append(elemento('span', { className: 'nombre', textContent: texto }));
  for (const e of otros().filter((o) => o.nota === id)) boton.append(celda(e.user));
  if (detalle) boton.append(elemento('small', { textContent: detalle }));
  return boton;
}

const plano = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function resultados(consulta) {
  const q = plano(consulta);
  const lista = [];
  for (const n of listarNotas(doc)) {
    const texto = n.texto.toString().normalize('NFC');
    const enTexto = plano(texto).indexOf(q);
    if (!plano(n.ruta).includes(q) && enTexto < 0) continue;
    const detalle = enTexto < 0 ? '' : texto.slice(Math.max(0, enTexto - 20), enTexto + 60).replace(/\s+/g, ' ');
    lista.push(botonNota(n.id, n.ruta, detalle));
  }
  return lista.length ? lista : [elemento('p', { textContent: 'No hay notas con ese texto.' })];
}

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
  const dibujar = (nivel, prefijo) => [
    ...[...nivel.carpetas].map(([nombre, hijo]) => {
      const ruta = prefijo ? `${prefijo}/${nombre}` : nombre;
      const carpeta = elemento('details', { open: !cerradas.has(ruta) },
        elemento('summary', { textContent: nombre }), ...dibujar(hijo, ruta));
      carpeta.addEventListener('toggle', () => {
        if (carpeta.open) cerradas.delete(ruta);
        else cerradas.add(ruta);
        anotar('colmena-cerradas', JSON.stringify([...cerradas]));
      });
      return carpeta;
    }),
    ...nivel.notas.map((n) => botonNota(n.id, nombreDe(n.ruta))),
  ];
  return dibujar(raiz, '');
}

function pintarArbol() {
  const consulta = $('#buscar').value.trim();
  const notas = listarNotas(doc);
  const papelera = listarNotas(doc, { borradas: true });
  // Solo se redibuja si cambió algo visible, para no perder el foco a cada tecla.
  const firma = JSON.stringify([
    consulta && [consulta, notas.map((n) => n.texto.toString())],
    notas.map((n) => [n.id, n.ruta]), papelera.map((n) => [n.id, n.ruta]),
    abierta, otros().map((e) => [e.user.name, e.user.color, e.nota]),
  ]);
  if (firma === firmaArbol) return;
  firmaArbol = firma;

  const hijos = consulta ? resultados(consulta) : ramas(notas);
  if (!consulta && papelera.length) {
    const estabaAbierta = $('#arbol .papelera')?.open ?? false;
    hijos.push(elemento('details', { className: 'papelera', open: estabaAbierta },
      elemento('summary', { textContent: `Papelera (${papelera.length})` }),
      ...papelera.map((n) => botonNota(n.id, n.ruta))));
  }
  $('#arbol').replaceChildren(...hijos);
}

const estaConectado = () =>
  proveedor.configuration.websocketProvider.status === 'connected' && proveedor.isSynced;

function pintarEstado() {
  if (!proveedor || $('#app').hidden) return;
  const conectado = estaConectado();
  const estado = $('#estado');
  estado.className = conectado && !sinDisco ? 'bien' : 'mal';
  estado.textContent = !conectado
    ? 'Sin conexión. Seguí escribiendo, se sincroniza al volver.'
    : sinDisco ? 'El servidor no puede guardar. Avisá a quien lo administra.'
    : proveedor.hasUnsyncedChanges ? 'Guardando…' : 'Todo guardado';
}

/** Pide al servidor que escriba en disco y espera su confirmación. */
function confirmarEnDisco() {
  if (!estaConectado() || proveedor.hasUnsyncedChanges) return false;
  return new Promise((resolver) => {
    const alRecibir = ({ payload }) => {
      if (payload === 'guardado' || payload === 'sin-disco') terminar(payload === 'guardado');
    };
    const terminar = (bien) => {
      clearTimeout(reloj);
      proveedor.off('stateless', alRecibir);
      resolver(bien);
    };
    const reloj = setTimeout(terminar, 5000, false);
    proveedor.on('stateless', alRecibir);
    proveedor.sendStateless('guardar');
  });
}

// --- Acciones --------------------------------------------------------------

function pedirRuta({ titulo, accion, valor = '' }) {
  const dialogo = $('#dialogo');
  const campo = dialogo.querySelector('input');
  dialogo.querySelector('h2').textContent = titulo;
  dialogo.querySelector('button[value="ok"]').textContent = accion;
  campo.value = valor;
  campo.required = true;
  dialogo.returnValue = '';
  dialogo.showModal();
  campo.select();
  return new Promise((resolver) => {
    dialogo.addEventListener('close', () => {
      resolver(dialogo.returnValue === 'ok' && campo.value.trim() ? campo.value : null);
    }, { once: true });
  });
}

async function notaNueva() {
  const ruta = await pedirRuta({ titulo: 'Nota nueva', accion: 'Crear nota' });
  if (!ruta) return;
  $('#buscar').value = '';
  abrir(crearNota(doc, ruta, `# ${nombreDe(limpiarRuta(ruta))}\n\n`));
  if (document.body.dataset.modo === 'leer') ponerModo('escribir');
  editor.dispatch({ selection: { anchor: editor.state.doc.length } });
  editor.focus();
}

function ponerModo(modo) {
  document.body.dataset.modo = modo;
  anotar('colmena-modo', modo);
  for (const b of $('#modos').children) b.setAttribute('aria-pressed', b.dataset.modo === modo);
}

function cerrarLateral() {
  document.body.classList.remove('con-lateral');
  $('#velo').hidden = true;
}

$('#nueva').onclick = notaNueva;
$('[data-accion="nueva"]').onclick = notaNueva;
$('#buscar').oninput = () => pintarArbol();
$('#modos').onclick = (e) => e.target.dataset.modo && ponerModo(e.target.dataset.modo);
$('#menu').onclick = () => { document.body.classList.add('con-lateral'); $('#velo').hidden = false; };
$('#velo').onclick = cerrarLateral;

$('#titulo').onclick = async () => {
  const id = abierta;
  const ruta = await pedirRuta({
    titulo: 'Cambiar nombre o carpeta', accion: 'Guardar', valor: notasDe(doc).get(id).get('ruta'),
  });
  if (ruta) renombrarNota(doc, id, ruta);
};

$('#borrar').onclick = () => borrarNota(doc, abierta);

$('#adjuntar').onclick = () => $('#elegir-archivo').click();
$('#elegir-archivo').onchange = (e) => {
  const archivos = [...e.target.files];
  e.target.value = '';
  if (document.body.dataset.modo === 'leer') ponerModo('escribir');
  subir(archivos);
};

// Soltar un archivo fuera del editor no debe sacarte de la app para abrirlo.
for (const tipo of ['dragover', 'drop']) {
  addEventListener(tipo, (e) => e.dataTransfer?.types.includes('Files') && e.preventDefault());
}

$('#ver-historial').onclick = () => {
  const nota = notaDe(doc, abierta);
  mostrarHistorial({
    id: abierta,
    nombre: nombreDe(nota.get('ruta')),
    ytexto: nota.get('texto'),
    puedeRestaurar: !nota.get('borrada'),
  });
};

for (const e of ESTADOS) $('#tarea-estado').append(elemento('option', { value: e.id, textContent: e.nombre }));
const cambiarCampo = (clave) => (evento) => {
  const texto = textoAbierto();
  if (texto) ponerCampo(texto, clave, evento.target.value);
};
$('#tarea-estado').onchange = cambiarCampo('estado');
$('#tarea-responsable').onchange = cambiarCampo('responsable');
$('#tarea-vence').onchange = cambiarCampo('vence');
$('#tarea-servicio').onchange = cambiarCampo('servicio');
// Los servicios que ya existen se ofrecen al tocar el campo (así no se recorren todas las notas a cada tecla).
$('#tarea-servicio').onfocus = () => {
  const nombres = new Map();
  for (const t of leerBoveda(doc).tareas) if (t.servicio) nombres.set(claveDe(t.servicio), t.servicio);
  $('#lista-servicios').replaceChildren(...[...nombres.values()].sort((a, b) => a.localeCompare(b, 'es')).map((n) => elemento('option', { value: n })));
};
$('#hacer-tarea').onclick = () => {
  const texto = textoAbierto();
  if (!texto) return;
  // Una nota dentro de la carpeta de un servicio de un proyecto ya es de ese servicio y de quien lo tiene.
  const { servicio, responsable } = contextoDeRuta(leerBoveda(doc), notaDe(doc, abierta).get('ruta'));
  hacerTarea(texto, { servicio, responsable });
};
$('#quitar-tarea').onclick = () => {
  const texto = textoAbierto();
  if (texto) quitarTarea(texto);
};

/** Abre el tablero. Con { proyecto, agrupar, servicio } lo deja mirando eso; si no, como lo dejaste la última vez. */
function abrirTablero({ proyecto, agrupar, servicio } = {}) {
  cerrarLateral();
  $('#tablero-mias').checked = leer('colmena-tablero-mias') === '1';
  $('#tablero-agrupar').value = agrupar ?? leer('colmena-tablero-agrupar') ?? 'nada';
  if (!$('#tablero-agrupar').value) $('#tablero-agrupar').value = 'nada';
  firmaProyectos = '';
  $('#tablero-proyecto').replaceChildren(elemento('option', { value: '', textContent: 'Todos' }));
  $('#dialogo-tablero').showModal();
  // El proyecto se elige después de que el selector tenga sus opciones.
  pintarSelectorDeProyectos(leerBoveda(doc).proyectos);
  $('#tablero-proyecto').value = proyecto ?? leer('colmena-tablero-proyecto') ?? '';
  if (!$('#tablero-proyecto').value) $('#tablero-proyecto').value = '';
  pintarTablero();
  $('#tablero').scrollTo(0, 0);
  cargarEquipo();
  if (servicio) {
    const clave = claveDe(servicio);
    [...$('#tablero').querySelectorAll('.carril')].find((c) => c.dataset.clave === clave)?.scrollIntoView({ block: 'start' });
  }
}
$('#ver-tablero').onclick = () => abrirTablero();
$('#tablero-mias').onchange = (evento) => {
  anotar('colmena-tablero-mias', evento.target.checked ? '1' : null);
  pintarTablero();
};
$('#tablero-agrupar').onchange = (evento) => {
  anotar('colmena-tablero-agrupar', evento.target.value === 'nada' ? null : evento.target.value);
  pintarTablero();
};
$('#tablero-proyecto').onchange = (evento) => {
  anotar('colmena-tablero-proyecto', evento.target.value || null);
  pintarTablero();
};

$('#ver-proyectos').onclick = () => {
  cerrarLateral();
  $('#dialogo-proyectos').showModal();
  pintarProyectos();
  cargarEquipo();
};
$('#proyecto-nuevo').onclick = async () => {
  await cargarEquipo();
  proyectoNuevo.mostrar();
};

prepararGrafo();
$('#ver-grafo').onclick = () => {
  cerrarLateral();
  mostrarGrafo({
    notas: listarNotas(doc),
    actual: abierta,
    presentes: new Map(otros().map((e) => [e.nota, e.user.color])),
    abrir,
  });
};

for (const boton of document.querySelectorAll('[data-cerrar]')) {
  boton.onclick = () => boton.closest('dialog').close();
}

const formClave = $('#form-clave');
$('#mi-clave').onclick = () => {
  formClave.reset();
  formClave.usuario.value = $('#mi-nombre').textContent;
  $('#error-clave').textContent = '';
  $('#dialogo-clave').showModal();
};
formClave.addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const { actual, nueva, repetida } = formClave.elements;
  const error = $('#error-clave');
  if (nueva.value !== repetida.value) return (error.textContent = 'Las dos claves nuevas no coinciden.');
  const boton = formClave.querySelector('.principal');
  boton.disabled = true;
  cambiandoClave = true;
  try {
    const sesion = await pedir('clave', { metodo: 'POST', json: { actual: actual.value, nueva: nueva.value } });
    const donde = sesionGuardada()?.donde ?? 'sessionStorage';
    anotar('colmena-sesion', JSON.stringify(sesion), donde);
    anotar('colmena-listo', 'Tu clave se cambió.', 'sessionStorage');
    location.reload();
  } catch (fallo) {
    cambiandoClave = false;
    boton.disabled = false;
    error.textContent = fallo.message;
  }
});

$('#salir').onclick = async () => {
  $('#salir').disabled = true;
  // La copia de esta PC solo se borra si el servidor confirma que ya está en su disco.
  if (await confirmarEnDisco()) {
    // Con otra pestaña abierta el borrado queda pendiente: no se espera para siempre.
    await Promise.race([local?.clearData(), new Promise((r) => setTimeout(r, 1500))]);
  }
  await pedir('salir', { metodo: 'POST' }).catch(() => {});
  olvidarSesion();
  location.href = location.pathname;
};

$('#contenido').addEventListener('click', (evento) => {
  const enlace = evento.target.closest('a.enlace-nota');
  if (enlace) {
    evento.preventDefault();
    seguirEnlace(enlace.dataset.destino);
  } else if (evento.target.matches('input[data-linea]')) {
    tildarTarea(notasDe(doc).get(abierta).get('texto'), Number(evento.target.dataset.linea), evento.target.checked);
  }
});

addEventListener('keydown', (e) => {
  if (!e.defaultPrevented && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !$('#app').hidden) {
    e.preventDefault();
    document.body.classList.add('con-lateral');
    $('#buscar').focus();
  }
});

addEventListener('hashchange', () => {
  const id = location.hash.slice(1);
  if (doc && id !== abierta && notaDe(doc, id)) abrir(id);
});

// --- Arranque --------------------------------------------------------------

const guardada = sesionGuardada();
mostrarIngreso(leer('colmena-aviso', 'sessionStorage') ?? '');
anotar('colmena-aviso', null, 'sessionStorage');
if (guardada) {
  formulario.usuario.value = guardada.dato.nombre;
  entrar(guardada.dato, guardada.donde);
} else {
  olvidarSesion(); // borra la clave que guardaba la versión anterior
}
