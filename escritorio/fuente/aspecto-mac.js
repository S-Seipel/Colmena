// Cómo se ve la ventana de Colmena en macOS: de vidrio (el material translúcido del sistema), con los tres
// botones de la ventana adentro de la barra lateral, que flota como un panel con margen y esquinas redondeadas.
//
// Acá solo se prepara la ventana (sin barra de título, con el material) y se le avisa a la web que está en la
// app de Mac. El dibujo del panel lo hace la web: bloque html[data-escritorio='mac'] de cliente/estilos.css.

// Dónde quedan los botones de cerrar, minimizar y agrandar, dentro de la ventana.
export const SEMAFOROS = Object.freeze({ x: 20, y: 20 });

// Si la web del servidor es de una versión anterior, no sabe nada de esto: se le da una barra arriba para que
// la ventana se pueda arrastrar y los botones no queden encima de sus botones.
export const ALTO_DE_RESPALDO = 38;

/** El número de versión de macOS ("26.1.0" → 26). */
export function versionMayor(version) {
  const numero = Number.parseInt(String(version ?? '').split('.')[0], 10);
  return Number.isFinite(numero) ? numero : 0;
}

/** Lo que se le suma a las opciones de la ventana. El fondo transparente deja ver el material. */
export function opcionesDeVentana() {
  return {
    titleBarStyle: 'hidden',
    trafficLightPosition: SEMAFOROS,
    vibrancy: 'sidebar',
    visualEffectState: 'active', // el vidrio no se apaga cuando la ventana pierde el foco
    backgroundColor: '#00000000',
  };
}

/**
 * El código que se corre en la página para marcarla. Devuelve true si la web ya sabe dibujarse así
 * (lo avisa con <meta name="colmena-escritorio">).
 * macOS 26 redondea más las ventanas, y de eso depende la forma del panel.
 */
export function scriptDeMarcas({ version, pantallaCompleta }) {
  const poner = (nombre, valor) => (valor ? `raiz.dataset.${nombre} = 'si';` : `delete raiz.dataset.${nombre};`);
  return `(() => {
    const raiz = document.documentElement;
    raiz.dataset.escritorio = 'mac';
    ${poner('macNueva', versionMayor(version) >= 26)}
    ${poner('pantallaCompleta', Boolean(pantallaCompleta))}
    return Boolean(document.querySelector('meta[name="colmena-escritorio"]'));
  })()`;
}

/** Una barra arriba, del color de la página, para webs que no conocen este aspecto. */
export function cssDeRespaldo(fondo) {
  return `
    html[data-escritorio='mac'] { box-sizing: border-box; padding-top: ${ALTO_DE_RESPALDO}px; background: ${fondo}; }
    html[data-escritorio='mac']::before {
      content: ''; position: fixed; top: 0; left: 0; right: 0; height: ${ALTO_DE_RESPALDO}px;
      background: ${fondo}; -webkit-app-region: drag; z-index: 2147483647;
    }
    html[data-escritorio='mac'][data-pantalla-completa] { padding-top: 0; }
    html[data-escritorio='mac'][data-pantalla-completa]::before { display: none; }
  `;
}

/** Marca cada página que se carga en la ventana y sigue la pantalla completa. `fondo` es una función: el tema puede cambiar. */
export function aplicarAspecto(ventana, { version, fondo }) {
  const contenido = ventana.webContents;
  const marcar = async () => {
    if (ventana.isDestroyed()) return true;
    try {
      return await contenido.executeJavaScript(scriptDeMarcas({ version, pantallaCompleta: ventana.isFullScreen() }));
    } catch {
      return true; // una página que no se pudo cargar: no hay nada que acomodar
    }
  };
  contenido.on('dom-ready', async () => {
    if (!(await marcar()) && !ventana.isDestroyed()) await contenido.insertCSS(cssDeRespaldo(fondo()));
  });
  ventana.on('enter-full-screen', marcar);
  ventana.on('leave-full-screen', marcar);
}
