# Matriz de los 26 campos de CASOS (Etapa A)

Estado: verificado **en local** (PostgreSQL WASM con `auth.uid()` simulado, `pnpm test:db`; navegador con HTTP simulado; compilación y lint del frontend). **Nada se probó contra un proyecto Supabase real con esta migración.**
«Completo» significa que el dato tiene origen, forma de guardarse, validación, lectura en la interfaz y prueba; no basta con que exista la columna.

Componentes: **A** = `CaseRequestSection`, **B/C/D/E** = secciones de `CaseManagementForm`, **Historial** = `CaseTimeline`. Operaciones: `updateOperations` (UPDATE por columnas permitidas), `runAction` (RPC de acción).

| # | Campo Excel | Campo TypeScript | Columna de base de datos | Procedencia | ¿Editable? | Componente | Operación que lo guarda | Validación | Estado |
|---|---|---|---|---|---|---|---|---|---|
| 1 | IDSOLICITUD | `identifiers.requestId` | `cases.request_id` | Correo / importación / alta del líder | Solo lectura | Encabezado y A | Se fija al crear | `trim`, obligatorio, único por área (BD) | Completo |
| 2 | HELPDESK PROVEEDOR | `identifiers.providerServiceNumber` | `cases.provider_service_number` | Analista | Editable | B | `updateOperations` → UPDATE `cases` | Obligatorio para escalar al proveedor (trigger BD y asistente); independiente de `order_number` | Completo |
| 3 | APLICACIÓN | `application`, `applicationId` | `cases.application_id` (+ `application`) | Base SN1 / importación (el correo no la trae) | Solo lectura | A | Importación del reporte / ingesta | Del catálogo o de un alias (trigger BD) | Completo |
| 4 | DUEÑO DEL CASO | `operations.owner`, `ownerId`; origen: `sn1.filedBy`, `emailOwnerName`, `legacyOwner` | `cases.owner_id`; origen: `helpeople_requests.filed_by`, `cases.email_owner_name`, `cases.legacy_owner` | Asignación (nombre del saludo del correo o líder); origen = USUARIO RADICA de SN1 | Solo lectura para el analista; el líder reasigna | A; diálogo de reasignación (líder) | UPDATE `cases.owner_id` | Perfil activo `ANALYST_N2` del área (trigger nuevo); el dato de origen nunca sobrescribe al analista | **Completo (corregido)** |
| 5 | ASUNTO DEL CASO | `subject` | `cases.subject` | Correo (primer párrafo útil; el asunto original y la descripción se conservan aparte) | Solo lectura en la ficha | Encabezado y A | Se fija al crear | ≤ 300 caracteres | Completo |
| 6 | FECHA DE ÚLTIMA GESTIÓN | `dates.lastManagedAt` | `case_management.last_managed_at` | Sistema | Solo lectura | B | Trigger en cada cambio real | Calculado; el cliente no puede escribirla (probado) | Completo |
| 7 | FECHA ÚLTIMA RESPUESTA DEL PROVEEDOR | `dates.lastProviderResponseAt` | `case_management.last_provider_response_at` | Acción «Respuesta del proveedor» | Solo lectura | B | `runAction` → RPC `register_provider_response` (+ novedad) | Solo si el caso está escalado al proveedor; fecha del servidor | Completo |
| 8 | NOMBRE PROVEEDOR | `operations.providerName` | `case_management.provider_name` | Catálogo aplicación → proveedor | Solo lectura | B | Trigger al escalar al proveedor | Derivado; el cliente no puede escribirlo | Completo |
| 9 | ESTADO ACTUAL GESTIÓN | `operations.currentManagementStatus` | `case_management.current_management_status` (+ `management_status_id`) | Analista (catálogo) | Editable (proveedor y cierre solo con sus acciones) | B | `updateOperations` | Catálogo activo; ticket para escalar; campos de cierre; reabrir solo el líder con motivo | Completo |
| 10 | OBSERVACIONES | `operations.observations` + eventos `NOVELTY` | `case_management.observations` + `case_audit_log` | Analista | Solo con «Agregar novedad» | B (última) e Historial (todas) | `runAction` → RPC `add_case_note` | 1–1000 caracteres; autor y fecha automáticos; historial inmutable | Completo |
| 11 | TIPO ERROR | `operations.errorType` | `case_management.error_type` (+ `_id`) | Analista (catálogo administrable) | Editable | B | `updateOperations` | Catálogo activo; obligatorio al cerrar | Completo |
| 12 | ESTADO CASO | `operations.caseStatus` | `case_management.case_status` | Gestionado por N2 (se siembra desde SN1 al crear el caso; las importaciones posteriores no lo sobrescriben) | **Editable** (analista dueño con el caso abierto; líder) | B (selector) | `updateOperations` → UPDATE `case_management.case_status` | Catálogo `helpeople_statuses` (trigger BD); auditado como «Estado del caso» | **Completo (ajustado)** |
| 13 | ESTADO | `sn1.orderStatus` | `helpeople_requests.order_status` | Base SN1 | Solo lectura, también para el analista de su caso | A | Importación | Política de lectura ligada a la RLS de `cases`; sin escritura (probado) | **Completo (corregido)**: ya no se mezcla con ESTADO CASO |
| 14 | Afecto al cliente (S/N) | `operations.customerAffected` | `case_management.customer_affected` | Analista | Editable | C | `updateOperations` | Obligatorio al cerrar | Completo |
| 15 | ¿Se escaló a N3? (S/N) | `operations.escalatedToN3` | `case_management.escalated_to_n3` | Acción «Escalar a N3» | Solo lectura | C | `runAction` → RPC `escalate_to_n3` | Una sola vez; irreversible | Completo |
| 16 | Fecha en que se escaló a SN3 | `dates.escalatedToN3At` | `case_management.escalated_to_n3_at` | Acción «Escalar a N3» | Solo lectura | C | La fija la RPC | Fecha del servidor (no hay fechas incoherentes) | Completo |
| 17 | TIEMPO SOLUCIÓN (MINUTOS) | `results.solutionMinutes` | `case_management.solution_minutes` | Sistema | Solo lectura | D | Trigger al cerrar | Cierre − recepción en minutos calendario; los migrados conservan su valor. Probado que no usa el inicio de ORS en casos de correo | Completo (regla pendiente de confirmación del negocio) |
| 18 | FECHA RECEPCIÓN SN2 | `dates.receivedByN2At` | `case_management.received_by_n2_at` (copia de `cases.received_at`) | Correo = llegada real a N2; reporte de Helpeople = inicio de ORS; migración = valor del Excel | Solo lectura | A | Se fija al crear el caso | Un reporte posterior no la reemplaza (probado); su significado depende del origen | Completo; el significado por origen queda documentado |
| 19 | FECHA PRIMERA RESPUESTA SN2 | `dates.firstResponseByN2At` | `case_management.first_response_by_n2_at` | Sistema | Solo lectura | D | Trigger | Primer cambio real del analista N2 **asignado** (rol `ANALYST_N2`); no cuentan el líder, otros usuarios, el servidor, reasignaciones, importaciones ni guardados sin cambios; nunca se sobrescribe (probado) | **Completo (ajustado)** |
| 20 | FECHA CIERRE | `dates.closedAt` | `case_management.closed_at` | Sistema | Solo lectura | D | Trigger al cerrar; se anula al reabrir y queda en el historial | Cierre de N2, distinto del cierre de la orden (`sn1.closedAt`, aparte) | Completo |
| 21 | RESULTO EN PRIMERA ENTREGA | `results.resolvedOnFirstDelivery` | `case_management.resolved_on_first_delivery` (booleano) | Analista | Editable Sí/No | D | `updateOperations` / asistente de cierre | Obligatorio al cerrar; no se usan los valores 1–9 | Completo |
| 22 | CAUSÓ INDISPONIBILIDAD (S/N) | `results.causedOutage` | `case_management.caused_outage` | Analista | Editable | C | `updateOperations` | Obligatorio al cerrar | Completo |
| 23 | TIEMPO INDISPONIBILIDAD (MINUTOS) | `results.outageMinutes` | `case_management.outage_minutes` | Analista | Editable si causó indisponibilidad | C | `updateOperations` | ≥ 0; obligatorio para cerrar solo si causó indisponibilidad; si pasa a «No» el valor registrado se **conserva** (probado en BD y en el repositorio) | **Completo (ajustado)** |
| 24 | CORRECCION (S/N) | `results.correctionApplied` | `case_management.correction_applied` | Analista | Editable | D | `updateOperations` / asistente de cierre | Obligatorio al cerrar | Completo |
| 25 | CAUSA RAIZ GRUPO | `rootCause.group` | `case_management.root_cause_group` | Catálogo (derivado de la causa) | Solo lectura | E | Trigger al elegir la causa | Tecnológico / No tecnológico | Completo |
| 26 | CAUSA RAIZ | `rootCause.id`, `rootCause.description` | `case_management.root_cause_id` (+ `root_cause`) | Analista (catálogo por aplicación) | Editable | E | `updateOperations` | De la aplicación del caso y activa; obligatoria al cerrar; las causas no se renombran. **Sin versiones ni periodos de catálogo** | Completo para el modelo actual; versiones = Etapa B |

## Campos adicionales de origen (solo lectura, Base SN1)

| Dato | `SupportCase` | Columna | Dónde se ve |
|---|---|---|---|
| Inicio de ORS | `sn1.startedAt` | `helpeople_requests.started_at` | A |
| Cierre de la orden | `sn1.closedAt` | `helpeople_requests.closed_at` | A |
| Cumplimiento SLA | `sn1.slaCompliance` | `helpeople_requests.sla_compliance` | A |
| Radicado por (USUARIO RADICA) | `sn1.filedBy` | `helpeople_requests.filed_by` | A |
| Responsable de la OT | `sn1.responsibleName` | `helpeople_requests.responsible_name` | A |
| Analista indicado en el correo | `operations.emailOwnerName` | `cases.email_owner_name` | A |
| Dueño en el Excel histórico | `operations.legacyOwner` | `cases.legacy_owner` | A |
