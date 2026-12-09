import { addKeyword, createBot, createFlow, createProvider, EVENTS, MemoryDB } from '@builderbot/bot'
import { MetaProvider } from '@builderbot/provider-meta'
import { crearAplicacion } from './aplicacion'
import { botReactivado, soloTexto } from './conversacion/mensajes'
import { AsistenteGemini } from './ia/asistente'
import { FiltroDuplicados, normalizarTelefono } from './webhook/validaciones'

const VARIABLES_OBLIGATORIAS = ['META_JWT_TOKEN', 'META_NUMBER_ID', 'META_VERIFY_TOKEN'] as const
const RUTA_BASE_DE_DATOS_POR_DEFECTO = 'datos/consultorio.db'
const VERSION_GRAPH_POR_DEFECTO = 'v26.0'
const PUERTO_POR_DEFECTO = 3008
const MENSAJES_RECORDADOS = 5_000

const faltantes = VARIABLES_OBLIGATORIAS.filter((nombre) => !process.env[nombre]?.trim())
if (faltantes.length > 0) {
  console.error(`Faltan variables de entorno: ${faltantes.join(', ')}.`)
  console.error('Copie .env.example a .env y complételo (ver README). Para probar sin Meta: bun run simular')
  process.exit(1)
}

// Un token vencido hace fallar las llamadas a Meta fuera del flujo; se registra sin tumbar el webhook.
process.on('unhandledRejection', (error) => {
  const respuesta = (error as { response?: { status?: number; data?: unknown } })?.response
  console.error('[meta] Error no controlado:', respuesta?.status ?? '', JSON.stringify(respuesta?.data ?? String(error)))
})

const app = crearAplicacion({
  rutaBaseDeDatos: process.env.DB_PATH?.trim() || RUTA_BASE_DE_DATOS_POR_DEFECTO,
  entorno: process.env,
})
const { motor, conversaciones } = app
const duplicados = new FiltroDuplicados(MENSAJES_RECORDADOS)

const conversacion = addKeyword<MetaProvider>(EVENTS.WELCOME).addAction(async (ctx, { flowDynamic }) => {
  if (duplicados.esDuplicado(ctx.message_id)) return
  const respuestas = await motor.procesar({ telefono: ctx.from, nombre: ctx.name, texto: ctx.body ?? '' })
  if (respuestas.length > 0) await flowDynamic(respuestas.map((body) => ({ body })))
})

const noTexto = [EVENTS.MEDIA, EVENTS.VOICE_NOTE, EVENTS.DOCUMENT, EVENTS.LOCATION].map((evento) =>
  addKeyword<MetaProvider>(evento).addAction(async (ctx, { flowDynamic }) => {
    if (duplicados.esDuplicado(ctx.message_id)) return
    if (!motor.estaDerivada(ctx.from)) await flowDynamic(soloTexto())
  }),
)

const proveedor = createProvider(MetaProvider, {
  jwtToken: process.env.META_JWT_TOKEN!,
  numberId: process.env.META_NUMBER_ID!,
  verifyToken: process.env.META_VERIFY_TOKEN!,
  version: process.env.META_VERSION?.trim() || VERSION_GRAPH_POR_DEFECTO,
  appSecret: process.env.META_APP_SECRET?.trim() || undefined,
})

const { handleCtx, httpServer } = await createBot({
  flow: createFlow([conversacion, ...noTexto]),
  provider: proveedor,
  database: new MemoryDB(),
})

const ADMIN_TOKEN = process.env.ADMIN_TOKEN?.trim()

proveedor.server.get('/salud', (_req: any, res: any) => responderJson(res, 200, { ok: true }))

proveedor.server.get('/v1/derivadas', (req: any, res: any) => {
  if (!estaAutorizado(req)) return responderJson(res, 401, { error: 'No autorizado' })
  responderJson(res, 200, conversaciones.listar())
})

proveedor.server.post(
  '/v1/reactivar',
  handleCtx(async (bot, req, res) => {
    if (!estaAutorizado(req)) return responderJson(res, 401, { error: 'No autorizado' })
    const telefono = normalizarTelefono(req.body?.telefono)
    if (!telefono) return responderJson(res, 400, { error: 'Teléfono inválido: use solo dígitos con código de país' })
    if (!motor.reactivar(telefono)) return responderJson(res, 404, { error: 'La conversación no estaba derivada' })
    await bot?.sendMessage(telefono, botReactivado(), {})
    responderJson(res, 200, { ok: true })
  }),
)

const puerto = Number(process.env.PORT) || PUERTO_POR_DEFECTO
httpServer(puerto)

const ia = app.asistente instanceof AsistenteGemini ? 'Gemini' : 'palabras clave (sin GEMINI_API_KEY)'
console.log(`🩺 ${app.config.nombre} · webhook en http://localhost:${puerto}/webhook · IA: ${ia}`)
if (!ADMIN_TOKEN) console.log('ℹ️  Sin ADMIN_TOKEN: los endpoints /v1/derivadas y /v1/reactivar quedan desactivados.')

function estaAutorizado(req: { headers: Record<string, string | undefined> }): boolean {
  return Boolean(ADMIN_TOKEN) && req.headers.authorization === `Bearer ${ADMIN_TOKEN}`
}

function responderJson(res: any, estado: number, cuerpo: unknown): void {
  res.writeHead(estado, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify(cuerpo))
}
