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

## Fase 3 — Ficha del caso y acciones del analista

**Qué se hizo**
- Encabezado de la ficha con 8 datos: aplicación, ticket del proveedor, usuario afectado, prioridad, estado de gestión, **estado en Helpeople**, **plazo con semáforo** (vencido / vence hoy / vence en 2 días / al día) y responsable.
- Barra de **acciones rápidas** (`CaseActionsBar`): agregar novedad (máx. 1.000 caracteres), cambiar estado, escalar al proveedor (exige ticket), respuesta del proveedor (solo si está escalado), escalar a N3 (una sola vez) y cerrar caso. Cada botón deshabilitado explica por qué (tooltip).
- **Asistente de cierre**: lista en vivo qué falta (regla 5), con tipo de error, causa raíz del catálogo de la aplicación (buscador agrupado por Tecnológico / No tecnológico) y los campos Sí/No; no deja cerrar hasta completarlos y muestra tal cual el mensaje si la base rechaza el cierre.
- Pestañas **Gestión** (formulario) e **Historial** (línea de tiempo con autor, fecha y valores anterior/nuevo).
- Formulario de gestión adaptado: estados y tipos de error salen del catálogo (ya no se agregan a mano); campos calculados (fechas, tiempo de solución, proveedor, N3, grupo de causa raíz, estado en Helpeople) son de solo lectura; ticket del proveedor y causa raíz del catálogo son editables. El formulario envía solo lo que cambió.
- Reglas puras en `caseRules.ts` (cierre, semáforo con día de Bogotá, tiempo de solución) con **11 pruebas unitarias** (`pnpm test` en `frontend`, Vitest como devDependency nueva).
- Repositorio: `getCatalogs`, `getRootCauses` y `runAction` (Supabase y demostración). El modo demostración sigue funcionando con las mismas acciones, estados del catálogo y 4 causas raíz ficticias.
- Permisos de interfaz nuevos en `roles.ts`. El líder (`cases.manage.team`) edita cualquier caso; el analista solo los suyos y abiertos (la base lo exige también).

**Archivos**: nuevos `CaseActionsBar.tsx`, `CaseTimeline.tsx`, `caseRules.ts`, `caseRules.test.ts`, `demoCatalogs.ts`; modificados `CaseDetailPage.tsx`, `CaseManagementForm.tsx` (reescrito sobre los mismos componentes visuales), `casesRepository.ts`, `supabaseCasesRepository.ts`, `demoAssignedCasesRepository.ts`, `repositoryTypes.ts`, `SupportCase.ts`, `caseDisplay.ts`, `caseFields.ts`, `roles.ts`, `package.json`.

**Pruebas**: `pnpm test` 11/11; `eslint`, `tsc -b` y `vite build` sin errores. Navegador (Playwright con scripts temporales, aún no están en el repositorio; se consolidan en la Fase 8): modo demostración 20/20 (novedad, escalamientos, asistente de cierre, historial y persistencia tras recargar) y modo Supabase **simulado por HTTP** 8/8 (las acciones llaman a los procedimientos correctos, el ticket se guarda antes del estado, el rechazo de la base se muestra y guardar envía solo los campos cambiados). Eso valida el código del cliente, no el servicio real.

**Pendiente / notas**
- `caseManagementCatalogs.ts` quedó **sin uso** (los catálogos ahora vienen de la base). Propongo eliminarlo; no lo borré porque pediste confirmación antes de borrar archivos.
- Reabrir y anular desde la interfaz (solo líder): Fase 5. La edición de la gestión por el líder funciona en la ficha, pero su vista de equipo y la reasignación llegan en la Fase 5.
- Si el caso no tiene aplicación, la lista de causas raíz queda vacía y el cierre no es posible (la base lo exige); un caso sin aplicación se corrige con el líder.

## Fase 4 — Vistas del analista

**Qué se hizo**
- Migración `20261105020000_vistas_analista.sql`: vista `case_list` (`security_invoker`, respeta la RLS de quien consulta) con el caso, la gestión y el responsable en una sola fila, el **semáforo de plazo calculado en la base** (`due_status`: vencido, hoy, dos_dias, al_dia, sin_fecha, en hora de Bogotá; un plazo solo con fecha vence al final de ese día; los casos cerrados o anulados no tienen plazo) y `priority_rank` para ordenar por prioridad. Índices por responsable+estado, última gestión y fecha de auditoría.
- Cuatro vistas, cada una un filtro sobre el estado de la lista (que sigue a la categoría del estado de gestión): **Mis casos asignados** (Asignado y En gestión = diagnóstico), **Casos pendientes** (pendiente de tercero), **Casos escalados** (al proveedor o al administrador) y **Resueltos y cerrados** (cerrados y anulados). Los contadores del menú y los resultados usan el mismo filtro y son coherentes (comprobado en el navegador).
- **Paginación, orden, búsqueda y filtros del lado del servidor**: búsqueda por número, asunto, aplicación y usuario (con pausa de 350 ms y texto saneado), estado de gestión, prioridad, aplicación (del catálogo) y **plazo**; total exacto desde la base; columnas ordenables incluida **Plazo**. Los filtros viajan en la URL.
- Indicadores (activos, pendientes de respuesta, próximos a vencer y vencidos) con **conteos de la base** (consultas `head`), no calculados en el navegador. «Próximos a vencer» ya no es «—»: son los casos que vencen hoy o en 2 días, con el plazo de Helpeople.
- **Trazabilidad de mis casos** con filtros por fecha (días de Bogotá) y tipo de evento (novedades, cambios de estado, escalamientos y respuestas, cierres/reaperturas/anulaciones, asignaciones, otros) y paginación en el servidor.
- El modo demostración implementa la misma interfaz en memoria.

**Archivos**: `supabase/migrations/20261105020000_vistas_analista.sql`, `supabase/tests/local-rls-test.mjs`, `supabase/README.md`; frontend: `caseViews.ts`, `caseDisplay.ts`, `repositoryTypes.ts`, `casesRepository.ts`, `supabaseCasesRepository.ts`, `SupportCase.ts`, `CaseBadges.tsx`, `AssignedCasesTable.tsx`, `AssignedCasesFilters.tsx`, `CaseKpis.tsx`, `AssignedCasesPage.tsx`, `TraceabilityPage.tsx`, `AdminLayout.tsx`.

**Pruebas**: `pnpm test:db` 130/130 (incluye la vista: visibilidad por rol, semáforo de plazo y filtrar/ordenar/paginar) + 28/28; `pnpm test` 11/11; `eslint`, `tsc -b` y `vite build` sin errores. Navegador: demostración 10/10 (contadores = resultados en las 4 vistas, búsqueda, limpiar filtros, filtro de plazo) y Supabase **simulado por HTTP** 12/12 (la bandeja pide al servidor vista, orden, límite, offset, búsqueda saneada, plazo y aplicación; el total y el menú salen de la respuesta; la trazabilidad filtra por fecha y tipo). Eso valida el cliente, no el servicio real ni el rendimiento con 20.000 casos.

**Pendiente / notas**
- `caseIndicators.ts` quedó **sin uso**; propongo eliminarlo junto con `caseManagementCatalogs.ts` (esperando tu confirmación).
- La prueba de rendimiento con 20.000 casos se hará en la Fase 8 (requiere el volumen cargado).
- La búsqueda usa `ilike`; con muchos casos conviene un índice `pg_trgm`, que se evaluará con el volumen real.

## Fase 5 — Herramientas del líder

**Qué se hizo**
- Migración `20261105030000_herramientas_lider.sql` (todo `security invoker`, respeta la RLS):
  - **Vista `case_full`**: las 26 columnas del Excel y las nuevas, planas. «ESTADO» se unifica con «ESTADO CASO» y conserva el valor original de Base SN1 cuando se importe (`helpeople_requests.order_status`).
  - **Vista `case_inconsistencies`** (regla 9, una fila por caso y motivo, con umbrales de `app_parameters`): cerrado↔abierto/suspendido en Helpeople (ambos sentidos), cerrado sin causa raíz, cierre incompleto, causa sin mapear, estado inferido en migración, abierto sin gestión, escalado al proveedor sin respuesta, vencido y abierto, y **sin responsable** (decisión 3).
  - **Función `dashboard_metrics`**: abiertos, vencen hoy o mañana, vencidos, cerrados en el mes, % SLA, % primera entrega, % tecnológico / no tecnológico, % cerrados sin causa raíz, casos que afectaron al cliente, minutos de indisponibilidad, carga por analista, casos por aplicación, top 10 causas raíz y tendencia mensual. Filtros por fecha de recepción, aplicación y analista; los anulados no cuentan.
  - **Función `list_assignable_analysts`** (solo con permiso de asignar).
- Pantallas del líder, con menú propio (grupo «Líder») y rutas protegidas por permiso: **Tablero** (gráficos con paleta validada, cada uno con su tabla «Ver datos»), **Vista completa** (columnas del Excel con sus nombres y orden, filtros por columna —texto, Sí/No y rangos de fecha—, búsqueda global, orden y paginación en el servidor, columnas ocultables y recordadas) e **Inconsistencias** (filtro por motivo, búsqueda, acceso directo a cada caso).
- **Reasignar** uno o varios casos (desde la bandeja del equipo y desde Inconsistencias) en una sola petición; la base registra un evento por caso.
- **Reabrir y anular** con motivo (≥ 5 caracteres) desde la ficha, solo con los permisos `cases.reopen` y `cases.void`; el cierre anterior queda en el historial.
- Menú según el rol: analista (sus bandejas y trazabilidad), líder (bandeja del equipo, trazabilidad del equipo, tablero, vista completa, inconsistencias), administrador (solo usuarios y perfil). Decisión 9 mantenida: el administrador no ve casos.

**Archivos**: `supabase/migrations/20261105030000_herramientas_lider.sql`, `supabase/tests/catalog-seed-test.mjs`, `supabase/README.md`; frontend `features/leader/{columns.ts, leaderService.ts, DashboardPage.tsx, FullViewPage.tsx, InconsistenciesPage.tsx, ReassignDialog.tsx}`, `App.tsx`, `AdminLayout.tsx`, `CaseActionsBar.tsx`, `CaseDetailPage.tsx`, `AssignedCasesPage.tsx`, `repositoryTypes.ts`, `supabaseCasesRepository.ts`, `casesRepository.ts`.

**Pruebas**: `pnpm test:db` 130/130 + 44/44 (inconsistencias por motivo sobre los 40 casos demo, umbral configurable, tablero con sus cifras, filtros por aplicación y fechas, vista completa y analistas asignables; un analista no lista analistas y el tablero solo le muestra lo suyo); `pnpm test` 11/11; `eslint`, `tsc -b` y `vite build` sin errores. Navegador con Supabase **simulado por HTTP** (líder) 15/15: menú, tablero con filtros como parámetros de la función, filtro por motivo, reasignación en lote (`owner_id` en un solo PATCH), columnas del Excel en orden, filtros por columna enviados al servidor, ocultar columnas, reabrir con motivo. Revisé el tablero en una captura. Esto valida el cliente, no el servicio real.

**Pendiente / notas**
- La exportación a Excel (botón en la vista completa y el tablero) es la Fase 7.
- «Crear caso» manual por el líder (permiso `cases.create`) no tiene pantalla; los casos entran por importación (Fase 6) o, más adelante, por correo.
- «Próximo a vencer» del tablero usa «hoy o mañana» (según C.6); el semáforo de las bandejas usa hoy / 2 días (regla 10).
- `Gestión de usuarios` (administrador) no cambió; catálogos y parámetros se administran en la Fase 8.

## Fase 6 — Importaciones

**Qué se hizo**
- Migración `20261105040000_importaciones.sql`: `start_import`, `finish_import`, `import_helpeople_batch`, `import_root_causes_batch` (con permiso de importar, por lotes, con conteos y errores por fila en `imports`), `migrate_historic_case` (solo el servidor), `parse_bool_es` (Sí/No en cualquier grafía), columnas `legacy_owner` y `rows_skipped`. Ajustes para **no inventar datos** en cargas de histórico: sin fecha de recepción por defecto, sin «ahora» como fecha de cierre ni de última gestión, sin eventos de gestión (solo el evento de importación).
- **Script local** `supabase/scripts/migrar_historico.py` (+ lector `.xlsx` sin dependencias que nunca abre la hoja de ~680 MB): genera lotes SQL idempotentes, `informe-previo` (filas leídas, a migrar, rechazadas con motivo y fila, advertencias) y `99-informe-final.sql`. La salida (datos reales) va a `supabase/salida-migracion/`, ignorada por git.
- **Pantalla Importaciones** (líder): reporte de Helpeople y catálogo de causa raíz (.xlsx o .csv leídos en el navegador con ExcelJS), progreso por lotes, resultado y errores por fila, historial de cargas. Reglas del reporte: se conserva la primera fila de una solicitud repetida; se actualizan estado, vencimiento y SLA de los casos existentes; las de N2 que no existen se crean o quedan «sin registrar» según el parámetro; el resto se omite.
- Las fechas migradas sin hora se muestran solo como fecha (marca `fechas_sin_hora`).

**Resultados de la prueba con el Excel real** (en PostgreSQL local, `migracion-historico-test.mjs`, 18/18):
- Filas con IDSOLICITUD **1.958** → **1.957 casos migrados** y **1 rechazado** (IDSOLICITUD repetido, fila 1931; se migró la fila 1850). 553 filas del rango no tienen ID (fórmulas vacías) y no son casos.
- Estado en Helpeople: **1.868 cerradas** (1.869 menos la repetida). Cerrados en la plataforma: **1.390** (862 con estado «Cerrada» + 528 inferidos).
- Causa raíz: **954 enlazadas** al catálogo de su aplicación y **686 «sin mapear»** (el texto original se conserva); **198 cerrados sin causa raíz**.
- Sin dueño en el Excel: **198**. Observaciones de más de 1.000 caracteres: conservadas completas (máximo 12.219).
- Advertencias de datos (15, por fila en el informe): fechas mal escritas (p. ej. «15/15/2025», «25/032026»), «No» en minutos de indisponibilidad y «NO TECNOLOGICO» en CORRECCIÓN; esos valores quedan vacíos. «N/A» y «0» del Excel se tratan como «sin dato».
- Inconsistencias que verá el líder tras migrar: causa sin mapear 686, sin gestión 567, estado inferido 528, abierto aquí y cerrado en Helpeople 484, proveedor sin respuesta 193, cierre incompleto 4 (más sin responsable según los perfiles creados).

**Archivos**: `supabase/migrations/20261105040000_importaciones.sql`, `supabase/scripts/{xlsx_lector.py, migrar_historico.py}`, `supabase/tests/{local-rls-test.mjs, migracion-historico-test.mjs}`, `supabase/README.md`, `.gitignore`; frontend `features/leader/{importReaders.ts, importReaders.test.ts, ImportsPage.tsx, leaderService.ts}`, `supabaseCasesRepository.ts`, `App.tsx`, `AdminLayout.tsx`, `ReassignDialog` (solo se monta al abrirse). Dependencia nueva: `exceljs` (aprobada; también servirá para exportar).

**Pruebas**: `pnpm test:db` 152 + 44 + 18; `pnpm test` 20/20 (lectura, fechas, CSV y mapeos de importación); `eslint`, `tsc -b` y `vite build` sin errores. Navegador (Supabase **simulado por HTTP**, 7/7): CSV con fila repetida y fila sin ID, `.xlsx` del catálogo generado con ExcelJS, resultado y errores por fila, inicio y cierre de la importación, archivo sin filas. No se probó contra el servicio real.

**Pendiente / notas**
- Un `.xlsx` muy grande (Base SN1 con ~17.000 filas pesa ~24 MB de XML) se lee completo en memoria del navegador; el límite en pantalla es 80 MB y se recomienda exportar solo lo necesario o usar CSV. No se midió el consumo real de memoria.
- «Crear caso desde el reporte» depende de que el usuario de Helpeople coincida con el usuario del perfil del analista.
- Las 686 causas sin mapear requieren revisión del líder (no hay aún pantalla para enlazarlas una a una; se corrigen desde la ficha eligiendo la causa del catálogo).
- Cifras de C.1 a actualizar en la especificación: 1.957 casos únicos (1.958 filas), 1.868 cerradas en Helpeople sin la repetida, catálogo de 903 causas reales.

## Fase 7 — Exportación a Excel

**Qué se hizo**
- Exportación con **ExcelJS** (aprobado) en el navegador, a partir de los datos del propio usuario (RLS aplica): botón «Exportar a Excel» en la **Vista completa** (líder, permiso `cases.export.all`) y «Exportar mis casos» / «Exportar casos» en la bandeja (analista `cases.export.own`; el líder usa la bandeja del equipo). Respeta **todos los filtros de pantalla** y exporta todos los casos que coinciden, no solo la página (lectura por bloques de 1.000, con barra de avance y un máximo de 50.000).
- Hoja **CASOS**: las 26 columnas con **los mismos nombres y orden del Excel original** y las nuevas (prioridad, usuario afectado, vencimiento, origen) al final; **fechas y números como valores reales** (formato `dd/mm/yyyy hh:mm`; los días migrados sin hora se exportan solo como día); las columnas S/N conservan «Si»/«No» para no romper los informes existentes; encabezado fijo, filtros activos y anchos ajustados.
- Hoja **Resumen** (opcional, activa por defecto): quién y cuándo generó el archivo, cuántos casos, los filtros usados, los indicadores del tablero y las listas de carga por analista, casos por aplicación y top de causas raíz. Hoja **Historial** (opcional): todos los eventos de los casos exportados con su ID, fecha real, evento, campo, valor anterior y nuevo, descripción y responsable.
- El nombre del archivo lleva la fecha y hora de Bogotá (`Casos_completo_AAAAMMDD_HHMM.xlsx`).

**Archivos**: `features/export/{excelExport.ts, excelExport.test.ts, columnsForTest.ts, exportService.ts, ExportButton.tsx}`, `FullViewPage.tsx`, `AssignedCasesPage.tsx`.

**Pruebas**: `pnpm test` 26/26 (valores reales de fecha y número, día sin hora, «Si»/«No», anchos, nombre de archivo y un libro completo releído con las 26 columnas en orden, encabezado fijo, filtros y las tres hojas); `eslint`, `tsc -b` y `vite build` sin errores. Navegador (Supabase **simulado por HTTP**, 11/11): se descargó el archivo real y se releyó con ExcelJS —hojas CASOS/Resumen/Historial, orden de columnas, fechas y números reales, filtros de pantalla enviados al servidor— y el analista exportó su bandeja (ids filtrados y datos completos por id).

**Pendiente / notas**
- Con 20.000 casos la lectura son 20 solicitudes de 1.000 filas y el libro se arma en memoria; no se midió el tiempo ni el consumo reales (Fase 8).
- La hoja Historial de muchos casos puede ser grande (se lee por bloques de 50 casos).
- El tablero no tiene botón de exportación propio: sus indicadores van en la hoja Resumen.

## Fase 8 — Administración, pruebas de extremo a extremo y cierre

**Qué se hizo**
- Migración `20261105050000_administracion.sql`: los parámetros se **validan en la base** (días 1–365, horas 1–720, valores permitidos; las opciones aún no implementadas —horario hábil, prioridad desde Helpeople— no se pueden activar) y los catálogos quedan **protegidos**: un estado, tipo de error, aplicación o causa raíz no se renombra (los casos copian o usan el nombre), los estados que usan las reglas del sistema («Cerrada», «Escalado Al Proveedor», «Diagnostico SN2») no se desactivan, y nada se borra.
- Pantallas del administrador: **Catálogos** (Aplicaciones con proveedor y equivalencias de nombre, Proveedores, Estados de gestión con su categoría de menú, Tipos de error y Causas raíz con búsqueda y paginación en el servidor) y **Parámetros**; **Usuarios** ya existía. Los mensajes de la base se muestran tal cual.
- Migración `20261105060000_entrada_correo.sql` (C.11, **diseño sin construir**): `ingest_assignment_email` es el punto de entrada para crear casos desde el correo de asignación (origen «correo»), con control de duplicados por mensaje y por solicitud y registro en `processed_emails`; solo la ejecuta el servidor. La lectura de Outlook no está construida. El botón de **IntelliAssist** queda detrás de la bandera `VITE_INTELLIASSIST_ENABLED` (apagada por defecto; no hay backend).
- **Pruebas de extremo a extremo en el repositorio** (`frontend/e2e/`, `pnpm e2e`): 8 archivos con 94 comprobaciones sobre los flujos del analista (recibir → gestionar → escalar → cerrar, en demostración y con Supabase simulado), bandejas, líder (tablero → inconsistencia → reasignar → exportar → reabrir), importaciones, exportación (se descarga y relee el .xlsx) y administración.
- **Rendimiento** (`pnpm test:perf`): 20.000 casos y 100.000 eventos, como líder y con RLS, en PGlite: bandeja 84 ms, página profunda 345 ms, búsqueda 57 ms, vista completa 279 ms, inconsistencias 0,5–0,7 s, tablero 0,8 s, historial de un caso 2 ms (todos muy por debajo de los límites de la prueba).
- README de la raíz y del frontend actualizados.

**Pruebas finales**: `pnpm test:db` 168 + 44 + 18 · `pnpm test:perf` 14/14 · `pnpm --dir frontend test` 26/26 · `pnpm lint` y `pnpm build` sin errores · `pnpm --dir frontend e2e` 8/8 archivos.

## Fase 9 — Módulo del analista N2 en el frontend (bandejas, ficha, historial, indicadores)

**Qué se hizo** (solo frontend; no se tocó la base, el conector de Outlook ni las funciones Edge)
- **Bandejas por vista**: la misma página y la misma tabla, con columnas propias según la bandeja (`columnsByView` en `AssignedCasesTable.tsx`). Pendientes: «Sin gestión» en días. Escalados: proveedor, ticket, escalado a N3, última respuesta y tiempo transcurrido. Cerrados: fecha de cierre, tiempo de solución, tipo de error, causa raíz, primera entrega, corrección e indisponibilidad. Las columnas extra se leen de `case_full` por los ids de la página (una consulta adicional, con la misma RLS).
- **Filtros nuevos**: proveedor, y «Seguimiento» según la bandeja (sin gestión reciente —usa el parámetro `days_without_management`—, pendiente de N3, escalados a N3). El filtro de estado ofrece solo los de la categoría de la bandeja; el de plazo se oculta en cerrados. Los filtros también viajan a la exportación.
- **KPIs sin ceros inventados**: si ningún caso abierto tiene fecha de vencimiento, «Próximos a vencer» y «Vencidos» muestran «—» con la explicación.
- **Ficha**: secciones **A** (solicitud, solo lectura, con origen del registro), **B** (gestión y seguimiento), **C** (impacto y escalamiento), **D** (tiempos y solución) y **E** (causa raíz, con aviso de «clasificación pendiente» sin guardar valores libres). Confirmación al salir con cambios sin guardar (enrutador de datos de React Router + `beforeunload`).
- **Historial**: tipo de evento visible (recepción, nota, cambio de estado, escalamiento al proveedor, respuesta, N3, causa raíz, cierre…), valor anterior → nuevo, observación y filtro por tipo. Lee `case_audit_log` (no hay un segundo sistema de auditoría).
- **Indicadores de gestión N2** (`/my-indicators`, solo analista): activos, pendientes, escalados, cerrados, afectación al cliente, indisponibilidad, N3, tiempo promedio de solución y de primera respuesta, primera entrega, y casos por aplicación, tipo de error y grupo de causa raíz. Cálculo en `analystIndicators.ts` (con pruebas); lo que no se puede calcular muestra «No disponible».

**Dependencias pendientes (requieren cambios fuera del frontend; no se improvisaron)**
1. **Filtro por tipo de error en la bandeja**: la vista `case_list` no trae `error_type`. Hay que agregarlo a la vista (migración) para filtrar en el servidor.
2. **Fecha de escalamiento al proveedor**: solo existe como evento del historial (`PROVIDER_ESCALATED`), no como columna. La bandeja de escalados muestra la fecha de N3 y la última respuesta; el tiempo desde el escalamiento al proveedor no se calcula.
3. **«Primera gestión» como evento**: la base no registra un evento de primera gestión; la línea de tiempo no lo inventa (la fecha de primera respuesta SN2 sí se muestra en la sección D).
4. **Vínculo con el correo original**: el repositorio no expone el `message_id` del correo (`processed_emails`); la sección A indica el origen del caso pero no enlaza al mensaje.
5. **Tiempos en horario hábil**: el tiempo de solución sigue en minutos calendario (parámetro pendiente de la regla 17).
6. **Indicadores del analista con muchos casos**: se leen en bloques de 1.000 filas; si un analista llega a decenas de miles, conviene una función RPC que agregue en la base.

## Fase 10 — Ficha del caso simplificada (cada dato una vez, cada operación una vez)

**Qué se revisó del Excel** (`exel/Backlog Soporte Aplicaciones (1).xlsx`, solo lectura): tabla `tblCasos` (26 columnas), fórmulas, validaciones, comentarios y la hoja `parametros`.
- Fórmulas de CASOS (XLOOKUP sobre `tblSN1`, Base SN1): APLICACIÓN ← `APLICACIÓN`; DUEÑO DEL CASO ← `USUARIO RADICA`; ESTADO ← `ESTADO ORDEN`; FECHA RECEPCION SN2 ← `FECHA INICIO ORS`; FECHA CIERRE ← `FECHA CIERRE ORDEN SERVICIO`. NOMBRE PROVEEDOR ← `tblProveedor` por aplicación, solo si ESTADO ACTUAL GESTIÓN es «Escalado al Proveedor». FECHA PRIMERA RESPUESTA SN2 tiene **la misma fórmula que la recepción** (`FECHA INICIO ORS`): parece un error del libro; la plataforma conserva su regla (la fija la primera acción del analista).
- Comentarios del libro: ESTADO ACTUAL GESTIÓN «estado en el día a día»; ESTADO CASO «se cambia manualmente»; ESTADO «estado en Helpeople».
- **`tblRespuestaPrimera` (validación de RESULTO EN PRIMERA ENTREGA) es la lista 1–9 sin ninguna descripción** en el libro. Los 2.511 registros reales usan solo «Si» (1.433), «No» (518) o vacío: ningún número. No se inventó un significado: la ficha mantiene Sí/No (lo que contienen los datos y la columna booleana). Pendiente que el negocio defina qué son 1–9.

**Qué cambió en la ficha**
- Encabezado compacto (volver, ID · asunto, ícono de gestión N2): se quitó la tarjeta que repetía aplicación, usuario, prioridad, estado, plazo y responsable.
- Fuera el «Resumen de gestión» lateral y la tarjeta de IntelliAssist (no hay servicio conectado). Queda «Trazabilidad reciente».
- Fuera el botón «Cambiar estado»: el estado de gestión se cambia solo en el formulario; «Escalado Al Proveedor» solo con «Escalar al proveedor» (exige ticket) y «Cerrada» solo con «Cerrar caso».
- «Escalar al proveedor»: ticket precargado para validarlo, información opcional de la gestión (va al historial), fecha automática; no se puede repetir. «Respuesta del proveedor»: exige el contenido, que va al historial; la fecha la registra la acción.
- «Cerrar caso» solo pide lo que falta; lo ya registrado se muestra como «ya registrado».
- Sección A con el origen real de cada dato. **Corrección:** el «ESTADO original» ya no se lee de `case_full` (que hace `COALESCE(order_status, case_status)`); se lee de `helpeople_requests`, y si el usuario no puede verlo muestra «No disponible».

### Matriz de los 26 campos de CASOS

| # | Columna del Excel | Campo TypeScript | Supabase | Origen | ¿Edita el analista? | Dónde aparece | Regla de actualización |
|---|---|---|---|---|---|---|---|
| 1 | IDSOLICITUD | `identifiers.requestId` | `cases.request_id` | Outlook (correo de asignación) | No | Encabezado y A | Se fija al crear; único |
| 2 | HELPDESK PROVEEDOR | `identifiers.providerServiceNumber` | `cases.provider_service_number` | Analista | Sí | B (se valida en «Escalar al proveedor») | Auditado; obligatorio para escalar |
| 3 | APLICACIÓN | `application` | `cases.application` / `application_id` | Base SN1 | No | A | Importación / líder |
| 4 | DUEÑO DEL CASO | `operations.owner` | `cases.owner_id` → `profiles` | Base SN1 / asignación | No | A | Asignación o reasignación del líder |
| 5 | ASUNTO DEL CASO | `subject` | `cases.subject` | Outlook | No | Encabezado y A | Se fija al crear |
| 6 | FECHA DE ULTIMA GESTIÓN | `dates.lastManagedAt` | `case_management.last_managed_at` | Sistema | No | B | Trigger en cada cambio real |
| 7 | FECHA ULTIMA RESPUESTA DEL PROVEEDOR | `dates.lastProviderResponseAt` | `case_management.last_provider_response_at` | Acción «Respuesta del proveedor» | No | B | RPC `register_provider_response` |
| 8 | NOMBRE PROVEEDOR | `operations.providerName` | `case_management.provider_name` | Catálogo aplicación → proveedor | No | B | Lo fija la base al escalar |
| 9 | ESTADO ACTUAL GESTIÓN | `operations.currentManagementStatus` | `case_management.current_management_status` | Analista (catálogo) | Sí (formulario) | B | Proveedor y cierre solo por sus acciones |
| 10 | OBSERVACIONES | `operations.observations` + historial `NOVELTY` | `case_management.observations` + `case_audit_log` | Analista | Solo con «Agregar novedad» | B (última) e Historial (todas) | Acumulativas; nunca se sobrescriben |
| 11 | TIPO ERROR | `operations.errorType` | `case_management.error_type` | Analista (catálogo) | Sí | B (cierre si falta) | Auditado |
| 12 | ESTADO CASO | `operations.caseStatus` | `case_management.case_status` | Helpeople (decisión de Fase 1; en el Excel era manual) | No | B | Importación |
| 13 | ESTADO | `operations.sourceStatus` | `helpeople_requests.order_status` | Base SN1 `ESTADO ORDEN` | No | A | Importación; para el analista «No disponible» (RLS) |
| 14 | Afecto al cliente(S/N) | `operations.customerAffected` | `case_management.customer_affected` | Analista | Sí | C (cierre si falta) | Auditado |
| 15 | ¿Se escalo a N3?(S/N) | `operations.escalatedToN3` | `case_management.escalated_to_n3` | Acción «Escalar a N3» | No | C | RPC `escalate_to_n3`; irreversible |
| 16 | Fecha en que se escalo a SN3 | `dates.escalatedToN3At` | `case_management.escalated_to_n3_at` | Acción «Escalar a N3» | No | C | La fija la RPC |
| 17 | TIEMPO SOLUCION (MINUTOS) | `results.solutionMinutes` | `case_management.solution_minutes` | Sistema | No | D | Trigger al cerrar: cierre − recepción, minutos calendario |
| 18 | FECHA RECEPCION SN2 | `dates.receivedByN2At` | `case_management.received_by_n2_at` | Base SN1 / correo | No | A | Se fija al crear el caso |
| 19 | FECHA PRIMERA RESPUESTA SN2 | `dates.firstResponseByN2At` | `case_management.first_response_by_n2_at` | Sistema | No | D | Primera acción del analista |
| 20 | FECHA CIERRE | `dates.closedAt` | `case_management.closed_at` | Sistema | No | D | Al cerrar; se conserva en el historial al reabrir |
| 21 | RESULTO EN PRIMERA ENTREGA | `results.resolvedOnFirstDelivery` | `case_management.resolved_on_first_delivery` (booleano) | Analista | Sí (Sí/No) | D (cierre si falta) | Ver nota sobre `tblRespuestaPrimera` |
| 22 | CAUSÓ INDISPONIBILIDAD (S/N) | `results.causedOutage` | `case_management.caused_outage` | Analista | Sí | C (cierre si falta) | Auditado |
| 23 | TIEMPO INDISPONIBILIDAD (MINUTOS) | `results.outageMinutes` | `case_management.outage_minutes` | Analista | Sí, si causó indisponibilidad | C | ≥ 0 (cliente y base) |
| 24 | CORRECCION (S/N) | `results.correctionApplied` | `case_management.correction_applied` | Analista | Sí | D (cierre si falta) | Auditado |
| 25 | CAUSA RAIZ GRUPO | `rootCause.group` | `case_management.root_cause_group` | Catálogo (derivado de la causa) | No | E | Lo fija la base al elegir la causa |
| 26 | CAUSA RAIZ | `rootCause.id` / `description` | `case_management.root_cause_id` / `root_cause` | Analista (catálogo por aplicación) | Sí | E (cierre si falta) | Las históricas sin catálogo se conservan como pendientes de normalización |

**Bloqueos que requieren backend (no se simularon)**
1. **ESTADO original para el analista:** `helpeople_requests` solo lo lee quien puede importar, y `case_full` mezcla ESTADO con ESTADO CASO. Hace falta exponer `order_status` sin `COALESCE`, por ejemplo con una columna propia en la vista.
2. **RESULTO EN PRIMERA ENTREGA 1–9:** falta que el negocio defina el significado; luego hay que migrar la columna booleana.
3. **Fechas editables de escalamiento y respuesta del proveedor:** hoy las fija la acción en el momento de registrarla; capturar otra fecha requiere columnas o parámetros nuevos en las RPC.
4. **ESTADO CASO:** en el Excel lo cambiaba el analista; la plataforma lo importa (decisión de Fase 1). Confirmar con el líder.

**Pendientes de confirmación funcional (no se cambió el comportamiento hasta tener respuesta)**
- **¿ESTADO CASO seguirá siendo editable por el analista, como en el Excel?** Hoy es de solo lectura e importado. Si se decide que sí, hay que habilitar la columna en los privilegios y en `planChanges` y agregarla al formulario (sección B) con el catálogo `tblEstadoCaso` (Abierta / Suspendida / Cerrada).
- **¿Qué significan las opciones 1 a 9 de RESULTO EN PRIMERA ENTREGA (`tblRespuestaPrimera`)?** El libro no las describe y ningún registro las usa (solo «Si», «No» o vacío). Mientras no se defina, la ficha conserva Sí/No.

**Pruebas e2e actualizadas en esta fase** (sin quitar comprobaciones de negocio): `analista-demo` ahora verifica que no existen «Cambiar estado», «Resumen de gestión» ni IntelliAssist en la ficha, que la respuesta del proveedor exige su contenido y que ese contenido queda en el historial. Los simuladores HTTP (`analista-supabase`, `bandejas-servidor`, `exportacion`, `importaciones`, `lider`) responden las rutas que la bandeja usa desde la Fase 9 (`case_full`, `providers`, `app_parameters`, `helpeople_requests`), con lo que devolvería la RLS real.

## Tabla final de cumplimiento

«Verificado localmente» significa PostgreSQL local (PGlite) con `auth.uid()` simulado y/o navegador con HTTP simulado. **Nada se probó contra un proyecto Supabase real**: es el principal pendiente de puesta en marcha.

| Requisito (definición de terminado y especificación) | Estado | Evidencia |
|---|---|---|
| Las 26 columnas del Excel existen y se llenan como indica C.2.1 | Cumple (verificado localmente) | Fases 1, 3, 5; vista `case_full` y su prueba (40 casos); migración del histórico con las 26 columnas; exportación con los nombres y el orden originales (`excelExport.test.ts`, `exportacion.mjs`) |
| Listas de `parametros` y catálogo de causas raíz en catálogos administrables | Cumple | 8 estados, 6 tipos de error, 6 estados de Helpeople, 7 proveedores, 27 aplicaciones y **903** causas raíz (904 filas de datos y una vacía; la especificación decía 905); pantalla de Catálogos; `catalog-seed-test.mjs`, `administracion.mjs` |
| El analista solo ve y edita sus casos; no cierra sin los campos obligatorios, ni desde la interfaz ni desde la API | Cumple (verificado localmente) | RLS y trigger de cierre: `local-rls-test.mjs` secciones 2, 3, 6 y 7 (la validación no se puede saltar ni siendo propietario de la base; solo una carga de histórico marcada y sin usuario la relaja); asistente de cierre (`analista-demo.mjs`) |
| Todo cambio queda en un historial que nadie puede editar ni borrar | Cumple (verificado localmente) | `case_audit_log` de solo inserción (sección 9: ni el propietario de la tabla puede); eventos automáticos por campo; pestaña Historial |
| Líder: tablero, vista completa con las columnas del Excel, inconsistencias, reasignación, exportación con fechas reales | Cumple (verificado localmente) | Fase 5 (`dashboard_metrics`, `case_full`, `case_inconsistencies`, 44 comprobaciones sobre los 40 casos demo) y Fase 7; `lider.mjs`, `exportacion.mjs` |
| La migración del histórico carga los casos sin duplicar y con informe | Cumple (verificado localmente con el Excel real) | 1.958 filas → **1.957** casos migrados y 1 rechazado (ID repetido); idempotente; informe previo y final; `migracion-historico-test.mjs` 18/18 |
| El reporte de Helpeople se importa periódicamente y actualiza estados y vencimientos | Cumple (verificado localmente) | `import_helpeople_batch` (sección 12: actualiza, omite las que no son de N2, «sin registrar» o crea según parámetro, idempotente) y pantalla Importaciones (`importaciones.mjs`) |
| Lint, tipos, pruebas y build sin errores | Cumple | Ver «Pruebas finales» |
| `docs/AVANCE.md` y `README.md` actualizados con la tabla de cumplimiento | Cumple | Este documento y los README |
| Roles y permisos de C.3 (RLS) | Cumple con una decisión | El **administrador no ve casos** (decisión 9, contra lo que decía C.3); el líder gestiona, reasigna, reabre y anula; nadie borra casos ni edita historial; importar/exportar por permiso |
| Reglas de negocio C.5 (1–11) | Cumple (verificado localmente) | Unicidad por área, ticket para escalar, respuesta del proveedor, N3 con fecha automática, cierre, causa raíz por aplicación, historial inmutable, reapertura solo del líder con motivo, 9 reglas de inconsistencia, semáforo de plazo y normalización de catálogos/Sí-No |
| Paginación, filtros y orden del lado del servidor; con 20.000 casos fluido | Cumple (verificado localmente) | `rendimiento-test.mjs`; consultas en 2–800 ms con 20.000 casos; no se midió en un Supabase real ni con muchos usuarios simultáneos |
| Importaciones C.7 (histórico, catálogo, Helpeople) | Cumple con una decisión | Histórico: script local por lotes (decisión 11); catálogo y Helpeople: pantalla del líder. La lectura de un `.xlsx` muy grande en el navegador no se midió |
| Exportación C.8 | Cumple (verificado localmente) | Mismos nombres y orden, valores reales, encabezado fijo, filtros, anchos, hojas Resumen e Historial, respeta los filtros |
| Seguridad: sin secretos en el código; variables en `.env.example` | Cumple | Exploración del código y del paquete sin claves privilegiadas; la función `admin-users` es la única con la clave de servicio, en el servidor |
| Accesibilidad básica | Parcial | Etiquetas en campos, foco visible de MUI, diálogos con título accesible, tablas con nombre, navegación con teclado en filas y menús, estados nunca solo por color. **No se hizo auditoría automática ni con lector de pantalla** |
| Pruebas: unitarias, de base de datos y de extremo a extremo (analista y líder) | Cumple | 26 unitarias, 168+44+18 de base de datos, 14 de rendimiento y 94 e2e (8 archivos) |
| Entorno de demostración y «Analista Demo» siguen funcionando | Cumple | `analista-demo.mjs`, `bandejas-demo.mjs` |
| C.11 Fuera de alcance (diseñar sin construir): correos, IA, aprendizaje | Diseñado | `processed_emails`, `ingest_assignment_email` (probada), bandera `VITE_INTELLIASSIST_ENABLED`; el aprendizaje «Aprende mirando» no se diseñó (no hay especificación) |
| **Probado contra un proyecto Supabase real** | **Pendiente** | Hay que ejecutar las migraciones, desplegar `admin-users`, cargar datos y repetir los flujos en un proyecto real; la función Edge nunca se ejecutó |

### Decisiones C.10 siguen con su valor por defecto (confirmar con el líder)
1. Tiempo de solución en minutos **calendario** (parámetro fijo; el horario hábil no está implementado).
2. Solicitudes de Helpeople que no existen: **«sin registrar»** (parámetro editable: `crear`).
3. Umbrales: **5 días** sin gestión y **5 días** sin respuesta del proveedor (editables).
4. Primera respuesta SN2: **primer evento hecho por un usuario** (novedad o cambio).
5. Prioridad: **la define el analista**.

### Archivos sin uso, propuestos para eliminar (esperan tu confirmación)
`frontend/src/features/cases/data/caseManagementCatalogs.ts` y `frontend/src/features/cases/data/caseIndicators.ts` (reemplazados por los catálogos de la base y por los conteos del servidor).

### Otros pendientes conocidos
- **686** causas raíz del histórico quedaron «sin mapear» (el texto original se conserva) y se corrigen una a una desde la ficha; no hay pantalla de corrección masiva.
- No hay pantalla para **crear un caso a mano** (el permiso `cases.create` existe); los casos entran por importación, migración o, a futuro, correo.
- Recuperación y cambio de contraseña, e inicio de sesión por usuario de red (hoy es por correo), siguen pendientes (ver `supabase/README.md`).
- Tablas de **equipos**: «equipo» del líder es todo el área.
- Tipos TypeScript generados desde la base (`supabase gen types`).

## Asignación automática por el nombre del saludo del correo (migración 20261112000000)
- **Regla:** el analista responsable es el nombre completo del saludo del cuerpo («Estimado(a), Nombre Completo»). Remitente, destinatario, asunto y usuario afectado no lo identifican; se conservan como metadatos.
- **Resolución (única fuente):** `public.resolve_analyst_by_name(nombre, área)` compara `normalize_text` del nombre con `profiles.full_name` de perfiles activos con rol `ANALYST_N2` del área. Sin coincidencias parciales; con 0 o más de 1 perfil no asigna (antes `limit 2` elegía uno arbitrario).
- **Sin asignación:** el caso ingresa igual con la marca `analista_sin_identificar`, el nombre del saludo en `legacy_owner`, y el motivo (`sin_coincidencia`, `ambiguo`, `sin_nombre`) en `processed_emails.payload.owner_resolution` y en la respuesta. Aparece en Inconsistencias como «Sin responsable asignado». Al asignarlo el líder, la marca se retira sola.
- **Usuario enviado:** `p_owner_username` ya no sale del destinatario; solo se acepta si el correo no trae nombre (`--dueno-fijo`, pruebas).
- **Verificación:** pruebas locales en PGlite (ingest-email-test.mjs, 39) y Python (33). Pendiente: aplicar la migración en el proyecto real y probar con Outlook real.

## Recepción automática de correos (vigilancia)
- `conector.py --vigilar` (+ `vigilar.cmd`): lee la carpeta cada 30 s y envía solo los correos nuevos; el estado local (`estado-vigilancia.json`, solo id/estado/hora) evita reenviar. Los errores de Outlook o de red no la detienen; un 401/403 sí. Pruebas: `test_vigilancia.py` (5) y un ciclo completo con Outlook simulado y servidor local. Pendiente: validar en el Windows real y, si 30 s no basta, evaluar los eventos de Outlook (ItemAdd).
- **Velocidad:** el conector escucha el evento `ItemAdd` de Outlook (`EscuchaCarpeta`) y procesa el correo al instante; el sondeo (15 s) queda como respaldo. La lista «Mis casos asignados» se actualiza sola cada 10 s con la pestaña visible (`useAutoRefresh`). Un teléfono sin dígitos («- EXT») ya no se guarda. Sin probar con Outlook real: los eventos COM solo se pueden verificar en Windows.
- **Arranque automático sin ventana:** `instalar-automatico.cmd` (acceso en la carpeta de Inicio, sin administrador) → `vigilar-oculto.vbs` → `vigilar-silencioso.cmd` (reinicia a los 60 s si se cae; no insiste con token rechazado, código 4) → `conector.py --vigilar --log vigilancia.log`. En segundo plano no abre Outlook. Sin probar en Windows real: solo con Outlook simulado.

## Reorganización: todo el servidor en `backend/` (2026-11-12)
Las rutas de los registros anteriores de este documento son las de entonces. Equivalencias actuales:
`supabase/migrations`, `supabase/functions`, `supabase/config.toml` → `backend/supabase/…` · `supabase/scripts/*`, `supabase/bootstrap_first_admin.sql`, `supabase/seed_demo_cases.sql`, `supabase/salida-migracion` → `backend/scripts/…` · `supabase/tests` → `backend/tests` · `conector-outlook` → `backend/conector-outlook` · `deno.lock` → `backend/deno.lock`.
La CLI de Supabase se usa con `--workdir backend` desde la raíz. No se cambió ningún archivo de migración ya aplicado (el comentario de `20261105010000_catalogo_base.sql` conserva la ruta antigua del generador).

## Fase 11 — Corrección controlada del backlog N2 (Etapa A, solo local)

Alcance: correcciones técnicas locales; **nada se aplicó ni se desplegó en Supabase remoto**. La migración nueva está lista para revisión y aprobación.

### Hallazgos verificados
1. **Estados mezclados.** `case_full` devolvía `COALESCE(order_status, case_status)` como ESTADO. Ahora ESTADO CASO = `case_management.case_status` y ESTADO = `helpeople_requests.order_status`, sin sustituciones. La sincronización vigente (la importación y el correo copian el estado de SN1 a `case_status`) **no se tocó**: tras una importación ambos suelen coincidir, pero son columnas independientes. `case_inconsistencies` usa `case_status` y no cambia.
2. **El analista no veía el ESTADO de SN1 de su caso** (`helpeople_requests` solo la leía quien puede importar). Política nueva de solo lectura: se ve la fila de SN1 de un caso solo si la RLS de `cases` ya deja ver ese caso. Nadie obtiene escritura sobre SN1.
3. **Dueño de origen vs analista asignado** (comprobado con el Excel real, solo agregados): `DUEÑO DEL CASO` coincide con `USUARIO RADICA` en el 100 % de 1.759 casos; `USUARIO RADICA` tiene 10 valores distintos en 7.546 filas (el equipo N2); el solicitante final es `USUARIO` (751 valores). Por tanto: dato de origen = `helpeople_requests.filed_by` (se conserva en cada importación y se expone como `sn1_filed_by`); analista asignado = `cases.owner_id`. Uno nunca sobrescribe al otro (probado).
4. **`legacy_owner` tenía dos significados** (dueño del Excel histórico y nombre del saludo del correo sin identificar). El nombre del saludo pasa a `cases.email_owner_name` (siempre se conserva); `legacy_owner` queda solo para el Excel histórico.
5. **Un analista asignado no se validaba en la base** (el UPDATE directo de `owner_id` aceptaba cualquier perfil). Ahora debe ser un perfil activo con rol `ANALYST_N2` del área del caso (operaciones de usuario; las cargas del servidor ya lo resuelven).

### Fechas y tiempos (sin cambiar ninguna fórmula)
- `FECHA RECEPCIÓN SN2` (`received_by_n2_at`) es una copia de `cases.received_at` al crear el caso. Su significado depende del origen: **correo** = hora real de llegada del correo a N2; **crear desde el reporte de Helpeople** = `FECHA INICIO ORS` de SN1; **migración** = el valor del Excel, que allí era una fórmula sobre `FECHA INICIO ORS`.
- `TIEMPO SOLUCIÓN` (trigger al cerrar) = cierre − `received_by_n2_at` (o `cases.received_at`), en minutos calendario. **No usa** el inicio de ORS de SN1 salvo en los casos cuyo origen ya lo trae como recepción (importados del reporte y migrados). Un reporte posterior no reemplaza la recepción real (probado). Los casos migrados conservan su tiempo original.
- `helpeople_requests.started_at` (inicio de ORS) y `closed_at` (cierre de la orden) se conservan y ahora se muestran aparte (`sn1_started_at`, `sn1_closed_at`); no se confunden con la recepción ni el cierre de N2.
- `solution_time_mode` es un parámetro **decorativo**: ninguna función lo lee (el cálculo es siempre calendario).
- **Primera respuesta (regla aprobada, ver «Ajustes finales»):** solo cuenta el primer cambio real del analista N2 **actualmente asignado**; no cuentan el líder, otro usuario, reasignaciones, importaciones ni guardados sin cambios; se fija una sola vez y nunca se sobrescribe. La valida un trigger en la base de datos.

### Cambios
- Migración local `20261113000000_estados_y_dueno_de_origen.sql` (política de lectura, `email_owner_name`, `case_full` sin COALESCE y con datos de origen al final, validación del responsable, función de ingesta con `email_owner_name`).
- Pruebas: `backend/tests/estados-dueno-origen-test.mjs` (43 comprobaciones, incluidas en `pnpm test:db`); `ingest-email-test.mjs` actualizado a `email_owner_name`.
- Frontend: tipo `Sn1Info` y campos de origen en `SupportCase`; el repositorio lee la fila de SN1 del caso; la sección A muestra ESTADO (SN1), inicio de ORS, cierre de la orden, cumplimiento SLA, radicado por, responsable de la OT, analista indicado en el correo y dueño histórico, cada uno con su origen.

### Etapa B — propuestas pendientes de aprobación (nada implementado)
**B1. Catálogos de causa raíz por periodo.** Hoy `root_cause_catalog` es plano por aplicación (`unique (application_id, code, final_cause)`, `is_active`), sin periodo ni versión; las causas no se pueden renombrar (protege el histórico) y cada caso guarda `root_cause_id` + copia del texto y del grupo.
- *Modelo:* tabla `root_cause_catalogs` (`id`, `area_id`, `name`, `period_label` libre, `valid_from`, `valid_to` nulo, `status` borrador/activo/cerrado, auditoría) con un solo catálogo activo por área y sin vigencias solapadas; `root_cause_catalog.catalog_id` obligatorio y unicidad `(catalog_id, application_id, code, final_cause)`. La periodicidad es configurable (sin suponer meses).
- *Operaciones* (RPC con permiso `catalogs.manage` y auditoría): crear/clonar un catálogo desde otro (copia filas nuevas, el anterior no se toca), editar mientras sea borrador, activar (cierra el vigente y fija su `valid_to`), cerrar, consultar históricos.
- *Casos:* la causa de un caso apunta a su fila y esa fila pertenece a un catálogo: la referencia histórica queda implícita e inmutable. Solo se ofrecen causas del catálogo activo y de la aplicación; los casos ya clasificados no se revalidan.
- *Impacto sobre lo existente:* las 903 causas pasan a un catálogo «Base (histórico)»; cambia la unicidad; `import_root_causes_batch` recibe el catálogo destino; la validación de causa en el trigger agrega «catálogo activo»; 686 casos sin mapear siguen igual; la pantalla de causas raíz gana selector de catálogo.
**B2. Formulario.** Separar `CaseManagementForm.tsx` (457 líneas) por dominio en secciones (`CaseInfoSection`, `CaseManagementSection`, `CaseProviderSection`, `CaseDatesIndicatorsSection`, `CaseClassificationSection`) y un hook de formulario (estado, cambios sin guardar, errores y guardado); primitivas reutilizables en `components/form/` (campo solo lectura, grupo de opciones, Sí/No); validación solo de lo que la interfaz necesita para habilitar acciones, derivada de una única lista (`caseRules`), sin duplicar las reglas de la base. Decidir entre adoptar `zod`/`react-hook-form` (hoy instalados sin uso) o quitarlos.
**B3. Otras decisiones pendientes.** Registrar la base de la recepción (`correo` / `inicio_ors` / `excel`); implementar o retirar `solution_time_mode`. (Resueltas en «Ajustes finales»: estado del caso gestionable, primera respuesta y minutos de indisponibilidad.)

### Verificación de la Etapa A (local)
`pnpm test:db`: 171 + 44 + 18 + 39 + 43 correctas (la nueva batería `estados-dueno-origen-test.mjs` cubre estados, dueño/analista, fechas, primera respuesta, campos calculados, RLS e historial) · `pnpm test:perf`: dentro de los límites · frontend: `tsc`, `eslint` y 34 pruebas unitarias · e2e: 8 archivos, 87 comprobaciones.
**Arreglo de las pruebas e2e:** los e2e de modo demostración fallaban porque el servidor de pruebas leía `frontend/.env` (ya con credenciales reales) y arrancaba en modo Supabase. Ahora usan `frontend/e2e/vite.e2e.config.ts`, que ignora los `.env` (`envDir` a un directorio vacío); el servidor de Supabase simulado recibe sus variables solo por el entorno del proceso. Una comprobación de tiempos (`bandejas-servidor`) falla si se ejecuta con la máquina saturada: conviene correr los e2e sin otras tareas pesadas.
**Sin probar:** nada de esto contra un proyecto Supabase real; la migración `20261113000000` **no está aplicada** en producción.

### Ajustes finales de la Etapa A (aprobados): primera respuesta, ESTADO CASO e indisponibilidad
Migración local `20261114000000_primera_respuesta_estado_caso_indisponibilidad.sql` (**sin aplicar**, después de la 20261113):
- **Primera respuesta N2:** el trigger de `case_management` la fija solo si quien guarda es el analista N2 asignado en ese momento (perfil con rol `ANALYST_N2`). No cuentan el líder, otros usuarios, el servidor, las reasignaciones ni las importaciones; una vez fijada no se sobrescribe y nadie puede escribirla.
- **ESTADO CASO** (`case_management.case_status`): editable por el analista dueño (RLS: caso abierto) o el líder, validado contra el catálogo `helpeople_statuses` y auditado como «Estado del caso». ESTADO de SN1 (`helpeople_requests.order_status`) sigue de solo lectura. `import_helpeople_batch` ya **no** sobrescribe `case_status` en casos existentes (solo lo siembra al crear un caso). Compatibilidad: `case_inconsistencies` compara el estado de gestión con el ESTADO de SN1 (y con `case_status` solo si el caso no tiene fila en SN1), para que la regla conserve su sentido.
- **Minutos de indisponibilidad:** la base ya los conservaba y solo los exige al cerrar con «Sí». Se corrigió el repositorio del frontend, que mandaba `null` al pasar a «No».
- **Revisión de la migración 20261113:** sin hallazgos que corregir en la propia migración (ver informe). Pruebas: `estados-dueno-origen-test.mjs` ahora con 71 comprobaciones; `local-rls-test.mjs` 170 (se retiró la comprobación que protegía `case_status`, ahora editable, y la de importación se cambió a la regla nueva); frontend 42 pruebas unitarias (8 nuevas en `supabaseCasesRepository.test.ts`); e2e 8 archivos (los simuladores HTTP ahora sirven `helpeople_statuses`).

### Preparación del frontend para publicar (tras aplicar 20261113 y 20261114 en producción)
Solo ajustes de integración, sin cambios de backend: la primera respuesta sin registrar ahora explica cuándo se fija («Se registra con el primer cambio del analista asignado»), el selector de ESTADO CASO tiene nombre accesible y la pantalla de parámetros describe la regla aprobada de primera respuesta (antes decía «falta confirmar»). El e2e `analista-supabase` pasa de 10 a 18 comprobaciones: fecha de primera respuesta fijada por la base, edición de ESTADO CASO que envía solo `case_status` sin tocar SN1 ni `cases`, y minutos de indisponibilidad que ni se envían ni se borran al pasar a «No». Compatibilidad con el esquema real: las 35 columnas y tablas que consulta el frontend existen en producción.


### Listas del Excel administrables (hoja `parametros`) — local, migración 20261117 sin aplicar
La pantalla **Parámetros** del administrador reemplaza la hoja `parametros` del Excel: pestañas *Estados de gestión*, *Aplicaciones y proveedores*, *Tipos de error*, *Estados del caso*, *Grupos de causa raíz*, *Respuestas Sí / No* (fijas), *Reglas del sistema* (los umbrales de antes) e *Historial de cambios*. Todas las listas se pueden **renombrar y ampliar**; **Catálogos** queda solo con las causas raíz (su grupo ahora sale de la lista editable).
- **Migración local `20261117000000_catalogos_editables.sql`:** `helpeople_statuses.is_active`; tabla `root_cause_groups` (con `bucket` tecnológico / no tecnológico / otro, que es lo que cuenta el tablero); renombrar propaga el nombre a los casos existentes sin contar como gestión del analista (ni `last_managed_at`, ni primera respuesta, ni auditoría de caso); renombrar una aplicación deja el nombre anterior como equivalencia; `catalog_audit_log` inmutable (solo `catalogs.manage` lo lee).
- **Valores con candado (no se renombran ni se desactivan):** estados de gestión `Cerrada`, `Escalado Al Proveedor`, `Diagnostico SN2`; estados del caso Abierta, Aceptada, Pendiente por Aceptación, Suspendida, Cerrada, Anulada; los grupos base no se desactivan. La lista «Primera respuesta 1–9» del Excel no se incluye (se calcula sola).
- **Pruebas:** `catalogos-editables-test.mjs` (49), `pnpm test:db` completo, frontend `tsc`/`eslint`/42 unitarias, e2e `administracion` con 23 comprobaciones. **Sin probar** contra Supabase real.

### Cargar Base SN1 (menú nuevo) — local, migración 20261117010000 sin aplicar
- **Menú «Cargar Base SN1»** (permiso `cases.import`, líder): sube el Excel/CSV con solo la hoja *Base SN1* (acepta el nombre con espacio final del original). La carga es `import_helpeople_batch` (sin cambios): une por IDSOLICITUD (gana la primera fila), actualiza estado SN1, vencimiento, SLA y aplicación de los casos existentes, crea o deja «sin registrar» las solicitudes de N2 que no existen según el parámetro, y guarda el resto solo como copia. No toca ESTADO CASO ni la gestión del analista. «Importaciones» conserva el catálogo de causa raíz y el historial.
- **Cruce:** vista `sn1_cruce` (migración 20261117010000) y panel en la página: casos abiertos que aparecen en la base, por estado de SN1, los que **no** aparecen y los que se contradicen (abierto en N2 y cerrado en SN1, o al revés).
- **Bandejas del analista:** `case_list` agrega `sn1_status` y las bandejas «Mis casos», «Pendientes» y «Escalados» muestran la columna **Estado SN1**.
- **Error corregido:** el lector buscaba la columna `fechainiciors` en vez de `fechainicioors`: FECHA INICIO ORS (y su hora) nunca se importaba. Ahora hay una prueba con los 35 encabezados reales de la hoja.
- **Pruebas:** `base-sn1-test.mjs` (14), unitarias del lector, e2e `importaciones` (13). **Sin probar** contra Supabase real ni con el archivo real de ~8.700 filas en el navegador.

### El plazo pasa a ser el Cumplimiento SLA de Helpeople (24/11/2026) — migración 20261124000000 sin aplicar
Decisión del líder: ya no se usan tiempos de vencimiento. El dato es la columna «Cumplimiento SLA» de Base SN1 (Cumple / No Cumple), que la importación guarda en `cases.sla_met` (ya no se usa «Evaluar Cumplimiento sin Cierre» como respaldo).
- **Bandejas:** la columna «Plazo», su filtro y su orden pasan a «Cumplimiento SLA» (`case_list.sla_status`: cumple / no_cumple / sin_dato). Los indicadores «Próximos a vencer» y «Vencidos» pasan a «Cumplen SLA» y «No cumplen SLA» (abiertos).
- **Inconsistencias:** «Vencido según Helpeople y aún abierto» se reemplaza por «No cumple SLA según Helpeople y sigue abierto» (`sla_no_cumple`); la columna Plazo pasa a Cumplimiento SLA.
- **Tablero y exportación (Resumen):** abiertos que cumplen / no cumplen SLA; «Cumplimiento SLA» = % de casos con «Cumple» entre los que traen el dato.
- **Ficha:** se quitan la fecha de vencimiento y el semáforo; se muestra el Cumplimiento SLA.
- `due_status` y `due_eff` se conservan en la base (no se borra nada) pero la interfaz no los usa.
- **Pruebas:** `base-sn1-test.mjs` 18, `catalog-seed-test` ajustada, `pnpm test:db` completo, 43 unitarias, e2e bandejas, ficha, líder y exportación.

### Correo original (.msg) en la ficha del caso (24/11/2026) — migración 20261124010000 y función ingest-email sin publicar
- **Conector:** después de enviar un correo que crea o enlaza un caso, lo guarda como `.msg` (MailItem.SaveAs, Unicode) y lo sube al caso: pide a `ingest-email` un permiso de subida de un solo uso (`msg_upload`), sube el archivo y confirma (`msg_confirm`). También sube el `.msg` de correos ya procesados que aún no lo tengan. Máximo 25 MB; un error se reintenta en el siguiente ciclo.
- **Servidor:** almacenamiento privado «correos» (`<caso>/<huella>.msg`); leer exige poder ver el caso (RLS de `cases`); nadie sube ni borra desde la plataforma. `cases.email_msg_path` lo escribe solo el servidor tras comprobar que el archivo existe.
- **Ficha:** botón «Abrir correo original»: enlace temporal de 2 minutos; el navegador descarga el `.msg` y Outlook clásico lo abre con el hilo, imágenes y adjuntos.
- **Pruebas:** conector 48, e2e `analista-supabase` 25, `pnpm test:db` completo (la parte de almacenamiento no existe en PGlite y se omite allí). **Sin probar** contra Supabase real ni con Outlook.

### Historial específico y rechazo de casos (25/11/2026) — migración 20261125000000 sin aplicar
- **Historial:** una entrada por acción (lo guardado junto), con título específico y detalle dato · antes · ahora; la novedad como cita. Sin cambios en la base.
- **Rechazar caso (analista dueño, caso abierto, con motivo):** `reject_case` lo marca anulado y rechazado (`rejected_at`, `rejected_by`, `reject_reason`). La política de lectura de `cases` oculta los rechazados al líder, así que desaparecen de bandejas, vista completa, exportaciones, tablero, inconsistencias, cruce SN1, historial y trazabilidad; solo el analista los ve en «Casos rechazados» y puede restaurarlos (`restore_rejected_case`). Nada se borra.
- **Pruebas:** `rechazo-casos-test.mjs` (26), `pnpm test:db` completo, 5 unitarias del historial, e2e de la ficha (29).

### Causa raíz siempre disponible y el líder crea causas (25/11/2026) — migración 20261125010000 sin aplicar
- El analista elige **cualquier causa raíz activa** del catálogo (antes solo las de la aplicación del caso; los casos sin aplicación se quedaban sin opciones). La ficha agrupa por aplicación y muestra primero las de la aplicación del caso. Una causa desactivada se rechaza.
- El **líder N2** crea causas nuevas (permiso `root_causes.create`, menú Líder → «Causas raíz»). Activar o desactivar sigue siendo del administrador. El analista no crea causas.
- **Pruebas:** `local-rls-test` con 5 comprobaciones nuevas (174), batería completa, e2e de ficha, administración y líder.
