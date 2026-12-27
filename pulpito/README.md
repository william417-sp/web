# Púlpito

Letras, Biblia, anuncios, imágenes y cuenta regresiva en la pantalla de la iglesia, controlados desde el celular. El mismo celular transmite en vivo a YouTube y Facebook con la letra encima del video.

## Usarla en la iglesia

1. En la computadora del proyector abre la página y escoge **Esta es la pantalla**.
2. En el celular escanea el QR.
3. Añade cánticos y pasajes. Toca un slide para mostrarlo, o usa **Siguiente**.

La página tiene que abrir con `https://`, o el navegador no da permiso para usar la cámara. Los dos equipos necesitan internet para encontrarse.

## Transmitir

Un navegador no puede enviar video directo a YouTube o Facebook. `server.js` recibe el video del celular y lo reenvía. Hay dos formas de tenerlo.

**A. En la nube.** Publica esta carpeta en un servicio que acepte Docker. Ya incluye el `Dockerfile`. Define la variable `CONTRASENA`. El celular abre la dirección que te dé el servicio y no hace falta una computadora para transmitir.

**B. En la computadora de la iglesia, sin pagar servidor.** Instala Node 18 o más nuevo, ffmpeg y cloudflared:

```
npm install
CONTRASENA=escoge-una npm start
cloudflared tunnel --url http://localhost:8080
```

El último comando da una dirección `https://` temporal. Ábrela en el celular y en la pantalla. En Windows (PowerShell) usa `$env:CONTRASENA="escoge-una"; npm start`.

Luego, en **Ajustes** del celular, escribe la contraseña del servidor y la clave de transmisión de YouTube (YouTube Studio → Crear → Transmitir en vivo → Emisión) o de Facebook (Live Producer → Software de transmisión).

Haz una prueba privada o no listada antes del domingo. YouTube puede tardar hasta 24 horas en activar las transmisiones de un canal nuevo.

## Variables del servidor

| Variable | Para qué |
|---|---|
| `CONTRASENA` | Quién puede transmitir. Sin ella se crea una distinta en cada arranque. |
| `PORT` | Puerto. 8080 si no se define. |
| `MAX_TRANSMISIONES` | Transmisiones a la vez. 1 si no se define. |

## Textos

La Biblia incluida es la Reina-Valera 1909, de dominio público (archivo del proyecto Zefania XML). La RVR1960 y muchos cánticos tienen derechos de autor: consulta la licencia de tu iglesia (por ejemplo CCLI) antes de mostrarlos o transmitirlos.
