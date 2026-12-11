// Plugins: archivos .js que quien administra el servidor pone en datos/plugins.
// Cada uno exporta por defecto una función que recibe "colmena" (ver README).
import { pedir } from './api.js';
import { avisar } from './ui.js';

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
