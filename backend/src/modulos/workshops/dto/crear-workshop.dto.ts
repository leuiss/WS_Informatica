import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotIn, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
import { EsFechaConAnio } from '../../../common/validadores/fecha';
import { EsRutaDeMedio } from '../../../common/validadores/medio';
import { mensaje } from '../../../common/validadores/mensajes';

/**
 * Un enlace de YouTube: `http(s)://`, el dominio (`youtube.com`, con `www.` o
 * `m.`, o el corto `youtu.be`) y algo detrás —un video, un directo, un canal—,
 * porque la portada de YouTube sola no lleva a ninguna transmisión.
 *
 * Lo repite `frontend/src/app/core/utilidades/youtube.ts`, que decide si el
 * botón se activa y si el modo edición deja guardar: al cambiar uno hay que
 * cambiar el otro.
 */
export const PATRON_YOUTUBE = /^https?:\/\/((www|m)\.)?(youtube\.com|youtu\.be)\/\S+$/i;

const PARAMETROS_DE_TIEMPO = ['t', 'start', 'time_continue'];

export function sinMarcaDeTiempo(enlace: string): string {
  let url: URL;
  try {
    url = new URL(enlace);
  } catch {
    return enlace;
  }
  const conParametro = PARAMETROS_DE_TIEMPO.filter((parametro) => url.searchParams.has(parametro));
  const conAncla = /^#t=/i.test(url.hash);
  if (!conParametro.length && !conAncla) return enlace;
  for (const parametro of conParametro) url.searchParams.delete(parametro);
  if (conAncla) url.hash = '';
  return url.toString();
}

export const PATRON_SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export const SLUGS_RESERVADOS = ['todas', 'inscripciones'];

export const MAXIMO_DESCRIPCION_EDICION = 2000;

export const MAXIMO_ENLACE_YOUTUBE = 100;

export const MAXIMO_TITULO_EDICION = 20;

export class CrearWorkshopDto {
  /** Los `@Length` de título y lugar los repite `MINIMOS_EDICION` / `MAXIMOS_EDICION` del frontend. */
  @ApiProperty({ example: 'Primavera 2027' })
  @IsString(mensaje.texto('El título de la edición'))
  @Length(4, MAXIMO_TITULO_EDICION, mensaje.largo('El título de la edición'))
  titulo: string;

  @ApiPropertyOptional({ description: 'Se genera desde el título si se omite. No cambia después' })
  @IsOptional() @IsString(mensaje.texto('La dirección')) @Length(4, 140, mensaje.largo('La dirección'))
  @Matches(PATRON_SLUG, { message: 'La dirección solo admite minúsculas, cifras y guiones entre palabras' })
  @IsNotIn(SLUGS_RESERVADOS, { message: 'Esa dirección la usa la API para otra cosa' })
  slug?: string;

  @ApiProperty({ example: '2027-11-16T15:30:00-03:00', description: 'Fecha del evento' })
  @EsFechaConAnio()
  fecha: string;

  @ApiPropertyOptional({ description: 'Si se omite, el campus habitual' })
  @IsOptional() @IsString(mensaje.texto('El lugar')) @Length(2, 70, mensaje.largo('El lugar'))
  lugar?: string;

  @ApiPropertyOptional({ maxLength: MAXIMO_DESCRIPCION_EDICION })
  @IsOptional() @IsString(mensaje.texto('La descripción de la edición'))
  @MaxLength(MAXIMO_DESCRIPCION_EDICION, mensaje.maximo('La descripción de la edición'))
  descripcion?: string;

  @ApiPropertyOptional({ nullable: true, description: 'Ruta de la portada (`/medios/…`); `null` la quita' })
  @EsRutaDeMedio()
  imagen?: string | null;

  /** `null` lo quita: el botón de la transmisión vuelve a quedar desactivado. */
  @ApiPropertyOptional({
    nullable: true,
    example: 'https://www.youtube.com/live/abc123',
    description: 'Enlace a la transmisión en vivo en YouTube',
  })
  @Transform(({ value }) => (typeof value === 'string' ? sinMarcaDeTiempo(value.trim()) : value))
  @IsOptional() @IsString(mensaje.texto('El enlace de la transmisión')) @MaxLength(MAXIMO_ENLACE_YOUTUBE, {
    message: `El enlace de la transmisión admite como mucho ${MAXIMO_ENLACE_YOUTUBE} caracteres`,
  })
  @Matches(PATRON_YOUTUBE, {
    message: 'El enlace de la transmisión debe ser de YouTube: https://www.youtube.com/… o https://youtu.be/…',
  })
  enlaceYtb?: string | null;
}
