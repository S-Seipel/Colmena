#!/bin/sh
# Cuentas en el servidor:  sudo sh desplegar/usuario.sh agregar|clave|quitar|lista [nombre]
cd "$(dirname "$0")/.." || exit 1
exec docker compose exec -T colmena node servidor/usuarios.js "$@"
