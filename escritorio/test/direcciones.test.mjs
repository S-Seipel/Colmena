import assert from 'node:assert/strict';
import test from 'node:test';
import { comprobarServidor, normalizarDireccion } from '../fuente/direcciones.js';

test('la dirección se arregla según cómo la escribe una persona', () => {
  assert.equal(normalizarDireccion('192.168.1.23:3000'), 'http://192.168.1.23:3000');
  assert.equal(normalizarDireccion('  localhost:3000/ '), 'http://localhost:3000');
  assert.equal(normalizarDireccion('mi-compu:3000'), 'http://mi-compu:3000');
  assert.equal(normalizarDireccion('oficina.local'), 'http://oficina.local');
  assert.equal(normalizarDireccion('notas.miempresa.com'), 'https://notas.miempresa.com');
  assert.equal(normalizarDireccion('http://notas.miempresa.com/algo?x=1'), 'http://notas.miempresa.com');
  assert.equal(normalizarDireccion('https://notas.miempresa.com:8443/'), 'https://notas.miempresa.com:8443');
});

test('lo que no sirve da un aviso en castellano', () => {
  for (const malo of ['', '   ', 'ftp://x.com', 'javascript:alert(1)', 'http://usuario:clave@x.com', 'http://']) {
    assert.throws(() => normalizarDireccion(malo), /dirección|Escribí|http/i, malo);
  }
});

test('se comprueba que del otro lado haya una Colmena', async () => {
  const responder = (cuerpo, estado = 200, url = 'http://uno.test:3000/info') =>
    async () => ({ ok: estado === 200, json: async () => cuerpo, url });
  assert.equal(await comprobarServidor('http://uno.test:3000', responder({ id: 'abc' })), 'http://uno.test:3000');
  // Pasó de http a https: se queda con la dirección final.
  assert.equal(await comprobarServidor('http://uno.test', responder({ id: 'abc' }, 200, 'https://uno.test/info')), 'https://uno.test');
  // La respuesta no informa la dirección final.
  assert.equal(await comprobarServidor('http://uno.test:3000', responder({ id: 'abc' }, 200, '')), 'http://uno.test:3000');
  await assert.rejects(comprobarServidor('http://uno.test', responder({ otra: 'cosa' })), /no parece ser Colmena/);
  await assert.rejects(comprobarServidor('http://uno.test', responder(null, 404)), /no parece ser Colmena/);
  await assert.rejects(comprobarServidor('http://uno.test', async () => { throw new Error('ECONNREFUSED'); }), /No pude conectarme/);
});
