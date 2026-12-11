// Dibuja una barra con las tareas hechas de la nota. Escribí en cualquier nota:
//
//   ```progreso
//   ```
export default function (colmena) {
  colmena.bloque('progreso', (_contenido, caja, nota) => {
    const tareas = nota.texto.match(/^\s*(?:[-*+]|\d+[.)])\s+\[[ xX]+\]/gm) ?? [];
    const hechas = tareas.filter((t) => /x\]$/i.test(t)).length;
    const barra = document.createElement('progress');
    barra.max = tareas.length || 1;
    barra.value = hechas;
    caja.append(barra, ` ${hechas} de ${tareas.length} tareas hechas`);
  });
}
