# Intellibacklog N2

Plataforma web que reemplaza el Excel «Backlog Soporte Aplicaciones» del equipo de Soporte de Aplicaciones Nivel 2: casos por analista, historial que nadie puede editar, tablero y vista completa para el líder, inconsistencias con Helpeople, importaciones y exportación a Excel.
**Complementa a Helpeople**: no crea, asigna ni cierra solicitudes allí.

## Qué incluye

| Para | Funciones |
|---|---|
| **Analista N2** | Bandejas (Mis casos asignados, pendientes, escalados, resueltos y cerrados) con búsqueda, filtros, orden, paginación y semáforo de plazo; ficha del caso con acciones (novedad, cambio de estado, escalar al proveedor con ticket, respuesta del proveedor, escalar a N3, asistente de cierre) e historial; trazabilidad de sus casos; exportar sus casos. |
| **Líder N2** | Todo lo del analista sobre el equipo, más: tablero con indicadores, vista completa con las 26 columnas del Excel, bandeja de inconsistencias, reasignar, reabrir y anular con motivo, importar el reporte de Helpeople y el catálogo de causa raíz, exportar a Excel (hojas CASOS, Resumen e Historial). |
| **Administrador** | Usuarios y roles, catálogos (aplicaciones, proveedores, estados de gestión, tipos de error, causas raíz) y parámetros. **No ve casos.** |

Sin las variables de Supabase la aplicación arranca en **modo demostración** (datos en el navegador, sin inicio de sesión, usuario «Analista Demo»).

## Estructura

```
frontend/   React 19 + TypeScript + Vite + MUI + Tailwind (puerto 5174)
  src/features/{auth,cases,leader,admin,export,users}   módulos por función
  e2e/                                                    pruebas de extremo a extremo (Playwright)
backend/    todo el lado del servidor (ver backend/README.md)
  supabase/       migraciones SQL versionadas y funciones Edge (lo que lee la CLI de Supabase)
  scripts/        herramientas de datos, primer administrador y casos de demostración
  tests/          pruebas de base de datos y rendimiento
  conector-outlook/   lectura automática de correos de Outlook (Windows)
docs/AVANCE.md   registro por fase, decisiones, equivalencias de nombres y tabla de cumplimiento
exel/       Excel original (no se versiona; datos reales)
```

## Puesta en marcha

1. `pnpm install` en la raíz y en `frontend/` (el repositorio usa **pnpm**).
2. Modo demostración: `pnpm --dir frontend dev` → http://localhost:5174.
3. Con Supabase: crea el proyecto, ejecuta las migraciones en orden, crea el primer administrador, despliega la función `admin-users` y copia `frontend/.env.example` a `frontend/.env` con `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` (**nunca** la clave `service_role`). Pasos detallados en [supabase/README.md](supabase/README.md).
4. Carga de datos: catálogo base (migración generada desde el Excel), casos de demostración opcionales (`backend/scripts/seed_demo_cases.sql`) y migración del histórico con `supabase/scripts/migrar_historico.py`.

## Verificación

| Comando | Qué comprueba |
|---|---|
| `pnpm lint` · `pnpm build` | ESLint y chequeo de tipos + compilación |
| `pnpm --dir frontend test` | Pruebas unitarias (reglas de cierre, semáforo, lectura de archivos, exportación) |
| `pnpm test:db` | Migraciones, RLS, triggers, reglas de negocio, catálogo, importaciones y migración del histórico en PostgreSQL local (PGlite) |
| `pnpm test:conector` | Extracción de los correos de Outlook y estado de la vigilancia (Python, sin Outlook) |
| `pnpm test:perf` | 20.000 casos y 100.000 eventos: tiempos de las consultas principales |
| `pnpm --dir frontend e2e` | Flujos completos en el navegador (requiere `npx playwright-core install chromium`) |

Las pruebas de base de datos y de navegador usan PostgreSQL local con `auth.uid()` simulado y respuestas HTTP simuladas: **validan el código y las reglas, pero no sustituyen una prueba contra un proyecto Supabase real**, que está pendiente.

## Seguridad en pocas líneas

- Toda regla importante vive en la base de datos: RLS en todas las tablas, privilegios por columna, validación de cierre, campos calculados por triggers e historial de solo inserción. La interfaz solo replica las validaciones para dar buena experiencia.
- El analista solo ve y edita sus casos (y solo mientras están abiertos); nadie borra casos ni edita el historial; los catálogos se desactivan, no se borran.
- No hay claves privilegiadas en el navegador; la creación de usuarios pasa por una función Edge que verifica que quien llama sea administrador.
- Los datos de demostración y de prueba son ficticios.

## Estado y pendientes

Ver la tabla de cumplimiento al final de [docs/AVANCE.md](docs/AVANCE.md). Fuera de alcance por ahora (solo diseñado): lectura automática de correos de Outlook (existe `ingest_assignment_email` y la tabla `processed_emails`), asistente de IA para el mensaje de cierre (botón detrás de `VITE_INTELLIASSIST_ENABLED`) y aprendizaje de reglas a partir del historial.
