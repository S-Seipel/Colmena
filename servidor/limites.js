// Frenos para cuando Colmena está expuesta a internet.

// En IPv6 una sola conexión hogareña tiene millones de direcciones: se agrupan por /64.
export function agrupar(ip) {
  const limpia = String(ip).replace(/^::ffff:/i, '');
  if (!limpia.includes(':')) return limpia;
  const [antes, despues] = limpia.split('::');
  const izquierda = antes ? antes.split(':') : [];
  if (despues === undefined) return izquierda.slice(0, 4).join(':');
  const derecha = despues ? despues.split(':') : [];
  const ceros = Array(Math.max(0, 8 - izquierda.length - derecha.length)).fill('0');
  return [...izquierda, ...ceros, ...derecha].slice(0, 4).join(':');
}

/**
 * Dirección de quien se conecta. X-Forwarded-For solo se cree si viene de un
 * intermediario propio (túnel en esta máquina, o Caddy con COLMENA_PROXY=1);
 * de otro modo cualquiera podría inventarse una dirección por intento.
 */
export function ipDe(request, confiarEnProxy = false) {
  const remota = String(request.socket?.remoteAddress ?? '').replace(/^::ffff:/i, '');
  const esLocal = remota === '127.0.0.1' || remota === '::1';
  const reenviada = request.headers['x-forwarded-for']?.split(',').pop().trim();
  return agrupar((esLocal || confiarEnProxy) && reenviada ? reenviada : remota);
}

/** Intentos fallidos de ingreso por dirección. */
export function crearIntentos({ maximo = 8, ventana = 15 * 60_000, ahora = Date.now } = {}) {
  const registro = new Map();
  return {
    /** Reserva un intento. Devuelve 0 si puede, o los segundos que debe esperar. */
    tomar(ip) {
      const momento = ahora();
      let dato = registro.get(ip);
      if (!dato || dato.hasta <= momento) {
        if (registro.size >= 10_000) {
          for (const [otra, d] of registro) if (d.hasta <= momento) registro.delete(otra);
          if (registro.size >= 10_000) registro.delete(registro.keys().next().value);
        }
        dato = { usados: 0, hasta: momento + ventana };
        registro.set(ip, dato);
      }
      if (dato.usados >= maximo) return Math.ceil((dato.hasta - momento) / 1000);
      dato.usados++;
      return 0;
    },
    /** El intento salió bien: no cuenta. */
    devolver(ip) {
      const dato = registro.get(ip);
      if (dato?.usados) dato.usados--;
    },
  };
}

/** Conexiones abiertas a la vez, por dirección y en total. */
export function crearCupo({ porIp = 40, total = 300 } = {}) {
  const abiertas = new Map();
  let suma = 0;
  return {
    tomar(ip) {
      const propias = abiertas.get(ip) ?? 0;
      if (propias >= porIp || suma >= total) return false;
      abiertas.set(ip, propias + 1);
      suma++;
      return true;
    },
    soltar(ip) {
      const propias = abiertas.get(ip);
      if (!propias) return;
      if (propias === 1) abiertas.delete(ip);
      else abiertas.set(ip, propias - 1);
      suma--;
    },
  };
}
