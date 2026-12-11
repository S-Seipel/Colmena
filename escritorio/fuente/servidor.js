// El servidor de Colmena, corriendo adentro de la app como un proceso aparte.
import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';

const libre = (puerto) =>
  new Promise((listo) => {
    const prueba = net.createServer();
    prueba.once('error', () => listo(false));
    prueba.listen(puerto, '0.0.0.0', () => prueba.close(() => listo(true)));
  });

export async function elegirPuerto(preferido) {
  for (let puerto = preferido; puerto < preferido + 30 && puerto < 65536; puerto++) {
    if (await libre(puerto)) return puerto;
  }
  throw new Error(`No encontré un puerto libre cerca del ${preferido}.`);
}

const esperar = (ms) => new Promise((listo) => setTimeout(listo, ms));

/**
 * raiz:   carpeta que tiene servidor/ y publico/
 * datos:  dónde guarda las notas
 * alCaer: se llama si el servidor se detiene solo, con las últimas líneas que escribió
 */
export function crearServidorInterno({ raiz, datos, alCaer }) {
  let hijo = null;
  let puerto = null;
  let apagando = false;
  let registro = [];

  async function iniciar(puertoPreferido) {
    if (hijo) return puerto;
    puerto = await elegirPuerto(puertoPreferido);
    apagando = false;
    registro = [];

    // ELECTRON_RUN_AS_NODE hace que el ejecutable de la app se comporte como Node:
    // así no hace falta tener Node instalado.
    const entorno = {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      COLMENA_DATOS: datos,
      PUERTO: String(puerto),
      COLMENA_APAGAR_AL_CERRAR_ENTRADA: '1',
      NODE_ENV: 'production',
    };
    delete entorno.NODE_OPTIONS;
    delete entorno.COLMENA_PROXY;

    const actual = spawn(process.execPath, [path.join(raiz, 'servidor', 'index.js')], {
      cwd: raiz,
      env: entorno,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    hijo = actual;
    const anotar = (texto) => {
      registro = [...registro, ...String(texto).split(/\r?\n/).filter(Boolean)].slice(-40);
    };
    actual.stdout.on('data', anotar);
    actual.stderr.on('data', anotar);
    actual.stdin.on('error', () => {});

    let listo = false;
    let salida = null;
    const termino = new Promise((resolver) => {
      actual.once('error', (error) => resolver({ error: error.message }));
      actual.once('exit', (codigo, senal) => resolver({ codigo, senal }));
    });
    termino.then((resultado) => {
      if (hijo === actual) hijo = null;
      salida = resultado;
      if (listo && !apagando) alCaer?.(registro.join('\n'));
    });

    // Esperar a que conteste.
    const limite = Date.now() + 30_000;
    while (!listo) {
      if (salida) {
        throw new Error(`El servidor se cerró al arrancar.\n${registro.join('\n') || salida.error || ''}`.trim());
      }
      if (Date.now() > limite) {
        await parar();
        throw new Error(`El servidor no contestó a tiempo.\n${registro.join('\n')}`.trim());
      }
      try {
        const respuesta = await fetch(`http://127.0.0.1:${puerto}/info`, { signal: AbortSignal.timeout(1000) });
        listo = respuesta.ok;
      } catch {
        await esperar(250);
      }
    }
    return puerto;
  }

  /** Lo apaga con orden: cierra su entrada, él guarda todo y sale. Si tarda, lo corta. */
  async function parar() {
    const actual = hijo;
    if (!actual) return;
    if (actual.exitCode !== null || actual.signalCode) return;
    apagando = true;
    const salio = new Promise((resolver) => actual.once('exit', resolver));
    const plazo = setTimeout(() => actual.kill(), 8000);
    actual.stdin.end();
    await salio;
    clearTimeout(plazo);
  }

  return {
    iniciar,
    parar,
    get puerto() {
      return hijo ? puerto : null;
    },
    get corriendo() {
      return Boolean(hijo);
    },
  };
}
