const $ = (id) => document.getElementById(id);
const pasos = ['elegir', 'cliente', 'cargando', 'cuenta', 'clave'];

function mostrar(paso) {
  for (const nombre of pasos) $(nombre).hidden = nombre !== paso;
  $(paso).querySelector('[data-foco]')?.focus();
}

async function ocupado(boton, tarea) {
  boton.disabled = true;
  try {
    return await tarea();
  } finally {
    boton.disabled = false;
  }
}

$('usar-servidor').addEventListener('click', async () => {
  $('error-elegir').textContent = '';
  mostrar('cargando');
  const respuesta = await window.escritorio.elegirServidor();
  if (respuesta.error) {
    mostrar('elegir');
    $('error-elegir').textContent = respuesta.error;
  } else if (respuesta.hayCuentas) {
    await window.escritorio.entrar();
  } else {
    mostrar('cuenta');
  }
});

$('usar-cliente').addEventListener('click', () => mostrar('cliente'));
for (const volver of document.querySelectorAll('[data-volver]')) volver.addEventListener('click', () => mostrar('elegir'));

$('form-cliente').addEventListener('submit', async (evento) => {
  evento.preventDefault();
  $('error-cliente').textContent = '';
  await ocupado($('conectar'), async () => {
    $('conectar').textContent = 'Conectando…';
    const respuesta = await window.escritorio.conectar($('direccion').value);
    $('conectar').textContent = 'Conectarme';
    if (respuesta.error) $('error-cliente').textContent = respuesta.error;
  });
});

$('form-cuenta').addEventListener('submit', async (evento) => {
  evento.preventDefault();
  $('error-cuenta').textContent = '';
  const respuesta = await window.escritorio.crearPrimeraCuenta($('nombre').value);
  if (respuesta.error) {
    $('error-cuenta').textContent = respuesta.error;
    return;
  }
  $('saludo').textContent = `Listo, ${respuesta.nombre}`;
  $('clave-creada').textContent = respuesta.clave;
  mostrar('clave');
});

$('copiar-clave').addEventListener('click', async () => {
  await window.escritorio.copiar($('clave-creada').textContent);
  $('copiada').textContent = 'Clave copiada.';
});

$('abrir-colmena').addEventListener('click', async () => {
  const respuesta = await window.escritorio.entrar();
  if (respuesta.error) $('copiada').textContent = respuesta.error;
});

(async () => {
  const { plataforma } = await window.escritorio.estado();
  $('aviso-windows').hidden = plataforma !== 'win32';
  $('aviso-mac').hidden = plataforma !== 'darwin';
  mostrar(new URLSearchParams(location.search).get('paso') === 'cuenta' ? 'cuenta' : 'elegir');
})();
