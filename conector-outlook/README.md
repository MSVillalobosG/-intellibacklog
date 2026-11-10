# Conector de Outlook

Lee los correos de asignación de una carpeta de **Outlook de escritorio** (COM, igual que el conector de BACKLOG NAC) y crea los casos en la plataforma. Solo funciona en **Windows con Outlook abierto**; la plataforma en sí corre en el servidor.

Flujo: `Outlook (COM)` → `conector.py` (extrae los datos) → función Edge `ingest-email` (token) → `ingest_assignment_email` → caso con origen «correo». Un mensaje no se procesa dos veces (id del mensaje) ni se duplica una solicitud que ya existe.

## Configuración inicial (una vez)

1. **Servidor** (Supabase): ejecuta las migraciones (incluida `20261110000000_correo_asignacion.sql`), define el secreto y despliega:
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
python conector.py --listar       # 1) simulacro: qué datos se extraerían (no envía nada)
python conector.py --enviar       # 2) enviar a la plataforma
python conector.py --volcar 3     # si algo no se extrae bien: ver asunto y cuerpo crudos
```
Opciones: `--cuenta`, `--carpeta` (admite «A/B»), `--desde-dias 7`, `--dueno-fijo usuario`. La cuenta se busca sin distinguir mayúsculas y acepta el nombre sin dominio; si no la encuentra lista las cuentas disponibles.

## Qué se extrae (formato real del correo de Helpeople)

| Dato | De dónde sale | Dónde queda en el caso |
|---|---|---|
| Número de **solicitud** | Asunto «Asignación de Servicio No. 515752» | `IDSOLICITUD` (obligatorio: sin él el correo se rechaza) |
| Número de **orden de servicio** | Cuerpo «la orden de servicio No.514911 ha sido asignada…» | `order_number` |
| Usuario afectado, teléfono, ubicación | Líneas `Usuario:`, `Teléfono:`, `Ubicación:` | datos de la solicitud original |
| Descripción | Texto tras «Descripción de la solicitud:» hasta «Para ir a la Solicitud» | descripción; el **asunto del caso** es la descripción sin el saludo (el analista lo puede editar) |
| Dueño | Destinatario «Para» (usuario = parte antes de la `@`); si no coincide con un perfil, el nombre del saludo «Estimado(a), …» contra el nombre del perfil | responsable; si no hay coincidencia queda sin asignar |
| Fecha de recepción | Hora de recepción de Outlook, tomada como hora de Bogotá | recepción por SN2 |

- La **aplicación no viene en el correo**: el caso nace sin aplicación y se completa cuando se importa el reporte de Helpeople (que sí la trae).
- Asumo que el número del **asunto** es la solicitud y el del **cuerpo** la orden de servicio: en el Excel ambas series están en el mismo rango y se parecen (la orden es unos cientos menos que la solicitud), igual que 515752 y 514911. **Confírmalo.**
- Los patrones están en `patrones.json` por si el formato cambia.

## Pruebas

`python -m unittest test_extractores -v` (no necesita Outlook). La lectura por COM y el envío **no se han probado**: este entorno es Linux y no hay Outlook ni proyecto Supabase.
