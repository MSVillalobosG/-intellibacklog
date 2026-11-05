# Intellibacklog + Supabase

## 1. Crear el proyecto gratuito
1. Entra a <https://supabase.com>, crea una cuenta y pulsa **New project** (plan Free).
2. Elige nombre, región y una contraseña de base de datos (guárdala; no se usa en el frontend).
3. En **Project Settings → API** copia la **Project URL** y la clave pública (**publishable** `sb_publishable_…`, o la `anon` en proyectos antiguos).
4. En **Authentication → Providers → Email** deja activado el correo y **desactiva "Allow new users to sign up"** (sin registro público).

## 2. Ejecutar la migración
- Panel web: **SQL Editor** → ejecuta, **en este orden**, los archivos de `supabase/migrations/`: `20261028000000_init_intellibacklog.sql`, `20261105000000_modelo_n2.sql` y `20261105010000_catalogo_base.sql` (catálogo de aplicaciones, proveedores y 903 causas raíz; es idempotente). El tercero está generado desde el Excel con `python3 -I supabase/scripts/generar_catalogo.py "exel/Backlog Soporte Aplicaciones (1).xlsx"`; no lo edites a mano. Después ejecuta `20261105020000_vistas_analista.sql` (vista `case_list` de las bandejas) y `20261105030000_herramientas_lider.sql` (inconsistencias, tablero, vista completa y analistas asignables).
- O con la CLI: `supabase link --project-ref <ref>` y `supabase db push`.

## 3. Crear el primer administrador
Sigue las instrucciones de `supabase/bootstrap_first_admin.sql` (usuario en Authentication → Users + script). Los demás usuarios se crean desde **Gestión de usuarios** en la aplicación.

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
`supabase/seed_demo_cases.sql` crea 40 casos ficticios (`is_demo = true`, origen `demo`) para dos analistas existentes (correos `analista1@ejemplo.com` y `analista2@ejemplo.com`; cámbialos en el script). Cubre todos los estados, escalamientos, cierres completos e incompletos e inconsistencias. Es idempotente y no son datos productivos.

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
