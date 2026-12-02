import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const markup = '<h2>Safe title</h2><table><tbody><tr><td>Plan</td></tr></tbody></table>';
const probe = `
  const DOMPurify = require(process.argv[1]);
  const fragment = DOMPurify.sanitize(process.argv[2], { RETURN_DOM_FRAGMENT: true });
  const container = fragment.ownerDocument.createElement('div');
  container.append(fragment);
  process.stdout.write(container.innerHTML);
`;

for (const [app, consumer] of [
  ['service-web', 'libs/products/shell'],
  ['visual-web', 'apps/visual-web'],
]) {
  const configPath = resolve(root, 'apps', app, 'vercel.json');
  const config = existsSync(configPath) ? JSON.parse(readFileSync(configPath, 'utf8')) : {};
  const require = createRequire(resolve(root, consumer, 'package.json'));
  const result = spawnSync(
    process.execPath,
    [
      '-e',
      probe,
      require.resolve('isomorphic-dompurify'),
      markup + '<script>alert(1)</script><img onerror="alert(2)">',
    ],
    {
      encoding: 'utf8',
      timeout: 10000,
      env: {
        ...process.env,
        ...config.env,
        // Reproduce the platform default before applying the deployment's Node options.
        NODE_OPTIONS: `--no-experimental-require-module ${config.env?.NODE_OPTIONS ?? ''}`,
      },
    }
  );

  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  assert.ok(result.stdout.includes(markup), `${app} sanitizer must preserve safe markup`);
  assert.doesNotMatch(result.stdout, /script|onerror|alert/, `${app} sanitizer must remove unsafe markup`);
  console.log(`Vercel sanitizer runtime: ${app}`);
}
