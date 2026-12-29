/**
 * Formato mínimo de un correo: algo, una arroba y un dominio con punto y una
 * terminación de al menos dos letras.
 *
 * El validador `email` de Angular da por bueno `ana@uach`, al que no se puede
 * entregar nada, y la API (`@IsEmail`) rechaza también `ana@uach.c`: esto caza
 * los dos descuidos antes de enviar. Lo usan todos los formularios y campos de
 * la plataforma que piden un correo, para que acepten exactamente lo mismo.
 */
// Sin puntos seguidos, ni al principio o al final de cada parte: la API los
// rechaza («ana@uach..cl», «.ana@uach.cl»), y antes llegaban a enviarse.
export const PATRON_CORREO = '[^@\\s.]+(\\.[^@\\s.]+)*@([^@\\s.]+\\.)+[^@\\s.]{2,}';

/**
 * Mínimo de caracteres sin contar los espacios de los extremos, que la API
 * quita antes de medir. Vacío pasa: si el campo es obligatorio, lo dice
 * `Validators.required`.
 */
export function minimoRecortado(minimo: number) {
  return (control: { value: string | null }): { minlength: true } | null => {
    const texto = (control.value ?? '').trim();
    return texto && texto.length < minimo ? { minlength: true } : null;
  };
}

export const MAXIMO_CORREO = 50;

/**
 * Caracteres de un teléfono: los `@Length(6, 15)` que repiten los DTO de
 * talleres, exposiciones, usuarios y postulaciones. Si cambian allí, cambian aquí.
 */
export const LARGO_FONO = { minimo: 6, maximo: 15 } as const;

export const LARGO_NOMBRE_APELLIDO = { minimo: 3, maximo: 35 } as const;

const CORREO_COMPLETO = new RegExp(`^${PATRON_CORREO}$`);

/**
 * Por qué no sirve el correo de contacto de un taller o una exposición, o
 * `null` si sirve. Vacío vale: el contacto es opcional y se verá «No
 * especificado». Lo usan el resaltado del campo y el guardado centralizado,
 * que no deja guardar mientras quede alguno así: la API lo rechazaría.
 */
export function errorCorreo(valor: string | null | undefined): string | null {
  if (!valor) return null;
  if (valor.length > MAXIMO_CORREO) return `El correo admite como mucho ${MAXIMO_CORREO} caracteres`;
  return CORREO_COMPLETO.test(valor) ? null : 'Escribe un correo válido, como nombre@dominio.cl';
}

/** Igual, para el teléfono o WhatsApp de contacto. */
export function errorFono(valor: string | null | undefined): string | null {
  if (!valor) return null;
  if (valor.length > LARGO_FONO.maximo) return `El teléfono admite como mucho ${LARGO_FONO.maximo} caracteres`;
  return valor.length < LARGO_FONO.minimo
    ? `El teléfono necesita al menos ${LARGO_FONO.minimo} caracteres`
    : null;
}
