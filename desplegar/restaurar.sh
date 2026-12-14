#!/bin/sh
# Se corre en el servidor:
#   sudo sh desplegar/restaurar.sh /tmp/colmena-FECHA.tar.gz [/tmp/adjuntos]
set -eu
ARCHIVO=${1:?Uso: sudo sh desplegar/restaurar.sh archivo.tar.gz [carpeta-de-adjuntos]}
ADJUNTOS=${2:-}
case "$ARCHIVO" in /*) ;; *) ARCHIVO="$PWD/$ARCHIVO" ;; esac
case "$ADJUNTOS" in "" | /*) ;; *) ADJUNTOS="$PWD/$ADJUNTOS" ;; esac
[ -z "$ADJUNTOS" ] || [ -d "$ADJUNTOS" ] || { echo "No existe la carpeta $ADJUNTOS"; exit 1; }
if [ -n "$ADJUNTOS" ] && [ -n "$(find "$ADJUNTOS/" -mindepth 1 -type d)" ]; then
  echo "Dentro de $ADJUNTOS hay otra carpeta (pasa al repetir el scp). Indicá la que tiene los archivos."
  exit 1
fi
cd "$(dirname "$0")/.."
gzip -t "$ARCHIVO"
tar -tzf "$ARCHIVO" | grep 'boveda\.yjs' >/dev/null || { echo "Ese archivo no es un respaldo de Colmena."; exit 1; }

docker compose stop colmena
# Lo que había no se borra: queda al costado.
ANTES=
if [ -d datos ]; then
  ANTES="datos.antes-$(date +%Y%m%d-%H%M%S)"
  mv datos "$ANTES"
fi
mkdir datos
tar -C datos -xzf "$ARCHIVO"

# Adjuntos: los que había en el servidor más los que traigas del respaldo.
mkdir -p datos/adjuntos
[ -z "$ANTES" ] || [ ! -d "$ANTES/adjuntos" ] || cp -R "$ANTES/adjuntos/." datos/adjuntos/
[ -z "$ADJUNTOS" ] || cp -R "$ADJUNTOS/." datos/adjuntos/

# Las notas vuelven atrás, las cuentas no: si no, volvería a entrar alguien que
# ya habías quitado o servirían claves viejas.
if [ -n "$ANTES" ] && [ -f "$ANTES/usuarios.json" ]; then
  cp "$ANTES/usuarios.json" datos/
  [ ! -f "$ANTES/secreto.txt" ] || cp "$ANTES/secreto.txt" datos/
  # La clave del equipo va con las cuentas: si no, entrarían con la clave del respaldo.
  rm -f datos/clave-equipo.json
  [ ! -f "$ANTES/clave-equipo.json" ] || cp "$ANTES/clave-equipo.json" datos/
  CUENTAS="Quedaron las cuentas que ya había en el servidor, no las del respaldo."
else
  rm -f datos/secreto.txt # así se cierran las sesiones viejas
  CUENTAS="Las cuentas son las del respaldo. Revisalas y quitá a quien ya no deba entrar:
  sudo sh desplegar/usuario.sh lista"
fi

chown -R 1000:1000 datos
chmod 700 datos
docker compose start colmena
echo "Restaurado. $CUENTAS"
