import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/engine.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/engine/*.ts', 'src/shared/projection.ts', 'src/shared/bot.ts'],
      thresholds: { lines: 90, 'src/shared/projection.ts': { branches: 100 } },
    },
  },
});
