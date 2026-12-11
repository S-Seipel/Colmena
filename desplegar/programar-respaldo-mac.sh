#!/bin/sh
# Se corre en tu Mac: deja un respaldo diario programado (13:00, o al despertar).
#   sh desplegar/programar-respaldo-mac.sh root@IP-del-servidor
set -eu
SERVIDOR=${1:?Uso: sh programar-respaldo-mac.sh usuario@servidor}
case "$SERVIDOR" in
  -* | *[!a-zA-Z0-9@._-]*) echo "Escribilo como usuario@servidor."; exit 1 ;;
esac
DESTINO="$HOME/ColmenaRespaldos"
AGENTE="$HOME/Library/LaunchAgents/org.colmena.respaldo.plist"
mkdir -p "$DESTINO" "$HOME/Library/LaunchAgents"
# Se copia el script porque las tareas programadas no pueden leer Descargas.
cp "$(dirname "$0")/respaldar.sh" "$DESTINO/respaldar.sh"

echo "Hago un primer respaldo para comprobar que la conexión funciona..."
sh "$DESTINO/respaldar.sh" "$SERVIDOR"

cat > "$AGENTE" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>org.colmena.respaldo</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/sh</string>
    <string>$DESTINO/respaldar.sh</string>
    <string>$SERVIDOR</string>
  </array>
  <key>StartCalendarInterval</key>
  <dict><key>Hour</key><integer>13</integer><key>Minute</key><integer>0</integer></dict>
  <key>StandardOutPath</key><string>$DESTINO/respaldo.log</string>
  <key>StandardErrorPath</key><string>$DESTINO/respaldo.log</string>
</dict>
</plist>
PLIST

launchctl bootout "gui/$(id -u)" "$AGENTE" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$AGENTE"
echo "Programado. Las copias quedan en $DESTINO"
