import { MigrationInterface, QueryRunner } from 'typeorm';

const RENOMBRADOS: Record<string, string> = {
  '/auspiciadores/9punto5.jpg': '/auspiciadores/9punto5.webp',
  '/auspiciadores/Aguas_Libres.jpg': '/auspiciadores/Aguas_Libres.webp',
  '/auspiciadores/Amoritano.png': '/auspiciadores/Amoritano.webp',
  '/auspiciadores/Cerveza_Valdilluvia.png': '/auspiciadores/Cerveza_Valdilluvia.webp',
  '/auspiciadores/Kunstmann.png': '/auspiciadores/Kunstmann.webp',
  '/auspiciadores/Radio_Uach.png': '/auspiciadores/Radio_Uach.webp',
  '/auspiciadores/Valkaline.jpg': '/auspiciadores/Valkaline.webp',
  '/auspiciadores/Viralata_cerveceria.jpg': '/auspiciadores/Viralata_cerveceria.webp',
};

async function traducirQuitados(consulta: QueryRunner, tabla: Record<string, string>): Promise<void> {
  const [fila]: { valor: string | null }[] = await consulta.query(
    `SELECT "valor" FROM "contenidos" WHERE "clave" = 'inicio.auspiciadores'`,
  );
  if (!fila?.valor) return;

  let lista: { quitados?: unknown };
  try {
    lista = JSON.parse(fila.valor);
  } catch {
    return;
  }
  if (!Array.isArray(lista.quitados)) return;

  const quitados = lista.quitados.map((ruta) => (typeof ruta === 'string' ? tabla[ruta] ?? ruta : ruta));
  if (quitados.every((ruta, i) => ruta === (lista.quitados as unknown[])[i])) return;

  await consulta.query(
    `UPDATE "contenidos" SET "valor" = $1 WHERE "clave" = 'inicio.auspiciadores'`,
    [JSON.stringify({ ...lista, quitados })],
  );
}

export class AuspiciadoresEnWebp1792756800000 implements MigrationInterface {
  name = 'AuspiciadoresEnWebp1792756800000';

  public async up(consulta: QueryRunner): Promise<void> {
    await traducirQuitados(consulta, RENOMBRADOS);
  }

  public async down(consulta: QueryRunner): Promise<void> {
    await traducirQuitados(consulta, Object.fromEntries(Object.entries(RENOMBRADOS).map(([a, b]) => [b, a])));
  }
}
