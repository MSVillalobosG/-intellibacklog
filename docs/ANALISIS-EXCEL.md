# Cómo funciona el Excel «Backlog Soporte Aplicaciones» (versión «actualizada desbloqueada»)

Análisis de solo lectura del archivo `exel/Backlog Soporte Aplicaciones  actualizada desbloqueada.xlsx`: estructura interna (XML), tablas, fórmulas, validaciones, formato condicional, comentarios y agregados de los datos. No se copió ningún dato personal a este documento.

## 1. Qué es el archivo
- `.xlsx` sin macros (VBA), sin conexiones externas ni Power Query. Requiere Excel 365 (usa `XLOOKUP`).
- 8 hojas: **CASOS**, **Base SN1**, **parametros**, **Causa Raiz Nov**, **Causa raiz Q3**, **Tabla CR Q3**, **Codigos y Causa Raiz**, **Causa Raíz Nueva**.
- «Causa Raiz Nov» pesa 687 MB pero solo por formato vacío arrastrado hasta la fila 1.043.542: tiene 356 filas de datos.
- Frente a la versión «(1)»: mismas reglas y mismos 8.749 registros de SN1; cambian la protección de algunas hojas y columnas auxiliares pegadas.
- Protección: **CASOS**, **parametros** y **Causa Raíz Nueva** siguen protegidas por contraseña (en CASOS no se permite insertar/borrar filas ni columnas, ordenar ni autofiltrar).

## 2. La idea central: tres capas unidas por IDSOLICITUD
1. **`tblSN1` (hoja Base SN1)**: copia **pegada** del reporte de Helpeople (8.749 filas, 7.546 solicitudes; 1.203 solicitudes tienen más de una orden de servicio). **No tiene fórmulas** salvo una columna que marca qué solicitudes ya están en CASOS. Todo lo calculado (vencimiento, SLA) viene ya hecho desde Helpeople.
2. **`tblCasos` (hoja CASOS)**: 26 columnas, 2.511 filas (1.958 con IDSOLICITUD). El analista escribe el IDSOLICITUD y el resto se completa en parte con fórmulas.
3. **`parametros`**: catálogos en 7 tablas que alimentan las listas desplegables con `INDIRECT("tabla[columna]")`.

Todas las búsquedas son `XLOOKUP(IDSOLICITUD, tblSN1[IDSOLICITUD], …)`: devuelve la **primera** fila que coincide (por eso, con varias órdenes por solicitud, gana la primera).

## 3. Las 26 columnas de CASOS: fórmula o manual
| Col | Columna | Cómo se llena |
|---|---|---|
| A | IDSOLICITUD | **Manual** (1.958). Formato condicional marca los duplicados. |
| B | HELPDESK PROVEEDOR | **Manual** (666): número del caso en la herramienta del proveedor. |
| C | APLICACIÓN | **Fórmula**: `APLICACIÓN` de SN1. |
| D | DUEÑO DEL CASO | **Fórmula**: `USUARIO RADICA` de SN1. |
| E | ASUNTO DEL CASO | Manual. |
| F | FECHA DE ULTIMA GESTIÓN | **Manual**. Formato condicional: rojo si `HOY − fecha ≥ 2` días y el estado de gestión no es «Cerrada». |
| G | FECHA ULTIMA RESPUESTA DEL PROVEEDOR | Manual (608). |
| H | NOMBRE PROVEEDOR | **Fórmula**: si ESTADO ACTUAL GESTIÓN está vacío → «N/A»; si es «Escalado al Proveedor» → proveedor de `tblProveedor` según la aplicación (si no está mapeada → «N/A»); cualquier otro estado → «N/A». |
| I | ESTADO ACTUAL GESTIÓN | Manual con lista (`tblEstados`). 532 casos vacíos. |
| J | OBSERVACIONES | Manual, texto libre (una sola celda; no hay historial). |
| K | TIPO ERROR | Manual con lista (`tblTipoError`). |
| L | ESTADO CASO | **Manual** con lista (`tblEstadoCaso`). Comentario: «estado del caso en el día a día, se cambia manualmente». |
| M | ESTADO | **Fórmula**: `ESTADO ORDEN` de SN1 (2.102 celdas; 409 sobrescritas a mano). Comentario: «estado en Helpeople». |
| N | Afecto al cliente (S/N) | Manual (Si/No). |
| O | ¿Se escaló a N3? (S/N) | Manual (Si/No). |
| P | Fecha en que se escaló a SN3 | Manual (58). Comentario: **obligatoria si se escaló a N3**. |
| Q | TIEMPO SOLUCION (MINUTOS) | **Manual** (1.847). Ver §5. |
| R | FECHA RECEPCION SN2 | **Fórmula**: `FECHA INICIO ORS` de SN1. |
| S | FECHA PRIMERA RESPUESTA SN2 | **Manual** (comentario: «sin fórmula, se deja manual»). |
| T | FECHA CIERRE | **Fórmula**: `FECHA CIERRE ORDEN SERVICIO` de SN1 (vacía si SN1 no la trae). |
| U | RESULTO EN PRIMERA ENTREGA | Manual. Comentario: «**SI - NO, número entero no**». Datos reales: solo Si (1.433) / No (518). La lista 1–9 (`tblRespuestaPrimera`) es un resto sin uso. |
| V | CAUSÓ INDISPONIBILIDAD (S/N) | Manual. |
| W | TIEMPO INDISPONIBILIDAD (MINUTOS) | Manual (9 celdas son `=TIEMPO SOLUCION`). |
| X | CORRECCION (S/N) | Manual. |
| Y | CAUSA RAIZ GRUPO | Manual: «TECNOLOGICO» / «NO TECNOLOGICO». |
| Z | CAUSA RAIZ | **Texto libre**, sin lista: el analista copia la «Causa Final» del catálogo. |

**Solo 6 de 26 columnas son fórmulas** (C, D, H, M, R, T).

## 4. Catálogos (hoja `parametros`) y listas desplegables
- **Estado de gestión (7):** Pendiente Respuesta Usuario, Escalado Al Proveedor, Pendiente Respuesta Infraestructura, Diagnostico SN2, Pendiente Ejecución SBD, Escalado Al Administrador, Cerrada. (Los datos usan además «Pendiente Ejecución Operadores».)
- **Aplicación → proveedor (8 pares):** CALYPSO Corfi→NASDAQ, SIFI→ITC, PROMETEO→SCRIPTIA, COR INTERNO→DATA IFX, ETRADING→DATA IFX, LINKWORK→LINKPORT, NEFFI→IDEA, ONE ID→DAVINCI.
- **Tipo de error (5):** Error de Aplicación, Error de Infraestructura, Error De Usuario, Solicitud Información, Cambio de Datos. (Los datos usan también «Requerimiento», 177 casos; un comentario lo lista.)
- **Estado del caso (3):** Abierta, Suspendida, Cerrada. Los datos usan además Anulada (6) y Aceptada (1): la lista no se hace cumplir del todo.
- **Si/No, grupo de causa (TECNOLOGICO / NO TECNOLOGICO) y 1–9.**
- Las validaciones tienen defectos: una lista Si/No quedó aplicada sobre rangos de las columnas A, J y Z (sin tipo, no restringe) y las columnas N, O, V, X no tienen lista aunque los comentarios piden «si, no, no aplica».

## 5. Reglas y hallazgos que importan para replicar
1. **TIEMPO SOLUCIÓN no es «cierre − recepción».** Solo coincide en 6 de 1.650 casos comparables. Mediana 60 min (cierre−recepción tarda días); el 98 % son múltiplos de 5 min y los valores más repetidos son 60 (413), 10 (220), 120, 15, 30. Es una **estimación del tiempo de trabajo del analista**, escrita a mano.
2. **FECHA RECEPCION SN2 = inicio de ORS en SN1**, no la llegada real del correo. La mediana entre recepción y primera respuesta es 7 min y en el 15 % de los casos (256 de 1.704) la primera respuesta es **anterior** a la «recepción».
3. **FECHA CIERRE = cierre de la orden en SN1**, no el momento en que el analista cierra en N2.
4. **SLA (calculado en Helpeople, no en el Excel):** «cumple» si `FECHA CIERRE ORDEN SERVICIO ≤ Fecha Vencimiento Data`; coincide en el **100 %** de 7.569 casos comparables (7.327 cumplen, 242 no).
5. **Semáforo de gestión:** el Excel resalta a **2 días** sin gestión (la plataforma tiene 5 por defecto).
6. **Duplicados:** se resaltan en rojo; la plataforma los impide.
7. **Calidad de datos:** valores sueltos en CAUSA RAIZ GRUPO y CORRECCIÓN, «n/a» en indisponibilidad, 532 estados de gestión vacíos (528 cerrados en Helpeople), 53 casos con ESTADO CASO ≠ ESTADO, 199 IDSOLICITUD sin fila en SN1 (APLICACIÓN vacía).

## 6. Hojas de causa raíz y tabla dinámica
- **Codigos y Causa Raiz** (1.031 filas: Aplicación, Siglas, Causa Raíz): catálogo **antiguo**, con filas de grupo («TECNOLOGICOS»).
- **Causa Raíz Nueva** (904 filas): catálogo **vigente** (Aplicación, Código, Grupo, Detalle, Origen, Origen Detalle, Detalle 2, **Causa Final**). `Causa Final = TRIM(Origen) & " - " & TRIM(Origen Detalle)` (vacía si falta alguno de los dos: 47 filas). 27 aplicaciones, 892 códigos distintos, 12 pares aplicación-código repetidos con causas distintas.
- **Causa Raiz Nov** (356 casos) y **Causa raiz Q3** (304 solicitudes cerradas del reporte de Helpeople, con su propia clasificación `PROB_DESCRIPCION`): extractos para analizar por periodo.
- **Tabla CR Q3 / TablaDinámica3**: filas = TIPO ERROR y CAUSA RAIZ; valor = cuenta de casos; filtros = FECHA CIERRE y APLICACIÓN. Es el informe «errores por tipo y causa, por aplicación y periodo».

## 7. Cómo se trabaja con el Excel (flujo)
1. Se pega el reporte de Helpeople en `tblSN1`.
2. El analista escribe el IDSOLICITUD en CASOS y se completan APLICACIÓN, DUEÑO, ESTADO, RECEPCIÓN y CIERRE.
3. Con el trabajo diario, el analista actualiza a mano estado, última gestión, observaciones, tiempos y, al cerrar, el resultado y la causa raíz.
4. Para el análisis, se copian casos a «Causa Raiz …» y se usa la tabla dinámica.

## 8. Comparación con la plataforma
| Tema | Excel | Plataforma hoy | Estado |
|---|---|---|---|
| Unión por IDSOLICITUD, primera orden gana | XLOOKUP | Importación de SN1, primera fila gana | Igual |
| APLICACIÓN, DUEÑO origen, ESTADO | Fórmulas de SN1 | SN1 + asignación por correo; datos de origen visibles | Igual (mejorado) |
| NOMBRE PROVEEDOR | Solo si «Escalado al Proveedor» y app mapeada | Trigger equivalente | Igual |
| Observaciones | Una celda | Historial inmutable | Mejora |
| Última gestión / primera respuesta | Manuales | Automáticas | Distinto (ver §9) |
| **TIEMPO SOLUCIÓN** | Estimación manual de minutos de trabajo | Calcula minutos calendario recepción→cierre | **Distinto: decisión** |
| **FECHA CIERRE** | Cierre de la orden en SN1 | Cierre en N2 (el de SN1 se muestra aparte) | **Distinto: decisión** |
| FECHA RECEPCION | Inicio de ORS | Llegada real (correo) o inicio de ORS (según origen) | Distinto, documentado |
| Semáforo de gestión | 2 días | 5 días (parámetro) | **Ajustar parámetro** |
| ESTADO CASO | Manual, 3 valores en lista (5 usados) | Gestionable, 6 valores | Ajustable |
| Causa raíz | Texto libre | Catálogo por aplicación | Mejora |
| Resultado 1.ª entrega | Si/No | Si/No | Igual |
| N3 con fecha obligatoria | Regla escrita | Fecha automática | Igual (mejorado) |
| Informe tipo de error × causa raíz | Tabla dinámica | No existe | **Pendiente** |
| Catálogo antiguo / nuevo / por periodo | Hojas aparte | Un solo catálogo | Etapa B |

## 9. Decisiones que dependen del equipo
1. **Tiempo de solución:** ¿minutos de trabajo estimados por el analista (como el Excel) o tiempo transcurrido? Propuesta: capturar al cerrar un campo manual de «minutos de gestión» (equivale al Excel) y conservar el transcurrido como indicador aparte.
2. **FECHA CIERRE** en reportes y exportación: ¿cierre de SN1 (como el Excel) o de N2?
3. **Primera respuesta:** el Excel guarda la fecha en que el analista respondió (puede ser anterior al registro en la plataforma).
4. **Umbral de «sin gestión»:** 2 días (Excel) frente a 5 (parámetro actual, editable desde Parámetros).
5. **Informe de errores por tipo y causa raíz** por aplicación y periodo de cierre.
