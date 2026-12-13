// El editor de la nota abierta. CodeMirror se arma a mano; Preact solo le da el lugar.
import { useLayoutEffect, useRef } from 'preact/hooks';
import { listarNotas, notaDe } from '../../compartido/boveda.js';
import { nombreDe } from '../../compartido/rutas.js';
import { seguirEnlace, subir } from '../acciones.js';
import { crearEditor } from '../editor.js';
import { estado } from '../estado.js';

const sugerencias = () => {
  const notas = listarNotas(estado.doc);
  return notas.map((n) => (notas.filter((o) => nombreDe(o.ruta) === nombreDe(n.ruta)).length > 1 ? n.ruta : nombreDe(n.ruta)));
};

export function Editor() {
  const lugar = useRef(null);
  const id = estado.abierta.value;
  // En el mismo momento en que cambia el título: si no, un instante se vería (y se escribiría) la nota anterior.
  useLayoutEffect(() => {
    const nota = id ? notaDe(estado.doc, id) : null;
    if (!nota) return undefined;
    const editor = crearEditor({
      contenedor: lugar.current,
      texto: nota.get('texto'),
      presencia: estado.proveedor.awareness,
      sugerencias,
      seguirEnlace,
      adjuntar: subir,
    });
    estado.editor = editor;
    estado.editorId = id;
    return () => {
      editor.destroy();
      if (estado.editor === editor) { estado.editor = null; estado.editorId = null; }
    };
  }, [id]);
  return <div id="editor" ref={lugar} />;
}
