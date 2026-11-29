/** The flag that allows running the sample data scripts in production (deliberately). */
export const ALLOW_PRODUCTION_FLAG = '--allow-production';

/**
 * The sample data scripts (seed, products:add) do not run in production (NODE_ENV=production)
 * unless --allow-production is given: otherwise demo desserts would end up
 * in the real shop (e.g. via the Railway pre-deploy command).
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
