import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const { parse } = createRequire(import.meta.url)('yaml');
const workflow = parse(readFileSync(new URL('../.github/workflows/Deploy.yaml', import.meta.url), 'utf8'));

test('all production triggers serialize the full deployment without cancelling its running job', () => {
  assert.equal(workflow.jobs.deploy.concurrency?.group, 'prod-graphql');
  assert.equal(workflow.jobs.deploy.concurrency?.['cancel-in-progress'], false);
  assert.equal(workflow.jobs.deploy.needs, 'quality');
});

const head = 'a'.repeat(40);
const old = 'b'.repeat(40);
const script = fileURLToPath(new URL('./deployment-guard.mjs', import.meta.url));

test('the revision gate uses the project Node.js version before dependency caching, installation or production access', () => {
  const [checkoutStep, setupNodeStep, guardStep, ...deploymentSteps] = workflow.jobs.deploy.steps;
  assert.match(checkoutStep.uses, /^actions\/checkout@/);
  assert.equal(checkoutStep.with.ref, '${{ github.sha }}');
  assert.match(setupNodeStep.uses, /^actions\/setup-node@/);
  assert.equal(setupNodeStep.if, undefined);
  assert.deepEqual(setupNodeStep.with, {
    'node-version-file': '.nvmrc',
    'package-manager-cache': false,
  });
  assert.equal(guardStep.id, 'revision');
  assert.equal(guardStep.if, undefined);
  assert.equal(guardStep.run, 'node scripts/deployment-guard.mjs');
  assert.equal(guardStep.env.ALLOW_ROLLBACK, '${{ inputs.allow_rollback }}');
  assert.equal(workflow.on.workflow_dispatch.inputs.allow_rollback.default, false);
  for (const step of deploymentSteps)
    assert.equal(step.if, "steps.revision.outputs.deploy == 'true'", step.name ?? step.uses);
});

for (const event of ['push', 'repository_dispatch', 'workflow_dispatch']) {
  for (const [sha, rollback, expected] of [
    [head, '', true],
    [old, '', false],
    [old, 'true', event === 'workflow_dispatch'],
  ]) {
    test(`${event}: revision=${sha[0]}, rollback=${rollback || 'unset'} => deploy=${expected}`, () => {
      const result = runGuard({
        GITHUB_EVENT_NAME: event,
        GITHUB_SHA: sha,
        ALLOW_ROLLBACK: rollback,
      });
      assert.equal(result.status, 0, result.stderr);
      assert.equal(result.output, `deploy=${expected}\n`);
    });
  }
}

for (const [
  name,
  overrides,
  response,
  code,
] of /** @type {Array<[string, Record<string, string>, string, number]>} */ ([
  ['API failure', {}, head, 503],
  ['invalid API response', {}, 'null', 200],
  ['missing revision', { GITHUB_SHA: '' }, head, 200],
  ['unsupported event', { GITHUB_EVENT_NAME: 'pull_request' }, head, 200],
  [
    'rollback does not bypass failed revision lookup',
    { GITHUB_EVENT_NAME: 'workflow_dispatch', ALLOW_ROLLBACK: 'true' },
    head,
    403,
  ],
])) {
  test(`${name} fails closed without enabling production steps`, () => {
    const result = runGuard(overrides, response, code);
    assert.notEqual(result.status, 0);
    assert.equal(result.output, '');
  });
}

function runGuard(overrides, response = head, code = 200) {
  const directory = mkdtempSync(path.join(tmpdir(), 'darun-deployment-guard-'));
  try {
    const output = path.join(directory, 'output');
    writeFileSync(output, '');
    const preload = path.join(directory, 'fetch-fixture.mjs');
    writeFileSync(
      preload,
      `
      import assert from 'node:assert/strict';
      globalThis.fetch = async (url, options) => {
        assert.equal(url, 'https://api.github.com/repos/croco-dev/darun/commits/trunk');
        assert.equal(options.headers.Authorization, 'Bearer fixture-token');
        assert.equal(options.redirect, 'error');
        assert.ok(options.signal instanceof AbortSignal);
        return new Response(JSON.stringify({ sha: ${JSON.stringify(response)} }), { status: ${code} });
      };
    `
    );
    const result = spawnSync(process.execPath, ['--import', preload, script], {
      env: {
        ...process.env,
        GH_TOKEN: 'fixture-token',
        GITHUB_EVENT_NAME: 'push',
        GITHUB_SHA: old,
        GITHUB_REPOSITORY: 'croco-dev/darun',
        GITHUB_OUTPUT: output,
        ALLOW_ROLLBACK: '',
        ...overrides,
      },
      encoding: 'utf8',
      timeout: 5000,
    });
    assert.ifError(result.error);
    return { ...result, output: readFileSync(output, 'utf8') };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}
