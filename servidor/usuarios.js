// Alta y baja de personas.  Uso:  npm run usuario -- agregar Sofi
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirCuentas } from './cuentas.js';

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const cuentas = abrirCuentas(path.resolve(process.env.COLMENA_DATOS || path.join(raiz, 'datos')));
const [accion, ...resto] = process.argv.slice(2);
const nombre = resto.join(' ');

const AYUDA = `Uso:
  agregar <nombre>   crea la cuenta y muestra su clave
  clave <nombre>     le genera una clave nueva
  quitar <nombre>    le saca el acceso
  lista              quiénes tienen cuenta`;

const mostrar = ({ nombre: quien, clave }) =>
  console.log(`\n  Usuario: ${quien}\n  Clave:   ${clave}\n\nPasásela en privado: no se puede volver a ver.\n`);

try {
  if (accion === 'agregar' && nombre) mostrar(await cuentas.agregar(nombre));
  else if (accion === 'clave' && nombre) mostrar(await cuentas.nuevaClave(nombre));
  else if (accion === 'quitar' && nombre) console.log(`${cuentas.quitar(nombre)} ya no tiene acceso.`);
  else if (accion === 'lista') console.log(cuentas.lista().join('\n') || 'Todavía no hay cuentas.');
  else {
    console.log(AYUDA);
    process.exitCode = 1;
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
