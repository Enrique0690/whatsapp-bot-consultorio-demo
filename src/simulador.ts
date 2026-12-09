import { createInterface } from 'node:readline/promises'
import { stdin, stdout } from 'node:process'
import { crearAplicacion } from './aplicacion'
import { AsistenteGemini } from './ia/asistente'

const TELEFONO = '593990000001'
const NOMBRE_PERFIL = 'Ana'
const RUTA_BASE_DE_DATOS = 'datos/simulador.db'
const PAUSA_BASE_ESCRITURA_MS = 500
const PAUSA_POR_CARACTER_MS = 35
const PAUSA_TRAS_ENVIAR_MS = 400
const PAUSA_ENTRE_MENSAJES_MS = 1200

const esc = (codigo: string) => (texto: string) => `\x1b[${codigo}m${texto}\x1b[0m`
const negrita = esc('1')
const tenue = esc('2')
const cursiva = esc('3')
const verde = esc('32')
const cian = esc('36')
const gris = esc('90')

const argumentos = new Set(process.argv.slice(2))
const esModoDemo = argumentos.has('--demo')
const esEnMemoria = esModoDemo || argumentos.has('--limpio')

const app = crearAplicacion({
  rutaBaseDeDatos: esEnMemoria ? ':memory:' : RUTA_BASE_DE_DATOS,
  entorno: process.env,
})

function formatoWhatsApp(texto: string): string {
  return texto.replace(/\*([^*\n]+)\*/g, (_, contenido) => negrita(contenido)).replace(/(^|\s)_([^_\n]+)_/g, (_, previo, contenido) => previo + cursiva(tenue(contenido)))
}

function hora(): string {
  return new Date().toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })
}

function mostrarBot(mensajes: string[]): void {
  for (const mensaje of mensajes) {
    console.log(`${verde('┃')} ${verde(negrita('Salud Vital'))} ${gris(hora())}`)
    for (const linea of formatoWhatsApp(mensaje).split('\n')) console.log(`${verde('┃')} ${linea}`)
    console.log()
  }
}

function mostrarUsuario(texto: string): void {
  console.log(`${cian('┃')} ${cian(negrita(NOMBRE_PERFIL))} ${gris(hora())}`)
  console.log(`${cian('┃')} ${texto}\n`)
}

async function enviar(texto: string): Promise<void> {
  const respuestas = await app.motor.procesar({ telefono: TELEFONO, nombre: NOMBRE_PERFIL, texto })
  if (respuestas.length === 0) {
    console.log(gris('   (conversación con una persona: el bot no responde. Escriba /reactivar para devolverla al bot)\n'))
    return
  }
  mostrarBot(respuestas)
}

function encabezado(): void {
  const ia = app.asistente instanceof AsistenteGemini ? 'Gemini' : 'palabras clave (sin GEMINI_API_KEY)'
  console.log()
  console.log(negrita(`  🩺 ${app.config.nombre} · simulador de WhatsApp`))
  console.log(gris(`  IA: ${ia} · agenda: ${esEnMemoria ? 'en memoria' : RUTA_BASE_DE_DATOS}`))
  if (!esModoDemo) console.log(gris('  Comandos: /reactivar (el operador devuelve el chat al bot) · /salir'))
  console.log(gris('  ─────────────────────────────────────────────────────────────\n'))
}

const pausa = (ms: number) => new Promise((resolver) => setTimeout(resolver, ms))

async function escribirComoUsuario(texto: string): Promise<void> {
  stdout.write(`${cian('┃')} ${cian(negrita(NOMBRE_PERFIL))} ${gris('escribiendo…')}`)
  await pausa(PAUSA_BASE_ESCRITURA_MS + texto.length * PAUSA_POR_CARACTER_MS)
  stdout.write('\r\x1b[2K')
  mostrarUsuario(texto)
  await pausa(PAUSA_TRAS_ENVIAR_MS)
}

async function demo(): Promise<void> {
  const guion = [
    'Hola',
    '3',
    '1',
    'Ana Torres',
    'pediatría',
    '1',
    '2',
    '1',
    '¿Aceptan el seguro MediPlus?',
    '¿Hacen cirugías de rodilla?',
    'menu',
    '2',
    '1',
    'Quiero hablar con una persona',
    'Hola, ¿siguen ahí?',
  ]
  for (const texto of guion) {
    await escribirComoUsuario(texto)
    await enviar(texto)
    await pausa(PAUSA_ENTRE_MENSAJES_MS)
  }
}

async function interactivo(): Promise<void> {
  const lector = createInterface({ input: stdin, output: stdout })
  try {
    while (true) {
      const texto = (await lector.question(cian('› '))).trim()
      if (!texto) continue
      stdout.write('\x1b[1A\x1b[2K')
      if (texto === '/salir') break
      if (texto === '/reactivar') {
        app.motor.reactivar(TELEFONO)
        console.log(gris('   (el operador devolvió la conversación al bot)\n'))
        continue
      }
      mostrarUsuario(texto)
      await enviar(texto)
    }
  } finally {
    lector.close()
  }
}

encabezado()
if (esModoDemo) await demo()
else await interactivo()
app.db.close()
