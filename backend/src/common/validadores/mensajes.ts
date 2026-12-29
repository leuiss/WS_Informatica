import { ValidationArguments, ValidationOptions } from 'class-validator';

/**
 * Mensajes en español para los validadores de los DTO de gestión (talleres,
 * exposiciones, cronograma, ediciones, cuentas…). Sin ellos, class-validator
 * responde en inglés con el nombre técnico del campo («nomTalleristas must be
 * longer than or equal to 2 characters»).
 *
 * Cada uno nombra el campo como lo lee quien usa la plataforma («El título del
 * taller») y toma los límites del propio decorador, así que las cifras no se
 * repiten aquí: `@Length(4, 60, mensaje.largo('El título'))` dice «entre 4 y 60».
 *
 * Los formularios públicos (inscripciones, postulaciones, sala en vivo) llevan
 * sus mensajes escritos a mano, porque se enseñan tal cual a quien los llena.
 */
function con(texto: (args: ValidationArguments) => string, extra?: ValidationOptions): ValidationOptions {
  return { ...extra, message: texto };
}

export const mensaje = {
  /** `@IsString` */
  texto: (campo: string, extra?: ValidationOptions) => con(() => `${campo} debe ser texto`, extra),

  /** `@Length(min, max)` */
  largo: (campo: string, extra?: ValidationOptions) =>
    con(({ constraints: [min, max] }) => `${campo} debe tener entre ${min} y ${max} caracteres`, extra),

  /** `@MaxLength(max)` */
  maximo: (campo: string, extra?: ValidationOptions) =>
    con(({ constraints: [max] }) => `${campo} admite como mucho ${max} caracteres`, extra),

  /** `@IsInt` */
  entero: (campo: string) => con(() => `${campo} debe ser un número entero`),

  /** `@Min(n)` */
  minimo: (campo: string) => con(({ constraints: [min] }) => `${campo} no puede ser menor que ${min}`),

  /** `@Max(n)` */
  tope: (campo: string) => con(({ constraints: [max] }) => `${campo} no puede ser mayor que ${max}`),

  /** `@IsEmail` */
  correo: (campo: string) => con(() => `${campo} debe ser un correo válido, como nombre@dominio.cl`),

  /** `@IsBoolean` / `@EsBooleano` */
  siNo: (campo: string) => con(() => `${campo} debe ser verdadero o falso (true o false)`),

  /** `@IsIn(valores)` */
  opcion: (campo: string) =>
    con(({ constraints: [valores] }) => `${campo} debe ser uno de estos valores: ${(valores as unknown[]).join(', ')}`),

  /** `@IsEnum(enum)`: sus valores admitidos van en la segunda restricción. */
  opcionDeEnum: (campo: string) =>
    con(({ constraints: [, valores] }) => `${campo} debe ser uno de estos valores: ${(valores as unknown[]).join(', ')}`),

  /** `@IsArray` */
  lista: (campo: string) => con(() => `${campo} debe ser una lista`),

  /** `@ArrayMaxSize(n)` */
  maximoDeElementos: (campo: string) =>
    con(({ constraints: [max] }) => `${campo} admite como mucho ${max} elementos`),
};
