import assert from 'node:assert/strict';
import test from 'node:test';
import * as Y from 'yjs';
import { borrarNota, crearNota, listarNotas, renombrarNota } from '../compartido/boveda.js';
import { leerTarea, textoDeTarea } from '../compartido/tareas.js';
import { asignarServicio, contextoDeRuta, leerBoveda, resumenDeProyectos, responsableDeServicio, textoDeProyecto, textoDeServicio } from '../compartido/proyectos.js';
import { PLANTILLA_EJEMPLO, armarProyecto, crearProyecto, leerPlantilla, plantillasDe } from '../compartido/plantillas.js';

const HOY = '2026-12-11';

test('leerBoveda separa proyectos, servicios y tareas, y asigna cada tarea a su proyecto', () => {
  const doc = new Y.Doc();
  crearNota(doc, 'Clientes/Aurora/Torre/Ficha', textoDeProyecto('Torre', 'Aurora Desarrollos'));
  crearNota(doc, 'Clientes/Aurora/Torre/Landing/Ficha del servicio', textoDeServicio('Landing', { responsable: 'Ana' }));
  crearNota(doc, 'Clientes/Aurora/Torre/Landing/Armar', textoDeTarea('Armar', { servicio: 'Landing', vence: '2026-12-20' }));
  crearNota(doc, 'Clientes/Aurora/Torre/Suelta', textoDeTarea('Suelta'));
  crearNota(doc, 'Clientes/Aurora/Otra torre/Ficha', textoDeProyecto('Otra torre', 'Aurora Desarrollos'));
  crearNota(doc, 'Tareas/De siempre', textoDeTarea('De siempre'));
  crearNota(doc, 'Una nota común', '# nada');
  crearNota(doc, 'Con etiquetas', '---\ntags: [a]\n---\nhola');
  const borrada = crearNota(doc, 'Clientes/Aurora/Torre/Borrada', textoDeTarea('Borrada'));
  borrarNota(doc, borrada);

  const b = leerBoveda(doc);
  assert.deepEqual(b.proyectos.map((p) => [p.nombre, p.cliente, p.carpeta]), [
    ['Otra torre', 'Aurora Desarrollos', 'Clientes/Aurora/Otra torre'],
    ['Torre', 'Aurora Desarrollos', 'Clientes/Aurora/Torre'],
  ]);
  assert.deepEqual(b.servicios.map((s) => [s.nombre, s.responsable, s.proyecto]), [['Landing', 'Ana', 'Clientes/Aurora/Torre']]);
  assert.deepEqual(b.tareas.map((t) => [t.ruta, t.proyecto, t.servicio]), [
    ['Clientes/Aurora/Torre/Landing/Armar', 'Clientes/Aurora/Torre', 'Landing'], // la que vence primero
    ['Clientes/Aurora/Torre/Suelta', 'Clientes/Aurora/Torre', ''],
    ['Tareas/De siempre', '', ''],
  ]);
});

test('un proyecto sin cliente en la ficha toma el nombre de la carpeta de arriba', () => {
  const doc = new Y.Doc();
  crearNota(doc, 'Clientes/Aurora/Torre/Ficha', '---\ntipo: proyecto\n---\n# Torre');
  crearNota(doc, 'Suelto/Ficha', '---\ntipo: proyecto\n---\n# x');
  crearNota(doc, 'Ficha', '---\ntipo: proyecto\n---\n# en la raíz: no hay carpeta, no es un proyecto');
  const b = leerBoveda(doc);
  assert.deepEqual(b.proyectos.map((p) => [p.nombre, p.cliente]), [['Suelto', ''], ['Torre', 'Aurora']]);
});

test('resumenDeProyectos cuenta avance, espera, vencidas y próxima fecha por servicio', () => {
  const doc = new Y.Doc();
  crearNota(doc, 'C/P/Ficha', textoDeProyecto('P', 'C'));
  crearNota(doc, 'C/P/B/Ficha del servicio', textoDeServicio('B', { responsable: 'Beto' }));
  crearNota(doc, 'C/P/B/1', textoDeTarea('1', { servicio: 'B', estado: 'hecho', vence: '2026-01-01' }));
  crearNota(doc, 'C/P/B/2', textoDeTarea('2', { servicio: 'B', estado: 'esperando cliente', vence: '2026-12-01' }));
  crearNota(doc, 'C/P/B/3', textoDeTarea('3', { servicio: 'B', vence: '2026-12-30' }));
  crearNota(doc, 'C/P/A/1', textoDeTarea('1', { servicio: 'a', estado: 'en curso' })); // sin ficha de servicio
  crearNota(doc, 'C/P/Sin', textoDeTarea('Sin'));
  crearNota(doc, 'C/P/Vacio/Ficha del servicio', textoDeServicio('Vacío'));

  const [p] = resumenDeProyectos(leerBoveda(doc), HOY);
  assert.deepEqual([p.total, p.hechas, p.esperando, p.vencidas], [5, 1, 1, 1]);
  assert.deepEqual(p.servicios.map((s) => s.nombre), ['a', 'B', 'Vacío', ''], 'en orden, y las tareas sin servicio al final');
  const b = p.servicios.find((s) => s.nombre === 'B');
  assert.deepEqual([b.responsable, b.total, b.hechas, b.esperando, b.vencidas, b.proxima], ['Beto', 3, 1, 1, 1, '2026-12-01']);
  assert.equal(p.servicios.find((s) => s.nombre === 'Vacío').total, 0);
});

test('asignarServicio cambia al responsable del servicio y a sus tareas sin terminar', () => {
  const doc = new Y.Doc();
  crearNota(doc, 'C/P/Ficha', textoDeProyecto('P', 'C'));
  crearNota(doc, 'C/P/L/Ficha del servicio', textoDeServicio('L', { responsable: 'Ana' }));
  const ids = {
    suya: crearNota(doc, 'C/P/L/suya', textoDeTarea('suya', { servicio: 'L', responsable: 'Ana' })),
    sin: crearNota(doc, 'C/P/L/sin', textoDeTarea('sin', { servicio: 'L' })),
    ajena: crearNota(doc, 'C/P/L/ajena', textoDeTarea('ajena', { servicio: 'L', responsable: 'Caro' })),
    hecha: crearNota(doc, 'C/P/L/hecha', textoDeTarea('hecha', { servicio: 'L', responsable: 'Ana', estado: 'hecho' })),
    otro: crearNota(doc, 'C/P/M/otro', textoDeTarea('otro', { servicio: 'M', responsable: 'Ana' })),
  };
  asignarServicio(doc, { proyecto: 'C/P', servicio: 'L', responsable: 'Beto' });
  const quien = (id) => leerTarea(listarNotas(doc).find((n) => n.id === id).texto.toString()).responsable;
  assert.deepEqual(Object.fromEntries(Object.keys(ids).map((k) => [k, quien(ids[k])])),
    { suya: 'Beto', sin: 'Beto', ajena: 'Caro', hecha: 'Ana', otro: 'Ana' });
  assert.equal(responsableDeServicio(leerBoveda(doc), 'C/P', 'l'), 'Beto');

  // Un servicio que solo existía por sus tareas queda con su propia ficha.
  crearNota(doc, 'C/P/N/x', textoDeTarea('x', { servicio: 'N' }));
  asignarServicio(doc, { proyecto: 'C/P', servicio: 'N', responsable: 'Dani' });
  assert.equal(responsableDeServicio(leerBoveda(doc), 'C/P', 'N'), 'Dani');
  assert.ok(listarNotas(doc).some((n) => n.ruta === 'C/P/N/Ficha del servicio'));
  assert.equal(quien(listarNotas(doc).find((n) => n.ruta === 'C/P/N/x').id), 'Dani');

  asignarServicio(doc, { proyecto: 'C/P', servicio: 'L', responsable: '' });
  assert.equal(quien(ids.suya), '', 'sin responsable: se saca de las tareas que eran del anterior');
  assert.equal(quien(ids.ajena), 'Caro');
});

test('la plantilla de ejemplo se lee: servicios, tareas, marcas y ficha', () => {
  const p = leerPlantilla(PLANTILLA_EJEMPLO);
  assert.deepEqual(p.servicios.map((s) => [s.nombre, s.opcional, s.tareas.length]), [['Diseño', false, 3], ['Desarrollo', false, 4], ['Contenido', true, 2]]);
  assert.deepEqual(p.servicios[0].tareas[0], { titulo: '1 Recibir logo y colores', esperando: true });
  assert.equal(p.servicios[0].tareas[1].esperando, false);
  assert.match(p.ficha, /^## Servicios\n\n\{\{servicios\}\}/, 'los ### de la ficha suben a ##');
  assert.equal(p.servicios[0].descripcion, 'Propuesta visual de {{proyecto}}.');
  assert.equal(leerPlantilla('# Una nota'), null);
  assert.equal(leerPlantilla('---\ntipo: tarea\n---\n'), null);
});

test('leerPlantilla: responsable elegido, servicios repetidos y secciones sueltas', () => {
  const p = leerPlantilla(`---
tipo: plantilla
---
# X
## Notas para el equipo
- [ ] esto no es una tarea de ningún servicio
## Servicio: Landing | opcional
Responsable: Ana
Un texto
- [x] Ya hecha | Cliente
- [ ] Con barra a/b
## Servicio: landing
- [ ] repetido: se ignora el servicio entero
## servicio:   Tour   |  opcional  |  otra cosa
- [ ] Una
`);
  assert.deepEqual(p.servicios.map((s) => [s.nombre, s.opcional, s.responsable]), [['Landing', true, 'Ana'], ['Tour', true, '']]);
  assert.deepEqual(p.servicios[0].tareas, [{ titulo: 'Ya hecha', esperando: true }, { titulo: 'Con barra a-b', esperando: false }]);
  assert.equal(p.servicios[0].descripcion, 'Un texto');
  assert.equal(p.ficha, '');
});

test('un servicio que la plantilla no tiene se crea vacío, con su responsable', () => {
  const plantilla = leerPlantilla(PLANTILLA_EJEMPLO);
  const { carpeta, notas } = armarProyecto(plantilla, {
    cliente: 'Aurora', nombre: 'Torre',
    servicios: [{ nombre: 'Diseño' }, { nombre: ' Video  promocional: v2 ', responsable: 'Beto' }, { nombre: 'video promocional v2' }, { nombre: 'diseño' }],
  });
  const servicios = notas.filter((n) => n.rol === 'servicio');
  assert.deepEqual(servicios.map((n) => n.ruta), [
    `${carpeta}/Diseño/Ficha del servicio`, `${carpeta}/Video promocional v2/Ficha del servicio`]);
  assert.equal(servicios[1].texto, '---\ntipo: servicio\nservicio: Video promocional v2\nresponsable: Beto\n---\n# Video promocional v2\n\n');
  assert.equal(notas.filter((n) => n.rol === 'tarea' && /Video/.test(n.ruta)).length, 0);
  assert.match(notas[0].texto, /\[\[[^\]]*Video promocional v2\/Ficha del servicio\|Video promocional v2\]\] — Beto/);
  // Con una plantilla sin servicios también se puede crear un proyecto, solo con los propios.
  const vacia = leerPlantilla('---\ntipo: plantilla\n---\n# Vacía\n');
  assert.equal(armarProyecto(vacia, { cliente: 'A', nombre: 'B', servicios: [{ nombre: 'Landing' }] }).notas.length, 2);
  assert.throws(() => armarProyecto(vacia, { cliente: 'A', nombre: 'B', servicios: [{ nombre: '   ' }] }), /al menos un servicio/);
});

test('armarProyecto arma la carpeta, las fichas y las tareas con su responsable y su estado', () => {
  const plantilla = leerPlantilla(PLANTILLA_EJEMPLO);
  const { carpeta, notas } = armarProyecto(plantilla, {
    cliente: ' Aurora / Desarrollos ', nombre: 'Torre: Costanera',
    servicios: [{ nombre: 'desarrollo', responsable: 'Beto' }, { nombre: 'Diseño', responsable: 'Ana' }, { nombre: '  ' }],
  });
  assert.equal(carpeta, 'Clientes/Aurora - Desarrollos/Torre Costanera');
  assert.deepEqual(notas.map((n) => n.rol), ['ficha', 'servicio', 'tarea', 'tarea', 'tarea', 'tarea', 'servicio', 'tarea', 'tarea', 'tarea']);
  const ficha = notas[0].texto;
  assert.match(ficha, /^---\ntipo: proyecto\ncliente: Aurora \/ Desarrollos\n---\n# Torre: Costanera\n/);
  assert.match(ficha, /- \[\[Clientes\/Aurora - Desarrollos\/Torre Costanera\/Desarrollo\/Ficha del servicio\|Desarrollo\]\] — Beto/);
  assert.match(ficha, /Contacto de Aurora \/ Desarrollos:/);
  assert.doesNotMatch(ficha, /\{\{/);
  assert.match(notas[1].texto, /Construcción de Torre: Costanera\./);
  const primera = notas[2];
  assert.equal(primera.ruta, 'Clientes/Aurora - Desarrollos/Torre Costanera/Desarrollo/1 Recibir textos y fotos');
  assert.deepEqual(leerTarea(primera.texto), { estado: 'esperando cliente', responsable: 'Beto', servicio: 'Desarrollo', vence: '' });
  assert.equal(leerTarea(notas[3].texto).estado, 'por hacer');

  assert.throws(() => armarProyecto(plantilla, { cliente: '', nombre: 'x', servicios: [{ nombre: 'Diseño' }] }), /cliente/);
  assert.throws(() => armarProyecto(plantilla, { cliente: 'x', nombre: ' ', servicios: [{ nombre: 'Diseño' }] }), /nombre/);
  assert.throws(() => armarProyecto(plantilla, { cliente: 'x', nombre: 'y', servicios: [] }), /al menos un servicio/);
});

test('crearProyecto crea todo junto, se ve en el resumen y no pisa un proyecto que ya existe', () => {
  const doc = new Y.Doc();
  crearNota(doc, 'Plantillas/Proyecto de cliente', PLANTILLA_EJEMPLO);
  const [{ plantilla }] = plantillasDe(doc);
  let cambios = 0;
  doc.on('update', () => cambios++);
  const datos = { cliente: 'Aurora', nombre: 'Torre', servicios: [{ nombre: 'Diseño', responsable: 'Ana' }, { nombre: 'Desarrollo' }] };
  const { carpeta, fichaId, cantidad } = crearProyecto(doc, plantilla, datos);
  assert.equal(cambios, 1, 'un solo cambio para todos: no se ve a medio armar');
  assert.equal(cantidad, 10);
  assert.equal(listarNotas(doc).find((n) => n.id === fichaId).ruta, `${carpeta}/Ficha`);

  const [p] = resumenDeProyectos(leerBoveda(doc), HOY);
  assert.deepEqual([p.nombre, p.total, p.esperando, p.servicios.map((s) => [s.nombre, s.responsable, s.total])],
    ['Torre', 7, 2, [['Desarrollo', '', 4], ['Diseño', 'Ana', 3]]]);

  assert.throws(() => crearProyecto(doc, plantilla, datos), /Ya existe/);
  assert.equal(listarNotas(doc).length, 11);
  // Con otro cliente el mismo nombre de proyecto sí se puede.
  crearProyecto(doc, plantilla, { ...datos, cliente: 'Boreal' });
  assert.equal(leerBoveda(doc).proyectos.length, 2);
});

test('si la ficha cambia de carpeta, el proyecto pasa a ser esa carpeta', () => {
  const doc = new Y.Doc();
  crearNota(doc, 'Plantillas/Proyecto de cliente', PLANTILLA_EJEMPLO);
  const [{ plantilla }] = plantillasDe(doc);
  crearProyecto(doc, plantilla, { cliente: 'Aurora', nombre: 'Torre', servicios: [{ nombre: 'Diseño' }] });
  const ficha = listarNotas(doc).find((n) => n.ruta.endsWith('/Ficha'));
  assert.equal(ficha.ruta, 'Clientes/Aurora/Torre/Ficha');
  // Mover solo la ficha a otra carpeta hace un proyecto nuevo con esa carpeta: las tareas de la vieja quedan sin proyecto.
  renombrarNota(doc, ficha.id, 'Archivo/Torre/Ficha');
  const b = leerBoveda(doc);
  assert.deepEqual(b.proyectos.map((p) => p.carpeta), ['Archivo/Torre']);
  assert.ok(b.tareas.every((t) => t.proyecto === ''));
});

test('contextoDeRuta dice a qué proyecto y servicio pertenece una nota por su carpeta', () => {
  const doc = new Y.Doc();
  crearNota(doc, 'C/P/Ficha', textoDeProyecto('P', 'C'));
  crearNota(doc, 'C/P/L/Ficha del servicio', textoDeServicio('Landing', { responsable: 'Ana' }));
  const b = leerBoveda(doc);
  assert.deepEqual(contextoDeRuta(b, 'C/P/L/Una nota'), { proyecto: 'C/P', servicio: 'Landing', responsable: 'Ana' });
  assert.deepEqual(contextoDeRuta(b, 'c/p/l/otra/mas adentro'), { proyecto: 'C/P', servicio: 'Landing', responsable: 'Ana' });
  assert.deepEqual(contextoDeRuta(b, 'C/P/Suelta'), { proyecto: 'C/P', servicio: '', responsable: '' });
  assert.deepEqual(contextoDeRuta(b, 'C/Otro/x'), { proyecto: '', servicio: '', responsable: '' });
  assert.deepEqual(contextoDeRuta(b, 'C/P'), { proyecto: '', servicio: '', responsable: '' }, 'la carpeta misma no cuenta');
});
