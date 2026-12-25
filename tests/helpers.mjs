import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HOOKS_DIR = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'plugins',
  'monha',
  'hooks',
);

export const makeTempDir = (prefix) =>
  mkdtempSync(path.join(os.tmpdir(), `monha-${prefix}-`));

export const writeFile = (root, file, content) => {
  const target = path.join(root, file);

  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, content);
};

export const git = (root, args) =>
  execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.com', ...args],
    { cwd: root, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'] },
  );

export const makeRepo = (files) => {
  const root = makeTempDir('repo');

  git(root, ['init', '-q']);

  for (const [file, content] of Object.entries(files)) {
    writeFile(root, file, content);
  }

  git(root, ['add', '-A']);
  git(root, ['commit', '-q', '-m', 'init']);

  return root;
};

export const runHook = (script, { args = [], payload, dataDir, raw }) => {
  const env = { ...process.env };

  delete env.CLAUDE_PROJECT_DIR;
  delete env.CLAUDE_PLUGIN_DATA;

  if (dataDir) {
    env.CLAUDE_PLUGIN_DATA = dataDir;
  }

  const result = spawnSync(
    process.execPath,
    [path.join(HOOKS_DIR, script), ...args],
    { input: raw ?? JSON.stringify(payload), encoding: 'utf-8', env },
  );

  return result.stdout.trim() === '' ? [] : [JSON.parse(result.stdout)];
};
