// Pedidos al servidor con la sesión de quien está adentro.
let sesion = null;
export const usarSesion = (valor) => { sesion = valor; };

export async function pedir(ruta, { metodo = 'GET', json, cuerpo } = {}) {
  let respuesta;
  try {
    respuesta = await fetch(ruta, {
      method: metodo,
      headers: { Authorization: `Bearer ${sesion}`, ...(json && { 'Content-Type': 'application/json' }) },
      body: json ? JSON.stringify(json) : cuerpo,
    });
  } catch {
    throw new Error('No hay conexión con el servidor.');
  }
  if (respuesta.status === 204) return null;
  const datos = await respuesta.json().catch(() => null);
  if (!respuesta.ok) throw new Error(datos?.error ?? 'No se pudo completar.');
  return datos;
}
