// Piezas que usan varias pantallas.
import { useLayoutEffect, useRef } from 'preact/hooks';

const COLORES = ['#c2410c', '#0f766e', '#6d28d9', '#be185d', '#1d4ed8', '#4d7c0f', '#a16207', '#475569'];
export { COLORES };

const hash = (nombre) => {
  let suma = 0;
  for (const letra of nombre.toLowerCase()) suma = (suma * 31 + letra.codePointAt(0)) >>> 0;
  return suma;
};

// Un color por persona, el mismo que le toca entre quienes están conectados (salvo choques).
export const colorDeNombre = (nombre) => COLORES[hash(nombre) % COLORES.length];
export const candidatosDeColor = (nombre) => COLORES.map((_, i) => COLORES[(hash(nombre) + i) % COLORES.length]);

/** Cada persona es una celda (hexágono) de su color. `como` puede ser 'button'. */
export function Celda({ usuario, como: Etiqueta = 'span', ...props }) {
  const fondo = /^#[0-9a-f]{6}$/i.test(usuario.color) ? usuario.color : '#5e687a';
  return (
    <Etiqueta class="celda" title={usuario.name} style={{ background: fondo }} {...props}>
      {Array.from(usuario.name)[0]?.toUpperCase() ?? '?'}
    </Etiqueta>
  );
}

/** La celda de alguien por su nombre, con el color que le toca. */
export const CeldaDe = ({ nombre }) => <Celda usuario={{ name: nombre, color: colorDeNombre(nombre) }} />;

/**
 * Un <dialog> que se abre y se cierra con una señal (estado.abiertos.xxx).
 * El contenido solo existe mientras está abierto: así no calcula nada de más y cada vez empieza de cero.
 * `alCerrar(dialogo)` se llama al cerrarse, por si hay que leer algo de adentro (como returnValue).
 */
export function Dialogo({ abierto, alCerrar, children, ...props }) {
  const ref = useRef(null);
  // Antes que los efectos de lo que hay adentro, que pueden querer enfocar un campo.
  useLayoutEffect(() => {
    const dialogo = ref.current;
    if (abierto.value && !dialogo.open) dialogo.showModal();
    else if (!abierto.value && dialogo.open) dialogo.close();
  });
  return (
    <dialog ref={ref} onClose={(evento) => { alCerrar?.(evento.currentTarget); abierto.value = false; }} {...props}>
      {abierto.value ? children : null}
    </dialog>
  );
}

export const cerrar = (abierto) => () => { abierto.value = false; };

export const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

/** Cierra el <dialog> que contiene al botón (para los que no se manejan con una señal). */
export const cerrarElDeAdentro = (evento) => evento.currentTarget.closest('dialog').close();

/**
 * Un campo de texto o de fecha que muestra `valor` pero no le pisa lo que alguien está escribiendo:
 * mientras tiene el foco no se toca, y al soltarlo se avisa con `alCambiar` (como el evento "change").
 */
export function Campo({ valor, alCambiar, ...props }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const campo = ref.current;
    if (campo && document.activeElement !== campo && campo.value !== valor) campo.value = valor;
  });
  return <input ref={ref} defaultValue={valor} onChange={(e) => alCambiar(e.currentTarget.value)} {...props} />;
}
