import { MigrationInterface, QueryRunner } from 'typeorm';

function sinMarcaDeTiempo(enlace: string): string {
  let url: URL;
  try {
    url = new URL(enlace);
  } catch {
    return enlace;
  }
  const conParametro = ['t', 'start', 'time_continue'].filter((parametro) => url.searchParams.has(parametro));
  const conAncla = /^#t=/i.test(url.hash);
  if (!conParametro.length && !conAncla) return enlace;
  for (const parametro of conParametro) url.searchParams.delete(parametro);
  if (conAncla) url.hash = '';
  return url.toString();
}

export class EnlacesSinMarcaDeTiempo1792584000000 implements MigrationInterface {
  name = 'EnlacesSinMarcaDeTiempo1792584000000';

  public async up(consulta: QueryRunner): Promise<void> {
    const filas: { id: number; enlace_ytb: string }[] = await consulta.query(
      `SELECT "id", "enlace_ytb" FROM "workshops" WHERE "enlace_ytb" IS NOT NULL`,
    );
    for (const { id, enlace_ytb } of filas) {
      const limpio = sinMarcaDeTiempo(enlace_ytb);
      if (limpio !== enlace_ytb) {
        await consulta.query(`UPDATE "workshops" SET "enlace_ytb" = $1 WHERE "id" = $2`, [limpio, id]);
      }
    }
  }

  public async down(): Promise<void> {
    return;
  }
}
