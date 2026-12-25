import { execFileSync } from 'node:child_process';
import process from 'node:process';

import { canonicalPath, DEFAULT_AGENTS, loadConfig } from '../lib/config.mjs';
import { inspectCommand } from '../lib/inspect-command.mjs';

const GIT_TIMEOUT_MS = 5000;

const readStdin = async () => {
  const chunks = [];

  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }

  return Buffer.concat(chunks).toString('utf-8');
};

const deny = (reason) => {
  process.stdout.write(
    `${JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: `[monha 리뷰어 가드] ${reason} 리뷰어는 소스와 설정 파일을 바꾸는 명령을 실행하지 않습니다. 확인만 하고, 필요한 변경은 지적 목록에 제안으로 적습니다.`,
      },
    })}\n`,
  );
};

const parsePayload = (input) => {
  try {
    return JSON.parse(input);
  } catch {
    return null;
  }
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

const main = async () => {
  const payload = parsePayload(await readStdin());

  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
    return;
  }

  const { agent_type: agentType, tool_name: toolName } = payload;

  if (typeof agentType !== 'string' || toolName !== 'Bash') {
    return;
  }

  const isDefaultReviewer = agentType === DEFAULT_AGENTS.reviewer;

  try {
    const isConfiguredReviewer =
      isDefaultReviewer ||
      agentType === loadConfig(resolveRoot(payload)).config.agents.reviewer;

    if (!isConfiguredReviewer) {
      return;
    }

    const command = payload.tool_input?.command;

    if (typeof command !== 'string') {
      deny('실행할 명령을 확인할 수 없습니다.');

      return;
    }

    const reason = inspectCommand(command);

    if (reason !== null) {
      deny(reason);
    }
  } catch {
    if (isDefaultReviewer) {
      deny('가드 실행 중 오류가 나서 명령을 확인할 수 없습니다.');
    }
  }
};

main().catch(() => {});
