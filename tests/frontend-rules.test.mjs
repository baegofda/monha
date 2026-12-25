import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, symlinkSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { makeTempDir, writeFile } from './helpers.mjs';

const PLUGIN_DIR = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'plugins',
  'monha-frontend',
);
const HOOK = path.join(PLUGIN_DIR, 'hooks', 'rules.mjs');
const SKILL_DIR = path.join(PLUGIN_DIR, 'skills', 'frontend-rules');

const start = (cwd, agentType, raw) => {
  const env = { ...process.env };

  delete env.CLAUDE_PROJECT_DIR;

  const { stdout } = spawnSync(process.execPath, [HOOK], {
    input:
      raw ??
      JSON.stringify({
        hook_event_name: 'SubagentStart',
        cwd,
        ...(agentType ? { agent_type: agentType } : {}),
      }),
    encoding: 'utf-8',
    env,
  });

  return stdout.trim() === ''
    ? null
    : JSON.parse(stdout).hookSpecificOutput.additionalContext;
};

test('하네스의 에이전트가 아니면 코드 규칙을 넣지 않는다', () => {
  const cwd = makeTempDir('rules');

  assert.equal(start(cwd, 'Explore'), null);
  assert.equal(start(cwd, 'monhax:developer'), null);
  assert.equal(start(cwd, null), null);
  assert.equal(start(cwd, null, '{ not json'), null);
});

test('하네스의 에이전트에는 규칙 문서의 절대 경로와 표를 넣는다', () => {
  const cwd = makeTempDir('rules');
  const context = start(cwd, 'monha:developer');

  assert.match(context, /^\[monha-frontend 코드 규칙\]\n프론트엔드 코드를/);
  assert.ok(context.includes(`\`${SKILL_DIR}\` 폴더`));
  assert.ok(!context.includes('${CLAUDE_SKILL_DIR}'));
  assert.ok(!context.includes('description:'));
  assert.ok(context.length < 10000);
  assert.match(start(cwd, 'monha-frontend:designer'), /코드 규칙/);
});

test('설정으로 이름을 바꾼 에이전트에도 넣어 준다', () => {
  const cwd = makeTempDir('rules');

  writeFile(
    cwd,
    '.monha.json',
    JSON.stringify({ agents: { reviewer: 'my-reviewer' } }),
  );

  assert.match(start(cwd, 'my-reviewer'), /코드 규칙/);
  assert.equal(start(cwd, 'other-reviewer'), null);
});

test('표에 적은 문서와 폴더에 있는 문서가 같다', () => {
  const context = start(makeTempDir('rules'), 'monha:reviewer');
  const listed = [...context.matchAll(/^\| `([a-z0-9-]+\.md)`/gm)]
    .map(([, file]) => file)
    .sort();
  const actual = readdirSync(SKILL_DIR)
    .filter((file) => file.endsWith('.md') && file !== 'SKILL.md')
    .sort();

  assert.deepEqual(listed, actual);
  assert.ok(listed.every((file) => existsSync(path.join(SKILL_DIR, file))));
});

const ALLOW_HOOK = path.join(PLUGIN_DIR, 'hooks', 'allow-read.mjs');

const decide = (toolName, filePath) => {
  const { stdout } = spawnSync(process.execPath, [ALLOW_HOOK], {
    input: JSON.stringify({
      hook_event_name: 'PreToolUse',
      tool_name: toolName,
      tool_input: { file_path: filePath },
    }),
    encoding: 'utf-8',
  });

  return stdout.trim() === ''
    ? null
    : JSON.parse(stdout).hookSpecificOutput.permissionDecision;
};

test('플러그인의 규칙 문서를 읽는 Read만 허용한다', () => {
  const outside = makeTempDir('rules');

  writeFile(outside, 'naming.md', '# 밖의 문서\n');

  assert.equal(decide('Read', path.join(SKILL_DIR, 'naming.md')), 'allow');
  assert.equal(decide('Read', path.join(SKILL_DIR, 'SKILL.md')), 'allow');
  assert.equal(decide('Read', path.join(outside, 'naming.md')), null);
  assert.equal(decide('Read', path.join(SKILL_DIR, 'missing.md')), null);
  assert.equal(decide('Read', path.join(SKILL_DIR, '..', '..', 'hooks', 'rules.mjs')), null);
  assert.equal(decide('Read', path.join(SKILL_DIR, '..', '..', '..', '..', 'README.md')), null);
  assert.equal(decide('Read', 'naming.md'), null);
  assert.equal(decide('Edit', path.join(SKILL_DIR, 'naming.md')), null);
});

test('규칙 폴더 안의 심볼릭 링크가 밖을 가리키면 허용하지 않는다', () => {
  const outside = makeTempDir('rules');
  const link = path.join(makeTempDir('link'), 'frontend-rules');

  writeFile(outside, 'secret.md', '# 밖의 문서\n');
  symlinkSync(path.join(outside, 'secret.md'), `${link}.md`);

  assert.equal(decide('Read', `${link}.md`), null);
});
