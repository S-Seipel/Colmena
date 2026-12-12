import assert from 'node:assert/strict';
import test from 'node:test';
import * as Y from 'yjs';
import { crearNota, listarNotas } from '../compartido/boveda.js';
import { ESTADOS, hacerTarea, leerTarea, normalizarEstado, ponerCampo, quitarTarea, textoDeTarea } from '../compartido/tareas.js';

const nota = (contenido) => {
  const doc = new Y.Doc();
  const id = crearNota(doc, 'Tarea', contenido);
  return { doc, id, texto: listarNotas(doc)[0].texto };
};

test('leerTarea entiende el encabezado y se ignora lo que no es una tarea', () => {
  assert.deepEqual(leerTarea('---\ntipo: tarea\nestado: en curso\nresponsable: Ana\nvence: 2026-12-20\n---\n# Demo'),
    { estado: 'en curso', responsable: 'Ana', servicio: '', vence: '2026-12-20' });
  assert.deepEqual(leerTarea('---\ntipo: tarea\nservicio: Landing\n---\nhola'), { estado: 'por hacer', responsable: '', servicio: 'Landing', vence: '' });
  assert.equal(leerTarea('# Una nota común'), null);
  assert.equal(leerTarea('---\ntags: [a]\n---\nhola'), null, 'un encabezado de Obsidian sin tipo: tarea no es una tarea');
  assert.equal(leerTarea('texto\n---\ntipo: tarea\n---'), null, 'el encabezado va al principio');
  // Valores con comillas, mayúsculas, estados parecidos y fechas imposibles.
  assert.deepEqual(leerTarea('---\nTipo: Tarea\nestado: "Hecha"\nresponsable: "Ana: la jefa"\nvence: 2026-02-31\n---'),
    { estado: 'hecho', responsable: 'Ana: la jefa', servicio: '', vence: '' });
  assert.equal(normalizarEstado('En Progreso'), 'en curso');
  assert.equal(normalizarEstado('algo raro'), 'por hacer');
  for (const v of ['Esperando al cliente', 'esperando cliente', 'ESPERANDO', 'en espera', 'bloqueada']) assert.equal(normalizarEstado(v), 'esperando cliente', v);
  assert.deepEqual(ESTADOS.map((e) => e.id), ['por hacer', 'en curso', 'esperando cliente', 'hecho']);
  assert.equal(normalizarEstado(undefined), 'por hacer');
});

test('ponerCampo cambia una línea y no toca el resto de la nota', () => {
  const { texto } = nota('---\ntipo: tarea\nestado: por hacer\nresponsable: Ana\n---\n# Demo\n\nTexto con --- adentro\n');
  ponerCampo(texto, 'estado', 'en curso');
  assert.equal(texto.toString(), '---\ntipo: tarea\nestado: en curso\nresponsable: Ana\n---\n# Demo\n\nTexto con --- adentro\n');
  ponerCampo(texto, 'vence', '2026-12-20');
  assert.equal(texto.toString(), '---\ntipo: tarea\nestado: en curso\nresponsable: Ana\nvence: 2026-12-20\n---\n# Demo\n\nTexto con --- adentro\n');
  ponerCampo(texto, 'responsable', '');
  assert.equal(texto.toString(), '---\ntipo: tarea\nestado: en curso\nvence: 2026-12-20\n---\n# Demo\n\nTexto con --- adentro\n');
  ponerCampo(texto, 'vence', 'mañana'); // una fecha inválida saca el campo
  assert.equal(leerTarea(texto.toString()).vence, '');
  assert.throws(() => ponerCampo(texto, 'tipo', 'otra'), /Campo desconocido/);
});

test('ponerCampo con el mismo valor no cambia nada', () => {
  const { doc, texto } = nota('---\ntipo: tarea\nestado: hecho\n---\nhola');
  let cambios = 0;
  doc.on('update', () => cambios++);
  ponerCampo(texto, 'estado', 'hecho');
  ponerCampo(texto, 'responsable', '');
  ponerCampo(texto, 'vence', '');
  assert.equal(cambios, 0);
});

test('hacerTarea y quitarTarea son inversas, también con otros campos de Obsidian', () => {
  for (const original of ['# Una nota\n\nTexto', '', '---\ntags: [idea]\n---\n# Con etiquetas\n', '---\ntags: [idea]\naliases: [x]\n---\ncuerpo']) {
    const { texto } = nota(original);
    hacerTarea(texto, { responsable: 'Ana', vence: '2026-12-20' });
    assert.deepEqual(leerTarea(texto.toString()), { estado: 'por hacer', responsable: 'Ana', servicio: '', vence: '2026-12-20' }, original);
    const hecha = texto.toString();
    hacerTarea(texto); // ya es tarea: no hace nada
    assert.equal(texto.toString(), hecha);
    quitarTarea(texto);
    assert.equal(texto.toString(), original);
  }
});

test('un nombre con caracteres raros se guarda entre comillas y vuelve igual', () => {
  const { texto } = nota('hola');
  hacerTarea(texto);
  for (const nombre of ['Ana', 'José Pérez', 'Ana: la jefa', 'Beto #2', ' con espacios ', 'a"b']) {
    ponerCampo(texto, 'responsable', nombre);
    assert.equal(leerTarea(texto.toString()).responsable, nombre.trim(), nombre);
  }
});

test('dos personas cambian el estado a la vez: todos ven lo mismo y el próximo cambio lo ordena', () => {
  const a = new Y.Doc();
  const id = crearNota(a, 'Demo', textoDeTarea('Demo'));
  const b = new Y.Doc();
  Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
  const textoA = listarNotas(a)[0].texto;
  const textoB = listarNotas(b)[0].texto;

  ponerCampo(textoA, 'estado', 'en curso'); // sin conexión entre ellos
  ponerCampo(textoB, 'estado', 'hecho');
  Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
  Y.applyUpdate(b, Y.encodeStateAsUpdate(a));

  assert.equal(textoA.toString(), textoB.toString());
  assert.equal(leerTarea(textoA.toString()).estado, leerTarea(textoB.toString()).estado);
  assert.ok(['en curso', 'hecho'].includes(leerTarea(textoA.toString()).estado));
  assert.equal(textoA.toString().match(/^estado:/gm).length, 2, 'quedaron las dos líneas');

  ponerCampo(textoA, 'estado', 'hecho');
  assert.equal(textoA.toString().match(/^estado:/gm).length, 1, 'el próximo cambio deja una sola');
  assert.equal(leerTarea(textoA.toString()).estado, 'hecho');
  assert.ok(id);
});

test('cambiar el estado mientras otra persona escribe en el cuerpo no pierde nada', () => {
  const a = new Y.Doc();
  crearNota(a, 'Demo', textoDeTarea('Demo'));
  const b = new Y.Doc();
  Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
  const textoA = listarNotas(a)[0].texto;
  const textoB = listarNotas(b)[0].texto;
  ponerCampo(textoA, 'estado', 'en curso');
  textoB.insert(textoB.length, 'Lo que escribió Beto');
  Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
  Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
  assert.equal(textoA.toString(), textoB.toString());
  assert.match(textoA.toString(), /estado: en curso/);
  assert.match(textoA.toString(), /Lo que escribió Beto$/);
  assert.equal(leerTarea(textoA.toString()).estado, 'en curso');
});

test('textoDeTarea arma una tarea que se lee de vuelta', () => {
  const t = textoDeTarea('Preparar la demo', { estado: 'Hecha', responsable: 'Ana', vence: '2026-12-20' });
  assert.equal(t, '---\ntipo: tarea\nestado: hecho\nresponsable: Ana\nvence: 2026-12-20\n---\n# Preparar la demo\n\n');
  assert.deepEqual(leerTarea(t), { estado: 'hecho', responsable: 'Ana', servicio: '', vence: '2026-12-20' });
});

test('el servicio es un campo más: se escribe, se cambia y se saca con la tarea', () => {
  const { texto } = nota('# Una nota\n');
  hacerTarea(texto, { servicio: 'Disponibilidad 3D', responsable: 'Ana' });
  assert.equal(leerTarea(texto.toString()).servicio, 'Disponibilidad 3D');
  ponerCampo(texto, 'servicio', 'Tour virtual');
  assert.equal(leerTarea(texto.toString()).servicio, 'Tour virtual');
  ponerCampo(texto, 'servicio', 'Con: dos puntos');
  assert.equal(leerTarea(texto.toString()).servicio, 'Con: dos puntos');
  ponerCampo(texto, 'servicio', '');
  assert.equal(leerTarea(texto.toString()).servicio, '');
  ponerCampo(texto, 'servicio', 'Landing');
  quitarTarea(texto);
  assert.equal(texto.toString(), '# Una nota\n');
  assert.equal(textoDeTarea('X', { servicio: 'Landing', estado: 'esperando' }),
    '---\ntipo: tarea\nestado: esperando cliente\nservicio: Landing\n---\n# X\n\n');
});
