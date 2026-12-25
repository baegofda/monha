import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  DEFAULT_AGENTS,
  DEFAULT_CODE_EXTENSIONS,
  detectChecks,
  loadConfig,
  resolveChecks,
} from '../plugins/monha/lib/config.mjs';
import { makeTempDir, writeFile } from './helpers.mjs';

const packageJson = (scripts) => JSON.stringify({ scripts });

test('설정 파일이 없으면 기본값을 쓴다', () => {
  const root = makeTempDir('config');
  const { config, problems } = loadConfig(root);

  assert.deepEqual(problems, []);
  assert.equal(config.checks, null);
  assert.deepEqual(config.codeExtensions, DEFAULT_CODE_EXTENSIONS);
  assert.deepEqual(config.agents, DEFAULT_AGENTS);
});

test('잠금 파일로 패키지 매니저를 가리고 있는 스크립트만 검사로 잡는다', () => {
  const cases = [
    ['pnpm-lock.yaml', 'pnpm', ['-s', 'lint']],
    ['yarn.lock', 'yarn', ['run', 'lint']],
    ['bun.lock', 'bun', ['run', 'lint']],
    ['package-lock.json', 'npm', ['run', '-s', 'lint']],
  ];

  for (const [lockfile, program, args] of cases) {
    const root = makeTempDir('detect');

    writeFile(root, 'package.json', packageJson({ lint: 'x', build: 'y' }));
    writeFile(root, lockfile, '');

    assert.deepEqual(detectChecks(root), [
      { name: 'lint', label: `${program} ${args.join(' ')}`, program, args },
    ]);
  }
});

test('잠금 파일이 없으면 npm으로 돌리고, 검사 순서는 정해진 순서를 따른다', () => {
  const root = makeTempDir('detect');

  writeFile(
    root,
    'package.json',
    packageJson({ test: 'a', typecheck: 'b', 'format:check': 'c' }),
  );

  assert.deepEqual(
    detectChecks(root).map(({ name, program }) => [name, program]),
    [
      ['typecheck', 'npm'],
      ['format:check', 'npm'],
      ['test', 'npm'],
    ],
  );
});

test('npm init이 만든 자리 채움 test 스크립트는 검사로 잡지 않는다', () => {
  const root = makeTempDir('detect');

  writeFile(
    root,
    'package.json',
    packageJson({
      test: 'echo "Error: no test specified" && exit 1',
      lint: 'eslint .',
    }),
  );

  assert.deepEqual(
    detectChecks(root).map(({ name }) => name),
    ['lint'],
  );
});

test('문서 경로와 규칙 문서를 설정으로 받는다', () => {
  const root = makeTempDir('config');

  writeFile(
    root,
    '.monha.json',
    JSON.stringify({ docs: { spec: 'spec/prd.md' }, rules: ['rules/'] }),
  );

  const { config, problems } = loadConfig(root);

  assert.deepEqual(problems, []);
  assert.deepEqual(config.docs, {
    spec: 'spec/prd.md',
    design: 'docs/design.md',
  });
  assert.deepEqual(config.rules, ['rules/']);
});

test('package.json이 없거나 깨져 있으면 검사가 없다', () => {
  const empty = makeTempDir('detect');
  const broken = makeTempDir('detect');

  writeFile(broken, 'package.json', '{ not json');

  assert.deepEqual(detectChecks(empty), []);
  assert.deepEqual(detectChecks(broken), []);
});

test('checks를 적으면 package.json 대신 그 명령을 쓴다', () => {
  const root = makeTempDir('config');

  writeFile(root, 'package.json', packageJson({ lint: 'x' }));
  writeFile(
    root,
    '.monha.json',
    JSON.stringify({
      checks: ['cargo test', { name: 'clippy', command: 'cargo clippy' }],
    }),
  );

  const { config, problems } = loadConfig(root);

  assert.deepEqual(problems, []);
  assert.deepEqual(resolveChecks(root, config), [
    { name: 'cargo test', label: 'cargo test', shell: 'cargo test' },
    { name: 'clippy', label: 'cargo clippy', shell: 'cargo clippy' },
  ]);
});

test('빈 checks는 검사를 돌리지 않겠다는 뜻으로 받는다', () => {
  const root = makeTempDir('config');

  writeFile(root, 'package.json', packageJson({ lint: 'x' }));
  writeFile(root, '.monha.json', JSON.stringify({ checks: [] }));

  assert.deepEqual(resolveChecks(root, loadConfig(root).config), []);
});

test('확장자는 점을 붙이고 소문자로 맞춘다', () => {
  const root = makeTempDir('config');

  writeFile(
    root,
    '.monha.json',
    JSON.stringify({ codeExtensions: ['py', '.RS'] }),
  );

  assert.deepEqual(loadConfig(root).config.codeExtensions, ['.py', '.rs']);
});

test('agents에는 바꿀 이름만 적는다', () => {
  const root = makeTempDir('config');

  writeFile(
    root,
    '.monha.json',
    JSON.stringify({ agents: { reviewer: 'my-reviewer' } }),
  );

  assert.deepEqual(loadConfig(root).config.agents, {
    ...DEFAULT_AGENTS,
    reviewer: 'my-reviewer',
  });
});

test('잘못 적은 항목은 무시하고 무엇이 문제인지 알린다', () => {
  const cases = [
    ['{ not json', 1],
    [JSON.stringify([]), 1],
    [JSON.stringify({ checks: 'pnpm test' }), 1],
    [JSON.stringify({ checks: [{ name: 'x' }] }), 1],
    [JSON.stringify({ codeExtensions: [1] }), 1],
    [JSON.stringify({ agents: { planner: 'x' } }), 1],
    [JSON.stringify({ docs: { spec: 1 } }), 1],
    [JSON.stringify({ docs: { readme: 'x' } }), 1],
    [JSON.stringify({ rules: 'x' }), 1],
    [JSON.stringify({ checks: 1, codeExtensions: 1, agents: 1 }), 3],
  ];

  for (const [content, count] of cases) {
    const root = makeTempDir('config');

    writeFile(root, '.monha.json', content);

    const { config, problems } = loadConfig(root);

    assert.equal(problems.length, count, content);
    assert.equal(config.checks, null, content);
    assert.deepEqual(config.codeExtensions, DEFAULT_CODE_EXTENSIONS, content);
    assert.deepEqual(config.agents, DEFAULT_AGENTS, content);
  }
});

test('모르는 항목은 무시하고 문제로 알린다', () => {
  const root = makeTempDir('config');

  writeFile(root, '.monha.json', JSON.stringify({ check: ['x'], $schema: 'y' }));

  const { config, problems } = loadConfig(root);

  assert.equal(problems.length, 1);
  assert.match(problems[0], /모르는 항목.*check/);
  assert.deepEqual(config.codeExtensions, DEFAULT_CODE_EXTENSIONS);
});
