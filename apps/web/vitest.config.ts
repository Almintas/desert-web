import { defineConfig } from 'vitest/config';

/** Only pure server logic (env, build checks). The UI is tested by e2e (`pnpm e2e`). */
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
