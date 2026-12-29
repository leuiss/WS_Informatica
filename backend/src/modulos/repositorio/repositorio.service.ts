import { Injectable } from '@nestjs/common';
import { ArchivosService } from '../archivos/archivos.service';
import { Archivo } from '../archivos/entidades/archivo.entidad';
import { Workshop } from '../workshops/entidades/workshop.entidad';
import { UsuarioAutenticado } from '../../common/decoradores/usuario-actual.decorador';

/** La edición de un archivo, reducida a lo que enseña el repositorio. */
interface EdicionResumida {
  id: number;
  titulo: string;
  fecha: Date;
  /** Ordena las ediciones, como en el resto de la plataforma. */
  ordenVisual: number;
}

/** De dónde sale un archivo del repositorio. */
export interface OrigenArchivo {
  edicion: EdicionResumida | null;
  tipo: 'taller' | 'exposicion' | null;
  /** Título del taller o de la exposición. */
  titulo: string | null;
  /** Nombre visible de quien lo dicta o lo expone. */
  persona: string | null;
  /**
   * Cuenta asignada a esa actividad. La necesita el frontend para saber a quién
   * enseñarle la papelera; quien manda sigue siendo el backend al borrar.
   */
  asignadoId: number | null;
}

export type ArchivoDeRepositorio = Archivo & { origen: OrigenArchivo };

/**
 * Repositorio digital: vista curada del módulo de archivos.
 *
 * Reúne los adjuntos de talleres y exposiciones, que es de donde llegan los
 * documentos desde que la propia página dejó de subirlos, y les añade el
 * origen: de qué edición vienen, si son de un taller o de una exposición y a
 * nombre de quién. Las fotos de la galería quedan fuera.
 */
@Injectable()
export class RepositorioService {
  constructor(private readonly archivos: ArchivosService) {}

  async listar(workshopId?: number, usuario?: UsuarioAutenticado): Promise<ArchivoDeRepositorio[]> {
    const archivos = await this.archivos.listar(
      { fkWorkshop: workshopId, conOrigen: true },
      usuario,
    );
    return archivos.map((archivo) => ({ ...archivo, origen: origenDe(archivo) }));
  }
}

function origenDe(archivo: Archivo): OrigenArchivo {
  if (archivo.taller) {
    return {
      edicion: resumir(archivo.taller.workshop),
      tipo: 'taller',
      titulo: archivo.taller.titulo,
      persona: archivo.taller.nomTalleristas,
      asignadoId: archivo.taller.fkTallerista,
    };
  }

  if (archivo.exposicion) {
    return {
      edicion: resumir(archivo.exposicion.workshop),
      tipo: 'exposicion',
      titulo: archivo.exposicion.titulo,
      persona: archivo.exposicion.nomExpositores,
      asignadoId: archivo.exposicion.fkExpositor,
    };
  }

  // Documento colgado de la edición y de nada más: es lo que subía la propia
  // página del repositorio, que ya no sube nada. Queda de los que ya existían.
  return {
    edicion: resumir(archivo.workshop),
    tipo: null,
    titulo: null,
    persona: null,
    asignadoId: null,
  };
}

function resumir(edicion: Workshop | null | undefined): EdicionResumida | null {
  return edicion
    ? { id: edicion.id, titulo: edicion.titulo, fecha: edicion.fecha, ordenVisual: edicion.ordenVisual }
    : null;
}
