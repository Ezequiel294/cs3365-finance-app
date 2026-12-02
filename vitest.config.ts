import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const root = fileURLToPath(new URL('.', import.meta.url));
const alias = {
  '@shared': `${root}shared`,
  '@': root.replace(/\/$/, ''),
};

// Projects of research R16. `threads` because the default `forks` pool hangs at exit in the
// deploy machine's sandbox.
export default defineConfig({
  resolve: { alias },
  test: {
    pool: 'threads',
    passWithNoTests: true,
    projects: [
      { extends: true, test: { name: 'shared', include: ['shared/**/*.test.ts'] } },
      { extends: true, test: { name: 'api', include: ['api/test/**/*.test.ts'] } },
      { extends: true, test: { name: 'app/lib', include: ['app/lib/**/*.test.ts'] } },
      {
        extends: true,
        test: { name: 'infra', include: ['infra/test/**/*.test.ts'], testTimeout: 600_000, hookTimeout: 600_000 },
      },
    ],
  },
});
