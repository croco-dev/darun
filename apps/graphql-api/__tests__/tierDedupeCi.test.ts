import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const { parse } = createRequire(import.meta.url)('yaml');
const root = resolve(__dirname, '../../..');
interface Step {
  name?: string;
  run?: string;
  env?: Record<string, string>;
  if?: string;
  'continue-on-error'?: boolean;
}
interface Workflow {
  on: Record<string, unknown> & { push?: { branches: string[]; paths?: string[] } };
  concurrency?: { group: string; 'cancel-in-progress': boolean };
  jobs: Record<
    string,
    {
      steps: Step[];
      env?: Record<string, string>;
      needs?: string;
      if?: string;
      services?: Record<string, { image: string; env: Record<string, string>; ports: string[] }>;
    }
  >;
}

function workflow(name: string): Workflow {
  return parse(readFileSync(join(root, '.github/workflows', name), 'utf8'));
}

// PR CI runs the database gates in their own job; Tier deploys only after the job that builds it.
const gateJobs: Record<string, string> = { 'PullRequest.yaml': 'integration', 'TierWeb.yaml': 'build' };

describe('Tier database CI prerequisites', () => {
  it.each(['PullRequest.yaml', 'TierWeb.yaml'])('%s runs a mandatory isolated database gate', name => {
    const build = workflow(name).jobs[gateJobs[name]!]!;
    const gate = build.steps.find(step => step.env?.REQUIRED_POSTGRES_GROUP === 'tier');
    expect(gate).toBeDefined();
    expect(gate?.if).toBeUndefined();
    expect(gate?.['continue-on-error']).not.toBe(true);
    expect(gate?.env?.DEDUPE_TEST_DATABASE_URL).toMatch(/\/darun_tier_dedupe$/);
    expect(gate?.run).toContain('pnpm --filter tier-web exec vitest run src/remove-duplicates.pg.test.ts');
    expect(gate?.run).toContain('--reporter=default');
    expect(gate?.run).toContain(
      '--reporter="$GITHUB_WORKSPACE/apps/graphql-api/scripts/required-postgres-reporter.ts"'
    );
    const services = Object.values(build.services ?? {});
    expect(services.some(service => service.image === 'postgres:17')).toBe(true);
    const databaseCreation = build.steps.find(step => step.run?.includes('CREATE DATABASE darun_tier_dedupe'));
    expect(databaseCreation).toBeDefined();
    expect(build.steps.indexOf(databaseCreation!)).toBeLessThan(build.steps.indexOf(gate!));
    expect(databaseCreation?.run).toContain('ON_ERROR_STOP=1');
    expect(databaseCreation?.run).not.toContain('DATABASE_URL');
  });

  it.each([
    ['PullRequest.yaml', 'content-sync-postgres'],
    ['TierWeb.yaml', 'tier-postgres'],
  ])('%s requires the shared PostgREST gate against its disposable PostgreSQL service', (name, service) => {
    const build = workflow(name).jobs[gateJobs[name]!]!;
    const serviceId = `\${{ job.services.${service}.id }}`;
    const gate = build.steps.find(step => step.run === `bash scripts/test-tier-postgrest-ci.sh "${serviceId}"`);
    expect(gate).toBeDefined();
    expect(gate?.if).toBeUndefined();
    expect(gate?.['continue-on-error']).not.toBe(true);
    expect(build.services?.[service]?.image).toBe('postgres:17');
  });

  it('builds Tier for deployment only after the PostgREST gate passes', () => {
    const build = workflow('TierWeb.yaml').jobs.build;
    const gate = build.steps.find(step => step.run?.startsWith('bash scripts/test-tier-postgrest-ci.sh'));
    const buildStep = build.steps.find(step => step.run === 'pnpm --filter tier-web run cloudflare:build');
    expect(gate).toBeDefined();
    expect(buildStep).toBeDefined();
    expect(build.steps.indexOf(gate!)).toBeLessThan(build.steps.indexOf(buildStep!));
  });

  it.each(['PullRequest.yaml', 'TierWeb.yaml'])('%s verifies Tier migrations without skipped tests', name => {
    const gate = workflow(name).jobs[gateJobs[name]!]!.steps.find(
      step => step.env?.REQUIRED_POSTGRES_GROUP === 'tier-migrations'
    );
    expect(gate?.if).toBeUndefined();
    expect(gate?.['continue-on-error']).not.toBe(true);
    expect(gate?.env?.TIER_MIGRATION_TEST_DATABASE_URL).toMatch(/\/darun_tier_migrations$/);
    expect(gate?.run).toContain('src/migrate.pg.test.ts');
    expect(gate?.run).toContain('required-postgres-reporter.ts');
  });

  it('keeps the gate on PRs and requires a successful build before deployment', () => {
    expect(workflow('PullRequest.yaml').on).toHaveProperty('pull_request');
    const deploy = workflow('TierWeb.yaml').jobs.deploy;
    expect(deploy.needs).toBe('build');
    // A branch can edit this condition; the trunk-only rule on the tier-web-prod environment guards its secrets.
    expect(deploy.if).toBe("${{ github.ref == 'refs/heads/trunk' && (github.event_name == 'push' || inputs.deploy) }}");
  });

  it('deploys trunk changes to anything the Tier Worker is built from', () => {
    const push = workflow('TierWeb.yaml').on.push;
    expect(push?.branches).toEqual(['trunk']);
    const directories = new Map(
      readdirSync(join(root, 'libs/shared')).flatMap(directory => {
        const manifest = join(root, 'libs/shared', directory, 'package.json');
        return existsSync(manifest)
          ? [[JSON.parse(readFileSync(manifest, 'utf8')).name, `libs/shared/${directory}`]]
          : [];
      })
    );
    const sources = new Set(['apps/tier-web']);
    for (const source of sources) {
      const { dependencies = {} } = JSON.parse(readFileSync(join(root, source, 'package.json'), 'utf8'));
      for (const [name, version] of Object.entries<string>(dependencies)) {
        if (!version.startsWith('workspace:')) continue;
        expect(directories.get(name), name).toBeDefined();
        sources.add(directories.get(name)!);
      }
    }
    expect(sources.size).toBeGreaterThan(1);
    for (const source of sources) expect(push?.paths).toContain(`${source}/**`);
  });

  it('finishes production runs one at a time without cancelling a migration', () => {
    expect(workflow('TierWeb.yaml').concurrency).toEqual({
      group:
        "${{ github.ref == 'refs/heads/trunk' && (github.event_name == 'push' || inputs.deploy) && 'tier-web-prod' || format('tier-web-build-{0}', github.run_id) }}",
      'cancel-in-progress': false,
    });
  });

  it('keeps runs that cannot deploy from replacing a waiting deployment', () => {
    const { concurrency, jobs } = workflow('TierWeb.yaml');
    const deployCondition = jobs.deploy.if!.replace(/^\$\{\{ | \}\}$/g, '');
    expect(concurrency?.group).toContain(`\${{ ${deployCondition} && 'tier-web-prod' ||`);
  });

  describe('a commit that trunk has moved past', () => {
    const steps = () => workflow('TierWeb.yaml').jobs.deploy.steps.filter(step => step.run);
    const guard = () => steps().find(step => step.run?.includes('git diff --quiet'))!;

    function deployAfter(changes: Record<string, string | null>) {
      const directory = mkdtempSync(join(tmpdir(), 'darun-tier-guard-'));
      const run = (cwd: string, command: string, ...args: string[]) =>
        spawnSync(command, args, {
          cwd,
          encoding: 'utf8',
          env: { PATH: process.env.PATH, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' },
        });
      const commit = (cwd: string) => {
        for (const args of [
          ['add', '--all'],
          ['-c', 'user.name=ci', '-c', 'user.email=ci@example.invalid', 'commit', '--quiet', '--message', 'change'],
        ]) {
          const result = run(cwd, 'git', ...args);
          expect(result.status, result.stderr).toBe(0);
        }
      };
      const write = (path: string, content: string) => {
        mkdirSync(dirname(join(origin, path)), { recursive: true });
        writeFileSync(join(origin, path), content);
      };
      const origin = join(directory, 'origin');
      try {
        mkdirSync(origin);
        run(origin, 'git', 'init', '--quiet', '--initial-branch=trunk');
        write('apps/tier-web/src/app/page.tsx', 'first');
        write('apps/service-web/page.tsx', 'first');
        commit(origin);
        run(directory, 'git', 'clone', '--quiet', '--depth=1', `file://${origin}`, 'checkout');
        for (const [path, content] of Object.entries(changes)) {
          if (content === null) rmSync(join(origin, path));
          else write(path, content);
        }
        if (Object.keys(changes).length) commit(origin);
        return run(join(directory, 'checkout'), '/bin/bash', '-ec', guard().run!);
      } finally {
        rmSync(directory, { recursive: true, force: true });
      }
    }

    it.each([
      ['nothing newer', {}],
      ['a newer commit outside Tier', { 'apps/service-web/page.tsx': 'second' }],
    ])('deploys with %s', (_label, changes) => {
      const result = deployAfter(changes);
      expect(result.status, result.stderr).toBe(0);
    });

    it.each([
      ['edits a nested Tier file', { 'apps/tier-web/src/app/page.tsx': 'second' }],
      ['adds a Tier migration', { 'apps/tier-web/drizzle/0005_next.sql': 'SELECT 1' }],
      ['deletes a Tier file', { 'apps/tier-web/src/app/page.tsx': null }],
      ['changes the lockfile', { 'pnpm-lock.yaml': 'second' }],
    ])('stops when a newer commit %s', (_label, changes) => {
      const result = deployAfter(changes);
      expect(result.status).toBe(1);
      expect(result.stdout).toContain('deploy=true');
    });

    it('is compared on every path that starts a deployment, before anything reaches production', () => {
      const compared = [...guard().run!.matchAll(/^\s*'([^']+)'/gm)].map(match => match[1]);
      expect(compared).toEqual(workflow('TierWeb.yaml').on.push?.paths);
      expect(guard().if).toBeUndefined();
      expect(guard()['continue-on-error']).not.toBe(true);
      expect(steps()[0]).toEqual(guard());
    });
  });

  it('changes the production database only after the build and the Cloudflare token check, then deploys that build', () => {
    const runs = workflow('TierWeb.yaml').jobs.deploy.steps.flatMap(step => (step.run ? [step.run] : []));
    const order = [
      'Missing TIER_DATABASE_URL',
      'run cloudflare:build',
      'wrangler deployments list > /dev/null',
      'tier-web run migrate',
      'opennextjs-cloudflare deploy -- --keep-vars',
    ].map(command => runs.findIndex(run => run.includes(command)));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((left, right) => left - right));
    expect(order.at(-1)).toBe(runs.length - 1);
  });

  it.each([
    ['', []],
    ['0001_orange_queen_noir', ['--baseline-through=0001_orange_queen_noir']],
    ['0001; echo injected', ['--baseline-through=0001; echo injected']],
  ])('passes the baseline %j to the migration as a single argument', (baseline, expected) => {
    const step = workflow('TierWeb.yaml').jobs.deploy.steps.find(({ run }) => run?.includes('tier-web run migrate'))!;
    expect(step.env?.BASELINE_THROUGH).toBe('${{ inputs.baseline_through }}');
    const result = spawnSync('/bin/bash', ['-ec', `pnpm() { printf '%s\\n' "\${@:5}"; }\n${step.run}`], {
      encoding: 'utf8',
      env: { PATH: process.env.PATH, BASELINE_THROUGH: baseline },
    });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout.split('\n').filter(Boolean)).toEqual(expected);
  });

  it('limits synthetic public configuration to build-only runs and keeps deployment on real values', () => {
    const config = workflow('TierWeb.yaml');
    for (const [name, fallback] of [
      ['NEXT_PUBLIC_SUPABASE_URL', 'https://supabase.invalid'],
      ['NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_ci_build_only'],
    ]) {
      expect(config.jobs.build.env?.[name]).toBe(
        `\${{ vars.${name} || (github.event_name == 'workflow_dispatch' && !inputs.deploy && '${fallback}') || '' }}`
      );
      const deploymentCheck = config.jobs.deploy.steps.find(step =>
        step.run?.includes('Missing TIER_CLOUDFLARE_API_TOKEN')
      );
      expect(deploymentCheck?.env?.[name]).toBe(`\${{ vars.${name} }}`);
    }
  });

  it.each([
    [0, 0, true, 0],
    [17, 0, true, 17],
    [0, 18, true, 18],
    [0, 0, false, 1],
  ] as const)(
    'Tier dedupe exit %i, PostgREST exit %i, and configured environment %s preserve the build prerequisite',
    (dedupeExit, postgrestExit, configured, expected) => {
      const directory = mkdtempSync(join(tmpdir(), 'darun-tier-ci-'));
      try {
        const log = join(directory, 'calls');
        writeFileSync(log, '');
        for (const command of ['pnpm', 'docker', 'bash']) {
          const executable = join(directory, command);
          writeFileSync(
            executable,
            `#!/bin/sh
printf '%s\\n' "$*" >> "$TIER_CI_LOG"
case "$*" in
  *src/remove-duplicates.pg.test.ts*) exit "$TIER_CI_GATE_EXIT";;
  scripts/test-tier-postgrest-ci.sh" "*) exit "$TIER_CI_POSTGREST_EXIT";;
esac
`
          );
          chmodSync(executable, 0o755);
        }
        const steps = workflow('TierWeb.yaml').jobs.build.steps.filter(step => step.run);
        const result = spawnSync(
          '/bin/sh',
          ['-e', '-c', steps.map(step => step.run?.replace(/\$\{\{[^}]+\}\}/g, 'fixture-service')).join('\n')],
          {
            encoding: 'utf8',
            timeout: 5000,
            env: {
              PATH: `${directory}:${process.env.PATH}`,
              GITHUB_WORKSPACE: root,
              NEXT_PUBLIC_SUPABASE_URL: configured ? 'https://supabase.invalid' : '',
              NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'ci-fixture',
              TIER_CI_LOG: log,
              TIER_CI_GATE_EXIT: String(dedupeExit),
              TIER_CI_POSTGREST_EXIT: String(postgrestExit),
            },
          }
        );
        expect(result.error).toBeUndefined();
        expect(result.status, result.stderr).toBe(expected);
        const calls = readFileSync(log, 'utf8').split('\n');
        expect(calls.some(call => call.includes('src/remove-duplicates.pg.test.ts'))).toBe(true);
        expect(calls.includes('scripts/test-tier-postgrest-ci.sh fixture-service')).toBe(dedupeExit === 0);
        expect(calls.includes('--filter tier-web run cloudflare:build')).toBe(
          dedupeExit === 0 && postgrestExit === 0 && configured
        );
      } finally {
        rmSync(directory, { recursive: true, force: true });
      }
    }
  );
});
