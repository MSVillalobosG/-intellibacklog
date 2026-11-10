# Conector de Outlook

Lee los correos de asignación de una carpeta de **Outlook de escritorio** (COM, igual que el conector de BACKLOG NAC) y crea los casos en la plataforma. Solo funciona en **Windows con Outlook abierto**; la plataforma en sí corre en el servidor.

Flujo: `Outlook (COM)` → `conector.py` (extrae los datos) → función Edge `ingest-email` (token) → `ingest_assignment_email` → caso con origen «correo». Un mensaje no se procesa dos veces (id del mensaje) ni se duplica una solicitud que ya existe.

## Configuración inicial (una vez)

1. **Servidor** (Supabase): ejecuta las migraciones (incluida `20261105060000_entrada_correo.sql`), define el secreto y despliega:
   ```
   supabase secrets set INGEST_TOKEN=<cadena aleatoria de 32+ caracteres>
   supabase functions deploy ingest-email --no-verify-jwt
   ```
2. **Equipo Windows**: Python 3.10+ y `pip install -r requirements.txt` (instala `pywin32`).
3. Variables (no las guardes en el repositorio):
   ```
   set INGEST_URL=https://<proyecto>.supabase.co/functions/v1/ingest-email
   set INGEST_TOKEN=<el mismo token>
   ```

## Uso (por defecto: buzón `mvillalobos@credicorpcapital.com`, carpeta `Prueba correos`)

```
python conector.py --volcar 3     # 1) ver asunto y cuerpo crudos para ajustar patrones.json
python conector.py --listar       # 2) simulacro: qué datos se extraerían (no envía nada)
python conector.py --enviar       # 3) enviar a la plataforma
```
Opciones: `--cuenta`, `--carpeta` (admite «A/B»), `--desde-dias 7`, `--dueno-fijo usuario`. La cuenta se busca sin distinguir mayúsculas y acepta el nombre sin dominio; si no la encuentra lista las cuentas disponibles.

## Qué se extrae y qué falta confirmar

- **Dueño**: el destinatario «Para» del correo (decisión 3); su usuario es la parte antes de la `@` y **debe coincidir con el usuario del perfil** del analista. Sin coincidencia el caso queda sin asignar.
- **Número de solicitud, aplicación y usuario afectado**: salen de `patrones.json` (expresiones regulares). **Los patrones incluidos son provisionales**: no conozco el formato real de los correos de Helpeople. Usa `--volcar` con un correo real, ajusta los patrones y comprueba con `--listar` antes de `--enviar`. Un correo sin número de solicitud se rechaza (no se inventa).
- La hora de recepción se toma de Outlook y se interpreta como hora de Bogotá.
- Una aplicación que no esté en el catálogo crea el caso sin aplicación enlazada (el líder la corrige).

## Pruebas

`python -m unittest test_extractores -v` (no necesita Outlook). La lectura por COM y el envío **no se han probado**: este entorno es Linux y no hay Outlook ni proyecto Supabase.
