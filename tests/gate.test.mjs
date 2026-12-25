import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { git, makeRepo, makeTempDir, runHook, writeFile } from './helpers.mjs';

const CHECK_SCRIPT = `
const { readFileSync } = require('node:fs');
if (readFileSync('src.js', 'utf-8').includes('BROKEN')) {
  console.error('src.js is broken');
  process.exit(1);
}
`;

const baseFiles = (config = {}) => ({
  'check.cjs': CHECK_SCRIPT,
  'src.js': 'export const a = 1;\n',
  'README.md': '# readme\n',
  '.monha.json': JSON.stringify({
    checks: [{ name: 'unit', command: 'node check.cjs' }],
    ...config,
  }),
});

const setup = (config) => {
  const root = makeRepo(baseFiles(config));
  const dataDir = makeTempDir('data');
  const run = (args, payload = {}) =>
    runHook('gate.mjs', { args, dataDir, payload: { cwd: root, ...payload } });

  return {
    root,
    dataDir,
    stop: (payload) => run([], payload),
    touch: () => run(['touched']),
    review: (agentType, message = '## 지적\n없음') =>
      run(['reviewed'], {
        agent_type: agentType,
        last_assistant_message: message,
      }),
  };
};

const blocks = (outputs) =>
  outputs.filter((output) => output.decision === 'block');
const messages = (outputs) =>
  outputs.map((output) => output.systemMessage).filter(Boolean);

test('바뀐 파일이 없거나 문서만 바뀌었으면 아무것도 하지 않는다', () => {
  const { root, stop, touch } = setup();

  touch();
  assert.deepEqual(stop(), []);

  writeFile(root, 'README.md', '# changed\n');
  assert.deepEqual(stop(), []);
});

test('검사가 실패하면 한 번 막고, 같은 변경분은 다시 막지 않는다', () => {
  const { root, stop, touch } = setup();

  writeFile(root, 'src.js', 'export const a = BROKEN;\n');
  touch();

  const first = stop();

  assert.equal(blocks(first).length, 1);
  assert.match(blocks(first)[0].reason, /unit/);
  assert.match(blocks(first)[0].reason, /node check\.cjs \(exit 1\)/);
  assert.match(blocks(first)[0].reason, /src\.js is broken/);
  assert.match(blocks(first)[0].reason, /차단 1\/3/);

  const second = stop();

  assert.equal(blocks(second).length, 0);
  assert.equal(messages(second).length, 1);
});

test('Claude가 파일을 바꾼 흔적이 없으면 실패해도 막지 않고 알리기만 한다', () => {
  const { root, stop } = setup();

  writeFile(root, 'src.js', 'export const a = BROKEN;\n');

  const outputs = stop();

  assert.equal(blocks(outputs).length, 0);
  assert.match(messages(outputs)[0], /^\[monha\] 검사가 실패한 상태입니다\(unit\)/);
});

test('검사가 통과하면 리뷰를 요청하고, 리뷰가 끝나면 통과시킨다', () => {
  const { root, stop, touch, review } = setup();

  writeFile(root, 'src.js', 'export const a = 2;\n');
  touch();

  const first = stop();

  assert.equal(blocks(first).length, 1);
  assert.match(blocks(first)[0].reason, /리뷰 요청 1\/2/);
  assert.match(blocks(first)[0].reason, /- unit: 통과/);
  assert.match(blocks(first)[0].reason, /monha:reviewer 서브에이전트/);
  assert.match(blocks(first)[0].reason, /monha:developer 서브에이전트/);
  assert.match(blocks(first)[0].reason, /monha:qa 서브에이전트/);

  review('monha:reviewer');
  assert.deepEqual(stop(), []);
});

test('리뷰어가 아닌 에이전트나 지적 목록이 없는 보고는 리뷰로 치지 않는다', () => {
  const { root, stop, touch, review } = setup();

  writeFile(root, 'src.js', 'export const a = 2;\n');
  touch();
  stop();

  review('reviewer');
  review('monha:developer');
  review('monha:reviewer', '살펴봤습니다.');

  const second = stop();

  assert.equal(blocks(second).length, 1);
  assert.match(blocks(second)[0].reason, /리뷰 요청 2\/2/);
  assert.match(blocks(second)[0].reason, /이전에 통과한 기록/);

  const third = stop();

  assert.equal(blocks(third).length, 0);
  assert.match(messages(third)[0], /리뷰가 수행되지 않았습니다/);

  const fourth = stop();

  assert.equal(blocks(fourth).length, 0);
  assert.match(messages(fourth)[0], /리뷰되지 않은 변경이 남아 있습니다/);
  assert.deepEqual(stop(), []);
});

test('리뷰어가 백그라운드에서 돌고 있으면 요청 횟수를 올리지 않는다', () => {
  const { root, stop, touch } = setup();

  writeFile(root, 'src.js', 'export const a = 2;\n');
  touch();

  const running = {
    background_tasks: [{ type: 'subagent', agent_type: 'monha:reviewer' }],
  };

  assert.deepEqual(stop(running), []);
  assert.match(blocks(stop())[0].reason, /리뷰 요청 1\/2/);
});

test('설정 파일에 적은 에이전트 이름으로 요청하고 그 이름의 리뷰만 인정한다', () => {
  const { root, stop, touch, review } = setup({
    agents: { reviewer: 'my-reviewer' },
  });

  writeFile(root, 'src.js', 'export const a = 2;\n');
  touch();

  assert.match(blocks(stop())[0].reason, /my-reviewer 서브에이전트/);

  review('monha:reviewer');
  assert.equal(blocks(stop()).length, 1);

  review('my-reviewer');
  assert.deepEqual(stop(), []);
});

test('codeExtensions에 적은 확장자만 코드 변경으로 본다', () => {
  const { root, stop, touch } = setup({ codeExtensions: ['.py'] });

  writeFile(root, 'src.js', 'export const a = 2;\n');
  touch();
  assert.deepEqual(stop(), []);

  writeFile(root, 'main.py', 'print(1)\n');
  assert.equal(blocks(stop()).length, 1);
});

test('설정 파일이 잘못됐으면 알리고 기본값으로 이어 간다', () => {
  const root = makeRepo({ 'src.js': 'export const a = 1;\n' });
  const dataDir = makeTempDir('data');
  const run = (args) =>
    runHook('gate.mjs', { args, dataDir, payload: { cwd: root } });

  writeFile(root, '.monha.json', '{ not json');
  run(['touched']);

  const outputs = run([]);

  assert.equal(outputs.length, 1);
  assert.match(messages(outputs)[0], /\.monha\.json/);
  assert.equal(blocks(outputs).length, 1);
  assert.match(blocks(outputs)[0].reason, /실행할 검사가 없습니다/);
});

test('상태는 플러그인의 데이터 폴더에 두고 저장소에는 쓰지 않는다', () => {
  const { root, dataDir, stop, touch } = setup();

  writeFile(root, 'src.js', 'export const a = 2;\n');
  touch();
  stop();

  const stateRoot = path.join(dataDir, 'state');
  const [key] = readdirSync(stateRoot);

  assert.equal(existsSync(path.join(root, '.claude')), false);
  assert.deepEqual(readdirSync(path.join(stateRoot, key)).sort(), [
    'passed',
    'review-requests',
    'touched',
  ]);
});

test('데이터 폴더가 주어지지 않으면 저장소의 .claude/.cache/monha에 쓰고 변경분으로 세지 않는다', () => {
  const root = makeRepo(baseFiles());
  const run = (args) => runHook('gate.mjs', { args, payload: { cwd: root } });

  run(['touched']);
  assert.deepEqual(run([]), []);
  assert.equal(
    existsSync(path.join(root, '.claude', '.cache', 'monha', 'touched')),
    true,
  );
});

test('입력을 해석하지 못하면 아무것도 하지 않는다', () => {
  assert.deepEqual(runHook('gate.mjs', { raw: '{ not json' }), []);
  assert.deepEqual(runHook('gate.mjs', { raw: '[]', args: ['touched'] }), []);
});

test('실패는 세 번까지 막고 그 뒤로는 알리기만 한다', () => {
  const { root, stop, touch } = setup();

  touch();

  for (const count of [1, 2, 3]) {
    writeFile(root, 'src.js', `export const a = BROKEN${count};\n`);

    const outputs = stop();

    assert.equal(blocks(outputs).length, 1);
    assert.match(blocks(outputs)[0].reason, new RegExp(`차단 ${count}/3`));
  }

  writeFile(root, 'src.js', 'export const a = BROKEN4;\n');

  const fourth = stop();

  assert.equal(blocks(fourth).length, 0);
  assert.match(messages(fourth)[0], /이미 3회 종료를 막아/);
});

test('찾을 수 없는 검사 명령은 실패가 아니라 판정 못 함으로 본다', () => {
  const { root, stop, touch } = setup({
    checks: [{ name: 'missing', command: 'monha-no-such-command-xyz' }],
  });

  writeFile(root, 'src.js', 'export const a = 2;\n');
  touch();

  const outputs = stop();

  assert.equal(outputs.length, 1);
  assert.match(blocks(outputs)[0].reason, /판정하지 못한 검사/);
  assert.match(blocks(outputs)[0].reason, /리뷰 요청 1\/2/);
  assert.match(messages(outputs)[0], /missing: 실행 오류/);
});

test('검사 목록이 바뀌면 이전에 통과한 기록을 쓰지 않는다', () => {
  const root = makeRepo({
    'src.js': 'export const a = 1;\n',
    '.gitignore': '.monha.json\n',
  });
  const dataDir = makeTempDir('data');
  const run = (args) =>
    runHook('gate.mjs', { args, dataDir, payload: { cwd: root } });

  writeFile(root, '.monha.json', JSON.stringify({ checks: ['node -e ""'] }));
  writeFile(root, 'src.js', 'export const a = 2;\n');
  run(['touched']);
  assert.match(blocks(run([]))[0].reason, /리뷰 요청 1\/2/);

  writeFile(
    root,
    '.monha.json',
    JSON.stringify({
      checks: [
        { name: 'bad', command: 'node -e "console.log(1);process.exit(1)"' },
      ],
    }),
  );

  assert.match(blocks(run([]))[0].reason, /\[검사 게이트\]/);
});

test('잠금 파일로 가린 패키지 매니저로 검사를 실제로 돌린다', () => {
  const root = makeRepo({
    'src.js': 'export const a = 1;\n',
    'package.json': JSON.stringify({
      scripts: { lint: 'node -e "console.error(String.fromCharCode(88));process.exit(1)"' },
    }),
    'package-lock.json': '{}',
  });
  const dataDir = makeTempDir('data');
  const run = (args) =>
    runHook('gate.mjs', { args, dataDir, payload: { cwd: root } });

  writeFile(root, 'src.js', 'export const a = 2;\n');
  run(['touched']);

  assert.match(blocks(run([]))[0].reason, /### npm run -s lint \(exit 1\)/);
});

test('유니코드 표기가 다른 경로로 불려도 같은 저장소로 본다', () => {
  const parent = makeTempDir('nfd');
  const nfd = path.join(parent, '한글'.normalize('NFD'));
  const nfc = path.join(parent, '한글'.normalize('NFC'));

  mkdirSync(nfd);
  git(nfd, ['init', '-q']);
  writeFile(nfd, 'src.js', 'export const a = 1;\n');
  writeFile(nfd, '.monha.json', JSON.stringify({ checks: ['node -e ""'] }));
  git(nfd, ['add', '-A']);
  git(nfd, ['commit', '-q', '-m', 'init']);
  writeFile(nfd, 'src.js', 'export const a = 2;\n');

  const dataDir = makeTempDir('data');
  const run = (args, cwd) =>
    runHook('gate.mjs', { args, dataDir, payload: { cwd } });

  run(['touched'], nfc);

  assert.equal(blocks(run([], nfd)).length, 1);
  assert.equal(readdirSync(path.join(dataDir, 'state')).length, 1);
});

test('SubagentHandback으로 돌아온 리뷰 보고도 리뷰로 친다', () => {
  const { root } = setup();
  const dataDir = makeTempDir('data');
  const run = (args, payload = {}) =>
    runHook('gate.mjs', { args, dataDir, payload: { cwd: root, ...payload } });

  writeFile(root, 'src.js', 'export const a = 2;\n');
  run(['touched']);
  assert.equal(blocks(run([])).length, 1);

  run(['reviewed'], {
    agent_type: 'monha:reviewer',
    tool_input: { message: '## 지적\n지적 사항이 없습니다.' },
  });
  assert.deepEqual(run([]), []);
});

test('리뷰어 정의가 게이트가 찾는 표식을 그대로 담고 있다', () => {
  const reviewer = readFileSync(
    new URL('../plugins/monha/agents/reviewer.md', import.meta.url),
    'utf-8',
  );

  assert.match(reviewer, /^name: reviewer$/m);
  assert.match(reviewer, /^## 지적$/m);
  assert.match(reviewer, /지적 사항이 없습니다/);
  assert.doesNotMatch(reviewer, /^hooks:/m);
});

test('package.json이 없는 저장소에서도 코드 변경이면 리뷰를 요청한다', () => {
  const root = makeRepo({ 'main.py': 'print(1)\n' });
  const dataDir = makeTempDir('gate-data');

  writeFile(root, 'main.py', 'print(2)\n');
  runHook('gate.mjs', {
    args: ['touched'],
    dataDir,
    payload: { cwd: root, tool_name: 'Edit', tool_input: { file_path: `${root}/main.py` } },
  });

  const [output] = runHook('gate.mjs', { dataDir, payload: { cwd: root } });

  assert.equal(output.decision, 'block');
  assert.match(output.reason, /monha:reviewer/);
});

test('package.json에서 찾은 검사의 도구가 없으면 실패가 아니라 판정 못 함으로 본다', () => {
  const root = makeRepo({
    'package.json': JSON.stringify({ scripts: { lint: 'monha-missing-tool-xyz .' } }),
    'package-lock.json': '{}',
    'src.js': 'export const a = 1;\n',
  });
  const dataDir = makeTempDir('gate-data');

  writeFile(root, 'src.js', 'export const a = 2;\n');
  runHook('gate.mjs', { args: ['touched'], dataDir, payload: { cwd: root } });

  const [output] = runHook('gate.mjs', { dataDir, payload: { cwd: root } });

  assert.equal(output.decision, 'block');
  assert.match(output.reason, /monha:reviewer/);
  assert.match(output.reason, /판정하지 못/);
  assert.doesNotMatch(output.reason, /exit 127/);
});

test('pnpm이 도구를 찾지 못해 exit 1로 끝난 검사도 판정 못 함으로 본다', () => {
  const root = makeRepo({
    'package.json': JSON.stringify({ scripts: { lint: 'node fake-pnpm-miss.cjs' } }),
    'package-lock.json': '{}',
    'fake-pnpm-miss.cjs':
      "console.error('sh: monha-missing-xyz: command not found'); process.exit(1);\n",
    'src.js': 'export const a = 1;\n',
  });
  const dataDir = makeTempDir('gate-data');

  writeFile(root, 'src.js', 'export const a = 2;\n');
  runHook('gate.mjs', { args: ['touched'], dataDir, payload: { cwd: root } });

  const [output] = runHook('gate.mjs', { dataDir, payload: { cwd: root } });

  assert.match(output.reason, /monha:reviewer/);
  assert.match(output.reason, /판정하지 못/);
});
