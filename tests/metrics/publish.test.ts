import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { publishMetrics } from '../../scripts/publish-metrics.mts';

const env = {
  GITHUB_REF: 'refs/heads/main',
  GITHUB_RUN_ID: '42',
  GITHUB_RUN_ATTEMPT: '2',
  GITHUB_SERVER_URL: 'https://github.com',
  GITHUB_REPOSITORY: 'owner/repo',
};
const snapshot = 'content/metrics.snapshot.json';
const branch = 'metrics/snapshot-42-2';
const pr = 'https://github.com/owner/repo/pull/12';

describe('weekly snapshot publication', () => {
  it('does nothing on a non-main dispatch or an unchanged main snapshot', () => {
    const git = vi.fn(() => '');
    const gh = vi.fn(() => '');
    publishMetrics({ ...env, GITHUB_REF: 'refs/heads/test' }, git, gh);
    expect(git).not.toHaveBeenCalled();
    publishMetrics(env, git, gh);
    expect(git).toHaveBeenCalledExactlyOnceWith('status', '--porcelain', '--', snapshot);
    expect(gh).not.toHaveBeenCalled();
  });

  it.each(['merged', 'blocked', 'branch moved'])('pins the snapshot merge and checks cleanup (%s)', (scenario) => {
    const cwd = mkdtempSync(join(tmpdir(), 'publish-metrics-'));
    try {
      const git = (...args: string[]) => execFileSync('git', args, {
        cwd,
        encoding: 'utf8',
        stdio: 'pipe',
        env: { NODE_ENV: 'test', PATH: process.env.PATH, GIT_CONFIG_GLOBAL: '/dev/null' },
      }).trim();
      git('init', '--quiet', '-b', 'main');
      git('init', '--quiet', '--bare', 'remote.git');
      git('remote', 'add', 'origin', './remote.git');
      mkdirSync(join(cwd, 'content'));
      writeFileSync(join(cwd, snapshot), '{}');
      git('add', snapshot);
      git('-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit', '-qm', 'Initial snapshot');
      const main = git('rev-parse', 'HEAD');
      writeFileSync(join(cwd, snapshot), '{"updated":true}');
      writeFileSync(join(cwd, 'other'), 'unrelated');
      git('add', 'other');

      const gh = vi.fn((...args: string[]) => {
        const head = git('rev-parse', 'HEAD');
        if (args[1] === 'create') {
          expect(args.slice(2, 6)).toEqual(['--base', 'main', '--head', branch]);
          expect(git('ls-remote', 'origin')).toBe(`${head}\trefs/heads/${branch}`);
          expect(git('diff', '--name-only', main, head)).toBe(snapshot);
          expect(git('log', '-1', '--format=%B')).toContain('Signed-off-by: github-actions[bot]');
          return pr;
        }
        if (args[1] === 'merge') {
          expect(args).toEqual(['pr', 'merge', pr, '--merge', '--match-head-commit', head]);
          return '';
        }
        expect(args.slice(0, 3)).toEqual(['pr', 'view', pr]);
        if (args.includes('state')) {
          if (scenario === 'branch moved') {
            git('commit', '-qm', 'Later change');
            git('push', 'origin', branch);
          }
          return scenario === 'blocked' ? 'OPEN' : 'MERGED';
        }
        return JSON.stringify({
          baseRefName: 'main', headRefName: branch, headRefOid: head, changedFiles: 1, files: [{ path: snapshot }],
        });
      });
      if (scenario === 'blocked') {
        expect(() => publishMetrics(env, git, gh)).toThrow(/did not merge/);
      } else {
        publishMetrics(env, git, gh);
      }
      expect(gh.mock.calls.map((args) => args[1])).toEqual(['create', 'view', 'merge', 'view']);
      expect(git('rev-parse', 'main')).toBe(main);
      if (scenario === 'merged') {
        expect(git('ls-remote', 'origin')).toBe('');
      } else {
        expect(git('ls-remote', 'origin')).toBe(`${git('rev-parse', 'HEAD')}\trefs/heads/${branch}`);
      }
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });

  it.each([
    { headRefOid: 'unexpected' },
    { baseRefName: 'other' },
    { changedFiles: 2 },
    { files: [{ path: 'other' }] },
  ])('refuses a mismatched PR and leaves the branch intact (%j)', (change) => {
    const git = vi.fn((...args: string[]) => {
      if (args[0] === 'status') return 'M ' + snapshot;
      if (args[0] === 'rev-parse') return 'expected';
      return '';
    });
    const gh = vi.fn((...args: string[]) => args[1] === 'create' ? pr : JSON.stringify({
      baseRefName: 'main', headRefName: branch, headRefOid: 'expected',
      changedFiles: 1, files: [{ path: snapshot }], ...change,
    }));
    expect(() => publishMetrics(env, git, gh)).toThrow(/Refusing to merge/);
    expect(gh.mock.calls.map((args) => args[1])).toEqual(['create', 'view']);
    expect(git.mock.calls.flat()).not.toContain('--delete');
  });
});
