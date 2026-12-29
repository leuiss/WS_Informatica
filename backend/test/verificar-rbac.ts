/**
 * Verificación de extremo a extremo de la API y de la Tabla RBAC v13.
 *
 *   docker compose exec workshop-backend pnpm verificar
 *
 * Sin Auth0 no se pueden probar las rutas protegidas desde el navegador. Esto
 * arranca la aplicación real (`AppModule`, con sus guards, pipes y filtros)
 * con `AuthService` sustituido: el «token» es el correo de una fila de
 * `usuarios`, y el rol y la edición vinculada se leen de la base de datos en
 * cada petición, como hace el real. Después recorre la matriz con cada rol y
 * los errores ya corregidos, y termina con «N/N comprobaciones correctas».
 *
 * No toca los datos de desarrollo: crea su propia base de datos
 * (`workshop_verificacion`), la borra al acabar, y guarda los archivos en
 * /tmp. Auth0 queda anulado también para las altas (`Auth0Gestion`): sin eso,
 * crear usuarios de prueba crearía cuentas reales en el tenant.
 *
 * Al cambiar un permiso o una regla, añade aquí su comprobación.
 */
import 'reflect-metadata';
import { ForbiddenException, INestApplication } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Client } from 'pg';
import { DataSource } from 'typeorm';
import { existsSync, readdirSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';

const BASE_DE_DATOS = 'workshop_verificacion';

// Antes de importar la aplicación: varios módulos leen el entorno al cargarse.
process.env.DB_NOMBRE = BASE_DE_DATOS;
process.env.ARCHIVOS_DIRECTORIO = '/tmp/workshop-verificacion';
for (const clave of ['AUTH0_DOMINIO', 'AUTH0_AUDIENCIA', 'AUTH0_M2M_CLIENTE_ID', 'AUTH0_M2M_CLIENTE_SECRETO', 'MODO_LOCAL']) {
  process.env[clave] = '';
}

interface Respuesta { estado: number; json: any; cabeceras: Headers }

const resultados: { nombre: string; ok: boolean; detalle: string }[] = [];
let base = '';
let visitantes = 0;

const CAPTCHA_VALIDO = 'humano';

function otroVisitante(): string {
  const n = visitantes++;
  return `198.18.${Math.floor(n / 250) % 250}.${(n % 250) + 1}`;
}

async function http(
  metodo: string,
  ruta: string,
  opciones: {
    token?: string; cuerpo?: unknown; formulario?: FormData; ip?: string; captcha?: string | null;
    /** El identificador del navegador de la sala en vivo (`x-dispositivo`). */
    dispositivo?: string;
  } = {},
): Promise<Respuesta> {
  const headers: Record<string, string> = { 'x-forwarded-for': opciones.ip ?? otroVisitante() };
  const captcha = opciones.captcha === undefined ? CAPTCHA_VALIDO : opciones.captcha;
  if (captcha !== null) headers['x-captcha'] = captcha;
  if (opciones.dispositivo !== undefined) headers['x-dispositivo'] = opciones.dispositivo;
  if (opciones.token) headers.authorization = `Bearer ${opciones.token}`;
  let body: any;
  if (opciones.formulario) body = opciones.formulario;
  else if (opciones.cuerpo !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(opciones.cuerpo);
  }
  const r = await fetch(base + ruta, { method: metodo, headers, body });
  const texto = await r.text();
  let json: any;
  try { json = JSON.parse(texto); } catch { json = texto; }
  return { estado: r.status, json, cabeceras: r.headers };
}

async function comprobar(
  nombre: string,
  esperado: number | number[],
  promesa: Promise<Respuesta>,
  extra?: (r: Respuesta) => boolean,
): Promise<Respuesta> {
  const r = await promesa;
  const lista = Array.isArray(esperado) ? esperado : [esperado];
  const ok = lista.includes(r.estado) && (!extra || extra(r));
  resultados.push({
    nombre,
    ok,
    detalle: `esperado ${lista.join('/')}${extra ? ' + condición' : ''}, obtenido ${r.estado}` +
      (ok ? '' : ` · ${typeof r.json === 'object' ? r.json?.error?.mensaje ?? '' : ''}`),
  });
  return r;
}

function afirmar(nombre: string, ok: boolean, detalle = ''): void {
  resultados.push({ nombre, ok, detalle });
}

/** Con `bytes`, el archivo pesa exactamente eso: para probar los límites de subida. */
function formulario(
  campos: Record<string, string>, nombre = 'doc.pdf', tipo = 'application/pdf', bytes?: number,
): FormData {
  const fd = new FormData();
  const contenido = bytes === undefined ? Buffer.from(`contenido de prueba ${nombre}`) : Buffer.alloc(Math.round(bytes), 1);
  fd.append('archivo', new Blob([contenido], { type: tipo }), nombre);
  for (const [clave, valor] of Object.entries(campos)) fd.append(clave, valor);
  return fd;
}

/** Lo que envía el formulario de inscripción a un taller, con ese correo y los cambios dados. */
function inscripcionTaller(correo: string, cambios: Record<string, unknown> = {}): Record<string, unknown> {
  return { nombreApellido: 'Ana Prueba', genero: 'Femenino', edad: 21, ocupacion: 'estudiante-universitario', cumpleRequisitos: true, correo, ...cambios };
}

/** Crea (o recrea) la base de datos desechable, o la borra. */
async function baseDesechable(accion: 'crear' | 'borrar'): Promise<void> {
  const cliente = new Client({
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PUERTO ?? 5432),
    user: process.env.DB_USUARIO ?? 'workshop',
    password: process.env.DB_CLAVE ?? 'workshop',
    database: 'postgres',
  });
  await cliente.connect();
  await cliente.query(`DROP DATABASE IF EXISTS "${BASE_DE_DATOS}" WITH (FORCE)`);
  if (accion === 'crear') await cliente.query(`CREATE DATABASE "${BASE_DE_DATOS}"`);
  await cliente.end();
}

async function arrancar(): Promise<{ app: INestApplication; fuente: DataSource; directorioMedios: string }> {
  await baseDesechable('crear');

  // La API solo carga migraciones `.js` (las compiladas): desde el código
  // fuente se aplican con el DataSource del CLI, que lee las `.ts`.
  const { default: cli } = await import('../src/config/origen-datos');
  cli.setOptions({ logging: false });
  await cli.initialize();
  await cli.runMigrations();
  await cli.destroy();

  const { AppModule } = await import('../src/app.module');
  const { configurarAplicacion } = await import('../src/configurar-aplicacion');
  const { AuthService } = await import('../src/modulos/auth/auth.service');
  const { Auth0Gestion } = await import('../src/modulos/auth/auth0-gestion.service');
  const { Captcha } = await import('../src/modulos/captcha/captcha.service');
  const { MediosService } = await import('../src/modulos/medios/medios.service');
  const { Usuario } = await import('../src/modulos/usuarios/entidades/usuario.entidad');

  let fuente: DataSource | undefined;
  const authFalso = {
    configurado: true,
    async verificarToken(token: string) {
      const u = await fuente!.getRepository(Usuario).findOne({ where: { correo: token } });
      if (!u) throw new ForbiddenException('sin alta');
      if (!u.estado) throw new ForbiddenException('desactivada');
      return {
        id: u.id, auth0Id: `falso|${u.id}`, correo: u.correo, nombreApellido: u.nombreApellido,
        rol: u.rol, fkWorkshop: u.fkWorkshop, fkEquipo: u.fkEquipo,
      };
    },
  };

  const modulo = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(AuthService).useValue(authFalso)
    .overrideProvider(Auth0Gestion).useValue({ configurado: false })
    .overrideProvider(Captcha).useValue({
      configurado: true,
      verificar: async (token: string | undefined) => token === CAPTCHA_VALIDO,
    })
    .compile();
  const app = modulo.createNestApplication<NestExpressApplication>({ logger: ['error'] });
  configurarAplicacion(app);
  await app.listen(0, '127.0.0.1');
  base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/api`;
  const conexion = app.get(DataSource);
  fuente = conexion;
  return { app, fuente: conexion, directorioMedios: app.get(MediosService).directorio };
}

async function principal(): Promise<void> {
  const { app, fuente, directorioMedios } = await arrancar();
  const { Usuario } = await import('../src/modulos/usuarios/entidades/usuario.entidad');
  const { AuthService } = await import('../src/modulos/auth/auth.service');
  const { Rol } = await import('../src/common/enums/rol.enum');
  const { Captcha } = await import('../src/modulos/captcha/captcha.service');
  const { MediosService } = await import('../src/modulos/medios/medios.service');
  const { LIMITES_PETICIONES, MENSAJE_DEMASIADAS_PETICIONES } = await import('../src/common/limites-peticiones');
  const { MAXIMO_ORGANIZADORES } = await import('../src/modulos/usuarios/usuarios.service');
  const { validarEntorno } = await import('../src/config/validacion-entorno');
  const { ANCHO_MINIATURA } = await import('../src/modulos/archivos/archivos.service');
  const { MAXIMO_FOTOS_GALERIA } = await import('../src/common/limites-subida');
  const { rutaDeMiniatura } = await import('../src/common/almacenamiento');
  const { default: sharp } = await import('sharp');

  // ─── Datos de partida ───────────────────────────────────────────────
  const usuarios = fuente.getRepository(Usuario);
  const admin = await usuarios.save(usuarios.create({
    nombreApellido: 'Ada Admin', correo: 'admin@verif.cl', rol: Rol.ADMINISTRADOR,
  }));
  const ADMIN = admin.correo;

  const crearEdicion = async (nombre: string) =>
    (await http('POST', '/workshops', { token: ADMIN, cuerpo: { titulo: nombre, fecha: '2026-11-17T15:30:00-03:00' } })).json.datos;
  const A = await crearEdicion('Edicion Verif A');
  const B = await crearEdicion('Edicion Verif B');
  const C = await crearEdicion('Verif C privada');
  // Sin número de edición: la dirección sale de cómo se enseña, «Workshop » + nombre.
  afirmar('ediciones · la dirección es «workshop-» + el nombre', A.slug === 'workshop-edicion-verif-a', `slug: ${A.slug}`);
  for (const e of [A, B]) await http('PATCH', `/workshops/${e.id}/publicacion`, { token: ADMIN, cuerpo: { estado: true } });
  for (const e of [A, B, C]) {
    await http('PATCH', `/workshops/${e.id}`, { token: ADMIN, cuerpo: { postulacionesAbiertas: true, inscripcionesAbiertas: true } });
  }

  const crearUsuario = async (correo: string, rol: string, fkWorkshop?: number) =>
    (await http('POST', '/usuarios', { token: ADMIN, cuerpo: { nombreApellido: 'Nom Ape', correo, rol, ...(fkWorkshop ? { fkWorkshop } : {}) } })).json.datos;
  const orgA = await crearUsuario('orga@verif.cl', 'organizador', A.id);
  const orgSin = await crearUsuario('orgsin@verif.cl', 'organizador');
  // Talleristas y expositores, vinculados a la edición de sus actividades:
  // solo se les asignan talleres o exposiciones de la suya.
  const tall = await crearUsuario('tall@verif.cl', 'tallerista', A.id);
  const expo = await crearUsuario('expo@verif.cl', 'expositor', A.id);
  const tallC = await crearUsuario('tallc@verif.cl', 'tallerista', C.id);
  const expoC = await crearUsuario('expoc@verif.cl', 'expositor', C.id);
  const ORG = orgA.correo, ORGSIN = orgSin.correo, TALL = tall.correo, EXPO = expo.correo, EXPOC = expoC.correo;

  const crearTaller = async (fkWorkshop: number, fkTallerista: number | null, maxCupos = 5) =>
    (await http('POST', '/talleres', { token: ADMIN, cuerpo: { nomTalleristas: 'Tal Ler', titulo: 'Taller de prueba', descripcion: 'Resumen', fkWorkshop, fkTallerista, maxCupos } })).json.datos;
  const TA = await crearTaller(A.id, tall.id);
  const TA2 = await crearTaller(A.id, null, 2);
  const TB = await crearTaller(B.id, null);
  const TC = await crearTaller(C.id, tallC.id);

  const crearExposicion = async (fkWorkshop: number, fkExpositor: number | null) =>
    (await http('POST', '/exposiciones', { token: ADMIN, cuerpo: { nomExpositores: 'Ex Po', titulo: 'Charla de prueba', organizacion: 'UACh', descripcion: 'Contexto', fkWorkshop, fkExpositor } })).json.datos;
  const EA = await crearExposicion(A.id, expo.id);
  const EA2 = await crearExposicion(A.id, null);
  const EB = await crearExposicion(B.id, null);
  await crearExposicion(C.id, expoC.id);

  const postulacion = (fkWorkshop: number) => ({
    nombreApellido: 'Pos Tulante', correo: 'pos@verif.cl', organizacion: 'Tesista',
    modalidad: 'taller', titulo: 'Propuesta de prueba', resumen: 'x'.repeat(80), fkWorkshop,
  });
  const PA = (await http('POST', '/postulaciones', { cuerpo: postulacion(A.id) })).json.datos;
  const PB = (await http('POST', '/postulaciones', { cuerpo: postulacion(B.id) })).json.datos;

  const inscripcion = { nombreApellido: 'Ana Pérez', genero: 'Femenino', edad: 21, ocupacion: 'estudiante-universitario' };

  // ─── Visitante (sin sesión) ─────────────────────────────────────────
  await comprobar('visitante · GET /workshops solo públicas', 200, http('GET', '/workshops'),
    (r) => !r.json.datos.some((w: any) => w.id === C.id));
  await comprobar('visitante · GET /workshops/todas', 401, http('GET', '/workshops/todas'));
  await comprobar('visitante · edición privada por slug', 404, http('GET', `/workshops/${C.slug}`));
  await comprobar('visitante · GET /workshops/inscripciones', 401, http('GET', '/workshops/inscripciones'));
  await comprobar('visitante · inscribirse en pública abierta', 201, http('POST', `/workshops/${A.id}/inscripcion`, { cuerpo: inscripcion }));
  await comprobar('visitante · inscribirse en privada', 404, http('POST', `/workshops/${C.id}/inscripcion`, { cuerpo: inscripcion }));
  await comprobar('visitante · postular a pública abierta', 201, http('POST', '/postulaciones', { cuerpo: postulacion(A.id) }));
  await comprobar('visitante · postular a edición privada abierta', 201, http('POST', '/postulaciones', { cuerpo: postulacion(C.id) }));
  await comprobar('organizador · postular a edición privada (la ve)', 201, http('POST', '/postulaciones', { token: ORG, cuerpo: postulacion(C.id) }));
  await comprobar('convocatoria · la última edición (orden_visual), aunque sea privada, si está abierta', 200,
    http('GET', '/postulaciones/convocatoria'),
    (r) => r.json.datos?.id === C.id && r.json.datos.postulacionesAbiertas === true && Object.keys(r.json.datos).sort().join() === 'id,postulacionesAbiertas,titulo');
  const CERRADA = await crearEdicion('Verif D cerrada');
  await comprobar('convocatoria · privada y cerrada: el visitante no la ve', 200,
    http('GET', '/postulaciones/convocatoria'), (r) => r.json.datos === null);
  await comprobar('convocatoria · privada y cerrada: el organizador sí', 200,
    http('GET', '/postulaciones/convocatoria', { token: ORG }), (r) => r.json.datos?.id === CERRADA.id && r.json.datos.postulacionesAbiertas === false);
  await comprobar('visitante · postular a edición privada cerrada', 404, http('POST', '/postulaciones', { cuerpo: postulacion(CERRADA.id) }));
  await comprobar('organizador · postular a edición privada cerrada (la ve)', 400, http('POST', '/postulaciones', { token: ORG, cuerpo: postulacion(CERRADA.id) }));
  await http('PATCH', `/workshops/${CERRADA.id}/publicacion`, { token: ADMIN, cuerpo: { estado: true } });
  await comprobar('convocatoria · pública y cerrada: el visitante la ve cerrada', 200,
    http('GET', '/postulaciones/convocatoria'), (r) => r.json.datos?.id === CERRADA.id && r.json.datos.postulacionesAbiertas === false);
  await comprobar('visitante · postular a edición pública cerrada', 400, http('POST', '/postulaciones', { cuerpo: postulacion(CERRADA.id) }));
  await http('DELETE', `/workshops/${CERRADA.id}`, { token: ADMIN });
  await comprobar('visitante · GET /postulaciones', 401, http('GET', '/postulaciones'));
  await comprobar('visitante · GET /usuarios', 401, http('GET', '/usuarios'));
  await comprobar('visitante · GET /estadisticas', 401, http('GET', '/estadisticas'));
  await comprobar('visitante · PATCH /workshops/:id', 401, http('PATCH', `/workshops/${A.id}`, { cuerpo: { lugar: 'X' } }));
  await comprobar('visitante · exposiciones de edición privada', 200, http('GET', `/exposiciones?workshopId=${C.id}`), (r) => r.json.datos.length === 0);
  await comprobar('expositor asignado · ve su exposición en edición privada', 200, http('GET', `/exposiciones?workshopId=${C.id}`, { token: EXPOC }), (r) => r.json.datos.length === 1);
  await comprobar('visitante · taller de edición privada', 404, http('GET', `/talleres/${TC.id}`));

  // ─── Expositor ──────────────────────────────────────────────────────
  await comprobar('expositor · modifica su exposición', 200, http('PATCH', `/exposiciones/${EA.id}`, { token: EXPO, cuerpo: { titulo: 'Nuevo título' } }));
  await comprobar('expositor · exposición ajena', 403, http('PATCH', `/exposiciones/${EA2.id}`, { token: EXPO, cuerpo: { titulo: 'Nuevo título' } }));
  await comprobar('expositor · reasignar su exposición', 403, http('PATCH', `/exposiciones/${EA.id}`, { token: EXPO, cuerpo: { fkExpositor: null } }));
  await comprobar('expositor · adjunta a su exposición', 201, http('POST', '/archivos', { token: EXPO, formulario: formulario({ fkExposicion: String(EA.id) }) }));
  await comprobar('expositor · adjunta a exposición ajena', 403, http('POST', '/archivos', { token: EXPO, formulario: formulario({ fkExposicion: String(EA2.id) }) }));
  await comprobar('expositor · adjunta a un taller', 403, http('POST', '/archivos', { token: EXPO, formulario: formulario({ fkTaller: String(TA.id) }) }));
  await comprobar('expositor · modificar taller', 403, http('PATCH', `/talleres/${TA.id}`, { token: EXPO, cuerpo: { titulo: 'Hackeo' } }));
  await comprobar('expositor · GET /usuarios', 403, http('GET', '/usuarios', { token: EXPO }));
  await comprobar('expositor · GET /postulaciones', 403, http('GET', '/postulaciones', { token: EXPO }));
  await comprobar('expositor · GET /workshops/todas', 403, http('GET', '/workshops/todas', { token: EXPO }));
  await comprobar('expositor · GET /workshops/inscripciones', 403, http('GET', '/workshops/inscripciones', { token: EXPO }));
  await comprobar('expositor · PUT /contenido', 403, http('PUT', '/contenido', { token: EXPO, cuerpo: { 'inicio.historia': 'X' } }));
  await comprobar('expositor · crear exposición', 403, http('POST', '/exposiciones', { token: EXPO, cuerpo: { nomExpositores: 'Ex Po', titulo: 'Charla de prueba', organizacion: 'UACh', descripcion: 'Contexto', fkWorkshop: A.id } }));

  // ─── Tallerista ─────────────────────────────────────────────────────
  await comprobar('tallerista · modifica su taller', 200, http('PATCH', `/talleres/${TA.id}`, { token: TALL, cuerpo: { titulo: 'Taller renombrado' } }));
  await comprobar('tallerista · taller ajeno', 403, http('PATCH', `/talleres/${TA2.id}`, { token: TALL, cuerpo: { titulo: 'Taller renombrado' } }));
  await comprobar('tallerista · reasignar su taller', 403, http('PATCH', `/talleres/${TA.id}`, { token: TALL, cuerpo: { fkTallerista: null } }));
  await comprobar('tallerista · cupos de su taller', 200, http('PATCH', `/talleres/${TA.id}`, { token: TALL, cuerpo: { maxCupos: 6 } }));
  await comprobar('visitante · se inscribe en un taller con WhatsApp', 201,
    http('POST', `/talleres/${TA.id}/inscripcion`, { cuerpo: inscripcionTaller('i1@verif.cl', { fono: '+56 9 1234 5678' }) }));
  await comprobar('visitante · se inscribe en un taller sin WhatsApp', 201,
    http('POST', `/talleres/${TA.id}/inscripcion`, { cuerpo: inscripcionTaller('i2@verif.cl') }),
    (r) => r.json.datos.fono === null);
  await comprobar('visitante · inscripción a un taller con edad 100', 400,
    http('POST', `/talleres/${TA.id}/inscripcion`, { cuerpo: inscripcionTaller('i3@verif.cl', { edad: 100 }) }));
  await comprobar('visitante · inscripción a un taller sin nombre', 400,
    http('POST', `/talleres/${TA.id}/inscripcion`, { cuerpo: inscripcionTaller('i3@verif.cl', { nombreApellido: '  ' }) }));
  await comprobar('visitante · inscripción a un taller con un género fuera de la lista', 400,
    http('POST', `/talleres/${TA.id}/inscripcion`, { cuerpo: inscripcionTaller('i3@verif.cl', { genero: 'X' }) }));
  await comprobar('visitante · el mismo correo dos veces en un taller (con otras mayúsculas)', 409,
    http('POST', `/talleres/${TA.id}/inscripcion`, { cuerpo: inscripcionTaller('I1@Verif.cl') }));
  await comprobar('tallerista · bajar cupos bajo los inscritos por PATCH general', 400, http('PATCH', `/talleres/${TA.id}`, { token: TALL, cuerpo: { maxCupos: 1 } }));
  // Es la ruta que usa el guardado centralizado para el cupo y las inscripciones del taller.
  await comprobar('tallerista · cupo e inscripciones de su taller por PATCH general', 200,
    http('PATCH', `/talleres/${TA.id}`, { token: TALL, cuerpo: { maxCupos: 8, estado: false } }),
    (r) => r.json.datos.maxCupos === 8 && r.json.datos.estado === false);
  await comprobar('visitante · inscribirse con las inscripciones del taller cerradas', 400, http('POST', `/talleres/${TA.id}/inscripcion`, { cuerpo: inscripcionTaller('cerrado@verif.cl') }));
  await http('PATCH', `/talleres/${TA.id}`, { token: TALL, cuerpo: { estado: true } });
  // «Ver inscripciones al taller»: quién se inscribió, con su contacto.
  const inscritosDe = (taller: number, token?: string) => http('GET', `/talleres/${taller}/inscripciones`, { token });
  await comprobar('visitante · inscritos de un taller', 401, inscritosDe(TA.id));
  await comprobar('expositor · inscritos de un taller', 403, inscritosDe(TA.id, EXPO));
  await comprobar('tallerista · inscritos de su taller, con correo y WhatsApp', 200, inscritosDe(TA.id, TALL),
    (r) => r.json.datos.length === 2 && r.json.datos.some((i: any) => i.correo === 'i1@verif.cl' && i.fono === '+56 9 1234 5678'));
  await comprobar('tallerista · inscritos de un taller ajeno', 403, inscritosDe(TA2.id, TALL));
  await comprobar('organizador · inscritos de un taller de su edición', 200, inscritosDe(TA2.id, ORG));
  await comprobar('organizador · inscritos de un taller de otra edición (v10: solo la suya)', 403, inscritosDe(TB.id, ORG));
  await comprobar('organizador sin edición · inscritos de un taller', 403, inscritosDe(TA.id, ORGSIN));
  await comprobar('administrador · inscritos de un taller de edición privada', 200, inscritosDe(TC.id, ADMIN));
  await comprobar('administrador · inscritos de un taller que no existe', 404, inscritosDe(999999, ADMIN));
  await comprobar('tallerista · adjunta a su taller', 201, http('POST', '/archivos', { token: TALL, formulario: formulario({ fkTaller: String(TA.id) }) }));
  // Un taller o una exposición no repiten el nombre completo de un documento.
  const ficherosAntes = readdirSync(process.env.ARCHIVOS_DIRECTORIO!).length;
  await comprobar('tallerista · otro «doc.pdf» en su taller', 409, http('POST', '/archivos', { token: TALL, formulario: formulario({ fkTaller: String(TA.id) }) }),
    (r) => r.json.error.mensaje === 'Ya hay un documento llamado «doc.pdf» en este taller');
  await comprobar('tallerista · «DOC.PDF» en su taller (solo cambian las mayúsculas)', 409, http('POST', '/archivos', { token: TALL, formulario: formulario({ fkTaller: String(TA.id) }, 'DOC.PDF') }));
  await comprobar('tallerista · «doc.png» en su taller (otra extensión)', 201, http('POST', '/archivos', { token: TALL, formulario: formulario({ fkTaller: String(TA.id) }, 'doc.png', 'image/png') }));
  await comprobar('organizador · «doc.pdf» en otro taller', 201, http('POST', '/archivos', { token: ORG, formulario: formulario({ fkTaller: String(TA2.id) }) }));
  await comprobar('expositor · otro «doc.pdf» en su exposición', 409, http('POST', '/archivos', { token: EXPO, formulario: formulario({ fkExposicion: String(EA.id) }) }));
  const repetidos = await Promise.all(
    [1, 2, 3, 4, 5].map(() => http('POST', '/archivos', { token: TALL, formulario: formulario({ fkTaller: String(TA.id) }, 'igual.pdf') })),
  );
  const subidos = repetidos.filter((r) => r.estado === 201).length;
  afirmar('tallerista · 5 subidas simultáneas de «igual.pdf» a su taller: entra una', subidos === 1, `subidos=${subidos}`);
  const filasDelTaller = await fuente.query('SELECT count(*)::int AS n FROM archivos WHERE fk_taller = $1', [TA.id]);
  afirmar('archivos · el taller queda con doc.pdf, doc.png e igual.pdf', filasDelTaller[0].n === 3, `filas=${filasDelTaller[0].n}`);
  // Entraron tres (doc.png, el doc.pdf del otro taller e igual.pdf): los rechazados no dejan su fichero en disco.
  const ficherosNuevos = readdirSync(process.env.ARCHIVOS_DIRECTORIO!).length - ficherosAntes;
  afirmar('archivos · un documento repetido no deja fichero huérfano', ficherosNuevos === 3, `nuevos=${ficherosNuevos}`);
  await comprobar('tallerista · crear taller', 403, http('POST', '/talleres', { token: TALL, cuerpo: { nomTalleristas: 'Tal Ler', titulo: 'Taller de prueba', descripcion: 'Resumen', fkWorkshop: A.id, maxCupos: 3 } }));
  await comprobar('tallerista · modificar edición', 403, http('PATCH', `/workshops/${A.id}`, { token: TALL, cuerpo: { lugar: 'Otro' } }));
  await comprobar('tallerista · subir medio', 201, http('POST', '/medios', { token: TALL, formulario: formulario({}, 'foto.png', 'image/png') }));

  // ─── Organizador vinculado a A ──────────────────────────────────────
  await comprobar('organizador · GET /workshops/todas (privadas incluidas)', 200, http('GET', '/workshops/todas', { token: ORG }), (r) => r.json.datos.some((w: any) => w.id === C.id));
  await comprobar('organizador · modifica su edición', 200, http('PATCH', `/workshops/${A.id}`, { token: ORG, cuerpo: { lugar: 'Sala 1' } }));
  await comprobar('organizador · modifica otra edición', 403, http('PATCH', `/workshops/${B.id}`, { token: ORG, cuerpo: { lugar: 'Sala 1' } }));
  await comprobar('organizador · abre/cierra inscripciones de su edición', 200, http('PATCH', `/workshops/${A.id}`, { token: ORG, cuerpo: { inscripcionesAbiertas: true } }));
  await comprobar('workshops · el PATCH de un campo devuelve las dos aperturas', 200, http('PATCH', `/workshops/${A.id}`, { token: ORG, cuerpo: { lugar: 'Sala 2' } }),
    (r) => typeof r.json.datos.postulacionesAbiertas === 'boolean' && typeof r.json.datos.inscripcionesAbiertas === 'boolean');
  await comprobar('workshops · el PATCH de las inscripciones conserva las postulaciones en la respuesta', 200, http('PATCH', `/workshops/${A.id}`, { token: ORG, cuerpo: { inscripcionesAbiertas: true } }),
    (r) => r.json.datos.inscripcionesAbiertas === true && typeof r.json.datos.postulacionesAbiertas === 'boolean');
  await comprobar('organizador · abre/cierra inscripciones de otra', 403, http('PATCH', `/workshops/${B.id}`, { token: ORG, cuerpo: { inscripcionesAbiertas: false } }));
  await comprobar('organizador · abre/cierra postulaciones de otra', 403, http('PATCH', `/workshops/${B.id}`, { token: ORG, cuerpo: { postulacionesAbiertas: false } }));
  await comprobar('organizador · ojo de otra edición', 403, http('PATCH', `/workshops/${B.id}/publicacion`, { token: ORG, cuerpo: { estado: false } }));
  await comprobar('organizador · eliminar edición', 403, http('DELETE', `/workshops/${B.id}`, { token: ORG }));
  await comprobar('organizador · crear edición', 403, http('POST', '/workshops', { token: ORG, cuerpo: { titulo: 'No debe', fecha: '2026-11-17T15:30:00-03:00' } }));
  await comprobar('organizador · crea taller en su edición', 201, http('POST', '/talleres', { token: ORG, cuerpo: { nomTalleristas: 'Tal Ler', titulo: 'Taller de prueba', descripcion: 'Resumen', fkWorkshop: A.id, maxCupos: 3 } }));
  await comprobar('organizador · crea taller en otra edición', 403, http('POST', '/talleres', { token: ORG, cuerpo: { nomTalleristas: 'Tal Ler', titulo: 'Taller de prueba', descripcion: 'Resumen', fkWorkshop: B.id, maxCupos: 3 } }));
  await comprobar('organizador · adjunta a un taller de OTRA edición colándose con fkWorkshop', [400, 403], http('POST', '/archivos', { token: ORG, formulario: formulario({ fkWorkshop: String(A.id), fkTaller: String(TB.id) }) }));
  await comprobar('organizador · foto a la galería de su edición', 201, http('POST', '/archivos', { token: ORG, formulario: formulario({ fkWorkshop: String(A.id), enGaleria: 'true', bloqueGaleria: 'evento' }, 'foto.png', 'image/png') }));
  await comprobar('organizador · foto a la galería de otra edición', 403, http('POST', '/archivos', { token: ORG, formulario: formulario({ fkWorkshop: String(B.id), enGaleria: 'true', bloqueGaleria: 'evento' }, 'foto.png', 'image/png') }));
  await comprobar('organizador · v10: ve TODAS las postulaciones', 200, http('GET', '/postulaciones', { token: ORG }),
    (r) => r.json.datos.some((p: any) => p.id === PB.id));
  await comprobar('organizador sin edición · v10: ve todas las postulaciones', 200, http('GET', '/postulaciones', { token: ORGSIN }),
    (r) => r.json.datos.some((p: any) => p.id === PA.id) && r.json.datos.some((p: any) => p.id === PB.id));
  await comprobar('organizador · decide postulación de otra edición', 403, http('PATCH', `/postulaciones/${PB.id}/estado`, { token: ORG, cuerpo: { estado: 'aceptada' } }));
  await comprobar('organizador · decide postulación de su edición', 200, http('PATCH', `/postulaciones/${PA.id}/estado`, { token: ORG, cuerpo: { estado: 'aceptada' } }));
  await comprobar('organizador sin edición · modifica edición', 403, http('PATCH', `/workshops/${A.id}`, { token: ORGSIN, cuerpo: { lugar: 'Sala 2' } }));
  await comprobar('organizador · GET /workshops/inscripciones', 200, http('GET', '/workshops/inscripciones', { token: ORG }));
  await comprobar('tallerista · GET /workshops/inscripciones', 403, http('GET', '/workshops/inscripciones', { token: TALL }));
  await comprobar('organizador · GET /usuarios', 200, http('GET', '/usuarios', { token: ORG }));
  await comprobar('organizador · POST /usuarios', 403, http('POST', '/usuarios', { token: ORG, cuerpo: { nombreApellido: 'No Debe', correo: 'nodebe@verif.cl', rol: 'expositor' } }));
  await comprobar('organizador · PATCH /usuarios/:id', 403, http('PATCH', `/usuarios/${tall.id}`, { token: ORG, cuerpo: { nombreApellido: 'Otro Nombre' } }));
  await comprobar('organizador · desactivar usuario', 403, http('PATCH', `/usuarios/${tall.id}`, { token: ORG, cuerpo: { estado: false } }));
  await comprobar('organizador · PUT /contenido', 403, http('PUT', '/contenido', { token: ORG, cuerpo: { 'inicio.historia': 'X' } }));
  await comprobar('organizador · GET /estadisticas', 200, http('GET', '/estadisticas', { token: ORG }));
  await comprobar('expositor · GET /estadisticas', 403, http('GET', '/estadisticas', { token: EXPO }));
  await comprobar('tallerista · GET /estadisticas', 403, http('GET', '/estadisticas', { token: TALL }));

  // ─── Medios: referencias y borrado del sustituido ───────────────────
  const medioB = (await http('POST', '/medios', { token: ADMIN, formulario: formulario({}, 'portada.png', 'image/png') })).json.datos.ruta as string;
  await http('PATCH', `/workshops/${B.id}`, { token: ADMIN, cuerpo: { imagen: medioB } });
  await http('PATCH', `/workshops/${A.id}`, { token: ORG, cuerpo: { imagen: medioB } });
  await http('PATCH', `/workshops/${A.id}`, { token: ORG, cuerpo: { imagen: null } });
  await comprobar('medios · la portada de B sigue existiendo tras soltarla A', 200, http('GET', medioB));
  await comprobar('medios · referencia que no es un medio subido', 400, http('PATCH', `/workshops/${A.id}`, { token: ORG, cuerpo: { imagen: 'https://otro.sitio/x.png' } }));
  await comprobar('contenido · medio global con valor arbitrario', 400, http('PUT', '/contenido', { token: ADMIN, cuerpo: { 'medio.inicio.portada': 'javascript:alert(1)' } }));

  // ─── Límites de subida (LIMITES_SUBIDA): por tipo de archivo ────────
  const KB = 1024;
  const MB = 1024 * KB;
  const TL = await crearTaller(A.id, null);
  const subirDoc = (nombre: string, tipo: string, bytes: number) =>
    http('POST', '/archivos', { token: ADMIN, formulario: formulario({ fkTaller: String(TL.id) }, nombre, tipo, bytes) });
  const subirMedio = (nombre: string, tipo: string, bytes: number) =>
    http('POST', '/medios', { token: ADMIN, formulario: formulario({}, nombre, tipo, bytes) });
  await comprobar('límites · imagen de 1,7 MB como documento', 400, subirDoc('pesada.png', 'image/png', 1.7 * MB));
  await comprobar('límites · imagen de 1,5 MB como documento', 201, subirDoc('ligera.png', 'image/png', 1.5 * MB));
  await comprobar('límites · PDF de 16 MB', 400, subirDoc('pesado.pdf', 'application/pdf', 16 * MB));
  await comprobar('límites · zip de 16 MB (los zip llegan a 30)', 201, subirDoc('ligero.zip', 'application/zip', 16 * MB));
  await comprobar('documentos · un .txt', 201, subirDoc('notas.txt', 'text/plain', 2 * KB));
  await comprobar('documentos · un .ico de 100 KB', 201, subirDoc('icono.ico', 'image/x-icon', 100 * KB));
  await comprobar('límites · un .ico de 600 KB (es un icono: 500 KB)', 400, subirDoc('pesado.ico', 'image/x-icon', 600 * KB));
  await comprobar('topes · quinto documento de un taller', 201, subirDoc('quinto.pdf', 'application/pdf', 2 * KB));
  await comprobar('topes · sexto documento de un taller', 409, subirDoc('sexto.pdf', 'application/pdf', 2 * KB),
    (r) => String(r.json.error?.mensaje).startsWith('Este taller ya tiene 5 documentos'));
  const EL = await crearExposicion(A.id, null);
  for (const n of [1, 2, 3, 4]) {
    await http('POST', '/archivos', { token: ADMIN, formulario: formulario({ fkExposicion: String(EL.id) }, `doc${n}.pdf`) });
  }
  const ultimos = await Promise.all([5, 6, 7].map((n) =>
    http('POST', '/archivos', { token: ADMIN, formulario: formulario({ fkExposicion: String(EL.id) }, `doc${n}.pdf`) })));
  const documentosEL = await fuente.query('SELECT count(*)::int AS n FROM archivos WHERE fk_exposicion = $1', [EL.id]);
  afirmar('topes · 3 subidas simultáneas a una exposición con 4 documentos: entra una',
    ultimos.filter((r) => r.estado === 201).length === 1 && documentosEL[0].n === 5, `filas=${documentosEL[0].n}`);
  // Todas las fotos que caben en el bloque del evento menos una, de relleno: la que se sube después es la última que entra.
  await fuente.query(
    `INSERT INTO archivos (nombre, extension, tipo_mime, peso_bytes, path, fk_workshop, en_galeria, bloque_galeria)
     SELECT 'relleno' || n, 'png', 'image/png', 1, '/tmp/workshop-verificacion/relleno-' || n, $1, true, 'evento'
     FROM generate_series(1, $2::int) AS n`,
    [B.id, MAXIMO_FOTOS_GALERIA - 1],
  );
  const fotoDeB = (nombre: string, bloqueGaleria = 'evento') =>
    http('POST', '/archivos', { token: ADMIN, formulario: formulario({ fkWorkshop: String(B.id), enGaleria: 'true', bloqueGaleria }, nombre, 'image/png') });
  await comprobar(`topes · foto ${MAXIMO_FOTOS_GALERIA} del evento principal`, 201, fotoDeB('ultima-que-cabe.png'));
  await comprobar(`topes · foto ${MAXIMO_FOTOS_GALERIA + 1} del evento principal`, 409, fotoDeB('una-de-mas.png'),
    (r) => String(r.json.error?.mensaje).startsWith(`El bloque «Evento principal» de la galería ya tiene ${MAXIMO_FOTOS_GALERIA} fotos`));
  // El tope es de cada bloque: con el del evento lleno, el de los talleres sigue recibiendo.
  const fotoTallerB = await comprobar('topes · con el evento principal lleno, los talleres reciben fotos', 201,
    fotoDeB('del-taller.png', 'talleres'), (r) => r.json.datos.bloqueGaleria === 'talleres');
  await comprobar('bloques · no se pasa una foto a un bloque lleno', 409,
    http('PATCH', `/archivos/${fotoTallerB.json.datos.id}/bloque`, { token: ADMIN, cuerpo: { bloque: 'evento' } }),
    (r) => String(r.json.error?.mensaje).startsWith('El bloque «Evento principal» de la galería ya tiene'));
  await comprobar('bloques · una foto de la galería sin bloque', 400,
    http('POST', '/archivos', { token: ADMIN, formulario: formulario({ fkWorkshop: String(A.id), enGaleria: 'true' }, 'sinbloque.png', 'image/png') }));
  await comprobar('bloques · un bloque que no existe', 400,
    http('POST', '/archivos', { token: ADMIN, formulario: formulario({ fkWorkshop: String(A.id), enGaleria: 'true', bloqueGaleria: 'cocina' }, 'otrobloque.png', 'image/png') }));
  await comprobar('bloques · un documento del repositorio con bloque', 400,
    http('POST', '/archivos', { token: ADMIN, formulario: formulario({ fkWorkshop: String(A.id), bloqueGaleria: 'evento' }, 'conbloque.pdf') }));
  await comprobar('topes · el repositorio no tiene tope', 201,
    http('POST', '/archivos', { token: ADMIN, formulario: formulario({ fkWorkshop: String(B.id) }, 'repositorio.pdf') }));
  await comprobar('límites · foto de la galería de 1,7 MB', 400, http('POST', '/archivos', { token: ADMIN, formulario: formulario({ fkWorkshop: String(A.id), enGaleria: 'true', bloqueGaleria: 'evento' }, 'pesada.jpg', 'image/jpeg', 1.7 * MB) }));
  await comprobar('límites · medio de imagen de 1,7 MB', 400, subirMedio('pesada.jpg', 'image/jpeg', 1.7 * MB));
  await comprobar('límites · SVG de 600 KB', 400, subirMedio('icono.svg', 'image/svg+xml', 600 * KB));
  const logoPesado = (await subirMedio('logo.png', 'image/png', 600 * KB)).json.datos.ruta as string;
  const logoLigero = (await subirMedio('logo2.png', 'image/png', 400 * KB)).json.datos.ruta as string;
  await comprobar('límites · PNG de 600 KB como logo', 400, http('PUT', '/contenido', { token: ADMIN, cuerpo: { 'medio.marca.izquierda.logo': logoPesado } }));
  await comprobar('límites · PNG de 400 KB como logo', 200, http('PUT', '/contenido', { token: ADMIN, cuerpo: { 'medio.marca.izquierda.logo': logoLigero } }));
  await comprobar('contenido · administrador cambia el pie', 200, http('PUT', '/contenido', { token: ADMIN, cuerpo: { 'pie.legal': 'Texto' } }));
  // Máximos de los textos del inicio (MAXIMOS_CONTENIDO): se cuentan caracteres, no unidades UTF-16.
  await comprobar('contenido · cifra de más de 4 caracteres', 400, http('PUT', '/contenido', { token: ADMIN, cuerpo: { 'inicio.cifra.1.valor': '12345' } }));
  await comprobar('contenido · cuatro emojis caben en una cifra', 200, http('PUT', '/contenido', { token: ADMIN, cuerpo: { 'inicio.cifra.1.valor': '📚📚📚📚' } }));
  await comprobar('contenido · razón de 101 caracteres', 400, http('PUT', '/contenido', { token: ADMIN, cuerpo: { 'inicio.razon.1.texto': 'x'.repeat(101) } }));
  await comprobar('contenido · razón de 100 caracteres', 200, http('PUT', '/contenido', { token: ADMIN, cuerpo: { 'inicio.razon.1.texto': 'x'.repeat(100) } }));

  // ─── Carrusel de auspiciadores (inicio.auspiciadores) ───────────────
  const auspiciadores = (subidos: unknown[], quitados: string[] = []) =>
    ({ 'inicio.auspiciadores': JSON.stringify({ quitados, subidos }) });
  const ponerAuspiciadores = (token: string, cuerpo: Record<string, unknown>) =>
    http('PUT', '/contenido', { token, cuerpo });
  const auspiciador = (await subirMedio('auspiciador.png', 'image/png', 100 * KB)).json.datos.ruta as string;
  const auspiciadorSvg = (await subirMedio('auspiciador.svg', 'image/svg+xml', 10 * KB)).json.datos.ruta as string;
  await comprobar('auspiciadores · organizador cambia la lista', 403,
    ponerAuspiciadores(ORG, auspiciadores([{ ruta: auspiciador, nombre: 'Auspiciador' }])));
  await comprobar('auspiciadores · lista que no es JSON', 400,
    ponerAuspiciadores(ADMIN, { 'inicio.auspiciadores': 'no es una lista' }));
  await comprobar('auspiciadores · logo de fábrica en .gif', 400,
    ponerAuspiciadores(ADMIN, auspiciadores([], ['/auspiciadores/logo.gif'])));
  await comprobar('auspiciadores · logo de fábrica fuera de su carpeta', 400,
    ponerAuspiciadores(ADMIN, auspiciadores([], ['/auspiciadores/../../logo.png'])));
  await comprobar('auspiciadores · logo subido en .svg', 400,
    ponerAuspiciadores(ADMIN, auspiciadores([{ ruta: auspiciadorSvg, nombre: 'Vectorial' }])));
  await comprobar('auspiciadores · logo subido que no es un medio', 400,
    ponerAuspiciadores(ADMIN, auspiciadores([{ ruta: 'https://otro.sitio/logo.png', nombre: 'Ajeno' }])));
  await comprobar('auspiciadores · logo subido sin nombre', 400,
    ponerAuspiciadores(ADMIN, auspiciadores([{ ruta: auspiciador }])));
  await comprobar('auspiciadores · PNG de 600 KB', 400,
    ponerAuspiciadores(ADMIN, auspiciadores([{ ruta: logoPesado, nombre: 'Pesado' }])));
  await comprobar('auspiciadores · 13 logos subidos', 400,
    ponerAuspiciadores(ADMIN, auspiciadores(Array(13).fill({ ruta: auspiciador, nombre: 'Repetido' }))),
    (r) => String(r.json.error?.mensaje).includes('como mucho 12'));
  const logosExtra: { ruta: string; nombre: string }[] = [];
  for (let i = 0; i < 4; i++) {
    logosExtra.push({ ruta: (await subirMedio(`extra${i}.png`, 'image/png', 10 * KB)).json.datos.ruta, nombre: `Extra ${i}` });
  }
  await comprobar('auspiciadores · 9 de fábrica y 4 subidos: 13 en total', 400,
    ponerAuspiciadores(ADMIN, auspiciadores(logosExtra)), (r) => String(r.json.error?.mensaje).includes('como mucho 12'));
  await comprobar('auspiciadores · 9 de fábrica y 3 subidos: 12 en total', 200,
    ponerAuspiciadores(ADMIN, auspiciadores(logosExtra.slice(0, 3))));
  await comprobar('auspiciadores · la ruta antigua de un logo de fábrica (.png) no deja sitio', 400,
    ponerAuspiciadores(ADMIN, auspiciadores(logosExtra, ['/auspiciadores/Kunstmann.png'])));
  await comprobar('auspiciadores · quitar uno de fábrica deja sitio para otro subido', 200,
    ponerAuspiciadores(ADMIN, auspiciadores(logosExtra, ['/auspiciadores/Kunstmann.webp'])));
  await comprobar('auspiciadores · volver a quitar logos siempre se puede', 200,
    ponerAuspiciadores(ADMIN, auspiciadores([], ['/auspiciadores/Kunstmann.webp'])));
  await comprobar('auspiciadores · administrador quita uno de fábrica y sube otro', 200,
    ponerAuspiciadores(ADMIN, auspiciadores([{ ruta: auspiciador, nombre: 'Auspiciador' }], ['/auspiciadores/Kunstmann.webp'])));
  // También lo usa una portada: al soltarla, el logo sigue (está en la lista, que es JSON).
  // Que responda 200 importa: si la consulta de medios en uso fallara, el logo seguiría ahí igual.
  await comprobar('auspiciadores · una portada usa el logo', 200,
    http('PATCH', `/workshops/${B.id}`, { token: ADMIN, cuerpo: { imagen: auspiciador } }));
  await comprobar('auspiciadores · la portada suelta el logo', 200,
    http('PATCH', `/workshops/${B.id}`, { token: ADMIN, cuerpo: { imagen: null } }));
  await comprobar('auspiciadores · el logo sigue existiendo tras soltarlo una portada', 200, http('GET', auspiciador));
  await comprobar('auspiciadores · quitar el logo subido', 200,
    ponerAuspiciadores(ADMIN, auspiciadores([], ['/auspiciadores/Kunstmann.webp'])));
  await comprobar('auspiciadores · el logo quitado se borra del servidor', 404, http('GET', auspiciador));
  await comprobar('auspiciadores · volver a los de fábrica', 200,
    ponerAuspiciadores(ADMIN, { 'inicio.auspiciadores': null }));

  const { AuspiciadoresEnWebp1792756800000 } = await import('../src/database/migrations/1792756800000-auspiciadores-en-webp');
  const listaAntigua = { quitados: ['/auspiciadores/Kunstmann.png', '/auspiciadores/Telsur_gtd.webp'], subidos: [] };
  await fuente.query(
    `INSERT INTO contenidos (clave, valor, seccion) VALUES ('inicio.auspiciadores', $1, 'inicio')
     ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor`,
    [JSON.stringify(listaAntigua)],
  );
  const ejecutor = fuente.createQueryRunner();
  await new AuspiciadoresEnWebp1792756800000().up(ejecutor);
  await new AuspiciadoresEnWebp1792756800000().up(ejecutor);
  await ejecutor.release();
  const [{ valor: listaMigrada }] = await fuente.query(`SELECT valor FROM contenidos WHERE clave = 'inicio.auspiciadores'`);
  afirmar('auspiciadores · la migración pasa a .webp los logos de fábrica quitados con su ruta antigua',
    JSON.stringify(JSON.parse(listaMigrada).quitados) === JSON.stringify(['/auspiciadores/Kunstmann.webp', '/auspiciadores/Telsur_gtd.webp']),
    listaMigrada);
  await fuente.query(`UPDATE contenidos SET valor = NULL WHERE clave = 'inicio.auspiciadores'`);

  // Máximos de lo que se escribe en una edición (MAXIMOS_* del frontend repiten estos @Length).
  await comprobar('máximos · nombre de edición de 21 caracteres', 400, http('PATCH', `/workshops/${A.id}`, { token: ADMIN, cuerpo: { titulo: 'x'.repeat(21) } }));
  await comprobar('máximos · contexto de exposición de 101 caracteres', 400, http('PATCH', `/exposiciones/${EA.id}`, { token: ADMIN, cuerpo: { descripcion: 'x'.repeat(101) } }));
  await comprobar('máximos · seis etiquetas en un taller', 400, http('PATCH', `/talleres/${TA.id}`, { token: ADMIN, cuerpo: { etiquetas: ['a', 'b', 'c', 'd', 'e', 'f'] } }));
  await comprobar('máximos · etiqueta de 26 caracteres', 400, http('PATCH', `/talleres/${TA.id}`, { token: ADMIN, cuerpo: { etiquetas: ['x'.repeat(26)] } }));
  await comprobar('máximos · cinco etiquetas de 25 caracteres', 200, http('PATCH', `/talleres/${TA.id}`, { token: ADMIN, cuerpo: { etiquetas: Array(5).fill('x'.repeat(25)) } }));
  await comprobar('máximos · seis etiquetas en una exposición', 400, http('PATCH', `/exposiciones/${EA.id}`, { token: ADMIN, cuerpo: { etiquetas: ['a', 'b', 'c', 'd', 'e', 'f'] } }));
  await comprobar('máximos · etiqueta de exposición de 26 caracteres', 400, http('PATCH', `/exposiciones/${EA.id}`, { token: ADMIN, cuerpo: { etiquetas: ['x'.repeat(26)] } }));
  await comprobar('máximos · cinco etiquetas de exposición de 25 caracteres', 200, http('PATCH', `/exposiciones/${EA.id}`, { token: ADMIN, cuerpo: { etiquetas: Array(5).fill('x'.repeat(25)) } }));
  await comprobar('máximos · expositor de 50 caracteres', 200, http('PATCH', `/exposiciones/${EA.id}`, { token: ADMIN, cuerpo: { nomExpositores: 'x'.repeat(50) } }));
  await comprobar('máximos · expositor de 51 caracteres', 400, http('PATCH', `/exposiciones/${EA.id}`, { token: ADMIN, cuerpo: { nomExpositores: 'x'.repeat(51) } }));
  await comprobar('máximos · tallerista de 51 caracteres', 400, http('PATCH', `/talleres/${TA.id}`, { token: ADMIN, cuerpo: { nomTalleristas: 'x'.repeat(51) } }));
  await comprobar('máximos · requisitos de taller de 300 caracteres', 200, http('PATCH', `/talleres/${TA.id}`, { token: ADMIN, cuerpo: { requisitos: 'x'.repeat(300) } }));
  await comprobar('máximos · requisitos de taller de 301 caracteres', 400, http('PATCH', `/talleres/${TA.id}`, { token: ADMIN, cuerpo: { requisitos: 'x'.repeat(301) } }));
  await comprobar('máximos · cupo de 50', 200, http('PATCH', `/talleres/${TA.id}`, { token: ADMIN, cuerpo: { maxCupos: 50 } }));
  await comprobar('máximos · cupo de 51', 400, http('PATCH', `/talleres/${TA.id}`, { token: ADMIN, cuerpo: { maxCupos: 51 } }));
  const correoDe = (largo: number) => `${'x'.repeat(largo - 8)}@uach.cl`;
  await comprobar('máximos · correo de taller de 50 caracteres', 200, http('PATCH', `/talleres/${TA.id}`, { token: ADMIN, cuerpo: { correo: correoDe(50) } }));
  await comprobar('máximos · correo de taller de 51 caracteres', 400, http('PATCH', `/talleres/${TA.id}`, { token: ADMIN, cuerpo: { correo: correoDe(51) } }));
  await comprobar('máximos · correo de exposición de 51 caracteres', 400, http('PATCH', `/exposiciones/${EA.id}`, { token: ADMIN, cuerpo: { correo: correoDe(51) } }));
  await comprobar('máximos · teléfono de taller de 15 caracteres', 200, http('PATCH', `/talleres/${TA.id}`, { token: ADMIN, cuerpo: { fono: '+56 9 1234 5678' } }));
  await comprobar('máximos · teléfono de exposición de 16 caracteres', 400, http('PATCH', `/exposiciones/${EA.id}`, { token: ADMIN, cuerpo: { fono: '+56 9 1234 56789' } }));
  const enlace = (largo: number) => `https://youtu.be/${'x'.repeat(largo - 17)}`;
  await comprobar('máximos · enlace de YouTube de 100 caracteres', 200, http('PATCH', `/workshops/${A.id}`, { token: ADMIN, cuerpo: { enlaceYtb: enlace(100) } }));
  await comprobar('máximos · enlace de YouTube de 101 caracteres', 400, http('PATCH', `/workshops/${A.id}`, { token: ADMIN, cuerpo: { enlaceYtb: enlace(101) } }));
  for (const [enviado, guardado] of [
    ['https://www.youtube.com/watch?v=abc123&t=1728s', 'https://www.youtube.com/watch?v=abc123'],
    ['https://youtu.be/abc123?si=xyz&t=30', 'https://youtu.be/abc123?si=xyz'],
    ['https://www.youtube.com/watch?v=abc123#t=1m30s', 'https://www.youtube.com/watch?v=abc123'],
    ['https://www.youtube.com/watch?v=abc123', 'https://www.youtube.com/watch?v=abc123'],
  ]) {
    await comprobar(`youtube · «${enviado}» se guarda sin marca de tiempo`, 200,
      http('PATCH', `/workshops/${A.id}`, { token: ADMIN, cuerpo: { enlaceYtb: enviado } }),
      (r) => r.json.datos.enlaceYtb === guardado);
  }
  const evento = (cambios: Record<string, unknown>) =>
    http('POST', '/cronograma', { token: ADMIN, cuerpo: { titulo: 'Charla', descripcion: '', hora: '15:50', fkWorkshop: A.id, ...cambios } });
  await comprobar('máximos · evento con la hora de 5 caracteres', 201, evento({}));
  await comprobar('máximos · evento con la hora de 4 caracteres', 400, evento({ hora: '9:00' }));
  await comprobar('máximos · evento con descripción de 100 caracteres', 201, evento({ descripcion: 'x'.repeat(100) }));
  await comprobar('máximos · evento con descripción de 101 caracteres', 400, evento({ descripcion: 'x'.repeat(101) }));
  const postular = (cambios: Record<string, unknown>) => http('POST', '/postulaciones', { cuerpo: { ...postulacion(A.id), ...cambios } });
  await comprobar('máximos · postulación con nombre de 36 caracteres', 400, postular({ nombreApellido: 'x'.repeat(36) }));
  await comprobar('máximos · postulación con correo de 51 caracteres', 400, postular({ correo: correoDe(51) }));
  await comprobar('máximos · postulación con teléfono de 16 caracteres', 400, postular({ fono: '+56 9 1234 56789' }));
  await comprobar('máximos · postulación con organización de 51 caracteres', 400, postular({ organizacion: 'x'.repeat(51) }));
  await comprobar('máximos · postulación con título de 61 caracteres', 400, postular({ titulo: 'x'.repeat(61) }));
  await comprobar('máximos · postulación con resumen de 49 caracteres', 400, postular({ resumen: 'x'.repeat(49) }));
  await comprobar('máximos · postulación con resumen de 301 caracteres', 400, postular({ resumen: 'x'.repeat(301) }));
  await comprobar('máximos · postulación con requisitos de 301 caracteres', 400, postular({ requisitos: 'x'.repeat(301) }));
  await comprobar('máximos · postulación en los límites', 201, postular({
    nombreApellido: 'x'.repeat(35), correo: correoDe(50), fono: '+56 9 1234 5678', organizacion: 'x'.repeat(50),
    titulo: 'x'.repeat(60), resumen: 'x'.repeat(300), requisitos: 'x'.repeat(300),
  }), (r) => r.json.datos.nombreApellido === 'x'.repeat(35));
  await comprobar('postulaciones · se guardan sin espacios en los extremos y con el correo en minúsculas', 201, postular({
    correo: '  Pos.Mayus@Verif.CL ', organizacion: ' Tesista ', titulo: '  Propuesta  ', resumen: `  ${'y'.repeat(50)}  `,
  }), (r) => r.json.datos.correo === 'pos.mayus@verif.cl' && r.json.datos.organizacion === 'Tesista' &&
    r.json.datos.titulo === 'Propuesta' && r.json.datos.resumen === 'y'.repeat(50));
  await comprobar('postulaciones · un resumen que solo llega al mínimo con espacios no entra', 400,
    postular({ resumen: `  ${'y'.repeat(48)}  ` }));
  await comprobar('máximos · inscripción a una edición con nombre de 36 caracteres', 400,
    http('POST', `/workshops/${A.id}/inscripcion`, { cuerpo: { ...inscripcion, nombreApellido: 'x'.repeat(36) } }));
  await comprobar('máximos · inscripción a una edición con edad 100', 400,
    http('POST', `/workshops/${A.id}/inscripcion`, { cuerpo: { ...inscripcion, edad: 100 } }));
  await comprobar('máximos · inscripción a una edición con edad 99', 201,
    http('POST', `/workshops/${A.id}/inscripcion`, { cuerpo: { ...inscripcion, edad: 99 } }));
  await comprobar('máximos · inscripción a un taller con nombre de 36 caracteres', 400,
    http('POST', `/talleres/${TA.id}/inscripcion`, { cuerpo: inscripcionTaller('largo1@verif.cl', { nombreApellido: 'x'.repeat(36) }) }));
  await comprobar('máximos · inscripción a un taller con correo de 51 caracteres', 400,
    http('POST', `/talleres/${TA.id}/inscripcion`, { cuerpo: inscripcionTaller(correoDe(51)) }));
  await comprobar('máximos · inscripción a un taller con WhatsApp de 16 caracteres', 400,
    http('POST', `/talleres/${TA.id}/inscripcion`, { cuerpo: inscripcionTaller('largo2@verif.cl', { fono: '+56 9 1234 56789' }) }));
  const alta = (cambios: Record<string, unknown>) =>
    http('POST', '/usuarios', { token: ADMIN, cuerpo: { nombreApellido: 'Ana Pérez', correo: 'alta@verif.cl', rol: 'expositor', ...cambios } });
  await comprobar('máximos · alta con nombre de 36 caracteres', 400, alta({ nombreApellido: 'x'.repeat(36) }));
  await comprobar('máximos · alta con correo de 51 caracteres', 400, alta({ correo: correoDe(51) }));
  await comprobar('máximos · alta con teléfono de 16 caracteres', 400, alta({ fono: '+56 9 1234 56789' }));
  await comprobar('usuarios · el alta guarda el nombre y apellido sin espacios en los extremos', 201,
    alta({ nombreApellido: '  Ana Pérez  ' }), (r) => r.json.datos.nombreApellido === 'Ana Pérez');
  await comprobar('máximos · nombre de edición de 20 caracteres', 200,
    http('PATCH', `/workshops/${A.id}`, { token: ADMIN, cuerpo: { titulo: 'x'.repeat(20) } }));
  await http('PATCH', `/workshops/${A.id}`, { token: ADMIN, cuerpo: { titulo: A.titulo } });
  await comprobar('inscripciones · la ocupación antigua «estudiante» ya no se admite', 400,
    http('POST', `/workshops/${A.id}/inscripcion`, { cuerpo: { ...inscripcion, ocupacion: 'estudiante' } }));
  for (const ocupacion of ['estudiante-media', 'estudiante-universitario', 'profesional', 'otro']) {
    await comprobar(`inscripciones · ocupación «${ocupacion}»`, 201,
      http('POST', `/workshops/${A.id}/inscripcion`, { cuerpo: { ...inscripcion, ocupacion } }));
  }
  await comprobar('talleres · inscribirse sin decir si cumple los requisitos', 400,
    http('POST', `/talleres/${TA.id}/inscripcion`, { cuerpo: inscripcionTaller('req1@verif.cl', { cumpleRequisitos: undefined }) }));
  await comprobar('talleres · inscribirse sin cumplir los requisitos', 201,
    http('POST', `/talleres/${TA.id}/inscripcion`, { cuerpo: inscripcionTaller('req2@verif.cl', { cumpleRequisitos: false, ocupacion: 'estudiante-media' }) }),
    (r) => r.json.datos.cumpleRequisitos === false && r.json.datos.ocupacion === 'estudiante-media');
  await comprobar('talleres · la lista de inscritos dice si cumplen los requisitos', 200,
    http('GET', `/talleres/${TA.id}/inscripciones`, { token: ADMIN }),
    (r) => r.json.datos.some((i: any) => i.correo === 'req2@verif.cl' && i.cumpleRequisitos === false));
  for (const [caso, sql] of [
    ['un nombre de cuenta de 36 caracteres', `INSERT INTO usuarios (nombre_apellido, correo, rol) VALUES ('${'x'.repeat(36)}', 'bd36@verif.cl', 'expositor')`],
    ['un nombre de edición de 21 caracteres', `UPDATE workshops SET titulo = '${'x'.repeat(21)}' WHERE id = ${A.id}`],
    ['una inscripción a una edición con edad 100', `UPDATE inscripciones SET edad = 100 WHERE fk_workshop = ${A.id}`],
    ['un nombre de inscripción de 36 caracteres', `UPDATE inscripciones SET nombre_apellido = '${'x'.repeat(36)}' WHERE fk_workshop = ${A.id}`],
    ['un nombre de postulación de 36 caracteres', `UPDATE postulaciones SET nombre_apellido = '${'x'.repeat(36)}' WHERE fk_workshop = ${A.id}`],
  ] as const) {
    const rechazo = await fuente.query(sql).then(() => null, (e: any) => e?.driverError?.code ?? e?.code);
    afirmar(`base de datos · rechaza ${caso}`, rechazo === '23514', `código: ${rechazo}`);
  }

  // ─── Usuarios ───────────────────────────────────────────────────────
  await comprobar('admin · cambiar su propio rol', 403, http('PATCH', `/usuarios/${admin.id}`, { token: ADMIN, cuerpo: { rol: 'organizador' } }));
  await comprobar('admin · desactivarse', 403, http('PATCH', `/usuarios/${admin.id}`, { token: ADMIN, cuerpo: { estado: false } }));
  await comprobar('admin · borrarse', 403, http('DELETE', '/usuarios', { token: ADMIN, cuerpo: { ids: [admin.id] } }));
  await comprobar('admin · PATCH /usuarios/:id con un rol inventado', 400, http('PATCH', `/usuarios/${expo.id}`, { token: ADMIN, cuerpo: { rol: 'superusuario' } }));
  await comprobar('admin · DELETE /usuarios con ids mal formados', 400, http('DELETE', '/usuarios', { token: ADMIN, cuerpo: { ids: 'abc' } }));
  await comprobar('admin · cambiar de rol a quien tiene talleres asignados', 409, http('PATCH', `/usuarios/${tall.id}`, { token: ADMIN, cuerpo: { rol: 'expositor' } }));
  const orgC = await crearUsuario('orgc@verif.cl', 'organizador', C.id);
  await comprobar('admin · organizador pasa a expositor: conserva la edición vinculada', 200,
    http('PATCH', `/usuarios/${orgC.id}`, { token: ADMIN, cuerpo: { rol: 'expositor' } }), (r) => r.json.datos.fkWorkshop === C.id);
  await comprobar('admin · no vincula una edición a un administrador', 201,
    http('POST', '/usuarios', { token: ADMIN, cuerpo: { nombreApellido: 'Otro Admin', correo: 'admin2@verif.cl', rol: 'administrador', fkWorkshop: A.id } }),
    (r) => r.json.datos.fkWorkshop === null);
  await comprobar('admin · expositor pasa a administrador: suelta la edición', 200,
    http('PATCH', `/usuarios/${orgC.id}`, { token: ADMIN, cuerpo: { rol: 'administrador' } }), (r) => r.json.datos.fkWorkshop === null);

  // ─── Asignar solo a quien está vinculado a la edición de la actividad ─
  const tallSin = await crearUsuario('tallsin@verif.cl', 'tallerista');
  await comprobar('admin · asigna un taller a un tallerista sin edición vinculada', 400,
    http('PATCH', `/talleres/${TA2.id}`, { token: ADMIN, cuerpo: { fkTallerista: tallSin.id } }),
    (r) => String(r.json.error?.mensaje).includes('no está vinculada a la edición de este taller'));
  await comprobar('admin · asigna un taller de B a un tallerista de A', 400,
    http('PATCH', `/talleres/${TB.id}`, { token: ADMIN, cuerpo: { fkTallerista: tall.id } }));
  await comprobar('admin · crea en B un taller asignado a un tallerista de A', 400,
    http('POST', '/talleres', { token: ADMIN, cuerpo: { nomTalleristas: 'Tal Ler', titulo: 'Taller de prueba', descripcion: 'Resumen', fkWorkshop: B.id, fkTallerista: tall.id, maxCupos: 3 } }));
  await comprobar('admin · asigna una exposición de B a un expositor de A', 400,
    http('PATCH', `/exposiciones/${EB.id}`, { token: ADMIN, cuerpo: { fkExpositor: expo.id } }));
  await comprobar('organizador · asigna a un tallerista de su edición', 200,
    http('PATCH', `/talleres/${TA2.id}`, { token: ORG, cuerpo: { fkTallerista: tall.id } }), (r) => r.json.datos.fkTallerista === tall.id);
  await comprobar('organizador · asigna a un expositor de su edición', 200,
    http('PATCH', `/exposiciones/${EA2.id}`, { token: ORG, cuerpo: { fkExpositor: expo.id } }), (r) => r.json.datos.fkExpositor === expo.id);
  await comprobar('admin · cambia la edición de un tallerista con talleres asignados', 409,
    http('PATCH', `/usuarios/${tall.id}`, { token: ADMIN, cuerpo: { fkWorkshop: B.id } }));
  await comprobar('admin · vincula a B un tallerista sin edición', 200,
    http('PATCH', `/usuarios/${tallSin.id}`, { token: ADMIN, cuerpo: { fkWorkshop: B.id } }), (r) => r.json.datos.fkWorkshop === B.id);
  await comprobar('admin · ya vinculado, le asigna el taller de B', 200,
    http('PATCH', `/talleres/${TB.id}`, { token: ADMIN, cuerpo: { fkTallerista: tallSin.id } }), (r) => r.json.datos.fkTallerista === tallSin.id);
  // Vinculado a A no le da nada de organizador: ni la edición ni los talleres de otros.
  await comprobar('tallerista vinculado · modificar su edición', 403, http('PATCH', `/workshops/${A.id}`, { token: TALL, cuerpo: { lugar: 'Otro' } }));
  const TA3 = await crearTaller(A.id, null);
  await comprobar('tallerista vinculado · taller de su edición que no es suyo', 403,
    http('PATCH', `/talleres/${TA3.id}`, { token: TALL, cuerpo: { titulo: 'Ajeno' } }));

  // Con un tallerista ya vinculado a B (arriba): el tope solo cuenta organizadores.
  const libresEnB = MAXIMO_ORGANIZADORES - await usuarios.count({ where: { fkWorkshop: B.id, rol: Rol.ORGANIZADOR } });
  const altasEnB: number[] = [];
  for (let n = 1; n <= libresEnB; n++) {
    altasEnB.push((await http('POST', '/usuarios', { token: ADMIN, cuerpo: { nombreApellido: 'Org Be', correo: `orgb${n}@verif.cl`, rol: 'organizador', fkWorkshop: B.id } })).estado);
  }
  afirmar(`admin · B llega a ${MAXIMO_ORGANIZADORES} organizadores`, libresEnB > 0 && altasEnB.every((e) => e === 201), `estados=${altasEnB}`);
  await comprobar(`admin · organizador de más para B (tope ${MAXIMO_ORGANIZADORES})`, 409, http('POST', '/usuarios', { token: ADMIN, cuerpo: { nombreApellido: 'Org Be', correo: 'orgbmas@verif.cl', rol: 'organizador', fkWorkshop: B.id } }));  await comprobar('admin · con B llena de organizadores, vincula otro expositor a B', 201,
    http('POST', '/usuarios', { token: ADMIN, cuerpo: { nombreApellido: 'Expo Be', correo: 'expob@verif.cl', rol: 'expositor', fkWorkshop: B.id } }),
    (r) => r.json.datos.fkWorkshop === B.id);
  await http('POST', '/usuarios', { token: ADMIN, cuerpo: { nombreApellido: 'Ana Equis', correo: 'anaxb@verif.cl', rol: 'expositor' } });
  await comprobar('admin · alta de un correo con «_» no choca con otro parecido', 201, http('POST', '/usuarios', { token: ADMIN, cuerpo: { nombreApellido: 'Ana Guion', correo: 'ana_b@verif.cl', rol: 'expositor' } }));

  // ─── AuthService real: enlace por correo en el primer inicio ────────
  const real = new AuthService({} as any, {} as any, usuarios, { activa: false } as any);
  const resolver = (carga: any) => (real as any).resolverUsuario(carga);
  const VERIFICADO = 'https://workshop.uach.cl/email_verified';
  await usuarios.save(usuarios.create({ nombreApellido: 'Sin Verificar', correo: 'sinverificar@verif.cl', rol: Rol.EXPOSITOR }));
  for (const [caso, carga] of [
    ['con el correo sin verificar', { [VERIFICADO]: false }],
    ['sin decir si el correo está verificado', {}],
  ] as const) {
    try {
      await resolver({ sub: `auth0|${caso.length}`, email: 'sinverificar@verif.cl', ...carga });
      afirmar(`auth · primer inicio ${caso}: no enlaza`, false, 'la enlazó');
    } catch (e: any) {
      const fila = await usuarios.findOne({ where: { correo: 'sinverificar@verif.cl' } });
      afirmar(`auth · primer inicio ${caso}: no enlaza`, e?.status === 403 && fila?.auth0Id === null, String(e));
    }
  }
  await usuarios.save(usuarios.create({ nombreApellido: 'Sin Enlazar', correo: 'enlazar@verif.cl', rol: Rol.EXPOSITOR }));
  try {
    const u = await resolver({ sub: 'auth0|primero', email: 'ENLAZAR@verif.cl', [VERIFICADO]: true });
    afirmar('auth · primer inicio enlaza por correo verificado (sin distinguir mayúsculas)', u.correo === 'enlazar@verif.cl');
  } catch (e) { afirmar('auth · primer inicio enlaza por correo verificado (sin distinguir mayúsculas)', false, String(e)); }
  try {
    await resolver({ sub: 'auth0|intruso', email: 'enlazar@verif.cl', [VERIFICADO]: true });
    afirmar('auth · otra cuenta de Auth0 con el mismo correo NO se apropia de la fila', false, 'la enlazó');
  } catch (e: any) { afirmar('auth · otra cuenta de Auth0 con el mismo correo NO se apropia de la fila', e?.status === 403, String(e)); }
  const sigue = await usuarios.findOne({ where: { correo: 'enlazar@verif.cl' } });
  afirmar('auth · la fila conserva su auth0_id original', sigue?.auth0Id === 'auth0|primero', `auth0_id=${sigue?.auth0Id}`);
  await usuarios.save(usuarios.create({ nombreApellido: 'Juan Equis', correo: 'juanxperez@verif.cl', rol: Rol.EXPOSITOR }));
  try {
    const u = await resolver({ sub: 'auth0|comodin', email: 'juan_perez@verif.cl', [VERIFICADO]: true });
    afirmar('auth · un «_» del correo no actúa de comodín', false, `enlazó a ${u.correo}`);
  } catch (e: any) { afirmar('auth · un «_» del correo no actúa de comodín', e?.status === 403, String(e)); }

  // ─── Concurrencia de cupos ──────────────────────────────────────────
  const intentos = await Promise.all(
    [1, 2, 3, 4, 5, 6].map((n) => http('POST', `/talleres/${TA2.id}/inscripcion`, { cuerpo: inscripcionTaller(`carrera${n}@verif.cl`) })),
  );
  const aceptadas = intentos.filter((r) => r.estado === 201).length;
  // Exactamente 2: con menos, las inscripciones fallarían por otra cosa y la prueba no mediría el cupo.
  afirmar('talleres · 6 inscripciones simultáneas con 2 cupos: entran justo 2', aceptadas === 2, `aceptadas=${aceptadas}`);

  // ─── Archivos de ediciones privadas ─────────────────────────────────
  const fotoPrivada = (await http('POST', '/archivos', { token: ADMIN, formulario: formulario({ fkWorkshop: String(C.id), enGaleria: 'true', bloqueGaleria: 'evento' }, 'foto.png', 'image/png') })).json.datos;
  await comprobar('visitante · galería de edición privada vacía', 200, http('GET', `/archivos?workshopId=${C.id}&galeria=true`), (r) => r.json.datos.length === 0);
  await comprobar('organizador · galería de edición privada', 200, http('GET', `/archivos?workshopId=${C.id}&galeria=true`, { token: ORG }), (r) => r.json.datos.length === 1);

  const sinRuta = (archivos: any[]) => archivos.length > 0 && archivos.every((a) => !('path' in a));
  afirmar('archivos · la respuesta de una subida no trae la ruta en disco', sinRuta([fotoPrivada]));
  await comprobar('archivos · la galería no trae la ruta en disco', 200, http('GET', `/archivos?workshopId=${C.id}&galeria=true`, { token: ORG }), (r) => sinRuta(r.json.datos));
  await comprobar('repositorio · ningún archivo trae la ruta en disco', 200, http('GET', '/repositorio', { token: ADMIN }), (r) => sinRuta(r.json.datos));
  await comprobar('talleres · sus documentos no traen la ruta en disco', 200, http('GET', `/talleres/${TA.id}`), (r) => sinRuta(r.json.datos.documentos));
  await comprobar('exposiciones · sus documentos no traen la ruta en disco', 200, http('GET', `/exposiciones/${EA.id}`), (r) => sinRuta(r.json.datos.documentos));

  await comprobar('visitante · ve una foto de una edición privada', 404, http('GET', `/archivos/${fotoPrivada.id}/miniatura`));
  await comprobar('visitante · descarga una foto de una edición privada', 404, http('GET', `/archivos/${fotoPrivada.id}/descargar`));
  await comprobar('expositor · ve una foto de una edición privada ajena', 404, http('GET', `/archivos/${fotoPrivada.id}/miniatura`, { token: EXPO }));
  await comprobar('organizador · ve una foto de una edición privada, sin caché compartida', 200,
    http('GET', `/archivos/${fotoPrivada.id}/miniatura`, { token: ORG }), (r) => r.cabeceras.get('cache-control') === 'private, no-store');
  await comprobar('limpieza · GET /archivos/:id/ver ya no existe', 404, http('GET', `/archivos/${fotoPrivada.id}/ver`, { token: ORG }));
  const docPrivado = (await http('POST', '/archivos', { token: tallC.correo, formulario: formulario({ fkTaller: String(TC.id) }, 'privado.pdf') })).json.datos;
  await comprobar('tallerista asignado · descarga un documento de su taller en edición privada', 200, http('GET', `/archivos/${docPrivado.id}/descargar`, { token: tallC.correo }));
  await comprobar('otro tallerista · documento de un taller de edición privada', 404, http('GET', `/archivos/${docPrivado.id}/descargar`, { token: TALL }));
  await comprobar('visitante · documento de un taller de edición privada', 404, http('GET', `/archivos/${docPrivado.id}/descargar`));
  await comprobar('mis talleres · el tallerista ve el suyo de una edición privada, con el nombre de la edición', 200,
    http('GET', '/talleres/mios', { token: tallC.correo }),
    (r) => r.json.datos.length === 1 && r.json.datos[0].id === TC.id && r.json.datos[0].workshop?.titulo === C.titulo);
  await comprobar('mis talleres · solo los asignados a quien pregunta', 200, http('GET', '/talleres/mios', { token: TALL }),
    (r) => r.json.datos.length > 0 && r.json.datos.every((t: any) => t.fkTallerista === tall.id));
  await comprobar('mis talleres · sin sesión no existe', 401, http('GET', '/talleres/mios'));
  await comprobar('tallerista asignado · abre su taller de una edición privada', 200, http('GET', `/talleres/${TC.id}`, { token: tallC.correo }));
  await comprobar('tallerista asignado · modifica su taller de una edición privada', 200,
    http('PATCH', `/talleres/${TC.id}`, { token: tallC.correo, cuerpo: { requisitos: 'Traer notebook' } }));
  await comprobar('tallerista asignado · no ve la página de la edición privada', 404, http('GET', `/workshops/${C.slug}`, { token: tallC.correo }));
  const misExposiciones = await http('GET', '/exposiciones/mias', { token: EXPOC });
  await comprobar('mis exposiciones · el expositor ve la suya de una edición privada, con el nombre de la edición', 200,
    Promise.resolve(misExposiciones),
    (r) => r.json.datos.length === 1 && r.json.datos[0].fkWorkshop === C.id && r.json.datos[0].fkExpositor === expoC.id &&
      r.json.datos[0].workshop?.titulo === C.titulo);
  await comprobar('mis exposiciones · solo las asignadas a quien pregunta', 200, http('GET', '/exposiciones/mias', { token: EXPO }),
    (r) => r.json.datos.length > 0 && r.json.datos.every((e: any) => e.fkExpositor === expo.id));
  await comprobar('mis exposiciones · sin sesión no existe', 401, http('GET', '/exposiciones/mias'));
  const EC = misExposiciones.json.datos[0];
  await comprobar('expositor asignado · abre su exposición de una edición privada', 200, http('GET', `/exposiciones/${EC.id}`, { token: EXPOC }));
  await comprobar('expositor asignado · modifica su exposición de una edición privada', 200,
    http('PATCH', `/exposiciones/${EC.id}`, { token: EXPOC, cuerpo: { titulo: 'Charla afinada' } }));
  await comprobar('expositor asignado · no ve la página de la edición privada', 404, http('GET', `/workshops/${C.slug}`, { token: EXPOC }));
  const descargasPrivado = await fuente.query('SELECT nro_descargas FROM archivos WHERE id = $1', [docPrivado.id]);
  afirmar('archivos · un intento rechazado no cuenta como descarga', descargasPrivado[0].nro_descargas === 1, `descargas=${descargasPrivado[0].nro_descargas}`);
  const documentoPublico = (await http('GET', `/talleres/${TA.id}`)).json.datos.documentos[0];
  await comprobar('visitante · descarga un documento de una edición pública', 200, http('GET', `/archivos/${documentoPublico.id}/descargar`));
  await comprobar('visitante · ve una foto de la galería de una edición pública', 200,
    http('GET', `/archivos/${(await http('GET', `/archivos?workshopId=${A.id}&galeria=true`)).json.datos[0].id}/miniatura`),
    (r) => String(r.cabeceras.get('cache-control')).startsWith('public'));

  const rutasEnDisco = (ids: number[]) =>
    fuente.query('SELECT path FROM archivos WHERE id = ANY($1)', [ids]).then((filas: { path: string }[]) => filas.map((f) => f.path));

  const jpegGrande = await sharp({ create: { width: 2400, height: 1800, channels: 3, background: '#336699' } }).jpeg().toBuffer();
  const formularioFoto = new FormData();
  formularioFoto.append('archivo', new Blob([jpegGrande], { type: 'image/jpeg' }), 'grande.jpg');
  formularioFoto.append('fkWorkshop', String(A.id));
  formularioFoto.append('enGaleria', 'true');
  formularioFoto.append('bloqueGaleria', 'evento');
  const fotoGrande = (await http('POST', '/archivos', { token: ADMIN, formulario: formularioFoto })).json.datos;
  const respuestaMiniatura = await fetch(`${base}/archivos/${fotoGrande.id}/miniatura`, { headers: { 'x-forwarded-for': otroVisitante() } });
  const miniatura = await sharp(Buffer.from(await respuestaMiniatura.arrayBuffer())).metadata().catch(() => null);
  afirmar(`galería · la miniatura es un webp de ${ANCHO_MINIATURA} px de ancho`,
    respuestaMiniatura.status === 200 && respuestaMiniatura.headers.get('content-type') === 'image/webp' &&
      miniatura?.format === 'webp' && miniatura.width === ANCHO_MINIATURA,
    `estado=${respuestaMiniatura.status} formato=${miniatura?.format} ancho=${miniatura?.width}`);
  const [rutaFotoGrande] = await rutasEnDisco([fotoGrande.id]);
  afirmar('galería · la miniatura se guarda para no rehacerla', existsSync(rutaDeMiniatura(rutaFotoGrande)));
  await comprobar('galería · descargar la foto da el original', 200, http('GET', `/archivos/${fotoGrande.id}/descargar`),
    (r) => r.cabeceras.get('content-type') === 'image/jpeg');
  await comprobar('galería · un documento no tiene miniatura', 404, http('GET', `/archivos/${docPrivado.id}/miniatura`, { token: tallC.correo }));
  await comprobar('admin · borra la foto', 200, http('DELETE', `/archivos/${fotoGrande.id}`, { token: ADMIN }));
  afirmar('galería · borrar la foto borra también su miniatura',
    !existsSync(rutaFotoGrande) && !existsSync(rutaDeMiniatura(rutaFotoGrande)));
  const D = await crearEdicion('Verif D');
  const TD = await crearTaller(D.id, null);
  const docD = (await http('POST', '/archivos', { token: ADMIN, formulario: formulario({ fkTaller: String(TD.id) }, 'borrable.pdf') })).json.datos;
  const fotoD = (await http('POST', '/archivos', { token: ADMIN, formulario: formulario({ fkWorkshop: String(D.id), enGaleria: 'true', bloqueGaleria: 'evento' }, 'borrable.png', 'image/png') })).json.datos;
  const ficherosD = await rutasEnDisco([docD.id, fotoD.id]);
  await comprobar('admin · elimina una edición con documentos y fotos', 200, http('DELETE', `/workshops/${D.id}`, { token: ADMIN }));
  afirmar('archivos · borrar una edición borra del disco sus documentos y fotos', ficherosD.length === 2 && ficherosD.every((f) => !existsSync(f)), ficherosD.join(', '));
  const TA4 = await crearTaller(A.id, null);
  const docTA4 = (await http('POST', '/archivos', { token: ADMIN, formulario: formulario({ fkTaller: String(TA4.id) }, 'borrable.pdf') })).json.datos;
  const [ficheroTA4] = await rutasEnDisco([docTA4.id]);
  await http('DELETE', `/talleres/${TA4.id}`, { token: ADMIN });
  afirmar('archivos · borrar un taller borra del disco sus documentos', !!ficheroTA4 && !existsSync(ficheroTA4), ficheroTA4);
  const EA3 = await crearExposicion(A.id, null);
  const docEA3 = (await http('POST', '/archivos', { token: ADMIN, formulario: formulario({ fkExposicion: String(EA3.id) }, 'borrable.pdf') })).json.datos;
  const [ficheroEA3] = await rutasEnDisco([docEA3.id]);
  await http('DELETE', `/exposiciones/${EA3.id}`, { token: ADMIN });
  afirmar('archivos · borrar una exposición borra del disco sus documentos', !!ficheroEA3 && !existsSync(ficheroEA3), ficheroEA3);

  const subirMedioComo = (token: string, nombre = 'foto.png') =>
    http('POST', '/medios', { token, formulario: formulario({}, nombre, 'image/png') });
  const exposin = await crearUsuario('exposin@verif.cl', 'expositor', A.id);
  const mediosAntes = readdirSync(directorioMedios).length;
  await comprobar('expositor sin exposición asignada · subir medio', 403, subirMedioComo(exposin.correo));
  await comprobar('organizador sin edición · subir medio', 403, subirMedioComo(ORGSIN));
  afirmar('medios · una subida rechazada no deja fichero', readdirSync(directorioMedios).length === mediosAntes);
  await comprobar('expositor con exposición asignada · subir medio', 201, subirMedioComo(EXPO));
  const estadosMedios: number[] = [];
  for (let i = 0; i < LIMITES_PETICIONES.medios.limit; i++) estadosMedios.push((await subirMedioComo(ORG, `serie${i}.png`)).estado);
  afirmar(`medios · el organizador sube ${LIMITES_PETICIONES.medios.limit} seguidos`, estadosMedios.every((e) => e === 201), `estados=${[...new Set(estadosMedios)]}`);
  await comprobar('medios · una subida más del límite', 429, subirMedioComo(ORG),
    (r) => r.json.error?.mensaje === MENSAJE_DEMASIADAS_PETICIONES);
  await comprobar('medios · el límite es de cada cuenta', 201, subirMedioComo(ADMIN));

  const enDisco = (ruta: string) => join(directorioMedios, ruta.slice('/medios/'.length));
  const huerfanoViejo = (await subirMedioComo(ADMIN, 'huerfano.png')).json.datos.ruta as string;
  const huerfanoNuevo = (await subirMedioComo(ADMIN, 'reciente.png')).json.datos.ruta as string;
  const haceDosDias = new Date(Date.now() - 48 * 60 * 60 * 1000);
  for (const ruta of [huerfanoViejo, logoLigero]) utimesSync(enDisco(ruta), haceDosDias, haceDosDias);
  await app.get(MediosService).limpiarHuerfanos();
  afirmar('medios · la limpieza borra un medio sin uso de más de un día', !existsSync(enDisco(huerfanoViejo)));
  afirmar('medios · la limpieza conserva uno en uso, aunque sea antiguo', existsSync(enDisco(logoLigero)));
  afirmar('medios · la limpieza conserva uno sin uso recién subido', existsSync(enDisco(huerfanoNuevo)));

  const ipRepetida = '203.0.113.7';
  const estadosInscripcion: number[] = [];
  for (let i = 0; i < LIMITES_PETICIONES.inscripcion.limit; i++) {
    estadosInscripcion.push((await http('POST', `/workshops/${A.id}/inscripcion`, { cuerpo: inscripcion, ip: ipRepetida })).estado);
  }
  afirmar(`inscripciones · un visitante se inscribe ${LIMITES_PETICIONES.inscripcion.limit} veces seguidas`, estadosInscripcion.every((e) => e === 201), `estados=${[...new Set(estadosInscripcion)]}`);
  await comprobar('inscripciones · una más desde la misma dirección', 429,
    http('POST', `/workshops/${A.id}/inscripcion`, { cuerpo: inscripcion, ip: ipRepetida }),
    (r) => r.json.error?.mensaje === MENSAJE_DEMASIADAS_PETICIONES);
  await comprobar('inscripciones · desde otra dirección sigue abierta', 201, http('POST', `/workshops/${A.id}/inscripcion`, { cuerpo: inscripcion }));
  const estadosPostulacion: number[] = [];
  for (let i = 0; i < LIMITES_PETICIONES.postulacion.limit; i++) {
    estadosPostulacion.push((await http('POST', '/postulaciones', { cuerpo: postulacion(A.id), ip: ipRepetida })).estado);
  }
  afirmar(`postulaciones · un visitante postula ${LIMITES_PETICIONES.postulacion.limit} veces seguidas`, estadosPostulacion.every((e) => e === 201), `estados=${[...new Set(estadosPostulacion)]}`);
  await comprobar('postulaciones · una más desde la misma dirección', 429, http('POST', '/postulaciones', { cuerpo: postulacion(A.id), ip: ipRepetida }));

  await comprobar('captcha · inscribirse en una edición sin verificación', 400,
    http('POST', `/workshops/${A.id}/inscripcion`, { cuerpo: inscripcion, captcha: null }),
    (r) => String(r.json.error?.mensaje).includes('no eres un robot'));
  await comprobar('captcha · inscribirse con una verificación falsa', 400, http('POST', `/workshops/${A.id}/inscripcion`, { cuerpo: inscripcion, captcha: 'robot' }));
  await comprobar('captcha · postular sin verificación', 400, http('POST', '/postulaciones', { cuerpo: postulacion(A.id), captcha: null }));
  await comprobar('captcha · inscribirse en un taller sin verificación', 400,
    http('POST', `/talleres/${TA.id}/inscripcion`, { cuerpo: inscripcionTaller('sincaptcha@verif.cl'), captcha: null }));
  const captchaSinSecreto = new Captcha({ get: () => '' } as any);
  afirmar('captcha · sin CAPTCHA_SECRETO no se comprueba (desarrollo)', (await captchaSinSecreto.verificar(undefined, undefined)) === true);

  const entornoProduccion = {
    NODE_ENV: 'production', DB_HOST: 'db', DB_PUERTO: '5432', DB_USUARIO: 'u', DB_CLAVE: 'c', DB_NOMBRE: 'n',
    AUTH0_DOMINIO: 'd', AUTH0_AUDIENCIA: 'a', AUTH0_M2M_CLIENTE_ID: 'i', AUTH0_M2M_CLIENTE_SECRETO: 's', CAPTCHA_SECRETO: 'c',
  };
  const arranca = (cambios: Record<string, string>) => {
    try { validarEntorno({ ...entornoProduccion, ...cambios }); return true; } catch { return false; }
  };
  afirmar('entorno · producción con todo configurado arranca', arranca({}));
  afirmar('entorno · producción sin AUTH0_M2M_CLIENTE_ID no arranca', !arranca({ AUTH0_M2M_CLIENTE_ID: '' }));
  afirmar('entorno · producción sin AUTH0_M2M_CLIENTE_SECRETO no arranca', !arranca({ AUTH0_M2M_CLIENTE_SECRETO: '' }));
  afirmar('entorno · producción sin CAPTCHA_SECRETO no arranca', !arranca({ CAPTCHA_SECRETO: '' }));
  afirmar('entorno · desarrollo sin la aplicación M2M arranca', arranca({ NODE_ENV: 'development', AUTH0_M2M_CLIENTE_ID: '' }));
  afirmar('entorno · producción con MODO_LOCAL no arranca', !arranca({ MODO_LOCAL: 'true' }));
  afirmar('entorno · desarrollo con MODO_LOCAL y sin Auth0 ni captcha arranca',
    arranca({ NODE_ENV: 'development', MODO_LOCAL: 'true', AUTH0_DOMINIO: '', AUTH0_AUDIENCIA: '', CAPTCHA_SECRETO: '' }));

  const { configuracion } = await import('../src/config/configuracion');
  const { SesionLocal } = await import('../src/modulos/auth/sesion-local.service');
  const { Auth0Gestion } = await import('../src/modulos/auth/auth0-gestion.service');
  const entornoOriginal = { NODE_ENV: process.env.NODE_ENV, MODO_LOCAL: process.env.MODO_LOCAL };
  process.env.MODO_LOCAL = 'true';
  process.env.NODE_ENV = 'production';
  afirmar('modo local · con NODE_ENV=production no se activa aunque MODO_LOCAL lo pida', configuracion().modoLocal === false);
  process.env.NODE_ENV = 'development';
  afirmar('modo local · en desarrollo, MODO_LOCAL=true lo activa', configuracion().modoLocal === true);
  for (const [clave, valor] of Object.entries(entornoOriginal)) {
    if (valor === undefined) delete process.env[clave];
    else process.env[clave] = valor;
  }

  await comprobar('modo local · fuera de él, la lista de cuentas no existe', 404, http('GET', '/auth/local/cuentas'));
  await comprobar('modo local · fuera de él, tampoco con sesión', 404, http('GET', '/auth/local/cuentas', { token: ADMIN }));
  const conModoLocal = (activo: boolean, resto: Record<string, string> = {}) =>
    ({ get: (clave: string) => (clave === 'modoLocal' ? activo : resto[clave] ?? '') }) as any;
  const sesionLocal = new SesionLocal(conModoLocal(true), usuarios);
  try {
    const u = await sesionLocal.resolver(ADMIN.toUpperCase());
    afirmar('modo local · el correo de una cuenta la identifica (sin distinguir mayúsculas)', u.correo === ADMIN && u.rol === Rol.ADMINISTRADOR);
  } catch (e) { afirmar('modo local · el correo de una cuenta la identifica (sin distinguir mayúsculas)', false, String(e)); }
  for (const [caso, correo] of [['un correo sin alta', 'nadie@verif.cl'], ['un «_» como comodín', ADMIN.replace(/^./, '_')]] as const) {
    try {
      await sesionLocal.resolver(correo);
      afirmar(`modo local · ${caso} no entra`, false, 'entró');
    } catch (e: any) { afirmar(`modo local · ${caso} no entra`, e?.status === 403, String(e)); }
  }
  const desactivada = await usuarios.save(usuarios.create({ nombreApellido: 'Local Apagada', correo: 'localapagada@verif.cl', rol: Rol.EXPOSITOR, estado: false }));
  try {
    await sesionLocal.resolver(desactivada.correo);
    afirmar('modo local · una cuenta desactivada no entra', false, 'entró');
  } catch (e: any) { afirmar('modo local · una cuenta desactivada no entra', e?.status === 403, String(e)); }
  const listadas = await sesionLocal.cuentas();
  afirmar('modo local · la lista solo trae cuentas activas',
    listadas.length > 0 && !listadas.some((c) => c.correo === desactivada.correo));
  afirmar('modo local · la lista solo trae id, nombre, correo y rol',
    listadas.every((c) => Object.keys(JSON.parse(JSON.stringify(c))).sort().join() === 'correo,id,nombreApellido,rol'));
  const auth0Completo = { 'auth0.dominio': 'd', 'auth0.m2mClienteId': 'i', 'auth0.m2mClienteSecreto': 's' };
  afirmar('modo local · las altas no llaman a Auth0', !new Auth0Gestion(conModoLocal(true, auth0Completo)).configurado);
  afirmar('modo local · fuera de él, las altas sí llaman a Auth0', new Auth0Gestion(conModoLocal(false, auth0Completo)).configurado);
  afirmar('modo local · no se contacta con Turnstile aunque haya secreto',
    !new Captcha(conModoLocal(true, { 'captcha.secreto': 's' })).configurado);
  afirmar('modo local · fuera de él, el captcha se comprueba',
    new Captcha(conModoLocal(false, { 'captcha.secreto': 's' })).configurado);

  await comprobar('admin · el máximo de organizadores ya no se cambia', 400, http('PATCH', `/workshops/${A.id}`, { token: ADMIN, cuerpo: { maxOrganizadores: 3 } }));
  await comprobar('admin · ni se fija al crear la edición', 400, http('POST', '/workshops', { token: ADMIN, cuerpo: { titulo: 'Verif tope', fecha: '2026-11-17T15:30:00-03:00', maxOrganizadores: 2 } }));
  await comprobar('admin · el año ya no se envía: sale de la fecha', 400, http('PATCH', `/workshops/${A.id}`, { token: ADMIN, cuerpo: { anio: 2030 } }));
  await comprobar('organizador · cambia la dirección de su edición', 400, http('PATCH', `/workshops/${A.id}`, { token: ORG, cuerpo: { slug: 'otra-direccion' } }));
  await comprobar('admin · cambia la dirección de una edición', 400, http('PATCH', `/workshops/${A.id}`, { token: ADMIN, cuerpo: { slug: 'otra-direccion' } }));
  const nuevaEdicion = (cuerpo: Record<string, unknown>) =>
    http('POST', '/workshops', { token: ADMIN, cuerpo: { titulo: 'Verif slug', fecha: '2026-11-17T15:30:00-03:00', ...cuerpo } });
  await comprobar('admin · crea una edición con una dirección reservada', 400, nuevaEdicion({ slug: 'todas' }));
  await comprobar('admin · crea una edición con mayúsculas en la dirección', 400, nuevaEdicion({ slug: 'Con-Mayusculas' }));
  await comprobar('admin · crea una edición con una descripción de 2001 caracteres', 400, nuevaEdicion({ descripcion: 'x'.repeat(2001) }));

  await comprobar('admin · publica una edición ya pública: sigue pública', 200,
    http('PATCH', `/workshops/${A.id}/publicacion`, { token: ADMIN, cuerpo: { estado: true } }), (r) => r.json.datos.estado === true);
  await comprobar('admin · la vuelve a publicar: sigue pública', 200,
    http('PATCH', `/workshops/${A.id}/publicacion`, { token: ADMIN, cuerpo: { estado: true } }), (r) => r.json.datos.estado === true);
  await comprobar('admin · publicación sin decir el estado', 400, http('PATCH', `/workshops/${A.id}/publicacion`, { token: ADMIN }));

  await comprobar('admin · alta con un correo en mayúsculas y espacios', 201,
    http('POST', '/usuarios', { token: ADMIN, cuerpo: { nombreApellido: 'Ma Yus', correo: '  Mayus@Verif.CL ', rol: 'expositor' } }),
    (r) => r.json.datos.correo === 'mayus@verif.cl');
  await comprobar('admin · el mismo correo con otras mayúsculas', 409,
    http('POST', '/usuarios', { token: ADMIN, cuerpo: { nombreApellido: 'Ma Yus', correo: 'MAYUS@verif.cl', rol: 'expositor' } }));
  try {
    await usuarios.save(usuarios.create({ nombreApellido: 'Ma Yus', correo: 'Otro@Verif.cl', rol: Rol.EXPOSITOR }));
    afirmar('usuarios · la base de datos rechaza un correo con mayúsculas', false, 'lo guardó');
  } catch (e: any) {
    afirmar('usuarios · la base de datos rechaza un correo con mayúsculas', e?.driverError?.constraint === 'chk_usuarios_correo_minusculas', String(e));
  }

  const E = (await http('POST', '/workshops', { token: ADMIN, cuerpo: { titulo: 'Verif E', fecha: '2026-11-17T15:30:00-03:00' } })).json.datos;
  const altasEnCarrera = MAXIMO_ORGANIZADORES + 3;
  const altasSimultaneas = await Promise.all(Array.from({ length: altasEnCarrera }, (_, n) =>
    http('POST', '/usuarios', { token: ADMIN, cuerpo: { nombreApellido: 'Org Carrera', correo: `orgcarrera${n}@verif.cl`, rol: 'organizador', fkWorkshop: E.id } })));
  const organizadoresE = altasSimultaneas.filter((r) => r.estado === 201).length;
  afirmar(`usuarios · ${altasEnCarrera} altas simultáneas de organizadores con tope ${MAXIMO_ORGANIZADORES}: entran justo ${MAXIMO_ORGANIZADORES}`,
    organizadoresE === MAXIMO_ORGANIZADORES, `entraron=${organizadoresE}`);

  const TA5 = await crearTaller(A.id, null, 4);
  for (const n of [1, 2]) await http('POST', `/talleres/${TA5.id}/inscripcion`, { cuerpo: inscripcionTaller(`cupo${n}@verif.cl`) });
  await Promise.all([
    http('POST', `/talleres/${TA5.id}/inscripcion`, { cuerpo: inscripcionTaller('cupo3@verif.cl') }),
    http('POST', `/talleres/${TA5.id}/inscripcion`, { cuerpo: inscripcionTaller('cupo4@verif.cl') }),
    http('PATCH', `/talleres/${TA5.id}`, { token: ADMIN, cuerpo: { maxCupos: 3 } }),
    http('PATCH', `/talleres/${TA5.id}`, { token: ADMIN, cuerpo: { maxCupos: 2 } }),
  ]);
  const [estadoTA5] = await fuente.query(
    'SELECT t.max_cupos AS cupo, (SELECT count(*)::int FROM talleres_inscrip i WHERE i.fk_taller = t.id) AS inscritos FROM talleres t WHERE t.id = $1',
    [TA5.id],
  );
  afirmar('talleres · bajar el cupo mientras otros se inscriben no deja más inscritos que cupo',
    estadoTA5.inscritos <= estadoTA5.cupo, `cupo=${estadoTA5.cupo} inscritos=${estadoTA5.inscritos}`);

  const disfrazado = (await http('POST', '/archivos', { token: ADMIN, formulario: formulario({ fkTaller: String(TA5.id) }, 'disfrazado.png', 'text/html') })).json.datos;
  afirmar('archivos · el tipo se deduce de la extensión, no del que declara quien sube', disfrazado?.tipoMime === 'image/png', `tipo=${disfrazado?.tipoMime}`);
  await comprobar('archivos · se sirve con el tipo de su extensión, aunque no se pueda reducir', 200, http('GET', `/archivos/${disfrazado.id}/miniatura`),
    (r) => r.cabeceras.get('content-type') === 'image/png');
  const [rutaDisfrazado] = await rutasEnDisco([disfrazado.id]);
  afirmar('archivos · el fichero queda en ARCHIVOS_DIRECTORIO, el mismo que lee el servicio',
    rutaDisfrazado?.startsWith(`${process.env.ARCHIVOS_DIRECTORIO}/`) && existsSync(rutaDisfrazado), rutaDisfrazado);

  await comprobar('admin · borra una edición que no existe', 404, http('DELETE', '/workshops/999999', { token: ADMIN }));
  await comprobar('admin · borra un archivo que no existe', 404, http('DELETE', '/archivos/999999', { token: ADMIN }));
  await comprobar('admin · borra un archivo dos veces: la segunda, 404', 404,
    http('DELETE', `/archivos/${disfrazado.id}`, { token: ADMIN }).then(() => http('DELETE', `/archivos/${disfrazado.id}`, { token: ADMIN })));

  const postulacionBorrable = (await http('POST', '/postulaciones', { token: ADMIN, cuerpo: postulacion(A.id) })).json.datos;
  const inscripcionBorrable = (await http('POST', `/workshops/${A.id}/inscripcion`, { token: ADMIN, cuerpo: inscripcion })).json.datos;
  await comprobar('postulaciones · el visitante no la elimina', 401, http('DELETE', `/postulaciones/${postulacionBorrable.id}`));
  await comprobar('postulaciones · el organizador de su edición no la elimina', 403, http('DELETE', `/postulaciones/${postulacionBorrable.id}`, { token: ORG }));
  await comprobar('postulaciones · el administrador la elimina', 200, http('DELETE', `/postulaciones/${postulacionBorrable.id}`, { token: ADMIN }));
  afirmar('postulaciones · la eliminada ya no está en la base de datos',
    (await fuente.query('SELECT count(*)::int AS n FROM postulaciones WHERE id = $1', [postulacionBorrable.id]))[0].n === 0);
  await comprobar('postulaciones · eliminarla dos veces: la segunda, 404', 404, http('DELETE', `/postulaciones/${postulacionBorrable.id}`, { token: ADMIN }));
  await comprobar('inscripciones · el visitante no la elimina', 401, http('DELETE', `/workshops/inscripciones/${inscripcionBorrable.id}`));
  await comprobar('inscripciones · el organizador de su edición no la elimina', 403, http('DELETE', `/workshops/inscripciones/${inscripcionBorrable.id}`, { token: ORG }));
  await comprobar('inscripciones · el administrador la elimina', 200, http('DELETE', `/workshops/inscripciones/${inscripcionBorrable.id}`, { token: ADMIN }));
  afirmar('inscripciones · la eliminada ya no está en la base de datos',
    (await fuente.query('SELECT count(*)::int AS n FROM inscripciones WHERE id = $1', [inscripcionBorrable.id]))[0].n === 0);
  await comprobar('inscripciones · eliminarla dos veces: la segunda, 404', 404, http('DELETE', `/workshops/inscripciones/${inscripcionBorrable.id}`, { token: ADMIN }));
  const inscritosAntesDeBorrar = (await http('GET', `/talleres/${TA.id}`)).json.datos.inscritos;
  const inscripcionTallerBorrable = (await http('POST', `/talleres/${TA.id}/inscripcion`, { cuerpo: inscripcionTaller('borrable@verif.cl') })).json.datos;
  await comprobar('inscripciones a talleres · el visitante no la elimina', 401, http('DELETE', `/talleres/inscripciones/${inscripcionTallerBorrable.id}`));
  await comprobar('inscripciones a talleres · su tallerista no la elimina', 403, http('DELETE', `/talleres/inscripciones/${inscripcionTallerBorrable.id}`, { token: TALL }));
  await comprobar('inscripciones a talleres · el organizador de su edición no la elimina', 403, http('DELETE', `/talleres/inscripciones/${inscripcionTallerBorrable.id}`, { token: ORG }));
  await comprobar('inscripciones a talleres · el administrador la elimina', 200, http('DELETE', `/talleres/inscripciones/${inscripcionTallerBorrable.id}`, { token: ADMIN }));
  afirmar('inscripciones a talleres · la eliminada ya no está en la base de datos',
    (await fuente.query('SELECT count(*)::int AS n FROM talleres_inscrip WHERE id = $1', [inscripcionTallerBorrable.id]))[0].n === 0);
  await comprobar('inscripciones a talleres · eliminarla dos veces: la segunda, 404', 404, http('DELETE', `/talleres/inscripciones/${inscripcionTallerBorrable.id}`, { token: ADMIN }));
  await comprobar('inscripciones a talleres · el cupo ocupado baja al eliminarla', 200, http('GET', `/talleres/${TA.id}`),
    (r) => r.json.datos.inscritos === inscritosAntesDeBorrar);
  for (const [metodo, ruta] of [
    ['GET', '/usuarios/exportar'], ['PATCH', `/usuarios/${expo.id}/rol`], ['PATCH', `/talleres/${TA.id}/cupos`],
    ['GET', '/auth/configuracion'], ['GET', '/repositorio/resumen'], ['GET', '/workshops/ultima-publica'],
    ['GET', '/estadisticas/resumen'], ['GET', '/estadisticas/roles'], ['GET', '/estadisticas/serie-anual'],
  ] as const) {
    await comprobar(`limpieza · ${metodo} ${ruta.replace(/\d+/, ':id')} ya no existe`, [400, 404],
      http(metodo, ruta, { token: ADMIN, cuerpo: metodo === 'PATCH' ? {} : undefined }));
  }

  const panel = (await http('GET', '/estadisticas', { token: ADMIN })).json.datos;
  const sumar = (filas: { cantidad: number }[]) => filas.reduce((suma, fila) => suma + fila.cantidad, 0);
  const contar = async (sql: string) => ((await fuente.query(sql))[0].n as number);
  const recuentos: [string, number, string][] = [
    ['inscripciones a ediciones', sumar(panel.inscripciones), 'SELECT count(*)::int AS n FROM inscripciones'],
    ['postulaciones', sumar(panel.postulaciones), 'SELECT count(*)::int AS n FROM postulaciones'],
    ['exposiciones', sumar(panel.exposiciones), 'SELECT count(*)::int AS n FROM exposiciones'],
    ['talleres', panel.talleres.length, 'SELECT count(*)::int AS n FROM talleres'],
    ['inscripciones a talleres', sumar(panel.inscripcionesTaller), 'SELECT count(*)::int AS n FROM talleres_inscrip'],
    ['usuarios', sumar(panel.usuarios), 'SELECT count(*)::int AS n FROM usuarios'],
    ['archivos del repositorio', sumar(panel.archivos), 'SELECT count(*)::int AS n FROM archivos WHERE en_galeria IS NOT TRUE'],
    ['fotos de galería', sumar(panel.fotos), 'SELECT count(*)::int AS n FROM archivos WHERE en_galeria'],
  ];
  for (const [que, enPanel, sql] of recuentos) {
    const enBase = await contar(sql);
    afirmar(`estadísticas · ${que}: el panel suma lo mismo que la base de datos`, enPanel === enBase && enBase > 0,
      `panel=${enPanel} base=${enBase}`);
  }
  afirmar('estadísticas · las ediciones privadas entran, con su visibilidad',
    panel.ediciones.some((e: any) => e.id === C.id && e.estado === false) && panel.ediciones.some((e: any) => e.id === A.id && e.estado === true));
  for (const [que, enPanel, sql] of [
    ['ediciones con inscripciones abiertas', panel.ediciones.filter((e: any) => e.inscripcionesAbiertas === true).length, 'SELECT count(*)::int AS n FROM workshops WHERE inscripciones'],
    ['ediciones con postulaciones abiertas', panel.ediciones.filter((e: any) => e.postulacionesAbiertas === true).length, 'SELECT count(*)::int AS n FROM workshops WHERE postulaciones'],
    ['talleres con inscripciones abiertas', panel.talleres.filter((t: any) => t.inscripcionesAbiertas === true).length, 'SELECT count(*)::int AS n FROM talleres WHERE estado'],
  ] as const) {
    const enBase = (await fuente.query(sql))[0].n;
    afirmar(`estadísticas · ${que}: el panel cuenta lo mismo que la base de datos`, enPanel === enBase && enBase > 0,
      `panel=${enPanel} base=${enBase}`);
  }
  afirmar('estadísticas · cada archivo de una actividad cuenta en su edición',
    panel.archivos.filter((a: any) => a.actividad !== null).every((a: any) => a.fkWorkshop !== null)
      && panel.archivos.some((a: any) => a.actividad === 'taller') && panel.archivos.some((a: any) => a.actividad === 'exposicion'));
  afirmar('estadísticas · las inscripciones traen género y ocupación para filtrar',
    panel.inscripciones.every((i: any) => typeof i.genero === 'string' && typeof i.ocupacion === 'string'));

  // ─── En vivo (workshops.en_vivo) ────────────────────────────────────
  await comprobar('en vivo · el visitante no lo cambia', 401, http('PATCH', `/workshops/${A.id}`, { cuerpo: { enVivo: true } }));
  await comprobar('en vivo · el organizador lo activa en su edición', 200,
    http('PATCH', `/workshops/${A.id}`, { token: ORG, cuerpo: { enVivo: true } }), (r) => r.json.datos.enVivo === true);
  await comprobar('en vivo · el organizador no lo cambia en otra edición', 403,
    http('PATCH', `/workshops/${B.id}`, { token: ORG, cuerpo: { enVivo: true } }));
  await comprobar('en vivo · el tallerista no lo cambia', 403, http('PATCH', `/workshops/${A.id}`, { token: TALL, cuerpo: { enVivo: false } }));
  await comprobar('en vivo · solo admite verdadero o falso', 400, http('PATCH', `/workshops/${A.id}`, { token: ADMIN, cuerpo: { enVivo: 'si' } }));
  await comprobar('en vivo · el visitante lo ve en la edición pública', 200, http('GET', `/workshops/${A.slug}`),
    (r) => r.json.datos.enVivo === true);
  await comprobar('en vivo · el administrador lo desactiva', 200,
    http('PATCH', `/workshops/${A.id}`, { token: ADMIN, cuerpo: { enVivo: false } }), (r) => r.json.datos.enVivo === false);
  afirmar('en vivo · queda guardado en la base de datos',
    (await fuente.query('SELECT en_vivo FROM workshops WHERE id = $1', [A.id]))[0].en_vivo === false);
  await comprobar('en vivo · no se fija al crear la edición', 400,
    http('POST', '/workshops', { token: ADMIN, cuerpo: { titulo: 'Verif en vivo', fecha: '2026-11-17T15:30:00-03:00', enVivo: true } }));

  // ─── Orden de las ediciones (orden_visual) ──────────────────────────
  const ordenEnBase = async (): Promise<number[]> =>
    (await fuente.query('SELECT id FROM workshops ORDER BY orden_visual DESC')).map((f: { id: number }) => f.id);
  const ORDENABLE = await crearEdicion('Verif orden');
  const ordenInicial = await ordenEnBase();
  const [{ maximo }] = await fuente.query('SELECT max(orden_visual)::int AS maximo FROM workshops');
  afirmar('orden · una edición nueva queda la última (el orden_visual más alto)',
    ordenInicial[0] === ORDENABLE.id && ORDENABLE.ordenVisual === maximo,
    `primera=${ordenInicial[0]} nueva=${ORDENABLE.id} orden=${ORDENABLE.ordenVisual} máximo=${maximo}`);
  afirmar('orden · nace sin transmitir en vivo', ORDENABLE.enVivo === false);
  await comprobar('orden · GET /workshops/todas sigue orden_visual', 200, http('GET', '/workshops/todas', { token: ADMIN }),
    (r) => r.json.datos.map((w: any) => w.id).join() === ordenInicial.join());
  await comprobar('orden · GET /workshops (públicas) de mayor a menor orden_visual', 200, http('GET', '/workshops'),
    (r) => r.json.datos.every((w: any, i: number, lista: any[]) => i === 0 || lista[i - 1].ordenVisual > w.ordenVisual));

  const invertido = [...ordenInicial].reverse();
  await comprobar('orden · el visitante no reordena', 401, http('PATCH', '/workshops/orden', { cuerpo: { ids: invertido } }));
  await comprobar('orden · el organizador no reordena (solo el administrador)', 403,
    http('PATCH', '/workshops/orden', { token: ORG, cuerpo: { ids: invertido } }));
  await comprobar('orden · el expositor no reordena', 403, http('PATCH', '/workshops/orden', { token: EXPO, cuerpo: { ids: invertido } }));
  await comprobar('orden · falta una edición', 409, http('PATCH', '/workshops/orden', { token: ADMIN, cuerpo: { ids: invertido.slice(1) } }));
  await comprobar('orden · una edición que no existe', 409,
    http('PATCH', '/workshops/orden', { token: ADMIN, cuerpo: { ids: [...invertido.slice(1), 999999] } }));
  await comprobar('orden · una edición repetida', 400,
    http('PATCH', '/workshops/orden', { token: ADMIN, cuerpo: { ids: [...invertido.slice(1), invertido[1]] } }));
  await comprobar('orden · lista vacía', 400, http('PATCH', '/workshops/orden', { token: ADMIN, cuerpo: { ids: [] } }));
  await comprobar('orden · ids que no son números', 400, http('PATCH', '/workshops/orden', { token: ADMIN, cuerpo: { ids: invertido.map(String) } }));
  afirmar('orden · un intento rechazado no cambia nada', (await ordenEnBase()).join() === ordenInicial.join());
  await comprobar('orden · el administrador reordena', 200, http('PATCH', '/workshops/orden', { token: ADMIN, cuerpo: { ids: invertido } }),
    (r) => r.json.datos.length === invertido.length && r.json.datos[0].id === invertido[0] && r.json.datos[0].ordenVisual === invertido.length
      && r.json.datos.at(-1).ordenVisual === 1);
  afirmar('orden · la base de datos queda en el orden enviado', (await ordenEnBase()).join() === invertido.join());
  afirmar('orden · se numeran de 1 a N, sin huecos',
    (await fuente.query('SELECT min(orden_visual)::int AS a, max(orden_visual)::int AS b, count(*)::int AS n FROM workshops'))
      .every((f: any) => f.a === 1 && f.b === f.n));
  await comprobar('orden · GET /workshops/todas trae el orden nuevo', 200, http('GET', '/workshops/todas', { token: ADMIN }),
    (r) => r.json.datos.map((w: any) => w.id).join() === invertido.join());
  await comprobar('orden · GET /workshops/inscripciones trae el orden nuevo', 200, http('GET', '/workshops/inscripciones', { token: ADMIN }),
    (r) => r.json.datos.map((w: any) => w.id).join() === invertido.join());
  await comprobar('orden · las estadísticas traen el orden nuevo', 200, http('GET', '/estadisticas', { token: ADMIN }),
    (r) => r.json.datos.ediciones.map((w: any) => w.id).join() === invertido.join());
  await comprobar('orden · la convocatoria es la última según orden_visual', 200, http('GET', '/postulaciones/convocatoria', { token: ADMIN }),
    (r) => r.json.datos?.id === invertido[0]);
  const NUEVA_TRAS_ORDENAR = await crearEdicion('Verif tras orden');
  afirmar('orden · una edición creada después de reordenar queda la última', (await ordenEnBase())[0] === NUEVA_TRAS_ORDENAR.id);
  try {
    await fuente.query('UPDATE workshops SET orden_visual = $1 WHERE id = $2', [NUEVA_TRAS_ORDENAR.ordenVisual, invertido[0]]);
    afirmar('orden · la base de datos rechaza dos ediciones con el mismo orden', false, 'lo guardó');
  } catch (e: any) {
    afirmar('orden · la base de datos rechaza dos ediciones con el mismo orden', e?.constraint === 'workshops_orden_visual_key', String(e));
  }
  await comprobar('orden · /workshops/orden no se confunde con una edición', 404, http('GET', '/workshops/orden'));

  // ─── Orden de la galería (archivos.orden_galeria) ───────────────────
  const fotoDeA = async (nombre: string) =>
    (await http('POST', '/archivos', { token: ADMIN, formulario: formulario({ fkWorkshop: String(A.id), enGaleria: 'true', bloqueGaleria: 'evento' }, nombre, 'image/png') })).json.datos;
  await fotoDeA('orden-1.png');
  const ultimaDeA = await fotoDeA('orden-2.png');
  const galeriaDe = async (edicion: number): Promise<number[]> =>
    (await http('GET', `/archivos?workshopId=${edicion}&galeria=true`, { token: ADMIN })).json.datos.map((f: any) => f.id);
  const galeriaA = await galeriaDe(A.id);
  afirmar('galería · una foto subida se ve la primera', galeriaA[0] === ultimaDeA.id && ultimaDeA.ordenGaleria > 0,
    `primera=${galeriaA[0]} subida=${ultimaDeA.id} orden=${ultimaDeA.ordenGaleria}`);
  const rutaOrden = (edicion: number) => `/archivos/galeria/${edicion}/orden`;
  const invertidaA = [...galeriaA].reverse();
  const docDeA = (await http('POST', '/archivos', { token: ADMIN, formulario: formulario({ fkWorkshop: String(A.id) }, 'orden-repositorio.pdf') })).json.datos;
  const ordenDe = (ids: number[], bloque = 'evento') => ({ bloque, ids });
  await comprobar('galería · el visitante no reordena', 401, http('PATCH', rutaOrden(A.id), { cuerpo: ordenDe(invertidaA) }));
  await comprobar('galería · el expositor no reordena', 403, http('PATCH', rutaOrden(A.id), { token: EXPO, cuerpo: ordenDe(invertidaA) }));
  await comprobar('galería · el organizador no reordena la de otra edición', 403,
    http('PATCH', rutaOrden(B.id), { token: ORG, cuerpo: ordenDe(await galeriaDe(B.id)) }));
  await comprobar('galería · falta una foto', 409, http('PATCH', rutaOrden(A.id), { token: ORG, cuerpo: ordenDe(invertidaA.slice(1)) }));
  await comprobar('galería · una foto de otra galería', 409,
    http('PATCH', rutaOrden(A.id), { token: ORG, cuerpo: ordenDe([...invertidaA.slice(1), (await galeriaDe(B.id))[0]]) }));
  await comprobar('galería · un documento del repositorio no es una foto', 409,
    http('PATCH', rutaOrden(A.id), { token: ORG, cuerpo: ordenDe([...invertidaA.slice(1), docDeA.id]) }));
  await comprobar('galería · una foto repetida', 400,
    http('PATCH', rutaOrden(A.id), { token: ORG, cuerpo: ordenDe([...invertidaA.slice(1), invertidaA[1]]) }));
  await comprobar('galería · lista vacía', 400, http('PATCH', rutaOrden(A.id), { token: ORG, cuerpo: ordenDe([]) }));
  await comprobar('galería · sin decir qué bloque se ordena', 400, http('PATCH', rutaOrden(A.id), { token: ORG, cuerpo: { ids: invertidaA } }));
  await comprobar('galería · las fotos del evento como si fueran de los talleres', 409,
    http('PATCH', rutaOrden(A.id), { token: ORG, cuerpo: ordenDe(invertidaA, 'talleres') }));
  await comprobar('galería · edición que no existe', 404, http('PATCH', rutaOrden(999999), { token: ADMIN, cuerpo: ordenDe(invertidaA) }));
  afirmar('galería · un intento rechazado no cambia el orden', (await galeriaDe(A.id)).join() === galeriaA.join());
  await comprobar('galería · el organizador reordena la de su edición', 200,
    http('PATCH', rutaOrden(A.id), { token: ORG, cuerpo: ordenDe(invertidaA) }),
    (r) => r.json.datos[0].id === invertidaA[0] && r.json.datos[0].ordenGaleria === invertidaA.length && r.json.datos.at(-1).ordenGaleria === 1);
  afirmar('galería · se ve en el orden enviado', (await galeriaDe(A.id)).join() === invertidaA.join());
  await comprobar('galería · el visitante la ve en el orden nuevo', 200, http('GET', `/archivos?workshopId=${A.id}&galeria=true`),
    (r) => r.json.datos.map((f: any) => f.id).join() === invertidaA.join());
  const trasOrdenar = await fotoDeA('orden-3.png');
  afirmar('galería · una foto subida después de reordenar se ve la primera', (await galeriaDe(A.id))[0] === trasOrdenar.id);
  afirmar('galería · los documentos no tienen orden de galería', docDeA.ordenGaleria === null);

  // ─── Bloques de la galería (archivos.bloque_galeria) ────────────────
  const fotosDelBloque = async (edicion: number, bloque: string): Promise<number[]> =>
    (await http('GET', `/archivos?workshopId=${edicion}&galeria=true`, { token: ADMIN })).json.datos
      .filter((f: any) => f.bloqueGaleria === bloque).map((f: any) => f.id);
  const moverA = (id: number, bloque: string, token?: string) =>
    http('PATCH', `/archivos/${id}/bloque`, { token, cuerpo: { bloque } });
  afirmar('bloques · las fotos de siempre están en el evento principal', (await fotosDelBloque(A.id, 'talleres')).length === 0
    && (await fotosDelBloque(A.id, 'evento')).length === (await galeriaDe(A.id)).length);
  afirmar('bloques · un documento no tiene bloque', docDeA.bloqueGaleria === null);
  const aMover = (await fotosDelBloque(A.id, 'evento')).at(-1)!;
  await comprobar('bloques · el visitante no mueve fotos', 401, moverA(aMover, 'talleres'));
  await comprobar('bloques · el expositor no mueve fotos', 403, moverA(aMover, 'talleres', EXPO));
  await comprobar('bloques · el organizador no mueve las de otra edición', 403, moverA(fotoTallerB.json.datos.id, 'evento', ORG));
  await comprobar('bloques · un bloque que no existe', 400, moverA(aMover, 'cocina', ORG));
  await comprobar('bloques · un documento no se mueve de bloque', 400, moverA(docDeA.id, 'talleres', ORG));
  await comprobar('bloques · una foto que no existe', 404, moverA(999999, 'talleres', ORG));
  await comprobar('bloques · el organizador pasa una foto de su edición a los talleres', 200, moverA(aMover, 'talleres', ORG),
    (r) => r.json.datos.bloqueGaleria === 'talleres' && r.json.datos.ordenGaleria === 1);
  afirmar('bloques · la foto movida sale del evento principal y entra en los talleres',
    !(await fotosDelBloque(A.id, 'evento')).includes(aMover) && (await fotosDelBloque(A.id, 'talleres')).join() === String(aMover));
  const delTallerA = (await http('POST', '/archivos', { token: ORG, formulario: formulario({ fkWorkshop: String(A.id), enGaleria: 'true', bloqueGaleria: 'talleres' }, 'taller-a.png', 'image/png') })).json.datos;
  const talleresA = await fotosDelBloque(A.id, 'talleres');
  afirmar('bloques · una subida a los talleres se ve la primera de su bloque', talleresA[0] === delTallerA.id && talleresA.length === 2);
  const eventoAntes = await fotosDelBloque(A.id, 'evento');
  await comprobar('bloques · reordenar los talleres', 200,
    http('PATCH', rutaOrden(A.id), { token: ORG, cuerpo: ordenDe([...talleresA].reverse(), 'talleres') }));
  afirmar('bloques · reordenar los talleres no toca el evento principal',
    (await fotosDelBloque(A.id, 'talleres')).join() === [...talleresA].reverse().join() &&
      (await fotosDelBloque(A.id, 'evento')).join() === eventoAntes.join());
  await comprobar('bloques · devolver la foto al evento principal: llega la primera', 200, moverA(aMover, 'evento', ORG));
  afirmar('bloques · la foto devuelta se ve la primera del evento principal', (await fotosDelBloque(A.id, 'evento'))[0] === aMover);
  try {
    await fuente.query(`UPDATE archivos SET bloque_galeria = 'talleres' WHERE id = $1`, [docDeA.id]);
    afirmar('bloques · la base de datos rechaza un documento con bloque', false, 'lo guardó');
  } catch (e: any) {
    afirmar('bloques · la base de datos rechaza un documento con bloque', e?.constraint === 'chk_archivos_bloque_galeria', String(e));
  }

  // ─── Medios reducidos (GET /medios/:nombre?ancho=) ──────────────────
  const { rutaDeMedioReducido } = await import('../src/common/almacenamiento');
  const jpegMedio = await sharp({ create: { width: 1600, height: 1200, channels: 3, background: '#3366cc' } }).jpeg().toBuffer();
  const formularioJpeg = new FormData();
  formularioJpeg.append('archivo', new Blob([jpegMedio], { type: 'image/jpeg' }), 'grande.jpg');
  const rutaGrande = (await http('POST', '/medios', { token: ADMIN, formulario: formularioJpeg })).json.datos.ruta as string;
  const pedirMedio = async (ruta: string, consulta = '') => {
    const r = await fetch(`${base}${ruta}${consulta}`);
    const datos = Buffer.from(await r.arrayBuffer());
    const imagen = r.ok ? await sharp(datos).metadata().catch(() => null) : null;
    return {
      estado: r.status, tipo: r.headers.get('content-type') ?? '', bytes: datos.length,
      ancho: imagen?.width, cache: r.headers.get('cache-control') ?? '',
    };
  };
  const original = await pedirMedio(rutaGrande);
  const reducida = await pedirMedio(rutaGrande, '?ancho=240');
  afirmar('medios reducidos · sin ancho se sirve el original',
    original.estado === 200 && original.tipo.startsWith('image/jpeg') && original.ancho === 1600, JSON.stringify(original));
  afirmar('medios reducidos · con ancho=240 llega un WebP de 240 px, más liviano y con caché permanente',
    reducida.estado === 200 && reducida.tipo.startsWith('image/webp') && reducida.ancho === 240 &&
      reducida.bytes < original.bytes / 4 && reducida.cache.includes('immutable'),
    `${JSON.stringify(reducida)} · original ${original.bytes} bytes`);
  afirmar('medios reducidos · queda guardado para la próxima vez', existsSync(rutaDeMedioReducido(rutaGrande, 240)));
  afirmar('medios reducidos · nunca agranda', (await pedirMedio(rutaGrande, '?ancho=1920')).ancho === 1600);
  await comprobar('medios reducidos · un ancho que no es de la lista', 400, http('GET', `${rutaGrande}?ancho=500`));
  await comprobar('medios reducidos · el de un medio que no existe', 404,
    http('GET', '/medios/00000000-0000-4000-8000-000000000000.jpg?ancho=240'));
  const svg = (await subirMedio('vector.svg', 'image/svg+xml', 2 * KB)).json.datos.ruta as string;
  afirmar('medios reducidos · un SVG se sirve tal cual', (await pedirMedio(svg, '?ancho=240')).tipo.startsWith('image/svg+xml'));
  const roto = (await subirMedio('roto.png', 'image/png', 10 * KB)).json.datos.ruta as string;
  const rotoReducido = await pedirMedio(roto, '?ancho=240');
  afirmar('medios reducidos · una imagen que no se puede reducir se sirve tal cual',
    rotoReducido.estado === 200 && rotoReducido.tipo.startsWith('image/png'), JSON.stringify(rotoReducido));
  // Al dejar de usarse, el medio se borra con sus versiones reducidas.
  await http('PUT', '/contenido', { token: ADMIN, cuerpo: { 'medio.inicio.portada': rutaGrande } });
  await http('PUT', '/contenido', { token: ADMIN, cuerpo: { 'medio.inicio.portada': null } });
  afirmar('medios reducidos · se borran con su medio',
    !existsSync(rutaDeMedioReducido(rutaGrande, 240)) && !existsSync(rutaDeMedioReducido(rutaGrande, 1920)) &&
      (await pedirMedio(rutaGrande)).estado === 404);

  // ─── Sala en vivo (preguntas y estrellas de cada exposición) ────────
  const { MAXIMO_PREGUNTAS_POR_PERSONA, MENSAJE_SALA_CERRADA } = await import('../src/modulos/vivo/vivo.service');
  const VA = await crearExposicion(A.id, expo.id);
  const VA2 = await crearExposicion(A.id, null);
  const VB = await crearExposicion(B.id, null);
  const VC = await crearExposicion(C.id, expoC.id);
  const D1 = '11111111-1111-4111-8111-111111111111';
  const D2 = '22222222-2222-4222-8222-222222222222';
  const D3 = '33333333-3333-4333-8333-333333333333';
  const sala = (id: number, opciones: { token?: string; dispositivo?: string } = {}) =>
    http('GET', `/vivo/exposiciones/${id}`, opciones);
  const preguntar = (id: number, cuerpo: Record<string, unknown> | string, dispositivo?: string, captcha?: string | null) =>
    http('POST', `/vivo/exposiciones/${id}/preguntas`, {
      dispositivo, captcha, cuerpo: typeof cuerpo === 'string' ? { texto: cuerpo } : cuerpo,
    });
  const estrella = (metodo: 'PUT' | 'DELETE', id: number, dispositivo?: string, captcha?: string | null) =>
    http(metodo, `/vivo/exposiciones/${id}/estrella`, { dispositivo, captcha });
  const abrirSala = (id: number, abierta: unknown, token?: string) =>
    http('PATCH', `/vivo/exposiciones/${id}/sala`, { token, cuerpo: { abierta } });
  const moderar = (id: number, estado: string, token?: string) =>
    http('PATCH', `/vivo/preguntas/${id}`, { token, cuerpo: { estado } });
  const sinHuella = (r: Respuesta) => JSON.stringify(r.json).indexOf('dispositivo') === -1;

  afirmar('vivo · una exposición nace con la sala cerrada', VA.salaAbierta === false);
  await comprobar('vivo · el visitante ve la sala cerrada, vacía y sin caché', 200, sala(VA.id, { dispositivo: D1 }),
    (r) => r.json.datos.salaAbierta === false && r.json.datos.estrellas === 0 && r.json.datos.preguntas.length === 0 &&
      r.json.datos.miEstrella === false && r.json.datos.preguntasRestantes === MAXIMO_PREGUNTAS_POR_PERSONA &&
      r.cabeceras.get('cache-control') === 'no-store');
  await comprobar('vivo · con la sala cerrada no se pregunta', 400, preguntar(VA.id, '¿Hola?', D1),
    (r) => r.json.error?.mensaje === MENSAJE_SALA_CERRADA);
  await comprobar('vivo · con la sala cerrada no se da la estrella', 400, estrella('PUT', VA.id, D1));
  await comprobar('vivo · el visitante no abre la sala', 401, abrirSala(VA.id, true));
  await comprobar('vivo · el expositor no abre la de una exposición ajena', 403, abrirSala(VA2.id, true, EXPO));
  await comprobar('vivo · el expositor de otra edición no abre la sala', 403, abrirSala(VA.id, true, EXPOC));
  await comprobar('vivo · el tallerista no abre la sala', 403, abrirSala(VA.id, true, TALL));
  await comprobar('vivo · el organizador no abre la de otra edición', 403, abrirSala(VB.id, true, ORG));
  await comprobar('vivo · el organizador sin edición no abre ninguna', 403, abrirSala(VA.id, true, ORGSIN));
  await comprobar('vivo · abrir con algo que no es verdadero o falso', 400, abrirSala(VA.id, 'si', EXPO));
  await comprobar('vivo · abrir una exposición que no existe', 404, abrirSala(999999, true, ADMIN));
  await comprobar('vivo · el PATCH general de la exposición no abre la sala', 400,
    http('PATCH', `/exposiciones/${VA.id}`, { token: ADMIN, cuerpo: { salaAbierta: true } }));
  await comprobar('vivo · el expositor asignado abre la sala de su exposición', 200, abrirSala(VA.id, true, EXPO),
    (r) => r.json.datos.salaAbierta === true);
  await comprobar('vivo · el organizador abre una de su edición', 200, abrirSala(VA2.id, true, ORG));
  await comprobar('vivo · el administrador abre una de cualquier edición', 200, abrirSala(VB.id, true, ADMIN));
  await comprobar('vivo · la exposición dice que su sala está abierta', 200, http('GET', `/exposiciones/${VA.id}`),
    (r) => r.json.datos.salaAbierta === true);

  // Preguntas: sin cuenta, con captcha y como mucho tres por navegador.
  await comprobar('vivo · el visitante pregunta, sin nombre y sin los espacios de los extremos', 201,
    preguntar(VA.id, '  ¿Qué base de datos usaron?  ', D1),
    (r) => r.json.datos.texto === '¿Qué base de datos usaron?' && r.json.datos.nombre === null &&
      r.json.datos.estado === 'visible' && sinHuella(r));
  await comprobar('vivo · pregunta con nombre', 201, preguntar(VA.id, { texto: '¿Y el despliegue?', nombre: ' Ana ' }, D1),
    (r) => r.json.datos.nombre === 'Ana');
  await comprobar('vivo · un nombre en blanco queda anónimo', 201, preguntar(VA.id, { texto: '¿Y las pruebas?', nombre: '   ' }, D1),
    (r) => r.json.datos.nombre === null);
  await comprobar(`vivo · la pregunta ${MAXIMO_PREGUNTAS_POR_PERSONA + 1} del mismo navegador`, 409, preguntar(VA.id, 'Una más', D1));
  await comprobar('vivo · otro navegador sí pregunta', 201, preguntar(VA.id, 'Pregunta de otra persona', D2));
  const simultaneas = await Promise.all([1, 2, 3, 4, 5].map((n) => preguntar(VA.id, `Simultánea ${n}`, D3)));
  const estadosSimultaneas = simultaneas.map((r) => r.estado).sort();
  afirmar(`vivo · 5 preguntas simultáneas del mismo navegador: entran ${MAXIMO_PREGUNTAS_POR_PERSONA}`,
    estadosSimultaneas.filter((e) => e === 201).length === MAXIMO_PREGUNTAS_POR_PERSONA &&
      estadosSimultaneas.every((e) => e === 201 || e === 409),
    `estados: ${estadosSimultaneas.join(', ')}`);
  await comprobar('vivo · preguntar sin identificador de navegador', 400, preguntar(VA.id, 'Sin identificador'));
  await comprobar('vivo · preguntar con un identificador que no es un UUID', 400, preguntar(VA.id, 'Identificador raro', 'abc'));
  await comprobar('vivo · preguntar sin captcha', 400, preguntar(VA.id, 'Sin captcha', D2, null));
  await comprobar('vivo · pregunta en blanco', 400, preguntar(VA.id, '   ', D2));
  await comprobar('vivo · pregunta de 201 caracteres', 400, preguntar(VA.id, 'x'.repeat(201), D2));
  await comprobar('vivo · pregunta de 200 caracteres', 201, preguntar(VA.id, 'x'.repeat(200), D2));
  await comprobar('vivo · nombre de 36 caracteres', 400, preguntar(VA.id, { texto: 'Nombre largo', nombre: 'x'.repeat(36) }, D2));
  await comprobar('vivo · quien pregunta no fija el estado', 400, preguntar(VA.id, { texto: 'Ya respondida', estado: 'respondida' }, D2));
  const enOrden = (preguntas: any[]) => preguntas.every((p, i) => i === 0 || preguntas[i - 1].id < p.id);
  await comprobar('vivo · la sala lista las preguntas en orden cronológico, sin la huella del navegador', 200,
    sala(VA.id, { dispositivo: D1 }),
    (r) => r.json.datos.preguntas.length === 8 && enOrden(r.json.datos.preguntas) &&
      r.json.datos.preguntasRestantes === 0 && sinHuella(r));
  const huellas = await fuente.query('SELECT DISTINCT dispositivo FROM preguntas WHERE fk_exposicion = $1', [VA.id]);
  afirmar('vivo · la base de datos guarda la huella del navegador, no su identificador',
    huellas.length === 3 && huellas.every((h: any) => /^[0-9a-f]{64}$/.test(h.dispositivo) && ![D1, D2, D3].includes(h.dispositivo)),
    JSON.stringify(huellas));

  // Estrellas: una por navegador y exposición.
  await comprobar('vivo · el visitante da su estrella', 200, estrella('PUT', VA.id, D1),
    (r) => r.json.datos.estrellas === 1 && r.json.datos.miEstrella === true);
  await comprobar('vivo · darla otra vez no suma', 200, estrella('PUT', VA.id, D1), (r) => r.json.datos.estrellas === 1);
  const estrellasSimultaneas = await Promise.all([1, 2, 3, 4, 5].map(() => estrella('PUT', VA.id, D2)));
  afirmar('vivo · 5 estrellas simultáneas del mismo navegador suman una',
    estrellasSimultaneas.every((r) => r.estado === 200) && (await sala(VA.id)).json.datos.estrellas === 2,
    `estados: ${estrellasSimultaneas.map((r) => r.estado).join(', ')}`);
  await comprobar('vivo · dar la estrella sin captcha', 400, estrella('PUT', VA.id, D3, null));
  await comprobar('vivo · dar la estrella sin identificador de navegador', 400, estrella('PUT', VA.id));
  await comprobar('vivo · quitarla no pide captcha', 200, estrella('DELETE', VA.id, D2, null),
    (r) => r.json.datos.estrellas === 1 && r.json.datos.miEstrella === false);
  await comprobar('vivo · la sala dice si este navegador dio su estrella', 200, sala(VA.id, { dispositivo: D1 }),
    (r) => r.json.datos.miEstrella === true && r.json.datos.estrellas === 1);
  await comprobar('vivo · sin identificador, la sala se ve igual', 200, sala(VA.id),
    (r) => r.json.datos.miEstrella === false && r.json.datos.preguntasRestantes === MAXIMO_PREGUNTAS_POR_PERSONA);

  // Moderación: la persona asignada, el organizador de su edición y el administrador.
  const [primera, segunda] = (await sala(VA.id)).json.datos.preguntas;
  const enB = (await preguntar(VB.id, 'Pregunta en la edición B', D1)).json.datos;
  await comprobar('vivo · el visitante no modera', 401, moderar(primera.id, 'oculta'));
  await comprobar('vivo · el expositor de otra exposición no modera', 403, moderar(primera.id, 'oculta', EXPOC));
  await comprobar('vivo · el tallerista no modera', 403, moderar(primera.id, 'oculta', TALL));
  await comprobar('vivo · el organizador no modera las de otra edición', 403, moderar(enB.id, 'oculta', ORG));
  await comprobar('vivo · un estado que no existe', 400, moderar(primera.id, 'borrada', EXPO));
  await comprobar('vivo · una pregunta que no existe', 404, moderar(999999, 'oculta', ADMIN));
  await comprobar('vivo · el expositor oculta una pregunta de su sala', 200, moderar(primera.id, 'oculta', EXPO),
    (r) => r.json.datos.estado === 'oculta' && r.json.datos.id === primera.id && sinHuella(r));
  await comprobar('vivo · el público ya no ve la oculta', 200, sala(VA.id),
    (r) => !r.json.datos.preguntas.some((p: any) => p.id === primera.id));
  await comprobar('vivo · quien modera sí la ve', 200, sala(VA.id, { token: EXPO }),
    (r) => r.json.datos.preguntas.some((p: any) => p.id === primera.id && p.estado === 'oculta'));
  const otraEdicion = await crearEdicion('Verif vivo');
  const orgOtra = await crearUsuario('org-vivo@verif.cl', 'organizador', otraEdicion.id);
  await comprobar('vivo · el organizador de otra edición no ve las ocultas', 200, sala(VA.id, { token: orgOtra.correo }),
    (r) => !r.json.datos.preguntas.some((p: any) => p.id === primera.id));
  await comprobar('vivo · el organizador de la edición marca una como respondida', 200, moderar(segunda.id, 'respondida', ORG));
  await comprobar('vivo · el público ve las respondidas', 200, sala(VA.id),
    (r) => r.json.datos.preguntas.some((p: any) => p.id === segunda.id && p.estado === 'respondida'));
  await comprobar('vivo · el administrador modera en cualquier edición', 200, moderar(enB.id, 'respondida', ADMIN));

  // Al cerrar: nada nuevo entra, lo que había sigue a la vista y se sigue moderando.
  await comprobar('vivo · el expositor cierra su sala', 200, abrirSala(VA.id, false, EXPO), (r) => r.json.datos.salaAbierta === false);
  await comprobar('vivo · con la sala ya cerrada no se pregunta', 400, preguntar(VA.id, 'Llego tarde', D2));
  await comprobar('vivo · con la sala ya cerrada no se quita la estrella', 400, estrella('DELETE', VA.id, D1));
  // Siete: la primera sigue oculta.
  await comprobar('vivo · con la sala cerrada se ven las preguntas y las estrellas', 200, sala(VA.id),
    (r) => r.json.datos.salaAbierta === false && r.json.datos.preguntas.length === 7 && r.json.datos.estrellas === 1);
  await comprobar('vivo · con la sala cerrada se sigue moderando', 200, moderar(primera.id, 'visible', EXPO));

  // Ediciones privadas: la sala no existe para quien no puede ver la exposición.
  await abrirSala(VC.id, true, ADMIN);
  await comprobar('vivo · el visitante no ve la sala de una edición privada', 404, sala(VC.id));
  await comprobar('vivo · el visitante no pregunta en una edición privada', 404, preguntar(VC.id, '¿Hola?', D1));
  await comprobar('vivo · el visitante no da estrellas en una edición privada', 404, estrella('PUT', VC.id, D1));
  await comprobar('vivo · el expositor asignado ve su sala en una edición privada', 200, sala(VC.id, { token: EXPOC }));
  await comprobar('vivo · el expositor asignado abre y cierra su sala en una edición privada', 200, abrirSala(VC.id, false, EXPOC));
  await comprobar('vivo · el organizador ve la sala de una edición privada', 200, sala(VC.id, { token: ORG }));
  await comprobar('vivo · la sala de una exposición que no existe', 404, sala(999999));

  // Estadísticas: preguntas, respondidas y estrellas de cada exposición.
  await comprobar('vivo · las estadísticas traen la participación de cada exposición', 200,
    http('GET', '/estadisticas', { token: ADMIN }),
    (r) => {
      const fila = r.json.datos.vivo.find((v: any) => v.fkExposicion === VA.id);
      const vacia = r.json.datos.vivo.find((v: any) => v.fkExposicion === VA2.id);
      return fila?.fkWorkshop === A.id && fila.titulo === VA.titulo && fila.preguntas === 8 &&
        fila.respondidas === 1 && fila.estrellas === 1 && vacia?.preguntas === 0 && vacia.estrellas === 0;
    });

  // Las preguntas y las estrellas caen con su exposición.
  await estrella('PUT', VB.id, D1);
  await http('DELETE', `/exposiciones/${VB.id}`, { token: ADMIN });
  const restos = await fuente.query(
    `SELECT (SELECT count(*)::int FROM preguntas WHERE fk_exposicion = $1) AS p,
            (SELECT count(*)::int FROM estrellas WHERE fk_exposicion = $1) AS e`, [VB.id]);
  afirmar('vivo · borrar la exposición borra sus preguntas y estrellas', restos[0].p === 0 && restos[0].e === 0, JSON.stringify(restos[0]));
  try {
    await fuente.query(`UPDATE preguntas SET estado = 'borrada' WHERE id = $1`, [primera.id]);
    afirmar('vivo · la base de datos rechaza un estado que no existe', false, 'lo guardó');
  } catch (e: any) {
    afirmar('vivo · la base de datos rechaza un estado que no existe', e?.constraint === 'chk_preguntas_estado', String(e));
  }
  try {
    await fuente.query('INSERT INTO estrellas (fk_exposicion, dispositivo) SELECT fk_exposicion, dispositivo FROM estrellas WHERE fk_exposicion = $1', [VA.id]);
    afirmar('vivo · la base de datos rechaza dos estrellas del mismo navegador', false, 'lo guardó');
  } catch (e: any) {
    afirmar('vivo · la base de datos rechaza dos estrellas del mismo navegador',
      e?.constraint === 'estrellas_fk_exposicion_dispositivo_key', String(e));
  }

  // ─── Organización previa: colaboradores, equipos, tareas y tablero ──
  const { MAXIMO_EQUIPOS } = await import('../src/modulos/organizacion/entidades/equipo.entidad');
  // La organización de otra edición, para comprobar que una no ve la otra.
  const EO = await crearEdicion('Verif organizacion');
  const orgE = await crearUsuario('org-e@verif.cl', 'organizador', EO.id);
  const ORGE = orgE.correo;

  // El colaborador: una cuenta vinculada a una edición, fuera del tope de organizadores.
  await comprobar('colaborador · el alta exige una edición vinculada', 400,
    http('POST', '/usuarios', { token: ADMIN, cuerpo: { nombreApellido: 'Cola Sin', correo: 'colsin@verif.cl', rol: 'colaborador' } }));
  await comprobar(`colaborador · no cuenta para el tope de organizadores (B ya tiene ${MAXIMO_ORGANIZADORES})`, 201,
    http('POST', '/usuarios', { token: ADMIN, cuerpo: { nombreApellido: 'Cola Be', correo: 'colb@verif.cl', rol: 'colaborador', fkWorkshop: B.id } }));
  afirmar('organizador · el tope de organizadores por edición sigue en 4', MAXIMO_ORGANIZADORES === 4, `tope=${MAXIMO_ORGANIZADORES}`);
  const col1 = await crearUsuario('col1@verif.cl', 'colaborador', A.id);
  const col2 = await crearUsuario('col2@verif.cl', 'colaborador', A.id);
  const col3 = await crearUsuario('col3@verif.cl', 'colaborador', A.id);
  const colE = await crearUsuario('cole@verif.cl', 'colaborador', EO.id);
  afirmar('colaborador · el alta lo vincula a su edición', col1?.fkWorkshop === A.id && colE?.fkWorkshop === EO.id,
    `col1=${col1?.fkWorkshop} colE=${colE?.fkWorkshop}`);
  const COL1 = col1.correo, COL2 = col2.correo, COL3 = col3.correo, COLE = colE.correo;

  // Ser colaborador no da nada del sitio público.
  await comprobar('colaborador · modificar su edición', 403, http('PATCH', `/workshops/${A.id}`, { token: COL1, cuerpo: { lugar: 'Otro' } }));
  await comprobar('colaborador · GET /workshops/todas', 403, http('GET', '/workshops/todas', { token: COL1 }));
  await comprobar('colaborador · GET /usuarios', 403, http('GET', '/usuarios', { token: COL1 }));
  await comprobar('colaborador · GET /postulaciones', 403, http('GET', '/postulaciones', { token: COL1 }));
  await comprobar('colaborador · GET /workshops/inscripciones', 403, http('GET', '/workshops/inscripciones', { token: COL1 }));
  await comprobar('colaborador · GET /estadisticas', 403, http('GET', '/estadisticas', { token: COL1 }));
  await comprobar('colaborador · inscritos de un taller de su edición', 403, inscritosDe(TA.id, COL1));
  await comprobar('colaborador · crear un taller en su edición', 403,
    http('POST', '/talleres', { token: COL1, cuerpo: { nomTalleristas: 'Tal Ler', titulo: 'Taller de prueba', descripcion: 'Resumen', fkWorkshop: A.id, maxCupos: 3 } }));
  await comprobar('colaborador · foto a la galería de su edición', 403,
    http('POST', '/archivos', { token: COL1, formulario: formulario({ fkWorkshop: String(A.id), enGaleria: 'true', bloqueGaleria: 'evento' }, 'foto.png', 'image/png') }));
  await comprobar('colaborador · subir un medio', 403, http('POST', '/medios', { token: COL1, formulario: formulario({}, 'foto.png', 'image/png') }));
  await comprobar('colaborador · PUT /contenido', 403, http('PUT', '/contenido', { token: COL1, cuerpo: { 'inicio.historia': 'X' } }));
  await comprobar('colaborador · ve una edición pública', 200, http('GET', `/workshops/${A.slug}`, { token: COL1 }));

  // Equipos: los crean los organizadores de la edición, como mucho MAXIMO_EQUIPOS.
  const crearEquipo = (cuerpo: Record<string, unknown>, token?: string) => http('POST', '/organizacion/equipos', { token, cuerpo });
  await comprobar('equipos · el visitante no crea equipos', 401, crearEquipo({ fkWorkshop: A.id, nombre: 'Difusión' }));
  await comprobar('equipos · el colaborador no crea equipos', 403, crearEquipo({ fkWorkshop: A.id, nombre: 'Difusión' }, COL1));
  await comprobar('equipos · el expositor no crea equipos', 403, crearEquipo({ fkWorkshop: A.id, nombre: 'Difusión' }, EXPO));
  await comprobar('equipos · el organizador no crea equipos en otra edición', 404, crearEquipo({ fkWorkshop: EO.id, nombre: 'Difusión' }, ORG));
  await comprobar('equipos · el organizador sin edición no crea equipos', 404, crearEquipo({ fkWorkshop: A.id, nombre: 'Difusión' }, ORGSIN));
  const difusion = (await comprobar('equipos · el organizador crea un equipo en su edición', 201,
    crearEquipo({ fkWorkshop: A.id, nombre: 'Difusión', descripcion: '  Redes y prensa  ' }, ORG),
    (r) => r.json.datos.nombre === 'Difusión' && r.json.datos.descripcion === 'Redes y prensa')).json.datos;
  await comprobar('equipos · el nombre no se repite en la edición (sin distinguir mayúsculas)', 409,
    crearEquipo({ fkWorkshop: A.id, nombre: ' DIFUSIÓN ' }, ORG));
  await comprobar('equipos · un nombre de un carácter', 400, crearEquipo({ fkWorkshop: A.id, nombre: 'X' }, ORG));
  await comprobar('equipos · una edición que no existe', 404, crearEquipo({ fkWorkshop: 999999, nombre: 'Fantasma' }, ADMIN));
  const difusionE = (await comprobar('equipos · el mismo nombre en otra edición sí', 201,
    crearEquipo({ fkWorkshop: EO.id, nombre: 'Difusión' }, ORGE))).json.datos;
  const logistica = (await crearEquipo({ fkWorkshop: A.id, nombre: 'Logística' }, ADMIN)).json.datos;
  const altasEquipos: number[] = [];
  for (let n = 3; n <= MAXIMO_EQUIPOS; n++) {
    altasEquipos.push((await crearEquipo({ fkWorkshop: A.id, nombre: `Equipo ${n}` }, ORG)).estado);
  }
  afirmar(`equipos · la organización de A llega a ${MAXIMO_EQUIPOS} equipos`, altasEquipos.every((e) => e === 201), `estados=${altasEquipos}`);
  await comprobar(`equipos · un equipo de más (tope ${MAXIMO_EQUIPOS})`, 409, crearEquipo({ fkWorkshop: A.id, nombre: 'Uno más' }, ORG));
  // A la vez: con la edición bloqueada entran justo los que caben (E ya tiene uno).
  const carreraEquipos = await Promise.all(Array.from({ length: MAXIMO_EQUIPOS + 2 }, (_, n) =>
    crearEquipo({ fkWorkshop: EO.id, nombre: `Carrera ${n}` }, ORGE)));
  const entraronEquipos = carreraEquipos.filter((r) => r.estado === 201).length;
  afirmar(`equipos · ${MAXIMO_EQUIPOS + 2} altas simultáneas con ${MAXIMO_EQUIPOS - 1} huecos: entran justo ${MAXIMO_EQUIPOS - 1}`,
    entraronEquipos === MAXIMO_EQUIPOS - 1, `entraron=${entraronEquipos}`);

  const editarEquipo = (id: number, cuerpo: Record<string, unknown>, token: string) =>
    http('PATCH', `/organizacion/equipos/${id}`, { token, cuerpo });
  await comprobar('equipos · el organizador renombra un equipo de su edición', 200,
    editarEquipo(logistica.id, { nombre: 'Logística y espacios' }, ORG), (r) => r.json.datos.nombre === 'Logística y espacios');
  await comprobar('equipos · renombrarlo como otro de la edición', 409, editarEquipo(logistica.id, { nombre: 'difusión' }, ORG));
  await comprobar('equipos · quitarle el nombre', 400, editarEquipo(logistica.id, { nombre: null }, ORG));
  await comprobar('equipos · el colaborador no edita equipos', 403, editarEquipo(logistica.id, { descripcion: 'Mía' }, COL1));
  await comprobar('equipos · el organizador no edita equipos de otra edición', 404, editarEquipo(difusionE.id, { descripcion: 'Ajena' }, ORG));

  // Asignar: solo colaboradores de la misma edición, y en un solo equipo a la vez.
  const asignarEquipo = (persona: number, fkEquipo: number | null, token: string) =>
    http('PATCH', `/organizacion/colaboradores/${persona}`, { token, cuerpo: { fkEquipo } });
  await comprobar('equipos · el organizador pone a un colaborador de su edición en un equipo', 200,
    asignarEquipo(col1.id, difusion.id, ORG), (r) => r.json.datos.fkEquipo === difusion.id);
  await comprobar('equipos · el administrador también', 200, asignarEquipo(col2.id, logistica.id, ADMIN));
  await comprobar('equipos · el colaborador no se asigna a sí mismo', 403, asignarEquipo(col3.id, difusion.id, COL3));
  await comprobar('equipos · un organizador no forma parte de un equipo', 400, asignarEquipo(orgA.id, difusion.id, ADMIN));
  await comprobar('equipos · un tallerista no forma parte de un equipo', 400, asignarEquipo(tall.id, difusion.id, ORG));
  await comprobar('equipos · a un equipo de otra edición', 400, asignarEquipo(col3.id, difusionE.id, ADMIN));
  await comprobar('equipos · el organizador no asigna colaboradores de otra edición', 403, asignarEquipo(colE.id, difusionE.id, ORG));
  await comprobar('equipos · una cuenta que no existe', 404, asignarEquipo(999999, difusion.id, ADMIN));
  await comprobar('equipos · sin decir el equipo', 400, http('PATCH', `/organizacion/colaboradores/${col3.id}`, { token: ORG, cuerpo: {} }));
  await asignarEquipo(col3.id, difusion.id, ORG);
  await comprobar('equipos · pasar a otro equipo', 200, asignarEquipo(col3.id, logistica.id, ORG));
  const filaCol3 = await usuarios.findOne({ where: { id: col3.id } });
  afirmar('equipos · pasar a otro equipo lo saca del anterior', filaCol3?.fkEquipo === logistica.id, `fk_equipo=${filaCol3?.fkEquipo}`);
  await asignarEquipo(col3.id, null, ORG);

  // Tareas: las definen los organizadores; las avanzan los colaboradores del equipo.
  const crearTarea = (cuerpo: Record<string, unknown>, token: string) => http('POST', '/organizacion/tareas', { token, cuerpo });
  const T1 = (await comprobar('tareas · el organizador define una tarea de un equipo de su edición', 201,
    crearTarea({ fkEquipo: difusion.id, titulo: 'Afiche', descripcion: 'Diseño del afiche', plazo: '2020-10-01' }, ORG),
    (r) => r.json.datos.estado === 'pendiente' && r.json.datos.plazo === '2020-10-01' && r.json.datos.fechaCompletada === null)).json.datos;
  const T2 = (await crearTarea({ fkEquipo: difusion.id, titulo: 'Publicar en redes', plazo: '2999-01-01' }, ORG)).json.datos;
  const TLOG = (await crearTarea({ fkEquipo: logistica.id, titulo: 'Reservar salas', descripcion: 'Solo de Logística', plazo: '2999-01-01' }, ADMIN)).json.datos;
  await comprobar('tareas · el colaborador no define tareas', 403, crearTarea({ fkEquipo: difusion.id, titulo: 'Mía', plazo: '2999-01-01' }, COL1));
  await comprobar('tareas · el organizador no define tareas en otra edición', 404,
    crearTarea({ fkEquipo: difusionE.id, titulo: 'Ajena', plazo: '2999-01-01' }, ORG));
  await comprobar('tareas · sin plazo', 400, crearTarea({ fkEquipo: difusion.id, titulo: 'Sin plazo' }, ORG));
  await comprobar('tareas · un plazo que no existe', 400, crearTarea({ fkEquipo: difusion.id, titulo: 'Mal plazo', plazo: '2026-02-30' }, ORG));
  await comprobar('tareas · un plazo con hora', 400, crearTarea({ fkEquipo: difusion.id, titulo: 'Con hora', plazo: '2026-10-01T10:00:00' }, ORG));
  await comprobar('tareas · el estado no va en la definición', 400,
    crearTarea({ fkEquipo: difusion.id, titulo: 'Ya hecha', plazo: '2999-01-01', estado: 'completada' }, ORG));
  const editarTarea = (id: number, cuerpo: Record<string, unknown>, token: string) =>
    http('PATCH', `/organizacion/tareas/${id}`, { token, cuerpo });
  await comprobar('tareas · el organizador cambia el plazo', 200, editarTarea(T2.id, { plazo: '2999-02-01' }, ORG),
    (r) => r.json.datos.plazo === '2999-02-01' && r.json.datos.titulo === 'Publicar en redes');
  await comprobar('tareas · el colaborador no cambia la definición', 403, editarTarea(T1.id, { plazo: '2999-01-01' }, COL1));
  await comprobar('tareas · el estado no se cambia por la definición', 400, editarTarea(T1.id, { estado: 'completada' }, ORG));

  const avanzar = (id: number, cuerpo: Record<string, unknown>, token?: string) =>
    http('PATCH', `/organizacion/tareas/${id}/avance`, { token, cuerpo });
  await comprobar('tareas · el visitante no avanza tareas', 401, avanzar(T1.id, { estado: 'en-curso' }));
  await comprobar('tareas · el colaborador avanza una tarea de su equipo', 200, avanzar(T1.id, { estado: 'en-curso' }, COL1),
    (r) => r.json.datos.estado === 'en-curso' && r.json.datos.fechaCompletada === null);
  await comprobar('tareas · al completarla queda cuándo', 200, avanzar(T1.id, { estado: 'completada' }, COL1),
    (r) => r.json.datos.estado === 'completada' && r.json.datos.fechaCompletada !== null);
  await comprobar('tareas · al reabrirla se borra cuándo', 200, avanzar(T1.id, { estado: 'pendiente' }, COL1),
    (r) => r.json.datos.fechaCompletada === null);
  await avanzar(T1.id, { estado: 'completada' }, COL1);
  await comprobar('tareas · el colaborador no avanza tareas de otro equipo', 403, avanzar(TLOG.id, { estado: 'en-curso' }, COL1));
  await comprobar('tareas · el colaborador sin equipo no avanza tareas', 403, avanzar(TLOG.id, { estado: 'en-curso' }, COL3));
  await comprobar('tareas · el colaborador de otra edición no las ve', 404, avanzar(TLOG.id, { estado: 'en-curso' }, COLE));
  await comprobar('tareas · el organizador de otra edición no las ve', 404, avanzar(TLOG.id, { estado: 'en-curso' }, ORGE));
  await comprobar('tareas · el expositor no avanza tareas', 403, avanzar(TLOG.id, { estado: 'en-curso' }, EXPO));
  await comprobar('tareas · el organizador avanza las de su edición', 200, avanzar(TLOG.id, { estado: 'en-curso' }, ORG));
  await comprobar('tareas · un estado que no existe', 400, avanzar(T2.id, { estado: 'hecha' }, COL1));
  await comprobar('tareas · un estado nulo', 400, avanzar(T2.id, { estado: null }, COL1));
  await comprobar('tareas · un avance vacío', 400, avanzar(T2.id, {}, COL1));
  await comprobar('tareas · el responsable es del equipo', 200, avanzar(T2.id, { fkResponsable: col1.id }, COL1),
    (r) => r.json.datos.fkResponsable === col1.id);
  await comprobar('tareas · el responsable no es del equipo', 400, avanzar(T2.id, { fkResponsable: col2.id }, COL1));
  await comprobar('tareas · el colaborador no las borra', 403, http('DELETE', `/organizacion/tareas/${T2.id}`, { token: COL1 }));

  // Tablero: todos los de la organización de la edición ven el progreso; el detalle, solo cada equipo y quien lo gestiona.
  const tablero = (workshopId: number, token?: string) => http('GET', `/organizacion/ediciones/${workshopId}`, { token });
  await comprobar('tablero · el visitante no lo ve', 401, tablero(A.id));
  await comprobar('tablero · el expositor no lo ve', 403, tablero(A.id, EXPO));
  await comprobar('tablero · el colaborador no ve el de otra edición', 404, tablero(EO.id, COL1));
  await comprobar('tablero · el organizador no ve el de otra edición', 404, tablero(EO.id, ORG));
  await comprobar('tablero · el organizador sin edición no ve ninguno', 404, tablero(A.id, ORGSIN));
  await comprobar('tablero · una edición que no existe', 404, tablero(999999, ADMIN));
  const delCol1 = (await comprobar('tablero · el colaborador ve el de su edición, con todos sus equipos', 200, tablero(A.id, COL1),
    (r) => r.json.datos.edicion.id === A.id && r.json.datos.equipos.length === MAXIMO_EQUIPOS)).json.datos;
  const suyo = delCol1?.equipos?.find((e: any) => e.id === difusion.id);
  const ajeno = delCol1?.equipos?.find((e: any) => e.id === logistica.id);
  afirmar('tablero · de su equipo ve quiénes lo forman y el detalle de las tareas',
    !!suyo && suyo.integrantes?.some((i: any) => i.id === col1.id) &&
      suyo.tareas.some((t: any) => t.id === T1.id && t.descripcion === 'Diseño del afiche' && t.fechaCompletada) &&
      suyo.tareas.some((t: any) => t.id === T2.id && t.fkResponsable === col1.id),
    JSON.stringify(suyo));
  afirmar('tablero · de otro equipo ve cuántos lo forman y solo título, estado y plazo de sus tareas',
    !!ajeno && !('integrantes' in ajeno) && ajeno.miembros === 1 && ajeno.tareas.length === 1 &&
      Object.keys(ajeno.tareas[0]).sort().join() === 'estado,fkHito,id,plazo,titulo' && ajeno.tareas[0].estado === 'en-curso',
    JSON.stringify(ajeno));
  afirmar('tablero · el colaborador no recibe la lista de colaboradores', !!delCol1 && !('colaboradores' in delCol1));
  const ordenTareas = suyo?.tareas.map((t: any) => t.id).join();
  afirmar('tablero · las tareas, del plazo más cercano al más lejano', ordenTareas === `${T1.id},${T2.id}`, `orden=${ordenTareas}`);
  await comprobar('tablero · el colaborador sin equipo ve el progreso, sin el detalle de ninguno', 200, tablero(A.id, COL3),
    (r) => r.json.datos.equipos.every((e: any) => !('integrantes' in e) && e.tareas.every((t: any) => !('descripcion' in t))));
  await comprobar('tablero · el organizador ve el detalle de todos y a los colaboradores de su edición', 200, tablero(A.id, ORG),
    (r) => r.json.datos.equipos.every((e: any) => Array.isArray(e.integrantes)) &&
      r.json.datos.colaboradores.some((c: any) => c.id === col3.id && c.fkEquipo === null) &&
      r.json.datos.colaboradores.some((c: any) => c.id === col1.id && c.fkEquipo === difusion.id) &&
      !r.json.datos.colaboradores.some((c: any) => c.id === colE.id));
  await comprobar('tablero · el administrador ve el de cualquier edición', 200, tablero(EO.id, ADMIN),
    (r) => Array.isArray(r.json.datos.colaboradores) && r.json.datos.equipos.length === MAXIMO_EQUIPOS);

  // Las cuentas de los colaboradores: siempre con edición, y sin cambiar de rol ni de edición mientras estén en un equipo.
  await comprobar('usuarios · no cambia de rol a un colaborador con equipo', 409,
    http('PATCH', `/usuarios/${col1.id}`, { token: ADMIN, cuerpo: { rol: 'expositor' } }));
  await comprobar('usuarios · no cambia de edición a un colaborador con equipo', 409,
    http('PATCH', `/usuarios/${col1.id}`, { token: ADMIN, cuerpo: { fkWorkshop: B.id } }));
  await comprobar('usuarios · un colaborador no se queda sin edición', 400,
    http('PATCH', `/usuarios/${col3.id}`, { token: ADMIN, cuerpo: { fkWorkshop: null } }));
  const expoSinEdicion = await crearUsuario('expo-sin@verif.cl', 'expositor');
  await comprobar('usuarios · pasar a colaborador exige una edición', 400,
    http('PATCH', `/usuarios/${expoSinEdicion.id}`, { token: ADMIN, cuerpo: { rol: 'colaborador' } }));
  await comprobar('usuarios · sin equipo, el colaborador sí cambia de edición', 200,
    http('PATCH', `/usuarios/${col3.id}`, { token: ADMIN, cuerpo: { fkWorkshop: B.id } }), (r) => r.json.datos.fkWorkshop === B.id);
  await http('PATCH', `/usuarios/${col3.id}`, { token: ADMIN, cuerpo: { fkWorkshop: A.id } });
  await comprobar('usuarios · el equipo no se asigna desde Usuarios', 400,
    http('PATCH', `/usuarios/${col3.id}`, { token: ADMIN, cuerpo: { fkEquipo: difusion.id } }));
  await comprobar('usuarios · el listado trae el equipo de cada colaborador', 200,
    http('GET', '/usuarios?buscar=col1%40verif.cl', { token: ADMIN }),
    (r) => r.json.datos.elementos.length === 1 && r.json.datos.elementos[0].equipo?.nombre === 'Difusión');
  await comprobar('usuarios · el perfil del colaborador dice su equipo', 200, http('GET', '/auth/perfil', { token: COL1 }),
    (r) => r.json.datos.fkEquipo === difusion.id);

  // Al salir de su equipo deja de ser responsable de sus tareas, y ya no las avanza.
  await asignarEquipo(col1.id, null, ORG);
  const [responsableT2] = await fuente.query('SELECT fk_responsable FROM tareas WHERE id = $1', [T2.id]);
  afirmar('equipos · al salir de su equipo deja de ser responsable de sus tareas', responsableT2?.fk_responsable === null,
    JSON.stringify(responsableT2));
  await comprobar('equipos · fuera del equipo ya no avanza sus tareas', 403, avanzar(T2.id, { estado: 'en-curso' }, COL1));

  // Borrar un equipo se lleva sus tareas; borrar la edición, su organización entera.
  await comprobar('equipos · el colaborador no borra equipos', 403, http('DELETE', `/organizacion/equipos/${logistica.id}`, { token: COL2 }));
  await comprobar('equipos · el organizador no borra equipos de otra edición', 404,
    http('DELETE', `/organizacion/equipos/${difusionE.id}`, { token: ORG }));
  await comprobar('equipos · el organizador borra un equipo de su edición', 200,
    http('DELETE', `/organizacion/equipos/${logistica.id}`, { token: ORG }));
  const [restosEquipo] = await fuente.query(
    `SELECT (SELECT count(*)::int FROM tareas WHERE fk_equipo = $1) AS tareas,
            (SELECT fk_equipo FROM usuarios WHERE id = $2) AS equipo`, [logistica.id, col2.id]);
  afirmar('equipos · borrar un equipo borra sus tareas y deja a sus colaboradores sin equipo',
    restosEquipo?.tareas === 0 && restosEquipo?.equipo === null, JSON.stringify(restosEquipo));
  await comprobar('tareas · el organizador borra una tarea', 200, http('DELETE', `/organizacion/tareas/${T2.id}`, { token: ORG }));
  await comprobar('tareas · una tarea que no existe', 404, http('DELETE', `/organizacion/tareas/${T2.id}`, { token: ORG }));
  await asignarEquipo(colE.id, difusionE.id, ORGE);
  await crearTarea({ fkEquipo: difusionE.id, titulo: 'Tarea de E', plazo: '2999-01-01' }, ORGE);
  await http('DELETE', `/workshops/${EO.id}`, { token: ADMIN });
  const [restosE] = await fuente.query(
    `SELECT (SELECT count(*)::int FROM equipos WHERE fk_workshop = $1) AS equipos,
            (SELECT count(*)::int FROM tareas WHERE fk_equipo = $2) AS tareas,
            (SELECT fk_equipo FROM usuarios WHERE id = $3) AS equipo,
            (SELECT fk_workshop FROM usuarios WHERE id = $3) AS edicion`, [EO.id, difusionE.id, colE.id]);
  afirmar('equipos · borrar la edición borra sus equipos y sus tareas, y suelta a sus colaboradores',
    restosE?.equipos === 0 && restosE?.tareas === 0 && restosE?.equipo === null && restosE?.edicion === null, JSON.stringify(restosE));
  // Sin edición porque la suya se borró: lo demás de su cuenta se sigue cambiando.
  await comprobar('usuarios · el colaborador cuya edición se borró se desactiva', 200,
    http('PATCH', `/usuarios/${colE.id}`, { token: ADMIN, cuerpo: { estado: false } }),
    (r) => r.json.datos.estado === false && r.json.datos.fkWorkshop === null);
  await comprobar('usuarios · y se le cambia el nombre sin vincularle otra', 200,
    http('PATCH', `/usuarios/${colE.id}`, { token: ADMIN, cuerpo: { nombreApellido: 'Colaborador sin edición' } }),
    (r) => r.json.datos.nombreApellido === 'Colaborador sin edición');
  await comprobar('usuarios · vincularle otra edición lo deja como antes', 200,
    http('PATCH', `/usuarios/${colE.id}`, { token: ADMIN, cuerpo: { fkWorkshop: B.id, estado: true } }),
    (r) => r.json.datos.fkWorkshop === B.id && r.json.datos.estado === true);

  try {
    await fuente.query('UPDATE usuarios SET fk_equipo = $1 WHERE id = $2', [difusion.id, orgA.id]);
    afirmar('equipos · la base de datos rechaza un equipo para quien no es colaborador', false, 'lo guardó');
  } catch (e: any) {
    afirmar('equipos · la base de datos rechaza un equipo para quien no es colaborador',
      e?.constraint === 'chk_usuarios_equipo_colaborador', String(e));
  }
  try {
    await fuente.query(`UPDATE tareas SET estado = 'completada', fecha_completada = NULL WHERE id = $1`, [T1.id]);
    afirmar('tareas · la base de datos rechaza una completada sin fecha', false, 'lo guardó');
  } catch (e: any) {
    afirmar('tareas · la base de datos rechaza una completada sin fecha', e?.constraint === 'chk_tareas_completada', String(e));
  }

  // ─── Organización previa: hitos globales y copia de otra edición ────
  const { MAXIMO_HITOS } = await import('../src/modulos/organizacion/entidades/hito.entidad');
  const crearHito = (cuerpo: Record<string, unknown>, token?: string) => http('POST', '/organizacion/hitos', { token, cuerpo });
  const editarHito = (id: number, cuerpo: Record<string, unknown>, token: string) =>
    http('PATCH', `/organizacion/hitos/${id}`, { token, cuerpo });
  await comprobar('hitos · el visitante no crea hitos', 401, crearHito({ fkWorkshop: A.id, titulo: 'Lanzamiento', fecha: '2026-09-01' }));
  await comprobar('hitos · el colaborador no crea hitos', 403, crearHito({ fkWorkshop: A.id, titulo: 'Lanzamiento', fecha: '2026-09-01' }, COL1));
  await comprobar('hitos · el organizador no crea hitos en otra edición', 404,
    crearHito({ fkWorkshop: B.id, titulo: 'Lanzamiento', fecha: '2026-09-01' }, ORG));
  await comprobar('hitos · sin fecha', 400, crearHito({ fkWorkshop: A.id, titulo: 'Sin fecha' }, ORG));
  await comprobar('hitos · una fecha que no existe', 400, crearHito({ fkWorkshop: A.id, titulo: 'Mala fecha', fecha: '2026-13-01' }, ORG));
  const H1 = (await comprobar('hitos · el organizador crea un hito en su edición', 201,
    crearHito({ fkWorkshop: A.id, titulo: 'Lanzamiento de la difusión', fecha: '2026-09-01' }, ORG),
    (r) => r.json.datos.fecha === '2026-09-01' && r.json.datos.titulo === 'Lanzamiento de la difusión')).json.datos;
  const HB = (await crearHito({ fkWorkshop: B.id, titulo: 'Hito de B', fecha: '2026-09-01' }, ADMIN)).json.datos;
  const hitosDeA: any[] = [];
  for (let n = 2; n <= MAXIMO_HITOS; n++) {
    hitosDeA.push(await crearHito({ fkWorkshop: A.id, titulo: `Hito ${n}`, fecha: '2026-10-01' }, ORG));
  }
  afirmar(`hitos · la organización de A llega a ${MAXIMO_HITOS} hitos`, hitosDeA.every((r) => r.estado === 201),
    `estados=${hitosDeA.map((r) => r.estado)}`);
  await comprobar(`hitos · uno de más (tope ${MAXIMO_HITOS})`, 409, crearHito({ fkWorkshop: A.id, titulo: 'Uno más', fecha: '2026-10-01' }, ORG));
  await comprobar('hitos · el organizador cambia la fecha', 200, editarHito(H1.id, { fecha: '2026-09-15' }, ORG),
    (r) => r.json.datos.fecha === '2026-09-15');
  await comprobar('hitos · quitarle la fecha', 400, editarHito(H1.id, { fecha: null }, ORG));
  await comprobar('hitos · el organizador no edita los de otra edición', 404, editarHito(HB.id, { titulo: 'Ajeno' }, ORG));
  await comprobar('hitos · el colaborador no los edita', 403, editarHito(H1.id, { titulo: 'Mío' }, COL1));

  // Las tareas de cualquier equipo apuntan a un hito de su misma edición.
  const TH = (await comprobar('hitos · una tarea apunta a un hito de su edición', 201,
    crearTarea({ fkEquipo: difusion.id, titulo: 'Afiche final', plazo: '2026-09-10', fkHito: H1.id }, ORG),
    (r) => r.json.datos.fkHito === H1.id)).json.datos;
  const hito2 = hitosDeA[0].json.datos;
  const TH2 = (await crearTarea({ fkEquipo: difusion.id, titulo: 'Con el hito 2', plazo: '2026-09-20', fkHito: hito2.id }, ORG)).json.datos;
  await comprobar('hitos · no a uno de otra edición', 400,
    crearTarea({ fkEquipo: difusion.id, titulo: 'Ajena', plazo: '2026-09-10', fkHito: HB.id }, ORG));
  await comprobar('hitos · tampoco al editarla', 400, editarTarea(T1.id, { fkHito: HB.id }, ORG));
  await comprobar('hitos · el colaborador no cambia el hito de una tarea', 403, editarTarea(TH.id, { fkHito: null }, COL1));
  await comprobar('hitos · el tablero trae los hitos y a cuál apunta cada tarea, también al colaborador sin equipo', 200,
    tablero(A.id, COL3),
    (r) => r.json.datos.hitos.some((h: any) => h.id === H1.id && h.fecha === '2026-09-15') &&
      r.json.datos.hitos.length === MAXIMO_HITOS &&
      r.json.datos.equipos.find((e: any) => e.id === difusion.id)?.tareas.some((t: any) => t.id === TH.id && t.fkHito === H1.id));
  await comprobar('hitos · el colaborador no ve los de otra edición', 404, tablero(B.id, COL3));
  await comprobar('hitos · el organizador borra un hito', 200, http('DELETE', `/organizacion/hitos/${H1.id}`, { token: ORG }));
  const [tareaSinHito] = await fuente.query('SELECT fk_hito FROM tareas WHERE id = $1', [TH.id]);
  afirmar('hitos · borrar un hito deja sus tareas, sin hito', tareaSinHito?.fk_hito === null, JSON.stringify(tareaSinHito));

  // Copia: los equipos, las tareas y los hitos de A, en una edición vacía, con las fechas movidas.
  const [{ dia: diaDeA }] = await fuente.query(`SELECT fecha::date::text AS dia FROM workshops WHERE id = $1`, [A.id]);
  const moverDia = (dia: string, dias: number) => {
    const [anio, mes, numero] = dia.split('-').map(Number);
    return new Date(Date.UTC(anio, mes - 1, numero + dias)).toISOString().slice(0, 10);
  };
  const N = await crearEdicion('Verif copia');
  await http('PATCH', `/workshops/${N.id}`, { token: ADMIN, cuerpo: { fecha: `${moverDia(diaDeA, 7)}T15:30:00-03:00` } });
  const orgN = await crearUsuario('org-n@verif.cl', 'organizador', N.id);
  const copiar = (destino: number, desde: number, token?: string) =>
    http('POST', `/organizacion/ediciones/${destino}/copia`, { token, cuerpo: { desde } });
  await comprobar('copia · el visitante no copia', 401, copiar(N.id, A.id));
  await comprobar('copia · el colaborador no copia', 403, copiar(A.id, N.id, COL1));
  await comprobar('copia · el organizador no copia en otra edición', 404, copiar(B.id, A.id, ORG));
  await comprobar('copia · desde la misma edición', 400, copiar(N.id, N.id, orgN.correo));
  await comprobar('copia · desde una edición que no existe', 404, copiar(N.id, 999999, orgN.correo));
  await comprobar('copia · desde una edición sin equipos', 400, copiar(N.id, B.id, orgN.correo));
  await comprobar('copia · en una organización que ya tiene equipos', 409, copiar(A.id, B.id, ADMIN));
  const [{ equipos: equiposDeA, tareas: tareasDeA }] = await fuente.query(
    `SELECT (SELECT count(*)::int FROM equipos WHERE fk_workshop = $1) AS equipos,
            (SELECT count(*)::int FROM tareas t JOIN equipos e ON e.id = t.fk_equipo WHERE e.fk_workshop = $1) AS tareas`,
    [A.id]);
  await comprobar('copia · el organizador copia en la suya la organización de otra edición', 201, copiar(N.id, A.id, orgN.correo),
    (r) => r.json.datos.equipos === equiposDeA && r.json.datos.tareas === tareasDeA && r.json.datos.hitos === MAXIMO_HITOS - 1);
  const deN = (await tablero(N.id, ADMIN)).json.datos;
  const difusionN = deN?.equipos?.find((e: any) => e.nombre === 'Difusión');
  const hito2N = deN?.hitos?.find((h: any) => h.titulo === 'Hito 2');
  afirmar('copia · los mismos equipos y los hitos, con las fechas movidas tanto como el evento',
    deN?.equipos?.length === equiposDeA && hito2N?.fecha === moverDia('2026-10-01', 7), JSON.stringify(deN?.hitos?.[0]));
  afirmar('copia · las tareas nacen pendientes, sin responsable y con el plazo movido',
    !!difusionN && difusionN.tareas.every((t: any) => t.estado === 'pendiente' && t.fkResponsable === null && t.fechaCompletada === null) &&
      difusionN.tareas.some((t: any) => t.titulo === T1.titulo && t.plazo === moverDia(T1.plazo, 7)),
    JSON.stringify(difusionN?.tareas));
  afirmar('copia · cada tarea apunta a la copia de su hito',
    !!difusionN && difusionN.tareas.some((t: any) => t.titulo === TH2.titulo && t.fkHito === hito2N?.id) &&
      difusionN.tareas.some((t: any) => t.titulo === TH.titulo && t.fkHito === null),
    JSON.stringify(difusionN?.tareas));
  afirmar('copia · no se copian los colaboradores', deN?.equipos?.every((e: any) => e.miembros === 0));
  await comprobar('copia · una segunda vez, ya con equipos', 409, copiar(N.id, A.id, orgN.correo));
  await http('DELETE', `/workshops/${N.id}`, { token: ADMIN });
  const [restosN] = await fuente.query(
    `SELECT (SELECT count(*)::int FROM hitos WHERE fk_workshop = $1) AS hitos,
            (SELECT count(*)::int FROM equipos WHERE fk_workshop = $1) AS equipos`, [N.id]);
  afirmar('copia · borrar la edición se lleva también sus hitos', restosN?.hitos === 0 && restosN?.equipos === 0, JSON.stringify(restosN));

  // ─── Organización previa: conversaciones ────────────────────────────
  await asignarEquipo(col1.id, difusion.id, ORG);
  const [{ id: equipo3 }] = await fuente.query(`SELECT id FROM equipos WHERE fk_workshop = $1 AND nombre = 'Equipo 3'`, [A.id]);
  await asignarEquipo(col2.id, equipo3, ORG);
  const ECONV = await crearEdicion('Verif conversaciones');
  const orgEC = await crearUsuario('org-conv@verif.cl', 'organizador', ECONV.id);
  const equipoEC = (await crearEquipo({ fkWorkshop: ECONV.id, nombre: 'Ajeno' }, ADMIN)).json.datos;
  const leer = (workshopId: number, equipo: number | null, token?: string) =>
    http('GET', `/organizacion/ediciones/${workshopId}/mensajes${equipo ? `?equipo=${equipo}` : ''}`, { token });
  const escribir = (workshopId: number, cuerpo: Record<string, unknown>, token?: string) =>
    http('POST', `/organizacion/ediciones/${workshopId}/mensajes`, { token, cuerpo });
  const borrarMensaje = (id: number, token: string) => http('DELETE', `/organizacion/mensajes/${id}`, { token });

  await comprobar('conversación · el visitante no la lee', 401, leer(A.id, null));
  await comprobar('conversación · el expositor no la lee', 403, leer(A.id, null, EXPO));
  await comprobar('conversación · el colaborador no lee la global de otra edición', 404, leer(ECONV.id, null, COL1));
  await comprobar('conversación · el organizador no lee la global de otra edición', 404, leer(A.id, null, orgEC.correo));
  const MG = (await comprobar('conversación · el colaborador sin equipo escribe en la global', 201,
    escribir(A.id, { texto: '  Hola a todos  ' }, COL3),
    (r) => r.json.datos.texto === 'Hola a todos' && r.json.datos.autor?.id === col3.id && r.json.datos.fkEquipo === null)).json.datos;
  await comprobar('conversación · toda la organización lee la global, con el nombre de quien escribe', 200, leer(A.id, null, COL2),
    (r) => r.json.datos.some((m: any) => m.id === MG.id && m.autor?.nombreApellido === col3.nombreApellido));
  await comprobar('conversación · un mensaje vacío', 400, escribir(A.id, { texto: '   ' }, COL1));
  await comprobar('conversación · un mensaje demasiado largo', 400, escribir(A.id, { texto: 'x'.repeat(1001) }, COL1));
  const ME = (await comprobar('conversación · el colaborador escribe en la de su equipo', 201,
    escribir(A.id, { texto: 'Solo Difusión', fkEquipo: difusion.id }, COL1), (r) => r.json.datos.fkEquipo === difusion.id)).json.datos;
  await comprobar('conversación · la de un equipo no sale en la global', 200, leer(A.id, null, COL1),
    (r) => !r.json.datos.some((m: any) => m.id === ME.id));
  await comprobar('conversación · el colaborador lee la de su equipo', 200, leer(A.id, difusion.id, COL1),
    (r) => r.json.datos.some((m: any) => m.id === ME.id));
  await comprobar('conversación · el colaborador no lee la de otro equipo', 403, leer(A.id, difusion.id, COL2));
  await comprobar('conversación · el colaborador no escribe en la de otro equipo', 403,
    escribir(A.id, { texto: 'Intruso', fkEquipo: difusion.id }, COL2));
  await comprobar('conversación · el colaborador sin equipo no lee la de un equipo', 403, leer(A.id, difusion.id, COL3));
  await comprobar('conversación · el organizador lee la de un equipo de su edición', 200, leer(A.id, difusion.id, ORG),
    (r) => r.json.datos.some((m: any) => m.id === ME.id));
  await comprobar('conversación · el organizador escribe en la de un equipo', 201,
    escribir(A.id, { texto: 'Desde la organización', fkEquipo: difusion.id }, ORG), (r) => r.json.datos.autor?.rol === 'organizador');
  await comprobar('conversación · un equipo de otra edición', 404, leer(A.id, equipoEC.id, ADMIN));
  await comprobar('conversación · escribir en un equipo de otra edición', 404,
    escribir(A.id, { texto: 'Cruzado', fkEquipo: equipoEC.id }, ADMIN));

  // Borrar: el propio, quien lo escribió; los ajenos, quienes organizan la edición.
  await comprobar('conversación · el colaborador no borra mensajes ajenos', 403, borrarMensaje(MG.id, COL1));
  await comprobar('conversación · el autor borra el suyo', 200, borrarMensaje(ME.id, COL1));
  await comprobar('conversación · el organizador borra mensajes ajenos de su edición', 200, borrarMensaje(MG.id, ORG));
  await comprobar('conversación · un mensaje que ya no existe', 404, borrarMensaje(MG.id, ORG));
  const ME2 = (await escribir(A.id, { texto: 'Otro de Difusión', fkEquipo: difusion.id }, COL1)).json.datos;
  await comprobar('conversación · un mensaje de un equipo ajeno no existe para el colaborador', 404, borrarMensaje(ME2.id, COL2));
  await comprobar('conversación · el organizador de otra edición tampoco lo ve', 404, borrarMensaje(ME2.id, orgEC.correo));

  // Límite de frecuencia: por cuenta, no por IP.
  const rafaga = await Promise.all(Array.from({ length: LIMITES_PETICIONES.mensajes.limit + 2 }, (_, n) =>
    escribir(A.id, { texto: `Ráfaga ${n}` }, COL3)));
  const frenados = rafaga.filter((r) => r.estado === 429);
  afirmar('conversación · una ráfaga de mensajes se frena con el límite de frecuencia',
    frenados.length > 0 && frenados[0].json.error?.mensaje === MENSAJE_DEMASIADAS_PETICIONES, `frenados=${frenados.length}`);

  // La conversación de un equipo cae con él; la cuenta borrada deja sus mensajes sin autor.
  await escribir(A.id, { texto: 'De Equipo 3', fkEquipo: equipo3 }, COL2);
  await http('DELETE', `/organizacion/equipos/${equipo3}`, { token: ORG });
  const [restosEquipo3] = await fuente.query('SELECT count(*)::int AS n FROM mensajes WHERE fk_equipo = $1', [equipo3]);
  afirmar('conversación · borrar un equipo borra su conversación', restosEquipo3?.n === 0, JSON.stringify(restosEquipo3));
  await http('DELETE', '/usuarios', { token: ADMIN, cuerpo: { ids: [col3.id] } });
  await comprobar('conversación · los mensajes de una cuenta borrada quedan sin autor', 200, leer(A.id, null, ORG),
    (r) => r.json.datos.length > 0 && r.json.datos.every((m: any) => m.autor === null));
  await http('DELETE', `/workshops/${ECONV.id}`, { token: ADMIN });

  // ─── Organización previa: archivos de cada equipo ───────────────────
  const { MAXIMO_ARCHIVOS_EQUIPO } = await import('../src/modulos/organizacion/entidades/archivo-equipo.entidad');
  const { directorioArchivosEquipo } = await import('../src/common/almacenamiento');
  const { LIMITES_SUBIDA } = await import('../src/common/limites-subida');
  const listarArchivosEquipo = (equipo: number, token?: string) => http('GET', `/organizacion/equipos/${equipo}/archivos`, { token });
  const subirAEquipo = (equipo: number, token: string | undefined, nombre = 'doc.pdf', tipo = 'application/pdf', bytes?: number) =>
    http('POST', `/organizacion/equipos/${equipo}/archivos`, { token, formulario: formulario({}, nombre, tipo, bytes) });
  const descargarDeEquipo = (id: number, token?: string) => http('GET', `/organizacion/archivos/${id}/descargar`, { token });
  const borrarDeEquipo = (id: number, token: string) => http('DELETE', `/organizacion/archivos/${id}`, { token });
  const rutaEnDisco = async (id: number): Promise<string | undefined> =>
    (await fuente.query('SELECT path FROM archivos_equipo WHERE id = $1', [id]))[0]?.path;
  const ficherosDeEquipos = () => readdirSync(directorioArchivosEquipo()).length;

  const [{ id: otroEquipo }] = await fuente.query(
    'SELECT id FROM equipos WHERE fk_workshop = $1 AND id <> $2 ORDER BY id LIMIT 1', [A.id, difusion.id]);
  const EARCH = await crearEdicion('Verif archivos');
  const orgEArch = await crearUsuario('org-archivos@verif.cl', 'organizador', EARCH.id);
  const equipoEArch = (await crearEquipo({ fkWorkshop: EARCH.id, nombre: 'Ajeno' }, ADMIN)).json.datos;

  await comprobar('archivos de equipo · el visitante no los ve', 401, listarArchivosEquipo(difusion.id));
  await comprobar('archivos de equipo · el expositor no los ve', 403, listarArchivosEquipo(difusion.id, EXPO));
  await comprobar('archivos de equipo · el visitante no sube', 401, subirAEquipo(difusion.id, undefined));
  await comprobar('archivos de equipo · el colaborador sin equipo no los ve', 403, listarArchivosEquipo(difusion.id, COL2));
  await asignarEquipo(col2.id, otroEquipo, ORG);

  const ficherosAntesEquipo = ficherosDeEquipos();
  const AE1 = (await comprobar('archivos de equipo · el colaborador sube uno a su equipo', 201,
    subirAEquipo(difusion.id, COL1, 'Plan secreto.pdf'),
    (r) => r.json.datos.nombre === 'Plan secreto' && r.json.datos.extension === 'pdf' &&
      r.json.datos.subidoPor?.id === col1.id && !('path' in r.json.datos))).json.datos;
  const rutaAE1 = await rutaEnDisco(AE1.id);
  afirmar('archivos de equipo · el fichero queda en la carpeta de los equipos',
    !!rutaAE1 && rutaAE1.startsWith(`${directorioArchivosEquipo()}/`) && existsSync(rutaAE1), rutaAE1);
  await comprobar('archivos de equipo · el colaborador ve los de su equipo, con quién los subió', 200,
    listarArchivosEquipo(difusion.id, COL1),
    (r) => r.json.datos.some((a: any) => a.id === AE1.id && a.subidoPor?.nombreApellido === col1.nombreApellido));
  await comprobar('archivos de equipo · el organizador ve los de un equipo de su edición', 200,
    listarArchivosEquipo(difusion.id, ORG), (r) => r.json.datos.some((a: any) => a.id === AE1.id));
  await comprobar('archivos de equipo · el colaborador no ve los de otro equipo', 403, listarArchivosEquipo(difusion.id, COL2));
  await comprobar('archivos de equipo · el colaborador no sube a otro equipo', 403, subirAEquipo(difusion.id, COL2, 'intruso.pdf'));
  await comprobar('archivos de equipo · el organizador de otra edición no los ve', 404, listarArchivosEquipo(difusion.id, orgEArch.correo));
  await comprobar('archivos de equipo · ni sube a ellos', 404, subirAEquipo(difusion.id, orgEArch.correo, 'cruzado.pdf'));
  await comprobar('archivos de equipo · un equipo que no existe', 404, listarArchivosEquipo(999999, ADMIN));
  afirmar('archivos de equipo · una subida rechazada no deja el fichero en el disco',
    ficherosDeEquipos() === ficherosAntesEquipo + 1, `${ficherosDeEquipos()} frente a ${ficherosAntesEquipo + 1}`);

  // Descargar: con su nombre, sin caché y sin ejecutarse nunca como página.
  await comprobar('archivos de equipo · el colaborador descarga uno de su equipo', 200, descargarDeEquipo(AE1.id, COL1),
    (r) => r.json === 'contenido de prueba Plan secreto.pdf' &&
      (r.cabeceras.get('content-disposition') ?? '').startsWith('attachment;') &&
      (r.cabeceras.get('content-disposition') ?? '').includes("filename*=UTF-8''Plan%20secreto.pdf") &&
      r.cabeceras.get('cache-control') === 'private, no-store' &&
      r.cabeceras.get('x-content-type-options') === 'nosniff');
  await comprobar('archivos de equipo · el organizador también lo descarga', 200, descargarDeEquipo(AE1.id, ORG));
  await comprobar('archivos de equipo · el visitante no lo descarga', 401, descargarDeEquipo(AE1.id));
  await comprobar('archivos de equipo · el colaborador de otro equipo no lo descarga', 403, descargarDeEquipo(AE1.id, COL2));
  await comprobar('archivos de equipo · el organizador de otra edición no lo descarga', 404, descargarDeEquipo(AE1.id, orgEArch.correo));
  await comprobar('archivos de equipo · no salen en el repositorio', 200, http('GET', `/archivos?workshopId=${A.id}`, { token: ADMIN }),
    (r) => !r.json.datos.some((a: any) => a.nombre === 'Plan secreto'));
  await comprobar('archivos de equipo · ni en el listado general de archivos', 200, http('GET', '/archivos', { token: ADMIN }),
    (r) => !r.json.datos.some((a: any) => a.nombre === 'Plan secreto'));

  // Lo que se sube: los tipos y pesos del repositorio, y sin nombres repetidos.
  await comprobar('archivos de equipo · el mismo nombre con otras mayúsculas', 409, subirAEquipo(difusion.id, COL1, 'plan SECRETO.PDF'));
  await comprobar('archivos de equipo · una extensión no admitida', 400, subirAEquipo(difusion.id, COL1, 'virus.exe', 'application/octet-stream'));
  await comprobar('archivos de equipo · sin extensión', 400, subirAEquipo(difusion.id, COL1, 'leeme', 'text/plain'));
  await comprobar('archivos de equipo · un documento que pasa de su peso', 400,
    subirAEquipo(difusion.id, COL1, 'grande.pdf', 'application/pdf', LIMITES_SUBIDA.documento + 1));
  const sinArchivo = new FormData();
  sinArchivo.append('nombre', 'nada');
  await comprobar('archivos de equipo · sin archivo', 400,
    http('POST', `/organizacion/equipos/${difusion.id}/archivos`, { token: COL1, formulario: sinArchivo }));
  afirmar('archivos de equipo · ninguna de esas subidas deja ficheros',
    ficherosDeEquipos() === ficherosAntesEquipo + 1, `${ficherosDeEquipos()} frente a ${ficherosAntesEquipo + 1}`);

  // Tope por equipo: se llena desde la base para no subir treinta archivos.
  await fuente.query(
    `INSERT INTO archivos_equipo (nombre, extension, tipo_mime, peso_bytes, path, fk_equipo)
     SELECT 'relleno-' || n, 'txt', 'text/plain', 1, '/tmp/no-existe-' || n, $1 FROM generate_series(1, $2) AS n`,
    [otroEquipo, MAXIMO_ARCHIVOS_EQUIPO]);
  await comprobar('archivos de equipo · el equipo ya tiene el máximo de archivos', 409, subirAEquipo(otroEquipo, COL2, 'uno-mas.pdf'));
  await fuente.query(`DELETE FROM archivos_equipo WHERE fk_equipo = $1 AND nombre LIKE 'relleno-%'`, [otroEquipo]);

  // Borrar: el propio, quien lo subió; los ajenos, quienes organizan la edición.
  const AEOrg = (await subirAEquipo(difusion.id, ORG, 'De la organización.pdf')).json.datos;
  const AE2 = (await subirAEquipo(difusion.id, COL1, 'Segundo.docx', 'application/octet-stream')).json.datos;
  await comprobar('archivos de equipo · el colaborador no borra los que subió otra persona', 403, borrarDeEquipo(AEOrg.id, COL1));
  await comprobar('archivos de equipo · el colaborador de otro equipo no borra', 403, borrarDeEquipo(AE2.id, COL2));
  await comprobar('archivos de equipo · el organizador de otra edición no borra', 404, borrarDeEquipo(AE2.id, orgEArch.correo));
  await comprobar('archivos de equipo · quien lo subió lo borra', 200, borrarDeEquipo(AE1.id, COL1));
  afirmar('archivos de equipo · borrarlo lo quita del disco', !!rutaAE1 && !existsSync(rutaAE1), rutaAE1);
  await comprobar('archivos de equipo · el organizador borra los ajenos de su edición', 200, borrarDeEquipo(AE2.id, ORG));
  await comprobar('archivos de equipo · uno que ya no existe', 404, borrarDeEquipo(AE2.id, ORG));

  // Borrar el equipo o la edición se lleva sus archivos, del disco también.
  const AE3 = (await subirAEquipo(otroEquipo, COL2, 'Del otro equipo.pdf')).json.datos;
  const rutaAE3 = await rutaEnDisco(AE3.id);
  await http('DELETE', `/organizacion/equipos/${otroEquipo}`, { token: ORG });
  const [restosOtro] = await fuente.query('SELECT count(*)::int AS n FROM archivos_equipo WHERE fk_equipo = $1', [otroEquipo]);
  afirmar('archivos de equipo · borrar un equipo borra sus archivos, del disco también',
    restosOtro?.n === 0 && !!rutaAE3 && !existsSync(rutaAE3), `${JSON.stringify(restosOtro)} · ${rutaAE3}`);
  const AE4 = (await comprobar('archivos de equipo · el administrador sube a cualquier equipo', 201,
    subirAEquipo(equipoEArch.id, ADMIN, 'Ajeno.pdf'))).json.datos;
  const rutaAE4 = await rutaEnDisco(AE4.id);
  await http('DELETE', `/workshops/${EARCH.id}`, { token: ADMIN });
  afirmar('archivos de equipo · borrar la edición borra del disco los archivos de sus equipos',
    !!rutaAE4 && !existsSync(rutaAE4), rutaAE4);
  // Con la cuenta de quien lo subió borrada, el archivo sigue en el equipo, sin autor.
  const colTemporal = await crearUsuario('col-temporal@verif.cl', 'colaborador', A.id);
  await asignarEquipo(colTemporal.id, difusion.id, ORG);
  const AE5 = (await subirAEquipo(difusion.id, colTemporal.correo, 'Huérfano.pdf')).json.datos;
  await http('DELETE', '/usuarios', { token: ADMIN, cuerpo: { ids: [colTemporal.id] } });
  await comprobar('archivos de equipo · los de una cuenta borrada quedan, sin autor', 200, listarArchivosEquipo(difusion.id, ORG),
    (r) => r.json.datos.some((a: any) => a.id === AE5?.id && a.subidoPor === null && a.nombre === 'Huérfano'));

  // ─── Restricciones de la base de datos (FiltroExcepciones) ──────────
  // Lo que rompe una restricción por culpa de quien llama responde 400 o 409
  // con su motivo, no 500 «Error interno del servidor».
  const SIN_EDICION = 999999;
  const sinEdicion = (r: Respuesta) => r.json.error?.mensaje === 'La edición indicada no existe';
  await comprobar('base de datos · taller de una edición que no existe', 400,
    http('POST', '/talleres', { token: ADMIN, cuerpo: { nomTalleristas: 'Tal Ler', titulo: 'Taller de prueba', descripcion: 'Resumen', fkWorkshop: SIN_EDICION, maxCupos: 3 } }),
    sinEdicion);
  await comprobar('base de datos · exposición de una edición que no existe', 400,
    http('POST', '/exposiciones', { token: ADMIN, cuerpo: { nomExpositores: 'Ex Po', titulo: 'Charla de prueba', organizacion: 'UACh', descripcion: 'Contexto', fkWorkshop: SIN_EDICION } }),
    sinEdicion);
  await comprobar('base de datos · evento de una edición que no existe', 400, evento({ fkWorkshop: SIN_EDICION }), sinEdicion);

  // Cinco altas a la vez con el mismo correo: pasan juntas la comprobación del
  // servicio, y la restricción única frena a las que llegan tarde.
  const altas = await Promise.all(Array.from({ length: 5 }, () =>
    http('POST', '/usuarios', { token: ADMIN, cuerpo: { nombreApellido: 'Nom Ape', correo: 'simultaneo@verif.cl', rol: 'expositor' } })));
  const estadosAltas = altas.map((r) => r.estado).sort();
  const motivosAltas = [...new Set(altas.filter((r) => r.estado !== 201).map((r) => r.json.error?.mensaje))];
  afirmar('base de datos · cinco altas simultáneas con el mismo correo: entra una y las demás reciben 409',
    estadosAltas.join() === '201,409,409,409,409', `estados: ${estadosAltas.join(', ')} · motivos: ${motivosAltas.join(' | ')}`);
  const altaSimultanea = altas.find((r) => r.estado === 201)?.json.datos;
  if (altaSimultanea) await http('DELETE', '/usuarios', { token: ADMIN, cuerpo: { ids: [altaSimultanea.id] } });

  // Lo mismo con una clave de contenido nueva que se guarda cinco veces a la vez.
  const guardados = await Promise.all(Array.from({ length: 5 }, (_, i) =>
    http('PUT', '/contenido', { token: ADMIN, cuerpo: { 'inicio.prueba-simultanea': `Texto ${i}` } })));
  const estadosGuardados = guardados.map((r) => r.estado);
  afirmar('base de datos · cinco guardados simultáneos de una clave nueva: ninguno es 500',
    estadosGuardados.every((e) => e === 200 || e === 409) && estadosGuardados.includes(200),
    `estados: ${estadosGuardados.join(', ')}`);

  // Un borrado del que todavía dependen otros datos no se provoca de forma
  // fiable desde fuera (el servicio lo comprueba antes): se prueba el filtro.
  const { FiltroExcepciones } = await import('../src/common/filtros/filtro-excepciones');
  const { QueryFailedError } = await import('typeorm');
  let estadoFiltro = 0;
  let cuerpoFiltro: any;
  const respuestaFalsa = {
    status(estado: number) { estadoFiltro = estado; return this; },
    json(cuerpo: unknown) { cuerpoFiltro = cuerpo; },
  };
  new FiltroExcepciones().catch(
    new QueryFailedError('DELETE FROM "usuarios" WHERE "id" IN ($1)', [1], Object.assign(new Error('prueba'), {
      code: '23503', constraint: 'fk_talleres_fk_tallerista_usuarios_id',
    })),
    { switchToHttp: () => ({ getResponse: () => respuestaFalsa, getRequest: () => ({ method: 'DELETE', url: '/api/usuarios' }) }) } as any,
  );
  afirmar('base de datos · borrar algo de lo que dependen otros datos responde 409', estadoFiltro === 409,
    `estado ${estadoFiltro}: ${cuerpoFiltro?.error?.mensaje}`);

  // ─── Mensajes de validación en español ──────────────────────────────
  // Los DTO de gestión nombran el campo como lo lee quien usa la plataforma, y
  // los textos que ponen Nest y Multer por su cuenta llegan traducidos.
  const mensajeDe = (r: Respuesta): string => String(r.json?.error?.mensaje ?? '');
  const sinIngles = (r: Respuesta) => !/\b(must|should|shorter|longer|expected|failed)\b/i.test(mensajeDe(r));
  await comprobar('mensajes · título de taller corto, en español', 400,
    http('POST', '/talleres', { token: ADMIN, cuerpo: { nomTalleristas: 'Tal Ler', titulo: 'ab', descripcion: 'Resumen', fkWorkshop: A.id, maxCupos: 3 } }),
    (r) => mensajeDe(r) === 'El título del taller debe tener entre 4 y 60 caracteres');
  await comprobar('mensajes · cupo por encima del máximo, en español', 400,
    http('POST', '/talleres', { token: ADMIN, cuerpo: { nomTalleristas: 'Tal Ler', titulo: 'Taller de prueba', descripcion: 'Resumen', fkWorkshop: A.id, maxCupos: 999 } }),
    (r) => mensajeDe(r) === 'El cupo no puede ser mayor que 50');
  await comprobar('mensajes · etiquetas de exposición, en español', 400,
    http('POST', '/exposiciones', { token: ADMIN, cuerpo: { nomExpositores: 'Ex Po', titulo: 'Charla de prueba', organizacion: 'UACh', descripcion: 'Contexto', fkWorkshop: A.id, etiquetas: ['x'.repeat(30)] } }),
    (r) => mensajeDe(r) === 'Cada etiqueta admite como mucho 25 caracteres');
  await comprobar('mensajes · rol que no existe, en español', 400,
    http('POST', '/usuarios', { token: ADMIN, cuerpo: { nombreApellido: 'Nom Ape', correo: 'rol-raro@verif.cl', rol: 'jefe' } }),
    (r) => mensajeDe(r).startsWith('El rol debe ser uno de estos valores: expositor, tallerista, colaborador'));
  await comprobar('mensajes · hora del cronograma mal escrita, en español', 400,
    http('POST', '/cronograma', { token: ADMIN, cuerpo: { titulo: 'Evento', descripcion: '', hora: '9:5', fkWorkshop: A.id } }),
    (r) => mensajeDe(r).startsWith('La hora del evento debe escribirse como HH:MM'));
  await comprobar('mensajes · campo que el DTO no declara, en español', 400,
    http('PATCH', `/workshops/${A.id}`, { token: ADMIN, cuerpo: { campoInventado: 1 } }),
    (r) => mensajeDe(r) === 'No se admite el campo «campoInventado»');
  await comprobar('mensajes · identificador que no es un número, en español', 400,
    http('GET', '/talleres/abc'),
    (r) => mensajeDe(r) === 'El identificador de la dirección debe ser un número entero');
  await comprobar('mensajes · dirección que no existe en la API, en español', 404,
    http('GET', '/no-existe'),
    (r) => mensajeDe(r) === 'Esa dirección no existe en la API');
  await comprobar('mensajes · visibilidad de una edición que no es sí o no, en español', 400,
    http('PATCH', `/workshops/${A.id}/publicacion`, { token: ADMIN, cuerpo: { estado: 'quizas' } }),
    (r) => sinIngles(r) && mensajeDe(r).startsWith('La visibilidad de la edición'));
  await comprobar('mensajes · página del listado de usuarios, en español', 400,
    http('GET', '/usuarios?pagina=0', { token: ADMIN }),
    (r) => mensajeDe(r) === 'La página no puede ser menor que 1');

  // ─── Informe ────────────────────────────────────────────────────────
  const fallos = resultados.filter((r) => !r.ok);
  for (const r of resultados) console.log(`${r.ok ? 'OK   ' : 'FALLA'} ${r.nombre} — ${r.detalle}`);
  console.log(`\n${resultados.length - fallos.length}/${resultados.length} comprobaciones correctas, ${fallos.length} fallos.`);

  await app.close();
  await baseDesechable('borrar');
  process.exitCode = fallos.length ? 1 : 0;
}

principal().catch(async (error) => {
  console.error('La verificación se detuvo:', error);
  await baseDesechable('borrar').catch(() => undefined);
  process.exit(1);
});
