// Fechas en el formato de las tareas (AAAA-MM-DD), sin librerías.
const formatoDia = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' });

/** El día de hoy, como se escribe en el campo "vence". */
export function hoy() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** "2026-12-20" -> "20 dic". */
export function diaCorto(iso) {
  const [anio, mes, dia] = iso.split('-').map(Number);
  return formatoDia.format(new Date(anio, mes - 1, dia)).replace('.', '');
}
