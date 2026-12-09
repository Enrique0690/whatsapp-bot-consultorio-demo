import { Agenda, type Reloj } from './agenda/agenda'
import { abrirBaseDeDatos, RepositorioCitas, RepositorioConversaciones } from './almacen/sqlite'
import { consultorio, type Consultorio } from './consultorio'
import { MotorConversacion } from './conversacion/motor'
import { crearAsistente, type Asistente } from './ia/asistente'

export interface OpcionesAplicacion {
  rutaBaseDeDatos: string
  entorno?: Record<string, string | undefined>
  config?: Consultorio
  asistente?: Asistente
  reloj?: Reloj
}

export function crearAplicacion(opciones: OpcionesAplicacion) {
  const config = opciones.config ?? consultorio
  const db = abrirBaseDeDatos(opciones.rutaBaseDeDatos)
  const conversaciones = new RepositorioConversaciones(db)
  const agenda = new Agenda(config, new RepositorioCitas(db), opciones.reloj)
  const asistente = opciones.asistente ?? crearAsistente(config, opciones.entorno ?? {})
  const motor = new MotorConversacion({ config, agenda, asistente, conversaciones, reloj: opciones.reloj })

  return { config, db, agenda, asistente, conversaciones, motor }
}
