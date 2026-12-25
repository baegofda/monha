import path from 'node:path';

const WRAPPER_PROGRAMS = [
  'sudo',
  'env',
  'command',
  'builtin',
  'exec',
  'nice',
  'nohup',
  'time',
  'xargs',
];
const WRITE_PROGRAMS = [
  'rm',
  'rmdir',
  'mv',
  'cp',
  'tee',
  'touch',
  'mkdir',
  'ln',
  'chmod',
  'chown',
  'truncate',
  'dd',
  'patch',
];
const SHELL_PROGRAMS = ['bash', 'sh', 'zsh', 'dash', 'ksh', 'fish'];
const EVAL_FLAGS = {
  node: ['-e', '--eval', '-p', '--print'],
  bun: ['-e', '--eval', '-p', '--print'],
  deno: ['eval'],
  python: ['-c'],
  perl: ['-e', '-E'],
  ruby: ['-e'],
};
const GIT_OPTIONS_WITH_VALUE = [
  '-C',
  '-c',
  '--git-dir',
  '--work-tree',
  '--namespace',
];
const GIT_WRITE_COMMANDS = [
  'add',
  'commit',
  'push',
  'checkout',
  'restore',
  'reset',
  'clean',
  'rm',
  'mv',
  'switch',
  'merge',
  'rebase',
  'cherry-pick',
  'revert',
  'apply',
  'am',
  'pull',
  'init',
  'update-index',
];
const BRANCH_WRITE_FLAGS = [
  '-d',
  '-D',
  '--delete',
  '-m',
  '-M',
  '--move',
  '-c',
  '-C',
  '--copy',
  '-f',
  '--force',
  '-u',
  '--set-upstream-to',
  '--unset-upstream',
  '--edit-description',
  '-t',
  '--track',
];
const BRANCH_FILTER_FLAGS = [
  '-l',
  '--list',
  '--contains',
  '--no-contains',
  '--merged',
  '--no-merged',
  '--points-at',
  '--show-current',
];
const TAG_WRITE_FLAGS = [
  '-d',
  '--delete',
  '-a',
  '--annotate',
  '-s',
  '--sign',
  '-u',
  '--local-user',
  '-f',
  '--force',
  '-m',
  '--message',
  '-F',
  '--file',
];
const TAG_LIST_FLAGS = ['-l', '--list'];
const STASH_READ_COMMANDS = ['list', 'show'];
const CONFIG_READ_FLAGS = [
  '--get',
  '--get-all',
  '--get-regexp',
  '--get-urlmatch',
  '-l',
  '--list',
];
const CONFIG_READ_COMMANDS = ['get', 'list'];
const CONFIG_WRITE_FLAGS = [
  '--add',
  '--unset',
  '--unset-all',
  '--replace-all',
  '--rename-section',
  '--remove-section',
  '-e',
  '--edit',
];
const WORKTREE_READ_COMMANDS = ['list'];
const PACKAGE_MANAGERS = ['pnpm', 'npm', 'yarn', 'bun'];
const PACKAGE_RUNNERS = ['npx', 'pnpx', 'bunx'];
const PACKAGE_EXEC_COMMANDS = ['exec', 'dlx', 'x'];
const PACKAGE_OPTIONS_WITH_VALUE = [
  '-C',
  '--dir',
  '--cwd',
  '--prefix',
  '--filter',
  '-F',
];
const PACKAGE_OPTIONS_WITH_OPTIONAL_VALUE = ['-w', '--workspace'];
const PACKAGE_BUILTIN_WRITE_COMMANDS = [
  'ci',
  'clean-install',
  'install-test',
  'it',
  'create',
  'init',
  'dedupe',
  'rebuild',
  'publish',
  'patch',
  'patch-commit',
];
const PACKAGE_PM_WRITE_COMMANDS = ['trust', 'migrate'];
const YARN_INFO_FLAGS = ['--version', '-v', '--help', '-h'];
const PACKAGE_WRITE_COMMANDS = [
  'format',
  'install',
  'i',
  'add',
  'remove',
  'rm',
  'uninstall',
  'update',
  'up',
  'upgrade',
  'prune',
  'link',
  'unlink',
  'import',
];
const FIX_TOOLS = ['eslint', 'prettier'];
const IN_PLACE_PROGRAMS = ['sed', 'perl'];
const FIND_EXEC_FLAGS = ['-exec', '-execdir', '-ok', '-okdir'];
const ENV_ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;
const FD_ONLY = /^\d+$/;
const SHELL_COMMAND_FLAG = /^-[A-Za-z]*c[A-Za-z]*$/;
const VERSION_SUFFIX = /[\d.]+$/;
const SAFE_REDIRECT_TARGET = '/dev/null';
const WORD_BREAK_CHARS = ';&|\n()`<>';
const UNCLOSED_HEREDOC = '닫히지 않은 heredoc은 판단할 수 없습니다.';

const readBareWord = (command, start) => {
  let index = start;

  while (command[index] === ' ' || command[index] === '\t') {
    index += 1;
  }

  let value = '';
  let isQuoted = false;

  while (
    index < command.length &&
    !/\s/.test(command[index]) &&
    !WORD_BREAK_CHARS.includes(command[index])
  ) {
    const char = command[index];

    if (char === '"' || char === "'") {
      isQuoted = true;
    } else {
      value += char;
    }

    index += 1;
  }

  return { value, isQuoted, end: index - 1 };
};

const skipHeredocBodies = (command, newlineIndex, heredocs) => {
  let index = newlineIndex + 1;

  for (const { delimiter, shouldStripTabs, isQuoted } of heredocs) {
    let isClosed = false;

    while (index <= command.length) {
      const lineEnd = command.indexOf('\n', index);
      const end = lineEnd === -1 ? command.length : lineEnd;
      const rawLine = command.slice(index, end);
      const line = shouldStripTabs ? rawLine.replace(/^\t+/, '') : rawLine;

      index = end + 1;

      if (line === delimiter) {
        isClosed = true;

        break;
      }

      const hasSubstitution = rawLine.includes('$(') || rawLine.includes('`');

      if (!isQuoted && hasSubstitution) {
        return {
          end: index - 1,
          error: 'heredoc 본문의 명령 치환은 판단할 수 없습니다.',
        };
      }
    }

    if (!isClosed) {
      return { end: command.length, error: UNCLOSED_HEREDOC };
    }
  }

  return { end: index - 1, error: null };
};

const tokenize = (command) => {
  const tokens = [];
  const unsafeRedirects = [];
  const contexts = [];
  let pendingHeredocs = [];
  let word = '';
  let hasWord = false;
  let error = null;

  const pushWord = () => {
    if (hasWord) {
      tokens.push({ type: 'word', value: word });
    }

    word = '';
    hasWord = false;
  };

  const pushSeparator = () => {
    pushWord();
    tokens.push({ type: 'separator' });
  };

  for (let index = 0; index < command.length && error === null; index += 1) {
    const char = command[index];
    const next = command[index + 1];
    const context = contexts[contexts.length - 1];

    if (context === 'double') {
      if (char === '"') {
        contexts.pop();
      } else if (char === '$' && next === '(') {
        pushSeparator();
        contexts.push('substitution');
        index += 1;
      } else if (char === '`') {
        pushSeparator();
        contexts.push('backtick');
      } else if (char === '\\') {
        index += 1;
        word += command[index] ?? '';
      } else {
        word += char;
      }

      continue;
    }

    if (char === "'") {
      const close = command.indexOf("'", index + 1);

      if (close === -1) {
        error = '따옴표가 닫히지 않은 명령은 판단할 수 없습니다.';

        continue;
      }

      word += command.slice(index + 1, close);
      hasWord = true;
      index = close;

      continue;
    }

    if (char === '"') {
      contexts.push('double');
      hasWord = true;

      continue;
    }

    if (char === '\\') {
      index += 1;
      word += command[index] ?? '';
      hasWord = true;

      continue;
    }

    if (char === '<') {
      pushWord();

      if (next === '<' && command[index + 2] === '<') {
        index += 2;

        continue;
      }

      if (next === '<') {
        const shouldStripTabs = command[index + 2] === '-';
        const { value, isQuoted, end } = readBareWord(
          command,
          index + (shouldStripTabs ? 3 : 2),
        );

        pendingHeredocs = [
          ...pendingHeredocs,
          { delimiter: value, shouldStripTabs, isQuoted },
        ];
        index = end;
      }

      continue;
    }

    const isRedirect = char === '>' || (char === '&' && next === '>');

    if (isRedirect) {
      const isFdPrefix = hasWord && FD_ONLY.test(word);

      if (isFdPrefix) {
        word = '';
        hasWord = false;
      } else {
        pushWord();
      }

      index += char === '&' ? 1 : 0;

      if (command[index + 1] === '>' || command[index + 1] === '|') {
        index += 1;
      }

      if (command[index + 1] === '&') {
        index += 1;

        while (/[\d-]/.test(command[index + 1] ?? '')) {
          index += 1;
        }

        continue;
      }

      const { value, end } = readBareWord(command, index + 1);

      index = end;

      if (value !== SAFE_REDIRECT_TARGET) {
        unsafeRedirects.push(value || '(대상 없음)');
      }

      continue;
    }

    if (char === '$' && next === '(') {
      pushSeparator();
      contexts.push('substitution');
      index += 1;

      continue;
    }

    if (char === '(') {
      pushSeparator();
      contexts.push('paren');

      continue;
    }

    if (char === ')') {
      pushSeparator();

      if (context === 'substitution' || context === 'paren') {
        contexts.pop();
      }

      continue;
    }

    if (char === '`') {
      pushSeparator();

      if (context === 'backtick') {
        contexts.pop();
      } else {
        contexts.push('backtick');
      }

      continue;
    }

    if (char === '\n') {
      pushSeparator();

      if (pendingHeredocs.length > 0) {
        const skipped = skipHeredocBodies(command, index, pendingHeredocs);

        pendingHeredocs = [];
        index = skipped.end;
        error = skipped.error;
      }

      continue;
    }

    if (';&|'.includes(char)) {
      pushSeparator();

      continue;
    }

    if (/\s/.test(char)) {
      pushWord();

      continue;
    }

    word += char;
    hasWord = true;
  }

  pushWord();

  if (error === null && pendingHeredocs.length > 0) {
    error = UNCLOSED_HEREDOC;
  }

  if (error === null && contexts.length > 0) {
    error = '따옴표나 괄호가 닫히지 않은 명령은 판단할 수 없습니다.';
  }

  return { tokens, unsafeRedirects, error };
};

const splitSegments = (tokens) =>
  tokens
    .reduce(
      (segments, token) => {
        if (token.type === 'separator') {
          return [...segments, []];
        }

        const last = segments[segments.length - 1];

        return [...segments.slice(0, -1), [...last, token.value]];
      },
      [[]],
    )
    .filter((segment) => segment.length > 0);

const stripWrappers = (words) => {
  let index = 0;

  while (index < words.length) {
    const word = words[index];
    const isAssignment = ENV_ASSIGNMENT.test(word);
    const isWrapper = WRAPPER_PROGRAMS.includes(path.basename(word));
    const isWrapperOption =
      index > 0 &&
      word.startsWith('-') &&
      WRAPPER_PROGRAMS.includes(path.basename(words[index - 1]));

    if (!isAssignment && !isWrapper && !isWrapperOption) {
      break;
    }

    index += 1;
  }

  return words.slice(index);
};

const positionalOf = (args) => args.filter((arg) => !arg.startsWith('-'));

const hasAny = (args, flags) =>
  args.some((arg) => flags.includes(arg.split('=')[0]));

const splitGitArgs = (args) => {
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    if (GIT_OPTIONS_WITH_VALUE.includes(arg)) {
      index += 1;

      continue;
    }

    if (!arg.startsWith('-')) {
      return { gitCommand: arg, rest: args.slice(index + 1) };
    }
  }

  return { gitCommand: null, rest: [] };
};

const isReadOnlyBranch = (rest) =>
  !hasAny(rest, BRANCH_WRITE_FLAGS) &&
  (positionalOf(rest).length === 0 || hasAny(rest, BRANCH_FILTER_FLAGS));

const isReadOnlyTag = (rest) =>
  !hasAny(rest, TAG_WRITE_FLAGS) &&
  (positionalOf(rest).length === 0 || hasAny(rest, TAG_LIST_FLAGS));

const isReadOnlyConfig = (rest) => {
  if (hasAny(rest, CONFIG_WRITE_FLAGS)) {
    return false;
  }

  const positional = positionalOf(rest);

  return (
    hasAny(rest, CONFIG_READ_FLAGS) ||
    CONFIG_READ_COMMANDS.includes(positional[0]) ||
    positional.length === 1
  );
};

const inspectGit = (args) => {
  const { gitCommand, rest } = splitGitArgs(args);
  const [firstRest] = positionalOf(rest);
  const readOnlyChecks = {
    branch: () => isReadOnlyBranch(rest),
    tag: () => isReadOnlyTag(rest),
    stash: () => STASH_READ_COMMANDS.includes(firstRest),
    config: () => isReadOnlyConfig(rest),
    worktree: () => WORKTREE_READ_COMMANDS.includes(firstRest),
  };

  if (gitCommand in readOnlyChecks) {
    const isReadOnly = readOnlyChecks[gitCommand]();

    if (isReadOnly) {
      return null;
    }

    return `\`git ${gitCommand}\`의 이 형태는 저장소 상태를 바꿉니다. 조회 형태(list, show, --list, --get, --show-current 등)만 허용합니다.`;
  }

  if (GIT_WRITE_COMMANDS.includes(gitCommand)) {
    return `\`git ${gitCommand}\` 명령은 작업 트리나 저장소 상태를 바꿉니다.`;
  }

  return null;
};

const hasFixFlag = (args, tool) =>
  args.some(
    (arg) =>
      arg === '--fix' ||
      arg.startsWith('--fix=') ||
      arg === '--write' ||
      arg.startsWith('--write=') ||
      (tool === 'prettier' && arg === '-w'),
  );

const resolveTool = (program, args) => {
  const positional = positionalOf(args);

  if (PACKAGE_RUNNERS.includes(program)) {
    return path.basename(positional[0] ?? '');
  }

  if (PACKAGE_MANAGERS.includes(program)) {
    const [first, second] = positionalOf(
      withoutValuesOf(args, PACKAGE_OPTIONS_WITH_VALUE),
    );

    return PACKAGE_EXEC_COMMANDS.includes(first)
      ? path.basename(second ?? '')
      : null;
  }

  return program;
};

const withoutValuesOf = (args, options) =>
  args.filter((arg, index) => index === 0 || !options.includes(args[index - 1]));

const findPackageWrite = (program, args) => {
  const [first, second, third] = positionalOf(args);
  const isRun = first === 'run' || first === 'run-script';
  const packageCommand = isRun ? second : first;

  if (PACKAGE_WRITE_COMMANDS.includes(packageCommand)) {
    return packageCommand;
  }

  if (PACKAGE_BUILTIN_WRITE_COMMANDS.includes(first)) {
    return first;
  }

  if (first === 'version' && second !== undefined) {
    return first;
  }

  if (first === 'pm' && PACKAGE_PM_WRITE_COMMANDS.includes(second)) {
    return `${first} ${second}`;
  }

  if (first === 'pm' && second === 'cache' && third === 'rm') {
    return `${first} ${second} ${third}`;
  }

  if (
    program === 'yarn' &&
    first === undefined &&
    !hasAny(args, YARN_INFO_FLAGS)
  ) {
    return 'install';
  }

  return null;
};

const inspectPackageManager = (program, rawArgs) => {
  const args = withoutValuesOf(rawArgs, PACKAGE_OPTIONS_WITH_VALUE);
  const [first, second] = positionalOf(args);
  const isRun = first === 'run' || first === 'run-script';
  const packageCommand = isRun ? second : first;
  const writeCommand =
    findPackageWrite(program, args) ??
    findPackageWrite(
      program,
      withoutValuesOf(args, PACKAGE_OPTIONS_WITH_OPTIONAL_VALUE),
    );

  if (writeCommand !== null) {
    return `\`${program} ${writeCommand}\` 명령은 파일이나 의존성을 바꿉니다.`;
  }

  const isScript = !PACKAGE_EXEC_COMMANDS.includes(first);

  if (isScript && hasFixFlag(args, null)) {
    return `\`${program} ${packageCommand}\`에 넘긴 \`--fix\`나 \`--write\`는 파일을 고쳐 씁니다.`;
  }

  return null;
};

const inspectEval = (program, args) => {
  if (SHELL_PROGRAMS.includes(program)) {
    const hasCommandFlag = args.some((arg) => SHELL_COMMAND_FLAG.test(arg));

    if (hasCommandFlag) {
      return `\`${program} -c\`처럼 문자열로 넘긴 명령은 판단할 수 없습니다.`;
    }

    return null;
  }

  const flags =
    EVAL_FLAGS[program] ?? EVAL_FLAGS[program.replace(VERSION_SUFFIX, '')];

  if (flags !== undefined && hasAny(args, flags)) {
    return `\`${program}\`에 코드를 문자열로 넘기는 실행은 판단할 수 없습니다.`;
  }

  return null;
};

const hasInPlaceFlag = (args) =>
  args.some(
    (arg) =>
      arg === '--in-place' ||
      arg.startsWith('--in-place=') ||
      /^-[A-Za-z]*i/.test(arg),
  );

const inspectSegment = (segment) => {
  const words = stripWrappers(segment);

  if (words.length === 0) {
    return null;
  }

  const [rawProgram, ...args] = words;
  const program = path.basename(rawProgram);

  if (WRITE_PROGRAMS.includes(program)) {
    return `\`${program}\` 명령은 파일을 바꿉니다.`;
  }

  const evalReason = inspectEval(program, args);

  if (evalReason !== null) {
    return evalReason;
  }

  const tool = resolveTool(program, args);

  if (FIX_TOOLS.includes(tool) && hasFixFlag(args, tool)) {
    return `\`${tool}\`의 \`--fix\`나 \`--write\`는 파일을 고쳐 씁니다.`;
  }

  if (program === 'git') {
    return inspectGit(args);
  }

  if (PACKAGE_MANAGERS.includes(program)) {
    return inspectPackageManager(program, args);
  }

  if (IN_PLACE_PROGRAMS.includes(program) && hasInPlaceFlag(args)) {
    return `\`${program} -i\` 명령은 파일을 제자리에서 고칩니다.`;
  }

  if (program === 'find') {
    if (args.includes('-delete')) {
      return '`find -delete` 명령은 파일을 지웁니다.';
    }

    const execIndex = args.findIndex((arg) => FIND_EXEC_FLAGS.includes(arg));

    if (execIndex >= 0) {
      return inspectSegment(args.slice(execIndex + 1));
    }
  }

  return null;
};

export const inspectCommand = (command) => {
  const { tokens, unsafeRedirects, error } = tokenize(command);

  if (unsafeRedirects.length > 0) {
    return `파일로 쓰는 리다이렉션(${unsafeRedirects.join(', ')})은 허용하지 않습니다. 출력은 그대로 보거나 \`/dev/null\`로 버립니다.`;
  }

  for (const segment of splitSegments(tokens)) {
    const reason = inspectSegment(segment);

    if (reason !== null) {
      return reason;
    }
  }

  return error;
};
