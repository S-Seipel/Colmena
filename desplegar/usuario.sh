#!/bin/sh
# Cuentas en el servidor:  sudo sh desplegar/usuario.sh agregar|quitar|lista [nombre]   o   clave-equipo [clave]
cd "$(dirname "$0")/.." || exit 1
exec docker compose exec -T colmena node servidor/usuarios.js "$@"
