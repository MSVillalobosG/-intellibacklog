// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { Workbook } from 'exceljs'
import { buildCasesWorkbook, cellValue, columnWidth, DATE_FORMAT, DAY_FORMAT, exportFileName, toExcelDate } from './excelExport'
import { CASE_COLUMNS, EXCEL_ORDER_FOR_TEST } from './columnsForTest'

const column = (key: string) => CASE_COLUMNS.find((c) => c.key === key)!
const sample = {
  request_id: '100', application: 'GESTOR', customer_affected: true, caused_outage: false, solution_minutes: '45.5',
  received_by_n2_at: '2026-01-15T14:05:00+00:00', last_managed_at: '2026-01-16T05:00:00+00:00', closed_at: null, migration_flags: ['fechas_sin_hora'],
  observations: 'Texto largo\nsegunda línea',
}

async function reload(workbook: Workbook): Promise<Workbook> {
  const loaded = new Workbook()
  await loaded.xlsx.load(await workbook.xlsx.writeBuffer())
  return loaded
}

describe('exportación a Excel', () => {
  it('las fechas son valores reales en hora de Bogotá, no texto', () => {
    expect(toExcelDate('2026-01-15T14:05:00+00:00')?.toISOString()).toBe('2026-01-15T09:05:00.000Z')
    expect(cellValue(column('received_by_n2_at'), sample)).toEqual({ value: new Date('2026-01-15T09:05:00.000Z'), numFmt: DATE_FORMAT })
  })

  it('una fecha migrada sin hora (00:00 de Bogotá) se exporta solo como día', () => {
    expect(cellValue(column('last_managed_at'), sample).numFmt).toBe(DAY_FORMAT)
  })

  it('los números son números y los S/N conservan «Si»/«No»; lo vacío queda vacío', () => {
    expect(cellValue(column('solution_minutes'), sample)).toEqual({ value: 45.5 })
    expect(cellValue(column('customer_affected'), sample)).toEqual({ value: 'Si' })
    expect(cellValue(column('caused_outage'), sample)).toEqual({ value: 'No' })
    expect(cellValue(column('closed_at'), sample)).toEqual({ value: null })
  })

  it('el ancho de columna se ajusta al contenido con un tope', () => {
    expect(columnWidth('ID', ['1'])).toBe(10)
    expect(columnWidth('APLICACIÓN', ['PORTAL TRANSACCIONAL'])).toBe(22)
    expect(columnWidth('X', ['y'.repeat(500)])).toBe(60)
  })

  it('el nombre del archivo lleva la fecha y hora de Bogotá', () => {
    expect(exportFileName('Casos', new Date('2026-01-15T14:05:00Z'))).toBe('Casos_20260115_0905.xlsx')
  })

  it('el libro tiene las columnas del Excel en orden, encabezado fijo, filtros y hojas Resumen e Historial', async () => {
    const book = await reload(await buildCasesWorkbook({
      rows: [sample, { request_id: '101', application: 'SIFI' }],
      summary: { generatedBy: 'Líder', generatedAt: new Date('2026-01-15T14:05:00Z'), filters: ['APLICACIÓN contiene "GEST"'], indicators: [{ label: 'Casos abiertos', value: 12 }], lists: [{ title: 'Casos por aplicación', rows: [{ name: 'GESTOR', count: 9 }] }] },
      history: [{ request_id: '100', created_at: '2026-01-15T14:05:00+00:00', event_type: 'CASE_CLOSED', field_label: 'Estado de gestión', old_value: 'Diagnostico SN2', new_value: 'Cerrada', description: 'Caso cerrado', actor_name: 'Ana' }],
    }))
    expect(book.worksheets.map((s) => s.name)).toEqual(['CASOS', 'Datos adicionales', 'Resumen', 'Historial'])
    const sheet = book.getWorksheet('CASOS')!
    const headers = (sheet.getRow(1).values as string[]).slice(1)
    expect(headers).toEqual(EXCEL_ORDER_FOR_TEST)                       // solo las 26 columnas del Excel, en su orden
    expect(sheet.views[0]).toMatchObject({ state: 'frozen', ySplit: 1, showGridLines: false })
    expect(sheet.rowCount).toBe(3)
    // Formato del Excel original: encabezado con su color por columna y altura, anchos y celdas de color.
    expect(sheet.getRow(1).height).toBeCloseTo(35.15)
    expect((sheet.getRow(1).getCell(1).fill as { fgColor: { argb: string } }).fgColor.argb).toBe('FFB4C6E7')
    expect((sheet.getRow(1).getCell(3).fill as { fgColor: { argb: string } }).fgColor.argb).toBe('FF92D050')
    expect((sheet.getRow(1).getCell(16).fill as { fgColor: { argb: string } }).fgColor.argb).toBe('FFFF0000')
    expect(sheet.getColumn(5).width).toBeCloseTo(95.45)
    const first = sheet.getRow(2)
    expect(first.getCell(1).value).toBe(100)                             // IDSOLICITUD numérico, como en el Excel
    expect((first.getCell(3).fill as { fgColor: { argb: string } }).fgColor.argb).toBe('FF8FAADC')
    expect(first.getCell(18).value).toBeInstanceOf(Date)
    expect(first.getCell(18).numFmt).toBe(DATE_FORMAT)                   // FECHA RECEPCION SN2 con hora
    expect(first.getCell(6).numFmt).toBe(DAY_FORMAT)                     // FECHA DE ULTIMA GESTIÓN solo día
    expect(first.getCell(17).value).toBe(45.5)
    expect(first.getCell(14).value).toBe('Si')
    expect(first.getCell(15).value).toBe('No')                           // ¿Se escalo a N3? sin escalar: «No», nunca vacío
    const extra = book.getWorksheet('Datos adicionales')!
    expect((extra.getRow(1).values as string[]).slice(1)).toEqual(['IDSOLICITUD', ...CASE_COLUMNS.filter((c) => !c.excel).map((c) => c.label)])
    expect(book.getWorksheet('Historial')!.getRow(2).getCell(3).value).toBe('Cierre')
    expect(book.getWorksheet('Resumen')!.getRow(4).getCell(2).value).toBe(2)
  })
})
