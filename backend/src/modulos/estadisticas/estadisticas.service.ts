import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

export interface PanelEstadisticas {
  ediciones: {
    id: number; titulo: string; fecha: Date; estado: boolean;
    inscripcionesAbiertas: boolean; postulacionesAbiertas: boolean;
  }[];
  inscripciones: { fkWorkshop: number; genero: string; ocupacion: string; cantidad: number }[];
  postulaciones: { fkWorkshop: number; modalidad: string; cantidad: number }[];
  exposiciones: { fkWorkshop: number; cantidad: number }[];
  talleres: { id: number; titulo: string; fkWorkshop: number; inscripcionesAbiertas: boolean }[];
  inscripcionesTaller: { fkTaller: number; genero: string; ocupacion: string; cantidad: number }[];
  usuarios: { rol: string; fkWorkshop: number | null; estado: boolean; cantidad: number }[];
  archivos: { fkWorkshop: number | null; actividad: 'taller' | 'exposicion' | null; cantidad: number }[];
  fotos: { fkWorkshop: number; cantidad: number }[];
  /**
   * La sala en vivo de cada exposición: cuántas preguntas recibió (todas,
   * también las ocultas), cuántas se marcaron como respondidas y cuántas
   * estrellas tiene. Una fila por exposición, también las que no tienen nada.
   */
  vivo: {
    fkExposicion: number; titulo: string; fkWorkshop: number;
    preguntas: number; respondidas: number; estrellas: number;
  }[];
}

@Injectable()
export class EstadisticasService {
  constructor(private readonly datos: DataSource) {}

  async panel(): Promise<PanelEstadisticas> {
    const [
      ediciones, inscripciones, postulaciones, exposiciones, talleres,
      inscripcionesTaller, usuarios, archivos, fotos, vivo,
    ] = await Promise.all([
      this.datos.query(`
        SELECT id, titulo, fecha, estado, inscripciones AS "inscripcionesAbiertas",
               postulaciones AS "postulacionesAbiertas"
        FROM workshops ORDER BY orden_visual DESC`),
      this.datos.query(`
        SELECT fk_workshop AS "fkWorkshop", genero, ocupacion, COUNT(*)::int AS cantidad
        FROM inscripciones GROUP BY fk_workshop, genero, ocupacion`),
      this.datos.query(`
        SELECT fk_workshop AS "fkWorkshop", modalidad, COUNT(*)::int AS cantidad
        FROM postulaciones GROUP BY fk_workshop, modalidad`),
      this.datos.query(`
        SELECT fk_workshop AS "fkWorkshop", COUNT(*)::int AS cantidad
        FROM exposiciones GROUP BY fk_workshop`),
      this.datos.query(`
        SELECT id, titulo, fk_workshop AS "fkWorkshop", estado AS "inscripcionesAbiertas"
        FROM talleres ORDER BY id`),
      this.datos.query(`
        SELECT fk_taller AS "fkTaller", genero, ocupacion, COUNT(*)::int AS cantidad
        FROM talleres_inscrip GROUP BY fk_taller, genero, ocupacion`),
      this.datos.query(`
        SELECT rol, fk_workshop AS "fkWorkshop", estado, COUNT(*)::int AS cantidad
        FROM usuarios GROUP BY rol, fk_workshop, estado`),
      this.datos.query(`
        SELECT COALESCE(a.fk_workshop, t.fk_workshop, e.fk_workshop) AS "fkWorkshop",
               CASE WHEN a.fk_taller IS NOT NULL THEN 'taller'
                    WHEN a.fk_exposicion IS NOT NULL THEN 'exposicion' END AS actividad,
               COUNT(*)::int AS cantidad
        FROM archivos a
        LEFT JOIN talleres t ON t.id = a.fk_taller
        LEFT JOIN exposiciones e ON e.id = a.fk_exposicion
        WHERE a.en_galeria IS NOT TRUE
        GROUP BY 1, 2`),
      this.datos.query(`
        SELECT fk_workshop AS "fkWorkshop", COUNT(*)::int AS cantidad
        FROM archivos WHERE en_galeria GROUP BY fk_workshop`),
      this.datos.query(`
        SELECT e.id AS "fkExposicion", e.titulo, e.fk_workshop AS "fkWorkshop",
               COALESCE(p.preguntas, 0)::int AS preguntas,
               COALESCE(p.respondidas, 0)::int AS respondidas,
               COALESCE(s.estrellas, 0)::int AS estrellas
        FROM exposiciones e
        LEFT JOIN (
          SELECT fk_exposicion, COUNT(*) AS preguntas,
                 COUNT(*) FILTER (WHERE estado = 'respondida') AS respondidas
          FROM preguntas GROUP BY fk_exposicion
        ) p ON p.fk_exposicion = e.id
        LEFT JOIN (
          SELECT fk_exposicion, COUNT(*) AS estrellas FROM estrellas GROUP BY fk_exposicion
        ) s ON s.fk_exposicion = e.id
        ORDER BY e.id`),
    ]);

    return {
      ediciones, inscripciones, postulaciones, exposiciones, talleres,
      inscripcionesTaller, usuarios, archivos, fotos, vivo,
    };
  }
}
