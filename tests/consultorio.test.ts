import { describe, expect, test } from 'bun:test'
import { consultorio, listarPrecios, listarPreguntasFrecuentes, type DiaSemana } from '../src/consultorio'

describe('base de conocimiento', () => {
  test('el texto del horario coincide con los rangos de la agenda', () => {
    const { texto, semana } = consultorio.horarioAtencion
    const diasLaborables: DiaSemana[] = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes']

    for (const dia of diasLaborables) expect(semana[dia]).toEqual(semana.lunes)
    expect(texto).toContain(`Lunes a viernes de ${semana.lunes[0]![0]} a ${semana.lunes.at(-1)![1]}`)
    expect(texto).toContain(`almuerzo de ${semana.lunes[0]![1]} a ${semana.lunes[1]![0]}`)
    expect(texto).toContain(`Sábados de ${semana.sabado[0]![0]} a ${semana.sabado[0]![1]}`)
    expect(semana.domingo).toEqual([])
    expect(texto).toContain('Domingos')
  })

  test('los precios salen de las especialidades y de otros servicios', () => {
    const precios = listarPrecios(consultorio)

    expect(precios).toHaveLength(consultorio.especialidades.length + consultorio.otrosPrecios.length)
    expect(precios).toContain('Pediatría (Dr. Martín Cevallos): USD 30')
  })

  test('las preguntas frecuentes de datos se generan desde la configuración', () => {
    const conOtroSeguro = { ...consultorio, segurosAceptados: ['Seguro Nuevo'] }
    const seguros = listarPreguntasFrecuentes(conOtroSeguro).find((pregunta) => pregunta.palabrasClave.includes('seguro'))

    expect(seguros?.respuesta).toContain('Seguro Nuevo')
  })

  test('las palabras clave están normalizadas para poder coincidir', () => {
    for (const pregunta of listarPreguntasFrecuentes(consultorio)) {
      for (const clave of pregunta.palabrasClave) expect(clave).toBe(clave.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''))
    }
  })
})
