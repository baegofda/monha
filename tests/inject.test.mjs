import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { symlinkSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { makeTempDir, runHook, writeFile } from './helpers.mjs';

const start = (cwd, agentType) =>
  runHook('inject.mjs', {
    payload: {
      hook_event_name: 'SubagentStart',
      cwd,
      ...(agentType ? { agent_type: agentType } : {}),
    },
  });

const contextOf = (outputs) =>
  outputs[0]?.hookSpecificOutput?.additionalContext ?? null;

test('하네스의 에이전트가 아니면 아무것도 넣지 않는다', () => {
  const cwd = makeTempDir('inject');

  assert.deepEqual(start(cwd, 'Explore'), []);
  assert.deepEqual(start(cwd, 'general-purpose'), []);
  assert.deepEqual(start(cwd, null), []);
  assert.deepEqual(runHook('inject.mjs', { raw: '{ not json' }), []);
});

test('설정 파일이 없으면 기본 경로와 찾은 검사를 알려 준다', () => {
  const cwd = makeTempDir('inject');

  writeFile(cwd, 'package.json', JSON.stringify({ scripts: { lint: 'x' } }));
  writeFile(cwd, 'pnpm-lock.yaml', '');
  writeFile(cwd, 'docs/spec.md', '# spec\n');

  const outputs = start(cwd, 'monha:developer');
  const context = contextOf(outputs);

  assert.equal(outputs[0].hookSpecificOutput.hookEventName, 'SubagentStart');
  assert.match(context, /^\[monha 프로젝트 설정\]/);
  assert.match(context, /요구사항 문서: `docs\/spec\.md` \(있습니다\)/);
  assert.match(context, /설계 문서: `docs\/design\.md` \(아직 없습니다\)/);
  assert.match(context, /규칙 문서: 설정에 적힌 것이 없습니다/);
  assert.match(context, /검사 명령: `pnpm -s lint`/);
  assert.match(context, /`\.monha\.json`이 없습니다/);
});

test('설정 파일에 적은 경로, 규칙 문서, 검사 명령을 알려 준다', () => {
  const cwd = makeTempDir('inject');

  writeFile(
    cwd,
    '.monha.json',
    JSON.stringify({
      docs: { spec: 'spec/prd.md' },
      rules: ['.frontend-rules/', 'CONTRIBUTING.md'],
      checks: ['cargo test'],
    }),
  );

  const context = contextOf(start(cwd, 'monha:planner'));

  assert.match(context, /요구사항 문서: `spec\/prd\.md` \(아직 없습니다\)/);
  assert.match(context, /규칙 문서: `\.frontend-rules\/`, `CONTRIBUTING\.md`/);
  assert.match(context, /검사 명령: `cargo test`/);
});

test('설정으로 이름을 바꾼 에이전트에도 넣어 준다', () => {
  const cwd = makeTempDir('inject');

  writeFile(
    cwd,
    '.monha.json',
    JSON.stringify({ agents: { reviewer: 'my-reviewer' } }),
  );

  assert.match(contextOf(start(cwd, 'my-reviewer')), /\[monha 프로젝트 설정\]/);
  assert.deepEqual(start(cwd, 'other-reviewer'), []);
});

test('검사 명령을 찾지 못했거나 설정 파일에 문제가 있으면 그 사실을 알려 준다', () => {
  const cwd = makeTempDir('inject');

  writeFile(cwd, '.monha.json', '{ not json');

  const context = contextOf(start(cwd, 'monha:qa'));

  assert.match(context, /검사 명령: 찾지 못했습니다/);
  assert.match(context, /설정 파일의 문제: \.monha\.json을 JSON 객체로 읽지 못해/);
});

test('프론트엔드 묶음의 에이전트에도 프로젝트 설정을 넣는다', () => {
  const cwd = makeTempDir('inject');

  assert.match(
    contextOf(start(cwd, 'monha-frontend:designer')),
    /\[monha 프로젝트 설정\]/,
  );
  assert.deepEqual(start(cwd, 'monhax:designer'), []);
});

test('심볼릭 링크를 거친 경로로 실행해도 설정을 넣는다', () => {
  const cwd = makeTempDir('inject');
  const link = path.join(makeTempDir('link'), 'plugin');

  symlinkSync(path.resolve('plugins/monha'), link);

  const { stdout } = spawnSync('node', [path.join(link, 'hooks/inject.mjs')], {
    input: JSON.stringify({ cwd, agent_type: 'monha:qa' }),
    encoding: 'utf-8',
  });

  assert.match(stdout, /monha 프로젝트 설정/);
});
