import origenDatos from '../../config/origen-datos';
import { Usuario } from '../../modulos/usuarios/entidades/usuario.entidad';
import { Rol } from '../../common/enums/rol.enum';
import { LARGO_NOMBRE_APELLIDO, MAXIMO_CORREO } from '../../common/limites-contacto';

/**
 * Carga inicial: solo el administrador, y solo si todavía no hay nadie.
 *
 * Es lo único imprescindible: sin una primera cuenta nadie podría entrar a
 * dar de alta al resto, porque no hay registro público. Las ediciones, los
 * textos y los archivos se cargan desde la plataforma; la semilla ya no crea
 * datos de ejemplo que luego haya que borrar.
 *
 * Supone el esquema ya creado: la API aplica las migraciones al arrancar.
 *
 * Uso (PowerShell):  docker exec -e SEMILLA_CORREO="tu@correo.cl" -e SEMILLA_NOMBRE="Nombre Apellido" workshop-backend pnpm semilla
 */
async function ejecutar(): Promise<void> {
  const correo = (process.env.SEMILLA_CORREO ?? '').trim().toLowerCase();
  const nombreApellido = (process.env.SEMILLA_NOMBRE ?? '').trim();

  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(correo) || correo.length > MAXIMO_CORREO) {
    throw new Error(`SEMILLA_CORREO tiene que ser el correo del administrador (como mucho ${MAXIMO_CORREO} caracteres)`);
  }
  if (nombreApellido.length < LARGO_NOMBRE_APELLIDO.minimo || nombreApellido.length > LARGO_NOMBRE_APELLIDO.maximo) {
    throw new Error(
      `SEMILLA_NOMBRE tiene que ser su nombre y apellido (${LARGO_NOMBRE_APELLIDO.minimo}–${LARGO_NOMBRE_APELLIDO.maximo} caracteres)`,
    );
  }

  const fuente = await origenDatos.initialize();
  console.log('Conectado a la base de datos.');

  const usuarios = fuente.getRepository(Usuario);

  if ((await usuarios.count()) === 0) {
    await usuarios.save(usuarios.create({ nombreApellido, correo, rol: Rol.ADMINISTRADOR }));
    console.log(`Administrador creado: ${correo}.`);
  } else {
    console.log('Ya hay usuarios: no se crea ninguno.');
  }

  await fuente.destroy();
  console.log('Semilla completada.');
}

ejecutar().catch((error) => {
  console.error('Error ejecutando la semilla:', error instanceof Error ? error.message : error);
  process.exit(1);
});
