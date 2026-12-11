// Lo único que las pantallas propias de Colmena pueden pedirle a la app.
// La web del servidor (la de las notas) NO recibe esto: se abre en otra ventana, sin precarga.
const { contextBridge, ipcRenderer } = require('electron');

const pedido = (canal) => (...argumentos) => ipcRenderer.invoke(canal, ...argumentos);

contextBridge.exposeInMainWorld('escritorio', {
  estado: pedido('estado'),
  elegirServidor: pedido('elegir-servidor'),
  crearPrimeraCuenta: pedido('crear-primera-cuenta'),
  entrar: pedido('entrar'),
  conectar: pedido('conectar'),
  agregar: pedido('agregar'),
  claveNueva: pedido('clave-nueva'),
  quitar: pedido('quitar'),
  copiar: pedido('copiar'),
  abrirCarpeta: pedido('abrir-carpeta'),
  cambiarDeModo: pedido('cambiar-de-modo'),
  buscarActualizacion: pedido('buscar-actualizacion'),
  actualizacion: {
    estado: pedido('actualizacion-estado'),
    buscar: pedido('actualizacion-buscar'),
    actualizar: pedido('actualizacion-actualizar'),
    descargaManual: pedido('actualizacion-descarga-manual'),
    // Avisa cada vez que cambia el estado (buscando, bajando, listo...). Devuelve la función para dejar de escuchar.
    alCambiar: (aviso) => {
      const oyente = (_evento, estado) => aviso(estado);
      ipcRenderer.on('actualizacion-cambio', oyente);
      return () => ipcRenderer.removeListener('actualizacion-cambio', oyente);
    },
  },
});
