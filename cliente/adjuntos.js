// Pegar, arrastrar o elegir archivos: se suben y queda el enlace en la nota.
import { enlaceA } from '../compartido/adjuntos.js';
import { pedir } from './api.js';
import { avisar } from './estado.js';

function reemplazar(ytexto, marca, nuevo) {
  const desde = ytexto.toString().indexOf(marca);
  if (desde < 0) return; // borraron la marca mientras subía
  ytexto.doc.transact(() => {
    ytexto.delete(desde, marca.length);
    if (nuevo) ytexto.insert(desde, nuevo);
  }, 'adjunto'); // así Ctrl+Z no devuelve el "Subiendo…"
}

// Las capturas pegadas se llaman todas "image.png".
function nombreDeArchivo(archivo) {
  if (archivo.name && !/^image\.\w+$/i.test(archivo.name)) return archivo.name;
  const cuando = new Date().toLocaleString('sv').replace(/:\d\d$/, '').replace(':', '.');
  return `captura ${cuando}.${archivo.type.split('/')[1] || 'png'}`;
}

export async function adjuntar({ editor, ytexto, archivos, maximo }) {
  const pendientes = [];
  for (const archivo of archivos) {
    const nombre = nombreDeArchivo(archivo);
    if (archivo.size > maximo) avisar(`${nombre} pesa más de ${Math.round(maximo / 1024 / 1024)} MB.`);
    else pendientes.push({ archivo, nombre, marca: `⏳ Subiendo ${nombre}… (${Math.random().toString(36).slice(2, 6)})` });
  }
  if (!pendientes.length) return;
  editor.dispatch(editor.state.replaceSelection(pendientes.map((p) => p.marca).join('\n')));

  for (const { archivo, nombre, marca } of pendientes) {
    try {
      const guardado = await pedir(`adjuntos?nombre=${encodeURIComponent(nombre)}`, { metodo: 'POST', cuerpo: archivo });
      reemplazar(ytexto, marca, enlaceA(nombre, guardado.archivo));
    } catch (error) {
      reemplazar(ytexto, marca, '');
      avisar(`No se pudo subir ${nombre}. ${error.message}`);
    }
  }
}
