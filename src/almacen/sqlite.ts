import { Database } from 'bun:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

export type EstadoCita = 'activa' | 'cancelada'

export interface Cita {
  id: number
  telefono: string
  paciente: string
  especialidad: string
  fecha: string
  hora: string
  estado: EstadoCita
  creadaEn: string
}

export type NuevaCita = Pick<Cita, 'telefono' | 'paciente' | 'especialidad' | 'fecha' | 'hora'>

export interface ConversacionDerivada {
  telefono: string
  nombre: string
  derivadaEn: string
}

export class EspacioOcupadoError extends Error {
  constructor() {
    super('El espacio ya fue reservado')
  }
}

const ESQUEMA = `
  CREATE TABLE IF NOT EXISTS citas (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    telefono     TEXT NOT NULL,
    paciente     TEXT NOT NULL,
    especialidad TEXT NOT NULL,
    fecha        TEXT NOT NULL,
    hora         TEXT NOT NULL,
    estado       TEXT NOT NULL DEFAULT 'activa' CHECK (estado IN ('activa', 'cancelada')),
    creada_en    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
  );

  -- Un médico por especialidad: no puede haber dos citas activas en el mismo espacio.
  CREATE UNIQUE INDEX IF NOT EXISTS citas_sin_choque
    ON citas (especialidad, fecha, hora) WHERE estado = 'activa';

  CREATE INDEX IF NOT EXISTS citas_por_telefono ON citas (telefono, estado);

  CREATE TABLE IF NOT EXISTS conversaciones_derivadas (
    telefono    TEXT PRIMARY KEY,
    nombre      TEXT NOT NULL DEFAULT '',
    derivada_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
  );
`

export function abrirBaseDeDatos(ruta: string): Database {
  if (ruta !== ':memory:') mkdirSync(dirname(ruta), { recursive: true })

  const db = new Database(ruta, { create: true, strict: true })
  db.exec('PRAGMA journal_mode = WAL;')
  db.exec(ESQUEMA)
  return db
}

interface FilaCita {
  id: number
  telefono: string
  paciente: string
  especialidad: string
  fecha: string
  hora: string
  estado: EstadoCita
  creada_en: string
}

function aCita(fila: FilaCita): Cita {
  return {
    id: fila.id,
    telefono: fila.telefono,
    paciente: fila.paciente,
    especialidad: fila.especialidad,
    fecha: fila.fecha,
    hora: fila.hora,
    estado: fila.estado,
    creadaEn: fila.creada_en,
  }
}

export class RepositorioCitas {
  constructor(private readonly db: Database) {}

  insertar(cita: NuevaCita): Cita {
    try {
      const fila = this.db
        .query<FilaCita, NuevaCita>(
          `INSERT INTO citas (telefono, paciente, especialidad, fecha, hora)
           VALUES ($telefono, $paciente, $especialidad, $fecha, $hora)
           RETURNING *`,
        )
        .get(cita)
      return aCita(fila!)
    } catch (error) {
      if (String(error).includes('UNIQUE constraint failed')) throw new EspacioOcupadoError()
      throw error
    }
  }

  horasOcupadas(especialidad: string, fecha: string): string[] {
    return this.db
      .query<{ hora: string }, { especialidad: string; fecha: string }>(
        `SELECT hora FROM citas
         WHERE especialidad = $especialidad AND fecha = $fecha AND estado = 'activa'`,
      )
      .all({ especialidad, fecha })
      .map((fila) => fila.hora)
  }

  proximaActiva(telefono: string, desdeFecha: string, desdeHora: string): Cita | undefined {
    const fila = this.db
      .query<FilaCita, { telefono: string; fecha: string; hora: string }>(
        `SELECT * FROM citas
         WHERE telefono = $telefono AND estado = 'activa'
           AND (fecha > $fecha OR (fecha = $fecha AND hora >= $hora))
         ORDER BY fecha, hora
         LIMIT 1`,
      )
      .get({ telefono, fecha: desdeFecha, hora: desdeHora })
    return fila ? aCita(fila) : undefined
  }

  cancelar(id: number): boolean {
    const resultado = this.db
      .query(`UPDATE citas SET estado = 'cancelada' WHERE id = $id AND estado = 'activa'`)
      .run({ id })
    return resultado.changes === 1
  }
}

export class RepositorioConversaciones {
  constructor(private readonly db: Database) {}

  derivar(telefono: string, nombre: string): void {
    this.db
      .query(
        `INSERT INTO conversaciones_derivadas (telefono, nombre) VALUES ($telefono, $nombre)
         ON CONFLICT (telefono) DO NOTHING`,
      )
      .run({ telefono, nombre })
  }

  estaDerivada(telefono: string): boolean {
    return this.db
      .query(`SELECT 1 FROM conversaciones_derivadas WHERE telefono = $telefono`)
      .get({ telefono }) !== null
  }

  reactivar(telefono: string): boolean {
    return this.db
      .query(`DELETE FROM conversaciones_derivadas WHERE telefono = $telefono`)
      .run({ telefono }).changes === 1
  }

  listar(): ConversacionDerivada[] {
    return this.db
      .query<{ telefono: string; nombre: string; derivada_en: string }, []>(
        `SELECT * FROM conversaciones_derivadas ORDER BY derivada_en`,
      )
      .all()
      .map((fila) => ({ telefono: fila.telefono, nombre: fila.nombre, derivadaEn: fila.derivada_en }))
  }
}
