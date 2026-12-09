import { describe, expect, spyOn, test } from 'bun:test'
import { ApiError, type GenerateContentResponse } from '@google/genai'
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

describe('Gemini falla y responde el respaldo por palabras clave', () => {
  function asistenteGeminiQue(generar: () => Promise<GenerateContentResponse>): AsistenteGemini {
    const asistente = new AsistenteGemini(consultorio, 'clave-de-prueba', 'modelo-de-prueba')
    spyOn(asistente['cliente'].models, 'generateContent').mockImplementation(generar)
    spyOn(console, 'error').mockImplementation(() => {})
    return asistente
  }

  const fallas: [string, () => Promise<GenerateContentResponse>][] = [
    ['se agota el tiempo', () => Promise.reject(new DOMException('The operation was aborted.', 'AbortError'))],
    ['responde 503', () => Promise.reject(new ApiError({ message: 'This model is currently experiencing high demand', status: 503 }))],
    ['responde vacío', () => Promise.resolve({ text: '' } as GenerateContentResponse)],
  ]

  for (const [falla, generar] of fallas) {
    test(`si Gemini ${falla}, responde MediPlus desde la base de conocimiento`, async () => {
      expect(await asistenteGeminiQue(generar).responder('¿Aceptan el seguro MediPlus?')).toMatchObject({ sabe: true, texto: expect.stringContaining('MediPlus') })
    })

    test(`si Gemini ${falla} y la pregunta no está en la base, no inventa`, async () => {
      expect(await asistenteGeminiQue(generar).responder('¿Hacen cirugías de rodilla?')).toEqual({ sabe: false, texto: '' })
    })
  }

  test('ante un 503 reintenta una vez y usa la respuesta de Gemini', async () => {
    const asistente = asistenteGeminiQue(() => Promise.resolve({ text: 'Sí, aceptamos *MediPlus*.' } as GenerateContentResponse))
    const generar = asistente['cliente'].models.generateContent as ReturnType<typeof spyOn>
    generar.mockImplementationOnce(() => Promise.reject(new ApiError({ message: 'high demand', status: 503 })))

    expect(await asistente.responder('¿Aceptan el seguro MediPlus?')).toEqual({ sabe: true, texto: 'Sí, aceptamos *MediPlus*.' })
    expect(generar).toHaveBeenCalledTimes(2)
  })

  test('si Gemini dice que no sabe, no usa el respaldo', async () => {
    const asistente = asistenteGeminiQue(() => Promise.resolve({ text: 'NO_SE' } as GenerateContentResponse))

    expect(await asistente.responder('¿Qué seguros aceptan?')).toEqual({ sabe: false, texto: '' })
  })
})
