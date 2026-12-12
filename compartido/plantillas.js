// Plantillas de proyecto. Son notas comunes (el equipo las edita como cualquier otra) con este formato:
//
//   ---
//   tipo: plantilla
//   ---
//   # Proyecto de cliente
//
//   ## Ficha
//   Lo que va en la ficha del proyecto. Los títulos adentro van con ### (en la ficha quedan con ##).
//
//   ## Servicio: Landing
//   Responsable: Ana                      <- opcional: quién viene elegido
//   Lo que explica el servicio.
//   - [ ] 1 Recibir los textos | cliente   <- empieza en "Esperando al cliente"
//   - [ ] 2 Armar la landing
//
//   ## Servicio: Render exterior | opcional    <- viene sin tildar
//
// Los textos pueden usar {{cliente}}, {{proyecto}}, {{servicio}}, {{responsable}} y {{servicios}}.
import { crearNota, listarNotas } from './boveda.js';
import { limpiarRuta, nombreDe } from './rutas.js';
import { textoDeProyecto, textoDeServicio, tramo } from './proyectos.js';
import { camposDelEncabezado, plano, textoDeTarea } from './tareas.js';

const ENCABEZADO = /^---\n[\s\S]*?\n---(?:\n|$)/;
const nombreLimpio = (s) => s.replace(/[\\/]+/g, '-').replace(/\s+/g, ' ').trim();

/** { ficha, servicios: [{ nombre, opcional, responsable, descripcion, tareas: [{ titulo, esperando }] }] } o null si no es una plantilla. */
export function leerPlantilla(texto) {
  const campos = camposDelEncabezado(texto);
  if (!campos || plano(campos.get('tipo') ?? '') !== 'plantilla') return null;
  const ficha = [];
  const servicios = [];
  let seccion = null; // 'ficha' | 'servicio' | otra cosa: se ignora
  let actual = null;
  for (const linea of texto.replace(ENCABEZADO, '').split('\n')) {
    const titulo = /^##(?!#)\s+(.+?)\s*$/.exec(linea)?.[1].replace(/\s+#+$/, '');
    if (titulo !== undefined) {
      actual = null;
      const servicio = /^servicio\s*:\s*(.*)$/i.exec(titulo);
      if (servicio) {
        const [nombre, ...marcas] = servicio[1].split('|').map((x) => x.trim());
        const limpio = nombreLimpio(nombre);
        seccion = 'servicio';
        if (limpio && !servicios.some((s) => plano(s.nombre) === plano(limpio))) {
          actual = { nombre: limpio, opcional: marcas.some((m) => plano(m) === 'opcional'), responsable: '', lineas: [], tareas: [] };
          servicios.push(actual);
        }
      } else {
        seccion = plano(titulo) === 'ficha' ? 'ficha' : null;
      }
      continue;
    }
    if (seccion === 'ficha') ficha.push(linea);
    if (seccion !== 'servicio' || !actual) continue;
    const tarea = /^\s*[-*+]\s+\[[ xX]\]\s+(.+?)\s*$/.exec(linea);
    const responsable = /^responsable\s*:\s*(.+?)\s*$/i.exec(linea.trim());
    if (tarea) {
      const [nombre, ...marcas] = tarea[1].split('|').map((x) => x.trim());
      const limpio = nombreLimpio(nombre);
      if (limpio) actual.tareas.push({ titulo: limpio, esperando: marcas.some((m) => ['cliente', 'esperando'].includes(plano(m))) });
    } else if (responsable) {
      actual.responsable = responsable[1];
    } else {
      actual.lineas.push(linea);
    }
  }
  return {
    // Dentro de la ficha los títulos van con ###: acá suben un nivel.
    ficha: ficha.join('\n').trim().replace(/^#(#{2,})/gm, '$1'),
    servicios: servicios.map(({ lineas, ...s }) => ({ ...s, descripcion: lineas.join('\n').trim() })),
  };
}

/** Las notas que sirven de plantilla: { id, ruta, nombre, plantilla }. */
export function plantillasDe(doc) {
  const lista = [];
  for (const { id, ruta, texto } of listarNotas(doc)) {
    const contenido = texto.toString();
    if (!contenido.startsWith('---')) continue;
    const plantilla = leerPlantilla(contenido);
    if (plantilla) lista.push({ id, ruta, nombre: nombreDe(ruta), plantilla });
  }
  return lista;
}

const FICHA_POR_DEFECTO = '## Servicios\n\n{{servicios}}\n\n## Datos y contactos\n\n';

const llenar = (texto, variables) =>
  texto.replace(/\{\{\s*([\p{L}_]+)\s*\}\}/gu, (tal_cual, clave) =>
    (Object.hasOwn(variables, plano(clave)) ? variables[plano(clave)] : tal_cual));

/**
 * Las notas de un proyecto nuevo, listas para crear: la ficha, una ficha por cada servicio elegido
 * y sus tareas. servicios = [{ nombre, responsable }] (los que no están en la plantilla se ignoran).
 * Devuelve { carpeta, notas: [{ rol, ruta, texto }] }.
 */
export function armarProyecto(plantilla, { cliente, nombre, servicios, base = 'Clientes' }) {
  const elCliente = String(cliente ?? '').replace(/\s+/g, ' ').trim();
  const elNombre = String(nombre ?? '').replace(/\s+/g, ' ').trim();
  if (!elCliente) throw new Error('Falta el cliente.');
  if (!elNombre) throw new Error('Falta el nombre del proyecto.');
  const carpeta = `${limpiarRuta(base)}/${tramo(elCliente)}/${tramo(elNombre)}`;

  // Un servicio que la plantilla no define (uno que se agregó a mano) se crea igual, vacío: sin tareas hasta que alguien las cree.
  const elegidos = [];
  for (const pedido of servicios ?? []) {
    const escrito = String(pedido.nombre ?? '').replace(/\s+/g, ' ').trim();
    if (!escrito) continue;
    const nombreServicio = tramo(escrito);
    const definido = plantilla.servicios.find((s) => plano(s.nombre) === plano(nombreServicio))
      ?? { nombre: nombreServicio, descripcion: '', tareas: [], opcional: false };
    if (!elegidos.some((e) => plano(e.definido.nombre) === plano(definido.nombre))) {
      elegidos.push({ definido, responsable: String(pedido.responsable ?? '').trim() });
    }
  }
  if (!elegidos.length) throw new Error('Elegí al menos un servicio.');

  const rutaFichaDe = (s) => `${carpeta}/${tramo(s.nombre)}/Ficha del servicio`;
  const lista = elegidos
    .map(({ definido, responsable }) =>
      `- [[${rutaFichaDe(definido)}|${definido.nombre}]]${responsable ? ` — ${responsable}` : ''}`)
    .join('\n');
  const variables = { cliente: elCliente, proyecto: elNombre, servicios: lista };

  const notas = [{
    rol: 'ficha',
    ruta: `${carpeta}/Ficha`,
    texto: textoDeProyecto(elNombre, elCliente, llenar(plantilla.ficha || FICHA_POR_DEFECTO, variables).trim()),
  }];
  for (const { definido, responsable } of elegidos) {
    const propias = { ...variables, servicio: definido.nombre, responsable };
    notas.push({
      rol: 'servicio',
      ruta: rutaFichaDe(definido),
      texto: textoDeServicio(definido.nombre, { responsable, descripcion: llenar(definido.descripcion, propias) }),
    });
    for (const tarea of definido.tareas) {
      const titulo = llenar(tarea.titulo, propias);
      notas.push({
        rol: 'tarea',
        ruta: `${carpeta}/${tramo(definido.nombre)}/${tramo(titulo)}`,
        texto: textoDeTarea(nombreDe(tramo(titulo)), {
          estado: tarea.esperando ? 'esperando cliente' : 'por hacer', responsable, servicio: definido.nombre,
        }),
      });
    }
  }
  return { carpeta, notas };
}

/** Crea el proyecto en la bóveda, todo junto. Devuelve { carpeta, fichaId, cantidad }. */
export function crearProyecto(doc, plantilla, datos) {
  const { carpeta, notas } = armarProyecto(plantilla, datos);
  const prefijo = `${carpeta.toLowerCase()}/`;
  if (listarNotas(doc).some((n) => n.ruta.toLowerCase().startsWith(prefijo))) {
    throw new Error('Ya existe un proyecto con ese nombre para ese cliente.');
  }
  let fichaId = null;
  doc.transact(() => {
    for (const nota of notas) {
      const id = crearNota(doc, nota.ruta, nota.texto);
      if (nota.rol === 'ficha') fichaId = id;
    }
  });
  return { carpeta, fichaId, cantidad: notas.length };
}

// --- La plantilla de ejemplo --------------------------------------------------

export const RUTA_PLANTILLA_EJEMPLO = 'Plantillas/Proyecto de cliente';

export const PLANTILLA_EJEMPLO = `---
tipo: plantilla
---
# Proyecto de cliente

Esta nota es la plantilla de «Proyecto nuevo». Editala para que quede como trabaja tu equipo.

- Cada título que empieza con «## Servicio:» es un servicio que se tilda al crear el proyecto. Si le agregás « | opcional» al final del título, viene sin tildar.
- Cada casilla de un servicio es una tarea suya. Si terminás la línea con « | cliente», la tarea empieza en «Esperando al cliente».
- Una línea «Responsable: Nombre» deja elegida a esa persona (tiene que ser una cuenta del equipo).
- Lo que está en «## Ficha» va a la ficha del proyecto. Adentro, los títulos van con ### y en la ficha quedan con ##.
- En los textos podés usar las palabras {{cliente}}, {{proyecto}}, {{servicio}} y {{responsable}}. {{servicios}} arma la lista de servicios del proyecto.
- Poné los títulos de las tareas sin dos puntos y de menos de 60 letras. Los números del principio las mantienen en orden.

## Ficha

### Servicios

{{servicios}}

### Datos y contactos

- Contacto de {{cliente}}:
- Correo:

### Decisiones pendientes

- [ ] Fecha de entrega
- [ ] Presupuesto acordado

## Servicio: Diseño

Propuesta visual de {{proyecto}}.

- [ ] 1 Recibir logo y colores | cliente
- [ ] 2 Armar la propuesta visual
- [ ] 3 Revisar con el cliente

## Servicio: Desarrollo

Construcción de {{proyecto}}.

- [ ] 1 Recibir textos y fotos | cliente
- [ ] 2 Construir la primera versión
- [ ] 3 Revisar con el cliente
- [ ] 4 Publicar

## Servicio: Contenido | opcional

- [ ] 1 Definir los textos
- [ ] 2 Cargar el contenido
`;
