import {
  BadRequestException, ConflictException, Injectable, NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Exposicion } from '../expositores/entidades/exposicion.entidad';
import { EstadoPregunta, Pregunta } from './entidades/pregunta.entidad';
import { Estrella } from './entidades/estrella.entidad';
import { CrearPreguntaDto } from './dto/crear-pregunta.dto';
import { UsuarioAutenticado } from '../../common/decoradores/usuario-actual.decorador';
import { Accion } from '../../common/enums/accion.enum';
import { asegurarSobreActividad, puedeSobreActividad } from '../../common/rbac/alcance';
import { puedeVerPrivadas } from '../../common/rbac/privadas';

/**
 * Preguntas que puede enviar cada persona (cada navegador) a una misma
 * exposición. Lo repite `MAXIMO_PREGUNTAS_POR_PERSONA` en
 * `core/modelos/vivo.modelo.ts` del frontend: si cambia uno, cambia el otro.
 */
export const MAXIMO_PREGUNTAS_POR_PERSONA = 3;

export const MENSAJE_SALA_CERRADA = 'La sala en vivo de esta exposición está cerrada';

/** Lo que ve el público, y quien modera, de la sala en vivo de una exposición. */
export interface EstadoSala {
  exposicionId: number;
  salaAbierta: boolean;
  estrellas: number;
  /** Si este navegador ya dio su estrella. */
  miEstrella: boolean;
  /** Cuántas preguntas le quedan a este navegador en esta exposición. */
  preguntasRestantes: number;
  /** En orden cronológico. Las ocultas, solo para quien modera. */
  preguntas: Pick<Pregunta, 'id' | 'texto' | 'nombre' | 'estado' | 'fechaCreado'>[];
}

export interface RecuentoEstrellas {
  estrellas: number;
  miEstrella: boolean;
}

/** Lo que el público puede ver de una pregunta: todas menos las ocultas. */
const ESTADOS_PUBLICOS: EstadoPregunta[] = ['visible', 'respondida'];

/**
 * La sala en vivo de cada exposición: mientras está abierta, el público envía
 * preguntas y da su estrella desde la página de la exposición, sin cuenta.
 *
 * Quien la abre, la cierra y modera sus preguntas es la fila «Abrir o cerrar
 * la sala en vivo y moderar las preguntas» de la Tabla RBAC v13: la persona
 * asignada sobre la suya, el organizador sobre las de su edición y el
 * administrador sobre todas. Participar es público, como postular.
 */
@Injectable()
export class VivoService {
  constructor(
    @InjectRepository(Exposicion)
    private readonly exposiciones: Repository<Exposicion>,
    @InjectRepository(Pregunta)
    private readonly preguntas: Repository<Pregunta>,
    @InjectRepository(Estrella)
    private readonly estrellas: Repository<Estrella>,
  ) {}

  async ver(id: number, usuario: UsuarioAutenticado | undefined, dispositivo: string | null): Promise<EstadoSala> {
    const sala = await this.localizar(id, usuario);
    const modera = puedeSobreActividad(usuario, Accion.EXPOSITOR_VIVO_GESTIONAR, sala.fkWorkshop, sala.fkExpositor);

    const [preguntas, estrellas, miEstrella, propias] = await Promise.all([
      this.preguntas.find({
        select: { id: true, texto: true, nombre: true, estado: true, fechaCreado: true },
        where: { fkExposicion: id, ...(modera ? {} : { estado: In(ESTADOS_PUBLICOS) }) },
        order: { fechaCreado: 'ASC', id: 'ASC' },
      }),
      this.estrellas.countBy({ fkExposicion: id }),
      dispositivo ? this.estrellas.existsBy({ fkExposicion: id, dispositivo }) : false,
      dispositivo ? this.preguntas.countBy({ fkExposicion: id, dispositivo }) : 0,
    ]);

    return {
      exposicionId: id,
      salaAbierta: sala.salaAbierta,
      estrellas,
      miEstrella,
      preguntasRestantes: Math.max(0, MAXIMO_PREGUNTAS_POR_PERSONA - propias),
      preguntas,
    };
  }

  /**
   * Guarda una pregunta del público. Cuenta las de este navegador con la fila
   * de la exposición bloqueada, como el cupo de un taller: varias enviadas a la
   * vez no pasan juntas el tope. Cerrar la sala también espera al bloqueo, así
   * que una pregunta no entra en una sala que ya se cerró.
   */
  async preguntar(
    id: number,
    datos: CrearPreguntaDto,
    usuario: UsuarioAutenticado | undefined,
    dispositivo: string,
  ): Promise<EstadoSala['preguntas'][number]> {
    await this.localizar(id, usuario);

    return this.exposiciones.manager.transaction(async (manager) => {
      const exposicion = await manager.findOne(Exposicion, {
        select: { id: true, salaAbierta: true },
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!exposicion) throw new NotFoundException(`No existe la exposición ${id}`);
      if (!exposicion.salaAbierta) throw new BadRequestException(MENSAJE_SALA_CERRADA);

      const propias = await manager.countBy(Pregunta, { fkExposicion: id, dispositivo });
      if (propias >= MAXIMO_PREGUNTAS_POR_PERSONA) {
        throw new ConflictException(
          `Ya enviaste ${MAXIMO_PREGUNTAS_POR_PERSONA} preguntas a esta exposición, el máximo por persona.`,
        );
      }

      const { id: nueva } = await manager.save(manager.create(Pregunta, {
        texto: datos.texto,
        nombre: datos.nombre ?? null,
        dispositivo,
        fkExposicion: id,
      }));
      // Sin la huella del navegador, que no sale de la API.
      return manager.findOneOrFail(Pregunta, {
        select: { id: true, texto: true, nombre: true, estado: true, fechaCreado: true },
        where: { id: nueva },
      });
    });
  }

  /** La estrella de este navegador. Darla dos veces no suma dos: la segunda no cambia nada. */
  async darEstrella(id: number, usuario: UsuarioAutenticado | undefined, dispositivo: string): Promise<RecuentoEstrellas> {
    await this.asegurarAbierta(id, usuario);
    await this.estrellas
      .createQueryBuilder()
      .insert()
      .into(Estrella)
      .values({ fkExposicion: id, dispositivo })
      .orIgnore()
      .execute();
    return this.recuento(id, dispositivo);
  }

  /** Quitarla, solo mientras la sala sigue abierta: al cerrarla, el recuento queda fijo. */
  async quitarEstrella(id: number, usuario: UsuarioAutenticado | undefined, dispositivo: string): Promise<RecuentoEstrellas> {
    await this.asegurarAbierta(id, usuario);
    await this.estrellas.delete({ fkExposicion: id, dispositivo });
    return this.recuento(id, dispositivo);
  }

  async fijarSala(
    id: number,
    abierta: boolean,
    usuario: UsuarioAutenticado,
  ): Promise<Pick<Exposicion, 'id' | 'salaAbierta'>> {
    const exposicion = await this.exposiciones.findOne({
      select: { id: true, fkWorkshop: true, fkExpositor: true },
      where: { id },
    });
    if (!exposicion) throw new NotFoundException(`No existe la exposición ${id}`);
    asegurarSobreActividad(
      usuario,
      Accion.EXPOSITOR_VIVO_GESTIONAR,
      exposicion.fkWorkshop,
      exposicion.fkExpositor,
      'la sala en vivo de esta exposición',
    );

    // Con la fila bloqueada, como al preguntar: una pregunta a medio guardar
    // termina antes de que la sala quede cerrada.
    await this.exposiciones.manager.transaction(async (manager) => {
      await manager.findOne(Exposicion, { select: { id: true }, where: { id }, lock: { mode: 'pessimistic_write' } });
      await manager.update(Exposicion, id, { salaAbierta: abierta });
    });
    return { id, salaAbierta: abierta };
  }

  /** Mostrar, ocultar o marcar como respondida. También con la sala cerrada. */
  async moderar(
    id: number,
    estado: EstadoPregunta,
    usuario: UsuarioAutenticado,
  ): Promise<EstadoSala['preguntas'][number]> {
    const pregunta = await this.preguntas.findOne({
      select: {
        id: true, texto: true, nombre: true, estado: true, fechaCreado: true,
        exposicion: { id: true, fkWorkshop: true, fkExpositor: true },
      },
      relations: { exposicion: true },
      where: { id },
    });
    if (!pregunta) throw new NotFoundException(`No existe la pregunta ${id}`);
    asegurarSobreActividad(
      usuario,
      Accion.EXPOSITOR_VIVO_GESTIONAR,
      pregunta.exposicion.fkWorkshop,
      pregunta.exposicion.fkExpositor,
      'las preguntas de esta exposición',
    );

    await this.preguntas.update(id, { estado });
    const { exposicion: _exposicion, ...datos } = pregunta;
    return { ...datos, estado };
  }

  /**
   * La exposición, si quien pregunta puede verla: las de una edición privada
   * no existen para el público (404), salvo para quien ve las privadas y para
   * la persona asignada, como en el resto de la plataforma.
   */
  private async localizar(
    id: number,
    usuario: UsuarioAutenticado | undefined,
  ): Promise<Pick<Exposicion, 'id' | 'fkWorkshop' | 'fkExpositor' | 'salaAbierta'>> {
    const exposicion = await this.exposiciones.findOne({
      select: {
        id: true, fkWorkshop: true, fkExpositor: true, salaAbierta: true,
        workshop: { id: true, estado: true },
      },
      relations: { workshop: true },
      where: { id },
    });
    const visible = !!exposicion && (
      exposicion.workshop.estado ||
      puedeVerPrivadas(usuario) ||
      (!!usuario && exposicion.fkExpositor === usuario.id)
    );
    if (!visible) throw new NotFoundException(`No existe la exposición ${id}`);
    return exposicion;
  }

  private async asegurarAbierta(id: number, usuario: UsuarioAutenticado | undefined): Promise<void> {
    const sala = await this.localizar(id, usuario);
    if (!sala.salaAbierta) throw new BadRequestException(MENSAJE_SALA_CERRADA);
  }

  private async recuento(id: number, dispositivo: string): Promise<RecuentoEstrellas> {
    const [estrellas, miEstrella] = await Promise.all([
      this.estrellas.countBy({ fkExposicion: id }),
      this.estrellas.existsBy({ fkExposicion: id, dispositivo }),
    ]);
    return { estrellas, miEstrella };
  }
}
