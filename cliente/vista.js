// Markdown -> HTML. El HTML escrito dentro de una nota NO se ejecuta (html: false).
import MarkdownIt from 'markdown-it';
import { partirEnlace } from '../compartido/boveda.js';

const md = new MarkdownIt({ html: false, linkify: true, breaks: true });
const escapar = md.utils.escapeHtml;

md.inline.ruler.before('link', 'enlace_nota', (estado, silencioso) => {
  if (!estado.src.startsWith('[[', estado.pos)) return false;
  const fin = estado.src.indexOf(']]', estado.pos + 2);
  if (fin < 0) return false;
  const interior = estado.src.slice(estado.pos + 2, fin);
  if (!interior.trim() || /[[\]\n]/.test(interior)) return false;
  if (!silencioso) estado.push('enlace_nota', '', 0).meta = partirEnlace(interior);
  estado.pos = fin + 2;
  return true;
});

md.renderer.rules.enlace_nota = (tokens, i, _opciones, entorno) => {
  const { destino, seccion, alias } = tokens[i].meta;
  const falta = destino && !entorno.existe(destino) ? ' falta' : '';
  return `<a class="enlace-nota${falta}" href="#" data-destino="${escapar(destino)}">${escapar(alias || destino + seccion)}</a>`;
};

// "- [ ] tarea" como casilla tildable.
md.core.ruler.push('tareas', (estado) => {
  const { tokens } = estado;
  for (let i = 2; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type !== 'inline' || tokens[i - 2].type !== 'list_item_open') continue;
    // Dos personas tildando a la vez dejan "[xx]": se acepta igual.
    const marca = t.content.match(/^\[([ xX]{1,4})\](\s|$)/);
    const primero = t.children[0];
    if (!marca || primero?.type !== 'text') continue;
    primero.content = primero.content.slice(marca[0].length);
    const casilla = new estado.Token('casilla', '', 0);
    casilla.meta = { hecha: /x/i.test(marca[1]), linea: tokens[i - 2].map[0] };
    t.children.unshift(casilla);
    tokens[i - 2].attrJoin('class', 'tarea');
  }
});

md.renderer.rules.casilla = (tokens, i) => {
  const { hecha, linea } = tokens[i].meta;
  return `<input type="checkbox" data-linea="${linea}"${hecha ? ' checked' : ''}> `;
};

md.renderer.rules.link_open = (tokens, i, opciones, _entorno, self) => {
  tokens[i].attrSet('target', '_blank');
  tokens[i].attrSet('rel', 'noopener noreferrer');
  return self.renderToken(tokens, i, opciones);
};

export function aHtml(texto, existe) {
  // El encabezado YAML de Obsidian se oculta dejando líneas vacías, para que
  // los números de línea de las casillas sigan coincidiendo.
  const sinEncabezado = texto.replace(/^---\n[\s\S]*?\n---(?=\n|$)/, (m) => m.replace(/[^\n]/g, ''));
  return md.render(sinEncabezado, { existe });
}

export function tildarTarea(ytexto, numeroDeLinea, hecha) {
  const lineas = ytexto.toString().split('\n');
  const marca = lineas[numeroDeLinea]?.match(/^([\s>]*(?:[-*+]|\d+[.)])\s+\[)([ xX]{1,4})\]/);
  if (!marca) return;
  const inicio = lineas.slice(0, numeroDeLinea).reduce((suma, l) => suma + l.length + 1, 0);
  ytexto.doc.transact(() => {
    ytexto.delete(inicio + marca[1].length, marca[2].length);
    ytexto.insert(inicio + marca[1].length, hecha ? 'x' : ' ');
  });
}
