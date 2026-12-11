// Colmena de escritorio: una ventana que muestra la app, con dos modos.
//   servidor: esta computadora lleva el servidor adentro y guarda las notas
//   cliente:  se conecta al servidor de otra computadora
import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeTheme, net, screen, session, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buscarActualizacion, esDescargaDe, repositorioDe } from './actualizaciones.js';
import { abrirConfiguracion } from './configuracion.js';
import { comprobarServidor, direccionesDeRed, normalizarDireccion } from './direcciones.js';
import { crearServidorInterno } from './servidor.js';

app.setName('Colmena');

const RAIZ = app.getAppPath();
const PANTALLAS = path.join(RAIZ, 'pantallas');
const ICONO = path.join(RAIZ, 'icono.png');
const MAC = process.platform === 'darwin';
const CARPETA_DATOS = path.join(app.getPath('userData'), 'datos');

let config;
let servidor;
let cuentas = null;
let ventanaApp = null;
let ventanaInicio = null;
let ventanaPanel = null;
let direccionApp = null;
let cierreConfirmado = false;
let cerrando = false;
let mostrandoFalla = false;

const fondo = () => (nativeTheme.shouldUseDarkColors ? '#21121f' : '#f4f0e8');
const vivo = (ventana) => Boolean(ventana) && !ventana.isDestroyed();

// ---------------------------------------------------------------- seguridad de las ventanas

function abrirAfuera(url) {
  try {
    const destino = new URL(url);
    if (destino.protocol === 'http:' || destino.protocol === 'https:') shell.openExternal(destino.href);
  } catch {
    // dirección inválida: no se abre nada
  }
}

/** Una ventana solo puede quedarse en su propio sitio; lo demás se abre en el navegador. */
function encerrar(contenido, esPropia) {
  const controlar = (evento, url) => {
    if (!esPropia(url)) {
      evento.preventDefault();
      abrirAfuera(url);
    }
  };
  contenido.setWindowOpenHandler(({ url }) => {
    abrirAfuera(url);
    return { action: 'deny' };
  });
  contenido.on('will-navigate', controlar);
  contenido.on('will-redirect', controlar);
  contenido.on('will-attach-webview', (evento) => evento.preventDefault());
}

const origenDe = (url) => {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
};

// ---------------------------------------------------------------- ventanas

function ventanaLocal({ archivo, consulta, ancho, alto, titulo }) {
  const ventana = new BrowserWindow({
    width: ancho,
    height: alto,
    minWidth: 420,
    minHeight: 420,
    title: titulo,
    icon: ICONO,
    show: false,
    backgroundColor: fondo(),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(RAIZ, 'precarga.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });
  ventana.setMenuBarVisibility(false);
  encerrar(ventana.webContents, (url) => url.startsWith(pathToFileURL(PANTALLAS).href));
  ventana.once('ready-to-show', () => ventana.show());
  ventana.loadFile(path.join(PANTALLAS, archivo), { query: consulta });
  return ventana;
}

function mostrarInicio(paso) {
  if (vivo(ventanaInicio)) {
    ventanaInicio.focus();
    return;
  }
  ventanaInicio = ventanaLocal({ archivo: 'inicio.html', consulta: paso ? { paso } : {}, ancho: 560, alto: 640, titulo: 'Colmena' });
  ventanaInicio.on('closed', () => {
    ventanaInicio = null;
    // Si cerró la bienvenida sin elegir nada y no hay otra ventana, no queda nada que hacer.
    if (!vivo(ventanaApp) && !MAC && !cerrando) app.quit();
  });
}

function mostrarPanel() {
  if (vivo(ventanaPanel)) {
    ventanaPanel.focus();
    return;
  }
  ventanaPanel = ventanaLocal({ archivo: 'panel.html', ancho: 640, alto: 720, titulo: 'Equipo y conexión' });
  ventanaPanel.on('closed', () => {
    ventanaPanel = null;
  });
}

function medidasGuardadas() {
  const base = { width: 1280, height: 800 };
  const guardado = config.ventana();
  if (!guardado) return base;
  const { x, y, width, height } = guardado;
  if (![width, height].every((n) => Number.isInteger(n) && n >= 600 && n <= 10000)) return base;
  if (Number.isInteger(x) && Number.isInteger(y)) {
    const { workArea } = screen.getDisplayMatching({ x, y, width, height });
    const seVe =
      x < workArea.x + workArea.width - 100 &&
      x + width > workArea.x + 100 &&
      y >= workArea.y - 10 &&
      y < workArea.y + workArea.height - 100;
    if (seVe) return { x, y, width, height };
  }
  return { width, height };
}

function abrirApp(direccion) {
  direccionApp = direccion;
  if (vivo(ventanaApp)) {
    ventanaApp.loadURL(direccion);
    ventanaApp.focus();
    if (vivo(ventanaInicio)) ventanaInicio.close();
    return;
  }

  ventanaApp = new BrowserWindow({
    ...medidasGuardadas(),
    minWidth: 720,
    minHeight: 480,
    title: 'Colmena',
    icon: ICONO,
    show: false,
    backgroundColor: fondo(),
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  const ventana = ventanaApp;
  if (config.ventana()?.maximizada) ventana.maximize();
  encerrar(ventana.webContents, (url) => origenDe(url) === origenDe(direccionApp));

  ventana.once('ready-to-show', () => ventana.show());
  ventana.webContents.on('page-title-updated', (evento) => evento.preventDefault()); // el título siempre es "Colmena"
  ventana.webContents.on('did-fail-load', (_evento, codigo, _descripcion, url, esPrincipal) => {
    if (esPrincipal && codigo !== -3 && url.startsWith(direccionApp)) avisarFalla();
  });
  ventana.on('close', (evento) => {
    if (!confirmarCierre()) {
      evento.preventDefault();
      return;
    }
    if (!ventana.isMinimized() && !ventana.isFullScreen()) {
      config.cambiar({ ventana: { ...ventana.getNormalBounds(), maximizada: ventana.isMaximized() } });
    }
  });
  ventana.on('closed', () => {
    if (ventanaApp === ventana) ventanaApp = null;
  });
  ventana.loadURL(direccion);
  if (vivo(ventanaInicio)) ventanaInicio.close(); // recién ahora: así la app nunca se queda sin ventanas
}

/** En modo servidor, cerrar la app deja sin conexión a los compañeros: se pregunta una vez. */
function confirmarCierre() {
  if (cierreConfirmado || cerrando || config.modo() !== 'servidor' || !servidor.corriendo) return true;
  if (MAC && !app.isQuitting) return true; // en Mac, cerrar la ventana no cierra la app
  const respuesta = dialog.showMessageBoxSync(vivo(ventanaApp) ? ventanaApp : undefined, {
    type: 'question',
    buttons: ['Seguir trabajando', 'Cerrar Colmena'],
    defaultId: 0,
    cancelId: 0,
    title: 'Cerrar Colmena',
    message: '¿Cerrar Colmena?',
    detail: 'Esta computadora es el servidor del equipo. Si la cerrás, tus compañeros se quedan sin conexión hasta que la vuelvas a abrir. Lo que ya escribieron queda guardado.',
  });
  if (respuesta === 1) cierreConfirmado = true;
  return respuesta === 1;
}

async function avisarFalla() {
  if (mostrandoFalla) return;
  mostrandoFalla = true;
  try {
    const servidorPropio = config.modo() === 'servidor';
    const botones = servidorPropio ? ['Reintentar', 'Salir'] : ['Reintentar', 'Cambiar de servidor…', 'Salir'];
    const { response } = await dialog.showMessageBox(vivo(ventanaApp) ? ventanaApp : undefined, {
      type: 'warning',
      buttons: botones,
      defaultId: 0,
      cancelId: botones.length - 1,
      title: 'Sin conexión',
      message: servidorPropio ? 'El servidor de esta computadora no responde.' : `No pude conectarme a ${direccionApp}.`,
      detail: servidorPropio
        ? 'Probá reintentar. Si sigue igual, cerrá Colmena y volvé a abrirla.'
        : 'Revisá que la computadora del equipo tenga Colmena abierta y que estén en la misma red.',
    });
    if (botones[response] === 'Reintentar') ventanaApp?.loadURL(direccionApp);
    else if (botones[response] === 'Cambiar de servidor…') await cambiarDeModo();
    else {
      cierreConfirmado = true;
      app.quit();
    }
  } finally {
    mostrandoFalla = false;
  }
}

// ---------------------------------------------------------------- servidor propio

async function arrancarServidorPropio() {
  const puerto = await servidor.iniciar(config.puerto());
  if (puerto !== config.puerto()) config.cambiar({ puerto });
  if (!cuentas) {
    // Se abre recién ahora: el servidor ya creó su clave secreta.
    const { abrirCuentas } = await import(pathToFileURL(path.join(RAIZ, 'servidor', 'cuentas.js')).href);
    cuentas = abrirCuentas(CARPETA_DATOS);
  }
  return puerto;
}

const direccionPropia = () => `http://localhost:${servidor.puerto}`;

async function arrancar() {
  const modo = config.modo();
  if (modo === 'servidor') {
    try {
      await arrancarServidorPropio();
    } catch (error) {
      const { response } = await dialog.showMessageBox({
        type: 'error',
        buttons: ['Reintentar', 'Cambiar de modo', 'Salir'],
        defaultId: 0,
        cancelId: 2,
        title: 'Colmena',
        message: 'No pude iniciar el servidor de esta computadora.',
        detail: String(error.message).slice(0, 1200),
      });
      if (response === 0) return arrancar();
      if (response === 1) {
        config.olvidarModo();
        armarMenu();
        return mostrarInicio();
      }
      cierreConfirmado = true;
      return app.quit();
    }
    if (cuentas.lista().length === 0) return mostrarInicio('cuenta');
    return abrirApp(direccionPropia());
  }
  if (modo === 'cliente' && config.direccion()) return abrirApp(config.direccion());
  return mostrarInicio();
}

async function cambiarDeModo() {
  const { response } = await dialog.showMessageBox(vivo(ventanaApp) ? ventanaApp : undefined, {
    type: 'question',
    buttons: ['Cancelar', 'Cambiar'],
    defaultId: 0,
    cancelId: 0,
    title: 'Cambiar de modo',
    message: '¿Volver a la pantalla de inicio?',
    detail:
      config.modo() === 'servidor'
        ? 'El servidor de esta computadora se apaga. Las notas que guardó siguen acá y las vas a encontrar al volver a elegir "Armar el espacio de mi equipo".'
        : 'Vas a poder elegir otro servidor, o armar uno en esta computadora.',
  });
  if (response !== 1) return { cancelado: true };
  cierreConfirmado = true;
  await servidor.parar();
  config.olvidarModo();
  armarMenu();
  mostrarInicio();
  for (const ventana of [ventanaApp, ventanaPanel]) if (vivo(ventana)) ventana.close();
  cierreConfirmado = false;
  return {};
}

// ---------------------------------------------------------------- actualizaciones

// El repositorio sale del package.json de la app. Sin él no hay dónde buscar y la función se apaga sola.
const REPOSITORIO = (() => {
  try {
    return repositorioDe(JSON.parse(fs.readFileSync(path.join(RAIZ, 'package.json'), 'utf8')));
  } catch {
    return null;
  }
})();

// Estos valores solo se pueden cambiar en una copia sin empaquetar, para poder probar contra un GitHub falso.
const paraPruebas = (variable, normal) => (!app.isPackaged && process.env[variable]) || normal;

let buscandoActualizacion = false;

function detalleDeInstalacion(modo) {
  const instalar = MAC
    ? 'Cerrá Colmena, abrí el archivo que se baja y arrastrá Colmena a Aplicaciones, reemplazando la anterior. Si el Mac muestra el aviso de seguridad, es el mismo de la primera vez: Ajustes del Sistema › Privacidad y seguridad › Abrir igualmente.'
    : process.platform === 'win32'
      ? 'Cerrá Colmena y ejecutá el instalador que se baja. Si Windows muestra el aviso azul, tocá Más información › Ejecutar de todas formas.'
      : 'Bajá la versión nueva e instalala encima de la anterior.';
  const quienes =
    modo === 'servidor'
      ? 'Tus notas y cuentas no se tocan. Cuando la instales, tus compañeros reciben la versión nueva sin instalar nada; mientras Colmena esté cerrada se quedan sin conexión.'
      : 'Esta app es solo la ventana: las notas las pone la computadora del equipo, así que podés seguir trabajando sin actualizar.';
  return `${instalar}\n\n${quienes}`;
}

/** Busca una versión nueva. Con manual=false (la búsqueda automática) no molesta salvo que haya algo para avisar. */
async function buscarActualizaciones({ manual }) {
  if (buscandoActualizacion) return;
  const padre = BrowserWindow.getFocusedWindow() ?? [ventanaApp, ventanaPanel, ventanaInicio].find(vivo);
  if (!manual && !vivo(ventanaApp)) return;
  const mostrar = (opciones) => dialog.showMessageBox(...(padre ? [padre] : []), { title: 'Colmena', ...opciones });
  buscandoActualizacion = true;
  try {
    if (!REPOSITORIO) {
      if (manual) await mostrar({ type: 'info', message: 'No sé dónde buscar versiones nuevas en esta copia de Colmena.', buttons: ['Aceptar'] });
      return;
    }
    let resultado;
    try {
      resultado = await buscarActualizacion({
        repo: REPOSITORIO,
        versionActual: app.getVersion(),
        plataforma: process.platform,
        arquitectura: app.runningUnderARM64Translation ? 'arm64' : process.arch,
        buscar: net.fetch.bind(net),
        base: paraPruebas('COLMENA_API_ACTUALIZACIONES', 'https://api.github.com'),
      });
    } catch (error) {
      if (manual) await mostrar({ type: 'warning', message: 'No pude buscar versiones nuevas.', detail: error.message, buttons: ['Aceptar'] });
      return;
    }

    if (resultado.estado === 'nueva') {
      if (!manual && config.versionAvisada() === resultado.version) return; // ya se avisó de esta
      config.cambiar({ versionAvisada: resultado.version });
      const destino = resultado.descarga ?? resultado.pagina;
      const { response } = await mostrar({
        type: 'info',
        message: `Hay una versión nueva de Colmena: ${resultado.version}`,
        detail: `Tenés la ${app.getVersion()}.\n\n${detalleDeInstalacion(config.modo())}`,
        buttons: ['Más tarde', resultado.descarga ? 'Descargar' : 'Abrir la página de descargas'],
        defaultId: 1,
        cancelId: 0,
      });
      if (response === 1 && esDescargaDe(destino, REPOSITORIO)) shell.openExternal(destino);
    } else if (manual && resultado.estado === 'al-dia') {
      await mostrar({ type: 'info', message: 'Tenés la última versión.', detail: `Colmena ${app.getVersion()}.`, buttons: ['Aceptar'] });
    } else if (manual) {
      await mostrar({ type: 'info', message: 'Todavía no hay versiones publicadas.', detail: 'Cuando salga una nueva, la podés buscar desde acá.', buttons: ['Aceptar'] });
    }
  } finally {
    buscandoActualizacion = false;
  }
}

/** Solo la computadora que hace de servidor busca sola: es la que tiene que instalar cada versión. */
function programarBusquedas() {
  const revisar = () => {
    if (config.modo() === 'servidor' && config.avisarActualizaciones()) buscarActualizaciones({ manual: false });
  };
  setTimeout(revisar, Number(paraPruebas('COLMENA_DEMORA_ACTUALIZACION', 20000))).unref();
  setInterval(revisar, 12 * 60 * 60 * 1000).unref();
}

// ---------------------------------------------------------------- lo que pueden pedir las pantallas propias

const sinPersonas = () => {
  if (!cuentas) throw new Error('El servidor todavía no está listo.');
  return cuentas;
};
const texto = (valor) => String(valor ?? '').slice(0, 100);

function deConfianza(evento) {
  const locales = [ventanaInicio, ventanaPanel].filter(vivo);
  return locales.some((v) => v.webContents.id === evento.sender.id) && evento.senderFrame === evento.sender.mainFrame;
}

function ofrecer(canal, funcion) {
  ipcMain.handle(canal, async (evento, ...argumentos) => {
    if (!deConfianza(evento)) return { error: 'No permitido.' };
    try {
      return { ok: true, ...(await funcion(...argumentos)) };
    } catch (error) {
      return { error: error.message || String(error) };
    }
  });
}

function estado() {
  const modo = config.modo();
  const propio = modo === 'servidor' && servidor.corriendo;
  return {
    modo,
    version: app.getVersion(),
    plataforma: process.platform,
    direccion: config.direccion(),
    puerto: propio ? servidor.puerto : null,
    direcciones: propio ? direccionesDeRed(servidor.puerto) : [],
    personas: propio && cuentas ? cuentas.lista() : [],
    carpetaDatos: CARPETA_DATOS,
  };
}

function prepararPedidos() {
  ofrecer('estado', async () => estado());

  ofrecer('elegir-servidor', async () => {
    config.cambiar({ modo: 'servidor' });
    armarMenu();
    try {
      await arrancarServidorPropio();
    } catch (error) {
      config.olvidarModo();
      armarMenu();
      throw error;
    }
    return { hayCuentas: cuentas.lista().length > 0 };
  });

  ofrecer('crear-primera-cuenta', async (nombre) => {
    const personas = sinPersonas();
    if (personas.lista().length > 0) throw new Error('Ya hay cuentas creadas.');
    return personas.agregar(texto(nombre));
  });

  ofrecer('entrar', async () => {
    if (!servidor.corriendo) throw new Error('El servidor no está andando.');
    abrirApp(direccionPropia());
    return {};
  });

  ofrecer('conectar', async (escrito) => {
    const direccion = await comprobarServidor(normalizarDireccion(escrito), net.fetch.bind(net));
    config.cambiar({ modo: 'cliente', direccion });
    armarMenu();
    abrirApp(direccion);
    return {};
  });

  ofrecer('agregar', async (nombre) => sinPersonas().agregar(texto(nombre)));
  ofrecer('clave-nueva', async (nombre) => sinPersonas().nuevaClave(texto(nombre)));

  ofrecer('quitar', async (nombre) => {
    const personas = sinPersonas();
    const quien = texto(nombre);
    const unica = personas.lista().length === 1;
    const { response } = await dialog.showMessageBox(vivo(ventanaPanel) ? ventanaPanel : undefined, {
      type: 'warning',
      buttons: ['Cancelar', 'Quitar acceso'],
      defaultId: 0,
      cancelId: 0,
      title: 'Quitar acceso',
      message: `¿Quitarle el acceso a ${quien}?`,
      detail: unica
        ? 'Es la única cuenta: si la quitás, nadie va a poder entrar hasta que crees otra desde este panel.'
        : 'Deja de poder entrar en ese momento. Lo que escribió queda en las notas.',
    });
    if (response !== 1) return { cancelado: true };
    personas.quitar(quien);
    return {};
  });

  ofrecer('copiar', async (valor) => {
    clipboard.writeText(String(valor ?? '').slice(0, 500));
    return {};
  });

  ofrecer('abrir-carpeta', async () => {
    const problema = await shell.openPath(CARPETA_DATOS);
    if (problema) throw new Error(problema);
    return {};
  });

  ofrecer('cambiar-de-modo', async () => cambiarDeModo());

  ofrecer('buscar-actualizacion', async () => {
    await buscarActualizaciones({ manual: true });
    return {};
  });
}

// ---------------------------------------------------------------- menú

function armarMenu() {
  const cliente = () => config.modo() === 'cliente';
  const plantilla = [
    ...(MAC ? [{ role: 'appMenu' }] : []),
    {
      label: 'Archivo',
      submenu: [
        { label: 'Equipo y conexión…', accelerator: 'CmdOrCtrl+,', click: mostrarPanel },
        { label: 'Abrir carpeta de datos', click: () => shell.openPath(CARPETA_DATOS), enabled: !cliente() },
        { type: 'separator' },
        { label: 'Cambiar de modo o de servidor…', click: () => cambiarDeModo() },
        { type: 'separator' },
        MAC ? { role: 'close' } : { role: 'quit', label: 'Salir' },
      ],
    },
    { role: 'editMenu' },
    {
      label: 'Ver',
      submenu: [
        { label: 'Atrás', accelerator: MAC ? 'Cmd+[' : 'Alt+Left', click: () => ventanaApp?.webContents.navigationHistory.goBack() },
        { label: 'Adelante', accelerator: MAC ? 'Cmd+]' : 'Alt+Right', click: () => ventanaApp?.webContents.navigationHistory.goForward() },
        { type: 'separator' },
        { role: 'reload' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    { role: 'windowMenu' },
    {
      label: 'Ayuda',
      role: 'help',
      submenu: [
        { label: 'Buscar actualizaciones…', click: () => buscarActualizaciones({ manual: true }) },
        {
          label: 'Avisar cuando haya una versión nueva',
          type: 'checkbox',
          checked: config.avisarActualizaciones(),
          visible: !cliente(), // solo el servidor busca solo
          click: (item) => config.cambiar({ avisarActualizaciones: item.checked }),
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(plantilla));
}

// ---------------------------------------------------------------- arranque

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const ventana = [ventanaApp, ventanaInicio].find(vivo);
    if (ventana) {
      if (ventana.isMinimized()) ventana.restore();
      ventana.focus();
    }
  });

  app.on('before-quit', (evento) => {
    app.isQuitting = true;
    if (cerrando) return;
    evento.preventDefault();
    if (!confirmarCierre()) {
      app.isQuitting = false;
      if (![ventanaApp, ventanaInicio].some(vivo)) arrancar();
      return;
    }
    cerrando = true;
    servidor.parar().finally(() => app.quit());
  });

  app.on('window-all-closed', () => {
    if (!MAC) app.quit();
  });

  app.on('activate', () => {
    if (MAC && ![ventanaApp, ventanaInicio].some(vivo)) arrancar();
  });

  // Ojo: no usar "await app.whenReady()" acá arriba. En un módulo ESM deja la app colgada sin ventana.
  app.whenReady().then(async () => {
    // Nada de permisos (cámara, ubicación, notificaciones...): Colmena no los usa.
    session.defaultSession.setPermissionRequestHandler((_contenido, _permiso, responder) => responder(false));
    session.defaultSession.setPermissionCheckHandler(() => false);

    config = abrirConfiguracion(app.getPath('userData'));
    servidor = crearServidorInterno({
      raiz: RAIZ,
      datos: CARPETA_DATOS,
      alCaer: (ultimas) => {
        if (cerrando) return;
        dialog
          .showMessageBox({
            type: 'error',
            buttons: ['Cerrar Colmena'],
            title: 'Colmena',
            message: 'El servidor de esta computadora se detuvo.',
            detail: `Abrí Colmena de nuevo para volver a encenderlo.\n\n${String(ultimas).slice(-800)}`,
          })
          .then(() => {
            cierreConfirmado = true;
            app.quit();
          });
      },
    });
    prepararPedidos();
    armarMenu();
    await arrancar();
    programarBusquedas();
  }).catch((error) => {
    dialog.showErrorBox('Colmena no pudo iniciar', String(error?.stack || error).slice(0, 1500));
    app.exit(1);
  });
}
