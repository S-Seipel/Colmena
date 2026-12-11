// Agrega un botón que cuenta las palabras de la nota abierta.
export default function (colmena) {
  colmena.boton('Contar palabras', () => {
    const nota = colmena.notaActual();
    if (!nota) return colmena.avisar('No hay ninguna nota abierta.');
    const palabras = nota.texto.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;
    colmena.avisar(`${nota.ruta}: ${palabras} palabras`);
  });
}
