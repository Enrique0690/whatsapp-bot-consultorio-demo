# Bot de WhatsApp para consultorio médico

Asistente de WhatsApp en español para **Consultorio Salud Vital**, un consultorio ficticio. Agenda citas, responde preguntas con IA usando solo la información del consultorio y pasa la conversación a una persona cuando hace falta.

Usa la **API oficial de WhatsApp Cloud (Meta)**, **Gemini** para las preguntas libres y **SQLite** para la agenda. Está escrito en TypeScript y corre con **Bun**.

![Demostración del bot en el simulador de consola](docs/demo.svg)

> Todos los datos del consultorio (médicos, dirección, teléfonos, seguros) son ficticios.

## Qué hace

| Opción del menú | Qué pasa |
| --- | --- |
| **1. Agendar una cita** | Pide el nombre del paciente, la especialidad (medicina general, pediatría u odontología), el día y la hora entre los espacios libres. Muestra un resumen, pide confirmación y guarda la cita. |
| **2. Consultar o cancelar mi cita** | Muestra la próxima cita del número de WhatsApp y permite cancelarla; el espacio queda libre para otro paciente. |
| **3. Horarios y precios** | Horario de atención, precio de cada consulta, formas de pago, seguros y dirección. |
| **4. Preguntas frecuentes** | Lista numerada. También acepta preguntas escritas con sus propias palabras. |
| **5. Hablar con una persona** | Marca la conversación como derivada y el bot deja de responder hasta que el equipo la devuelva. |

Además:

- **Preguntas libres con IA.** En cualquier momento el paciente puede escribir algo como "¿aceptan MediPlus?". Gemini responde solo con la base de conocimiento ([`src/datos/consultorio.json`](src/datos/consultorio.json)). Si la respuesta no está ahí, no inventa: ofrece pasar con una persona.
- **Comandos en cualquier paso.** `0` o `menu` vuelven al inicio; "persona", "asesor" o "humano" derivan la conversación.
- **Reglas de agenda.** Turnos de 30 minutos, hasta 14 días adelante y con al menos 60 minutos de anticipación. Hay un médico por especialidad, así que no se permiten dos citas en el mismo horario, y cada número tiene como máximo una cita pendiente.
- **Choques de horario.** Si dos pacientes confirman el mismo espacio a la vez, un índice único de SQLite deja pasar solo a uno; al otro se le ofrecen las horas que siguen libres.
- **Casos borde.** Valida nombres, horas escritas a mano ("10:30", "10h30"), opciones fuera de rango y mensajes demasiado largos. A audios, fotos o ubicaciones responde que solo lee texto. Si el paciente deja un flujo a medias, vuelve al menú tras 30 minutos. Ignora los mensajes que Meta reenvía repetidos.

## Flujo de la conversación

```mermaid
flowchart TD
    A([Mensaje del paciente]) --> B{¿Conversación derivada<br/>a una persona?}
    B -- Sí --> Z([El bot no responde])
    B -- No --> M[Menú principal]

    M -->|1| N[Nombre del paciente]
    N --> E[Especialidad]
    E --> F[Día con espacios libres]
    F --> H[Hora libre]
    H --> R{Resumen:<br/>¿confirmar?}
    R -->|Sí| G[(Guardar en SQLite)]
    G -->|Espacio libre| OK([Cita confirmada con código])
    G -->|Otro paciente lo tomó| H
    R -->|No| M

    M -->|2| C{¿Tiene cita pendiente?}
    C -- Sí --> CX{¿Cancelar?}
    CX -->|Sí| CC([Cita cancelada])
    CX -->|No| M
    C -- No --> M

    M -->|3| P([Horarios y precios])
    M -->|4| Q[Preguntas frecuentes]
    M -->|Texto libre| IA{Gemini con la<br/>base de conocimiento}
    Q -->|Texto libre| IA
    IA -->|Lo sabe| RI([Respuesta])
    IA -->|No lo sabe| NS([Ofrece hablar con una persona])

    M -->|5 o "persona"| D[(Marcar como derivada)]
    D --> Z
```

## Capturas

| Menú | Elegir hora |
| --- | --- |
| ![Menú principal](docs/menu.svg) | ![Horas libres y resumen](docs/horas.svg) |
| **Cita confirmada y preguntas con IA** | **Cancelar la cita** |
| ![Preguntas con IA](docs/preguntas-ia.svg) | ![Cancelar cita](docs/cancelar.svg) |
| **Cita confirmada** | **Hablar con una persona** |
| ![Cita confirmada](docs/cita-confirmada.svg) | ![Derivación a una persona](docs/persona.svg) |

Las capturas salen de una conversación real con el motor del bot. Para generarlas de nuevo: `bun run capturas`.

## Probarlo en 1 minuto (sin cuenta de Meta)

Requisito: [Bun](https://bun.sh) 1.3 o superior.

```bash
bun install
bun run simular          # chat interactivo en la consola (guarda las citas en datos/simulador.db)
bun run simular --limpio # igual, pero empieza con la agenda vacía
bun run demo             # reproduce sola una conversación de ejemplo
```

El simulador usa el mismo motor de conversación que el webhook de WhatsApp. Dentro del chat:

- `/reactivar` simula que el equipo devuelve la conversación al bot.
- `/salir` cierra el simulador.

Sin `GEMINI_API_KEY`, las preguntas libres se responden buscando palabras clave en las preguntas frecuentes. Con la clave en `.env`, responde Gemini.

## Tests

```bash
bun test          # agenda, motor de conversación, IA, base de conocimiento y validaciones
bun run typecheck # tsc --noEmit
```

Las pruebas usan un reloj fijo y SQLite en memoria. Cubren:

- espacios libres, anticipación mínima y rango de días;
- choques de horario y el índice único;
- una sola cita por paciente, cancelación y citas pasadas;
- el flujo completo de la conversación;
- carreras al confirmar y expiración de la sesión;
- derivación a una persona y reactivación;
- respuestas de la IA, preguntas demasiado largas, teléfonos inválidos y mensajes duplicados.

## Arquitectura

```
src/
├── index.ts               Servidor: webhook de Meta con BuilderBot + endpoints del equipo
├── simulador.ts           Chat de consola con el mismo motor
├── aplicacion.ts          Arma las piezas (base de datos, agenda, IA, motor)
├── consultorio.ts         Tipos de la base de conocimiento y listas derivadas (precios, preguntas)
├── datos/consultorio.json Base de conocimiento: horarios, médicos, precios, políticas
├── conversacion/
│   ├── motor.ts           Máquina de estados de la conversación (no depende de WhatsApp)
│   └── mensajes.ts        Todos los textos que envía el bot
├── agenda/
│   ├── agenda.ts          Reglas de la agenda: espacios libres, agendar, cancelar
│   └── tiempo.ts          Fechas y horas en la zona del consultorio (America/Guayaquil)
├── almacen/sqlite.ts      Repositorios de citas y conversaciones derivadas (bun:sqlite)
├── ia/asistente.ts        Gemini restringido a la base de conocimiento + respaldo sin IA
└── webhook/validaciones.ts Teléfonos válidos y filtro de mensajes duplicados
```

- **[BuilderBot](https://github.com/codigoencasa/builderbot) solo hace de transporte.** Recibe el webhook de Meta, verifica la firma y envía las respuestas. La conversación la decide `MotorConversacion`, que recibe texto y devuelve textos. Por eso se puede probar sin WhatsApp y cambiar de proveedor sin tocar la lógica.
- **Para cambiar de consultorio** basta con editar `src/datos/consultorio.json`. Los horarios, médicos, precios, seguros y preguntas frecuentes del menú, de la búsqueda por palabras clave y de las instrucciones de Gemini salen de ese archivo.

## Conectarlo a WhatsApp real

Necesita:

- una cuenta en [Meta for Developers](https://developers.facebook.com/);
- una URL pública con HTTPS donde corra el bot (ver [Despliegue](#despliegue)).

### 1. Crear la app en Meta

1. En [developers.facebook.com/apps](https://developers.facebook.com/apps), pulse **Crear app**, elija el caso de uso **Conectar con clientes por WhatsApp** (o tipo **Business**) y asóciela a un portafolio comercial. Si no tiene uno, Meta lo crea.
2. En el panel de la app, abra **WhatsApp → Configuración de la API** (*API Setup*). Meta le asigna un **número de prueba** gratuito.
3. Copie estos valores al `.env`:
   - **Identificador del número de teléfono** (*Phone Number ID*) → `META_NUMBER_ID`
   - **Token de acceso temporal** → `META_JWT_TOKEN`. Dura 24 horas.
4. En **Para** (*To*), agregue y verifique su propio WhatsApp. Con el número de prueba, el bot solo puede escribir a un máximo de 5 números verificados.

```bash
cp .env.example .env   # y complete los valores
```

### 2. Exponer el bot y configurar el webhook

1. Invente un texto para `META_VERIFY_TOKEN` en `.env` y arranque el bot:

   ```bash
   bun start
   ```

2. Exponga el puerto con HTTPS. En pruebas puede usar un túnel, por ejemplo `cloudflared tunnel --url http://localhost:3008` o `ngrok http 3008`. En producción, use el dominio del servidor.
3. En Meta, abra **WhatsApp → Configuración** (*Configuration*) → **Webhook** → **Editar**:
   - **URL de devolución de llamada**: `https://SU-DOMINIO/webhook`
   - **Token de verificación**: el mismo valor de `META_VERIFY_TOKEN`

   Pulse **Verificar y guardar**. Meta llama a `GET /webhook` y el bot responde si el token coincide.
4. En **Campos del webhook**, suscríbase a **`messages`**.
5. Escriba "Hola" al número de prueba desde su WhatsApp verificado. El bot responde con el menú.

### 3. Token permanente y seguridad (producción)

- **Token permanente.** El token temporal vence en 24 horas. En el [Business Manager](https://business.facebook.com/settings), vaya a **Usuarios → Usuarios del sistema** y cree un usuario de sistema con rol de administrador. Asígnele la app y la cuenta de WhatsApp, y genere un token con los permisos `whatsapp_business_messaging` y `whatsapp_business_management`. Ese valor va en `META_JWT_TOKEN`.
- **Firma de Meta.** Copie la **Clave secreta de la app** (*Configuración → Básica*) en `META_APP_SECRET`. Así el bot rechaza las peticiones que no firmó Meta.
- **Número real.** Para usar el número del consultorio, agréguelo en **Configuración de la API → Agregar número de teléfono** y complete la verificación del negocio que pida Meta.

### 4. Gemini (opcional, recomendado)

1. Entre a [Google AI Studio](https://aistudio.google.com/apikey) con una cuenta de Google y pulse **Create API key**.
2. Póngala en `GEMINI_API_KEY`. El modelo se elige con `GEMINI_MODEL` (por defecto `gemini-3.5-flash`).

Sin clave, el bot funciona igual y responde las preguntas libres por palabras clave. Si Gemini falla (tiempo agotado, saturación, cuota, red o respuesta vacía), el bot responde por palabras clave; ante un 503 o 429 reintenta una vez dentro del mismo límite de 12 segundos. Si tampoco encuentra la respuesta, ofrece hablar con una persona.

## Variables de entorno

Todas están documentadas en [`.env.example`](.env.example).

| Variable | Obligatoria | Para qué |
| --- | --- | --- |
| `META_JWT_TOKEN` | Sí | Token de acceso de WhatsApp Cloud API |
| `META_NUMBER_ID` | Sí | Phone Number ID del número que envía |
| `META_VERIFY_TOKEN` | Sí | Texto que Meta usa para verificar el webhook |
| `META_VERSION` | No | Versión de la Graph API (`v26.0`) |
| `META_APP_SECRET` | No | Verifica la firma de los webhooks |
| `PORT` | No | Puerto HTTP (`3008`) |
| `DB_PATH` | No | Archivo SQLite (`datos/consultorio.db`) |
| `ADMIN_TOKEN` | No | Habilita los endpoints del equipo |
| `GEMINI_API_KEY` | No | Activa las respuestas con Gemini |
| `GEMINI_MODEL` | No | Modelo de Gemini (`gemini-3.5-flash`) |

## Endpoints para el equipo del consultorio

Cuando un paciente pide hablar con una persona, el bot deja de responderle. Alguien del equipo contesta desde el WhatsApp Business del consultorio y, al terminar, devuelve la conversación al bot. Ambos endpoints requieren `ADMIN_TOKEN`:

```bash
# Conversaciones esperando a una persona
curl -H "Authorization: Bearer $ADMIN_TOKEN" https://SU-DOMINIO/v1/derivadas

# Devolver una conversación al bot (el paciente recibe un aviso)
curl -X POST -H "Authorization: Bearer $ADMIN_TOKEN" -H "Content-Type: application/json" \
     -d '{"telefono":"593990000001"}' https://SU-DOMINIO/v1/reactivar
```

`GET /salud` responde `{"ok":true}` y sirve para el monitoreo del hosting.

## Despliegue

El bot es un único proceso de Bun con un archivo SQLite. Necesita tres cosas:

- **HTTPS público**, porque Meta solo envía webhooks a URLs con certificado válido;
- **disco persistente** para la carpeta `datos/`;
- **una sola instancia**, porque la sesión de cada conversación vive en memoria.

**En un VPS** (Ubuntu con Caddy para el HTTPS automático):

```bash
curl -fsSL https://bun.sh/install | bash
git clone <su-repo> bot-consultorio && cd bot-consultorio
bun install --production
cp .env.example .env && nano .env
bun start   # o como servicio de systemd / pm2 con: pm2 start "bun start" --name bot-consultorio
```

```caddyfile
# /etc/caddy/Caddyfile
bot.su-dominio.com {
    reverse_proxy localhost:3008
}
```

**En Railway o Render**:

- comando de instalación: `bun install`;
- comando de inicio: `bun start`;
- cargue las variables de entorno en el panel;
- monte un volumen en `/app/datos` (o apunte `DB_PATH` a la ruta del volumen);
- use `/salud` como health check.

La URL pública que le asignen, seguida de `/webhook`, es la que se configura en Meta.

## Scripts

| Comando | Qué hace |
| --- | --- |
| `bun start` | Inicia el servidor del webhook |
| `bun run dev` | Igual, reiniciando al guardar cambios |
| `bun run simular` | Simulador interactivo en la consola |
| `bun run demo` | Conversación de ejemplo automática |
| `bun test` | Pruebas |
| `bun run typecheck` | Verificación de tipos |
| `bun run capturas` | Regenera `docs/*.svg` |

## Licencia

[MIT](LICENSE)
