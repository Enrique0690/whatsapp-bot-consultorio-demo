import { describe, expect, test } from 'bun:test'
import { diaSemana, esFechaValida, fechaLegible, momentoLocal, sumarDias } from '../src/agenda/tiempo'

describe('tiempo', () => {
  test('convierte el instante a la hora local del consultorio', () => {
    // 02:30 UTC del día 8 todavía es el día 7 en Guayaquil (UTC-5).
    expect(momentoLocal(new Date('2026-12-08T02:30:00Z'), 'America/Guayaquil')).toEqual({ fecha: '2026-12-07', hora: '21:30' })
  })

  test('suma días cruzando mes y año', () => {
    expect(sumarDias('2026-12-30', 3)).toBe('2027-01-02')
    expect(sumarDias('2028-02-28', 1)).toBe('2028-02-29')
  })

  test('día de la semana y fecha legible', () => {
    expect(diaSemana('2026-12-13')).toBe('domingo')
    expect(fechaLegible('2026-12-09')).toBe('miércoles 9 de diciembre')
  })

  test('valida fechas reales', () => {
    expect(esFechaValida('2026-12-31')).toBe(true)
    expect(esFechaValida('2026-02-30')).toBe(false)
    expect(esFechaValida('31/12/2026')).toBe(false)
  })
})
