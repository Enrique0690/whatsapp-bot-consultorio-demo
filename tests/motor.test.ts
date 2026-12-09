import { beforeEach, describe, expect, test } from 'bun:test'
import { crearAplicacion } from '../src/aplicacion'
import type { Asistente } from '../src/ia/asistente'

const ANA = '593990000001'
const LUIS = '593990000002'

let ahora: Date
let app: ReturnType<typeof crearAplicacion>
let preguntasRecibidas: string[]

const asistenteFalso: Asistente = {
  async responder(pregunta) {
    preguntasRecibidas.push(pregunta)
    return /seguro/i.test(pregunta) ? { sabe: true, texto: 'Aceptamos MediPlus.' } : { sabe: false, texto: '' }
  },
}

async function decir(texto: string, telefono = ANA): Promise<string> {
  const respuestas = await app.motor.procesar({ telefono, nombre: 'Ana', texto })
  return respuestas.join('\n---\n')
}

beforeEach(() => {
  ahora = new Date('2026-12-07T15:00:00Z')
  preguntasRecibidas = []
  app = crearAplicacion({ rutaBaseDeDatos: ':memory:', asistente: asistenteFalso, reloj: () => ahora })
})

describe('menú', () => {
  test('saluda con el nombre del perfil y muestra el menú', async () => {
    const respuesta = await decir('Hola!')

    expect(respuesta).toContain('¡Hola, Ana!')
    expect(respuesta).toContain('Agendar una cita')
    expect(respuesta).toContain('Hablar con una persona')
  })

  test('horarios y precios salen de la base de conocimiento', async () => {
    await decir('hola')
    const respuesta = await decir('3')

    expect(respuesta).toContain('Lunes a viernes de 08:00 a 17:00')
    expect(respuesta).toContain('Pediatría (Dr. Martín Cevallos): USD 30')
  })

  test('una opción inexistente vuelve a mostrar el menú', async () => {
    await decir('hola')

    expect(await decir('9')).toContain('No reconocí esa opción')
  })
})

describe('agendar', () => {
  test('flujo completo: nombre, especialidad, fecha, hora y confirmación', async () => {
    await decir('hola')
    expect(await decir('1')).toContain('nombre y apellido')
    expect(await decir('ana torres')).toContain('Gracias, Ana Torres')
    expect(await decir('pediatra')).toContain('Lunes 7 de diciembre')
    const horas = await decir('2') // martes 8
    expect(horas).toContain('martes 8 de diciembre')
    expect(await decir('9:30')).toContain('Revise los datos')

    const confirmacion = await decir('1')

    expect(confirmacion).toContain('Su cita quedó agendada')
    expect(app.agenda.citaPendiente(ANA)).toMatchObject({ paciente: 'Ana Torres', fecha: '2026-12-08', hora: '09:30' })
  })

  test('valida el nombre y las opciones de cada paso', async () => {
    await decir('hola')
    await decir('1')
    expect(await decir('12')).toContain('nombre y apellido del paciente')
    await decir('Ana Torres')
    expect(await decir('cardiología')).toContain('No reconocí esa opción')
    await decir('1')
    expect(await decir('99')).toContain('No reconocí esa opción')
  })

  test('si otro paciente toma la hora antes de confirmar, ofrece las horas vigentes', async () => {
    await decir('hola')
    for (const paso of ['1', 'Ana Torres', '2', '2', '08:00']) await decir(paso)
    app.agenda.agendar({ telefono: LUIS, paciente: 'Luis Mora', especialidad: 'pediatria', fecha: '2026-12-08', hora: '08:00' })

    const respuesta = await decir('1')

    expect(respuesta).toContain('acaba de ser reservado')
    expect(respuesta).toContain('Horarios libres')
    expect(respuesta).not.toContain('*1.* 08:00')
    expect(app.agenda.citaPendiente(ANA)).toBeUndefined()
  })

  test('no deja agendar si ya tiene una cita pendiente', async () => {
    app.agenda.agendar({ telefono: ANA, paciente: 'Ana Torres', especialidad: 'pediatria', fecha: '2026-12-08', hora: '09:00' })
    await decir('hola')

    expect(await decir('1')).toContain('Ya tiene una cita pendiente')
  })

  test('"0" abandona el flujo y vuelve al menú', async () => {
    await decir('hola')
    await decir('1')

    expect(await decir('0')).toContain('¿En qué le puedo ayudar?')
    expect(await decir('3')).toContain('Horario de atención')
  })

  test('tras 30 minutos sin respuesta el flujo empieza de nuevo', async () => {
    await decir('hola')
    await decir('1')
    ahora = new Date(ahora.getTime() + 31 * 60_000)

    const respuesta = await decir('Ana Torres')

    expect(respuesta).toContain('empezamos de nuevo')
  })
})

describe('consultar y cancelar', () => {
  test('muestra la cita y la cancela', async () => {
    app.agenda.agendar({ telefono: ANA, paciente: 'Ana Torres', especialidad: 'odontologia', fecha: '2026-12-09', hora: '10:00' })
    await decir('hola')
    expect(await decir('2')).toContain('Miércoles 9 de diciembre a las 10:00')

    expect(await decir('1')).toContain('fue cancelada')
    expect(app.agenda.citaPendiente(ANA)).toBeUndefined()
  })

  test('puede mantener la cita', async () => {
    app.agenda.agendar({ telefono: ANA, paciente: 'Ana Torres', especialidad: 'odontologia', fecha: '2026-12-09', hora: '10:00' })
    await decir('hola')
    await decir('2')

    expect(await decir('2')).toContain('sigue en pie')
    expect(app.agenda.citaPendiente(ANA)).toBeDefined()
  })

  test('sin cita pendiente lo dice', async () => {
    await decir('hola')

    expect(await decir('quiero cancelar mi cita')).toContain('No encontré citas pendientes')
  })
})

describe('preguntas con IA', () => {
  test('responde con la IA cuando sabe', async () => {
    await decir('hola')

    expect(await decir('¿Aceptan seguro MediPlus?')).toContain('Aceptamos MediPlus.')
    expect(preguntasRecibidas).toEqual(['¿Aceptan seguro MediPlus?'])
  })

  test('una pregunta demasiado larga no se envía a la IA', async () => {
    await decir('hola')

    expect(await decir('seguro '.repeat(100))).toContain('muy largo')
    expect(preguntasRecibidas).toEqual([])
  })

  test('si no sabe, ofrece pasar con una persona', async () => {
    await decir('hola')

    expect(await decir('¿Hacen cirugías?')).toContain('Escriba *persona*')
  })

  test('las preguntas frecuentes se eligen por número', async () => {
    await decir('hola')
    await decir('4')

    expect(await decir('3')).toContain('Seguros Andinos')
    expect(preguntasRecibidas).toEqual([])
  })
})

describe('hablar con una persona', () => {
  test('marca la conversación y el bot deja de responder', async () => {
    await decir('hola')
    expect(await decir('5')).toContain('Una persona le responderá')

    expect(await decir('hola?')).toBe('')
    expect(await decir('1')).toBe('')
    expect(app.conversaciones.listar()).toEqual([expect.objectContaining({ telefono: ANA, nombre: 'Ana' })])
  })

  test('se puede pedir con palabras en cualquier paso', async () => {
    await decir('hola')
    await decir('1')
    await decir('Ana Torres')

    expect(await decir('quiero hablar con un asesor')).toContain('Una persona le responderá')
  })

  test('no afecta a otros pacientes y el operador puede reactivarla', async () => {
    await decir('5')

    expect(await decir('hola', LUIS)).toContain('¡Hola')
    expect(app.motor.reactivar(ANA)).toBe(true)
    expect(await decir('hola')).toContain('¿En qué le puedo ayudar?')
  })
})
