import {
  BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, ILike, In, Not, Repository } from 'typeorm';
import { Usuario } from './entidades/usuario.entidad';
import { Workshop } from '../workshops/entidades/workshop.entidad';
import { Taller } from '../talleres/entidades/taller.entidad';
import { Exposicion } from '../expositores/entidades/exposicion.entidad';
import { CrearUsuarioDto } from './dto/crear-usuario.dto';
import { ActualizarUsuarioDto } from './dto/actualizar-usuario.dto';
import { correoIgual } from './correo';
import { PaginacionDto, ResultadoPaginado } from '../../common/dto/paginacion.dto';
import { Rol } from '../../common/enums/rol.enum';
import { Accion, rolPuede } from '../../common/enums/accion.enum';
import { UsuarioAutenticado } from '../../common/decoradores/usuario-actual.decorador';
import { Auth0Gestion } from '../auth/auth0-gestion.service';

/** Un usuario recién creado incluye el enlace para establecer su contraseña. */
export type UsuarioCreado = Usuario & { enlaceContrasena?: string };

export const MAXIMO_ORGANIZADORES = 4;

@Injectable()
export class UsuariosService {
  private readonly registro = new Logger(UsuariosService.name);

  constructor(
    @InjectRepository(Usuario)
    private readonly repositorio: Repository<Usuario>,
    private readonly auth0: Auth0Gestion,
  ) {}

  async listar(consulta: PaginacionDto): Promise<ResultadoPaginado<Usuario>> {
    const { pagina, limite, buscar } = consulta;
    const donde = buscar
      ? [
          { nombreApellido: ILike(`%${buscar}%`) },
          { correo: ILike(`%${buscar}%`) },
        ]
      : {};

    const [elementos, total] = await this.repositorio.findAndCount({
      where: donde,
      // El equipo de la organización previa de cada colaborador, con su nombre, para la tabla.
      relations: { equipo: true },
      skip: (pagina - 1) * limite,
      take: limite,
      order: { id: 'ASC' },
    });

    return {
      elementos,
      total,
      pagina,
      limite,
      totalPaginas: Math.max(1, Math.ceil(total / limite)),
    };
  }

  async obtener(id: number): Promise<Usuario> {
    const usuario = await this.repositorio.findOne({ where: { id } });
    if (!usuario) throw new NotFoundException(`No existe el usuario ${id}`);
    return usuario;
  }

  /**
   * Da de alta a una persona: crea su cuenta en Auth0, la enlaza con la fila
   * local y devuelve el enlace para que establezca su contraseña.
   *
   * Este es el único camino para entrar en la plataforma, porque el registro
   * público está cerrado. Si Auth0 no está configurado, la fila se crea igual
   * pero esa persona no podrá iniciar sesión hasta que se enlace.
   */
  async crear(datos: CrearUsuarioDto): Promise<UsuarioCreado> {
    const duplicado = await this.repositorio.findOne({ where: { correo: correoIgual(datos.correo) } });
    if (duplicado) {
      throw new ConflictException(`Ya hay un usuario con el correo ${datos.correo}`);
    }

    // La edición vinculada delimita al organizador y dice a qué talleres o
    // exposiciones se puede asignar a un tallerista o un expositor. El
    // administrador alcanza a todas: en él sería un dato sin significado (y la
    // base de datos lo rechaza).
    const fkWorkshop = datos.rol === Rol.ADMINISTRADOR ? null : (datos.fkWorkshop ?? null);
    datos.fkWorkshop = fkWorkshop;
    this.asegurarEdicionDeColaborador(datos.rol, fkWorkshop);
    await this.asegurarEdicionVinculada(this.repositorio.manager, fkWorkshop, datos.rol);

    let auth0Id: string | null = null;
    let enlaceContrasena: string | undefined;

    if (this.auth0.configurado) {
      auth0Id = await this.auth0.crearOEnlazar(datos.correo, datos.nombreApellido);
      enlaceContrasena = await this.auth0.enlaceParaContrasena(auth0Id);
    } else {
      this.registro.warn(
        'Auth0 no está configurado: el usuario queda solo en la base de datos y todavía no podrá iniciar sesión.',
      );
    }

    const usuario = await this.repositorio.manager.transaction(async (manager) => {
      await this.asegurarEdicionVinculada(manager, fkWorkshop, datos.rol, undefined, true);
      return manager.save(manager.create(Usuario, { ...datos, auth0Id }));
    });

    return { ...usuario, enlaceContrasena };
  }

  async actualizar(
    id: number,
    datos: ActualizarUsuarioDto,
    solicitante: UsuarioAutenticado,
  ): Promise<Usuario> {
    const usuario = await this.obtener(id);
    this.asegurarCampos(datos, solicitante);
    this.asegurarQueNoSeQuitaElAcceso(usuario, solicitante, datos);
    const antes = { estado: usuario.estado, nombreApellido: usuario.nombreApellido };

    const rol = datos.rol ?? usuario.rol;

    // El administrador no tiene edición vinculada: pasar a serlo la suelta. En
    // los demás roles se conserva al cambiar de uno a otro.
    const fkWorkshop =
      rol === Rol.ADMINISTRADOR ? null : (datos.fkWorkshop !== undefined ? datos.fkWorkshop : usuario.fkWorkshop);

    // Un colaborador en un equipo no cambia de rol ni de edición: su equipo
    // quedaría en manos de alguien que ya no es colaborador o que es de otra
    // edición. Como con las actividades asignadas, antes se le saca del equipo.
    if (usuario.fkEquipo !== null && (rol !== usuario.rol || fkWorkshop !== usuario.fkWorkshop)) {
      throw new ConflictException(
        `${usuario.nombreApellido} forma parte de un equipo de la organización: ` +
          `sácalo del equipo antes de cambiarle ${rol !== usuario.rol ? 'el rol' : 'la edición'}.`,
      );
    }
    // El tope y la edición del colaborador se miran solo si cambia el vínculo:
    // con uno que ya estaba, cambiar el nombre de la persona no debe fallar. A
    // un colaborador cuya edición se borró hay que poder desactivarlo o
    // renombrarlo sin vincularle otra.
    const cambiaVinculo = fkWorkshop !== usuario.fkWorkshop || rol !== usuario.rol;
    if (cambiaVinculo) this.asegurarEdicionDeColaborador(rol, fkWorkshop);

    if (rol !== usuario.rol) await this.asegurarSinActividades(usuario, 'el rol');
    if (fkWorkshop !== usuario.fkWorkshop) await this.asegurarSinActividades(usuario, 'la edición');

    Object.assign(usuario, datos, { fkWorkshop });
    const guardado = await this.repositorio.manager.transaction(async (manager) => {
      if (cambiaVinculo) await this.asegurarEdicionVinculada(manager, fkWorkshop, rol, usuario.id, true);
      return manager.save(usuario);
    });

    // Desactivar aquí ya basta para cerrar el acceso, porque el guard rechaza
    // a las cuentas desactivadas: bloquear en Auth0 es un refuerzo.
    if (guardado.estado !== antes.estado) {
      await this.reflejarEnAuth0(guardado, 'el cambio de estado', (auth0Id) =>
        this.auth0.bloquear(auth0Id, !guardado.estado),
      );
    }
    // La plataforma enseña el nombre de la base de datos, no el de Auth0: este
    // solo se ve en su panel y en sus correos, y se mantiene igual por coherencia.
    if (guardado.nombreApellido !== antes.nombreApellido) {
      await this.reflejarEnAuth0(guardado, 'el cambio de nombre', (auth0Id) =>
        this.auth0.actualizarNombre(auth0Id, guardado.nombreApellido),
      );
    }

    // Con su equipo, como en el listado: la tabla lo enseña.
    return this.repositorio.findOneOrFail({ where: { id }, relations: { equipo: true } });
  }

  /**
   * Un colaborador tiene siempre una edición vinculada: es la de la
   * organización a la que pertenece, y sin ella no se le puede poner en
   * ningún equipo. Si su edición se borra, queda sin ella hasta que se le
   * vincule otra; mientras tanto se le puede cambiar todo lo demás.
   */
  private asegurarEdicionDeColaborador(rol: Rol, fkWorkshop: number | null): void {
    if (rol === Rol.COLABORADOR && fkWorkshop === null) {
      throw new BadRequestException(
        'Un colaborador necesita una edición vinculada: es la de la organización en la que trabaja.',
      );
    }
  }

  /**
   * Lleva a Auth0 un cambio que ya quedó guardado aquí, si la cuenta está
   * enlazada y Auth0 configurado. Si falla, se avisa en el registro pero no se
   * deshace el cambio local: la plataforma no depende de Auth0 para ninguno de
   * los dos.
   */
  private async reflejarEnAuth0(
    usuario: Usuario,
    que: string,
    accion: (auth0Id: string) => Promise<void>,
  ): Promise<void> {
    if (!usuario.auth0Id || !this.auth0.configurado) return;
    try {
      await accion(usuario.auth0Id);
    } catch (error) {
      this.registro.warn(
        `No se pudo reflejar ${que} en Auth0 del usuario ${usuario.id}: ${(error as Error).message}`,
      );
    }
  }

  /**
   * Borra las filas locales. La cuenta de Auth0 sobrevive —la aplicación M2M
   * no tiene permiso para borrar—, pero queda inservible: sin fila, el backend
   * responde 403 a cualquier petición suya.
   *
   * Quien tiene talleres o exposiciones a su nombre no se borra: se desactiva.
   * La base de datos ya lo impide con `RESTRICT`, pero su error no dice quién
   * ni qué hacer, así que se comprueba antes. Es todo o nada: si alguien de la
   * selección no se puede borrar, no se borra nadie, para que el administrador
   * no tenga que adivinar qué filas se fueron.
   *
   * La propia cuenta tampoco se borra, por lo mismo que no se cambia el propio
   * rol (`asegurarQueNoSeQuitaElAcceso`): la plataforma podría quedarse sin
   * administrador.
   */
  async eliminar(ids: number[], solicitante: UsuarioAutenticado): Promise<{ eliminados: number }> {
    if (!ids?.length) return { eliminados: 0 };

    // `Number`: los ids llegan del cuerpo sin convertir, y «1» también es el 1.
    if (ids.some((id) => Number(id) === solicitante.id)) {
      throw new ForbiddenException(
        'Tu propia cuenta está en la selección y no puedes borrarla: quítala y vuelve a intentarlo. No se ha borrado a nadie.',
      );
    }

    const conActividades = await this.repositorio
      .createQueryBuilder('u')
      .select(['u.id', 'u.nombreApellido'])
      .where('u.id IN (:...ids)', { ids })
      .andWhere(
        '(EXISTS (SELECT 1 FROM talleres t WHERE t.fk_tallerista = u.id)' +
          ' OR EXISTS (SELECT 1 FROM exposiciones e WHERE e.fk_expositor = u.id))',
      )
      .getMany();

    if (conActividades.length) {
      const nombres = conActividades.map((u) => u.nombreApellido).join(', ');
      throw new ConflictException(
        conActividades.length === 1
          ? `No se puede borrar a ${nombres}: tiene talleres o exposiciones asignados. Quita la asignación o desactiva su cuenta.`
          : `No se puede borrar a ${nombres}: tienen talleres o exposiciones asignados. Quita las asignaciones o desactiva sus cuentas.`,
      );
    }

    const resultado = await this.repositorio.delete({ id: In(ids) });
    return { eliminados: resultado.affected ?? 0 };
  }

  /**
   * «Modificar rol o información» y «Activar o Desactivar un usuario» son dos
   * filas de la Tabla RBAC v13: hoy las dos son del administrador, pero cada
   * campo exige la suya por si dejan de coincidir.
   */
  private asegurarCampos(datos: ActualizarUsuarioDto, solicitante: UsuarioAutenticado): void {
    const { estado, ...informacion } = datos;
    if (estado !== undefined && !rolPuede(solicitante.rol, Accion.USUARIOS_ACTIVAR)) {
      throw new ForbiddenException('No tienes permiso para activar o desactivar cuentas');
    }
    if (Object.keys(informacion).length && !rolPuede(solicitante.rol, Accion.USUARIOS_MODIFICAR)) {
      throw new ForbiddenException('No tienes permiso para modificar el rol o los datos de las cuentas');
    }
  }

  /**
   * Quien tiene talleres o exposiciones asignados no cambia de rol ni de
   * edición vinculada: su asignación apuntaría a una cuenta que ya no es de
   * tallerista o de expositor, o que ya no es de esa edición, y no aparecería
   * en su selector. Como al borrar, primero hay que quitar la asignación.
   */
  private async asegurarSinActividades(usuario: Usuario, que: 'el rol' | 'la edición'): Promise<void> {
    const [talleres, exposiciones] = await Promise.all([
      this.repositorio.manager.count(Taller, { where: { fkTallerista: usuario.id } }),
      this.repositorio.manager.count(Exposicion, { where: { fkExpositor: usuario.id } }),
    ]);
    if (talleres || exposiciones) {
      throw new ConflictException(
        `${usuario.nombreApellido} tiene ${talleres ? 'talleres' : 'exposiciones'} asignados: ` +
          `quita la asignación antes de cambiarle ${que}.`,
      );
    }
  }

  /**
   * Nadie se cambia el rol ni desactiva su propia cuenta (y borrarla lo impide
   * `eliminar`).
   *
   * Las dos cosas son exclusivas del administrador: si pudiera hacérselas a sí
   * mismo, la plataforma podría quedarse sin ningún administrador activo, y
   * entonces nadie podría devolverle el acceso salvo tocando la base de datos a
   * mano. Hechas por otro administrador no hay ese riesgo: quien las hace sigue
   * siéndolo.
   */
  private asegurarQueNoSeQuitaElAcceso(
    usuario: Usuario,
    solicitante: UsuarioAutenticado,
    cambios: { rol?: Rol; estado?: boolean },
  ): void {
    if (usuario.id !== solicitante.id) return;

    if (cambios.rol !== undefined && cambios.rol !== usuario.rol) {
      throw new ForbiddenException('No puedes cambiar tu propio rol: pídeselo a otro administrador.');
    }
    if (cambios.estado === false) {
      throw new ForbiddenException('No puedes desactivar tu propia cuenta.');
    }
  }

  /**
   * Comprueba que la edición existe y, si se vincula a un organizador, que le
   * cabe otro antes de vincularla.
   *
   * La clave foránea ya impediría lo primero, pero su error no dice qué pasó.
   * Lo segundo es `MAXIMO_ORGANIZADORES`, el mismo en toda edición: solo
   * cuenta organizadores, porque talleristas y expositores
   * vinculados no la gestionan. `null` es válido: desvincula.
   */
  private async asegurarEdicionVinculada(
    manager: EntityManager,
    fkWorkshop: number | null | undefined,
    rol: Rol,
    excepto?: number,
    bloquear = false,
  ): Promise<void> {
    if (fkWorkshop === undefined || fkWorkshop === null) return;

    const edicion = await manager.findOne(Workshop, {
      where: { id: fkWorkshop },
      select: { id: true, titulo: true },
      ...(bloquear ? { lock: { mode: 'pessimistic_write' as const } } : {}),
    });
    if (!edicion) throw new BadRequestException(`No existe la edición ${fkWorkshop}`);
    if (rol !== Rol.ORGANIZADOR) return;

    const vinculados = await manager.count(Usuario, {
      where: { fkWorkshop, rol: Rol.ORGANIZADOR, ...(excepto ? { id: Not(excepto) } : {}) },
    });
    if (vinculados >= MAXIMO_ORGANIZADORES) {
      throw new ConflictException(
        `«${edicion.titulo}» ya tiene ${vinculados} organizador(es), su máximo: ` +
          'desvincula a alguno antes de vincular a otra persona.',
      );
    }
  }
}
