const DIGITOS_MINIMOS_TELEFONO = 7
const DIGITOS_MAXIMOS_TELEFONO = 15

export function normalizarTelefono(texto: unknown): string | undefined {
  if (typeof texto !== 'string' && typeof texto !== 'number') return undefined
  const sinSeparadores = String(texto).trim().replace(/^\+/, '').replace(/[\s-]/g, '')
  const esValido = new RegExp(`^\\d{${DIGITOS_MINIMOS_TELEFONO},${DIGITOS_MAXIMOS_TELEFONO}}$`).test(sinSeparadores)
  return esValido ? sinSeparadores : undefined
}

// Meta reintenta el webhook si no recibe respuesta a tiempo; el mismo mensaje puede llegar dos veces.
export class FiltroDuplicados {
  private readonly vistos = new Set<string>()

  constructor(private readonly capacidad: number) {}

  esDuplicado(id: string | undefined): boolean {
    if (!id) return false
    if (this.vistos.has(id)) return true
    this.vistos.add(id)
    if (this.vistos.size > this.capacidad) {
      const masAntiguo = this.vistos.values().next().value!
      this.vistos.delete(masAntiguo)
    }
    return false
  }
}
