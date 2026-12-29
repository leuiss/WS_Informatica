import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ContenidoService } from './contenido.service';
import { Publico } from '../../common/decoradores/publico.decorador';
import { RequierePermiso } from '../../common/decoradores/roles.decorador';
import { Accion } from '../../common/enums/accion.enum';
import { UsuarioActual } from '../../common/decoradores/usuario-actual.decorador';
import type { UsuarioAutenticado } from '../../common/decoradores/usuario-actual.decorador';

@ApiTags('Contenido editable')
@Controller('contenido')
export class ContenidoController {
  constructor(private readonly servicio: ContenidoService) {}

  @Publico()
  @Get()
  @ApiOperation({ summary: 'Textos de la página pública' })
  listar() {
    return this.servicio.listar();
  }

  // Dos filas de la tabla comparten la ruta: «Modificar elementos de la
  // página» y «Modificar la información y logos» del header y footer. Qué
  // exige cada clave lo decide el servicio.
  @Put()
  @RequierePermiso(Accion.PAGINA_PRINCIPAL_MODIFICAR, Accion.ENCABEZADO_PIE_MODIFICAR)
  @ApiOperation({
    summary: 'Guarda todos los cambios de contenido en un solo envío (null = volver al de fábrica)',
  })
  guardar(
    @Body() cambios: Record<string, string | null>,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ) {
    return this.servicio.guardarLote(cambios, usuario);
  }
}
