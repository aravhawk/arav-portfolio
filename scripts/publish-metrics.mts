// Run after refresh-metrics.mts on GitHub Actions. No dependency install needed.
import { execFileSync } from 'node:child_process';

const snapshot = 'content/metrics.snapshot.json';
const title = 'chore(metrics): weekly snapshot refresh';

type Command = (...args: string[]) => string;

function command(program: string): Command {
  return (...args) => execFileSync(program, args, { encoding: 'utf8' }).trim();
}

export function publishMetrics(env: Record<string, string | undefined>, git: Command, gh: Command) {
  if (env.GITHUB_REF !== 'refs/heads/main') return;
  if (!git('status', '--porcelain', '--', snapshot)) {
    console.log('Snapshot unchanged, nothing to publish.');
    return;
  }

  if (!env.GITHUB_RUN_ID || !env.GITHUB_RUN_ATTEMPT) throw new Error('Missing Actions run ID or attempt.');
  const branch = `metrics/snapshot-${env.GITHUB_RUN_ID}-${env.GITHUB_RUN_ATTEMPT}`;
  const ref = `refs/heads/${branch}`;
  if (git('ls-remote', 'origin', ref)) throw new Error(`Branch already exists: ${branch}`);

  git('config', 'user.name', 'github-actions[bot]');
  git('config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com');
  git('switch', '-c', branch);
  // --only excludes unrelated staged files as well as unstaged changes.
  git('commit', '--only', '-s', '-m', title, '--', snapshot);
  const head = git('rev-parse', 'HEAD');
  git('push', 'origin', `${head}:${ref}`);

  const run = `${env.GITHUB_SERVER_URL}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}`;
  const pr = gh(
    'pr', 'create', '--base', 'main', '--head', branch,
    '--title', title, '--body', `Refresh the metrics snapshot from ${run}.`,
  );
  console.log(pr);
  const info = JSON.parse(gh('pr', 'view', pr, '--json', 'baseRefName,headRefName,headRefOid,changedFiles,files'));
  if (
    info.baseRefName !== 'main' || info.headRefName !== branch || info.headRefOid !== head ||
    info.changedFiles !== 1 || info.files.length !== 1 || info.files[0].path !== snapshot
  ) {
    throw new Error('Refusing to merge an unexpected snapshot PR head, base or file list.');
  }

  gh('pr', 'merge', pr, '--merge', '--match-head-commit', head);
  if (gh('pr', 'view', pr, '--json', 'state', '--jq', '.state') !== 'MERGED') {
    throw new Error(`Snapshot PR did not merge: ${pr}`);
  }

  // Leave the branch alone if someone pushed to it after the merge.
  if (git('ls-remote', 'origin', ref) === `${head}\t${ref}`) {
    git('push', 'origin', '--delete', ref);
  }
}

if (import.meta.main) publishMetrics(process.env, command('git'), command('gh'));
