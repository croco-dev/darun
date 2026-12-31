import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

test('the installed commit hook checks index blobs without changing staged or unstaged content', () => {
  const fixture = mkdtempSync(path.join(tmpdir(), 'darun-lint-staged-'));
  const env = {
    ...process.env,
    PATH: `${path.join(root, 'node_modules/.bin')}${path.delimiter}${process.env.PATH}`,
  };
  // A fixture must never inherit the invoking commit's index or repository.
  for (const name of ['GIT_INDEX_FILE', 'GIT_DIR', 'GIT_WORK_TREE', 'LEFTHOOK', 'LEFTHOOK_EXCLUDE', 'LEFTHOOK_ONLY']) {
    delete env[name];
  }
  const run = (command, args) => {
    const result = spawnSync(command, args, {
      cwd: fixture,
      env,
      encoding: 'utf8',
      timeout: 60_000,
    });
    assert.ifError(result.error);
    return {
      status: result.status,
      output: `${result.stdout}${result.stderr}`,
    };
  };
  const git = (...args) => {
    const result = run('git', args);
    assert.equal(result.status, 0, result.output);
    return result.output;
  };
  const hook = () => run('lefthook', ['run', 'pre-commit', '--no-auto-install', '--no-tty', '--colors', 'off']);
  const file = 'nested/space and $literal.js';
  const good = 'export const value = 17;\n';
  const fixable = 'export const value = 17\n';
  const check = (staged, working, expected) => {
    writeFileSync(path.join(fixture, file), staged);
    git('add', '--', file);
    writeFileSync(path.join(fixture, file), working);
    const beforeIndex = git('ls-files', '--stage');
    const result = hook();
    assert.equal(result.status, expected, result.output);
    assert.equal(git('show', `:0:${file}`), staged);
    assert.equal(git('ls-files', '--stage'), beforeIndex);
    assert.equal(readFileSync(path.join(fixture, file), 'utf8'), working);
    return result;
  };

  try {
    git('init', '--quiet');
    copyFileSync(path.join(root, 'lefthook.yml'), path.join(fixture, 'lefthook.yml'));
    mkdirSync(path.join(fixture, 'scripts'));
    if (existsSync(path.join(root, 'scripts/lint-staged.mjs'))) {
      copyFileSync(path.join(root, 'scripts/lint-staged.mjs'), path.join(fixture, 'scripts/lint-staged.mjs'));
    }
    symlinkSync(path.join(root, 'node_modules'), path.join(fixture, 'node_modules'), 'dir');
    writeFileSync(path.join(fixture, 'package.json'), JSON.stringify({ private: true }));
    writeFileSync(path.join(fixture, 'pnpm-workspace.yaml'), 'verifyDepsBeforeRun: false\n');
    writeFileSync(
      path.join(fixture, '.oxlintrc.json'),
      JSON.stringify({ categories: { correctness: 'off' }, rules: { 'no-undef': 'error' } })
    );
    writeFileSync(path.join(fixture, '.oxfmtrc.json'), JSON.stringify({ semi: true }));
    // The hook checks the committed configuration, so it must be in the index.
    git('add', '--', 'package.json', '.oxlintrc.json', '.oxfmtrc.json');
    mkdirSync(path.join(fixture, 'nested'));

    const failed = check(fixable, fixable, 1);
    assert.match(failed.output, /Format issues/);
    check(good, good, 0);
    // The worktree is cleanly formatted, but the committed blob is not.
    check(fixable, good, 1);
    // Unstaged edits must neither fail the staged check nor get included in it.
    check(good, 'export const value = missing\n', 0);
    const unfixable = check('export const value = missing;\n', good, 1);
    assert.match(unfixable.output, /no-undef/);

    // Renames, deletions and a commit with no lintable paths use the same index.
    check(good, good, 0);
    git(
      '-c',
      'user.name=Fixture',
      '-c',
      'user.email=fixture@example.invalid',
      '-c',
      'commit.gpgsign=false',
      'commit',
      '--quiet',
      '-m',
      'fixture'
    );
    git('mv', '--', file, 'nested/renamed.js');
    assert.equal(hook().status, 0);
    rmSync(path.join(fixture, 'nested/renamed.js'));
    git('add', '-u');
    assert.equal(hook().status, 0);
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});

test('a failed snapshot setup reports its own error and leaves no copy behind', () => {
  const fixture = mkdtempSync(path.join(tmpdir(), 'darun-lint-cleanup-'));
  const repository = path.join(fixture, 'repository');
  const temporary = path.join(fixture, 'tmp');
  const bin = path.join(fixture, 'bin');
  const env = { ...process.env, TMPDIR: temporary };
  for (const name of ['GIT_INDEX_FILE', 'GIT_DIR', 'GIT_WORK_TREE']) delete env[name];
  const git = (...args) => {
    const result = spawnSync('git', args, { cwd: repository, env, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  };
  const lintStaged = (overrides = {}) =>
    spawnSync(process.execPath, [path.join(root, 'scripts/lint-staged.mjs')], {
      cwd: repository,
      env: { ...env, ...overrides },
      encoding: 'utf8',
      timeout: 60_000,
    });

  try {
    for (const directory of [repository, temporary, bin]) mkdirSync(directory);
    const otherRun = path.join(temporary, 'darun-staged-other');
    mkdirSync(otherRun);
    writeFileSync(path.join(otherRun, 'kept.js'), 'kept');
    git('init', '--quiet');
    symlinkSync(path.join(root, 'node_modules'), path.join(repository, 'node_modules'), 'dir');
    mkdirSync(path.join(repository, 'app'));
    writeFileSync(path.join(repository, 'package.json'), JSON.stringify({ private: true }));
    writeFileSync(path.join(repository, 'app/package.json'), JSON.stringify({ private: true }));
    writeFileSync(path.join(repository, 'app/index.js'), 'export const value = 17;\n');
    git('add', '--', 'package.json', 'app');
    writeFileSync(path.join(repository, 'app/index.js'), 'export const value = 18;\n');
    const index = git('ls-files', '--stage');
    const expectClean = () => {
      assert.deepEqual(readdirSync(temporary), ['darun-staged-other']);
      assert.equal(readFileSync(path.join(otherRun, 'kept.js'), 'utf8'), 'kept');
      assert.equal(git('ls-files', '--stage'), index);
      assert.equal(readFileSync(path.join(repository, 'app/index.js'), 'utf8'), 'export const value = 18;\n');
    };

    const realGit = spawnSync('which', ['git'], { encoding: 'utf8' }).stdout.trim();
    writeFileSync(
      path.join(bin, 'git'),
      `#!/bin/sh\nif [ "$1" = checkout-index ]; then echo 'no space left for the copy' >&2; exit 1; fi\nexec "${realGit}" "$@"\n`,
      { mode: 0o755 }
    );
    const copyFailed = lintStaged({ PATH: `${bin}${path.delimiter}${env.PATH}` });
    assert.equal(copyFailed.status, 1);
    assert.match(copyFailed.stderr, /no space left for the copy/);
    expectClean();

    writeFileSync(path.join(repository, 'app/node_modules'), 'not a directory');
    const linkFailed = lintStaged();
    assert.equal(linkFailed.status, 1);
    assert.match(linkFailed.stderr, /ENOTDIR/);
    expectClean();

    rmSync(path.join(repository, 'app/node_modules'));
    const passed = lintStaged();
    assert.equal(passed.status, 0, passed.stderr);
    expectClean();

    writeFileSync(path.join(repository, 'app/index.js'), 'export const value = 17\n');
    git('add', '--', 'app/index.js');
    const rejected = lintStaged();
    assert.equal(rejected.status, 1);
    assert.match(rejected.stderr, /Staged content failed/);
    assert.deepEqual(readdirSync(temporary), ['darun-staged-other']);
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});
