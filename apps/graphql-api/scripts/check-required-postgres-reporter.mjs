import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const vitestDirectory = dirname(require.resolve('vitest/package.json'));
const reporter = fileURLToPath(new URL('./required-postgres-reporter.ts', import.meta.url));
const file = '__tests__/magazinePagination.pg.test.ts';
const passing = "it('passes', () => expect(2 + 3).toBe(5));";

// Check the real CLI lifecycle and exit status on a bounded child process.
// requiredPostgresReporter.test.ts exercises the full rule matrix in-process.
function verify({
  label,
  expectedStatus,
  expectedOutput,
  fixture = passing,
  omitFixture = false,
  missingDatabase = false,
}) {
  const directory = mkdtempSync(join(tmpdir(), 'darun-required-postgres-'));
  try {
    writeFileSync(
      join(directory, 'vitest.config.mjs'),
      "export default {test: {include: ['**/*.test.ts'], passWithNoTests: true}};"
    );
    if (!omitFixture) {
      const fixturePath = join(directory, file);
      mkdirSync(dirname(fixturePath));
      writeFileSync(
        fixturePath,
        `import {it, expect} from ${JSON.stringify(join(vitestDirectory, 'dist/index.js'))};\n${fixture}`
      );
    }
    const env = {
      ...process.env,
      REQUIRED_POSTGRES_GROUP: 'magazines',
      MAGAZINE_TEST_DATABASE_URL: 'postgresql://127.0.0.1:55437/fixture_magazine',
    };
    if (missingDatabase) delete env.MAGAZINE_TEST_DATABASE_URL;
    const result = spawnSync(
      process.execPath,
      [
        join(vitestDirectory, 'vitest.mjs'),
        'run',
        '--configLoader=native',
        '--pool=threads',
        '--maxWorkers=1',
        '--root',
        directory,
        '--reporter',
        reporter,
      ],
      { cwd: directory, env, encoding: 'utf8', timeout: 20_000 }
    );
    assert.ifError(result.error);
    const output = result.stdout + result.stderr;
    assert.equal(result.status, expectedStatus, output);
    assert.ok(output.includes(expectedOutput), output);
    console.log(`PostgreSQL reporter CLI: ${label}`);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

verify({ label: 'reports a passing suite', expectedStatus: 0, expectedOutput: `${file}: 1/1 passed, 0 skipped` });
verify({
  label: 'rejects missing configuration',
  expectedStatus: 1,
  expectedOutput: 'Required PostgreSQL test URL is missing: MAGAZINE_TEST_DATABASE_URL',
  missingDatabase: true,
});
verify({
  label: 'rejects an empty collection despite passWithNoTests',
  expectedStatus: 1,
  expectedOutput: `Required PostgreSQL suite was not collected: ${file}`,
  omitFixture: true,
});
verify({
  label: 'rejects a partially skipped suite',
  expectedStatus: 1,
  expectedOutput: 'Required PostgreSQL tests must all run and pass',
  fixture: `${passing} it.skip('skipped', () => {});`,
});
