import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { EstadisticasService, PanelEstadisticas } from './estadisticas.service';
import { RequierePermiso } from '../../common/decoradores/roles.decorador';
import { Accion } from '../../common/enums/accion.enum';

@ApiTags('Estadísticas')
@ApiBearerAuth()
@Controller('estadisticas')
export class EstadisticasController {
  constructor(private readonly servicio: EstadisticasService) {}

  @Get()
  @RequierePermiso(Accion.ESTADISTICAS_VER)
  @ApiOperation({ summary: 'Recuentos del panel de estadísticas, agrupados por lo que se puede filtrar' })
  panel(): Promise<PanelEstadisticas> {
    return this.servicio.panel();
  }
}
