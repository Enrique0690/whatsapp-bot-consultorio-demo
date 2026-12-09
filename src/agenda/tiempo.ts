import type { DiaSemana } from '../consultorio'

// Las citas se guardan como texto local del consultorio ("2026-12-09", "08:30") para compararlas en orden sin husos horarios.

const DIAS: DiaSemana[] = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado']
const NOMBRES_DIA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
const NOMBRES_MES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
]

export interface MomentoLocal {
  fecha: string
  hora: string
}

export function momentoLocal(instante: Date, zonaHoraria: string): MomentoLocal {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: zonaHoraria,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instante)
  const valor = (tipo: string) => partes.find((parte) => parte.type === tipo)?.value ?? '00'

  return {
    fecha: `${valor('year')}-${valor('month')}-${valor('day')}`,
    hora: `${valor('hour')}:${valor('minute')}`,
  }
}

export function aMinutos(hora: string): number {
  const [horas = 0, minutos = 0] = hora.split(':').map(Number)
  return horas * 60 + minutos
}

export function aHora(minutos: number): string {
  const horas = Math.floor(minutos / 60)
  return `${String(horas).padStart(2, '0')}:${String(minutos % 60).padStart(2, '0')}`
}

function aFechaUTC(fecha: string): Date {
  const [anio = 0, mes = 1, dia = 1] = fecha.split('-').map(Number)
  return new Date(Date.UTC(anio, mes - 1, dia))
}

export function sumarDias(fecha: string, dias: number): string {
  const resultado = aFechaUTC(fecha)
  resultado.setUTCDate(resultado.getUTCDate() + dias)
  return resultado.toISOString().slice(0, 10)
}

export function diaSemana(fecha: string): DiaSemana {
  return DIAS[aFechaUTC(fecha).getUTCDay()] as DiaSemana
}

export function fechaLegible(fecha: string): string {
  const dia = aFechaUTC(fecha)
  return `${NOMBRES_DIA[dia.getUTCDay()]} ${dia.getUTCDate()} de ${NOMBRES_MES[dia.getUTCMonth()]}`
}

export function esFechaValida(fecha: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(fecha) && aFechaUTC(fecha).toISOString().slice(0, 10) === fecha
}

export function esHoraValida(hora: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(hora)
}
