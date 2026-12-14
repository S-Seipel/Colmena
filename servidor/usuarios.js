// Las personas del equipo y su clave.  Uso:  npm run usuario -- agregar Sofi
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirCuentas } from './cuentas.js';

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const cuentas = abrirCuentas(path.resolve(process.env.COLMENA_DATOS || path.join(raiz, 'datos')));
const [accion, ...resto] = process.argv.slice(2);
const nombre = resto.join(' ');

const AYUDA = `Uso:
  agregar <nombre>       suma a una persona: entra con su nombre y la clave del equipo
  quitar <nombre>        le saca el acceso
  lista                  quiénes pueden entrar
  clave-equipo [clave]   pone la clave de todos (si no escribís una, inventa una)`;

const mostrarClave = (quien, clave) =>
  console.log(`\n${quien ? `  Usuario: ${quien}\n` : ''}  Clave:   ${clave}\n\nEs la clave de todo el equipo. Pasásela en privado: no se puede volver a ver.\n`);

try {
  if (accion === 'agregar' && nombre) {
    const { nombre: quien, clave } = await cuentas.agregar(nombre);
    if (clave) mostrarClave(quien, clave);
    else console.log(`${quien} ya puede entrar, con su nombre y la clave del equipo.`);
  } else if (accion === 'clave-equipo') {
    // Cambia la clave de todos: se cierran todas las sesiones.
    mostrarClave(null, (await cuentas.ponerClaveDelEquipo(nombre || undefined)).clave);
  } else if (accion === 'quitar' && nombre) console.log(`${cuentas.quitar(nombre)} ya no tiene acceso.`);
  else if (accion === 'lista') console.log(cuentas.lista().join('\n') || 'Todavía no hay cuentas.');
  else {
    console.log(AYUDA);
    process.exitCode = 1;
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
