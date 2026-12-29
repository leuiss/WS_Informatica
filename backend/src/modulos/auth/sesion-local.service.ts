import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Usuario } from '../usuarios/entidades/usuario.entidad';
import { correoIgual } from '../usuarios/correo';
import { UsuarioAutenticado } from '../../common/decoradores/usuario-actual.decorador';

@Injectable()
export class SesionLocal {
  constructor(
    private readonly config: ConfigService,
    @InjectRepository(Usuario)
    private readonly usuarios: Repository<Usuario>,
  ) {}

  get activa(): boolean {
    return this.config.get<boolean>('modoLocal') === true;
  }

  async cuentas(): Promise<Pick<Usuario, 'id' | 'nombreApellido' | 'correo' | 'rol'>[]> {
    if (!this.activa) throw new NotFoundException();
    return this.usuarios.find({
      select: { id: true, nombreApellido: true, correo: true, rol: true },
      where: { estado: true },
      order: { id: 'ASC' },
    });
  }

  async resolver(correo: string): Promise<UsuarioAutenticado> {
    const usuario = await this.usuarios.findOne({ where: { correo: correoIgual(correo) } });
    if (!usuario) {
      throw new ForbiddenException('Tu cuenta no está dada de alta en la plataforma. Solicítalo al administrador.');
    }
    if (!usuario.estado) throw new ForbiddenException('Tu cuenta está desactivada');

    return {
      id: usuario.id,
      auth0Id: usuario.auth0Id ?? `local|${usuario.id}`,
      correo: usuario.correo,
      nombreApellido: usuario.nombreApellido,
      rol: usuario.rol,
      fkWorkshop: usuario.fkWorkshop,
      fkEquipo: usuario.fkEquipo,
    };
  }
}
