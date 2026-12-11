// Agrega un botón que escribe la fecha de hoy donde está el cursor.
export default function (colmena) {
  colmena.boton('Fecha de hoy', () => {
    const hoy = new Date().toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    if (!colmena.insertar(hoy)) colmena.avisar('Abrí una nota para escribir la fecha.');
  });
}
