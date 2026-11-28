/** Vėliavėlė, leidžianti paleisti pavyzdinių duomenų skriptus produkcijoje (sąmoningai). */
export const ALLOW_PRODUCTION_FLAG = '--allow-production';

/**
 * Pavyzdinių duomenų skriptai (seed, products:add) produkcijoje (NODE_ENV=production)
 * nepaleidžiami, nebent nurodyta --allow-production: kitaip demonstraciniai desertai
 * atsidurtų tikroje parduotuvėje (pvz., per Railway pre-deploy komandą).
 */
export function assertNotProduction(
  script: string,
  argv: readonly string[] = process.argv,
  env: NodeJS.ProcessEnv = process.env,
): void {
  if (env.NODE_ENV !== 'production' || argv.includes(ALLOW_PRODUCTION_FLAG)) return;
  throw new Error(
    `${script}: refusing to run with NODE_ENV=production (it writes demo data to the database). ` +
      `If you really mean it, run it again with ${ALLOW_PRODUCTION_FLAG}.`,
  );
}
