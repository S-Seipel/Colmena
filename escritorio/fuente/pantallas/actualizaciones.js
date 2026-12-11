const $ = (id) => document.getElementById(id);
const actualizacion = window.escritorio.actualizacion;

const OCUPADO = ['buscando', 'descargando', 'preparando', 'reiniciando'];

/** Lo que se le cuenta a la persona según en qué fase está la actualización. */
function describir(e) {
  const servidor = e.modo === 'servidor';
  switch (e.fase) {
    case 'buscando':
      return { titulo: 'Buscando…', detalle: '' };
    case 'al-dia':
      return { titulo: 'Tenés la última versión.', detalle: `Colmena ${e.actual}.` };
    case 'sin-publicaciones':
      return { titulo: 'Todavía no hay versiones publicadas.', detalle: 'Cuando salga una nueva, la vas a poder buscar desde acá.' };
    case 'nueva': {
      const titulo = `Hay una versión nueva: ${e.version}`;
      if (e.manual) {
        return { titulo, detalle: `${e.motivoManual} El botón Descargar abre el instalador en tu navegador.${e.mensaje ? `\n\n${e.mensaje}` : ''}` };
      }
      const quienes = servidor
        ? ' Tus compañeros se quedan sin conexión unos segundos.'
        : ' Esta app es solo la ventana: las notas las pone la computadora del equipo, así que podés seguir trabajando sin actualizar.';
      return { titulo, detalle: `Al tocar Actualizar, Colmena baja el instalador, se cierra, se actualiza y se abre sola. Tus notas y cuentas no se tocan.${quienes}` };
    }
    case 'descargando':
      return { titulo: `Bajando la versión ${e.version}… ${Math.floor(e.progreso * 100)} %`, detalle: 'No cierres Colmena hasta que termine.' };
    case 'preparando':
      return { titulo: `Preparando la versión ${e.version}…`, detalle: 'Ya casi.' };
    case 'reiniciando':
      return { titulo: 'Instalando…', detalle: 'Colmena se va a cerrar y se abre sola en unos segundos.' };
    case 'error':
      return e.paso === 'actualizar'
        ? { titulo: 'No pude actualizar.', detalle: `${e.mensaje}\n\nPodés reintentar o bajar el instalador a mano. No se cambió nada de lo que tenías instalado.` }
        : { titulo: 'No pude buscar versiones nuevas.', detalle: e.mensaje };
    default:
      return { titulo: 'Todavía no buscaste actualizaciones.', detalle: '' };
  }
}

function pintar(e) {
  const { titulo, detalle } = describir(e);
  $('version-actual').textContent = e.actual;
  $('estado-titulo').textContent = titulo;
  $('estado-detalle').textContent = detalle;
  $('estado-detalle').hidden = !detalle;
  $('estado-detalle').className = 'detalle-largo';

  const bajando = e.fase === 'descargando';
  $('progreso').hidden = !(bajando || e.fase === 'preparando' || e.fase === 'reiniciando');
  if (bajando) $('progreso').value = Math.floor(e.progreso * 100);
  else $('progreso').removeAttribute('value'); // sin valor, la barra queda "en curso"

  const puedeActualizar = e.fase === 'nueva' || (e.fase === 'error' && e.paso === 'actualizar');
  $('actualizar').hidden = !puedeActualizar;
  $('actualizar').textContent = e.fase === 'error' ? 'Reintentar' : e.manual ? 'Descargar' : 'Actualizar';
  $('manual').hidden = !(e.fase === 'error' && e.paso === 'actualizar') && !(e.fase === 'nueva' && !e.manual);
  $('manual').textContent = 'Descargar a mano';
  $('buscar').disabled = OCUPADO.includes(e.fase);
  $('actualizar').disabled = OCUPADO.includes(e.fase);
}

function mostrarError(respuesta) {
  $('error').textContent = respuesta?.error ?? '';
}

$('buscar').addEventListener('click', async () => mostrarError(await actualizacion.buscar()));
$('actualizar').addEventListener('click', async () => mostrarError(await actualizacion.actualizar()));
$('manual').addEventListener('click', async () => mostrarError(await actualizacion.descargaManual()));

actualizacion.alCambiar(pintar);
actualizacion.estado().then((respuesta) => {
  mostrarError(respuesta);
  if (respuesta.actualizacion) pintar(respuesta.actualizacion);
});
