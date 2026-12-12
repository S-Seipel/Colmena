// Proyectos de clientes. Un proyecto es una carpeta con una nota "ficha" adentro:
//
//   Clientes/Aurora/Torre Costanera/Ficha            tipo: proyecto, cliente: Aurora
//   Clientes/Aurora/Torre Costanera/Landing/Ficha del servicio   tipo: servicio, responsable: Ana
//   Clientes/Aurora/Torre Costanera/Landing/Armar la landing     tipo: tarea, servicio: Landing
//
// Todo son notas con encabezado, como las tareas: no hay una base de datos aparte,
// así que todo sigue siendo .md y se sincroniza igual que el resto.
import { listarNotas, crearNota, notaDe } from './boveda.js';
import { carpetaDe, limpiarRuta, nombreDe } from './rutas.js';
import { camposDelEncabezado, escribirValor, plano, ponerCampo, tareaDeCampos } from './tareas.js';

/** Un nombre que sirve como un solo tramo de ruta: sin barras. */
export const tramo = (valor) => limpiarRuta(String(valor ?? '').replace(/[\\/]+/g, '-'));

const porVencimiento = (a, b) =>
  (a.vence || '9999').localeCompare(b.vence || '9999') || a.ruta.localeCompare(b.ruta, 'es', { numeric: true });

/**
 * Lee de una sola pasada lo que hay en la bóveda:
 *   proyectos: { id, ruta, carpeta, nombre, cliente }
 *   servicios: { id, ruta, carpeta, nombre, responsable, proyecto }
 *   tareas:    { id, ruta, estado, responsable, servicio, vence, proyecto }
 * "proyecto" es la carpeta del proyecto al que pertenece (la más profunda que la contiene) o "".
 */
export function leerBoveda(doc) {
  const proyectos = new Map();
  const servicios = [];
  const tareas = [];
  for (const { id, ruta, texto } of listarNotas(doc)) {
    const contenido = texto.toString();
    if (!contenido.startsWith('---')) continue; // lo más común: una nota sin encabezado
    const campos = camposDelEncabezado(contenido);
    if (!campos) continue;
    const tipo = plano(campos.get('tipo') ?? '');
    if (tipo === 'proyecto') {
      const carpeta = carpetaDe(ruta);
      if (!carpeta || proyectos.has(carpeta)) continue;
      proyectos.set(carpeta, {
        id, ruta, carpeta, nombre: nombreDe(carpeta),
        cliente: (campos.get('cliente') ?? '').trim() || nombreDe(carpetaDe(carpeta)),
      });
    } else if (tipo === 'servicio') {
      servicios.push({
        id, ruta, carpeta: carpetaDe(ruta),
        nombre: (campos.get('servicio') ?? '').trim() || nombreDe(carpetaDe(ruta)),
        responsable: (campos.get('responsable') ?? '').trim(),
      });
    } else if (tipo === 'tarea') {
      tareas.push({ id, ruta, ...tareaDeCampos(campos) });
    }
  }
  const carpetas = [...proyectos.keys()].sort((a, b) => b.length - a.length);
  const proyectoDe = (ruta) => {
    const minuscula = ruta.toLowerCase();
    return carpetas.find((c) => minuscula.startsWith(`${c.toLowerCase()}/`)) ?? '';
  };
  for (const s of servicios) s.proyecto = proyectoDe(s.ruta);
  for (const t of tareas) t.proyecto = proyectoDe(t.ruta);
  tareas.sort(porVencimiento);
  return {
    proyectos: [...proyectos.values()].sort(
      (a, b) => a.cliente.localeCompare(b.cliente, 'es') || a.nombre.localeCompare(b.nombre, 'es', { numeric: true })),
    servicios,
    tareas,
  };
}

/** Cómo viene cada proyecto: sus servicios con responsable y avance, y los totales. hoy = "AAAA-MM-DD". */
export function resumenDeProyectos({ proyectos, servicios, tareas }, hoy) {
  return proyectos.map((proyecto) => {
    const mapa = new Map();
    const entrada = (nombre) => {
      const clave = plano(nombre);
      if (!mapa.has(clave)) {
        mapa.set(clave, { nombre, notaId: null, responsable: '', total: 0, hechas: 0, esperando: 0, vencidas: 0, proxima: '' });
      }
      return mapa.get(clave);
    };
    for (const s of servicios) {
      if (s.proyecto !== proyecto.carpeta) continue;
      const e = entrada(s.nombre);
      e.notaId ??= s.id;
      e.nombre = s.nombre;
      e.responsable ||= s.responsable;
    }
    const totales = { total: 0, hechas: 0, esperando: 0, vencidas: 0 };
    for (const t of tareas) {
      if (t.proyecto !== proyecto.carpeta) continue;
      const e = entrada(t.servicio);
      for (const cuenta of [e, totales]) {
        cuenta.total++;
        if (t.estado === 'hecho') cuenta.hechas++;
        if (t.estado === 'esperando cliente') cuenta.esperando++;
        if (t.estado !== 'hecho' && t.vence && t.vence < hoy) cuenta.vencidas++;
      }
      if (t.estado !== 'hecho' && t.vence && (!e.proxima || t.vence < e.proxima)) e.proxima = t.vence;
    }
    const lista = [...mapa.values()].sort((a, b) =>
      (a.nombre === '') - (b.nombre === '') || a.nombre.localeCompare(b.nombre, 'es', { numeric: true }));
    return { ...proyecto, servicios: lista, ...totales };
  });
}

/** A qué proyecto y servicio pertenece una nota por su carpeta: { proyecto, servicio, responsable } (vacíos si a ninguno). */
export function contextoDeRuta({ proyectos, servicios }, ruta) {
  const minuscula = ruta.toLowerCase();
  const dentro = (carpeta) => minuscula.startsWith(`${carpeta.toLowerCase()}/`);
  const proyecto = proyectos.filter((p) => dentro(p.carpeta)).sort((a, b) => b.carpeta.length - a.carpeta.length)[0];
  if (!proyecto) return { proyecto: '', servicio: '', responsable: '' };
  const servicio = servicios.find((s) => s.proyecto === proyecto.carpeta && dentro(s.carpeta));
  return { proyecto: proyecto.carpeta, servicio: servicio?.nombre ?? '', responsable: servicio?.responsable ?? '' };
}

export function responsableDeServicio({ servicios }, proyecto, servicio) {
  const clave = plano(servicio);
  return servicios.find((s) => s.proyecto === proyecto && plano(s.nombre) === clave)?.responsable ?? '';
}

// --- Escribir ----------------------------------------------------------------

export function textoDeProyecto(nombre, cliente, cuerpo = '') {
  return `---\ntipo: proyecto\ncliente: ${escribirValor(cliente)}\n---\n# ${nombre}\n\n${cuerpo ? `${cuerpo}\n` : ''}`;
}

export function textoDeServicio(nombre, { responsable = '', descripcion = '' } = {}) {
  const lineas = ['tipo: servicio', `servicio: ${escribirValor(nombre)}`];
  if (responsable) lineas.push(`responsable: ${escribirValor(responsable)}`);
  return `---\n${lineas.join('\n')}\n---\n# ${nombre}\n\n${descripcion ? `${descripcion}\n` : ''}`;
}

/**
 * Le da un servicio a una persona. Las tareas que todavía no terminaron y eran de quien lo tenía
 * antes (o de nadie) pasan a la nueva; las que ya tenían a otra persona no se tocan.
 */
export function asignarServicio(doc, { proyecto, servicio, responsable }) {
  const boveda = leerBoveda(doc);
  const clave = plano(servicio);
  const nota = boveda.servicios.find((s) => s.proyecto === proyecto && plano(s.nombre) === clave);
  const anterior = nota?.responsable ?? '';
  doc.transact(() => {
    if (nota) {
      const texto = notaDe(doc, nota.id)?.get('texto');
      if (texto) ponerCampo(texto, 'responsable', responsable);
    } else {
      crearNota(doc, `${proyecto}/${tramo(servicio)}/Ficha del servicio`, textoDeServicio(servicio, { responsable }));
    }
    for (const t of boveda.tareas) {
      if (t.proyecto !== proyecto || plano(t.servicio) !== clave || t.estado === 'hecho') continue;
      if (t.responsable !== '' && plano(t.responsable) !== plano(anterior)) continue;
      const texto = notaDe(doc, t.id)?.get('texto');
      if (texto) ponerCampo(texto, 'responsable', responsable);
    }
  });
}
