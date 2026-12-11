// La máquina de estados de las actualizaciones: buscar, avisar, bajar, preparar y reiniciar.
// No sabe nada de Electron ni del sistema: todo lo que hace de verdad entra como parámetro.
//
// Fases: inactivo, buscando, al-dia, sin-publicaciones, nueva, descargando, preparando, reiniciando, error

const FASES_OCUPADAS = ['buscando', 'descargando', 'preparando', 'reiniciando'];

export function crearActualizador({ versionActual, buscarVersion, soporte, bajar, preparar, instalar, abrirManual }) {
  let estado = {
    fase: 'inactivo',
    actual: versionActual,
    version: null,
    progreso: 0, // de 0 a 1
    mensaje: '',
    manual: false, // true si Actualizar no puede instalar solo y lo que hace es abrir la descarga
    motivoManual: null,
    paso: null, // en qué paso falló, si falló
  };
  let archivo = null;
  let pagina = null;
  const oyentes = new Set();

  const cambiar = (cambios) => {
    estado = { ...estado, ...cambios };
    for (const oyente of oyentes) oyente(estado);
  };

  async function buscar() {
    if (FASES_OCUPADAS.includes(estado.fase)) return estado;
    cambiar({ fase: 'buscando', mensaje: '', paso: null, progreso: 0 });
    try {
      const resultado = await buscarVersion();
      if (resultado.estado === 'nueva') {
        archivo = resultado.archivo ?? null;
        pagina = resultado.pagina;
        const sistema = soporte();
        let motivoManual = null;
        if (!archivo) motivoManual = 'No encontré un instalador de esta versión para esta computadora.';
        else if (!archivo.sha256) motivoManual = 'GitHub no publicó cómo comprobar ese archivo, así que no lo instalo solo.';
        else if (!sistema.si) motivoManual = sistema.motivo;
        cambiar({ fase: 'nueva', version: resultado.version, manual: Boolean(motivoManual), motivoManual });
      } else if (resultado.estado === 'al-dia') {
        cambiar({ fase: 'al-dia', version: resultado.version });
      } else {
        cambiar({ fase: 'sin-publicaciones', version: null });
      }
    } catch (error) {
      cambiar({ fase: 'error', paso: 'buscar', mensaje: error.message || String(error) });
    }
    return estado;
  }

  async function actualizar() {
    if (estado.fase !== 'nueva' && !(estado.fase === 'error' && estado.paso === 'actualizar' && archivo)) return estado;
    if (estado.manual) {
      abrirManual(archivo?.url ?? pagina);
      cambiar({ mensaje: 'Abrí la descarga en tu navegador. Cuando termine, instalala vos.' });
      return estado;
    }
    let ultimoPorcentaje = -1;
    cambiar({ fase: 'descargando', progreso: 0, mensaje: '', paso: null });
    try {
      const bajado = await bajar(archivo, ({ recibido, total }) => {
        const progreso = total > 0 ? Math.min(recibido / total, 1) : 0;
        const porcentaje = Math.floor(progreso * 100);
        if (porcentaje !== ultimoPorcentaje) {
          ultimoPorcentaje = porcentaje;
          cambiar({ progreso });
        }
      });
      cambiar({ fase: 'preparando', progreso: 1 });
      const listo = await preparar(bajado.ruta, estado.version);
      cambiar({ fase: 'reiniciando' });
      await instalar(listo, estado.version);
    } catch (error) {
      cambiar({ fase: 'error', paso: 'actualizar', mensaje: error.message || String(error) });
    }
    return estado;
  }

  /** Para cuando la actualización automática falla: abre la descarga en el navegador. */
  function descargaManual() {
    abrirManual(archivo?.url ?? pagina);
  }

  return {
    estado: () => estado,
    alCambiar(oyente) {
      oyentes.add(oyente);
      return () => oyentes.delete(oyente);
    },
    buscar,
    actualizar,
    descargaManual,
  };
}
