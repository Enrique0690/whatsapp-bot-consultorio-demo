import { describe, expect, test } from 'bun:test'
import { FiltroDuplicados, normalizarTelefono } from '../src/webhook/validaciones'

describe('normalizarTelefono', () => {
  test('acepta dígitos con código de país, con + o separadores', () => {
    expect(normalizarTelefono('593990000001')).toBe('593990000001')
    expect(normalizarTelefono('+593 99-000-0001')).toBe('593990000001')
    expect(normalizarTelefono(593990000001)).toBe('593990000001')
  })

  test('rechaza vacíos, letras, muy cortos o más de 15 dígitos', () => {
    expect(normalizarTelefono(undefined)).toBeUndefined()
    expect(normalizarTelefono('')).toBeUndefined()
    expect(normalizarTelefono('59399abc')).toBeUndefined()
    expect(normalizarTelefono('12345')).toBeUndefined()
    expect(normalizarTelefono('1234567890123456')).toBeUndefined()
    expect(normalizarTelefono({ telefono: '593990000001' })).toBeUndefined()
  })
})

describe('FiltroDuplicados', () => {
  test('detecta el mismo mensaje reenviado por Meta', () => {
    const filtro = new FiltroDuplicados(10)

    expect(filtro.esDuplicado('wamid.1')).toBe(false)
    expect(filtro.esDuplicado('wamid.1')).toBe(true)
    expect(filtro.esDuplicado('wamid.2')).toBe(false)
  })

  test('sin identificador no descarta el mensaje', () => {
    const filtro = new FiltroDuplicados(10)

    expect(filtro.esDuplicado(undefined)).toBe(false)
    expect(filtro.esDuplicado(undefined)).toBe(false)
  })

  test('olvida los más antiguos al llegar a la capacidad', () => {
    const filtro = new FiltroDuplicados(2)
    filtro.esDuplicado('a')
    filtro.esDuplicado('b')
    filtro.esDuplicado('c')

    expect(filtro.esDuplicado('a')).toBe(false)
    expect(filtro.esDuplicado('c')).toBe(true)
  })
})
