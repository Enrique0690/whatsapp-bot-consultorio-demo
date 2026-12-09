import { buscarEspecialidad, type Consultorio } from '../consultorio'
import { EspacioOcupadoError, type Cita, type NuevaCita, type RepositorioCitas } from '../almacen/sqlite'
import { aHora, aMinutos, diaSemana, esFechaValida, momentoLocal, sumarDias, type MomentoLocal } from './tiempo'

export type MotivoRechazo =
  | 'ESPECIALIDAD_INEXISTENTE'
  | 'FECHA_FUERA_DE_RANGO'
  | 'ESPACIO_NO_DISPONIBLE'
  | 'ESPACIO_OCUPADO'
  | 'YA_TIENE_CITA'

export type ResultadoAgendar = { ok: true; cita: Cita } | { ok: false; motivo: MotivoRechazo }

export type Reloj = () => Date

const DIAS_OFRECIDOS_POR_DEFECTO = 6

export class Agenda {
  constructor(
    private readonly config: Consultorio,
    private readonly citas: RepositorioCitas,
    private readonly reloj: Reloj = () => new Date(),
  ) {}

  ahora(): MomentoLocal {
    return momentoLocal(this.reloj(), this.config.zonaHoraria)
  }

  espaciosDelDia(fecha: string): string[] {
    const duracion = this.config.duracionCitaMinutos
    const rangos = this.config.horarioAtencion.semana[diaSemana(fecha)] ?? []
    const espacios: string[] = []

    for (const [inicio, fin] of rangos) {
      for (let minuto = aMinutos(inicio); minuto + duracion <= aMinutos(fin); minuto += duracion) {
        espacios.push(aHora(minuto))
      }
    }
    return espacios
  }

  espaciosLibres(especialidad: string, fecha: string): string[] {
    if (!buscarEspecialidad(this.config, especialidad)) return []
    if (!this.fechaEnRango(fecha)) return []

    const ahora = this.ahora()
    const ocupadas = new Set(this.citas.horasOcupadas(especialidad, fecha))
    const minimoHoy = aMinutos(ahora.hora) + this.config.anticipacionMinimaMinutos

    return this.espaciosDelDia(fecha).filter((hora) => {
      if (ocupadas.has(hora)) return false
      if (fecha === ahora.fecha && aMinutos(hora) < minimoHoy) return false
      return true
    })
  }

  diasDisponibles(especialidad: string, limite = DIAS_OFRECIDOS_POR_DEFECTO): string[] {
    const hoy = this.ahora().fecha
    const dias: string[] = []

    for (let desfase = 0; desfase <= this.config.diasMaximosParaAgendar && dias.length < limite; desfase++) {
      const fecha = sumarDias(hoy, desfase)
      if (this.espaciosLibres(especialidad, fecha).length > 0) dias.push(fecha)
    }
    return dias
  }

  citaPendiente(telefono: string): Cita | undefined {
    const ahora = this.ahora()
    return this.citas.proximaActiva(telefono, ahora.fecha, ahora.hora)
  }

  agendar(solicitud: NuevaCita): ResultadoAgendar {
    if (!buscarEspecialidad(this.config, solicitud.especialidad)) {
      return { ok: false, motivo: 'ESPECIALIDAD_INEXISTENTE' }
    }
    if (!this.fechaEnRango(solicitud.fecha)) return { ok: false, motivo: 'FECHA_FUERA_DE_RANGO' }
    if (this.citaPendiente(solicitud.telefono)) return { ok: false, motivo: 'YA_TIENE_CITA' }

    const libres = this.espaciosLibres(solicitud.especialidad, solicitud.fecha)
    if (!libres.includes(solicitud.hora)) {
      const existeEspacio = this.espaciosDelDia(solicitud.fecha).includes(solicitud.hora)
      const estaOcupada = this.citas.horasOcupadas(solicitud.especialidad, solicitud.fecha).includes(solicitud.hora)
      return { ok: false, motivo: existeEspacio && estaOcupada ? 'ESPACIO_OCUPADO' : 'ESPACIO_NO_DISPONIBLE' }
    }

    try {
      return { ok: true, cita: this.citas.insertar(solicitud) }
    } catch (error) {
      // Dos pacientes confirmaron el mismo espacio a la vez: el índice único decide.
      if (error instanceof EspacioOcupadoError) return { ok: false, motivo: 'ESPACIO_OCUPADO' }
      throw error
    }
  }

  cancelar(telefono: string): Cita | undefined {
    const cita = this.citaPendiente(telefono)
    if (!cita) return undefined
    return this.citas.cancelar(cita.id) ? { ...cita, estado: 'cancelada' } : undefined
  }

  private fechaEnRango(fecha: string): boolean {
    if (!esFechaValida(fecha)) return false
    const hoy = this.ahora().fecha
    return fecha >= hoy && fecha <= sumarDias(hoy, this.config.diasMaximosParaAgendar)
  }
}
