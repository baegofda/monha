import { existsSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';

export const CONFIG_FILE = '.monha.json';
export const DEFAULT_AGENTS = {
  reviewer: 'monha:reviewer',
  developer: 'monha:developer',
  qa: 'monha:qa',
};
export const DEFAULT_CODE_EXTENSIONS = [
  '.ts',
  '.tsx',
  '.mts',
  '.cts',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.vue',
  '.svelte',
  '.astro',
  '.css',
  '.scss',
  '.json',
  '.html',
  '.py',
  '.go',
  '.rs',
  '.java',
  '.kt',
  '.swift',
  '.rb',
  '.php',
  '.c',
  '.h',
  '.cpp',
  '.hpp',
  '.cs',
  '.sh',
  '.sql',
];

const KNOWN_KEYS = ['checks', 'codeExtensions', 'agents', 'docs', 'rules'];
const CHECK_SCRIPTS = ['typecheck', 'lint', 'format:check', 'test'];
const PLACEHOLDER_SCRIPT = 'no test specified';
const DEFAULT_DOCS = { spec: 'docs/spec.md', design: 'docs/design.md' };
const PACKAGE_MANAGERS = [
  {
    program: 'pnpm',
    lockfiles: ['pnpm-lock.yaml'],
    argsOf: (script) => ['-s', script],
  },
  {
    program: 'yarn',
    lockfiles: ['yarn.lock'],
    argsOf: (script) => ['run', script],
  },
  {
    program: 'bun',
    lockfiles: ['bun.lock', 'bun.lockb'],
    argsOf: (script) => ['run', script],
  },
  {
    program: 'npm',
    lockfiles: ['package-lock.json'],
    argsOf: (script) => ['run', '-s', script],
  },
];
const FALLBACK_PACKAGE_MANAGER = PACKAGE_MANAGERS.at(-1);

const isStringList = (value) =>
  Array.isArray(value) &&
  value.every((item) => typeof item === 'string' && item !== '');

export const canonicalPath = (dir) => {
  try {
    return realpathSync.native(dir);
  } catch {
    return path.resolve(dir);
  }
};

const readJson = (file) => {
  try {
    return { value: JSON.parse(readFileSync(file, 'utf-8')) };
  } catch {
    return { value: null };
  }
};

const toCheck = (entry) => {
  if (typeof entry === 'string' && entry.trim() !== '') {
    return { name: entry, label: entry, shell: entry };
  }

  if (
    entry !== null &&
    typeof entry === 'object' &&
    typeof entry.name === 'string' &&
    entry.name !== '' &&
    typeof entry.command === 'string' &&
    entry.command.trim() !== ''
  ) {
    return { name: entry.name, label: entry.command, shell: entry.command };
  }

  return null;
};

export const detectChecks = (root) => {
  const { value } = readJson(path.join(root, 'package.json'));
  const scripts =
    value !== null && typeof value === 'object' && value.scripts
      ? value.scripts
      : {};
  const manager =
    PACKAGE_MANAGERS.find(({ lockfiles }) =>
      lockfiles.some((lockfile) => existsSync(path.join(root, lockfile))),
    ) ?? FALLBACK_PACKAGE_MANAGER;

  const isRunnable = (script) =>
    typeof scripts[script] === 'string' &&
    !scripts[script].includes(PLACEHOLDER_SCRIPT);

  return CHECK_SCRIPTS.filter(isRunnable).map((script) => {
    const args = manager.argsOf(script);

    return {
      name: script,
      label: `${manager.program} ${args.join(' ')}`,
      program: manager.program,
      args,
    };
  });
};

export const loadConfig = (root) => {
  const file = path.join(root, CONFIG_FILE);
  const defaults = {
    checks: null,
    codeExtensions: DEFAULT_CODE_EXTENSIONS,
    agents: DEFAULT_AGENTS,
    docs: DEFAULT_DOCS,
    rules: [],
  };

  if (!existsSync(file)) {
    return { config: defaults, problems: [] };
  }

  const { value } = readJson(file);

  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return {
      config: defaults,
      problems: [`${CONFIG_FILE}을 JSON 객체로 읽지 못해 기본값을 씁니다.`],
    };
  }

  const problems = [];
  const config = { ...defaults };
  const unknownKeys = Object.keys(value).filter(
    (key) => !KNOWN_KEYS.includes(key) && !key.startsWith('$'),
  );

  if (unknownKeys.length > 0) {
    problems.push(
      `${CONFIG_FILE}에 모르는 항목이 있어 무시합니다: ${unknownKeys.join(', ')}.`,
    );
  }

  if ('checks' in value) {
    const checks = Array.isArray(value.checks)
      ? value.checks.map(toCheck)
      : null;

    if (checks === null || checks.includes(null)) {
      problems.push(
        `${CONFIG_FILE}의 checks는 명령 문자열이나 { name, command }의 배열이어야 합니다. 이 항목은 무시하고 package.json에서 검사를 찾습니다.`,
      );
    } else {
      config.checks = checks;
    }
  }

  if ('codeExtensions' in value) {
    if (isStringList(value.codeExtensions)) {
      config.codeExtensions = value.codeExtensions.map((extension) =>
        (extension.startsWith('.') ? extension : `.${extension}`).toLowerCase(),
      );
    } else {
      problems.push(
        `${CONFIG_FILE}의 codeExtensions는 확장자 문자열의 배열이어야 합니다. 이 항목은 무시하고 기본 확장자를 씁니다.`,
      );
    }
  }

  if ('agents' in value) {
    const agents = value.agents;
    const isValid =
      agents !== null &&
      typeof agents === 'object' &&
      !Array.isArray(agents) &&
      Object.entries(agents).every(
        ([role, name]) =>
          role in DEFAULT_AGENTS && typeof name === 'string' && name !== '',
      );

    if (isValid) {
      config.agents = { ...DEFAULT_AGENTS, ...agents };
    } else {
      problems.push(
        `${CONFIG_FILE}의 agents는 reviewer, developer, qa 가운데 바꿀 이름만 적은 객체여야 합니다. 이 항목은 무시하고 기본 이름을 씁니다.`,
      );
    }
  }

  if ('docs' in value) {
    const docs = value.docs;
    const isValid =
      docs !== null &&
      typeof docs === 'object' &&
      !Array.isArray(docs) &&
      Object.entries(docs).every(
        ([kind, file]) =>
          kind in DEFAULT_DOCS && typeof file === 'string' && file !== '',
      );

    if (isValid) {
      config.docs = { ...DEFAULT_DOCS, ...docs };
    } else {
      problems.push(
        `${CONFIG_FILE}의 docs는 spec, design 가운데 바꿀 경로만 적은 객체여야 합니다. 이 항목은 무시하고 기본 경로를 씁니다.`,
      );
    }
  }

  if ('rules' in value) {
    if (isStringList(value.rules)) {
      config.rules = value.rules;
    } else {
      problems.push(
        `${CONFIG_FILE}의 rules는 규칙 문서 경로의 배열이어야 합니다. 이 항목은 무시합니다.`,
      );
    }
  }

  return { config, problems };
};

export const resolveChecks = (root, config) =>
  config.checks ?? detectChecks(root);
