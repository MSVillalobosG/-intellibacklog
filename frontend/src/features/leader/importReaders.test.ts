import { describe, expect, it } from 'vitest'
import { dedupeFirst, isEmptyRow, mapHelpeopleRow, mapRootCauseRow, normalizeHeader, parseCsv, tableFromMatrix, toIso } from './importReaders'

describe('lectura de archivos de importación', () => {
  it('normaliza encabezados sin tildes, mayúsculas ni signos', () => {
    expect(normalizeHeader('Causa Final (usar para el backlog)')).toBe('causafinalusarparaelbacklog')
    expect(normalizeHeader('# ORDEN SERVICIO')).toBe('ordenservicio')
    expect(normalizeHeader('APLICACIÓN')).toBe('aplicacion')
  })

  it('convierte seriales de Excel, fechas dd/mm/aaaa y objetos Date a hora de Bogotá', () => {
    expect(toIso('45673.39671296296')).toBe('2025-01-16T09:31:16-05:00')
    expect(toIso('15/01/2026 8:05')).toBe('2026-01-15T08:05:00-05:00')
    expect(toIso(new Date(Date.UTC(2026, 0, 15, 8, 5, 0)))).toBe('2026-01-15T08:05:00-05:00')
  })

  it('suma la hora de otra columna solo si la fecha viene sin hora', () => {
    expect(toIso('15/01/2026', '09:31:16')).toBe('2026-01-15T09:31:16-05:00')
    expect(toIso('15/01/2026 10:00', '09:31:16')).toBe('2026-01-15T10:00:00-05:00')
  })

  it('rechaza fechas imposibles o texto', () => {
    expect(toIso('31/02/2026')).toBeUndefined()
    expect(toIso('15/15/2025 16:25')).toBeUndefined()
    expect(toIso('abc')).toBeUndefined()
    expect(toIso('')).toBeUndefined()
  })

  it('lee CSV con comillas, saltos de línea y punto y coma', () => {
    expect(parseCsv('a;b\n"x;1";"dice ""hola"""\n')).toEqual([['a', 'b'], ['x;1', 'dice "hola"']])
    expect(parseCsv('﻿a,b\r\n1,"2\n3"\r\n')).toEqual([['a', 'b'], ['1', '2\n3']])
  })

  it('arma filas por encabezado normalizado', () => {
    expect(tableFromMatrix([['IDSOLICITUD', 'Estado Orden'], ['100', 'Cerrada']])).toEqual([{ idsolicitud: '100', estadoorden: 'Cerrada' }])
  })

  it('lee TODOS los encabezados reales de la hoja Base SN1 (columnas A a AI) sin que ninguno se pierda por un nombre mal escrito', () => {
    const headers = ['IDSOLICITUD', 'Numero Solicitudes', 'ESTADO ORS', '# ORDEN SERVICIO', 'ESTADO ORDEN', 'Numero Ordenes', 'FECHA INICIO ORS', 'FECHA S.INICIO ORS', 'HORA INICIO ORS',
      'DIA INICIO ORS', 'MES  INICIO ORS', 'AÑO INICIO ORS', 'FECHA VENCIMIENTO SOLICITUD', 'FECHA VENCIMIENTO S.SOLICITUD', 'HORA VENCIMIENTO SOLICITUD', '# ORDEN TRABAJO',
      'ORDEN TRABAJO CONT', 'NATURALEZA', 'SERVICIO (CAS)', 'ACTIVIDAD', 'APLICACIÓN', 'USUARIO', 'NOMBRE USUARIO', 'USUARIO RADICA', 'NOMBRE USUARIO RADICA', 'RECIBIDA POR',
      'NOMBRE RECIBIDA POR', 'USUARIO RESPONSABLE OT', 'NOMBRE USUARIO RESPONSABLE OT', 'DESCRIPCION SOLICITUD', 'Fecha Vencimiento Data', 'Fecha Ahora Data',
      'Evaluar Cumplimiento sin Cierre', 'Cumplimiento SLA', 'FECHA CIERRE ORDEN SERVICIO']
    const byHeader: Record<string, unknown> = {
      IDSOLICITUD: '430480', 'ESTADO ORS': 'cerrada', '# ORDEN SERVICIO': '430510', 'ESTADO ORDEN': 'Cerrada', 'FECHA INICIO ORS': '45673.39671296296',
      'FECHA VENCIMIENTO SOLICITUD': '45680.396527777775', NATURALEZA: 'Incidente', 'SERVICIO (CAS)': 'SOPORTE APLICACIONES', ACTIVIDAD: 'Error Aplicación', 'APLICACIÓN': 'GESTOR',
      USUARIO: 'mjoven', 'NOMBRE USUARIO': 'MARIA JOVEN CRUZ', 'USUARIO RADICA': 'dggomez', 'RECIBIDA POR': 'jsardila', 'USUARIO RESPONSABLE OT': 'dggomez',
      'NOMBRE USUARIO RESPONSABLE OT': 'Diego Gomez', 'DESCRIPCION SOLICITUD': 'Buenos días', 'Cumplimiento SLA': 'Cumple', 'FECHA CIERRE ORDEN SERVICIO': '45673.611898148149',
    }
    const [row] = tableFromMatrix([headers, headers.map((h) => byHeader[h])])
    const mapped = mapHelpeopleRow(row)
    expect(Object.entries(mapped).filter(([, value]) => value === undefined)).toEqual([])
    expect(mapped).toMatchObject({ request_id: '430480', started_at: '2025-01-16T09:31:16-05:00', closed_at: '2025-01-16T14:41:08-05:00', application: 'GESTOR', requester_name: 'MARIA JOVEN CRUZ' })
  })

  it('mapea una fila de Base SN1 y toma el cumplimiento de SLA con respaldo', () => {
    const row = mapHelpeopleRow({
      idsolicitud: ' 100 ', estadoors: 'cerrada', estadoorden: 'Cerrada', fechainicioors: '45673.39671296296', fechavencimientosolicitud: '45680.5',
      usuarioradica: 'jperez', cumplimientosla: 'No Cumple', aplicacion: 'GESTOR',
    })
    expect(row).toMatchObject({ request_id: '100', helpeople_status: 'cerrada', order_status: 'Cerrada', started_at: '2025-01-16T09:31:16-05:00', due_at: '2025-01-23T12:00:00-05:00', filed_by: 'jperez', sla_compliance: 'No Cumple' })
    expect(mapHelpeopleRow({ idsolicitud: '1', cumplimientosla: 'Cumple', evaluarcumplimientosincierre: 'No Cumple' }).sla_compliance).toBe('Cumple')
    // El SLA sale SOLO de «Cumplimiento SLA»: «Evaluar Cumplimiento sin Cierre» ya no se usa como respaldo.
    expect(mapHelpeopleRow({ idsolicitud: '1', evaluarcumplimientosincierre: 'No Cumple' }).sla_compliance).toBeUndefined()
  })

  it('conserva la primera fila de cada solicitud repetida (como la búsqueda del Excel)', () => {
    const { rows, duplicates } = dedupeFirst([{ request_id: '1', order_number: 'A' }, { request_id: '2' }, { request_id: '1', order_number: 'B' }])
    expect(rows.map((r) => r.order_number ?? r.request_id)).toEqual(['A', '2'])
    expect(duplicates).toBe(1)
  })

  it('mapea el catálogo de causa raíz usando «Causa Final (usar para el backlog)»', () => {
    const row = mapRootCauseRow({ aplicacion: 'Orion', codigo: 'CIT1', causaraizgrupo: 'Tecnológico', causaraizdetalle: 'Detalle', causafinalusarparaelbacklog: 'Falla de aplicación - x' })
    expect(row).toMatchObject({ application: 'Orion', code: 'CIT1', group_name: 'Tecnológico', final_cause: 'Falla de aplicación - x', detail: 'Detalle' })
    expect(isEmptyRow(mapRootCauseRow({}))).toBe(true)
  })
})
