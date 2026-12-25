import assert from 'node:assert/strict';
import { test } from 'node:test';

import { inspectCommand } from '../plugins/monha/lib/inspect-command.mjs';
import { makeTempDir, runHook, writeFile } from './helpers.mjs';

const bash = (cwd, agentType, command) => ({
  hook_event_name: 'PreToolUse',
  tool_name: 'Bash',
  tool_input: { command },
  cwd,
  ...(agentType ? { agent_type: agentType, agent_id: 'a1' } : {}),
});

const isDenied = (outputs) =>
  outputs.some(
    (output) => output.hookSpecificOutput?.permissionDecision === 'deny',
  );

test('파일이나 저장소 상태를 바꾸는 명령을 짚는다', () => {
  const commands = [
    'git commit -m x',
    'git add -A',
    'git stash',
    'git checkout main',
    'echo a > out.txt',
    'pnpm format',
    'eslint --fix .',
    'npx prettier --write .',
    "sed -i '' s/a/b/ file.txt",
    'bash -c "git commit -m x"',
    'rm -rf src',
    'bun run format',
    'bun install',
    'bunx prettier --write .',
    'pnpx eslint --fix .',
  ];

  for (const command of commands) {
    assert.notEqual(inspectCommand(command), null, command);
  }
});

test('읽기만 하는 명령은 통과시킨다', () => {
  const commands = [
    'git status',
    'git diff HEAD',
    'git log --oneline -5',
    'git stash list',
    'pnpm lint',
    'pnpm -s typecheck',
    'cat package.json',
    'grep -rn TODO src 2>/dev/null',
    'ls -la | head -5',
    'bun run lint',
    'bunx tsc --noEmit',
  ];

  for (const command of commands) {
    assert.equal(inspectCommand(command), null, command);
  }
});

test('리뷰어가 아닌 호출은 무엇을 실행하든 막지 않는다', () => {
  const cwd = makeTempDir('guard');
  const command = 'git commit -m x';

  assert.deepEqual(runHook('guard.mjs', { payload: bash(cwd, null, command) }), []);
  assert.deepEqual(
    runHook('guard.mjs', { payload: bash(cwd, 'monha:developer', command) }),
    [],
  );
  assert.deepEqual(
    runHook('guard.mjs', { payload: bash(cwd, 'reviewer', command) }),
    [],
  );
});

test('리뷰어의 쓰기 명령은 막고 읽기 명령은 통과시킨다', () => {
  const cwd = makeTempDir('guard');

  assert.equal(
    isDenied(
      runHook('guard.mjs', {
        payload: bash(cwd, 'monha:reviewer', 'git commit -m x'),
      }),
    ),
    true,
  );
  assert.deepEqual(
    runHook('guard.mjs', { payload: bash(cwd, 'monha:reviewer', 'git status') }),
    [],
  );
});

test('리뷰어의 명령을 읽지 못하면 막는다', () => {
  const cwd = makeTempDir('guard');
  const payload = { ...bash(cwd, 'monha:reviewer', ''), tool_input: {} };

  assert.equal(isDenied(runHook('guard.mjs', { payload })), true);
});

test('설정 파일에 적은 리뷰어 이름도 막고, 기본 리뷰어는 이름을 바꿔도 계속 막는다', () => {
  const cwd = makeTempDir('guard');

  writeFile(
    cwd,
    '.monha.json',
    JSON.stringify({ agents: { reviewer: 'my-reviewer' } }),
  );

  assert.equal(
    isDenied(
      runHook('guard.mjs', {
        payload: bash(cwd, 'my-reviewer', 'git commit -m x'),
      }),
    ),
    true,
  );
  assert.equal(
    isDenied(
      runHook('guard.mjs', {
        payload: bash(cwd, 'monha:reviewer', 'git commit -m x'),
      }),
    ),
    true,
  );
  assert.deepEqual(
    runHook('guard.mjs', { payload: bash(cwd, 'my-reviewer', 'git status') }),
    [],
  );
});

test('설정 파일이 깨져 있어도 기본 리뷰어는 막는다', () => {
  const cwd = makeTempDir('guard');

  writeFile(cwd, '.monha.json', '{ not json');

  assert.equal(
    isDenied(
      runHook('guard.mjs', {
        payload: bash(cwd, 'monha:reviewer', 'rm -rf src'),
      }),
    ),
    true,
  );
});

test('Bash가 아닌 도구와 해석하지 못한 입력은 지나친다', () => {
  const cwd = makeTempDir('guard');
  const payload = { ...bash(cwd, 'monha:reviewer', 'x'), tool_name: 'Read' };

  assert.deepEqual(runHook('guard.mjs', { payload }), []);
  assert.deepEqual(runHook('guard.mjs', { raw: '{ not json' }), []);
});

test('옵션 뒤에 오는 패키지 명령과 내장 쓰기 명령도 막는다', async () => {
  const { inspectCommand } = await import(
    '../plugins/monha/lib/inspect-command.mjs'
  );
  const blocked = [
    'pnpm -C a add x',
    'pnpm --filter a add x',
    'pnpm -w add x',
    'npm -w a install x',
    'npm --prefix a install',
    'bun --cwd a add x',
    'npm ci',
    'bun pm trust x',
    'bun pm cache rm',
    'bun create vite',
    'pnpm init',
    'npm version patch',
    'yarn',
    'yarn --cwd a',
    'yarn --frozen-lockfile',
    'pnpm --filter web exec eslint --fix .',
    'pnpm --filter web exec prettier --write .',
    'pnpm -C a exec eslint --fix .',
    'npm --prefix a exec eslint --fix .',
    'bun --cwd a x prettier --write .',
  ];
  const allowed = [
    'pnpm -C a test',
    'pnpm --filter a lint',
    'pnpm --filter add test',
    'npm version',
    'bun pm ls',
    'yarn --version',
    'yarn -v',
    'pnpm --filter web exec eslint .',
    'pnpm run build',
    'npm test',
  ];

  for (const command of blocked) {
    assert.notEqual(inspectCommand(command), null, command);
  }

  for (const command of allowed) {
    assert.equal(inspectCommand(command), null, command);
  }
});
