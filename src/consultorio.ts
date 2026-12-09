import datos from './datos/consultorio.json'

export type DiaSemana = 'domingo' | 'lunes' | 'martes' | 'miercoles' | 'jueves' | 'viernes' | 'sabado'

export type Rango = [inicio: string, fin: string]

export interface Especialidad {
  id: string
  nombre: string
  medico: string
  precio: number
  descripcion: string
}

export interface PreguntaFrecuente {
  pregunta: string
  respuesta: string
  palabrasClave: string[]
}

export interface Consultorio {
  nombre: string
  aviso: string
  zonaHoraria: string
  direccion: string
  referencia: string
  telefono: string
  correo: string
  horarioAtencion: { texto: string; semana: Record<DiaSemana, Rango[]> }
  duracionCitaMinutos: number
  diasMaximosParaAgendar: number
  anticipacionMinimaMinutos: number
  especialidades: Especialidad[]
  moneda: string
  otrosPrecios: { servicio: string; precio: number }[]
  formasDePago: string[]
  segurosAceptados: string[]
  politicas: string[]
  preguntasFrecuentes: PreguntaFrecuente[]
}

export const consultorio = datos as unknown as Consultorio

export function buscarEspecialidad(config: Consultorio, id: string): Especialidad | undefined {
  return config.especialidades.find((especialidad) => especialidad.id === id)
}

export function listarPrecios(config: Consultorio): string[] {
  return [
    ...config.especialidades.map((especialidad) => `${especialidad.nombre} (${especialidad.medico}): ${config.moneda} ${especialidad.precio}`),
    ...config.otrosPrecios.map((otro) => `${otro.servicio}: ${config.moneda} ${otro.precio}`),
  ]
}

export function listarPreguntasFrecuentes(config: Consultorio): PreguntaFrecuente[] {
  return [
    {
      pregunta: '¿Cuál es el horario?',
      respuesta: config.horarioAtencion.texto,
      palabrasClave: ['horario', 'hora', 'abren', 'cierran', 'atienden', 'sabado', 'domingo'],
    },
    {
      pregunta: '¿Cuánto cuesta la consulta?',
      respuesta: listarPrecios(config).join('. ') + '.',
      palabrasClave: ['precio', 'precios', 'costo', 'cuesta', 'cuanto', 'valor', 'tarifa'],
    },
    {
      pregunta: '¿Qué seguros aceptan?',
      respuesta: `Aceptamos ${config.segurosAceptados.join(', ')}. Traiga la cédula del titular y el carné del seguro.`,
      palabrasClave: ['seguro', 'seguros', 'aseguradora', 'cobertura'],
    },
    {
      pregunta: '¿Dónde están ubicados?',
      respuesta: `${config.direccion}. ${config.referencia}`,
      palabrasClave: ['donde', 'direccion', 'ubicacion', 'ubicados', 'llegar', 'parqueadero'],
    },
    {
      pregunta: '¿Qué formas de pago aceptan?',
      respuesta: `${config.formasDePago.join(', ')}.`,
      palabrasClave: ['pago', 'pagar', 'tarjeta', 'efectivo', 'transferencia'],
    },
    ...config.preguntasFrecuentes,
  ]
}
