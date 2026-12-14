# Colmena

Notas en Markdown para equipos, escritas entre todos al mismo tiempo. Como Obsidian, pero multiplayer, liviana y alojada por ustedes. Código abierto (MIT).

- Edición simultánea con los cursores de los demás
- Carpetas, `[[enlaces]]` con autocompletado, "notas que enlazan a esta" y vista de grafo
- Imágenes y archivos: pegalos, arrastralos o usá "Adjuntar"
- Historial de cada nota, para volver a una versión anterior
- Tareas con estado, responsable y fecha, y un tablero por estado donde se arrastran
- Casillas de tareas, búsqueda, papelera, modo claro y oscuro
- Un nombre por persona y una clave del equipo, la misma para todos
- Se instala como app y admite plugins
- App de escritorio para Mac y Windows, con el servidor adentro: no hace falta instalar Node
- Si se corta la conexión con la app abierta, seguís escribiendo y después se sincroniza
- Las notas quedan además como archivos `.md` comunes

## Probarla en tu computadora

Hace falta [Node.js](https://nodejs.org) 22 o más nuevo, solo en la computadora que hace de servidor.

| Sistema | Cómo |
| --- | --- |
| Windows | Doble clic en `iniciar.bat` |
| Mac / Linux | `sh iniciar.sh` en una terminal |
| Cualquiera | `npm install` y después `npm start` |

La primera vez te pregunta tu nombre, te suma al equipo y muestra la clave del equipo. En la misma red, tus compañeros entran con la dirección que aparece en "Desde tu misma red", cada uno con su nombre y esa misma clave.

## Cuentas

Todos entran con su **nombre** y la **clave del equipo**, que es la misma para todos. Cualquiera que ya entró puede sumar y quitar gente y cambiar la clave desde el botón **Equipo**, abajo a la izquierda:

- **Sumar** a alguien es escribir su nombre: desde ese momento entra con esa clave.
- **Quitar** le saca el acceso en el momento (pide confirmar; nadie se quita a sí mismo, para eso está **Salir**).
- **Cambiar la clave** (10 caracteres o más) cierra las sesiones de todos menos la de quien la cambia: los demás vuelven a entrar con la nueva.

También se puede por la terminal:

```
npm run usuario -- agregar Sofi          la suma al equipo
npm run usuario -- quitar Sofi           le saca el acceso en el momento
npm run usuario -- lista
npm run usuario -- clave-equipo [clave]  pone la clave de todos (sin clave, inventa una)
```

En el servidor es igual, con `sudo sh desplegar/usuario.sh` en lugar de `npm run usuario --`.

Si venís de una versión anterior, cada cuenta sigue entrando con su clave de antes hasta que alguien ponga la clave del equipo (botón **Equipo** o `clave-equipo`): desde ahí entran todos con la misma. Mientras tanto no se puede sumar gente.

Es un modelo simple, pensado para un equipo chico y de confianza: no hay forma de saber quién tiene la clave más que el nombre con el que entra, y cualquiera puede quitar a cualquiera. Si la clave se filtra, cambiala.

## Instalarla como app

Con la dirección `https://` (o `localhost`):

| Dónde | Cómo |
| --- | --- |
| Chrome o Edge | El ícono de instalar en la barra de direcciones |
| Mac con Safari | Archivo → Agregar al Dock |
| iPhone o iPad | Compartir → Agregar a inicio |
| Android | Menú del navegador → Instalar app |

Queda con su ícono y ventana propia. Para abrirla sigue haciendo falta conexión.

## App de escritorio (Mac y Windows)

Es un instalador común: `.dmg` en Mac y `.exe` en Windows. Trae todo adentro, así que no hace falta instalar Node.js. Cómo conseguirlo: ver "Armar los instaladores" más abajo.

La primera vez, elegís un modo:

- **Armar el espacio de mi equipo.** Esa computadora lleva el servidor adentro y guarda las notas. Ponés tu nombre y recibís la clave del equipo. En **Archivo › Equipo y conexión** ves la dirección para tus compañeros y sumás personas.
- **Unirme al espacio de mi equipo.** Te conectás al servidor de otra computadora con su dirección, por ejemplo `192.168.1.23:3000`, y entrás con tu nombre y la clave del equipo.

Tienen que estar en la misma red (la misma wifi), y la computadora que hace de servidor tiene que estar prendida con Colmena abierta. Si alguien la cierra ahí, los demás se quedan sin conexión: la app avisa antes de cerrarse. Para algo que ande siempre, usá un servidor en un VPS (más abajo) y que todos se conecten a su dirección con el modo "Unirme".

Si Windows o macOS preguntan si Colmena puede usar la red o aceptar conexiones, decí que sí (en Windows, "Redes privadas").

### Instalarla

| Sistema | Qué bajar | Cómo |
| --- | --- | --- |
| Windows | `Colmena-…-win-x64.exe` | Doble clic y seguí los pasos |
| Mac con chip Apple (M1, M2, M3, M4…) | `Colmena-…-mac-arm64.dmg` | Abrilo y arrastrá Colmena a Aplicaciones |
| Mac con Intel | `Colmena-…-mac-x64.dmg` | Igual |

Para saber qué Mac tenés: menú Apple › Acerca de esta Mac.

### El aviso de seguridad

Los instaladores no están firmados con un certificado de Apple ni de Microsoft (cuestan dinero cada año), así que el sistema avisa la primera vez. Se abre igual:

- **Windows:** "Windows protegió tu PC" › **Más información** › **Ejecutar de todas formas**.
- **Mac:** al abrirla dice que no puede verificar la app. Andá a **Ajustes del Sistema › Privacidad y seguridad**, bajá hasta el aviso de Colmena y tocá **Abrir igualmente**. En versiones más viejas de macOS alcanza con clic derecho sobre la app › **Abrir**. Si nada de eso funciona, en la Terminal: `xattr -cr /Applications/Colmena.app`.

### Dónde guarda las notas

Con **Archivo › Abrir carpeta de datos** se abre sola. Por si hace falta:

| Sistema | Carpeta |
| --- | --- |
| Windows | `%APPDATA%\Colmena\datos` |
| Mac | `~/Library/Application Support/Colmena/datos` |

Adentro está lo mismo que en la carpeta `datos` de siempre: `notas/` con un `.md` por nota, `adjuntos/`, `plugins/`, etc. Los respaldos se hacen igual que en cualquier servidor (copiando esa carpeta).

### Actualizar

**Ayuda › Buscar actualizaciones…** (o el botón de **Archivo › Equipo y conexión**) abre la ventana **Actualizaciones**, con dos botones:

- **Buscar nuevas actualizaciones** consulta si salió una versión más nueva.
- **Actualizar** aparece cuando la hay. Colmena baja el instalador, comprueba que sea el que publicó GitHub, se cierra, se actualiza y se vuelve a abrir sola. Antes de empezar pregunta una vez. Las notas y las cuentas no se tocan, porque viven en la carpeta de datos.

Cómo se instala cada una:

| Sistema | Qué hace |
| --- | --- |
| Windows | Baja el instalador `.exe`, cierra Colmena y lo corre en silencio, y el instalador la vuelve a abrir. |
| Mac | Baja el `.dmg`, copia la app nueva al lado de la instalada, comprueba que sea la versión esperada, cierra Colmena, cambia una por otra y la abre. Como la baja la propia app y no un navegador, no debería volver a pedir "Abrir igualmente". Si algo falla, queda la versión anterior; el detalle se anota en `actualizacion.log`, en la carpeta de datos de la app. |

Si Colmena no puede reemplazarse sola, el botón pasa a decir **Descargar** y abre el instalador en el navegador, para instalarlo a mano. Pasa cuando:

- la app está abierta desde la imagen de disco (arrastrala primero a Aplicaciones),
- no tiene permiso para escribir en la carpeta donde está instalada,
- GitHub no publicó el código de verificación (sha256) del archivo.

Detalles:

- La computadora que hace de servidor es la que tiene que instalar cada versión. Las demás cargan la interfaz desde ella, así que la ven actualizada al reabrir Colmena. Aun así, también pueden usar la ventana para actualizar su propia app.
- La computadora servidor busca sola al abrir y cada 12 horas, y avisa **una sola vez por versión**. Las computadoras en modo "Unirme" no buscan solas, pero pueden hacerlo a mano. Para que no busque sola, destildá **Ayuda › Avisar cuando haya una versión nueva**.
- Al servidor, actualizar le corta la conexión a los compañeros unos segundos; la ventana lo avisa antes de empezar.
- Al abrirse de nuevo, Colmena cuenta cómo salió: "se actualizó a la versión X" o "no se pudo completar".
- Busca en los Releases del repositorio que figura en `repository` de `package.json`, con un pedido a `api.github.com`. No manda notas ni datos del equipo; GitHub ve la dirección de internet de quien consulta, como en cualquier visita.
- Solo funciona si el repositorio es público. Con uno privado dice que todavía no hay versiones publicadas.
- Las versiones no están firmadas: la primera instalación a mano sigue mostrando el aviso de Mac o de Windows (ver más arriba). Las hechas desde la ventana no deberían mostrarlo, porque el archivo no pasa por un navegador; si lo muestran, seguí los mismos pasos.

### Si ya usabas Colmena desde la carpeta

Cerrá Colmena y la app, y copiá **el contenido** de tu carpeta `datos` a la carpeta de datos de la app (con la app cerrada). Al abrirla y elegir "Armar el espacio de mi equipo", están tus notas y tus cuentas.

## Tareas y tablero

Cualquier nota puede ser una tarea: abrila y tocá **Hacer tarea**. Arriba aparece una barra con **Estado** (Por hacer, En curso, Esperando al cliente, Hecho), **Responsable** (la lista sale de las cuentas del equipo), **Servicio** y **Vence**. **Dejar de ser tarea** la deja como estaba.

El botón **Tablero**, a la izquierda, junta las tareas en columnas por estado. Arriba elegís el **Proyecto** (o Todos) y cómo **Agrupar** (sin agrupar, por servicio o por persona):

- Arrastrá una tarjeta a otra columna para cambiarle el estado. En el celular y con teclado están los botones ‹ y › de cada tarjeta.
- Escribí un título en **Añadir tarea…** de una columna para crear una (queda en la carpeta `Tareas/`, o dentro del proyecto y servicio si estás mirando uno).
- Agrupado por servicio o por persona, cada fila es un carril con sus cuatro columnas; arrastrar solo cambia el estado, no de quién es la tarea.
- **Solo mis tareas** muestra únicamente las asignadas a vos. Con eso prendido, las tareas nuevas quedan a tu nombre.
- Dentro de cada columna van primero las que vencen antes. Las que ya pasaron de fecha y no están hechas dicen **Venció**.
- Todos ven los cambios al instante, igual que en las notas.

Una tarea es una nota común con un encabezado al principio, así que sigue siendo un `.md` con su historial, sus enlaces y su papelera, y Obsidian lo entiende:

```
---
tipo: tarea
estado: en curso
responsable: Ana
servicio: Diseño
vence: 2026-12-20
---
# Preparar la demo
```

Podés escribirlo a mano. Los estados que reconoce son `por hacer`, `en curso`, `esperando cliente` y `hecho` (y variantes como `hecha`, `en progreso` o `en espera`); la fecha va como `AAAA-MM-DD`. Si dos personas le cambian el estado a la vez, todos ven el mismo y el siguiente cambio lo ordena. Un encabezado que ya tenías (por ejemplo `tags:`) se conserva.

## Proyectos, servicios y plantillas

Para trabajar con clientes que contratan varios servicios, Colmena usa carpetas y notas comunes. Nada de esto es una base aparte, así que todo sigue siendo `.md`:

```
Clientes/
  Aurora Desarrollos/            ← cliente
    Torre Costanera/             ← proyecto (tiene una nota «Ficha»)
      Ficha.md                   ← tipo: proyecto, cliente: Aurora Desarrollos
      Diseño/                    ← servicio
        Ficha del servicio.md    ← tipo: servicio, responsable: Ana
        1 Recibir logo y colores.md   ← tarea (servicio: Diseño)
```

- **Proyectos** (botón a la izquierda) muestra una tarjeta por proyecto, agrupadas por cliente: el avance, cada servicio con su responsable, cuántas tareas van hechas, cuántas esperan al cliente y cuántas vencieron. Tocar el nombre de un servicio abre el tablero de ese proyecto con la fila del servicio a la vista.
- El responsable de cada servicio se cambia desde ahí. Al cambiarlo, las tareas de ese servicio que no estaban hechas y eran del responsable anterior (o de nadie) pasan al nuevo.
- **Esperando al cliente** es un estado más: sirve para lo que no avanza hasta que el cliente mande algo (logo, planos, un visto bueno).
- Un proyecto es cualquier carpeta que tenga una nota con `tipo: proyecto`. Las tareas que están dentro pertenecen a ese proyecto, y a un servicio según su campo `servicio:`. Un servicio es una subcarpeta con una nota `Ficha del servicio` (`tipo: servicio`); si abrís una nota dentro de ella y tocás **Hacer tarea**, el servicio y el responsable ya vienen puestos.
- **Proyecto nuevo** (dentro de Proyectos) crea todo junto: la ficha, los servicios que elijas con su responsable y sus tareas. Se arma desde una **plantilla**, y cada persona del equipo ve el proyecto aparecer en el momento.
- Los servicios de la plantilla se tildan o destildan, y abajo podés **agregar otros** a mano (el campo sugiere los que ya usaste en otros proyectos). Uno agregado a mano nace sin tareas: las creás después desde su carril del tablero.

Una plantilla es una nota con `tipo: plantilla`. Si no hay ninguna, el botón ofrece crear una de ejemplo en `Plantillas/Proyecto de cliente`; editala o copiala para hacer otras (si hay más de una, el diálogo pide elegir). Formato:

```
---
tipo: plantilla
---
# Proyecto de cliente

## Ficha

Lo que va en la ficha del proyecto. {{servicios}} se reemplaza por la lista de enlaces.

## Servicio: Diseño
Responsable: Ana

Una descripción corta del servicio.

- [ ] 1 Recibir logo y colores | cliente
- [ ] 2 Armar la primera versión

## Servicio: Contenido | opcional
- [ ] 1 Escribir los textos
```

- `## Servicio: Nombre` abre un servicio; con `| opcional` aparece destildado al crear el proyecto.
- Una línea `Responsable: Nombre` lo deja preseleccionado si hay una cuenta con ese nombre.
- Cada `- [ ] título` es una tarea. Con `| cliente` arranca en Esperando al cliente.
- Se reemplazan `{{cliente}}`, `{{proyecto}}`, `{{servicio}}`, `{{responsable}}` y `{{servicios}}`.
- Los títulos no pueden llevar dos puntos ni pasar de 60 letras (son nombres de archivo). Un número al principio ("1 …", "2 …") mantiene el orden.
- Si el cliente ya existe, el proyecto se guarda con la misma escritura (`aurora desarrollos` no abre un cliente nuevo) y si ya hay un proyecto con ese nombre para ese cliente, avisa en vez de pisarlo.

Todavía no hay permisos por carpeta: toda cuenta ve todos los clientes (ver Seguridad).

## Imágenes, adjuntos e historial

- Los adjuntos pesan hasta 20 MB cada uno y 2 GB entre todos. Solo se ven con una cuenta. Las imágenes se muestran en la nota; el resto se descarga.
- Quitar el enlace de una nota no borra el archivo del servidor.
- **Historial** guarda cómo estaba la nota antes de cambiarla: como mucho una versión cada 5 minutos, y siempre antes de un borrado grande. Se conservan las 60 más nuevas y después una por día, hasta 200.

## Plugins

Un plugin es un archivo `.js` en `datos/plugins/`. En `plugins-ejemplo/` hay tres. Para usar uno, copialo y recargá la página:

```
mkdir -p datos/plugins && cp plugins-ejemplo/fecha.js datos/plugins/
```

En el servidor: `sudo cp plugins-ejemplo/fecha.js datos/plugins/` dentro de `/opt/colmena`.

> **Un plugin puede leer y cambiar todo, con la cuenta de cada persona que abre Colmena.** Instalá solo código que hayas leído o en el que confíes.

El archivo exporta por defecto una función que recibe `colmena`:

```js
export default function (colmena) {
  colmena.boton('Saludar', () => colmena.avisar(`Hola, ${colmena.usuario}`));
}
```

| | |
| --- | --- |
| `colmena.boton(texto, alHacerClic)` | Botón en la barra lateral |
| `colmena.bloque(lenguaje, (contenido, caja, nota) => {})` | Dibuja los bloques de código de ese lenguaje |
| `colmena.notaActual()` | `{ ruta, texto }` de la nota abierta, o `null` |
| `colmena.notas()` | Todas, como `{ ruta, texto }` |
| `colmena.insertar(texto)` | Escribe donde está el cursor |
| `colmena.abrir(ruta)` | Abre una nota (la crea si no existe) |
| `colmena.avisar(mensaje)` | Mensaje corto en pantalla |
| `colmena.usuario` | El nombre de quien está usando la app |

## Subirla a un servidor (VPS)

Necesitás:

- Un VPS con **Ubuntu 24.04** (con 1 GB de memoria alcanza) al que entres con clave SSH.
- Un dominio o subdominio cuyo registro A apunte a la IP del servidor. [DuckDNS](https://www.duckdns.org) da subdominios gratis.
- Los puertos **80 y 443** abiertos en el panel del proveedor.

Los ejemplos usan `root@IP`. Si tu proveedor te da otro usuario (por ejemplo `ubuntu`), usalo y poné `sudo` delante de los comandos del servidor.

**1. Desde tu computadora**, subí el zip:

```
scp ~/Downloads/colmena.zip root@IP:/tmp/
ssh root@IP
```

**2. En el servidor**, descomprimí:

```
apt-get update && apt-get install -y unzip
unzip -o /tmp/colmena.zip -d /opt
```

**3. Opcional: llevar las notas que ya tenés.** Antes de instalar, y con Colmena apagada, corré esto **en tu computadora** (cambiá la ruta si tu carpeta es otra):

```
scp -r ~/Downloads/colmena/datos root@IP:/tmp/datos
```

Y después, en el servidor, `mv /tmp/datos /opt/colmena/`.

**4. En el servidor**, instalá y sumá a la primera persona (el comando muestra la clave del equipo, una sola vez):

```
cd /opt/colmena
sh desplegar/instalar.sh notas.tudominio.com
sh desplegar/usuario.sh agregar Santi
```

Listo: `https://notas.tudominio.com`. El certificado HTTPS se pide y renueva solo, y todo vuelve a arrancar si el servidor se reinicia.

**Actualizar:** repetí los pasos 1 y 2, y después `cd /opt/colmena && sh desplegar/instalar.sh`. Los datos no se tocan.

**Si no abre:** `sudo docker compose logs` (en `/opt/colmena`). Casi siempre es el dominio que no apunta al servidor o los puertos cerrados.

## Armar los instaladores

Los arma GitHub, en sus propias computadoras con Mac y Windows (un `.dmg` no se puede armar en otro sistema). Hace falta una cuenta de GitHub y tener `git` instalado.

1. En github.com, **New repository**, con el nombre que quieras (por ejemplo `colmena`). Puede ser privado. No marques "Add a README".
2. En una terminal, dentro de la carpeta `colmena`:

```
git init -b main
git add .
git commit -m "Colmena"
git remote add origin https://github.com/TU-USUARIO/colmena.git
git push -u origin main
```

`datos/` y `node_modules/` no se suben: están en `.gitignore`. Revisá igual que no haya claves ni notas privadas antes de subir.

3. Para probar sin publicar nada: en GitHub, pestaña **Actions › Instaladores de escritorio › Run workflow**. A los 10 o 15 minutos, al final de la corrida, en **Artifacts** están el `.dmg` y el `.exe`.
4. Para publicar una versión: cambiá `version` en `package.json` (y en `escritorio/package.json`) y subí el cambio a `main`:

```
git commit -am "Versión 0.7.0"
git push origin main
```

En cada subida a `main` GitHub corre las pruebas. Si esa versión todavía no tiene su Release, arma los instaladores y lo crea solo (la etiqueta `vX.Y.Z` sale del `package.json`). Si ya lo tiene, no arma nada. Así que subir una versión nueva es publicar, y cualquier otro cambio solo se prueba. Los cambios que son solo de archivos `.md` ni siquiera corren.

Hay otras dos formas, con el mismo resultado: subir una etiqueta (`git tag v0.7.0` y `git push origin v0.7.0`), o el botón, en **Actions › Instaladores de escritorio › Run workflow** tildando **Publicar en Releases**. Sin tildar, arma los instaladores para bajarlos de la corrida, sin publicar nada.

GitHub los arma y los deja en **Releases**, listos para que tus compañeros los bajen. Si el repositorio es privado, ellos necesitan acceso a él; en uno público alcanza con el enlace.

Si armás los instaladores en un repositorio propio, cambiá el campo `repository` de `package.json` para que apunte a él: de ahí sale dónde busca la app las versiones nuevas (ver **Actualizar**). Esa búsqueda solo ve repositorios públicos.

En repositorios privados, GitHub descuenta los minutos de Mac mucho más rápido que los de Linux, y el plan gratuito incluye una cantidad limitada por mes.

### Armarlos a mano

En una Mac (para el `.dmg`) o en Windows (para el `.exe`), con Node 22 instalado:

```
npm ci
cd escritorio
npm ci
npm run empaquetar -- --mac      # o --win
```

Los instaladores quedan en `escritorio/instaladores/`. Para probar la app sin armar nada: `npm run probar`.

### Firmarlos (opcional)

Con una cuenta de Apple Developer (unos USD 99 al año) y un certificado de Microsoft, el aviso de seguridad desaparece. Se configura con las variables `CSC_LINK` y `CSC_KEY_PASSWORD` (y la firma de Apple, en `mac.identity` dentro de `escritorio/electron-builder.yml`). La guía de electron-builder sobre firma de código explica los pasos.

## Respaldos

El servidor guarda una copia diaria de las notas, pero en su propio disco. Para tener otra **fuera del servidor**, en tu Mac:

```
cd ~/Downloads/colmena
sh desplegar/programar-respaldo-mac.sh root@IP
```

Hace un respaldo en el momento y después uno por día a las 13:00 (si la Mac dormía, al despertar). Quedan los últimos 30 en `~/ColmenaRespaldos`, y te avisa si falla. Los adjuntos van aparte, en `~/ColmenaRespaldos/adjuntos`: se bajan solo los nuevos. Tu clave SSH tiene que funcionar sin pedir contraseña. En Linux, programá `desplegar/respaldar.sh` con cron.

El respaldo incluye notas y cuentas: no lo compartas.

**Recuperar un texto borrado:** abrí el `.tar.gz` y copiá lo que necesites de `notas/`.

**Recuperar un servidor perdido:** instalá de nuevo y, **antes de crear cuentas**, subí el respaldo y los adjuntos desde tu Mac:

```
scp ~/ColmenaRespaldos/colmena-FECHA.tar.gz root@IP:/tmp/
scp -r ~/ColmenaRespaldos/adjuntos root@IP:/tmp/adjuntos
```

Y en el servidor: `sh desplegar/restaurar.sh /tmp/colmena-FECHA.tar.gz /tmp/adjuntos`. Vuelven las notas y las cuentas del respaldo: revisá la lista y quitá a quien ya no deba entrar. Si en el servidor ya había cuentas, se conservan esas.

Restaurar no deshace cambios: los navegadores que tengan una versión más nueva la vuelven a sincronizar.

## Traer notas de Obsidian

1. Apagá Colmena.
2. **Copiá** tus archivos `.md` (con sus carpetas) dentro de `datos/importar/`.
3. Volvé a prenderla.

Las imágenes y archivos que las notas usan (`![[foto.png]]` o `![](foto.png)`) se importan como adjuntos.

## Dónde queda todo

En la carpeta `datos/`:

| | |
| --- | --- |
| `boveda.yjs` | El estado que se sincroniza |
| `notas/` | Copia de cada nota en `.md`. Solo para leer: Colmena la reescribe |
| `respaldos/` | Copia diaria de `notas/`, hasta 30 |
| `adjuntos/` | Imágenes y archivos |
| `historial/` | Versiones anteriores de cada nota |
| `plugins/` | Tus plugins |
| `usuarios.json` | Quiénes pueden entrar |
| `clave-equipo.json` | La clave del equipo. No se guarda en claro, solo su cifrado |
| `secreto.txt` | Firma las sesiones. Borrarlo cierra la sesión de todos |

`datos/` está en `.gitignore`: al publicar el código **no se suben sus notas ni sus cuentas**.

## Seguridad

- Después de 8 intentos fallidos, esa dirección espera hasta 15 minutos.
- "Salir" borra la copia del navegador solo si el servidor confirma que ya guardó todo en su disco.
- La clave no se guarda en el navegador; la sesión dura 30 días. Todos comparten una sola clave: cuidala, y si se filtra, cambiala desde el botón **Equipo**.
- Quitar a alguien lo desconecta al momento, pero lo que ya había sincronizado puede seguir en su equipo. Si la clave del equipo ya la conocía, cambiala también.
- No hay permisos: toda cuenta puede leer, editar y borrar todo, sumar gente y quitarla.
- Los plugins solo los puede instalar quien tiene acceso a los archivos del servidor.
- Por `http://` en la red local, claves y notas viajan sin cifrar. Para internet usá `https://` (el despliegue de arriba ya lo hace).

## Lo que todavía no tiene

- Abrirse sin conexión desde cero
- Tareas con subtareas, etiquetas o fechas repetidas; una vista de lista o de calendario
- Permisos por carpeta o por persona (hoy no se puede dar acceso a un cliente solo a su carpeta)
- Mostrar una nota dentro de otra (`![[nota]]`)

## Configuración

| Variable | Por defecto |
| --- | --- |
| `PUERTO` | `3000` |
| `COLMENA_DATOS` | `./datos` |
| `COLMENA_DIRECCION` | `0.0.0.0` (usá `127.0.0.1` para que solo entre esta máquina o un túnel) |
| `COLMENA_PROXY` | vacío. Con `1`, cree la dirección que informa un proxy propio |
| `COLMENA_MAX_ADJUNTO_MB` | `20` |
| `COLMENA_MAX_ADJUNTOS_MB` | `2048` |

## Para programar

```
cliente/      la app web
compartido/   notas, enlaces, tareas y proyectos: lo usan el cliente y el servidor
servidor/     sincronización (Hocuspocus + Yjs), cuentas y archivos
desplegar/    instalación en un VPS y respaldos
escritorio/   la app de escritorio (Electron) y cómo se empaqueta
plugins-ejemplo/
```

`npm test` corre las pruebas. `npm run build` arma la app en `publico/`.

### Cómo está armada la app web

La interfaz es [Preact](https://preactjs.com) con [señales](https://preactjs.com/guide/v10/signals/) (`@preact/signals`), compilada con esbuild. No hace falta instalar nada más: `npm install` y `npm run build`.

```
cliente/
  principal.js        punto de entrada: dibuja la app y arranca la sesión
  sesion.js           entrar, salir, conexión con el servidor y presencia
  estado.js           el estado de la pantalla (señales) y lo que se calcula del documento
  acciones.js         lo que se puede hacer: abrir una nota, crear una tarea, abrir el tablero…
  componentes/        las pantallas: lateral, centro, tablero, proyectos, proyecto nuevo, diálogos
  editor.js           CodeMirror 6 con edición compartida (se arma a mano, fuera de Preact)
  grafo.js, historial.js   se dibujan a mano dentro de diálogos que Preact no vuelve a tocar
  plugins.js          la API que ven los plugins
```

La idea: el documento compartido (Yjs) es la única fuente de verdad. `estado.js` lo mira (como mucho una vez cada 80 ms) y publica señales; los componentes leen esas señales y se redibujan solos cuando cambia lo que usan. Las acciones escriben en el documento o en las señales; las pantallas no se llaman entre sí. Los cálculos pesados (el tablero, el resumen de proyectos) usan `estable()`: si el resultado no cambió, nadie se redibuja, así que escribir en una nota no mueve la barra lateral ni el tablero.

Para sumar una pantalla: un componente en `cliente/componentes/`, una señal en `estado.abiertos` si es un diálogo, y una acción en `acciones.js` que la abra. Se mantienen los `id` y las clases del HTML porque las pruebas de navegador y el CSS dependen de ellos.

Los colores (Noche, Ciruela, Coral y Crema) están al principio de `cliente/estilos.css` para la app web, y de `escritorio/fuente/pantallas/pantallas.css` para las pantallas de la app de escritorio. Los íconos salen de `cliente/icono.svg`.

## Licencia

MIT. La tipografía Atkinson Hyperlegible Next tiene licencia SIL OFL.
