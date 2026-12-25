import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  esbuild: { jsx: 'automatic' },
  test: {
    environment: 'node',
    execArgv: ['--no-experimental-webstorage'],
    // next-intl's middleware imports next/server without a file extension, which only the bundler resolves.
    server: { deps: { inline: ['next-intl'] } },
    include: ['__tests__/**/*.test.{ts,tsx}', '../../scripts/vitest/sentry-initialization.test.mjs'],
  },

  resolve: {
    alias: {
      '@darun/provider-auth/client': path.resolve(__dirname, '../../libs/shared/provider-auth/client/src/index.ts'),
      '@darun/utils-apollo-client/client': path.resolve(
        __dirname,
        '../../libs/shared/utils-apollo-client/client/src/index.ts'
      ),
      '@darun/utils-apollo-client/server': path.resolve(
        __dirname,
        '../../libs/shared/utils-apollo-client/server/src/index.ts'
      ),
    },
  },
});
