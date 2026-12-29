import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Accion, Alcance, alcanceDe } from '../../common/enums/accion.enum';
import { UsuarioAutenticado } from '../../common/decoradores/usuario-actual.decorador';
import { Taller } from '../talleres/entidades/taller.entidad';
import { Exposicion } from '../expositores/entidades/exposicion.entidad';

export const ACCIONES_DE_RECUADROS = [
  Accion.PAGINA_PRINCIPAL_MODIFICAR,
  Accion.ENCABEZADO_PIE_MODIFICAR,
  Accion.INSTANCIA_MODIFICAR,
  Accion.EXPOSITOR_MODIFICAR,
  Accion.TALLERISTA_MODIFICAR,
];

@Injectable()
export class GuardSubidaMedios implements CanActivate {
  constructor(private readonly fuente: DataSource) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const usuario = contexto.switchToHttp().getRequest().usuario as UsuarioAutenticado | undefined;
    if (usuario && (await this.editaAlgunRecuadro(usuario))) return true;
    throw new ForbiddenException(
      'Solo suben imágenes o videos quienes pueden usarlos: el administrador, los organizadores con su ' +
        'edición vinculada y quienes tienen asignado un taller o una exposición.',
    );
  }

  private async editaAlgunRecuadro(usuario: UsuarioAutenticado): Promise<boolean> {
    for (const accion of ACCIONES_DE_RECUADROS) {
      switch (alcanceDe(usuario.rol, accion)) {
        case Alcance.TODO:
          return true;
        case Alcance.EDICION_VINCULADA:
          if (usuario.fkWorkshop !== null) return true;
          break;
        case Alcance.ACTIVIDAD_PROPIA:
          if (await this.tieneActividad(usuario.id, accion)) return true;
          break;
      }
    }
    return false;
  }

  private tieneActividad(usuarioId: number, accion: Accion): Promise<boolean> {
    return accion === Accion.EXPOSITOR_MODIFICAR
      ? this.fuente.getRepository(Exposicion).existsBy({ fkExpositor: usuarioId })
      : this.fuente.getRepository(Taller).existsBy({ fkTallerista: usuarioId });
  }
}
