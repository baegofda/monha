import { execFileSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

import {
  canonicalPath,
  CONFIG_FILE,
  DEFAULT_AGENTS,
  loadConfig,
  resolveChecks,
} from '../lib/config.mjs';

const GIT_TIMEOUT_MS = 5000;
const HARNESS_AGENT = /^monha(-[a-z0-9-]+)?:/;

const readStdin = async () => {
  const chunks = [];

  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }

  return Buffer.concat(chunks).toString('utf-8');
};

const resolveRoot = (payload) => {
  const start =
    typeof payload.cwd === 'string' && payload.cwd !== ''
      ? payload.cwd
      : process.env.CLAUDE_PROJECT_DIR || process.cwd();

  try {
    return canonicalPath(
      execFileSync('git', ['rev-parse', '--show-toplevel'], {
        cwd: start,
        encoding: 'utf-8',
        stdio: ['ignore', 'pipe', 'ignore'],
        timeout: GIT_TIMEOUT_MS,
      }).trim(),
    );
  } catch {
    return canonicalPath(process.env.CLAUDE_PROJECT_DIR || start);
  }
};

const describeDoc = (root, file) =>
  `\`${file}\` (${existsSync(path.join(root, file)) ? '있습니다' : '아직 없습니다'})`;

export const buildContext = (root) => {
  const { config, problems } = loadConfig(root);
  const checks = resolveChecks(root, config);
  const hasConfigFile = existsSync(path.join(root, CONFIG_FILE));
  const lines = [
    '[monha 프로젝트 설정]',
    `- 요구사항 문서: ${describeDoc(root, config.docs.spec)}`,
    `- 설계 문서: ${describeDoc(root, config.docs.design)}`,
    config.rules.length > 0
      ? `- 규칙 문서: ${config.rules.map((rule) => `\`${rule}\``).join(', ')}`
      : '- 규칙 문서: 설정에 적힌 것이 없습니다. `CLAUDE.md`와 저장소에 있는 규칙 문서를 찾아 따릅니다.',
    checks.length > 0
      ? `- 검사 명령: ${checks.map(({ label }) => `\`${label}\``).join(', ')}`
      : '- 검사 명령: 찾지 못했습니다. 저장소에서 검사 방법을 찾아보고, 없으면 보고에 "검사 명령 없음"으로 적습니다.',
    `- 이 값의 출처: ${hasConfigFile ? `저장소의 \`${CONFIG_FILE}\`과 기본값` : `기본값 (\`${CONFIG_FILE}\`이 없습니다)`}`,
    ...problems.map((problem) => `- 설정 파일의 문제: ${problem}`),
  ];

  return { config, text: lines.join('\n') };
};

const main = async () => {
  let payload = null;

  try {
    payload = JSON.parse(await readStdin());
  } catch {
    return;
  }

  const agentType = payload?.agent_type;

  if (typeof agentType !== 'string') {
    return;
  }

  const { config, text } = buildContext(resolveRoot(payload));
  const isHarnessAgent =
    HARNESS_AGENT.test(agentType) ||
    Object.values({ ...DEFAULT_AGENTS, ...config.agents }).includes(agentType);

  if (!isHarnessAgent) {
    return;
  }

  process.stdout.write(
    `${JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'SubagentStart',
        additionalContext: text,
      },
    })}\n`,
  );
};

const isEntryPoint = () => {
  try {
    return realpathSync(process.argv[1]) === realpathSync(import.meta.filename);
  } catch {
    return false;
  }
};

if (isEntryPoint()) {
  main().catch(() => {});
}
