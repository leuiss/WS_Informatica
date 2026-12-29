import { DataSource } from 'typeorm';

/**
 * DataSource independiente usado por el CLI de TypeORM
 * (generar y ejecutar migraciones). La aplicación usa la
 * configuración equivalente definida en `BaseDatosModule`.
 */
export default new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST ?? 'localhost',
  port: parseInt(process.env.DB_PUERTO ?? '5432', 10),
  username: process.env.DB_USUARIO ?? 'workshop',
  password: process.env.DB_CLAVE ?? 'workshop',
  database: process.env.DB_NOMBRE ?? 'workshop_db',
  entities: [__dirname + '/../**/*.entidad{.ts,.js}'],
  migrations: [__dirname + '/../database/migrations/*{.ts,.js}'],
  synchronize: false,
  logging: true,
});
