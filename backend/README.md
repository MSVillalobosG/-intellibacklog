# Intellibacklog · Backend

Todo lo que corre del lado del servidor vive en esta carpeta, separado del frontend (`../frontend`). Arquitectura: **frontend React → Supabase (autenticación, API generada, base de datos con RLS y funciones Edge) ← conector de Outlook**. No hay un servidor propio aparte: la «API» es la de Supabase, y las reglas de negocio están en la base de datos.

```
backend/
├── supabase/            Lo que lee la CLI de Supabase (se usa con --workdir backend)
│   ├── config.toml
│   ├── migrations/      Esquema versionado. Las ya aplicadas no se editan: todo cambio es una migración nueva
│   └── functions/       Funciones Edge: admin-users (usuarios y roles) e ingest-email (recepción de correos)
├── scripts/             Herramientas de datos: generar_catalogo.py, migrar_historico.py, xlsx_lector.py,
│                        bootstrap_first_admin.sql (primer administrador) y seed_demo_cases.sql (casos de demostración)
├── tests/               Pruebas de base de datos y rendimiento (PGlite): `pnpm test:db`, `pnpm test:perf`
└── conector-outlook/    Servicio que lee la carpeta de Outlook (Windows) y envía los correos a ingest-email
```

**Comandos de la CLI de Supabase:** se ejecutan desde la raíz del repositorio con `--workdir backend`, por ejemplo
`npx supabase@latest db push --remote --workdir backend` y `npx supabase@latest functions deploy ingest-email --no-verify-jwt --remote --workdir backend`.
(Si prefieres, entra a `backend/` y ejecútalos sin la opción.)

Atajos desde la raíz (necesitan `SUPABASE_ACCESS_TOKEN` cargado): `pnpm backend:migraciones:revisar` (simulacro: lista lo pendiente), `pnpm backend:migraciones:aplicar` y `pnpm backend:funciones:desplegar`. Pruebas: `pnpm test:db`, `pnpm test:perf` y `pnpm test:conector`.

---

## 1. Crear el proyecto gratuito
1. Entra a <https://supabase.com>, crea una cuenta y pulsa **New project** (plan Free).
2. Elige nombre, región y una contraseña de base de datos (guárdala; no se usa en el frontend).
3. En **Project Settings → API** copia la **Project URL** y la clave pública (**publishable** `sb_publishable_…`, o la `anon` en proyectos antiguos).
4. En **Authentication → Providers → Email** deja activado el correo y **desactiva "Allow new users to sign up"** (sin registro público).

## 2. Ejecutar la migración
- Panel web: **SQL Editor** → ejecuta, **en este orden**, los archivos de `backend/supabase/migrations/`: `20261028000000_init_intellibacklog.sql`, `20261105000000_modelo_n2.sql` y `20261105010000_catalogo_base.sql` (catálogo de aplicaciones, proveedores y 903 causas raíz; es idempotente). El tercero está generado desde el Excel con `python3 -I backend/scripts/generar_catalogo.py "exel/Backlog Soporte Aplicaciones (1).xlsx"`; no lo edites a mano. Después ejecuta `20261105020000_vistas_analista.sql` (vista `case_list` de las bandejas) `20261105030000_herramientas_lider.sql` (inconsistencias, tablero, vista completa y analistas asignables) y `20261105040000_importaciones.sql` (importaciones y migración del histórico).
- O con la CLI: `supabase link --project-ref <ref>` y `supabase db push` (desde `backend/`, o con `--workdir backend`).

## 3. Crear el primer administrador
Sigue las instrucciones de `backend/scripts/bootstrap_first_admin.sql` (usuario en Authentication → Users + script). Los demás usuarios se crean desde **Gestión de usuarios** en la aplicación.

## 4. Publicar la Edge Function de administración
```
supabase functions deploy admin-users
```
`SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` los inyecta Supabase en la función; **no** los pongas en el frontend ni en `.env`.

## 5. Configurar el frontend
```
cd frontend
cp .env.example .env     # completa VITE_SUPABASE_URL y VITE_SUPABASE_PUBLISHABLE_KEY
pnpm dev
```
Sin esas variables la aplicación arranca en **modo demostración** (datos locales, sin login).

## 6. Datos de prueba (opcional)
`backend/scripts/seed_demo_cases.sql` crea 40 casos ficticios (`is_demo = true`, origen `demo`) para dos analistas existentes (correos `analista1@ejemplo.com` y `analista2@ejemplo.com`; cámbialos en el script). Cubre todos los estados, escalamientos, cierres completos e incompletos e inconsistencias. Es idempotente y no son datos productivos.

## Pruebas
- `pnpm install && pnpm test:db` (desde la raíz): aplica todas las migraciones en PostgreSQL local (PGlite) con `auth.uid()` simulado y comprueba RLS, triggers, reglas de negocio, auditoría, catálogo base y casos de demostración. **No sustituye** una prueba en un proyecto Supabase real.

## Modelo de seguridad
- Identidad: siempre `auth.uid()` del JWT; el frontend nunca envía quién es el actor.
- `authenticated` solo recibe los privilegios mínimos (columnas actualizables explícitas). La auditoría no tiene INSERT/UPDATE/DELETE para clientes y además está protegida con triggers que bloquean modificaciones.
- Roles: `ANALYST_N2` (sus casos), `LEADER_N2` (todos los casos, asigna y consulta trazabilidad; no gestiona), `ADMIN` (usuarios y roles; **no** ve casos por defecto).
- "Equipo" del líder = todos los casos: aún no existe una tabla de equipos.

## Fase 2: acceso por nombre de usuario
Hoy el acceso es por correo. Para aceptar `username` sin exponer correos: una Edge Function recibe `{username, password}`, resuelve el correo con la service role en el servidor, llama a `signInWithPassword` y devuelve solo la sesión. `AuthProvider.signIn` ya concentra ese punto.

## Pendiente / limitaciones
- No hay importador de casos (Excel/Helpeople); los casos se crean por SQL o por el rol con `cases.create` (sin pantalla aún).
- No hay pantalla de reasignación de casos ni de reportes; el líder consulta, la asignación existe en la base (`update cases set owner_id`).
- Sin tipos TypeScript generados desde la base (`supabase gen types`).
- Contraseñas temporales: el administrador las define al crear la cuenta; falta flujo de recuperación/cambio de contraseña.


## Migración del histórico (una sola vez, en local)

1. Aplica las migraciones y el catálogo, y crea los perfiles de los analistas: el **usuario** de cada perfil debe coincidir con DUEÑO DEL CASO del Excel (en minúsculas). Un dueño sin perfil deja el caso sin asignar y guarda el usuario original en `legacy_owner` (con la marca `dueno_sin_perfil`).
2. Genera los lotes: `python3 -I backend/scripts/migrar_historico.py "exel/Backlog Soporte Aplicaciones (1).xlsx"`. Lee solo la hoja CASOS (nunca la oculta de ~680 MB) y escribe en `backend/scripts/salida-migracion/` (ignorada por git: contiene datos reales): `lote-NNN.sql` (200 casos cada uno), `informe-previo.txt/.json` (filas leídas, a migrar, rechazadas con motivo y advertencias por fila) y `99-informe-final.sql`.
3. Ejecuta los lotes **en orden** (psql o SQL Editor de Supabase) y luego `99-informe-final.sql`. Se puede repetir sin duplicar: un caso que ya existe no se toca.
4. Revisa en la plataforma **Inconsistencias**: sin responsable, cerrados sin causa raíz, causas sin mapear, estados inferidos y diferencias con Helpeople.

Reglas: el ID repetido migra solo la primera fila y la segunda queda en el informe; las observaciones se conservan completas como un evento «importación»; la causa raíz original se guarda siempre y solo se enlaza al catálogo si coincide (sin tildes ni mayúsculas) con «Causa Final» y luego con «Causa Raíz Detalle» de la misma aplicación; los cerrados en Helpeople sin estado de gestión entran como «Cerrada» con la marca `estado_inferido_migracion`; los cierres migrados no pasan la validación de cierre (solo los cierres nuevos); las fechas sin hora se guardan a las 00:00 de Bogotá y se muestran solo como fecha (marca `fechas_sin_hora`); no se inventan fechas ni tiempos.
Prueba local con el Excel real: `node backend/tests/migracion-historico-test.mjs` (se omite si no hay lotes).

## Importaciones desde la plataforma (líder)

En **Importaciones** el líder sube el reporte de Helpeople (Base SN1, `.xlsx` o `.csv`) y el catálogo «Causa Raíz Nueva». Se procesan en lotes de 500 con barra de avance y cada carga queda registrada con sus conteos y errores por fila. Parámetros (administrador): `helpeople_unregistered_mode` (`sin_registrar` o `crear`) y `helpeople_owner_column` (`USUARIO RADICA` o `USUARIO RESPONSABLE OT`): una solicitud que no existe se considera «de N2» si esa columna coincide con el usuario de un analista activo; las demás se omiten.

## Proyecto conectado y configuración de Auth aplicada

- **Proyecto:** `whtskxleajxbwqmlsufo` (us-east-1). Tiene las 10 migraciones y la función `admin-users` desplegada (`verify_jwt = true`). `ingest-email` todavía no está desplegada.
- **Auth** (aplicado con la API de administración):

| Opción | Valor |
|---|---|
| Registro público (`disable_signup`) | desactivado |
| Correo y contraseña | activos |
| Confirmación automática por correo (`mailer_autoconfirm`) | apagada: las cuentas se crean confirmadas desde el panel o desde `admin-users` |
| Contraseña mínima | 10 caracteres |
| `site_url` | `http://localhost:5175` |
| URL de redirección permitidas | `http://localhost:5175/**` |

- **Al publicar el frontend en un dominio:** cambia `site_url` y agrega `https://<dominio>/**` a las URL de redirección (*Authentication → URL Configuration*). Si no, los enlaces de restablecer contraseña apuntarán a localhost.
- **Primer administrador:** `bootstrap_first_admin.sql`. Se niega si ya existe un ADMIN o si la cuenta no existe en Auth.
