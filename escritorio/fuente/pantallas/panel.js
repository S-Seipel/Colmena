const $ = (id) => document.getElementById(id);

function elemento(etiqueta, propiedades = {}, ...hijos) {
  const nodo = Object.assign(document.createElement(etiqueta), propiedades);
  nodo.append(...hijos);
  return nodo;
}

const boton = (texto, alHacerClic, clase = 'secundario') => elemento('button', { type: 'button', className: clase, textContent: texto, onclick: alHacerClic });

async function copiar(valor, aviso) {
  await window.escritorio.copiar(valor);
  $('copiada').textContent = aviso;
}

function mostrarResultado({ clave }) {
  $('resultado-usuario').textContent = 'Nueva clave del equipo';
  $('resultado-clave').textContent = clave;
  $('resultado').hidden = false;
  $('copiada').textContent = '';
}

async function dibujar() {
  const estado = await window.escritorio.estado();
  $('version').textContent = `Colmena ${estado.version}`;
  $('servidor').hidden = estado.modo !== 'servidor';
  $('cliente').hidden = estado.modo !== 'cliente';
  if (estado.modo === 'cliente') {
    $('direccion').textContent = estado.direccion ?? '';
    return;
  }
  if (estado.modo !== 'servidor') return;

  $('sin-red').hidden = estado.direcciones.length > 0;
  $('direcciones').replaceChildren(
    ...estado.direcciones.map((direccion) =>
      elemento('li', { className: 'fila' }, elemento('code', { textContent: direccion }), boton('Copiar', () => copiar(direccion, 'Dirección copiada.'))),
    ),
  );
  $('personas').replaceChildren(
    ...estado.personas.map((nombre) =>
      elemento(
        'li',
        { className: 'fila' },
        elemento('span', { textContent: nombre }),
        boton('Quitar', async () => {
          $('error-personas').textContent = '';
          const respuesta = await window.escritorio.quitar(nombre);
          if (respuesta.error) $('error-personas').textContent = respuesta.error;
          dibujar();
        }),
      ),
    ),
  );
  $('carpeta').textContent = estado.carpetaDatos;
}

async function pedir(promesa) {
  $('error-personas').textContent = '';
  const respuesta = await promesa;
  if (respuesta.error) $('error-personas').textContent = respuesta.error;
  else if (respuesta.clave) mostrarResultado(respuesta);
  dibujar();
}

$('form-alta').addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const nombre = $('nuevo').value;
  if (!nombre.trim()) return;
  await pedir(window.escritorio.agregar(nombre));
  $('nuevo').value = '';
});
$('cambiar-clave').addEventListener('click', () => pedir(window.escritorio.claveNueva()));
$('copiar-resultado').addEventListener('click', () => copiar($('resultado-clave').textContent, 'Clave copiada.'));
$('abrir-carpeta').addEventListener('click', async () => {
  const respuesta = await window.escritorio.abrirCarpeta();
  if (respuesta.error) $('error-personas').textContent = respuesta.error;
});
$('cambiar').addEventListener('click', () => window.escritorio.cambiarDeModo());
$('buscar-actualizacion').addEventListener('click', async (evento) => {
  const boton = evento.currentTarget;
  boton.disabled = true;
  try {
    await window.escritorio.buscarActualizacion();
  } finally {
    boton.disabled = false;
  }
});

dibujar();
