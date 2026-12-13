// Plugins: archivos .js que quien administra el servidor pone en datos/plugins.
// Cada uno exporta por defecto una función que recibe "colmena" (ver README).
import { listarNotas, notaDe } from '../compartido/boveda.js';
import { cerrarLateral, ponerModo, seguirEnlace } from './acciones.js';
import { pedir } from './api.js';
import { avisar, estado } from './estado.js';

/** Lo que un plugin puede hacer. */
export function apiDePlugins(nombre) {
  const notaVisible = () => (estado.abierta.value ? notaDe(estado.doc, estado.abierta.value) : null);
  return Object.freeze({
    usuario: nombre,
    avisar,
    boton(texto, alHacerClic) {
      const alTocar = async () => {
        try {
          await alHacerClic();
        } catch (error) {
          console.error(error);
          avisar(`"${texto}" falló. Mirá la consola.`);
        }
        cerrarLateral();
      };
      estado.botonesDePlugins.value = [...estado.botonesDePlugins.value, { texto, alTocar }];
    },
    bloque(lenguaje, dibujar) {
      const bloques = new Map(estado.bloques.value);
      bloques.set(lenguaje, dibujar);
      estado.bloques.value = bloques;
    },
    notaActual() {
      const nota = notaVisible();
      return nota ? { ruta: nota.get('ruta'), texto: nota.get('texto').toString() } : null;
    },
    notas: () => listarNotas(estado.doc).map((n) => ({ ruta: n.ruta, texto: n.texto.toString() })),
    insertar(texto) {
      const editor = estado.editor;
      if (!editor || notaVisible()?.get('borrada')) return false;
      if (estado.modo.value === 'leer') ponerModo('escribir');
      editor.dispatch(editor.state.replaceSelection(String(texto)));
      editor.focus();
      return true;
    },
    abrir: (ruta) => seguirEnlace(String(ruta)),
  });
}

export async function cargarPlugins(colmena) {
  let nombres;
  try {
    nombres = await pedir('plugins');
  } catch {
    return; // sin conexión
  }
  for (const nombre of nombres) {
    try {
      const modulo = await import(new URL(`plugins/${nombre}`, document.baseURI).href);
      await modulo.default(colmena);
    } catch (error) {
      console.error(`Plugin ${nombre}:`, error);
      avisar(`El plugin ${nombre} no se pudo cargar.`);
    }
  }
}
