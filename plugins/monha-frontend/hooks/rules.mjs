import { readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const CONFIG_FILE = '.monha.json';
const HARNESS_AGENT = /^monha(-[a-z0-9-]+)?:/;
const SKILL_DIR = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'skills',
  'frontend-rules',
);
const SKILL_DIR_VARIABLE = '${CLAUDE_SKILL_DIR}';
const HEADING = '[monha-frontend 코드 규칙]';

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

const readText = (file) => {
  try {
    return readFileSync(file, 'utf-8');
  } catch {
    return null;
  }
};

const configuredAgents = (roots) => {
  for (const root of roots) {
    const config = parse(readText(path.join(root, CONFIG_FILE)) ?? '');
    const agents = config?.agents;
    const isObject =
      agents !== null && typeof agents === 'object' && !Array.isArray(agents);

    if (isObject) {
      return Object.values(agents).filter((name) => typeof name === 'string');
    }
  }

  return [];
};

const stripFrontmatter = (text) => text.replace(/^---\n[\s\S]*?\n---\n/, '');

export const buildContext = (skillDir = SKILL_DIR) => {
  const skill = readText(path.join(skillDir, 'SKILL.md'));

  if (skill === null) {
    return null;
  }

  const body = stripFrontmatter(skill)
    .trim()
    .replace(/^# .*\n+/, '')
    .replaceAll(SKILL_DIR_VARIABLE, skillDir);

  return `${HEADING}\n${body}`;
};

const main = async () => {
  const payload = parse(await readStdin());
  const agentType = payload?.agent_type;

  if (typeof agentType !== 'string') {
    return;
  }

  const roots = [payload.cwd, process.env.CLAUDE_PROJECT_DIR].filter(
    (root) => typeof root === 'string' && root !== '',
  );
  const isHarnessAgent =
    HARNESS_AGENT.test(agentType) ||
    configuredAgents(roots).includes(agentType);

  if (!isHarnessAgent) {
    return;
  }

  const additionalContext = buildContext();

  if (additionalContext === null) {
    return;
  }

  process.stdout.write(
    `${JSON.stringify({
      hookSpecificOutput: { hookEventName: 'SubagentStart', additionalContext },
    })}\n`,
  );
};

const isEntryPoint = () => {
  try {
    return (
      realpathSync(process.argv[1]) ===
      realpathSync(fileURLToPath(import.meta.url))
    );
  } catch {
    return false;
  }
};

if (isEntryPoint()) {
  main().catch(() => {});
}
