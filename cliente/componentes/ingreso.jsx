// La pantalla de entrada: tu nombre y la clave del equipo. La clave se usa una vez y no se guarda.
import { useEffect, useRef } from 'preact/hooks';
import { estado } from '../estado.js';
import { enviarIngreso } from '../sesion.js';

export function Ingreso() {
  const { mensaje, ocupado, usuario } = estado.ingreso.value;
  const formulario = useRef(null);
  useEffect(() => { if (usuario) formulario.current.elements.usuario.value = usuario; }, [usuario]);

  const alEnviar = async (evento) => {
    evento.preventDefault();
    const f = evento.currentTarget;
    const datos = new FormData(f);
    const bien = await enviarIngreso({ usuario: datos.get('usuario'), clave: datos.get('clave'), recordar: datos.has('recordar') });
    if (bien) f.elements.clave.value = '';
  };

  return (
    <main id="ingreso" hidden={estado.dentro.value}>
      <form id="form-ingreso" ref={formulario} onSubmit={alEnviar}>
        <img src="icono.svg" alt="" width="56" height="56" />
        <h1>Colmena</h1>
        <p>Las notas del equipo, escritas entre todos.</p>
        <label>Tu nombre
          <input name="usuario" required maxlength="30" autocomplete="username" autocapitalize="off" />
        </label>
        <label>Clave del equipo
          <input name="clave" type="password" required maxlength="100" autocomplete="current-password" />
        </label>
        <label class="casilla"><input name="recordar" type="checkbox" defaultChecked /> Recordarme en esta PC</label>
        <button class="principal" disabled={ocupado}>Entrar</button>
        <p id="error-ingreso" role="alert">{mensaje}</p>
      </form>
    </main>
  );
}
