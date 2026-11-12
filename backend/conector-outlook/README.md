# Conector de Outlook

Lee los correos de asignación de **una carpeta de un buzón** de Outlook clásico de escritorio (COM) y los envía a la plataforma, que crea los casos. Funciona **solo en Windows**, en la misma sesión de usuario donde Outlook está abierto. El frontend y Supabase no cambian: el contenedor Linux no puede ni debe hablar con Outlook.

```
Outlook (COM, Windows) → conector.py → POST ingest-email (token) → ingest_assignment_email → caso (origen «correo»)
                                                                   └→ processed_emails (mensaje original + metadatos, protegido)
```

**Solo lee Outlook:** no marca como leído, no mueve ni borra mensajes, no guarda cambios y no toca reglas.

## Buzón y carpeta

- `--cuenta` es el **comienzo** del nombre del buzón tal como aparece en el panel de carpetas (por defecto `mvillalobos@credicorp`). El dominio completo no se asume. Si ningún buzón o más de uno empieza así, el conector se detiene y lista los buzones en orden. También avisa si el buzón no es el primero del panel.
- `--carpeta` es el nombre **exacto** de una carpeta de ese buzón (por defecto `Prueba correos`). Admite ruta `A/B`. No busca en la Bandeja de entrada ni en otros buzones.

## Identificadores (validado contra el Excel)

| En el correo | Campo | Evidencia |
|---|---|---|
| Asunto «Asignación de Servicio No. **515752**» | **IDSOLICITUD**; también se guarda como número de asignación | En Base SN1, IDSOLICITUD − # ORDEN SERVICIO está entre +600 y +899 en 7.252 de 8.749 filas; 515752 − 514911 = +841 |
| Cuerpo «la **orden de servicio** No.**514911**» | **# ORDEN SERVICIO** (`order_number`) | El propio correo lo rotula como orden |

Ni 515752 ni 514911 están en la copia de Base SN1 del Excel (llega hasta la solicitud 498929). La confirmación la hace el servidor al ingresar:

| Situación en Base SN1 | Resultado |
|---|---|
| Está la solicitud y la orden coincide | Crea el caso y completa aplicación (si está en el catálogo), vencimiento y estado de Helpeople |
| Está la solicitud con otra orden | **Revisión**: no crea el caso |
| Los números aparecen intercambiados | **Revisión**: no crea el caso |
| No está todavía | Crea el caso marcado «pendiente de validación»; la marca se quita sola cuando el reporte de Helpeople trae la solicitud |

Un correo en revisión se puede reenviar y se vuelve a evaluar.

## Qué se extrae

- **Del correo:** IDSOLICITUD, orden de servicio, usuario afectado, teléfono (completo) y su extensión, ubicación, y la descripción desde «Descripción de la solicitud:» hasta el pie de Helpeople. La descripción incluye el saludo, las líneas en blanco y los detalles de la operación.
- **Si no aparece el pie de Helpeople:** la descripción se envía completa y queda marcada para revisión (podría incluir una firma).
- **Asunto original** («Asignación de Servicio No. …»): se conserva en `email_subject` y en los metadatos.
- **ASUNTO DEL CASO:** el primer párrafo útil de la descripción, sin saludos ni firma. Los detalles (cliente, valores) quedan solo en la descripción completa.
- **Analista responsable:** el **nombre completo del saludo del cuerpo** («Estimado(a), Johann Fernando Pitto Giraldo»). Se busca solo antes de «Descripción de la solicitud:». El remitente, el destinatario «Para», el asunto y el usuario afectado **no** identifican al analista (el destinatario y el remitente se guardan como metadatos). La base de datos lo compara, sin distinguir mayúsculas, tildes ni espacios, con el nombre completo (`profiles.full_name`) de los perfiles activos con rol `ANALYST_N2`. Sin coincidencias parciales: «Johann» no asigna. Si no hay coincidencia, o hay más de una, el caso ingresa **sin asignar**, con la marca «analista_sin_identificar», el nombre del saludo conservado y el motivo registrado; aparece en Inconsistencias como «Sin responsable asignado» y el líder lo asigna a mano. `--dueno-fijo` solo sirve para pruebas y solo actúa si el correo no trae nombre.
- **Metadatos (protegidos en el servidor):** buzón, carpeta, EntryID, StoreID, Internet Message ID, remitente, número de asignación, referencias de negocio (p. ej. `RF…`) y el cuerpo completo normalizado. Las referencias de negocio **no** se convierten en ticket.
- **Cuerpo:** se lee `HTMLBody`; si no trae el formato esperado se usa `Body`. Los patrones están en `patrones.json`.

## Uso en Windows (solo CMD)

El repositorio del Dev Container es la misma carpeta de Windows. No hay que copiar nada:

```
C:\Users\mvillalobos\OneDrive - Credicorp\Escritorio\Plataforma-Gestion-Casos n2\conector-outlook
```

Abre **CMD** (`cmd.exe`) con Outlook clásico abierto en la misma sesión de usuario:

```bat
cd /d "C:\Users\mvillalobos\OneDrive - Credicorp\Escritorio\Plataforma-Gestion-Casos n2\conector-outlook"
instalar.cmd
diagnostico.cmd > diagnostico.txt 2>&1
type diagnostico.txt
```

**`instalar.cmd`**
- Busca Python: primero `py`, luego `python`, y descarta el acceso directo de Microsoft Store. Muestra la versión.
- Avisa que va a descargar `pywin32` de PyPI y espera una tecla antes de hacerlo.
- Instala para tu usuario, sin permisos de administrador, y comprueba que `pywin32` carga.

**`diagnostico.cmd`**
- Lee hasta **10** correos de los últimos **30** días de `Prueba correos`, en el buzón que empieza por `mvillalobos@credicorp`.
- Compara con Base SN1 usando el Excel del repositorio (`..\exel\Backlog Soporte Aplicaciones (1).xlsx`), si existe. Leerlo tarda alrededor de un minuto.
- Otras formas de llamarlo:
  - `diagnostico.cmd "C:\ruta\otro.xlsx"`: compara con otro Excel.
  - `diagnostico.cmd sin-excel`: no compara con Base SN1.
- **No envía nada** a Supabase y no modifica ningún correo.

**Códigos de salida**

| Código | Significado |
|---|---|
| 0 | Diagnóstico completo |
| 1 | Falta Python o el Excel no existe |
| 2 | No se pudo leer Outlook, el buzón, la carpeta o el Excel. El mensaje dice cuál, sin traza técnica |
| 3 | Error inesperado de Outlook (COM) |

**Si el Excel no abre:** OneDrive puede tenerlo «solo en línea». Ábrelo una vez en el Explorador para que se descargue, y ciérralo en Excel antes del diagnóstico.

**Envío:** `--enviar` no está en ningún `.cmd`. Solo se usará con un entorno de pruebas autorizado.

## Servidor (una vez, cuando se autorice)

1. Migraciones `20261110000000_correo_asignacion.sql` y `20261111000000_correo_validacion_sn1.sql`.
2. `supabase secrets set INGEST_TOKEN=<32+ caracteres>` (con `--workdir backend` desde la raíz)
3. `supabase functions deploy ingest-email --no-verify-jwt`

**Rotar el token:** define uno nuevo con `secrets set`, actualiza `INGEST_TOKEN` en el equipo Windows y vuelve a desplegar la función.

## Pruebas

- `python -m unittest discover -s backend/conector-outlook -p "test_*.py"` (sin Outlook): parser, HTML y comparación con Base SN1.
- `pnpm test:db`, en `backend/tests/ingest-email-test.mjs`: ingestión, revisión, idempotencia y bandeja del analista.
- La lectura COM real y el envío a un proyecto Supabase **no se han probado desde aquí**: este entorno es Linux, sin Outlook ni proyecto Supabase.


## Recepción automática (vigilancia)
`python conector.py --vigilar` (o doble clic en `vigilar.cmd`) deja el conector corriendo: **al instante y, como respaldo, cada 15 segundos** (`--cada N`, mínimo 10) lee la carpeta y envía solo los correos que aún no procesó, y la plataforma crea y asigna el caso al analista del saludo. Es casi inmediato, no instantáneo: el caso aparece en la bandeja del analista hasta ~30 s después de que el correo cae en la carpeta (al recargar la página).
- **Configuración (una vez):** crea `config-local.cmd` junto a `vigilar.cmd` con `set "INGEST_URL=…"` y `set "INGEST_TOKEN=…"`. Ese archivo tiene el token: no lo compartas; está excluido de Git.
- **Estado local:** `estado-vigilancia.json` guarda solo el id de cada mensaje, lo que respondió la plataforma y la hora (nunca el contenido). Si lo borras, se reenvían los correos de los últimos días y la plataforma no duplica nada. Un mensaje que la plataforma no creó (revisión o rechazo) se reintenta a los 30 minutos y a las 6 horas respectivamente.
- **Errores:** Outlook cerrado o sin red no detienen la vigilancia (reintenta en el siguiente ciclo y avisa una sola vez por error). Un token rechazado (401/403) sí la detiene.
- **Requisitos:** Outlook clásico abierto, en la misma sesión de Windows, y el equipo encendido. Si no, los correos se envían al volver a correr, porque se leen de la carpeta y no se pierden.
- **Sin ventana y que arranque solo al iniciar sesión:** con `config-local.cmd` ya creado, ejecuta una vez `instalar-automatico.cmd`. No pide permisos de administrador: deja un acceso en tu carpeta de Inicio de Windows y arranca el conector oculto, escribiendo en `vigilancia.log` (se archiva al pasar de 1 MB). Si el programa se cae por un error inesperado, se reinicia a los 60 s; si el token es rechazado (código 4) no insiste. `desinstalar-automatico.cmd` lo quita y lo detiene. Para ver qué hace: `type vigilancia.log`.
- **Outlook cerrado:** en segundo plano el conector **no abre Outlook por su cuenta**; avisa y espera a que lo abras. Funciona con la sesión de Windows iniciada, el equipo encendido y Outlook clásico abierto.
- **Dos ventanas a la vez:** si arrancas `vigilar.cmd` mientras el oculto corre, ambos envían lo mismo y la plataforma no duplica nada; conviene dejar solo uno.
- **Probado:** el ciclo con un Outlook simulado y un servidor local. La lectura real de Outlook se probó solo con `--limite`/`--enviar` manuales.
