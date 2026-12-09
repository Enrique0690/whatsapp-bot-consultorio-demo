import { ApiError, GoogleGenAI } from '@google/genai'
import { listarPrecios, listarPreguntasFrecuentes, type Consultorio } from '../consultorio'

export interface RespuestaAsistente {
  sabe: boolean
  texto: string
}

export interface Asistente {
  responder(pregunta: string): Promise<RespuestaAsistente>
}

const NO_SE = 'NO_SE'
const NO_SABE: RespuestaAsistente = { sabe: false, texto: '' }
const MODELO_POR_DEFECTO = 'gemini-3.5-flash'
const TEMPERATURA = 0.2
const TOKENS_MAXIMOS_RESPUESTA = 400
const TIEMPO_MAXIMO_RESPUESTA_MS = 12_000
const ESPERA_ANTES_DE_REINTENTAR_MS = 1_000
const ESTADOS_PARA_REINTENTAR = [429, 503]

export function instruccionesDelSistema(config: Consultorio): string {
  const conocimiento = {
    nombre: config.nombre,
    direccion: config.direccion,
    referencia: config.referencia,
    telefono: config.telefono,
    correo: config.correo,
    horario: config.horarioAtencion.texto,
    especialidades: config.especialidades,
    precios: listarPrecios(config),
    formasDePago: config.formasDePago,
    segurosAceptados: config.segurosAceptados,
    politicas: config.politicas,
    preguntasFrecuentes: listarPreguntasFrecuentes(config).map(({ pregunta, respuesta }) => ({ pregunta, respuesta })),
  }

  return [
    `Eres el asistente de WhatsApp de "${config.nombre}". Respondes en español, con tono amable y profesional.`,
    'Reglas:',
    '1. Responde SOLO con la información de la BASE DE CONOCIMIENTO. No inventes datos, precios, médicos ni horarios.',
    `2. Si la respuesta no está en la base, o la pregunta no trata del consultorio, responde exactamente: ${NO_SE}`,
    '3. No des diagnósticos, dosis ni consejos médicos. Ante síntomas graves, indica acudir a emergencias.',
    '4. Respuestas cortas para WhatsApp: máximo 3 oraciones. Puedes usar *negrita* con asteriscos.',
    '5. No agendes citas tú: si quieren una cita, indica que escriban *menu* y elijan la opción 1.',
    '',
    'BASE DE CONOCIMIENTO (JSON):',
    JSON.stringify(conocimiento, null, 2),
  ].join('\n')
}

export class AsistenteGemini implements Asistente {
  private readonly cliente: GoogleGenAI
  private readonly instrucciones: string

  constructor(
    config: Consultorio,
    apiKey: string,
    private readonly modelo: string,
    private readonly respaldo: Asistente = new AsistentePalabrasClave(config),
  ) {
    this.cliente = new GoogleGenAI({ apiKey })
    this.instrucciones = instruccionesDelSistema(config)
  }

  async responder(pregunta: string): Promise<RespuestaAsistente> {
    const limiteDeTiempo = AbortSignal.timeout(TIEMPO_MAXIMO_RESPUESTA_MS)
    try {
      const texto = await this.generarConReintento(pregunta, limiteDeTiempo)
      if (!texto) throw new Error('Gemini devolvió una respuesta vacía')
      if (texto.includes(NO_SE)) return NO_SABE
      return { sabe: true, texto }
    } catch (error) {
      console.error('[gemini] No se pudo generar la respuesta, se usa el respaldo por palabras clave:', (error as Error).message)
      return this.respaldo.responder(pregunta)
    }
  }

  private async generarConReintento(pregunta: string, limiteDeTiempo: AbortSignal): Promise<string> {
    try {
      return await this.generar(pregunta, limiteDeTiempo)
    } catch (error) {
      const esSaturacion = error instanceof ApiError && ESTADOS_PARA_REINTENTAR.includes(error.status)
      if (!esSaturacion) throw error
      await Bun.sleep(ESPERA_ANTES_DE_REINTENTAR_MS)
      return this.generar(pregunta, limiteDeTiempo)
    }
  }

  private async generar(pregunta: string, limiteDeTiempo: AbortSignal): Promise<string> {
    const respuesta = await this.cliente.models.generateContent({
      model: this.modelo,
      contents: pregunta,
      config: {
        systemInstruction: this.instrucciones,
        temperature: TEMPERATURA,
        maxOutputTokens: TOKENS_MAXIMOS_RESPUESTA,
        abortSignal: limiteDeTiempo,
      },
    })
    return respuesta.text?.trim() ?? ''
  }
}

// Sin clave de Gemini, o si Gemini falla, el bot responde con búsqueda por palabras clave.
export class AsistentePalabrasClave implements Asistente {
  constructor(private readonly config: Consultorio) {}

  async responder(pregunta: string): Promise<RespuestaAsistente> {
    const palabras = new Set(normalizar(pregunta).split(/[^a-z0-9ñ]+/).filter(Boolean))
    const texto = normalizar(pregunta)

    let mejor: { puntaje: number; respuesta: string } | undefined
    for (const preguntaFrecuente of listarPreguntasFrecuentes(this.config)) {
      const puntaje = preguntaFrecuente.palabrasClave
        .map(normalizar)
        .filter((clave) => (clave.includes(' ') ? texto.includes(clave) : palabras.has(clave))).length
      const esMejor = puntaje > 0 && (!mejor || puntaje > mejor.puntaje)
      if (esMejor) mejor = { puntaje, respuesta: preguntaFrecuente.respuesta }
    }

    return mejor ? { sabe: true, texto: mejor.respuesta } : NO_SABE
  }
}

export function crearAsistente(config: Consultorio, entorno: Record<string, string | undefined>): Asistente {
  const apiKey = entorno.GEMINI_API_KEY?.trim()
  if (!apiKey) return new AsistentePalabrasClave(config)
  return new AsistenteGemini(config, apiKey, entorno.GEMINI_MODEL?.trim() || MODELO_POR_DEFECTO)
}

function normalizar(texto: string): string {
  return texto.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
}
