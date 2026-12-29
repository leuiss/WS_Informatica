import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RepositorioService } from './repositorio.service';
import { Publico } from '../../common/decoradores/publico.decorador';
import { UsuarioActual } from '../../common/decoradores/usuario-actual.decorador';
import type { UsuarioAutenticado } from '../../common/decoradores/usuario-actual.decorador';

@ApiTags('Repositorio digital')
@Controller('repositorio')
export class RepositorioController {
  constructor(private readonly servicio: RepositorioService) {}

  @Publico()
  @Get()
  @ApiOperation({ summary: 'Documentos del repositorio, opcionalmente por edición' })
  listar(
    @Query('workshopId') workshopId?: string,
    @UsuarioActual() usuario?: UsuarioAutenticado,
  ) {
    return this.servicio.listar(workshopId ? Number(workshopId) : undefined, usuario);
  }
}
