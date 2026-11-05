export { CASE_COLUMNS } from '../leader/columns'

/** The 26 headers of the original Excel "CASOS" sheet, in order (the contract the export must keep). */
export const EXCEL_ORDER_FOR_TEST = [
  'IDSOLICITUD', 'HELPDESK PROVEEDOR', 'APLICACIÓN', 'DUEÑO DEL CASO', 'ASUNTO DEL CASO', 'FECHA DE ULTIMA GESTIÓN',
  'FECHA ULTIMA RESPUESTA DEL PROVEEDOR', 'NOMBRE PROVEEDOR', 'ESTADO ACTUAL GESTIÓN',
  'OBSERVACIONES (Hallazgos, gestión realizada, el por que esta en ese estado aun)', 'TIPO ERROR', 'ESTADO CASO', 'ESTADO',
  'Afecto al cliente(S/N)', '¿Se escalo a N3?(S/N)', 'Fecha en que se escalo a SN3', 'TIEMPO SOLUCION (MINUTOS)',
  'FECHA RECEPCION SN2 (FORMATO DD/MM/YYYY/ :HH:MM)', 'FECHA PRIMERA RESPUESTA SN2 (FORMATO DD/MM/YYYY :HH:MM)', 'FECHA CIERRE',
  'RESULTO EN PRIMERA ENTREGA', 'CAUSÓ INDISPONIBILIDAD (S/N)', 'TIEMPO INDISPONIBILIDAD (MINUTOS)', 'CORRECCION (S/N)',
  'CAUSA RAIZ GRUPO', 'CAUSA RAIZ',
]
