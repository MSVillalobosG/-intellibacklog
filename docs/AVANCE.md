# Avance de IntelliBacklog N2

Registro por fase: qué se hizo, archivos tocados, pruebas ejecutadas y pendientes.
Las pruebas de base de datos corren en PostgreSQL local (PGlite) con `auth.uid()` simulado; **ninguna se ha ejecutado contra un proyecto Supabase real**.

## Decisiones aprobadas

| # | Decisión |
|---|---|
| 1 | Tablas existentes y nuevas en inglés; la interfaz sigue en español (equivalencias abajo). |
| 2 | Nuevo estado de gestión «Pendiente Ejecución Operadores» (categoría `pendiente_tercero`). «Escalado al proveedor» se normaliza a «Escalado Al Proveedor». |
| 3 | Dueño del caso en la migración: el valor de la columna DUEÑO DEL CASO del Excel, sin recalcular. Los 199 sin dueño quedan sin asignar y aparecen en inconsistencias. En casos nuevos: destinatario del correo. Columna de Helpeople configurable (`helpeople_owner_column`). |
| 4 | La inconsistencia es la regla 9 en ambas direcciones. Los casos cerrados en Helpeople sin estado de gestión se migran como «Cerrada» con la marca `estado_inferido_migracion`. |
| 5 | La validación de cierre aplica solo a cierres nuevos. Los casos migrados que ya venían cerrados entran sin los campos (marca de migración) y salen en la bandeja de inconsistencias. |
| 6 | Causa raíz del histórico: se guarda siempre el texto original (`root_cause_original`); se enlaza el código solo si coincide (normalizado) con «Causa Final» y luego con «Causa Raíz Detalle» de la misma aplicación; si no, `root_cause_unmapped`. |
| 7 | Catálogo único por (aplicación, código, causa final). Filas sin «Causa Final»: respaldo con «Causa Raíz Detalle 2» o «Detalle»; si todo está vacío, no se carga y se reporta. |
| 8 | Tabla de equivalencias de nombres de aplicación. «PIP Corfi» y «SET-FX Corfi» son aplicaciones. |
| 9 | El administrador no ve casos. El líder gestiona, reasigna, reabre y anula. |
| 10 | ExcelJS para exportar. |
| 11 | Histórico: script local por lotes. Reporte de Helpeople: desde la pantalla del líder, solo solicitudes existentes o asignadas a N2. |
| 12–14 | Observaciones migradas completas (el límite de 1.000 caracteres es solo para novedades nuevas); fechas migradas sin hora se guardan sin inventarla; ID duplicado: se migra la primera fila y la segunda va al informe de rechazados. |

Valores por defecto (decisiones C.10 sin confirmar), guardados en `app_parameters`: días sin gestión = 5, días sin respuesta del proveedor = 5, horas «por vencer» = 48, tiempo de solución en **minutos calendario**, primera respuesta SN2 = primer evento hecho por un usuario, prioridad la define el analista, solicitudes de Helpeople desconocidas = «sin registrar».

## Equivalencias de nombres (especificación → base de datos)

| Especificación | Tabla / campo |
|---|---|
| `areas` | `areas` |
| `perfiles` | `profiles` (+ `user_roles`, `roles`, `role_permissions`) |
| `proveedores` | `providers` |
| `aplicaciones` | `applications` (+ `application_aliases`) |
| `estados_gestion` | `management_statuses` |
| `tipos_error` | `error_types` |
| `catalogo_causa_raiz` | `root_cause_catalog` |
| `casos` | `cases` (datos del caso) + `case_management` (gestión, 1 a 1) |
| `caso_eventos` | `case_audit_log` |
| `helpeople_solicitudes` | `helpeople_requests` |
| `importaciones` | `imports` |
| `parametros` | `app_parameters` |
| `correos_procesados` | `processed_emails` |
| eventos `creacion`, `cambio_estado`, `cambio_campo`, `novedad`, `escalado_proveedor`, `respuesta_proveedor`, `escalado_n3`, `reasignacion`, `cierre`, `reapertura`, `anulacion`, `importacion` | `CASE_CREATED`, `STATUS_CHANGED`, `FIELD_CHANGED`, `NOVELTY`, `PROVIDER_ESCALATED`, `PROVIDER_RESPONSE`, `ESCALATED`, `ASSIGNED`/`REASSIGNED`, `CASE_CLOSED`, `CASE_REOPENED`, `CASE_VOIDED`, `IMPORTED` |
| `numero_solicitud`, `ticket_proveedor`, `aplicacion_id`, `responsable_id`, `asunto` | `request_id`, `provider_service_number`, `application_id`, `owner_id`, `subject` |
| `estado_gestion_id`, `tipo_error_id`, `causa_raiz_id`, `estado_helpeople` | `management_status_id`, `error_type_id`, `root_cause_id`, `case_management.case_status` |
| `fecha_recepcion`, `fecha_vencimiento`, `cumple_sla`, `origen` | `received_at`, `due_date`/`due_at`, `sla_met`, `origin` |

## Cifras reales del Excel (corrigen C.1)

Leído en streaming (hojas CASOS, Base SN1, parametros y Causa Raíz Nueva); no se copió ningún dato de clientes.

- Filas con IDSOLICITUD en CASOS: **1.958**, con **1.957 IDs únicos** (1 duplicado).
- Catálogo «Causa Raíz Nueva»: **904 filas de datos** (905 con el encabezado), **877 códigos únicos**, 12 pares (aplicación, código) repetidos, 47 sin «Causa Final».
- Estado Helpeople (ESTADO CASO): Cerrada 1.869, Suspendida 52, Abierta 27, Anulada 6, Aceptada 1.
- Estado de gestión vacío: 532 casos (528 cerrados en Helpeople). Casos cerrados en Helpeople con gestión distinta de «Cerrada»: 479. Diferencias entre ESTADO CASO y ESTADO: 53.
- Causa raíz vacía: **317** casos (231 de ellos cerrados en Helpeople). Solo 533 de las 1.641 causas escritas coinciden con «Causa Final» y unas 1.000 con «Causa Raíz Detalle».
- Dueño del caso: 7 usuarios distintos y 199 filas sin dueño. Observaciones: 206 pasan de 1.000 caracteres (máximo 12.219).
- Estados de gestión usados: se añade «Pendiente ejecución operadores» (5) y «Escalado al proveedor» con otra mayúscula (3).
- Aplicaciones: nombres distintos entre CASOS y catálogo (ORION/Orion, CALYPSO Corfi/Calypso, E-TRADING/Etrading/ETRADING, SET-FX/Set Fx, X-TREAM/XSTREAM, NEFFI/Neffi) y dos que no están en el catálogo (PIP Corfi, SET-FX Corfi).
- Las demás cifras de C.1 (aplicaciones, estados Helpeople, primera entrega 1.433/518, grupo 1.306/343) coinciden con el Excel.

## Fase 0 — Auditoría y plan (sin cambios de archivos)

Aprobada con las decisiones de arriba.

## Fase 1 — Modelo de datos, permisos e historial

**Qué se hizo**
- Migración `20261105000000_modelo_n2.sql` (no edita la anterior): áreas, catálogos (proveedores, aplicaciones y equivalencias, estados de gestión, tipos de error, estados de Helpeople, causas raíz), parámetros, importaciones, solicitudes de Helpeople y correos procesados; columnas nuevas en `cases` y `case_management`; unicidad por área; sin borrado de casos.
- Reglas en la base: cierre con campos obligatorios, reapertura solo del líder con motivo (conserva el cierre anterior en el historial), anulación con motivo, escalamiento al proveedor con ticket, causa raíz del catálogo de la aplicación del caso, catálogos validados (nombre o id, sin tildes ni mayúsculas).
- Campos calculados por triggers/funciones (el cliente no puede escribirlos): última gestión, primera respuesta SN2, fecha de cierre, tiempo de solución (minutos calendario), proveedor, grupo y texto de causa raíz, fecha de recepción, estado de la lista del caso, fecha y marca de N3, respuesta del proveedor.
- Procedimientos: `add_case_note`, `register_provider_response`, `escalate_to_n3`, `reopen_case`, `void_case`.
- Permisos nuevos y RLS en todas las tablas nuevas. Privilegios de columna: el analista solo escribe los campos de gestión permitidos.
- Frontend (compatibilidad): `supabaseCasesRepository.ts` calcula los cambios contra el caso guardado, usa los procedimientos para novedad y N3, muestra el mensaje de las reglas de la base y rechaza editar campos calculados. `CaseStatus` suma `Escalado`, `Cerrado`, `Anulado`.
- Script `pnpm test:db` en la raíz; `@electric-sql/pglite` como devDependency raíz.

**Archivos**: `supabase/migrations/20261105000000_modelo_n2.sql`, `supabase/tests/local-rls-test.mjs` (reescrito), `supabase/seed_demo_cases.sql` (conflicto por `(area_id, request_id)`), `frontend/src/features/cases/data/supabaseCasesRepository.ts`, `frontend/src/features/cases/types/SupportCase.ts`, `package.json`, `.gitignore`, `docs/AVANCE.md`.

**Pruebas**: `pnpm test:db` 121/121; `npx eslint .`, `npx tsc -b` y `npx vite build` sin errores.

**Pendiente de esta fase / para fases siguientes**
- La ficha todavía muestra campos que ahora son de solo lectura y la causa raíz como texto libre; se rehace en la Fase 3 (la causa raíz se elegirá del catálogo).
- Vista de inconsistencias (regla 9) y tablero: Fase 5. Catálogo de aplicaciones/proveedores/causas raíz: Fase 2 (hoy solo hay estados, tipos de error y parámetros).
- Tiempo de solución en horario hábil: solo está el modo calendario.
- Sin ejecutar contra Supabase real.

## Fase 2 — Catálogos y datos de demostración

**Qué se hizo**
- `supabase/scripts/xlsx_lector.py` (lector .xlsx con biblioteca estándar; nunca abre la hoja oculta de ~680 MB) y `supabase/scripts/generar_catalogo.py`, que genera la migración `20261105010000_catalogo_base.sql`: **7 proveedores, 27 aplicaciones, 3 equivalencias y 903 causas raíz**. Es idempotente (`on conflict do nothing`) y no contiene datos de clientes.
- Hallazgo: las «905» causas son **903 reales**: la hoja trae 904 filas de datos y una está vacía. 46 filas no tenían «Causa Final» y usan «Causa Raíz Detalle 2» o «Detalle» como respaldo (decisión 7); la fila vacía se reporta como omitida. No hay repetidos por (aplicación, código, causa final).
- Aplicaciones: el nombre oficial es el de la hoja CASOS. `normalize_text` ya resuelve mayúsculas, tildes, espacios y guiones (ORION/Orion, NEFFI/Neffi, E-TRADING/Etrading/ETRADING, SET-FX/Set Fx); la tabla de equivalencias guarda las que no resuelve sola: Calypso → CALYPSO Corfi, XSTREAM → X-TREAM, LinkWord → LINKWORK. «PIP Corfi» y «SET-FX Corfi» existen como aplicaciones. Proveedores por aplicación según la hoja `parametros` (NASDAQ, ITC, SCRIPTIA, DATA IFX, LINKPORT, IDEA, DAVINCI); las demás se configuran desde administración.
- `supabase/seed_demo_cases.sql` reescrito: 40 casos ficticios idempotentes (8 estados de gestión, 3 recién asignados, 4 escalados al proveedor, 1 al administrador, 2 a N3, 19 cerrados —16 completos, 3 incompletos—, 15 aplicaciones, 2 sin dueño, 1 anulado, e inconsistencias: cerrado↔abierto/suspendido en ambos sentidos, vencidos abiertos, sin gestión y escalados sin respuesta). El historial solo tiene creación y asignación: no se inventan eventos.

**Archivos**: `supabase/scripts/xlsx_lector.py`, `supabase/scripts/generar_catalogo.py`, `supabase/migrations/20261105010000_catalogo_base.sql`, `supabase/seed_demo_cases.sql`, `supabase/tests/catalog-seed-test.mjs`, `supabase/tests/local-rls-test.mjs`, `supabase/README.md`, `package.json`.

**Pruebas**: `pnpm test:db` → 121/121 (modelo y RLS) + 28/28 (catálogo y demostración), con las tres migraciones aplicadas en orden y el seed ejecutado dos veces.

**Pendiente**
- El mapeo de la causa raíz del histórico (texto original → catálogo) se hace en la migración del histórico (Fase 6); la hoja CASOS trae textos que casi nunca coinciden con «Causa Final» (533 de 1.641).
- Pantalla de administración de catálogos: Fase 8.
