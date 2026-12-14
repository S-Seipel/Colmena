// Entrar, salir y mantenerse conectado: la sesión, el documento compartido y la presencia.
import * as Y from 'yjs';
import { HocuspocusProvider } from '@hocuspocus/provider';
import { IndexeddbPersistence } from 'y-indexeddb';
import { NOMBRE_DOC, listarNotas, notaDe } from '../compartido/boveda.js';
import { abrir, confirmarEnDisco, cargarEquipo, enfocarBuscador, estaConectado, ponerModo } from './acciones.js';
import { anotar, leer } from './almacen.js';
import { pedir, usarSesion } from './api.js';
import { candidatosDeColor } from './componentes/comun.jsx';
import { avisar, estado } from './estado.js';
import { apiDePlugins, cargarPlugins } from './plugins.js';

let local; // la copia de este navegador (IndexedDB)
let cambiandoClave = false;
let sinDisco = false; // el servidor avisó que no puede escribir

const NO_HAY_SERVIDOR = 'No encuentro el servidor. Revisá que Colmena esté prendida.';

// --- Ingreso ---------------------------------------------------------------

const ingreso = (cambios) => { estado.ingreso.value = { ...estado.ingreso.value, ...cambios }; };

function mostrarIngreso(mensaje = '') {
  estado.dentro.value = false;
  ingreso({ mensaje, ocupado: false });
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

/** La clave se usa una sola vez para pedir una sesión; el navegador no la guarda. Devuelve true si la aceptaron. */
export async function enviarIngreso({ usuario, clave, recordar }) {
  ingreso({ ocupado: true, mensaje: '' });
  let respuesta;
  let cuerpo;
  try {
    respuesta = await fetch('entrar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usuario: usuario.trim(), clave: clave.trim() }),
    });
    cuerpo = await respuesta.json();
  } catch {
    mostrarIngreso(NO_HAY_SERVIDOR);
    return false;
  }
  if (!respuesta.ok) {
    mostrarIngreso(cuerpo.error);
    return false;
  }
  entrar(cuerpo, recordar ? 'localStorage' : 'sessionStorage');
  return true;
}

/** sesion: { nombre, sesion } tal como la devuelve el servidor. */
async function entrar(sesion, dondeGuardar) {
  ingreso({ ocupado: true, mensaje: '' });

  let info;
  try {
    info = await (await fetch('info')).json();
  } catch {
    return mostrarIngreso(NO_HAY_SERVIDOR);
  }

  estado.maximoAdjunto = info.maximoAdjunto ?? estado.maximoAdjunto;
  usarSesion(sesion.sesion);
  const doc = new Y.Doc();
  let adentro = false;
  const demora = setTimeout(() => ingreso({ mensaje: 'Todavía no logro conectarme. Sigo intentando.' }), 8000);
  const proveedor = new HocuspocusProvider({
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
      actualizarConexion();
    },
    onStatus: () => actualizarConexion(),
    onUnsyncedChanges: () => actualizarConexion(),
    onSynced() {
      if (adentro) return actualizarConexion();
      adentro = true;
      clearTimeout(demora);
      anotar('colmena-sesion', JSON.stringify(sesion), dondeGuardar);
      // Copia local: si se corta la conexión o cerrás la pestaña, no perdés nada.
      local = new IndexeddbPersistence(`colmena-${info.id}`, doc);
      let arrancada = false;
      const arrancarUnaVez = () => { if (!arrancada) { arrancada = true; arrancar({ doc, proveedor, nombre: sesion.nombre }); } };
      // La galleta deja que el navegador muestre las imágenes y cargue los plugins.
      const galleta = pedir('sesion', { metodo: 'POST', json: { recordar: dondeGuardar === 'localStorage' } })
        .catch(() => {});
      local.once('synced', () => galleta.then(arrancarUnaVez));
      setTimeout(arrancarUnaVez, 1500); // por si el navegador no permite guardar
    },
  });
}

// --- Ya adentro ------------------------------------------------------------

function arrancar({ doc, proveedor, nombre }) {
  estado.conectar({ doc, proveedor, nombre });
  ajustarColor(nombre);
  proveedor.awareness.on('change', () => ajustarColor(nombre));

  const inicial = location.hash.slice(1);
  const notas = listarNotas(doc);
  const primera = notaDe(doc, inicial)
    ? inicial
    : (notas.find((n) => n.ruta === 'Bienvenida') ?? notas[0])?.id;
  ponerModo(leer('colmena-modo') ?? (innerWidth > 900 ? 'dividido' : 'escribir'));
  estado.dentro.value = true;
  abrir(primera ?? null);
  actualizarConexion();

  const listo = leer('colmena-listo', 'sessionStorage');
  if (listo) avisar(listo);
  anotar('colmena-listo', null, 'sessionStorage');
  cargarPlugins(apiDePlugins(nombre));
  cargarEquipo();
}

// Un color por persona. Si dos coinciden, cambia quien tiene el número de cliente
// más alto, así no se quedan alternando.
function ajustarColor(nombre) {
  const { doc, proveedor } = estado;
  const antes = [...proveedor.awareness.getStates()]
    .filter(([cliente, e]) => cliente < doc.clientID && e.user)
    .map(([, e]) => e.user);
  const candidatos = candidatosDeColor(nombre);
  const color =
    antes.find((u) => u.name === nombre)?.color ?? // la misma persona en otra pestaña
    candidatos.find((c) => !antes.some((u) => u.color === c)) ??
    candidatos[0];
  if (proveedor.awareness.getLocalState()?.user?.color === color) return;
  proveedor.awareness.setLocalStateField('user', { name: nombre, color, colorLight: `${color}33` });
  estado.miColor.value = color;
}

function actualizarConexion() {
  const proveedor = estado.proveedor;
  if (!proveedor || !estado.dentro.value) return;
  const nueva = { conectado: estaConectado(), sinDisco, sinGuardar: proveedor.hasUnsyncedChanges };
  const hoy = estado.conexion.value;
  if (nueva.conectado !== hoy.conectado || nueva.sinDisco !== hoy.sinDisco || nueva.sinGuardar !== hoy.sinGuardar) {
    estado.conexion.value = nueva;
  }
}

/** Pone la clave del equipo. Las sesiones de los demás se cierran; la de quien la cambia sigue. */
export async function cambiarClaveDelEquipo(nueva) {
  cambiandoClave = true;
  try {
    const sesion = await pedir('clave', { metodo: 'POST', json: { nueva } });
    const donde = sesionGuardada()?.donde ?? 'sessionStorage';
    anotar('colmena-sesion', JSON.stringify(sesion), donde);
    anotar('colmena-listo', 'Cambiaste la clave del equipo. Los demás tienen que entrar con la nueva.', 'sessionStorage');
    location.reload();
  } catch (fallo) {
    cambiandoClave = false;
    throw fallo;
  }
}

export async function salir() {
  // La copia de esta PC solo se borra si el servidor confirma que ya está en su disco.
  if (await confirmarEnDisco()) {
    // Con otra pestaña abierta el borrado queda pendiente: no se espera para siempre.
    await Promise.race([local?.clearData(), new Promise((resolver) => setTimeout(resolver, 1500))]);
  }
  await pedir('salir', { metodo: 'POST' }).catch(() => {});
  olvidarSesion();
  location.href = location.pathname;
}

// --- Arranque --------------------------------------------------------------

export function iniciar() {
  // Soltar un archivo fuera del editor no debe sacarte de la app para abrirlo.
  for (const tipo of ['dragover', 'drop']) {
    addEventListener(tipo, (e) => e.dataTransfer?.types.includes('Files') && e.preventDefault());
  }
  addEventListener('keydown', (e) => {
    if (!e.defaultPrevented && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && estado.dentro.value) {
      e.preventDefault();
      enfocarBuscador();
    }
  });
  addEventListener('hashchange', () => {
    const id = location.hash.slice(1);
    if (estado.doc && id !== estado.abierta.value && notaDe(estado.doc, id)) abrir(id);
  });

  const guardada = sesionGuardada();
  mostrarIngreso(leer('colmena-aviso', 'sessionStorage') ?? '');
  anotar('colmena-aviso', null, 'sessionStorage');
  if (guardada) {
    ingreso({ usuario: guardada.dato.nombre });
    entrar(guardada.dato, guardada.donde);
  } else {
    olvidarSesion(); // borra la clave que guardaba la versión anterior
  }
}
