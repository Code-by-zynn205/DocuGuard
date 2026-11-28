import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';

process.env.MONGOMS_DOWNLOAD_DIR ??= resolve(
  'node_modules/.cache/mongodb-binaries',
);

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    hookTimeout: 240_000,
  },
});
