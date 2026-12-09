import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { crearAplicacion } from '../src/aplicacion'
import { AsistenteGemini } from '../src/ia/asistente'

const SALIDA = resolve('docs')
const COLUMNAS = 74
const FILAS = 34
const ALTO_LINEA = 19
const ANCHO_CARACTER = 8.45
const MARGEN = 18
const BARRA = 36
const ANCHO = Math.round(COLUMNAS * ANCHO_CARACTER + MARGEN * 2 + 10)
const ALTO = BARRA + FILAS * ALTO_LINEA + MARGEN

// Reloj fijo para que las capturas no cambien en cada ejecución.
const app = crearAplicacion({
  rutaBaseDeDatos: ':memory:',
  entorno: process.env,
  reloj: () => new Date('2026-12-07T15:00:00Z'),
})
const ia = app.asistente instanceof AsistenteGemini ? 'Gemini' : 'palabras clave (sin GEMINI_API_KEY)'

const GUION: { texto: string; captura?: string }[] = [
  { texto: 'Hola', captura: 'menu' },
  { texto: '1' },
  { texto: 'Ana Torres' },
  { texto: 'pediatría' },
  { texto: '2' },
  { texto: '2', captura: 'horas' },
  { texto: '1', captura: 'cita-confirmada' },
  { texto: '¿Aceptan el seguro MediPlus?' },
  { texto: '¿Hacen cirugías de rodilla?', captura: 'preguntas-ia' },
  { texto: '2' },
  { texto: '1', captura: 'cancelar' },
  { texto: 'Quiero hablar con una persona' },
  { texto: 'Hola, ¿siguen ahí?', captura: 'persona' },
]

type Estilo = 'normal' | 'negrita' | 'cursiva' | 'cursivaNegrita' | 'bot' | 'paciente' | 'gris'
type Tramo = { texto: string; estilo: Estilo }
type Linea = Tramo[]

function tramos(texto: string): Tramo[] {
  const resultado: Tramo[] = []
  const cursiva = /(^|\s)_([^_\n]+)_/g
  let ultimo = 0
  for (const coincidencia of texto.matchAll(cursiva)) {
    const inicio = coincidencia.index + coincidencia[1]!.length
    resultado.push(...tramosNegrita(texto.slice(ultimo, inicio), 'normal', 'negrita'))
    resultado.push(...tramosNegrita(coincidencia[2]!, 'cursiva', 'cursivaNegrita'))
    ultimo = coincidencia.index + coincidencia[0].length
  }
  resultado.push(...tramosNegrita(texto.slice(ultimo), 'normal', 'negrita'))
  return resultado.filter((tramo) => tramo.texto !== '')
}

function tramosNegrita(texto: string, estiloBase: Estilo, estiloNegrita: Estilo): Tramo[] {
  return texto
    .split(/\*([^*\n]+)\*/)
    .map((parte, indice) => ({ texto: parte, estilo: indice % 2 === 1 ? estiloNegrita : estiloBase }))
}

function ajustar(linea: Tramo[], ancho: number): Linea[] {
  const palabras: Tramo[] = linea.flatMap((tramo) =>
    tramo.texto.split(/(?<= )/).map((parte) => ({ texto: parte, estilo: tramo.estilo })),
  )
  const lineas: Linea[] = [[]]
  let columna = 0
  for (const palabra of palabras) {
    const largo = [...palabra.texto].length
    if (columna + largo > ancho && columna > 0) {
      lineas.push([])
      columna = 0
    }
    lineas.at(-1)!.push(palabra)
    columna += largo
  }
  return lineas
}

const transcripcion: Linea[] = []
const cuadros: { fin: number; duracion: number }[] = []

function encabezado(texto: string, quien: 'bot' | 'paciente', hora: string): void {
  transcripcion.push([{ texto: '┃ ', estilo: quien }, { texto: texto, estilo: quien }, { texto: ` ${hora}`, estilo: 'gris' }])
}

function cuerpo(texto: string, quien: 'bot' | 'paciente'): void {
  for (const renglon of texto.split('\n')) {
    for (const linea of ajustar(tramos(renglon), COLUMNAS - 2)) transcripcion.push([{ texto: '┃ ', estilo: quien }, ...linea])
  }
  transcripcion.push([])
}

function cuadro(duracion: number): void {
  cuadros.push({ fin: transcripcion.length, duracion })
}

transcripcion.push(
  [{ texto: `  🩺 ${app.config.nombre} · simulador de WhatsApp`, estilo: 'negrita' }],
  [{ texto: `  IA: ${ia} · agenda: en memoria`, estilo: 'gris' }],
  [{ texto: '  ──────────────────────────────────────────────────────────', estilo: 'gris' }],
  [],
)
cuadro(1.5)

const capturas = new Map<string, number>()
let minuto = 0
for (const paso of GUION) {
  minuto++
  const hora = `10:${String(minuto).padStart(2, '0')}`
  encabezado('Ana', 'paciente', hora)
  cuerpo(paso.texto, 'paciente')
  cuadro(1.2)

  const respuestas = await app.motor.procesar({ telefono: '593990000001', nombre: 'Ana', texto: paso.texto })
  if (respuestas.length === 0) {
    transcripcion.push([{ texto: '   (conversación con una persona: el bot no responde)', estilo: 'gris' }], [])
  }
  for (const respuesta of respuestas) {
    encabezado('Salud Vital', 'bot', hora)
    cuerpo(respuesta, 'bot')
  }
  cuadro(respuestas.join('\n').split('\n').length > 8 ? 4 : 2.6)
  if (paso.captura) capturas.set(paso.captura, transcripcion.length)
}
cuadros.at(-1)!.duracion = 5

const COLORES: Record<Estilo, string> = {
  normal: 'fill:#e6edf3',
  negrita: 'fill:#ffffff;font-weight:700',
  cursiva: 'fill:#8b949e;font-style:italic',
  cursivaNegrita: 'fill:#c9d1d9;font-style:italic;font-weight:700',
  bot: 'fill:#3fb950;font-weight:700',
  paciente: 'fill:#39c5cf;font-weight:700',
  gris: 'fill:#6e7681',
}

function escapar(texto: string): string {
  return texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function textoLinea(linea: Linea, y: number): string {
  if (linea.length === 0) return ''
  const partes = linea.map((tramo) => `<tspan class="${tramo.estilo}">${escapar(tramo.texto)}</tspan>`).join('')
  return `<text x="${MARGEN}" y="${y}" xml:space="preserve">${partes}</text>`
}

function pantalla(fin: number, desplazamientoY = 0): string {
  const visibles = transcripcion.slice(Math.max(0, fin - FILAS), fin)
  return visibles.map((linea, indice) => textoLinea(linea, desplazamientoY + BARRA + MARGEN / 2 + (indice + 1) * ALTO_LINEA - 5)).join('\n')
}

function marco(contenido: string, estilosExtra = ''): string {
  const estilos = Object.entries(COLORES).map(([clase, regla]) => `.${clase}{${regla}}`).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${ANCHO}" height="${ALTO}" viewBox="0 0 ${ANCHO} ${ALTO}" role="img" aria-label="Simulador del bot de WhatsApp del Consultorio Salud Vital">
<style>text{font-family:'Cascadia Mono','SF Mono',Menlo,Consolas,'DejaVu Sans Mono',monospace;font-size:14px;white-space:pre}${estilos}${estilosExtra}</style>
<defs><clipPath id="vista"><rect x="0" y="${BARRA}" width="${ANCHO}" height="${ALTO - BARRA}"/></clipPath></defs>
<rect width="${ANCHO}" height="${ALTO}" rx="10" fill="#0d1117"/>
<rect width="${ANCHO}" height="${BARRA}" rx="10" fill="#161b22"/><rect y="${BARRA - 10}" width="${ANCHO}" height="10" fill="#161b22"/>
<circle cx="20" cy="18" r="6" fill="#ff5f57"/><circle cx="40" cy="18" r="6" fill="#febc2e"/><circle cx="60" cy="18" r="6" fill="#28c840"/>
<text x="${ANCHO / 2}" y="23" text-anchor="middle" class="gris" style="font-size:13px">bun run simular</text>
<g clip-path="url(#vista)">${contenido}</g>
</svg>
`
}

function animacion(): string {
  const total = cuadros.reduce((suma, cuadro) => suma + cuadro.duracion, 0)
  const altoCuadro = ALTO
  let transcurrido = 0
  const pasos: string[] = []
  const grupos: string[] = []

  cuadros.forEach((cuadro, indice) => {
    const porcentaje = ((transcurrido / total) * 100).toFixed(3)
    pasos.push(`${porcentaje}%{transform:translateY(${-indice * altoCuadro}px)}`)
    grupos.push(`<g>${pantalla(cuadro.fin, indice * altoCuadro)}</g>`)
    transcurrido += cuadro.duracion
  })
  pasos.push(`100%{transform:translateY(${-(cuadros.length - 1) * altoCuadro}px)}`)

  const estilos = `#cinta{animation:rodar ${total.toFixed(1)}s steps(1,end) infinite}@keyframes rodar{${pasos.join('')}}`
  return marco(`<g id="cinta">${grupos.join('\n')}</g>`, estilos)
}

mkdirSync(SALIDA, { recursive: true })
writeFileSync(resolve(SALIDA, 'demo.svg'), animacion())
for (const [nombre, fin] of capturas) writeFileSync(resolve(SALIDA, `${nombre}.svg`), marco(pantalla(fin)))
console.log(`✔ docs/demo.svg (${cuadros.length} cuadros) y ${capturas.size} capturas fijas en docs/`)
