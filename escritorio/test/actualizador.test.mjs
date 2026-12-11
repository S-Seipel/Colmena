import assert from 'node:assert/strict';
import test from 'node:test';
import { crearActualizador } from '../fuente/actualizador.js';

const ARCHIVO = { nombre: 'Colmena-0.5.0-win-x64.exe', url: 'https://github.com/S-Seipel/Colmena/releases/download/v0.5.0/Colmena-0.5.0-win-x64.exe', tamano: 1000, sha256: 'a'.repeat(64) };
const NUEVA = { estado: 'nueva', version: '0.5.0', pagina: 'https://github.com/S-Seipel/Colmena/releases/tag/v0.5.0', descarga: ARCHIVO.url, archivo: ARCHIVO };

function armar(cambios = {}) {
  const llamadas = { abiertas: [], bajadas: [], preparadas: [], instaladas: [] };
  const deps = {
    versionActual: '0.4.0',
    buscarVersion: async () => NUEVA,
    soporte: () => ({ si: true, motivo: null }),
    bajar: async (archivo, alProgresar) => {
      llamadas.bajadas.push(archivo);
      alProgresar({ recibido: 250, total: 1000 });
      alProgresar({ recibido: 251, total: 1000 }); // mismo porcentaje: no debería avisar de nuevo
      alProgresar({ recibido: 1000, total: 1000 });
      return { ruta: '/tmp/instalador.exe', bytes: 1000 };
    },
    preparar: async (ruta, version) => {
      llamadas.preparadas.push([ruta, version]);
      return { ruta };
    },
    instalar: async (listo, version) => {
      llamadas.instaladas.push([listo, version]);
    },
    abrirManual: (url) => llamadas.abiertas.push(url),
    ...cambios,
  };
  const actualizador = crearActualizador(deps);
  const fases = [];
  actualizador.alCambiar((e) => fases.push(e.fase));
  return { actualizador, llamadas, fases };
}

test('empieza sin haber buscado nada', () => {
  const { actualizador } = armar();
  assert.equal(actualizador.estado().fase, 'inactivo');
  assert.equal(actualizador.estado().actual, '0.4.0');
});

test('al buscar y haber una versión nueva, se puede actualizar sola', async () => {
  const { actualizador, fases } = armar();
  const estado = await actualizador.buscar();
  assert.deepEqual(fases, ['buscando', 'nueva']);
  assert.equal(estado.version, '0.5.0');
  assert.equal(estado.manual, false);
  assert.equal(estado.motivoManual, null);
});

test('al día, sin publicaciones y error de búsqueda', async () => {
  let respuesta = { estado: 'al-dia', version: '0.4.0' };
  const { actualizador } = armar({ buscarVersion: async () => respuesta });
  assert.equal((await actualizador.buscar()).fase, 'al-dia');
  respuesta = { estado: 'sin-publicaciones' };
  assert.equal((await actualizador.buscar()).fase, 'sin-publicaciones');
  respuesta = null;
  const error = await armar({ buscarVersion: async () => Promise.reject(new Error('sin red')) }).actualizador.buscar();
  assert.equal(error.fase, 'error');
  assert.equal(error.paso, 'buscar');
  assert.equal(error.mensaje, 'sin red');
});

test('Actualizar baja, prepara y reinicia, avisando el avance', async () => {
  const { actualizador, llamadas, fases } = armar();
  await actualizador.buscar();
  fases.length = 0;
  const avances = [];
  actualizador.alCambiar((e) => e.fase === 'descargando' && avances.push(e.progreso));
  const estado = await actualizador.actualizar();
  assert.equal(estado.fase, 'reiniciando');
  assert.deepEqual(llamadas.bajadas, [ARCHIVO]);
  assert.deepEqual(llamadas.preparadas, [['/tmp/instalador.exe', '0.5.0']]);
  assert.deepEqual(llamadas.instaladas, [[{ ruta: '/tmp/instalador.exe' }, '0.5.0']]);
  assert.deepEqual(fases.filter((f, i) => f !== fases[i - 1]), ['descargando', 'preparando', 'reiniciando']);
  assert.deepEqual(avances, [0, 0.25, 1], 'un aviso por cada porcentaje distinto');
});

test('si esta copia no puede reemplazarse sola, Actualizar solo abre la descarga', async () => {
  const { actualizador, llamadas } = armar({ soporte: () => ({ si: false, motivo: 'Está abierta desde el disco.' }) });
  const buscada = await actualizador.buscar();
  assert.equal(buscada.manual, true);
  assert.equal(buscada.motivoManual, 'Está abierta desde el disco.');
  const estado = await actualizador.actualizar();
  assert.deepEqual(llamadas.abiertas, [ARCHIVO.url]);
  assert.equal(llamadas.bajadas.length, 0);
  assert.equal(estado.fase, 'nueva');
  assert.match(estado.mensaje, /Abrí la descarga/);
});

test('sin sha256 o sin instalador no se instala nada solo', async () => {
  const sinSha = armar({ buscarVersion: async () => ({ ...NUEVA, archivo: { ...ARCHIVO, sha256: null } }) });
  const a = await sinSha.actualizador.buscar();
  assert.equal(a.manual, true);
  assert.match(a.motivoManual, /no lo instalo solo/);
  const sinArchivo = armar({ buscarVersion: async () => ({ ...NUEVA, archivo: null, descarga: null }) });
  const b = await sinArchivo.actualizador.buscar();
  assert.equal(b.manual, true);
  await sinArchivo.actualizador.actualizar();
  assert.deepEqual(sinArchivo.llamadas.abiertas, [NUEVA.pagina], 'sin instalador abre la página del release');
});

test('si falla la descarga queda el error, no se instala y se puede reintentar', async () => {
  let intento = 0;
  const { actualizador, llamadas } = armar({
    bajar: async () => {
      intento += 1;
      if (intento === 1) throw new Error('El archivo que se bajó no es el que publicó GitHub.');
      return { ruta: '/tmp/x.exe', bytes: 1 };
    },
  });
  await actualizador.buscar();
  const fallo = await actualizador.actualizar();
  assert.equal(fallo.fase, 'error');
  assert.equal(fallo.paso, 'actualizar');
  assert.match(fallo.mensaje, /no es el que publicó/);
  assert.equal(llamadas.instaladas.length, 0);
  const reintento = await actualizador.actualizar();
  assert.equal(reintento.fase, 'reiniciando');
  assert.equal(llamadas.instaladas.length, 1);
});

test('si falla la preparación o la instalación también queda el error', async () => {
  const a = armar({ preparar: async () => Promise.reject(new Error('no pude abrir el instalador')) });
  await a.actualizador.buscar();
  assert.equal((await a.actualizador.actualizar()).mensaje, 'no pude abrir el instalador');
  assert.equal(a.llamadas.instaladas.length, 0);
  const b = armar({ instalar: async () => Promise.reject(new Error('no pude cerrar')) });
  await b.actualizador.buscar();
  const estado = await b.actualizador.actualizar();
  assert.equal(estado.fase, 'error');
  assert.equal(estado.paso, 'actualizar');
});

test('no hace nada fuera de lugar: actualizar sin versión nueva, o buscar mientras se baja', async () => {
  const { actualizador, llamadas } = armar();
  await actualizador.actualizar();
  assert.equal(llamadas.bajadas.length, 0);
  assert.equal(actualizador.estado().fase, 'inactivo');

  let soltar;
  const bloqueada = armar({ bajar: () => new Promise((resolver) => { soltar = () => resolver({ ruta: '/tmp/x', bytes: 1 }); }) });
  await bloqueada.actualizador.buscar();
  const andando = bloqueada.actualizador.actualizar();
  assert.equal(bloqueada.actualizador.estado().fase, 'descargando');
  const alBuscar = await bloqueada.actualizador.buscar();
  assert.equal(alBuscar.fase, 'descargando', 'no pisa la descarga en curso');
  const otraVez = await bloqueada.actualizador.actualizar();
  assert.equal(otraVez.fase, 'descargando');
  soltar();
  await andando;
  assert.equal(bloqueada.llamadas.instaladas.length, 1);
});

test('se puede dejar de escuchar los cambios', async () => {
  const { actualizador } = armar();
  const vistos = [];
  const dejar = actualizador.alCambiar((e) => vistos.push(e.fase));
  await actualizador.buscar();
  const cantidad = vistos.length;
  dejar();
  await actualizador.buscar();
  assert.equal(vistos.length, cantidad);
});

test('la descarga manual abre el instalador, o la página si no hay', () => {
  const con = armar();
  return con.actualizador.buscar().then(() => {
    con.actualizador.descargaManual();
    assert.deepEqual(con.llamadas.abiertas, [ARCHIVO.url]);
  });
});
