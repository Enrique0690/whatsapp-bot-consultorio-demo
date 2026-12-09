import type { Agenda, Reloj } from '../agenda/agenda'
import { esHoraValida } from '../agenda/tiempo'
import type { RepositorioConversaciones } from '../almacen/sqlite'
import { buscarEspecialidad, listarPreguntasFrecuentes, type Consultorio } from '../consultorio'
import type { Asistente } from '../ia/asistente'
import * as mensajes from './mensajes'

type Paso =
  | { tipo: 'menu' }
  | { tipo: 'nombre' }
  | { tipo: 'especialidad'; nombre: string }
  | { tipo: 'fecha'; nombre: string; especialidad: string; fechas: string[] }
  | { tipo: 'hora'; nombre: string; especialidad: string; fecha: string; horas: string[] }
  | { tipo: 'confirmar'; nombre: string; especialidad: string; fecha: string; hora: string }
  | { tipo: 'mi-cita' }
  | { tipo: 'preguntas' }

interface Sesion {
  paso: Paso
  ultimaActividad: number
}

export interface MensajeEntrante {
  telefono: string
  nombre?: string
  texto: string
}

export interface DependenciasMotor {
  config: Consultorio
  agenda: Agenda
  asistente: Asistente
  conversaciones: RepositorioConversaciones
  reloj?: Reloj
  minutosInactividad?: number
}

const MINUTOS_INACTIVIDAD_POR_DEFECTO = 30
const MILISEGUNDOS_POR_MINUTO = 60_000
const LARGO_MAXIMO_PREGUNTA = 500
const LARGO_MINIMO_TEXTO_ESPECIALIDAD = 4
const LARGO_RAIZ_ESPECIALIDAD = 6
const LETRAS_MINIMAS_NOMBRE = 3

const SALUDOS = /^(hola|holi|buenas|buenos dias|buenas tardes|buenas noches|buen dia|saludos|hi|hello|hey)\b/
const VOLVER_AL_MENU = new Set(['0', 'menu', 'inicio', 'volver', 'regresar', 'atras'])
const PEDIR_PERSONA = /\b(persona|humano|asesor|asesora|operador|operadora|agente|recepcion|recepcionista)\b/
const PEDIR_AGENDAR = /\b(agendar|reservar|separar|sacar)\b.*\bcita\b|^(agendar|reservar)\b/
const PEDIR_MI_CITA = /\b(mi cita|cancelar|anular)\b/
const NOMBRE_VALIDO = /^[a-zñ' -]{3,60}$/
const CONFIRMA = new Set(['1', 'si', 'confirmar'])
const RECHAZA = new Set(['2', 'no'])
const CANCELA = new Set(['1', 'si', 'cancelar'])
const MANTIENE = new Set(['2', 'no', 'mantener'])

export function normalizar(texto: string): string {
  return texto
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[¡!¿?.,;]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export class MotorConversacion {
  private readonly sesiones = new Map<string, Sesion>()
  private readonly reloj: Reloj
  private readonly inactividadMs: number

  constructor(private readonly deps: DependenciasMotor) {
    this.reloj = deps.reloj ?? (() => new Date())
    this.inactividadMs = (deps.minutosInactividad ?? MINUTOS_INACTIVIDAD_POR_DEFECTO) * MILISEGUNDOS_POR_MINUTO
  }

  estaDerivada(telefono: string): boolean {
    return this.deps.conversaciones.estaDerivada(telefono)
  }

  async procesar(entrada: MensajeEntrante): Promise<string[]> {
    if (this.estaDerivada(entrada.telefono)) return []

    const texto = normalizar(entrada.texto)
    const ahora = this.reloj().getTime()
    const anterior = this.sesiones.get(entrada.telefono)
    const estaExpirada = anterior !== undefined && ahora - anterior.ultimaActividad > this.inactividadMs
    const esNueva = anterior === undefined || estaExpirada
    const sesion: Sesion = esNueva ? { paso: { tipo: 'menu' }, ultimaActividad: ahora } : anterior
    sesion.ultimaActividad = ahora
    this.sesiones.set(entrada.telefono, sesion)

    const esSaludo = texto === '' || SALUDOS.test(texto)
    if (esSaludo && sesion.paso.tipo === 'menu') {
      return [mensajes.saludo(this.deps.config, entrada.nombre), mensajes.menu()]
    }
    if (VOLVER_AL_MENU.has(texto)) {
      sesion.paso = { tipo: 'menu' }
      return [mensajes.menu()]
    }
    if (PEDIR_PERSONA.test(texto) && sesion.paso.tipo !== 'nombre') return this.derivar(entrada)

    const respuestas = await this.atenderPaso(sesion, texto, entrada)
    if (estaExpirada && anterior.paso.tipo !== 'menu') respuestas.unshift(mensajes.sesionReiniciada())
    return respuestas
  }

  reactivar(telefono: string): boolean {
    this.sesiones.delete(telefono)
    return this.deps.conversaciones.reactivar(telefono)
  }

  private async atenderPaso(sesion: Sesion, texto: string, entrada: MensajeEntrante): Promise<string[]> {
    const { config, agenda } = this.deps
    const paso = sesion.paso

    switch (paso.tipo) {
      case 'menu':
        return this.atenderMenu(sesion, texto, entrada)

      case 'nombre': {
        const letras = texto.replace(/[^a-zñ]/g, '').length
        if (!NOMBRE_VALIDO.test(texto) || letras < LETRAS_MINIMAS_NOMBRE) return [mensajes.nombreInvalido()]
        const nombre = formatearNombre(entrada.texto)
        sesion.paso = { tipo: 'especialidad', nombre }
        return [mensajes.pedirEspecialidad(config, nombre)]
      }

      case 'especialidad': {
        const indice = elegirNumero(texto, config.especialidades.length)
        const especialidad =
          indice !== undefined
            ? config.especialidades[indice]
            : config.especialidades.find((opcion) => coincideEspecialidad(opcion.nombre, texto))
        if (!especialidad) return [mensajes.opcionInvalida(), mensajes.pedirEspecialidad(config, paso.nombre)]
        return this.ofrecerFechas(sesion, paso.nombre, especialidad.id)
      }

      case 'fecha': {
        const indice = elegirNumero(texto, paso.fechas.length)
        if (indice === undefined) {
          const especialidad = buscarEspecialidad(config, paso.especialidad)!
          return [mensajes.opcionInvalida(), mensajes.pedirFecha(especialidad, paso.fechas)]
        }
        return this.ofrecerHoras(sesion, paso.nombre, paso.especialidad, paso.fechas[indice]!)
      }

      case 'hora': {
        const indice = elegirNumero(texto, paso.horas.length)
        const horaEscrita = indice === undefined ? aHoraNormalizada(texto) : undefined
        const hora = indice !== undefined ? paso.horas[indice] : paso.horas.find((libre) => libre === horaEscrita)
        if (!hora) return [mensajes.opcionInvalida(), mensajes.pedirHora(paso.fecha, paso.horas)]

        sesion.paso = { tipo: 'confirmar', nombre: paso.nombre, especialidad: paso.especialidad, fecha: paso.fecha, hora }
        return [mensajes.resumen(config, sesion.paso)]
      }

      case 'confirmar': {
        if (RECHAZA.has(texto)) {
          sesion.paso = { tipo: 'menu' }
          return [mensajes.noAgendada(), mensajes.menu()]
        }
        if (!CONFIRMA.has(texto)) return [mensajes.opcionInvalida(), mensajes.resumen(config, paso)]

        const resultado = agenda.agendar({
          telefono: entrada.telefono,
          paciente: paso.nombre,
          especialidad: paso.especialidad,
          fecha: paso.fecha,
          hora: paso.hora,
        })
        if (resultado.ok) {
          sesion.paso = { tipo: 'menu' }
          return [mensajes.citaConfirmada(config, resultado.cita)]
        }
        if (resultado.motivo === 'YA_TIENE_CITA') {
          sesion.paso = { tipo: 'menu' }
          return [mensajes.yaTieneCita(config, agenda.citaPendiente(entrada.telefono)!)]
        }
        return [mensajes.espacioOcupado(), ...this.ofrecerHoras(sesion, paso.nombre, paso.especialidad, paso.fecha)]
      }

      case 'mi-cita': {
        if (CANCELA.has(texto)) {
          sesion.paso = { tipo: 'menu' }
          const cancelada = agenda.cancelar(entrada.telefono)
          return [cancelada ? mensajes.citaCancelada(cancelada) : mensajes.sinCita()]
        }
        if (MANTIENE.has(texto)) {
          sesion.paso = { tipo: 'menu' }
          return [mensajes.citaMantenida()]
        }
        const cita = agenda.citaPendiente(entrada.telefono)
        if (!cita) {
          sesion.paso = { tipo: 'menu' }
          return [mensajes.sinCita()]
        }
        return [mensajes.opcionInvalida(), mensajes.miCita(config, cita)]
      }

      case 'preguntas': {
        const preguntasFrecuentes = listarPreguntasFrecuentes(config)
        const indice = elegirNumero(texto, preguntasFrecuentes.length)
        if (indice === undefined) return this.responderConIA(entrada.texto, true)
        const preguntaFrecuente = preguntasFrecuentes[indice]!
        return [`*${preguntaFrecuente.pregunta}*\n${preguntaFrecuente.respuesta}\n\n${mensajes.otraPregunta()}`]
      }

      default:
        throw new Error(`Paso de conversación desconocido: ${JSON.stringify(paso satisfies never)}`)
    }
  }

  private async atenderMenu(sesion: Sesion, texto: string, entrada: MensajeEntrante): Promise<string[]> {
    const { config, agenda } = this.deps

    if (texto === '1' || PEDIR_AGENDAR.test(texto)) {
      const pendiente = agenda.citaPendiente(entrada.telefono)
      if (pendiente) return [mensajes.yaTieneCita(config, pendiente)]
      sesion.paso = { tipo: 'nombre' }
      return [mensajes.pedirNombre()]
    }
    if (texto === '2' || PEDIR_MI_CITA.test(texto)) {
      const cita = agenda.citaPendiente(entrada.telefono)
      if (!cita) return [mensajes.sinCita()]
      sesion.paso = { tipo: 'mi-cita' }
      return [mensajes.miCita(config, cita)]
    }
    if (texto === '3') return [mensajes.horariosYPrecios(config), mensajes.menu()]
    if (texto === '4') {
      sesion.paso = { tipo: 'preguntas' }
      return [mensajes.preguntasFrecuentes(config)]
    }
    if (texto === '5') return this.derivar(entrada)
    if (/^\d+$/.test(texto)) return [mensajes.opcionInvalida(), mensajes.menu()]

    return this.responderConIA(entrada.texto, false)
  }

  private ofrecerFechas(sesion: Sesion, nombre: string, especialidad: string): string[] {
    const { config, agenda } = this.deps
    const datos = buscarEspecialidad(config, especialidad)!
    const fechas = agenda.diasDisponibles(especialidad)
    if (fechas.length === 0) {
      sesion.paso = { tipo: 'menu' }
      return [mensajes.sinFechas(datos, config)]
    }
    sesion.paso = { tipo: 'fecha', nombre, especialidad, fechas }
    return [mensajes.pedirFecha(datos, fechas)]
  }

  private ofrecerHoras(sesion: Sesion, nombre: string, especialidad: string, fecha: string): string[] {
    const horas = this.deps.agenda.espaciosLibres(especialidad, fecha)
    if (horas.length === 0) return this.ofrecerFechas(sesion, nombre, especialidad)
    sesion.paso = { tipo: 'hora', nombre, especialidad, fecha, horas }
    return [mensajes.pedirHora(fecha, horas)]
  }

  private async responderConIA(pregunta: string, esEnPreguntas: boolean): Promise<string[]> {
    if (pregunta.length > LARGO_MAXIMO_PREGUNTA) return [mensajes.preguntaMuyLarga(LARGO_MAXIMO_PREGUNTA)]
    const respuesta = await this.deps.asistente.responder(pregunta)
    if (!respuesta.sabe) return [mensajes.noSe()]
    const pie = esEnPreguntas ? mensajes.otraPregunta() : mensajes.verMenu()
    return [`${respuesta.texto}\n\n${pie}`]
  }

  private derivar(entrada: MensajeEntrante): string[] {
    this.deps.conversaciones.derivar(entrada.telefono, entrada.nombre ?? '')
    this.sesiones.delete(entrada.telefono)
    return [mensajes.derivado(this.deps.config)]
  }
}

function elegirNumero(texto: string, cantidad: number): number | undefined {
  if (!/^\d{1,2}$/.test(texto)) return undefined
  const indice = Number(texto) - 1
  return indice >= 0 && indice < cantidad ? indice : undefined
}

function coincideEspecialidad(nombre: string, texto: string): boolean {
  if (texto.length < LARGO_MINIMO_TEXTO_ESPECIALIDAD) return false
  const nombreNormalizado = normalizar(nombre)
  return nombreNormalizado.includes(texto) || texto.includes(nombreNormalizado.slice(0, LARGO_RAIZ_ESPECIALIDAD))
}

function aHoraNormalizada(texto: string): string | undefined {
  const coincidencia = /^(\d{1,2})(?:[:h.](\d{2}))?$/.exec(texto.replace(/\s/g, ''))
  if (!coincidencia) return undefined
  const hora = `${coincidencia[1]!.padStart(2, '0')}:${coincidencia[2] ?? '00'}`
  return esHoraValida(hora) ? hora : undefined
}

function formatearNombre(texto: string): string {
  return texto
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .map((parte) => parte.charAt(0).toUpperCase() + parte.slice(1).toLowerCase())
    .join(' ')
}
