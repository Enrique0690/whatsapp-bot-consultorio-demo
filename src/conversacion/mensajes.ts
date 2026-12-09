import type { Cita } from '../almacen/sqlite'
import { buscarEspecialidad, listarPrecios, listarPreguntasFrecuentes, type Consultorio, type Especialidad } from '../consultorio'
import { fechaLegible } from '../agenda/tiempo'

const VOLVER = '_Escriba *0* para volver al menú._'
const HORAS_POR_FILA = 3

export function menu(): string {
  return [
    '¿En qué le puedo ayudar? Responda con el número:',
    '',
    '*1.* 📅 Agendar una cita',
    '*2.* 🔎 Consultar o cancelar mi cita',
    '*3.* 🕘 Horarios y precios',
    '*4.* ❓ Preguntas frecuentes',
    '*5.* 👩‍⚕️ Hablar con una persona',
    '',
    '_También puede escribir su pregunta con sus propias palabras._',
  ].join('\n')
}

export function saludo(config: Consultorio, nombre?: string): string {
  const quien = nombre ? `, ${nombre}` : ''
  return `¡Hola${quien}! 👋 Soy el asistente virtual de *${config.nombre}*.`
}

export function pedirNombre(): string {
  return ['Perfecto, agendemos su cita. 📝', '¿A nombre de quién será? Escriba *nombre y apellido* del paciente.', VOLVER].join('\n')
}

export function nombreInvalido(): string {
  return 'Por favor escriba el nombre y apellido del paciente (solo letras), por ejemplo: *Ana Torres*.'
}

export function pedirEspecialidad(config: Consultorio, nombre: string): string {
  const opciones = config.especialidades.map(
    (especialidad, indice) =>
      `*${indice + 1}.* ${especialidad.nombre} — ${especialidad.medico} (${config.moneda} ${especialidad.precio})`,
  )
  return [`Gracias, ${nombre}. ¿Qué especialidad necesita?`, '', ...opciones, '', VOLVER].join('\n')
}

export function pedirFecha(especialidad: Especialidad, fechas: string[]): string {
  const opciones = fechas.map((fecha, indice) => `*${indice + 1}.* ${capitalizar(fechaLegible(fecha))}`)
  return [`Días con espacios libres para *${especialidad.nombre}*:`, '', ...opciones, '', VOLVER].join('\n')
}

export function sinFechas(especialidad: Especialidad, config: Consultorio): string {
  return [
    `Lo siento, no quedan espacios libres para *${especialidad.nombre}* en los próximos ${config.diasMaximosParaAgendar} días. 😔`,
    'Escriba *persona* y alguien del equipo le ayudará a buscar una alternativa.',
  ].join('\n')
}

export function pedirHora(fecha: string, horas: string[]): string {
  const opciones = horas.map((hora, indice) => `*${indice + 1}.* ${hora}`)
  const filas: string[] = []
  for (let inicio = 0; inicio < opciones.length; inicio += HORAS_POR_FILA) {
    filas.push(opciones.slice(inicio, inicio + HORAS_POR_FILA).join('    '))
  }
  return [
    `Horarios libres el *${fechaLegible(fecha)}*:`,
    '',
    ...filas,
    '',
    'Responda con el número o escriba la hora (ej. *10:30*).',
    VOLVER,
  ].join('\n')
}

export function opcionInvalida(): string {
  return 'No reconocí esa opción. 🙏 Responda con uno de los números de la lista.'
}

export function resumen(config: Consultorio, datos: { nombre: string; especialidad: string; fecha: string; hora: string }): string {
  const especialidad = buscarEspecialidad(config, datos.especialidad)
  return [
    'Revise los datos de su cita:',
    '',
    `👤 *Paciente:* ${datos.nombre}`,
    `🩺 *Especialidad:* ${especialidad?.nombre} — ${especialidad?.medico}`,
    `📅 *Fecha:* ${capitalizar(fechaLegible(datos.fecha))}`,
    `🕘 *Hora:* ${datos.hora}`,
    `💵 *Valor:* ${config.moneda} ${especialidad?.precio}`,
    '',
    '*1.* ✅ Confirmar',
    '*2.* ❌ No agendar',
  ].join('\n')
}

export function citaConfirmada(config: Consultorio, cita: Cita): string {
  return [
    `✅ ¡Listo! Su cita quedó agendada. Código: *#${cita.id}*`,
    '',
    detalleCita(config, cita),
    '',
    `📍 ${config.direccion}.`,
    'Le pedimos llegar 10 minutos antes. Si no puede asistir, escriba *menu* y elija la opción *2* para cancelar.',
  ].join('\n')
}

export function detalleCita(config: Consultorio, cita: Cita): string {
  const especialidad = buscarEspecialidad(config, cita.especialidad)
  return [
    `👤 ${cita.paciente}`,
    `🩺 ${especialidad?.nombre ?? cita.especialidad} — ${especialidad?.medico ?? ''}`,
    `📅 ${capitalizar(fechaLegible(cita.fecha))} a las ${cita.hora}`,
  ].join('\n')
}

export function noAgendada(): string {
  return 'Entendido, no se agendó ninguna cita.'
}

export function espacioOcupado(): string {
  return '⚠️ Ese horario acaba de ser reservado por otro paciente. Elija otro, por favor:'
}

export function yaTieneCita(config: Consultorio, cita: Cita): string {
  return [
    'Ya tiene una cita pendiente:',
    '',
    detalleCita(config, cita),
    '',
    'Para agendar otra, primero cancele esta desde la opción *2* del menú.',
  ].join('\n')
}

export function miCita(config: Consultorio, cita: Cita): string {
  return [
    `Su próxima cita (código *#${cita.id}*):`,
    '',
    detalleCita(config, cita),
    '',
    '*1.* ❌ Cancelar esta cita',
    '*2.* 👍 Mantenerla',
  ].join('\n')
}

export function sinCita(): string {
  return 'No encontré citas pendientes para este número. Para agendar una, responda *1*.'
}

export function citaCancelada(cita: Cita): string {
  return `Su cita del *${fechaLegible(cita.fecha)}* a las *${cita.hora}* fue cancelada. ✅ El espacio quedó libre para otro paciente.`
}

export function citaMantenida(): string {
  return '¡Perfecto! Su cita sigue en pie. Le esperamos. 😊'
}

export function horariosYPrecios(config: Consultorio): string {
  const precios = listarPrecios(config).map((precio) => `• ${precio}`)
  return [
    '🕘 *Horario de atención*',
    config.horarioAtencion.texto,
    '',
    '💵 *Consultas*',
    ...precios,
    '',
    `💳 *Pagos:* ${config.formasDePago.join(', ')}.`,
    `🛡️ *Seguros:* ${config.segurosAceptados.join(', ')}.`,
    `📍 ${config.direccion}.`,
  ].join('\n')
}

export function preguntasFrecuentes(config: Consultorio): string {
  const lista = listarPreguntasFrecuentes(config).map((preguntaFrecuente, indice) => `*${indice + 1}.* ${preguntaFrecuente.pregunta}`)
  return ['❓ *Preguntas frecuentes*', '', ...lista, '', 'Responda con el número o escriba su pregunta.', VOLVER].join('\n')
}

export function otraPregunta(): string {
  return '_¿Algo más? Escriba otra pregunta, *menu* para ver las opciones o *persona* para hablar con el equipo._'
}

export function verMenu(): string {
  return '_Escriba *menu* para ver todas las opciones._'
}

export function preguntaMuyLarga(largoMaximo: number): string {
  return `Su mensaje es muy largo. 🙏 Escriba su pregunta en menos de ${largoMaximo} caracteres, o *persona* para hablar con el equipo.`
}

export function noSe(): string {
  return [
    'No tengo esa información, y prefiero no darle un dato incorrecto. 🙏',
    'Escriba *persona* y un miembro del equipo le responderá, o *menu* para ver las opciones.',
  ].join('\n')
}

export function derivado(config: Consultorio): string {
  return [
    '👩‍⚕️ Listo, avisé al equipo del consultorio. Una persona le responderá en este mismo chat.',
    `Horario de atención: ${config.horarioAtencion.texto}`,
    '',
    '_Mientras tanto el asistente automático queda en pausa._',
  ].join('\n')
}

export function botReactivado(): string {
  return 'El asistente automático vuelve a estar activo. Escriba *menu* para ver las opciones.'
}

export function sesionReiniciada(): string {
  return 'Pasó un tiempo desde su último mensaje, así que empezamos de nuevo.'
}

export function soloTexto(): string {
  return 'Por ahora solo puedo leer mensajes de texto. ✍️ Escriba su consulta, por favor.'
}

function capitalizar(texto: string): string {
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}
