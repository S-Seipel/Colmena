// Lo que la app recuerda entre una vez y otra: el modo, la dirección y el tamaño de la ventana.
import fs from 'node:fs';
import path from 'node:path';

export function abrirConfiguracion(carpeta) {
  const archivo = path.join(carpeta, 'configuracion.json');
  let datos = {};
  try {
    const leido = JSON.parse(fs.readFileSync(archivo, 'utf8'));
    if (leido && typeof leido === 'object' && !Array.isArray(leido)) datos = leido;
  } catch {
    // Primera vez, o archivo roto: se empieza de cero.
  }

  const guardar = () => {
    fs.mkdirSync(carpeta, { recursive: true });
    const temporal = `${archivo}.tmp`;
    fs.writeFileSync(temporal, JSON.stringify(datos, null, 2));
    fs.renameSync(temporal, archivo);
  };

  return {
    modo: () => (datos.modo === 'servidor' || datos.modo === 'cliente' ? datos.modo : null),
    direccion: () => (typeof datos.direccion === 'string' ? datos.direccion : null),
    puerto: () => (Number.isInteger(datos.puerto) && datos.puerto > 1023 && datos.puerto < 65536 ? datos.puerto : 3000),
    ventana: () => (datos.ventana && typeof datos.ventana === 'object' ? datos.ventana : null),
    /** Si la app busca sola versiones nuevas. Se puede apagar desde el menú Ayuda. */
    avisarActualizaciones: () => datos.avisarActualizaciones !== false,
    /** La última versión de la que ya se avisó, para no insistir. */
    versionAvisada: () => (typeof datos.versionAvisada === 'string' ? datos.versionAvisada : null),
    /** Si la app se cerró para actualizarse: de qué versión a cuál. Al volver a abrir se comprueba y se borra. */
    actualizando: () => {
      const dato = datos.actualizando;
      return dato && typeof dato.desde === 'string' && typeof dato.hacia === 'string' ? { desde: dato.desde, hacia: dato.hacia } : null;
    },
    cambiar(cambios) {
      datos = { ...datos, ...cambios };
      guardar();
    },
    /** Vuelve a la pantalla de inicio. El tamaño de la ventana y el puerto se conservan. */
    olvidarModo() {
      delete datos.modo;
      delete datos.direccion;
      guardar();
    },
  };
}
