import { EditorState, RangeSetBuilder } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, keymap, drawSelection, placeholder } from '@codemirror/view';
import { defaultKeymap, indentWithTab } from '@codemirror/commands';
import { markdownLanguage, markdownKeymap } from '@codemirror/lang-markdown';
import { syntaxHighlighting, HighlightStyle } from '@codemirror/language';
import { autocompletion, completionKeymap, closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { tags as t } from '@lezer/highlight';
import { yCollab, yUndoManagerKeymap } from 'y-codemirror.next';
import * as Y from 'yjs';
import { PATRON_ENLACE, partirEnlace } from '../compartido/boveda.js';

const resaltado = HighlightStyle.define([
  { tag: t.heading1, fontSize: '1.5em', fontWeight: '700' },
  { tag: t.heading2, fontSize: '1.25em', fontWeight: '700' },
  { tag: t.heading, fontWeight: '700' },
  { tag: t.strong, fontWeight: '700' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.strikethrough, textDecoration: 'line-through' },
  { tag: [t.link, t.url], color: 'var(--enlace)' },
  { tag: t.monospace, fontFamily: 'var(--mono)', fontSize: '0.9em' },
  { tag: [t.processingInstruction, t.contentSeparator, t.quote], color: 'var(--gris)' },
]);

// El encabezado del principio (--- ... ---) se ve apagado y chico: Markdown lo toma por un título
// y lo dibujaría enorme. Es el mismo encabezado que la vista previa oculta.
const lineaDeEncabezado = Decoration.line({ class: 'cm-encabezado' });
function marcarEncabezado(vista) {
  const doc = vista.state.doc;
  const constructor = new RangeSetBuilder();
  if (doc.line(1).text === '---') {
    for (let n = 2; n <= doc.lines; n++) {
      if (doc.line(n).text !== '---') continue;
      for (let i = 1; i <= n; i++) constructor.add(doc.line(i).from, doc.line(i).from, lineaDeEncabezado);
      break;
    }
  }
  return constructor.finish();
}
const encabezado = ViewPlugin.fromClass(class {
  constructor(vista) { this.decoraciones = marcarEncabezado(vista); }
  update(cambio) { if (cambio.docChanged) this.decoraciones = marcarEncabezado(cambio.view); }
}, { decorations: (plugin) => plugin.decoraciones });

/** Autocompleta el nombre de la nota después de escribir [[ */
function completarEnlaces(sugerencias) {
  return (contexto) => {
    const antes = contexto.matchBefore(/\[\[[^[\]\n]*/);
    if (!antes) return null;
    return {
      from: antes.from + 2,
      validFor: /^[^[\]\n]*$/,
      options: sugerencias().map((nombre) => ({
        label: nombre,
        apply(vista, _opcion, desde, hasta) {
          const yaCerrado = vista.state.sliceDoc(hasta, hasta + 2) === ']]';
          vista.dispatch({
            changes: { from: desde, to: hasta, insert: yaCerrado ? nombre : `${nombre}]]` },
            selection: { anchor: desde + nombre.length + 2 },
          });
        },
      })),
    };
  };
}

export function crearEditor({ contenedor, texto, presencia, sugerencias, seguirEnlace, adjuntar }) {
  const deshacer = new Y.UndoManager(texto); // Ctrl+Z deshace solo lo tuyo
  return new EditorView({
    parent: contenedor,
    state: EditorState.create({
      doc: texto.toString(),
      extensions: [
        keymap.of([
          ...yUndoManagerKeymap,
          ...closeBracketsKeymap,
          ...completionKeymap,
          ...markdownKeymap,
          ...defaultKeymap,
          indentWithTab,
        ]),
        markdownLanguage, // sin markdown(): evita cargar los analizadores de HTML, CSS y JS
        syntaxHighlighting(resaltado),
        encabezado,
        drawSelection(),
        closeBrackets(),
        autocompletion({ override: [completarEnlaces(sugerencias)], icons: false }),
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({ 'aria-label': 'Texto de la nota', spellcheck: 'true' }),
        placeholder('Escribí acá…'),
        yCollab(texto, presencia, { undoManager: deshacer }),
        EditorView.domEventHandlers({
          paste(evento) {
            const archivos = [...(evento.clipboardData?.files ?? [])];
            const copiado = evento.clipboardData?.getData('text/plain').trim();
            // Al copiar desde un programa suelen venir texto e imagen juntos: gana el texto.
            if (!archivos.length || (copiado && !archivos.some((a) => a.name === copiado))) return false;
            evento.preventDefault();
            adjuntar(archivos);
            return true;
          },
          drop(evento, vista) {
            const archivos = [...(evento.dataTransfer?.files ?? [])];
            if (!archivos.length) return false;
            evento.preventDefault();
            const pos = vista.posAtCoords({ x: evento.clientX, y: evento.clientY });
            if (pos != null) vista.dispatch({ selection: { anchor: pos } });
            adjuntar(archivos);
            return true;
          },
          // Ctrl+clic (o Cmd+clic) sobre un [[enlace]] lo abre.
          mousedown(evento, vista) {
            if (!evento.ctrlKey && !evento.metaKey) return false;
            const pos = vista.posAtCoords({ x: evento.clientX, y: evento.clientY });
            if (pos == null) return false;
            const linea = vista.state.doc.lineAt(pos);
            for (const m of linea.text.matchAll(PATRON_ENLACE)) {
              const desde = linea.from + m.index;
              if (pos >= desde && pos <= desde + m[0].length) {
                evento.preventDefault();
                seguirEnlace(partirEnlace(m[1]).destino);
                return true;
              }
            }
            return false;
          },
        }),
      ],
    }),
  });
}
