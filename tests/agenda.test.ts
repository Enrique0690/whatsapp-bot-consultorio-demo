import { beforeEach, describe, expect, test } from 'bun:test'
import { Agenda } from '../src/agenda/agenda'
import { abrirBaseDeDatos, EspacioOcupadoError, RepositorioCitas } from '../src/almacen/sqlite'
import { consultorio } from '../src/consultorio'

// Lunes 7 de diciembre de 2026, 10:00 en Guayaquil (UTC-5).
const LUNES_10AM = new Date('2026-12-07T15:00:00Z')

let ahora: Date
let repositorio: RepositorioCitas
let agenda: Agenda

const cita = (datos: Partial<{ telefono: string; paciente: string; especialidad: string; fecha: string; hora: string }> = {}) => ({
  telefono: '593990000001',
  paciente: 'Ana Torres',
  especialidad: 'pediatria',
  fecha: '2026-12-08',
  hora: '09:00',
  ...datos,
})

beforeEach(() => {
  ahora = LUNES_10AM
  repositorio = new RepositorioCitas(abrirBaseDeDatos(':memory:'))
  agenda = new Agenda(consultorio, repositorio, () => ahora)
})

describe('espacios del día', () => {
  test('de lunes a viernes: mañana y tarde, sin la hora de almuerzo', () => {
    const espacios = agenda.espaciosDelDia('2026-12-08')

    expect(espacios).toHaveLength(16)
    expect(espacios[0]).toBe('08:00')
    expect(espacios.at(-1)).toBe('16:30')
    expect(espacios).not.toContain('13:00')
    expect(espacios).not.toContain('13:30')
  })

  test('el sábado solo atiende en la mañana', () => {
    expect(agenda.espaciosDelDia('2026-12-12')).toEqual([
      '08:00', '08:30', '09:00', '09:30', '10:00', '10:30', '11:00', '11:30',
    ])
  })

  test('el domingo no hay espacios', () => {
    expect(agenda.espaciosDelDia('2026-12-13')).toEqual([])
  })
})

describe('espacios libres', () => {
  test('hoy solo ofrece horas con la anticipación mínima (60 min)', () => {
    const libres = agenda.espaciosLibres('pediatria', '2026-12-07')

    expect(libres[0]).toBe('11:00')
    expect(libres).not.toContain('10:30')
  })

  test('no ofrece fechas pasadas ni más allá de 14 días', () => {
    expect(agenda.espaciosLibres('pediatria', '2026-12-06')).toEqual([])
    expect(agenda.espaciosLibres('pediatria', '2026-12-21')).toHaveLength(16)
    expect(agenda.espaciosLibres('pediatria', '2026-12-22')).toEqual([])
  })

  test('rechaza especialidades y fechas inválidas', () => {
    expect(agenda.espaciosLibres('cardiologia', '2026-12-08')).toEqual([])
    expect(agenda.espaciosLibres('pediatria', '2026-02-30')).toEqual([])
    expect(agenda.espaciosLibres('pediatria', 'mañana')).toEqual([])
  })

  test('un espacio reservado deja de ofrecerse solo para esa especialidad', () => {
    agenda.agendar(cita())

    expect(agenda.espaciosLibres('pediatria', '2026-12-08')).not.toContain('09:00')
    expect(agenda.espaciosLibres('odontologia', '2026-12-08')).toContain('09:00')
  })

  test('días disponibles salta domingos y días llenos', () => {
    for (const hora of agenda.espaciosDelDia('2026-12-12')) {
      agenda.agendar(cita({ telefono: `tel-${hora}`, especialidad: 'odontologia', fecha: '2026-12-12', hora }))
    }

    const dias = agenda.diasDisponibles('odontologia', 6)

    expect(dias).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-14'])
  })

  test('después de la última hora del día, hoy ya no aparece', () => {
    ahora = new Date('2026-12-07T21:00:00Z') // 16:00 local

    expect(agenda.diasDisponibles('pediatria', 1)).toEqual(['2026-12-08'])
  })
})

describe('agendar', () => {
  test('guarda la cita y la devuelve como pendiente del paciente', () => {
    const resultado = agenda.agendar(cita())

    expect(resultado.ok).toBe(true)
    expect(agenda.citaPendiente('593990000001')).toMatchObject({
      paciente: 'Ana Torres',
      especialidad: 'pediatria',
      fecha: '2026-12-08',
      hora: '09:00',
      estado: 'activa',
    })
  })

  test('choque de horario: otro paciente no puede tomar el mismo espacio y médico', () => {
    agenda.agendar(cita())

    const resultado = agenda.agendar(cita({ telefono: '593990000002', paciente: 'Luis Mora' }))

    expect(resultado).toEqual({ ok: false, motivo: 'ESPACIO_OCUPADO' })
  })

  test('la misma hora en otra especialidad no choca (otro médico)', () => {
    agenda.agendar(cita())

    const resultado = agenda.agendar(cita({ telefono: '593990000002', especialidad: 'medicina-general' }))

    expect(resultado.ok).toBe(true)
  })

  test('un paciente no puede tener dos citas pendientes', () => {
    agenda.agendar(cita())

    const resultado = agenda.agendar(cita({ especialidad: 'odontologia', hora: '10:00' }))

    expect(resultado).toEqual({ ok: false, motivo: 'YA_TIENE_CITA' })
  })

  test('rechaza horas fuera del horario, que no calzan con los turnos o que ya pasaron', () => {
    expect(agenda.agendar(cita({ hora: '13:00' }))).toEqual({ ok: false, motivo: 'ESPACIO_NO_DISPONIBLE' })
    expect(agenda.agendar(cita({ hora: '09:15' }))).toEqual({ ok: false, motivo: 'ESPACIO_NO_DISPONIBLE' })
    expect(agenda.agendar(cita({ fecha: '2026-12-07', hora: '09:00' }))).toEqual({ ok: false, motivo: 'ESPACIO_NO_DISPONIBLE' })
    expect(agenda.agendar(cita({ fecha: '2026-12-13' }))).toEqual({ ok: false, motivo: 'ESPACIO_NO_DISPONIBLE' })
  })

  test('rechaza especialidad inexistente y fechas fuera de rango', () => {
    expect(agenda.agendar(cita({ especialidad: 'cardiologia' }))).toEqual({ ok: false, motivo: 'ESPECIALIDAD_INEXISTENTE' })
    expect(agenda.agendar(cita({ fecha: '2027-01-30' }))).toEqual({ ok: false, motivo: 'FECHA_FUERA_DE_RANGO' })
    expect(agenda.agendar(cita({ fecha: '2026-12-01' }))).toEqual({ ok: false, motivo: 'FECHA_FUERA_DE_RANGO' })
  })

  test('la base de datos impide el choque aunque dos solicitudes lleguen a la vez', () => {
    repositorio.insertar(cita())

    expect(() => repositorio.insertar(cita({ telefono: '593990000002' }))).toThrow(EspacioOcupadoError)
  })

  test('una cita que ya pasó no cuenta como pendiente', () => {
    agenda.agendar(cita())
    ahora = new Date('2026-12-08T15:00:00Z') // martes 10:00, la cita era a las 09:00

    expect(agenda.citaPendiente('593990000001')).toBeUndefined()
    expect(agenda.agendar(cita({ fecha: '2026-12-09' })).ok).toBe(true)
  })
})

describe('cancelar', () => {
  test('cancela la cita pendiente y libera el espacio', () => {
    agenda.agendar(cita())

    const cancelada = agenda.cancelar('593990000001')

    expect(cancelada).toMatchObject({ hora: '09:00', estado: 'cancelada' })
    expect(agenda.citaPendiente('593990000001')).toBeUndefined()
    expect(agenda.espaciosLibres('pediatria', '2026-12-08')).toContain('09:00')
  })

  test('otro paciente puede tomar el espacio liberado', () => {
    agenda.agendar(cita())
    agenda.cancelar('593990000001')

    expect(agenda.agendar(cita({ telefono: '593990000002' })).ok).toBe(true)
  })

  test('el paciente puede volver a agendar después de cancelar', () => {
    agenda.agendar(cita())
    agenda.cancelar('593990000001')

    expect(agenda.agendar(cita({ hora: '11:00' })).ok).toBe(true)
  })

  test('sin cita pendiente no cancela nada, ni la cita de otro paciente', () => {
    agenda.agendar(cita({ telefono: '593990000002' }))

    expect(agenda.cancelar('593990000001')).toBeUndefined()
    expect(agenda.citaPendiente('593990000002')).toBeDefined()
  })

  test('cancelar dos veces no falla', () => {
    agenda.agendar(cita())
    agenda.cancelar('593990000001')

    expect(agenda.cancelar('593990000001')).toBeUndefined()
  })
})
