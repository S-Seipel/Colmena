import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setTimeout as esperar } from 'node:timers/promises';
import * as Y from 'yjs';
import { HocuspocusProvider } from '@hocuspocus/provider';
import { NOMBRE_DOC, notasDe, crearNota, listarNotas, renombrarNota, borrarNota, rutaLibre } from '../compartido/boveda.js';
import { aHtml, tildarTarea } from '../cliente/vista.js';
import { limpiarRuta } from '../compartido/rutas.js';
import { leerTarea, ponerCampo, textoDeTarea } from '../compartido/tareas.js';
import { asignarServicio, leerBoveda, resumenDeProyectos } from '../compartido/proyectos.js';
import { PLANTILLA_EJEMPLO, crearProyecto, plantillasDe } from '../compartido/plantillas.js';
import { abrirCuentas } from '../servidor/cuentas.js';
import { agrupar, ipDe, crearIntentos, crearCupo } from '../servidor/limites.js';
import { abrirHistorial } from '../servidor/historial.js';
import { traerAdjuntos } from '../servidor/almacen.js';

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('los nombres de nota no pueden salirse de la carpeta de datos', () => {
  assert.equal(limpiarRuta('../../etc/passwd'), 'etc/passwd');
  assert.equal(limpiarRuta('C:\\Windows\\x'), 'C/Windows/x');
  assert.equal(limpiarRuta('CON'), '_CON');
  assert.equal(limpiarRuta('  '), 'Sin título');
  assert.equal(limpiarRuta('Ideas/App.md'), 'Ideas/App');
});

test('renombrar actualiza los enlaces y conserva alias y sección', () => {
  const doc = new Y.Doc();
  const id = crearNota(doc, 'Ideas/Turnos', 'hola');
  crearNota(doc, 'Índice', '[[Turnos]] [[Ideas/Turnos|la app]] [[turnos#Costos]] [[Otra]]');
  renombrarNota(doc, id, 'Proyectos/Agenda');
  const indice = listarNotas(doc).find((n) => n.ruta === 'Índice').texto.toString();
  assert.equal(indice, '[[Agenda]] [[Proyectos/Agenda|la app]] [[Agenda#Costos]] [[Otra]]');
});

test('dos notas no quedan con el mismo nombre, y la papelera libera el nombre', () => {
  const doc = new Y.Doc();
  const id = crearNota(doc, 'Plan');
  assert.equal(rutaLibre(doc, 'plan'), 'plan 2');
  borrarNota(doc, id);
  assert.equal(rutaLibre(doc, 'plan'), 'plan');
});

// --- Cuentas y límites -----------------------------------------------------

const carpetaTemporal = () => fs.mkdtempSync(path.join(os.tmpdir(), 'colmena-'));

test('las sesiones no se pueden falsificar y mueren al quitar a alguien o cambiar la clave del equipo', async (t) => {
  const datos = carpetaTemporal();
  t.after(() => fs.rmSync(datos, { recursive: true, force: true }));
  const cuentas = abrirCuentas(datos);

  // La primera persona de un servidor nuevo inventa la clave del equipo; las siguientes no reciben ninguna.
  const { clave } = await cuentas.agregar('Sofi');
  assert.ok(clave && clave.length >= 10);
  assert.deepEqual(await cuentas.agregar('Beto', 'Sofi'), { nombre: 'Beto' });
  await assert.rejects(cuentas.agregar('sofi'), /Ya existe/);
  await assert.rejects(cuentas.agregar('a/b'), /nombre/);
  for (const archivo of [cuentas.archivo, cuentas.archivoClave]) {
    assert.ok(!fs.readFileSync(archivo, 'utf8').includes(clave), 'la clave quedó guardada en texto');
  }
  assert.equal(await cuentas.ingresar('Sofi', 'otra'), null);
  assert.equal(await cuentas.ingresar('nadie', clave), null);

  const { sesion, nombre } = await cuentas.ingresar(' SOFI ', clave);
  assert.equal(nombre, 'Sofi');
  assert.equal((await cuentas.ingresar('beto', clave)).nombre, 'Beto', 'todos entran con la misma clave');
  const dentro = cuentas.abrirSesion(sesion);
  assert.equal(dentro.usuario, 'Sofi');

  const [, firma] = sesion.split('.');
  const eterna = Buffer.from(JSON.stringify(['Sofi', Date.now() + 1e12])).toString('base64url');
  for (const falsa of [`${eterna}.${firma}`, `${sesion}x`, 'basura', '', null]) {
    assert.equal(cuentas.abrirSesion(falsa), null);
  }
  // La sesión de una persona no sirve para otra, aunque comparta la clave.
  const deBeto = (await cuentas.ingresar('Beto', clave)).sesion;
  const comoSofi = Buffer.from(JSON.stringify(['Sofi', Date.now() + 1e9])).toString('base64url');
  assert.equal(cuentas.abrirSesion(`${comoSofi}.${deBeto.split('.')[1]}`), null);

  assert.equal(cuentas.vigente(dentro), true);
  assert.equal(cuentas.vigente({ ...dentro, vence: Date.now() - 1 }), false, 'una sesión vencida sigue adentro');
  assert.equal(cuentas.abrirSesion('a'.repeat(4_000_000)), null);

  // Quitar a alguien le corta la sesión, y volver a sumarlo no la revive.
  const sesionBeto = cuentas.abrirSesion(deBeto);
  assert.equal(cuentas.quitar('beto', 'Sofi'), 'Beto');
  assert.equal(cuentas.abrirSesion(deBeto), null);
  assert.equal(cuentas.vigente(sesionBeto), false);
  await cuentas.agregar('Beto', 'Sofi');
  assert.equal(cuentas.abrirSesion(deBeto), null, 'una sesión de antes volvió a valer al sumarlo de nuevo');

  // Cambiar la clave del equipo cierra las sesiones de todos menos la de quien la cambia.
  const otraBeto = (await cuentas.ingresar('Beto', clave)).sesion;
  await assert.rejects(cuentas.ponerClaveDelEquipo('corta', 'Sofi'), /entre 10 y 100/);
  const cambio = await cuentas.ponerClaveDelEquipo('  una clave bien larga  ', 'Sofi');
  assert.equal(cambio.clave, 'una clave bien larga');
  assert.equal(cuentas.abrirSesion(sesion), null);
  assert.equal(cuentas.abrirSesion(otraBeto), null);
  assert.equal(cuentas.vigente(dentro), false);
  assert.equal(cuentas.abrirSesion(cambio.sesion.sesion)?.usuario, 'Sofi');
  assert.equal(await cuentas.ingresar('Sofi', clave), null, 'la clave vieja sigue entrando');
  assert.equal((await cuentas.ingresar('Beto', 'una clave bien larga')).nombre, 'Beto');
  assert.equal((await cuentas.ponerClaveDelEquipo()).clave.length >= 10, true, 'sin clave escrita se inventa una');

  // Nadie se quita a sí mismo, y no se quita a quien no existe.
  assert.throws(() => cuentas.quitar('sofi', 'SOFI'), /a vos mismo/);
  assert.throws(() => cuentas.quitar('Nadie'), /No existe/);
  assert.deepEqual(cuentas.lista(), ['Sofi', 'Beto']);
  cuentas.quitar('Sofi');
  cuentas.quitar('Beto');
  assert.deepEqual(cuentas.lista(), []);
});

test('las cuentas de antes, con clave propia, entran hasta que se pone la clave del equipo', async (t) => {
  const datos = carpetaTemporal();
  t.after(() => fs.rmSync(datos, { recursive: true, force: true }));
  // Así quedaba usuarios.json antes: una sal y un hash por persona.
  const vieja = (nombre, clave) => {
    const sal = crypto.randomBytes(16).toString('hex');
    return { nombre, sal, hash: crypto.scryptSync(clave, sal, 32).toString('hex') };
  };
  fs.writeFileSync(path.join(datos, 'usuarios.json'), JSON.stringify([vieja('Ana', 'clave de ana 123'), vieja('Beto', 'clave de beto 456')]));
  const cuentas = abrirCuentas(datos);

  assert.equal(cuentas.hayClaveDelEquipo(), false);
  assert.equal((await cuentas.ingresar('Ana', 'clave de ana 123')).nombre, 'Ana');
  assert.equal(await cuentas.ingresar('Ana', 'clave de beto 456'), null);
  await assert.rejects(cuentas.agregar('Cami'), /Primero tiene que haber una clave del equipo/);
  const sesionAna = (await cuentas.ingresar('Ana', 'clave de ana 123')).sesion;
  const sesionBeto = (await cuentas.ingresar('Beto', 'clave de beto 456')).sesion;
  assert.equal(cuentas.abrirSesion(sesionAna)?.usuario, 'Ana');

  const { sesion } = await cuentas.ponerClaveDelEquipo('la clave de todos', 'Ana');
  assert.equal(cuentas.hayClaveDelEquipo(), true);
  assert.equal(cuentas.abrirSesion(sesionAna), null, 'la sesión de antes sigue valiendo');
  assert.equal(cuentas.abrirSesion(sesionBeto), null);
  assert.equal(cuentas.abrirSesion(sesion.sesion)?.usuario, 'Ana');
  assert.equal(await cuentas.ingresar('Ana', 'clave de ana 123'), null, 'la clave propia de antes sigue entrando');
  assert.equal((await cuentas.ingresar('Beto', 'la clave de todos')).nombre, 'Beto');
  assert.deepEqual(JSON.parse(fs.readFileSync(cuentas.archivo, 'utf8')).flatMap((u) => [u.hash, u.sal]), [undefined, undefined, undefined, undefined]);
  assert.deepEqual(await cuentas.agregar('Cami', 'Ana'), { nombre: 'Cami' });
  assert.equal((await cuentas.ingresar('Cami', 'la clave de todos')).nombre, 'Cami');
});

test('límites: intentos, direcciones inventadas y cupo de conexiones', () => {
  let reloj = 0;
  const intentos = crearIntentos({ maximo: 3, ventana: 1000, ahora: () => reloj });
  for (let i = 0; i < 3; i++) assert.equal(intentos.tomar('a'), 0);
  assert.ok(intentos.tomar('a') > 0);
  assert.equal(intentos.tomar('b'), 0);
  reloj = 1001;
  assert.equal(intentos.tomar('a'), 0);

  const pedido = (remoteAddress, xff) => ({ socket: { remoteAddress }, headers: { 'x-forwarded-for': xff } });
  assert.equal(ipDe(pedido('8.8.8.8', '1.2.3.4')), '8.8.8.8'); // de afuera no se le cree
  assert.equal(ipDe(pedido('::1', 'inventada, 1.2.3.4')), '1.2.3.4'); // túnel local
  assert.equal(ipDe(pedido('172.18.0.2', '1.2.3.4'), true), '1.2.3.4'); // Caddy
  assert.equal(agrupar('2001:db8:1:2:aaaa::1'), agrupar('2001:db8:1:2::ffff'));
  assert.equal(agrupar('::ffff:10.0.0.1'), '10.0.0.1');

  const cupo = crearCupo({ porIp: 2, total: 3 });
  assert.ok(cupo.tomar('a') && cupo.tomar('a'));
  assert.ok(!cupo.tomar('a'));
  assert.ok(cupo.tomar('b'));
  assert.ok(!cupo.tomar('c'));
  cupo.soltar('a');
  assert.ok(cupo.tomar('c'));
});

test('una entrada mal armada no rompe la bóveda', () => {
  const doc = new Y.Doc();
  const id = crearNota(doc, 'Buena', 'hola');
  const rara = new Y.Map();
  rara.set('ruta', 5);
  notasDe(doc).set('x', 1);
  notasDe(doc).set('y', rara);
  borrarNota(doc, 'x');
  assert.equal(renombrarNota(doc, 'y', 'Otra'), null);
  assert.deepEqual(listarNotas(doc).map((n) => n.id), [id]);
});

test('dos personas tildando la misma casilla a la vez', () => {
  const a = new Y.Doc();
  a.getText('t').insert(0, '- [ ] tarea');
  const b = new Y.Doc();
  Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
  tildarTarea(a.getText('t'), 0, true);
  tildarTarea(b.getText('t'), 0, true);
  Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
  assert.match(aHtml(a.getText('t').toString(), () => true), /type="checkbox"[^>]*checked/);
  tildarTarea(a.getText('t'), 0, false);
  assert.equal(a.getText('t').toString(), '- [ ] tarea');
});

test('el historial guarda cómo estaba antes, y siempre antes de un borrado grande', () => {
  const datos = carpetaTemporal();
  let reloj = 1_000_000_000_000;
  const historial = abrirHistorial(datos, { ahora: () => reloj });
  const doc = new Y.Doc();
  const id = crearNota(doc, 'Plan', 'versión uno');
  historial.observar(doc);
  historial.recordar(doc);
  const texto = listarNotas(doc)[0].texto;
  const versiones = () => historial.lista(id).map((v) => historial.leer(id, v.momento));
  const escribir = (que, despues = 1000) => {
    reloj += despues;
    texto.insert(texto.length, que);
    historial.registrar(doc);
  };

  escribir(' y más');
  assert.deepEqual(versiones(), ['versión uno']);
  escribir(' y más'); // enseguida: no se guarda otra
  assert.equal(versiones().length, 1);
  escribir(' fin', 6 * 60_000);
  assert.equal(versiones()[0], 'versión uno y más y más');

  escribir('x'.repeat(1000));
  const entera = texto.toString();
  reloj += 1000;
  texto.delete(0, texto.length);
  historial.registrar(doc);
  assert.equal(versiones()[0], entera, 'se perdió lo borrado');

  const cambiar = (accion) => {
    reloj += 1000;
    doc.transact(accion);
    historial.registrar(doc);
  };
  // Pegar encima de todo algo del mismo largo.
  escribir('trabajo reciente '.repeat(50), 6 * 60_000);
  escribir('!');
  const reciente = texto.toString();
  cambiar(() => { texto.delete(0, texto.length); texto.insert(0, 'z'.repeat(reciente.length)); });
  assert.ok(versiones().includes(reciente), 'se perdió lo pisado');

  // Borrar de a poco hasta vaciar.
  escribir(' otra tanda'.repeat(60));
  const completa = texto.toString();
  while (texto.length) cambiar(() => texto.delete(0, Math.min(150, texto.length)));
  assert.ok(versiones().includes(completa), 'se perdió lo borrado de a poco');

  // Corregir errores de tipeo no llena el historial.
  escribir('texto normal', 6 * 60_000);
  escribir('.');
  const cuantas = versiones().length;
  for (let i = 0; i < 60; i++) cambiar(() => { texto.delete(texto.length - 3, 3); texto.insert(texto.length, 'abcd'); });
  assert.equal(versiones().length, cuantas);

  for (let i = 0; i < 400; i++) escribir('a', 6 * 60_000);
  assert.ok(versiones().length <= 200, 'el historial crece sin límite');
  assert.equal(historial.leer('../../x', 1), null);
  assert.deepEqual(historial.lista('../..'), []);
  fs.rmSync(datos, { recursive: true, force: true });
});

// --- Contra el servidor de verdad ------------------------------------------

async function prender(datos, puerto) {
  const proceso = spawn(process.execPath, ['servidor/index.js'], {
    cwd: raiz,
    env: { ...process.env, PUERTO: String(puerto), COLMENA_DATOS: datos, COLMENA_MAX_ADJUNTO_MB: '1' },
  });
  let salida = '';
  proceso.stderr.on('data', (d) => { salida += d; });
  await new Promise((listo, fallo) => {
    proceso.stdout.on('data', (d) => { if (String(d).includes('Colmena está andando')) listo(); });
    proceso.once('exit', () => fallo(new Error(salida || 'el servidor se cerró')));
  });
  return proceso;
}

async function apagar(proceso) {
  const fin = new Promise((r) => proceso.once('exit', r));
  proceso.kill('SIGINT');
  await fin;
}

async function matar(proceso) {
  if (proceso.exitCode !== null || proceso.signalCode !== null) return;
  const fin = new Promise((r) => proceso.once('exit', r));
  proceso.kill('SIGKILL');
  await fin;
}

const pedirIngreso = (puerto, usuario, clave, ip) =>
  fetch(`http://127.0.0.1:${puerto}/entrar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(ip && { 'X-Forwarded-For': ip }) },
    body: JSON.stringify({ usuario, clave }),
  });

function conectar(puerto, token) {
  const doc = new Y.Doc();
  const eventos = { rechazado: false };
  return new Promise((listo, fallo) => {
    const proveedor = new HocuspocusProvider({
      url: `ws://127.0.0.1:${puerto}`,
      name: NOMBRE_DOC,
      document: doc,
      token,
      onSynced: () => listo({ doc, proveedor, eventos }),
      onAuthenticationFailed: () => {
        eventos.rechazado = true;
        proveedor.destroy();
        fallo(new Error('sesión rechazada'));
      },
    });
  });
}

async function hasta(condicion, mensaje, segundos = 5) {
  for (let i = 0; i < segundos * 20; i++) {
    if (condicion()) return;
    await esperar(50);
  }
  assert.fail(mensaje);
}

const leerNota = (doc, ruta) => listarNotas(doc).find((n) => n.ruta === ruta)?.texto.toString();
const textoDe = (doc, id) => listarNotas(doc).find((n) => n.id === id).texto;
const puertoAlAzar = () => 20000 + Math.floor(Math.random() * 20000);

async function montar(t, ...nombres) {
  const datos = carpetaTemporal();
  const cuentas = abrirCuentas(datos);
  let claveDelEquipo;
  for (const nombre of nombres) claveDelEquipo = (await cuentas.agregar(nombre)).clave ?? claveDelEquipo;
  const claves = Object.fromEntries(nombres.map((nombre) => [nombre, claveDelEquipo]));
  const puerto = puertoAlAzar();
  const mundo = { datos, puerto, cuentas, claves, servidor: await prender(datos, puerto), abiertos: [] };
  mundo.entrar = async (nombre) => {
    const { sesion } = await (await pedirIngreso(puerto, nombre, claves[nombre])).json();
    const cliente = await conectar(puerto, sesion);
    mundo.abiertos.push(cliente.proveedor);
    return { ...cliente, sesion };
  };
  t.after(async () => {
    mundo.abiertos.forEach((p) => p.destroy());
    await matar(mundo.servidor); // si sigue escribiendo, la carpeta no se puede borrar
    fs.rmSync(datos, { recursive: true, force: true });
  });
  return mundo;
}

test('colaboración en vivo, copia en .md, reinicio e importación', { timeout: 40_000 }, async (t) => {
  const mundo = await montar(t, 'Ana', 'Beto');
  const { datos, puerto } = mundo;
  const ana = await mundo.entrar('Ana');
  const beto = await mundo.entrar('Beto');
  assert.ok(leerNota(ana.doc, 'Bienvenida'));

  const id = crearNota(ana.doc, 'Ideas/Reunión', 'base\n');
  await hasta(() => leerNota(beto.doc, 'Ideas/Reunión') === 'base\n', 'Beto no recibió la nota');

  // Los dos escriben en el mismo instante: no se pierde nada y quedan iguales.
  textoDe(ana.doc, id).insert(0, 'Ana. ');
  textoDe(beto.doc, id).insert(5, 'Beto.');
  await hasta(() => {
    const a = leerNota(ana.doc, 'Ideas/Reunión');
    return a === leerNota(beto.doc, 'Ideas/Reunión') && a.includes('Ana.') && a.includes('Beto.');
  }, 'las dos copias no coinciden');
  const final = leerNota(ana.doc, 'Ideas/Reunión');

  const archivo = path.join(datos, 'notas', 'Ideas', 'Reunión.md');
  await hasta(() => fs.existsSync(archivo) && fs.readFileSync(archivo, 'utf8') === final, 'no se escribió el .md');

  renombrarNota(ana.doc, id, 'Archivo/Reunión');
  await hasta(() => fs.existsSync(path.join(datos, 'notas', 'Archivo', 'Reunión.md')) && !fs.existsSync(archivo),
    'el .md no se movió');

  ana.proveedor.destroy();
  beto.proveedor.destroy();
  await apagar(mundo.servidor);

  fs.mkdirSync(path.join(datos, 'importar', 'Obsidian'), { recursive: true });
  fs.writeFileSync(path.join(datos, 'importar', 'Obsidian', 'Vieja.md'), 'traída\r\nde Obsidian');
  mundo.servidor = await prender(datos, puerto);

  // La sesión de antes sigue valiendo después de reiniciar.
  const otra = await conectar(puerto, ana.sesion);
  mundo.abiertos.push(otra.proveedor);
  assert.equal(leerNota(otra.doc, 'Archivo/Reunión'), final);
  assert.equal(leerNota(otra.doc, 'Obsidian/Vieja'), 'traída\nde Obsidian');
  assert.equal(listarNotas(otra.doc).filter((n) => n.ruta === 'Bienvenida').length, 1);
});

test('lo escrito sin conexión llega entero pese a los topes', { timeout: 60_000 }, async (t) => {
  const mundo = await montar(t, 'Ana', 'Beto');
  const ana = await mundo.entrar('Ana');
  const beto = await mundo.entrar('Beto');
  const id = crearNota(ana.doc, 'Larga', '');
  await hasta(() => leerNota(beto.doc, 'Larga') === '', 'no llegó la nota');

  await apagar(mundo.servidor);
  for (let i = 0; i < 3000; i++) textoDe(ana.doc, id).insert(textoDe(ana.doc, id).length, 'a'); // 3000 teclas
  textoDe(beto.doc, id).insert(0, 'b'.repeat(2_000_000)); // y un pegado enorme
  mundo.servidor = await prender(mundo.datos, mundo.puerto);

  await hasta(() => {
    const a = leerNota(ana.doc, 'Larga');
    return a.length === 2_003_000 && a === leerNota(beto.doc, 'Larga');
  }, 'no se sincronizó lo escrito sin conexión', 45);
});

test('quien no tiene cuenta no entra, y quien pierde el acceso sale al instante', { timeout: 40_000 }, async (t) => {
  const mundo = await montar(t, 'Ana', 'Beto');
  const { puerto, claves, cuentas } = mundo;

  for (const token of ['', 'clave-de-prueba', 'a.b']) await assert.rejects(conectar(puerto, token), /rechazada/);

  // 8 intentos fallidos y se corta, incluso si después acierta.
  for (let i = 0; i < 8; i++) assert.equal((await pedirIngreso(puerto, 'Ana', 'mal', '9.9.9.9')).status, 401);
  const frenado = await pedirIngreso(puerto, 'Ana', claves.Ana, '9.9.9.9');
  assert.equal(frenado.status, 429);
  assert.ok(Number(frenado.headers.get('retry-after')) > 0);
  // Mandarlos todos juntos tampoco sirve.
  const rafaga = await Promise.all(Array.from({ length: 30 }, () => pedirIngreso(puerto, 'Ana', 'mal', '7.7.7.7')));
  assert.ok(rafaga.filter((r) => r.status === 401).length <= 8);
  // El resto del equipo no se ve afectado.
  assert.equal((await pedirIngreso(puerto, 'Ana', claves.Ana, '5.5.5.5')).status, 200);

  const gigante = await pedirIngreso(puerto, 'x'.repeat(100_000), 'y').then((r) => r.status, () => 'cortado');
  assert.ok(gigante === 413 || gigante === 'cortado', String(gigante));

  // Sin sesión no se puede acumular datos en el servidor.
  const intruso = new WebSocket(`ws://127.0.0.1:${puerto}`);
  const cerrado = new Promise((r) => intruso.addEventListener('close', r));
  await new Promise((r) => intruso.addEventListener('open', r));
  intruso.send(new Uint8Array(5 * 1024 * 1024));
  await cerrado;

  const ana = await mundo.entrar('Ana');
  const beto = await mundo.entrar('Beto');
  const id = crearNota(ana.doc, 'Secreto', 'antes');
  await hasta(() => leerNota(beto.doc, 'Secreto') === 'antes', 'no sincronizó');

  // Nadie puede aparecer con el nombre de otro.
  const nombreVisto = (desde, de) => desde.proveedor.awareness.getStates().get(de.doc.clientID)?.user?.name;
  ana.proveedor.awareness.setLocalStateField('user', { name: 'Beto', color: '#000000' });
  beto.proveedor.awareness.setLocalStateField('user', { name: 'Beto', color: '#111111' });
  await hasta(() => nombreVisto(beto, ana) === 'Ana' && nombreVisto(ana, beto) === 'Beto', 'nombres mal puestos');
  for (let i = 0; i < 5; i++) {
    ana.proveedor.awareness.setLocalStateField('nota', `n${i}`);
    beto.proveedor.awareness.setLocalStateField('nota', `m${i}`);
    await esperar(60);
  }
  assert.equal(nombreVisto(beto, ana), 'Ana');
  assert.equal(nombreVisto(ana, beto), 'Beto');

  // El color termina en un style: solo se acepta un color.
  ana.proveedor.awareness.setLocalStateField('user', { name: 'x', color: 'red', colorLight: 'red;position:fixed' });
  const visto = () => beto.proveedor.awareness.getStates().get(ana.doc.clientID)?.user;
  await hasta(() => visto()?.color === '#475569', 'color sin filtrar');
  assert.equal(visto().colorLight, '#47556933');

  cuentas.quitar('Beto');
  await hasta(() => beto.eventos.rechazado, 'Beto siguió conectado', 10);
  textoDe(ana.doc, id).insert(0, 'después ');
  textoDe(beto.doc, id).insert(0, 'intruso ');
  await esperar(1000);
  assert.equal(leerNota(beto.doc, 'Secreto'), 'intruso antes', 'Beto siguió recibiendo cambios');
  assert.equal(leerNota(ana.doc, 'Secreto'), 'después antes', 'Beto siguió escribiendo');
  assert.equal((await pedirIngreso(puerto, 'Beto', claves.Beto, '6.6.6.6')).status, 401);
});

test('quien no entró ocupa pocos lugares y por poco tiempo', { timeout: 60_000 }, async (t) => {
  const mundo = await montar(t, 'Ana');
  const { puerto } = mundo;
  // Con sesión no se gasta ese cupo: entran más de 10 desde la misma dirección.
  for (let i = 0; i < 15; i++) await mundo.entrar('Ana');

  const abrir = () => new Promise((resolver) => {
    const s = new WebSocket(`ws://127.0.0.1:${puerto}`);
    s.addEventListener('open', () => resolver(s));
    s.addEventListener('error', () => resolver(null));
  });
  const todas = await Promise.all(Array.from({ length: 30 }, abrir));
  assert.equal(todas.filter(Boolean).length, 10);
  todas.forEach((s) => s?.close());
  await esperar(500);
  const nueva = await abrir();
  assert.ok(nueva, 'no se liberó el cupo');
  nueva.close();

  // Un mensaje que nunca termina de llegar se corta solo.
  const antes = Date.now();
  const lento = net.connect(puerto, '127.0.0.1');
  lento.on('error', () => {});
  lento.on('data', () => {});
  lento.write('GET / HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
    'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n');
  await esperar(200);
  lento.write(Buffer.from([0x82, 0xff, 0, 0, 0, 0, 0, 0x30, 0, 0, 1, 2, 3, 4, 9, 9, 9]));
  await new Promise((r) => lento.on('close', r));
  assert.ok(Date.now() - antes < 20_000, 'siguió ocupando lugar');
});

test('un pedido mal armado no tira el servidor', { timeout: 30_000 }, async (t) => {
  const { puerto } = await montar(t, 'Ana');
  const base = `http://127.0.0.1:${puerto}`;
  for (const ruta of ['/%00.js', '/a%00b', '/..%2f..%2fpackage.json', '/%ff', `/${'a'.repeat(5000)}.js`]) {
    const { status } = await fetch(base + ruta);
    assert.ok(status === 404 || status === 400, `${ruta}: ${status}`);
  }
  assert.equal((await fetch(`${base}/info`)).status, 200);

  // Pedidos más grandes de lo permitido, con y sin sesión, y esperar el corte.
  const grande = 'x'.repeat(300_000);
  for (const ruta of ['/entrar', '/clave', '/adjuntos', '/nada', '/info']) {
    await fetch(base + ruta, { method: 'POST', body: grande }).catch(() => {});
  }
  await esperar(3000);
  assert.equal((await fetch(`${base}/info`, { headers: { Connection: 'close' } })).status, 200);
});

const llamar = (puerto, ruta, { sesion, galleta, method = 'GET', body } = {}) =>
  fetch(`http://127.0.0.1:${puerto}${ruta}`, {
    method,
    body,
    headers: { ...(sesion && { Authorization: `Bearer ${sesion}` }), ...(galleta && { Cookie: galleta }) },
  });

test('adjuntos: solo con cuenta, y nunca se ejecutan', { timeout: 30_000 }, async (t) => {
  const mundo = await montar(t, 'Ana', 'Beto');
  const { puerto, cuentas } = mundo;
  const { sesion } = await mundo.entrar('Beto');
  const subir = (nombre, body, quien = sesion) =>
    llamar(puerto, `/adjuntos?nombre=${encodeURIComponent(nombre)}`, { sesion: quien, method: 'POST', body });
  const imagen = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);

  assert.equal((await subir('foto.png', imagen, null)).status, 401);
  const { archivo } = await (await subir('../../Foto de la Reunión.PNG', imagen)).json();
  assert.match(archivo, /^[a-f0-9]{12}-foto-de-la-reunion\.png$/);

  assert.equal((await llamar(puerto, `/adjuntos/${archivo}`)).status, 401);
  const puesta = await llamar(puerto, '/sesion', { sesion, method: 'POST', body: '{"recordar":true}' });
  assert.match(puesta.headers.get('set-cookie'), /HttpOnly; SameSite=Strict; Max-Age=\d+/);
  const galleta = puesta.headers.get('set-cookie').split(';')[0];
  const bajada = await llamar(puerto, `/adjuntos/${archivo}`, { galleta });
  assert.equal(bajada.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await bajada.arrayBuffer()), imagen);
  assert.equal(bajada.headers.get('cache-control'), 'private, no-cache');
  const otraVez = (cabeceras) => fetch(`http://127.0.0.1:${puerto}/adjuntos/${archivo}`, { headers: cabeceras });
  const etag = bajada.headers.get('etag');
  assert.equal((await otraVez({ Cookie: galleta, 'If-None-Match': etag })).status, 304);
  assert.equal((await otraVez({ 'If-None-Match': etag })).status, 401);
  assert.equal((await llamar(puerto, '/sesion', { sesion, method: 'POST', body: 'null' })).status, 204);
  // La galleta sirve para leer, no para cambiar nada.
  assert.equal((await llamar(puerto, '/adjuntos?nombre=a.png', { galleta, method: 'POST', body: 'x' })).status, 401);

  const pagina = await (await subir('trampa.html', '<script>alert(1)</script>')).json();
  const html = await llamar(puerto, `/adjuntos/${pagina.archivo}`, { galleta });
  assert.equal(html.headers.get('content-type'), 'application/octet-stream');
  assert.match(html.headers.get('content-disposition'), /^attachment/);
  assert.match(html.headers.get('content-security-policy'), /sandbox/);

  for (const ruta of ['/adjuntos/..%2fusuarios.json', '/adjuntos/%2e%2e%2fsecreto.txt', '/adjuntos/']) {
    assert.equal((await llamar(puerto, ruta, { galleta })).status, 404, ruta);
  }
  const pesado = await subir('grande.bin', Buffer.alloc(1024 * 1024 + 1)).then((r) => r.status, () => 'cortado');
  assert.ok(pesado === 413 || pesado === 'cortado');
  assert.equal((await subir('vacio.txt', '')).status, 400);
  assert.equal(fs.readdirSync(path.join(mundo.datos, 'adjuntos')).length, 2, 'quedaron restos');

  cuentas.quitar('Beto');
  assert.equal((await llamar(puerto, `/adjuntos/${archivo}`, { galleta })).status, 401);
});

test('cambiar la clave del equipo por la red', { timeout: 40_000 }, async (t) => {
  const mundo = await montar(t, 'Ana', 'Beto');
  const { puerto, claves } = mundo;
  const { sesion } = await mundo.entrar('Ana');
  const { sesion: deBeto } = await mundo.entrar('Beto');
  const cambiar = (nueva, quien = sesion) =>
    llamar(puerto, '/clave', { sesion: quien, method: 'POST', body: JSON.stringify({ nueva }) });

  assert.equal((await cambiar('una clave bien larga', null)).status, 401);
  assert.equal((await cambiar('corta')).status, 400);
  assert.equal((await llamar(puerto, '/clave', { sesion, method: 'POST', body: '{}' })).status, 400);
  const bien = await cambiar('una clave bien larga');
  assert.equal(bien.status, 200);
  const nueva = (await bien.json()).sesion;

  assert.equal((await llamar(puerto, '/plugins', { sesion })).status, 401, 'la sesión vieja sigue valiendo');
  assert.equal((await llamar(puerto, '/plugins', { sesion: deBeto })).status, 401, 'la de otra persona sigue valiendo');
  assert.equal((await llamar(puerto, '/plugins', { sesion: nueva })).status, 200);
  assert.equal((await pedirIngreso(puerto, 'Ana', claves.Ana)).status, 401);
  assert.equal((await pedirIngreso(puerto, 'Beto', 'una clave bien larga')).status, 200);
});

test('historial y plugins por la red', { timeout: 30_000 }, async (t) => {
  const mundo = await montar(t, 'Ana');
  const { puerto, datos } = mundo;
  const ana = await mundo.entrar('Ana');
  const { sesion } = ana;
  const id = crearNota(ana.doc, 'Con historia', 'primero');
  const archivo = path.join(datos, 'notas', 'Con historia.md');
  await hasta(() => fs.existsSync(archivo), 'no se guardó');

  assert.equal((await llamar(puerto, `/historial/${id}`)).status, 401);
  assert.equal((await llamar(puerto, `/historial/${id}`, { sesion, method: 'POST' })).status, 204);
  textoDe(ana.doc, id).insert(0, 'segundo, antes del ');
  const [version] = await (await llamar(puerto, `/historial/${id}`, { sesion })).json();
  const { texto } = await (await llamar(puerto, `/historial/${id}/${version.momento}`, { sesion })).json();
  assert.equal(texto, 'primero');
  assert.equal((await llamar(puerto, `/historial/${'0'.repeat(20)}`, { sesion, method: 'POST' })).status, 404);
  assert.equal((await llamar(puerto, '/historial/..%2f..', { sesion })).status, 404);

  fs.writeFileSync(path.join(datos, 'plugins', 'hola.js'), 'export default () => {};\n');
  fs.writeFileSync(path.join(datos, 'plugins', 'notas.txt'), 'no es un plugin');
  assert.equal((await llamar(puerto, '/plugins')).status, 401);
  assert.deepEqual(await (await llamar(puerto, '/plugins', { sesion })).json(), ['hola.js']);
  const codigo = await llamar(puerto, '/plugins/hola.js', { sesion });
  assert.match(codigo.headers.get('content-type'), /javascript/);
  assert.equal((await llamar(puerto, '/plugins/notas.txt', { sesion })).status, 404);
  assert.equal((await llamar(puerto, '/plugins/..%2fsecreto.txt', { sesion })).status, 404);
});

test('cualquiera que entró puede sumar y quitar gente', { timeout: 40_000 }, async (t) => {
  const mundo = await montar(t, 'Ana', 'Beto');
  const { puerto, claves } = mundo;
  const { sesion } = await mundo.entrar('Ana');
  const llamarEquipo = (ruta, cuerpo, quien = sesion) =>
    llamar(puerto, ruta, { sesion: quien, method: 'POST', body: JSON.stringify(cuerpo) });

  assert.equal((await llamar(puerto, '/equipo')).status, 401);
  assert.equal((await llamar(puerto, '/equipo/estado')).status, 401);
  assert.deepEqual((await (await llamar(puerto, '/equipo', { sesion })).json()).sort(), ['Ana', 'Beto']);
  assert.deepEqual(await (await llamar(puerto, '/equipo/estado', { sesion })).json(), { claveDelEquipo: true });

  // Sumar: sin sesión no se puede, el nombre tiene que valer, y no se repite.
  assert.equal((await llamarEquipo('/equipo', { nombre: 'Cami' }, null)).status, 401);
  assert.equal((await llamarEquipo('/equipo', {})).status, 400);
  assert.equal((await llamarEquipo('/equipo', { nombre: 'a/b' })).status, 400);
  assert.equal((await llamarEquipo('/equipo', { nombre: 'beto' })).status, 400);
  const sumada = await llamarEquipo('/equipo', { nombre: 'Cami' });
  assert.equal(sumada.status, 200);
  assert.deepEqual((await sumada.json()).sort(), ['Ana', 'Beto', 'Cami']);
  // Cami ya entra con la clave de todos.
  const cami = await pedirIngreso(puerto, 'Cami', claves.Ana);
  assert.equal(cami.status, 200);
  const { sesion: deCami } = await cami.json();

  // Quien entró puede quitar a otra persona (y esa deja de entrar al instante), pero no a sí misma.
  assert.equal((await llamarEquipo('/equipo/quitar', { nombre: 'Ana' })).status, 400);
  assert.equal((await llamarEquipo('/equipo/quitar', { nombre: 'Nadie' })).status, 404);
  assert.equal((await llamarEquipo('/equipo/quitar', { nombre: 'Cami' }, null)).status, 401);
  const quitada = await llamarEquipo('/equipo/quitar', { nombre: 'cami' });
  assert.equal(quitada.status, 200);
  assert.deepEqual((await quitada.json()).sort(), ['Ana', 'Beto']);
  assert.equal((await llamar(puerto, '/equipo', { sesion: deCami })).status, 401);
  assert.equal((await pedirIngreso(puerto, 'Cami', claves.Ana)).status, 401);
});

test('una tarea que mueve otra persona llega a todos y queda en el .md', { timeout: 30_000 }, async (t) => {
  const mundo = await montar(t, 'Ana', 'Beto');
  const ana = await mundo.entrar('Ana');
  const beto = await mundo.entrar('Beto');
  const id = crearNota(ana.doc, 'Tareas/Demo', textoDeTarea('Demo', { responsable: 'Beto' }));
  await hasta(() => listarNotas(beto.doc).some((n) => n.id === id), 'Beto no vio la tarea');

  ponerCampo(textoDe(beto.doc, id), 'estado', 'en curso');
  await hasta(() => leerTarea(textoDe(ana.doc, id).toString())?.estado === 'en curso', 'Ana no vio el cambio');
  const archivo = path.join(mundo.datos, 'notas', 'Tareas', 'Demo.md');
  await hasta(() => fs.existsSync(archivo) && /estado: en curso/.test(fs.readFileSync(archivo, 'utf8')), 'el .md no se actualizó');
  assert.equal(fs.readFileSync(archivo, 'utf8'), '---\ntipo: tarea\nestado: en curso\nresponsable: Beto\n---\n# Demo\n\n');
});

test('un proyecto creado desde la plantilla llega a todos y queda como carpeta de .md', { timeout: 30_000 }, async (t) => {
  const mundo = await montar(t, 'Ana', 'Beto');
  const ana = await mundo.entrar('Ana');
  const beto = await mundo.entrar('Beto');
  crearNota(ana.doc, 'Plantillas/Proyecto de cliente', PLANTILLA_EJEMPLO);
  await hasta(() => plantillasDe(beto.doc).length === 1, 'Beto no vio la plantilla');
  crearProyecto(beto.doc, plantillasDe(beto.doc)[0].plantilla, {
    cliente: 'Aurora', nombre: 'Torre', servicios: [{ nombre: 'Diseño', responsable: 'Ana' }, { nombre: 'Desarrollo', responsable: 'Beto' }],
  });
  await hasta(() => leerBoveda(ana.doc).tareas.length === 7, 'Ana no vio las tareas del proyecto');
  const [resumen] = resumenDeProyectos(leerBoveda(ana.doc), '2026-12-11');
  assert.deepEqual([resumen.cliente, resumen.nombre, resumen.total, resumen.esperando], ['Aurora', 'Torre', 7, 2]);

  // Ana le cambia el servicio a otra persona y Beto lo ve.
  asignarServicio(ana.doc, { proyecto: 'Clientes/Aurora/Torre', servicio: 'Diseño', responsable: 'Beto' });
  await hasta(() => leerBoveda(beto.doc).tareas.filter((x) => x.servicio === 'Diseño').every((x) => x.responsable === 'Beto'), 'Beto no vio el cambio de responsable');

  const carpeta = path.join(mundo.datos, 'notas', 'Clientes', 'Aurora', 'Torre');
  const tarea = path.join(carpeta, 'Diseño', '1 Recibir logo y colores.md');
  await hasta(() => fs.existsSync(tarea) && /responsable: Beto/.test(fs.readFileSync(tarea, 'utf8')), 'el .md de la tarea no se actualizó');
  assert.equal(fs.readFileSync(tarea, 'utf8'),
    '---\ntipo: tarea\nestado: esperando cliente\nresponsable: Beto\nservicio: Diseño\n---\n# 1 Recibir logo y colores\n\n');
  assert.match(fs.readFileSync(path.join(carpeta, 'Ficha.md'), 'utf8'), /^---\ntipo: proyecto\ncliente: Aurora\n---\n# Torre\n/);
  assert.match(fs.readFileSync(path.join(carpeta, 'Desarrollo', 'Ficha del servicio.md'), 'utf8'), /^---\ntipo: servicio\nservicio: Desarrollo\nresponsable: Beto\n---/);
});

test('al importar de Obsidian vienen también las imágenes', { timeout: 30_000 }, async (t) => {
  const datos = carpetaTemporal();
  const importar = path.join(datos, 'importar');
  fs.mkdirSync(path.join(importar, 'Ideas', 'img'), { recursive: true });
  fs.writeFileSync(path.join(importar, 'Ideas', 'img', 'Foto uno.png'), 'png-1');
  fs.writeFileSync(path.join(importar, 'presupuesto.pdf'), 'pdf');
  fs.writeFileSync(path.join(importar, 'Ideas', 'Nota.md'),
    '![[Foto uno.png|300]]\n![otra](img/Foto%20uno.png)\n[[presupuesto.pdf]]\n[[Otra nota]] ![web](https://x.test/a.png) ![[falta.png]]\n');
  const puerto = puertoAlAzar();
  const servidor = await prender(datos, puerto);
  t.after(async () => {
    await matar(servidor);
    fs.rmSync(datos, { recursive: true, force: true });
  });

  const guardada = fs.readFileSync(path.join(datos, 'notas', 'Ideas', 'Nota.md'), 'utf8').split('\n');
  const adjuntos = fs.readdirSync(path.join(datos, 'adjuntos'));
  assert.equal(adjuntos.length, 2, 'la misma foto se copió dos veces');
  assert.match(guardada[0], /^!\[Foto uno\.png\]\(adjuntos\/[a-f0-9]{12}-foto-uno\.png\)$/);
  assert.match(guardada[1], /^!\[otra\]\(adjuntos\//);
  assert.match(guardada[2], /^\[presupuesto\.pdf\]\(adjuntos\/[a-f0-9]{12}-presupuesto\.pdf\)$/);
  assert.equal(guardada[3], '[[Otra nota]] ![web](https://x.test/a.png) ![[falta.png]]');

  const buscar = () => 'aaaaaaaaaaaa-a.png';
  const traer = (texto) => traerAdjuntos(texto, '.', buscar);
  assert.equal(traer('[![logo](a.png)](https://x.test)'), '[![logo](adjuntos/aaaaaaaaaaaa-a.png)](https://x.test)');
  assert.equal(traer('[[a.png|el plano firmado]]'), '[el plano firmado](adjuntos/aaaaaaaaaaaa-a.png)');
  assert.equal(traer('| ![[a.png\\|300]] |'), '| ![a.png](adjuntos/aaaaaaaaaaaa-a.png) |');
  assert.equal(traer('![x](a.png "título")'), '![x](adjuntos/aaaaaaaaaaaa-a.png)');
  const codigo = 'Se escribe `![[a.png]]` así:\n```\n![x](a.png)\n```\n';
  assert.equal(traer(codigo), codigo);
});

test('si el disco falla se avisa, y "guardado" significa escrito', { timeout: 30_000 }, async (t) => {
  const mundo = await montar(t, 'Ana');
  const ana = await mundo.entrar('Ana');
  const avisos = [];
  ana.proveedor.on('stateless', ({ payload }) => avisos.push(payload));
  const estado = path.join(mundo.datos, 'boveda.yjs');
  const enDisco = () => {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, fs.readFileSync(estado));
    return leerNota(doc, 'Importante');
  };

  fs.mkdirSync(`${estado}.tmp`); // así no se puede escribir
  crearNota(ana.doc, 'Importante', 'no perder');
  await hasta(() => avisos.includes('sin-disco'), 'no avisó', 10);
  avisos.length = 0;
  ana.proveedor.sendStateless('guardar');
  await hasta(() => avisos.length, 'no contestó');
  assert.ok(!avisos.includes('guardado'));

  fs.rmdirSync(`${estado}.tmp`);
  avisos.length = 0;
  ana.proveedor.sendStateless('guardar');
  await hasta(() => avisos.includes('guardado'), 'no confirmó');
  assert.ok(avisos.includes('disco-ok'));
  assert.equal(enDisco(), 'no perder');
});
