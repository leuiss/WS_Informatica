# Plataforma Web Permanente · Workshop de Informática UACh

Plataforma web que centraliza la información histórica y actual del Workshop de
Informática de la Universidad Austral de Chile, y que apoya la difusión,
organización, realización y análisis posterior de cada edición del evento.

## Qué ofrece

- **Sitio público**: portada con la información del evento, la página de cada
  edición (exposiciones, talleres, cronograma, transmisión y galería de fotos),
  las ediciones pasadas y un repositorio con los documentos de las exposiciones y
  talleres.
- **Inscripciones**: cualquier persona puede inscribirse en una edición y/o en
  los talleres, sin necesidad de crear una cuenta.
- **Postulaciones**: un formulario público para proponer una exposición o un
  taller; la organización las revisa y las acepta o rechaza.
- **Participación en vivo**: mientras se desarrolla cada exposición, el público
  puede enviar preguntas y darle una estrella desde su página, sin crear una
  cuenta. Quien expone o la organización abre y cierra la sala, y oculta o marca
  como respondidas las preguntas.
- **Organización previa**: cada edición tiene sus equipos de trabajo (difusión,
  logística, financiamiento…) y cada equipo, sus tareas con plazo; los hitos
  globales marcan los plazos comunes a todos los equipos. Toda la organización
  de la edición ve el progreso de cada equipo, el de cada hito y el global, y
  comparte una conversación global; el detalle de un equipo, su propia
  conversación y sus archivos solo los ven sus integrantes, quienes organizan
  la edición y el administrador.
  Una edición nueva puede empezar copiando la organización de otra,
  con sus fechas movidas tanto como el día del evento. El público no ve nada
  de esto.
- **Gestión**: cuentas con roles, creación y publicación de ediciones, modificación
  del contenido de la plataforma, gestión de archivos y fotos, consulta y
  exportación de las inscripciones y de las cuentas, y un panel de estadísticas
  generales.
- **Modo edición**: quien tiene permiso para modificar algo activa el modo
  edición y cambia el contenido directamente sobre cada página. Los cambios
  quedan pendientes hasta que los guarda o los descarta todos de una vez.
  Mientras el modo edición está activo no se puede recargar la página ni
  volver atrás con el navegador, y no se puede desactivar mientras quede algo
  sin guardar. Lo que ocurre en el momento (la sala en vivo, las
  conversaciones, los archivos de los equipos y el avance de las tareas) no
  espera a guardar.

## Tecnologías

- Frontend: Angular con Angular Material (aplicación de una sola página "SPA")
- Backend: API REST en NestJS con TypeScript y TypeORM
- Base de datos: PostgreSQL, con el esquema definido en migraciones
- Autenticación: Auth0 (solo identifica a la persona; su rol lo guarda la BD de la plataforma)
- Captcha: Cloudflare Turnstile en los formularios públicos
- Infraestructura: Docker y Docker Compose; Nginx y Caddy en producción
- Paquetes: pnpm (NUNCA npm)

## Arquitectura

- **Frontend**: una aplicación Angular de una sola página. En desarrollo la
  sirve el servidor de Angular; en producción, Nginx, que además reenvía a la
  API las peticiones que le corresponden.
- **Backend**: una API NestJS organizada en un módulo por área
  (autenticación, cuentas, ediciones, exposiciones, talleres, cronograma,
  postulaciones, archivos, repositorio, medios, contenido editable,
  estadísticas, captcha, sala en vivo y organización previa). Las
  inscripciones no tienen módulo propio: cada una
  vive en el de la edición o el taller al que pertenece. Los permisos, las
  validaciones y el almacenamiento de archivos son comunes a todos los módulos.
- **Base de datos**: PostgreSQL. El esquema se define en migraciones, que la
  API aplica sola al arrancar.
- **Archivos**: los documentos y las fotos de las galerías se guardan en el
  disco del servidor (un volumen de Docker) y cada uno tiene su registro en la
  base de datos. Los archivos de los equipos de la organización previa van
  aparte, en su propia carpeta y su propia tabla, y nunca se sirven en público.
  Las imágenes y los videos de las páginas (portadas, fotos de
  las personas, logos) se guardan en el mismo disco, pero sin registro propio:
  la base de datos solo anota dónde se usa cada uno, y los que ya nadie usa se
  borran solos.
- **Producción**: Caddy obtiene el certificado HTTPS y recibe el tráfico, Nginx
  sirve la aplicación y la API atiende por la red interna. Ni la API ni la base
  de datos quedan expuestas a internet.

En la carpeta "documentacion" están los diagramas del modelo de datos, de
componentes, de paquetes y de despliegue, y la tabla de permisos (RBAC).

## Roles y permisos

Hay cinco roles: **expositor**, **tallerista**, **colaborador**,
**organizador** y **administrador**. Quien no inicia sesión navega como
**visitante**.

El administrador alcanza a todo, y solo él crea y elimina ediciones, gestiona
las cuentas y cambia el contenido de la página de inicio, del encabezado y del
pie. El organizador está vinculado a una sola edición y solo modifica esa: su
contenido y su visibilidad, sus exposiciones, talleres y cronograma, su
galería, sus postulaciones y su organización previa. Aun así, ve todas las
ediciones, también las privadas, consulta las postulaciones, las
inscripciones y las estadísticas de todas, y ve la lista de cuentas. Mientras
no tenga una edición vinculada, no modifica ninguna. El expositor y el
tallerista solo editan la exposición o el taller que tienen asignado y suben
sus documentos; el expositor, además, abre y cierra la sala en vivo de la
suya, y el tallerista ve quién se inscribió en el suyo.

El colaborador forma parte de un equipo de la organización previa de su
edición, y de uno solo a la vez. No modifica nada del sitio público: solo entra
al tablero de la organización de su edición y al espacio de su equipo, donde
avanza las tareas y comparte archivos y mensajes con el resto del equipo.
Los organizadores de la edición crean los equipos, asignan a los colaboradores y
definen las tareas con sus plazos, sin pertenecer a ningún equipo.

No hay registro público: las cuentas las crea un administrador. Al crear una,
la plataforma le muestra un enlace de un solo uso para que la persona
establezca su contraseña, y es el administrador quien se lo hace llegar: la
plataforma no lo envía. El enlace caduca y solo se muestra en el alta; por
ahora no se puede generar otro desde la plataforma.

## Puesta en marcha (desarrollo)

Requisitos: Docker con Docker Compose.

1. Levanta el entorno, en una terminal ejecutar:

   ```
   docker compose up --build
   ```

2. La primera vez, con el entorno levantado, crea en otra terminal la cuenta de
   administrador con el script de semilla del backend, indicándole su correo y
   su nombre (Solo funciona si todavía no hay cuentas).

En modo local no hay que configurar nada más. El archivo de ejemplo de
variables de entorno solo hace falta para usar Auth0 o cambiar los valores por
defecto: se copia en la raíz del proyecto y se completa. Las credenciales de la
base de datos solo se aplican al crearla: cambiarlas después impide que la API
se conecte.

El entorno levanta el frontend, la API, la base de datos y una herramienta de
administración de la base de datos, publicados solo en la propia máquina. La
API ofrece además su documentación interactiva, que existe solo en desarrollo:
en producción no se publica.

### Modo local

Por defecto el desarrollo local funciona sin Auth0 y sin captcha: para iniciar
sesión se elige una de las cuentas de la base de datos local. Así se prueban
todos los roles y permisos tal como en producción. Lo único que sigue
viniendo de internet son las fuentes y los iconos: sin conexión, la plataforma
funciona, pero los iconos se ven como texto. Este modo **no existe en
producción**: la API no arranca si se intenta activar allí, y la compilación
de producción del frontend no lo incluye.

Para probar con Auth0 en desarrollo, hay que desactivar el modo local tanto en
el backend como en el frontend y configurar Auth0 (ver más abajo).

### Docker en Windows

En Docker sobre Windows, los servidores de desarrollo no siempre detectan los
cambios del código:

- El backend puede no reflejar un cambio: si pasa, reinicia su contenedor. Una
  migración nueva también exige reiniciarlo para que se aplique a la base de
  datos local.
- El frontend detecta los cambios en los archivos que ya existían, pero no los
  archivos o carpetas nuevos: al crear uno, reinicia su contenedor.
- Al agregar dependencias o scripts, reconstruye la imagen del servicio
  correspondiente.

## Configuración de servicios externos

### Auth0

Auth0 solo autentica. En el panel del tenant se necesitan:

1. Una **aplicación de una sola página** para el frontend, con el dominio de la
   plataforma en las direcciones permitidas de inicio de sesión, cierre de
   sesión y origen web.
2. Una **API** cuya audiencia use el backend para validar los tokens, con el
   acceso delegado al usuario habilitado para la aplicación web y los tokens
   de renovación permitidos.
3. Una **Action de inicio de sesión** que agregue al token el correo y si está
   verificado: la plataforma los usa para enlazar la cuenta la primera vez.
4. El **registro público desactivado**, sin conexiones sociales.
5. Una **aplicación M2M** con permisos para leer, crear y
   actualizar usuarios y para generar enlaces de contraseña: es la que usa la
   plataforma para dar de alta las cuentas (comprobando antes si ya existían
   en Auth0) y para reflejar allí los cambios de nombre y las
   desactivaciones. Sin el permiso de lectura, ninguna alta funciona.

Los datos públicos (dominio, identificador de la aplicación y audiencia) los
usa el frontend; el secreto de la aplicación máquina a máquina solo lo conoce
el backend. En producción, el backend no arranca si falta alguno de los datos
obligatorios, y el frontend no se compila sin los públicos.

### Cloudflare Turnstile

Se crea un widget para el dominio de la plataforma. La clave del sitio la usa
el frontend y la clave secreta, solo el backend. En desarrollo se usan las
claves de prueba de Cloudflare, y en el modo local el captcha no se comprueba.
En producción, el backend no arranca sin la clave secreta, y el frontend no se
compila sin la clave del sitio.

## Base de datos

- El esquema lo definen las **migraciones**; no hay sincronización automática.
  Al cambiar el modelo, se genera una migración nueva y se comprueba que el
  modelo y la base de datos describan lo mismo.
- La propia base de datos protege las reglas importantes: borrar una edición
  arrastra todo lo suyo (las cuentas vinculadas solo se desvinculan), quien
  tiene actividades asignadas no se puede borrar (solo desactivar), cada
  archivo pertenece a una sola cosa y los valores admitidos están
  restringidos.
- La base de datos borra filas, no ficheros: la API se encarga de borrar del
  disco los archivos de lo que se elimina.

## Verificación

Antes de llevar un cambio a producción deben pasar cuatro comprobaciones:

1. La **verificación de extremo a extremo** del backend: arranca la API real
   sobre una base de datos desechable y recorre los permisos de cada rol y las
   reglas de la API.
2. La **comprobación de tipos** del backend.
3. La **compilación de producción** del frontend.
4. La **comprobación de migraciones**, que confirma que el modelo y la base de
   datos coinciden.

## Flujo de trabajo

- El desarrollo se hace en la rama **dev-local**.
- Lo probado pasa a la rama **main**, que es la que corre en el servidor.
- Los cambios que exigen una migración o una variable de entorno nueva hay que
  tenerlos en cuenta al desplegar.

## Despliegue en producción

El servidor ejecuta el Compose de producción, que no comparte nada con el de
desarrollo: base de datos, API, frontend con Nginx y Caddy para el HTTPS. El
dominio debe apuntar al servidor y el puerto HTTPS debe llegar desde internet.

### Primera instalación

1. Instala Docker Engine con su plugin de Compose desde el repositorio oficial
   de Docker.
2. Clona el repositorio en la rama de producción.
3. Copia el archivo de ejemplo de variables de entorno de producción a la raíz
   del proyecto, que es donde lo buscan Docker Compose y los scripts de
   respaldo y restauración, y complétalo (dominio, clave de la base de datos,
   Auth0 y Turnstile). Deja ese archivo legible solo por su dueño.
4. Construye y levanta los servicios. Las migraciones se aplican solas.
5. Crea la primera cuenta de administrador con el script de semilla, como en
   desarrollo, pero ejecutando su versión ya compilada dentro del contenedor
   de la API: la imagen de producción no trae las herramientas de desarrollo.
   Solo funciona si todavía no hay cuentas; si vas a restaurar un respaldo, no
   hace falta.

Para llevar datos existentes desde otro entorno, la carpeta de despliegue
incluye un script de restauración que reemplaza la base de datos y los
archivos por los de un respaldo y comprueba que la API pueda escribir en
ellos. Después hay que borrar las copias del respaldo: contienen datos
personales.

### Respaldos

La carpeta de despliegue incluye un script que guarda la base de datos y los
archivos subidos, y borra los respaldos antiguos. Conviene programarlo a
diario, copiar los respaldos fuera del servidor y probar de vez en cuando que
se pueden restaurar.

### Servidor

*Conexión mediante SSH (VPN + SSH en caso de no estar en la red de la U)*

Actualizar SÓLO FRONT:

```
cd /opt/carpetadelproyecto
git pull
docker compose build --pull workshop-frontend
docker compose up -d workshop-frontend
docker image prune -f
```

Actualizar SÓLO BACK:

```
cd /opt/carpetadelproyecto
sudo bash despliegue/respaldar.sh
git pull
docker compose build --pull workshop-backend
docker compose up -d workshop-backend
docker image prune -f
```

Actualizar TODO:

```
cd /opt/carpetadelproyecto
sudo bash despliegue/respaldar.sh
git pull
docker compose pull
docker compose build --pull
docker compose up -d
docker image prune -f
```

Comprobaciones:

```
docker compose ps
curl -s https://workshop.inf.uach.cl/api/salud
```
