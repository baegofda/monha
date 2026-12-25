import { realpathSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const SKILL_DIR = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'skills',
  'frontend-rules',
);

const readStdin = async () => {
  const chunks = [];

  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }

  return Buffer.concat(chunks).toString('utf-8');
};

const parse = (input) => {
  try {
    return JSON.parse(input);
  } catch {
    return null;
  }
};

const resolveReal = (target) => {
  try {
    return realpathSync(target);
  } catch {
    return null;
  }
};

const main = async () => {
  const payload = parse(await readStdin());
  const filePath = payload?.tool_input?.file_path;
  const isRead = payload?.tool_name === 'Read';

  if (!isRead || typeof filePath !== 'string' || !path.isAbsolute(filePath)) {
    return;
  }

  const rulesDir = resolveReal(SKILL_DIR);
  const target = resolveReal(filePath);

  if (rulesDir === null || target === null) {
    return;
  }

  const isRuleDocument =
    path.dirname(target) === rulesDir && target.endsWith('.md');

  if (!isRuleDocument) {
    return;
  }

  process.stdout.write(
    `${JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'allow',
        permissionDecisionReason:
          'monha-frontend 플러그인에 들어 있는 코드 규칙 문서입니다.',
      },
    })}\n`,
  );
};

main().catch(() => {});
