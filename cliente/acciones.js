// Lo que se puede hacer en la app: abrir una nota, crear una tarea, abrir el tablero...
// Las pantallas llaman a estas funciones y miran el estado; no se tocan entre sí.
import {
  borrarNota, crearNota, listarNotas, notaDe, renombrarNota, resolverEnlace, restaurarNota,
} from '../compartido/boveda.js';
import { limpiarRuta, nombreDe } from '../compartido/rutas.js';
import { asignarServicio, contextoDeRuta, leerBoveda, responsableDeServicio, tramo } from '../compartido/proyectos.js';
import { hacerTarea, ponerCampo, quitarTarea, textoDeTarea } from '../compartido/tareas.js';
import { adjuntar } from './adjuntos.js';
import { anotar, leer } from './almacen.js';
import { pedir } from './api.js';
import { ANCHO_LATERAL, estado, limitarAncho } from './estado.js';
import { mostrarGrafo } from './grafo.js';
import { mostrarHistorial } from './historial.js';

// --- Pantalla --------------------------------------------------------------

// En pantallas angostas la barra lateral es un panel que se abre encima; en las anchas se puede esconder y ensanchar.
const esAngosta = () => matchMedia('(max-width: 760px)').matches;

export const cerrarLateral = () => { estado.lateral.value = false; };

function ponerPlegado(plegado) {
  estado.lateralPlegado.value = plegado;
  anotar('colmena-lateral-plegado', plegado ? '1' : null);
}

export function mostrarLateral() {
  if (esAngosta()) estado.lateral.value = true;
  else ponerPlegado(false);
}

export function ocultarLateral() {
  if (esAngosta()) cerrarLateral();
  else ponerPlegado(true);
}

/** Cambia el ancho de la barra lateral. Con guardar = false solo se ve (para mientras se arrastra). */
export function ponerAnchoLateral(px, guardar = true) {
  const ancho = limitarAncho(px);
  if (guardar) {
    estado.anchoLateral.value = ancho;
    anotar('colmena-lateral-ancho', ancho === ANCHO_LATERAL.defecto ? null : String(ancho));
  }
  return ancho;
}

/** Muestra la barra lateral si estaba escondida y deja el cursor en el buscador. */
export function enfocarBuscador() {
  const visible = !esAngosta() && !estado.lateralPlegado.value;
  mostrarLateral();
  const enfocar = () => document.getElementById('buscar')?.focus();
  if (visible) enfocar();
  else setTimeout(enfocar, 0); // cuando ya se dibujó
}

export function ponerModo(modo) {
  estado.modo.value = modo;
  anotar('colmena-modo', modo);
}

/** Pregunta un nombre de nota (o de carpeta) y devuelve lo que se escribió, o null si se canceló. */
export function pedirRuta({ titulo, accion, valor = '' }) {
  return new Promise((resolver) => {
    estado.pedido.value = { titulo, accion, valor, resolver };
    estado.abiertos.ruta.value = true;
  });
}

// --- Notas -----------------------------------------------------------------

export function abrir(id) {
  if (id && id === estado.abierta.value) return cerrarLateral();
  const nota = id ? notaDe(estado.doc, id) : null;
  const { awareness } = estado.proveedor;
  awareness.setLocalStateField('cursor', null);
  const nueva = nota ? id : null;
  estado.abierta.value = nueva;
  awareness.setLocalStateField('nota', nueva);
  history.replaceState(null, '', nueva ? `#${nueva}` : location.pathname);
  cerrarLateral();
  if (nota) {
    // Abrir las carpetas que la contienen, para que se vea en el árbol.
    const partes = nota.get('ruta').split('/');
    const cerradas = new Set(estado.cerradas.value);
    for (let i = 1; i < partes.length; i++) cerradas.delete(partes.slice(0, i).join('/'));
    estado.cerradas.value = cerradas;
  }
}

/** Cierra el diálogo y abre la nota. */
export function abrirNotaDesde(dialogo, id) {
  dialogo.value = false;
  abrir(id);
}

export function seguirEnlace(destino) {
  if (!destino) return;
  const existente = resolverEnlace(destino, listarNotas(estado.doc));
  abrir(existente ? existente.id : crearNota(estado.doc, destino, `# ${nombreDe(limpiarRuta(destino))}\n\n`));
}

/** Espera a que el editor de esa nota esté creado (se crea después de dibujar). */
async function editorDe(id) {
  for (let i = 0; i < 80; i++) {
    if (estado.editor && estado.editorId === id) return estado.editor;
    await new Promise((resolver) => setTimeout(resolver, 25));
  }
  return null;
}

export async function notaNueva() {
  const ruta = await pedirRuta({ titulo: 'Nota nueva', accion: 'Crear nota' });
  if (!ruta) return;
  estado.consulta.value = '';
  const id = crearNota(estado.doc, ruta, `# ${nombreDe(limpiarRuta(ruta))}\n\n`);
  abrir(id);
  if (estado.modo.value === 'leer') ponerModo('escribir');
  const editor = await editorDe(id);
  if (!editor) return;
  editor.dispatch({ selection: { anchor: editor.state.doc.length } });
  editor.focus();
}

export async function renombrarAbierta() {
  const id = estado.abierta.value;
  if (!id) return;
  const ruta = await pedirRuta({ titulo: 'Cambiar nombre o carpeta', accion: 'Guardar', valor: notaDe(estado.doc, id).get('ruta') });
  if (ruta) renombrarNota(estado.doc, id, ruta);
}

export const borrarAbierta = () => borrarNota(estado.doc, estado.abierta.value);
export const restaurarAbierta = () => restaurarNota(estado.doc, estado.abierta.value);

export function subir(archivos) {
  const id = estado.abierta.value;
  const nota = id ? notaDe(estado.doc, id) : null;
  if (!nota || nota.get('borrada') || !estado.editor) return;
  adjuntar({ editor: estado.editor, ytexto: nota.get('texto'), archivos, maximo: estado.maximoAdjunto });
}

// --- Tareas ----------------------------------------------------------------

/** El texto de la nota abierta, si se puede escribir en ella. */
function textoEditable() {
  const id = estado.abierta.value;
  const nota = id ? notaDe(estado.doc, id) : null;
  return nota && !nota.get('borrada') ? nota.get('texto') : null;
}

export function cambiarCampoDeLaTarea(clave, valor) {
  const texto = textoEditable();
  if (texto) ponerCampo(texto, clave, valor);
}

export function hacerTareaLaAbierta() {
  const texto = textoEditable();
  if (!texto) return;
  // Una nota dentro de la carpeta de un servicio de un proyecto ya es de ese servicio y de quien lo tiene.
  const { servicio, responsable } = contextoDeRuta(leerBoveda(estado.doc), notaDe(estado.doc, estado.abierta.value).get('ruta'));
  hacerTarea(texto, { servicio, responsable });
}

export function dejarDeSerTarea() {
  const texto = textoEditable();
  if (texto) quitarTarea(texto);
}

export function moverTarea(id, nuevo) {
  const nota = notaDe(estado.doc, id);
  if (nota && !nota.get('borrada')) ponerCampo(nota.get('texto'), 'estado', nuevo);
}

/** Crea una tarea desde el tablero. carril: null, { servicio } o { responsable }. */
export function crearTarea({ titulo, estado: estadoNuevo, carril, proyecto }) {
  const limpio = titulo.replace(/[\\/]+/g, '-').trim(); // sin barras: no se arman carpetas por error
  const servicio = carril?.servicio ?? '';
  // Con "solo mis tareas" prendido, la tarea nueva es de quien la crea: si no, no la vería.
  // Si no, es de la persona del carril o, en un servicio, de quien lo tiene a cargo.
  const responsable = estado.tablero.mias.value
    ? estado.nombre.value
    : carril?.responsable ?? (servicio && proyecto ? responsableDeServicio(leerBoveda(estado.doc), proyecto, servicio) : '');
  const carpeta = proyecto ? (servicio ? `${proyecto}/${tramo(servicio)}` : proyecto) : 'Tareas';
  crearNota(estado.doc, `${carpeta}/${limpio}`, textoDeTarea(limpio, { estado: estadoNuevo, responsable, servicio }));
}

/** Los nombres de las cuentas, para poder elegir un responsable. */
export async function cargarEquipo() {
  try {
    const nombres = await pedir('equipo');
    if (!Array.isArray(nombres)) return;
    const lista = nombres.filter((n) => typeof n === 'string');
    if (JSON.stringify(lista) !== JSON.stringify(estado.equipo.value)) estado.equipo.value = lista;
  } catch { /* sin la lista se usan los nombres que ya figuran en las tareas */ }
}

export function asignarResponsable(proyecto, servicio, responsable) {
  asignarServicio(estado.doc, { proyecto, servicio, responsable });
}

// --- Tablero y proyectos ---------------------------------------------------

/** Abre el tablero. Con { proyecto, agrupar, servicio } lo deja mirando eso; si no, como lo dejaste la última vez. */
export function abrirTablero({ proyecto, agrupar, servicio } = {}) {
  cerrarLateral();
  const t = estado.tablero;
  t.mias.value = leer('colmena-tablero-mias') === '1';
  const guardado = agrupar ?? leer('colmena-tablero-agrupar');
  t.agrupar.value = ['servicio', 'persona'].includes(guardado) ? guardado : 'nada';
  t.proyecto.value = proyecto ?? leer('colmena-tablero-proyecto') ?? '';
  t.enfocar.value = servicio ?? null;
  estado.abiertos.tablero.value = true;
  cargarEquipo();
}

export function abrirProyectos() {
  cerrarLateral();
  estado.abiertos.proyectos.value = true;
  cargarEquipo();
}

export async function abrirProyectoNuevo() {
  await cargarEquipo();
  estado.abiertos.proyectoNuevo.value = true;
}

/** Pide al servidor que escriba en disco y espera su confirmación. */
export function confirmarEnDisco() {
  const proveedor = estado.proveedor;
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

export const estaConectado = () =>
  estado.proveedor.configuration.websocketProvider.status === 'connected' && estado.proveedor.isSynced;

// --- Grafo e historial (se dibujan a mano, en diálogos que ya están en la página) ---------------

export function verGrafo() {
  cerrarLateral();
  mostrarGrafo({
    notas: listarNotas(estado.doc),
    actual: estado.abierta.value,
    presentes: new Map(estado.presentes.value.map((e) => [e.nota, e.user.color])),
    abrir,
  });
}

export function verHistorial() {
  const id = estado.abierta.value;
  const nota = id ? notaDe(estado.doc, id) : null;
  if (!nota) return;
  mostrarHistorial({ id, nombre: nombreDe(nota.get('ruta')), ytexto: nota.get('texto'), puedeRestaurar: !nota.get('borrada') });
}
