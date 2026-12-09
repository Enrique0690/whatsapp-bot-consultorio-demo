import { describe, expect, test } from 'bun:test'
import { consultorio } from '../src/consultorio'
import { AsistenteGemini, AsistentePalabrasClave, crearAsistente, instruccionesDelSistema } from '../src/ia/asistente'

describe('asistente sin IA (palabras clave)', () => {
  const asistente = new AsistentePalabrasClave(consultorio)

  test('responde desde las preguntas frecuentes, sin importar tildes', async () => {
    expect(await asistente.responder('¿Dónde están ubicados?')).toMatchObject({ sabe: true, texto: expect.stringContaining('Av. de los Álamos') })
    expect(await asistente.responder('cuanto cuesta la consulta')).toMatchObject({ sabe: true, texto: expect.stringContaining('USD 25') })
  })

  test('si no encuentra nada, no inventa', async () => {
    expect(await asistente.responder('¿Hacen cirugías de rodilla?')).toEqual({ sabe: false, texto: '' })
  })
})

describe('configuración de la IA', () => {
  test('sin GEMINI_API_KEY usa palabras clave; con clave usa Gemini', () => {
    expect(crearAsistente(consultorio, {})).toBeInstanceOf(AsistentePalabrasClave)
    expect(crearAsistente(consultorio, { GEMINI_API_KEY: 'clave-de-prueba' })).toBeInstanceOf(AsistenteGemini)
  })

  test('las instrucciones limitan a Gemini a la base de conocimiento', () => {
    const instrucciones = instruccionesDelSistema(consultorio)

    expect(instrucciones).toContain('SOLO con la información de la BASE DE CONOCIMIENTO')
    expect(instrucciones).toContain('NO_SE')
    expect(instrucciones).toContain('MediPlus')
  })
})
