#!/bin/sh
# Instala o actualiza Colmena en un servidor con Ubuntu 24.04.
#   sudo sh desplegar/instalar.sh notas.midominio.com
set -eu
cd "$(dirname "$0")/.."

[ "$(id -u)" = 0 ] || { echo "Corrélo con sudo."; exit 1; }
DOMINIO=${1:-$(sed -n 's/^DOMINIO=//p' .env 2>/dev/null || true)}
[ -n "$DOMINIO" ] || { echo "Uso: sudo sh desplegar/instalar.sh notas.midominio.com"; exit 1; }
case "$DOMINIO" in
  *[!a-zA-Z0-9.-]*) echo "Poné solo el dominio, sin https:// ni barras."; exit 1 ;;
esac

if ! docker compose version >/dev/null 2>&1; then
  apt-get update
  DEBIAN_FRONTEND=noninteractive apt-get install -y docker.io docker-compose-v2 docker-buildx
fi
systemctl enable --now docker # para que arranque solo al reiniciar el servidor

mkdir -p datos
chown -R 1000:1000 datos # el usuario sin privilegios del contenedor
chmod 700 datos
printf 'DOMINIO=%s\n' "$DOMINIO" > .env

docker compose up -d --build
docker compose ps

getent hosts "$DOMINIO" >/dev/null || echo "
Ojo: $DOMINIO todavía no apunta a ningún lado. Sin eso no hay certificado HTTPS."

echo "
Listo. En un minuto debería abrir en https://$DOMINIO
Creá las cuentas con:   sudo sh desplegar/usuario.sh agregar TuNombre
Si no abre, mirá:       sudo docker compose logs"
