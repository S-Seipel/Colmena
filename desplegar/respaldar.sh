#!/bin/sh
# Se corre en TU computadora: trae una copia de los datos del servidor.
#   sh desplegar/respaldar.sh root@IP-del-servidor
set -eu
SERVIDOR=${1:?Uso: sh respaldar.sh usuario@servidor [carpeta]}
DESTINO=${2:-$HOME/ColmenaRespaldos}
REMOTO=${COLMENA_REMOTO:-/opt/colmena}
umask 077
mkdir -p "$DESTINO"
ARCHIVO="$DESTINO/colmena-$(date +%Y-%m-%d_%H%M%S).tar.gz"

NUEVOS="$DESTINO/.adjuntos-nuevos"

terminar() {
  codigo=$?
  rm -f "$ARCHIVO.parcial"
  rm -rf "$NUEVOS"
  if [ "$codigo" != 0 ]; then
    echo "$(date): NO se pudo respaldar $SERVIDOR" >&2
    command -v osascript >/dev/null 2>&1 &&
      osascript -e 'display notification "No se pudo respaldar el servidor" with title "Colmena"' || true
  fi
  exit "$codigo"
}
trap terminar EXIT

en_servidor() {
  ssh -o BatchMode=yes -o ConnectTimeout=20 "$SERVIDOR" "S=; [ \"\$(id -u)\" = 0 ] || S='sudo -n'; $1"
}

# tar devuelve 1 si un archivo cambió mientras lo leía; eso no arruina la copia.
en_servidor "\$S tar -C '$REMOTO/datos' --exclude='*.tmp' --exclude=./respaldos --exclude=./adjuntos --exclude='./importado-*' -czf - . ; [ \$? -le 1 ]" \
  > "$ARCHIVO.parcial"

gzip -t "$ARCHIVO.parcial"
tar -tzf "$ARCHIVO.parcial" | grep 'boveda\.yjs' >/dev/null || { echo "La copia no trae las notas." >&2; exit 1; }
mv "$ARCHIVO.parcial" "$ARCHIVO"

# Los adjuntos no cambian nunca: se bajan solo los que faltan, y no se borran.
mkdir -p "$DESTINO/adjuntos" "$NUEVOS"
LISTA=$(en_servidor "\$S sh -c \"[ ! -d '$REMOTO/datos/adjuntos' ] || ls -1 '$REMOTO/datos/adjuntos'\"")
printf '%s\n' "$LISTA" |
  grep -E '^[a-f0-9]{12}-[a-z0-9-]{1,40}(\.[a-z0-9]{1,8})?$' |
  while read -r nombre; do [ -f "$DESTINO/adjuntos/$nombre" ] || echo "$nombre"; done > "$NUEVOS/.faltan" || true
if [ -s "$NUEVOS/.faltan" ]; then
  en_servidor "\$S tar -C '$REMOTO/datos/adjuntos' -cf - -T -" < "$NUEVOS/.faltan" > "$NUEVOS/.paquete"
  tar -C "$NUEVOS" -xf "$NUEVOS/.paquete"
  while read -r nombre; do mv "$NUEVOS/$nombre" "$DESTINO/adjuntos/$nombre"; done < "$NUEVOS/.faltan"
fi

ls -1 "$DESTINO"/colmena-*.tar.gz | sort -r | tail -n +31 | while read -r viejo; do rm -f "$viejo"; done
echo "$(date): respaldo guardado en $ARCHIVO"
