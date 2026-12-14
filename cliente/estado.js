// El estado de la pantalla. Es lo único que mira la interfaz: cuando algo cambia (en el documento
// compartido o en la pantalla), los componentes que lo usan se redibujan solos.
//
//   documento de Yjs  ──(observeDeep, como mucho cada 80 ms)──▶  version
//   version / abierta / consulta ...  ──▶  notas, resumen, tareaAbierta ...  (computed, se calculan al usarse)
//
// Lo que se calcula con `estable` solo avisa si el resultado cambió de verdad, así escribir en una nota
// no redibuja la barra lateral ni los diálogos que no dependen del texto.
import { computed, signal } from '@preact/signals';
import { listarNotas, notaDe, notasDe, notasQueEnlazan, resolverEnlace } from '../compartido/boveda.js';
import { leerBoveda, resumenDeProyectos } from '../compartido/proyectos.js';
import { leerTarea } from '../compartido/tareas.js';
import { aHtml } from './vista.js';
import { anotar, leer, leerJson } from './almacen.js';
import { hoy } from './fechas.js';

/** Un computed que mantiene el mismo objeto mientras el contenido no cambie (se compara como JSON). */
export function estable(calcular) {
  let ultimo;
  let firma;
  return computed(() => {
    const nuevo = calcular();
    const nueva = JSON.stringify(nuevo) ?? 'undefined';
    if (nueva !== firma) { firma = nueva; ultimo = nuevo; }
    return ultimo;
  });
}

/** El ancho de la barra lateral, en píxeles. */
export const ANCHO_LATERAL = Object.freeze({ min: 200, max: 520, defecto: 272 });
export const limitarAncho = (px) => {
  const n = Number(px);
  if (!Number.isFinite(n) || n <= 0) return ANCHO_LATERAL.defecto;
  return Math.min(ANCHO_LATERAL.max, Math.max(ANCHO_LATERAL.min, Math.round(n)));
};

export const DIALOGOS = ['tablero', 'proyectos', 'proyectoNuevo', 'historial', 'grafo', 'equipo', 'ruta'];

export function crearEstado() {
  const version = signal(0);
  const e = {
    // No reactivos: se fijan al entrar y no cambian mientras se usa la app.
    doc: null,
    proveedor: null,
    editor: null, // el editor de CodeMirror de la nota abierta
    maximoAdjunto: 20 * 1024 * 1024,

    version,
    dia: signal(hoy()), // al cambiar el día, las tareas pasan a vencidas
    dentro: signal(false), // ya entró (si no, se ve el ingreso)
    ingreso: signal({ mensaje: '', ocupado: false, usuario: '' }),
    nombre: signal(''),
    miColor: signal('#5e687a'),
    abierta: signal(null), // id de la nota en pantalla
    equipo: signal([]), // nombres de las cuentas, para elegir responsable
    presentes: signal([]), // los otros conectados: { user: {name, color}, nota }
    conexion: signal({ conectado: false, sinDisco: false, sinGuardar: false }),
    consulta: signal(''),
    modo: signal(leer('colmena-modo') ?? 'dividido'),
    lateral: signal(false), // en pantallas angostas, si la barra lateral está a la vista
    lateralPlegado: signal(leer('colmena-lateral-plegado') === '1'), // en pantallas anchas, si está escondida
    anchoLateral: signal(limitarAncho(leer('colmena-lateral-ancho'))), // en pantallas anchas
    cerradas: signal(new Set(leerJson('colmena-cerradas', []))), // carpetas cerradas del árbol
    abiertos: Object.fromEntries(DIALOGOS.map((nombre) => [nombre, signal(false)])), // diálogos a la vista
    pedido: signal(null), // lo que pide el diálogo de nombre de nota
    tablero: {
      mias: signal(leer('colmena-tablero-mias') === '1'),
      agrupar: signal(leer('colmena-tablero-agrupar') || 'nada'),
      proyecto: signal(leer('colmena-tablero-proyecto') ?? ''), // carpeta del proyecto, o '' para todos
      enfocar: signal(null), // servicio al que hay que acercarse al abrir
    },
    avisos: signal([]),
    botonesDePlugins: signal([]),
    bloques: signal(new Map()), // lenguaje -> función con la que un plugin dibuja un bloque de código
  };

  // --- Lo que sale del documento -------------------------------------------

  const hayDoc = () => Boolean(e.doc);
  e.notas = estable(() => (version.value, hayDoc() ? listarNotas(e.doc).map(({ id, ruta }) => ({ id, ruta })) : []));
  e.papelera = estable(() => (version.value, hayDoc() ? listarNotas(e.doc, { borradas: true }).map(({ id, ruta }) => ({ id, ruta })) : []));

  const notaVisible = () => (hayDoc() && e.abierta.value ? notaDe(e.doc, e.abierta.value) : null);
  e.rutaAbierta = computed(() => (version.value, notaVisible()?.get('ruta') ?? null));
  e.borradaAbierta = computed(() => (version.value, Boolean(notaVisible()?.get('borrada'))));
  e.tareaAbierta = estable(() => {
    version.value;
    const nota = notaVisible();
    return nota && !nota.get('borrada') ? leerTarea(nota.get('texto').toString()) : null;
  });
  /** La nota abierta en HTML, con los [[enlaces]] ya resueltos. */
  e.htmlAbierto = computed(() => {
    version.value;
    const nota = notaVisible();
    if (!nota) return '';
    const notas = listarNotas(e.doc);
    return aHtml(nota.get('texto').toString(), (destino) => resolverEnlace(destino, notas));
  });
  /** Qué notas enlazan a la abierta. */
  e.enlazanAbierta = estable(() => {
    version.value;
    const id = e.abierta.value;
    return hayDoc() && id ? notasQueEnlazan(e.doc, id).map(({ id: otra, ruta }) => ({ id: otra, ruta })) : [];
  });

  e.boveda = estable(() => (version.value, hayDoc() ? leerBoveda(e.doc) : { proyectos: [], servicios: [], tareas: [] }));
  e.resumen = estable(() => resumenDeProyectos(e.boveda.value, (e.dia.value, hoy())));

  // --- Acciones sobre el estado --------------------------------------------

  let pendiente = null;
  let desuscribir = [];

  /** Se engancha al documento y a la presencia. Como mucho una actualización cada 80 ms, aunque alguien escriba sin parar. */
  e.conectar = ({ doc, proveedor, nombre }) => {
    e.desconectar();
    e.doc = doc;
    e.proveedor = proveedor;
    e.nombre.value = nombre;
    const alCambiar = () => { pendiente ??= setTimeout(() => { pendiente = null; version.value++; }, 80); };
    notasDe(doc).observeDeep(alCambiar);
    const alCambiarPresencia = () => { e.presentes.value = otros(); };
    proveedor?.awareness.on('change', alCambiarPresencia);
    const reloj = setInterval(() => { e.dia.value = hoy(); }, 60_000);
    reloj.unref?.();
    desuscribir = [
      () => notasDe(doc).unobserveDeep(alCambiar),
      () => proveedor?.awareness.off('change', alCambiarPresencia),
      () => clearInterval(reloj),
    ];
    version.value++;
    alCambiarPresencia();
  };

  e.desconectar = () => {
    for (const f of desuscribir) f();
    desuscribir = [];
    clearTimeout(pendiente);
    pendiente = null;
  };

  function otros() {
    if (!e.proveedor) return [];
    return [...e.proveedor.awareness.getStates()]
      .filter(([cliente, estado]) => cliente !== e.doc.clientID && estado.user)
      .map(([, estado]) => ({ user: estado.user, nota: estado.nota ?? null }));
  }

  e.alternarCarpeta = (ruta, abierta) => {
    if (abierta !== e.cerradas.value.has(ruta)) return; // ya estaba así
    const cerradas = new Set(e.cerradas.value);
    if (abierta) cerradas.delete(ruta);
    else cerradas.add(ruta);
    e.cerradas.value = cerradas;
    anotar('colmena-cerradas', JSON.stringify([...cerradas]));
  };

  e.avisar = (mensaje) => {
    const aviso = { id: Math.random().toString(36).slice(2), texto: String(mensaje) };
    e.avisos.value = [...e.avisos.value, aviso];
    setTimeout(() => { e.avisos.value = e.avisos.value.filter((a) => a.id !== aviso.id); }, 6000);
  };

  return e;
}

export const estado = crearEstado();
export const avisar = (mensaje) => estado.avisar(mensaje);
