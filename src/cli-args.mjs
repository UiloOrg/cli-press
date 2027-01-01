const COMMAND_ALIASES = new Map([
  ['build', 'build'],
  ['b', 'build'],
  ['readme', 'readme'],
  ['r', 'readme'],
  ['check', 'check'],
  ['c', 'check'],
  ['translate', 'translate'],
  ['t', 'translate'],
  ['check-language', 'check-language'],
  ['l', 'check-language'],
]);

const VALUE_OPTIONS = new Set([
  '-r',
  '--root',
  '-d',
  '--docs',
  '-l',
  '--lang',
  '-c',
  '--component',
  '-m',
  '--meta',
  '-o',
  '--only',
  '-t',
  '--template',
  '-p',
  '--page-template',
  '--target-locale',
  '--source-locale',
  '--skip',
]);

const ROOT_ONLY_FLAGS = new Set(['-h', '--help', '-V', '--version']);
const STANDALONE_FLAGS = new Set(['-s', '--standalone']);
const WITH_READMES_FLAGS = new Set(['-w', '--with-readmes']);

const findCommand = (argv) => {
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === '--') break;
    if (VALUE_OPTIONS.has(token)) {
      index += 1;
      continue;
    }
    if (token.startsWith('-')) continue;
    return { name: COMMAND_ALIASES.get(token), index };
  }
  return { name: undefined, index: -1 };
};

/**
 * 归一化 Uilo Press CLI 参数：命令前置、默认命令注入与旧参数兼容。
 * @param {string[]} argv 原始命令行参数
 * @returns {string[]} 可直接交给 Commander 的参数
 */
export const normalizeCliArgv = (argv = []) => {
  const raw = [...argv];
  if (raw.length === 1 && ROOT_ONLY_FLAGS.has(raw[0])) return raw;

  const found = findCommand(raw);
  let command = found.name ?? 'build';
  let args = raw;
  if (found.index >= 0) args = raw.filter((_, index) => index !== found.index);

  const hasStandalone = args.some((token) => STANDALONE_FLAGS.has(token));
  if (hasStandalone && (command === 'build' || command === 'readme')) {
    command = 'readme';
    args = args.filter((token) => !STANDALONE_FLAGS.has(token));
  }

  if (command === 'build') {
    args = args.map((token) => (WITH_READMES_FLAGS.has(token) ? '--readmes' : token));
  } else if (command === 'readme') {
    args = args.filter((token) => !WITH_READMES_FLAGS.has(token));
  }

  return [command, ...args];
};

/**
 * 将 CLI 短选项展开为共享语言/日志解析器认识的写法。
 * @param {string[]} argv 原始命令行参数
 * @returns {string[]} 展开后的参数
 */
export const normalizeI18nArgv = (argv = []) => {
  const out = [];
  for (const token of argv) {
    if (token === '-l') {
      out.push('--lang');
    } else if (token === '-j') {
      out.push('--json');
    } else if (token.startsWith('-l') && token.length > 2 && !token.startsWith('--')) {
      out.push(`--lang=${token.slice(2)}`);
    } else {
      out.push(token);
    }
  }
  return out;
};

/**
 * 判断是否请求结构化日志。
 * @param {string[]} argv 原始或归一化参数
 * @returns {boolean} 是否输出 JSON 日志
 */
export const wantsJsonOutput = (argv = []) => argv.includes('--json') || argv.includes('-j');
