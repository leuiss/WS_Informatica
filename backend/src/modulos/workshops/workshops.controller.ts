import {
  Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { WorkshopsService } from './workshops.service';
import { CrearWorkshopDto } from './dto/crear-workshop.dto';
import { ActualizarWorkshopDto } from './dto/actualizar-workshop.dto';
import { InscribirseWorkshopDto } from './dto/inscribirse-workshop.dto';
import { PublicarWorkshopDto } from './dto/publicar-workshop.dto';
import { OrdenarWorkshopsDto } from './dto/ordenar-workshops.dto';
import { Publico } from '../../common/decoradores/publico.decorador';
import { RequierePermiso } from '../../common/decoradores/roles.decorador';
import { FormularioPublico } from '../../common/decoradores/limites.decorador';
import { LIMITES_PETICIONES } from '../../common/limites-peticiones';
import { Accion } from '../../common/enums/accion.enum';
import { UsuarioActual } from '../../common/decoradores/usuario-actual.decorador';
import type { UsuarioAutenticado } from '../../common/decoradores/usuario-actual.decorador';

@ApiTags('Workshops')
@Controller('workshops')
export class WorkshopsController {
  constructor(private readonly servicio: WorkshopsService) {}

  @Publico()
  @Get()
  @ApiOperation({ summary: 'Ediciones publicadas' })
  listarPublicas() {
    return this.servicio.listarPublicas();
  }

  // Fila «Ver las ediciones privadas/ocultas» de la Tabla RBAC v13: el
  // organizador las ve todas, aunque solo pueda modificar la suya.
  @Get('todas')
  @RequierePermiso(Accion.INSTANCIA_VER_OCULTAS)
  @ApiOperation({ summary: 'Todas las ediciones, también las privadas' })
  listarTodas() {
    return this.servicio.listarTodas();
  }

  // Antes de `:slug`, que si no la tomaría por el nombre de una edición. Fila
  // «Ver todas las inscripciones ingresadas» del módulo Inscripciones:
  // organizador y administrador, de todas las ediciones.
  @Get('inscripciones')
  @ApiBearerAuth()
  @RequierePermiso(Accion.INSCRIPCIONES_VER)
  @ApiOperation({ summary: 'Todas las ediciones con sus inscripciones' })
  listarInscripciones() {
    return this.servicio.listarInscripciones();
  }

  @Delete('inscripciones/:id')
  @ApiBearerAuth()
  @RequierePermiso(Accion.INSCRIPCIONES_ELIMINAR)
  @ApiOperation({ summary: 'Elimina una inscripción a una edición (solo el administrador)' })
  eliminarInscripcion(@Param('id', ParseIntPipe) id: number) {
    return this.servicio.eliminarInscripcion(id);
  }

  @Publico()
  @Get(':slug')
  @ApiOperation({ summary: 'Detalle de una edición por slug (las privadas, solo con permiso)' })
  porSlug(@Param('slug') slug: string, @UsuarioActual() usuario?: UsuarioAutenticado) {
    return this.servicio.obtenerPorSlug(slug, usuario);
  }

  @Post()
  @RequierePermiso(Accion.INSTANCIA_CREAR)
  @ApiOperation({ summary: 'Crea una nueva instancia de workshop (nace en privado)' })
  crear(@Body() datos: CrearWorkshopDto) {
    return this.servicio.crear(datos);
  }

  @Patch('orden')
  @RequierePermiso(Accion.INSTANCIA_ORDENAR)
  @ApiOperation({ summary: 'Cambia el orden de todas las ediciones (solo el administrador)' })
  ordenar(@Body() { ids }: OrdenarWorkshopsDto) {
    return this.servicio.ordenar(ids);
  }

  // Tres filas de la tabla viajan por esta ruta: el contenido, abrir o cerrar
  // las inscripciones y abrir o cerrar las postulaciones. El servicio exige la
  // de cada campo enviado, con su alcance («sólo de su workshop vinculado»).
  @Patch(':id')
  @RequierePermiso(
    Accion.INSTANCIA_MODIFICAR, Accion.INSTANCIA_INSCRIPCIONES, Accion.INSTANCIA_POSTULACIONES,
  )
  actualizar(
    @Param('id', ParseIntPipe) id: number,
    @Body() datos: ActualizarWorkshopDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ) {
    return this.servicio.actualizar(id, datos, usuario);
  }

  // «Inscribirse a un workshop» es «Sí» en todas las columnas de la tabla: no
  // hace falta cuenta. Con sesión, quien ve las ediciones privadas también
  // puede inscribirse en ellas.
  @Publico()
  @Post(':id/inscripcion')
  @FormularioPublico(LIMITES_PETICIONES.inscripcion)
  @ApiOperation({ summary: 'Inscribe a una persona en la edición (formulario de inscripción)' })
  inscribir(
    @Param('id', ParseIntPipe) id: number,
    @Body() datos: InscribirseWorkshopDto,
    @UsuarioActual() usuario?: UsuarioAutenticado,
  ) {
    return this.servicio.inscribir(id, datos, usuario);
  }

  @Patch(':id/publicacion')
  @RequierePermiso(Accion.INSTANCIA_PUBLICAR)
  @ApiOperation({ summary: 'Hace pública u oculta la edición' })
  fijarPublicacion(
    @Param('id', ParseIntPipe) id: number,
    @Body() { estado }: PublicarWorkshopDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ) {
    return this.servicio.fijarPublicacion(id, estado, usuario);
  }

  @Delete(':id')
  @RequierePermiso(Accion.INSTANCIA_ELIMINAR)
  eliminar(@Param('id', ParseIntPipe) id: number) {
    return this.servicio.eliminar(id);
  }
}
