// Punto de entrada: dibuja la app y arranca la sesión.
import { h, render } from 'preact';
import { Raiz } from './componentes/raiz.jsx';
import { iniciar } from './sesion.js';

render(h(Raiz), document.getElementById('raiz'));
iniciar();
