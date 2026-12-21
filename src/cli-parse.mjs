/* eslint-disable max-depth */
import { access, readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

import ts from 'typescript';

const SOURCE_EXTENSIONS = ['.ts', '.mts', '.tsx', '.mjs', '.cjs', '.js', '.jsx'];

const exists = (file) =>
  access(file)
    .then(() => true)
    .catch(() => false);

const scriptKindFor = (file) => {
  if (file.endsWith('.tsx')) return ts.ScriptKind.TSX;
  if (file.endsWith('.jsx')) return ts.ScriptKind.JSX;
  if (/\.(?:mjs|cjs|js)$/.test(file)) return ts.ScriptKind.JS;
  return ts.ScriptKind.TS;
};

const parseSource = (file, text) =>
  ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, scriptKindFor(file));

const flattenMessages = (value, prefix = '', out = {}) => {
  if (typeof value === 'string') {
    if (prefix) out[prefix] = value;
    return out;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out;
  for (const [key, child] of Object.entries(value)) {
    flattenMessages(child, prefix ? `${prefix}.${key}` : key, out);
  }
  return out;
};

const astMessageObject = (node) => {
  const out = {};
  if (!ts.isObjectLiteralExpression(node)) return out;
  for (const property of node.properties) {
    if (!ts.isPropertyAssignment(property) || !property.name) continue;
    const key = ts.isIdentifier(property.name) ? property.name.text : stringLiteral(property.name);
    if (!key) continue;
    if (
      ts.isStringLiteral(property.initializer) ||
      ts.isNoSubstitutionTemplateLiteral(property.initializer)
    ) {
      out[key] = property.initializer.text;
    } else if (ts.isObjectLiteralExpression(property.initializer)) {
      out[key] = astMessageObject(property.initializer);
    }
  }
  return out;
};

const extractSourceMessages = (source) => {
  const messages = {};
  const visit = (node) => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === 'MESSAGES' &&
      node.initializer &&
      ts.isObjectLiteralExpression(node.initializer)
    ) {
      for (const property of node.initializer.properties) {
        if (!ts.isPropertyAssignment(property) || !property.name) continue;
        const locale = stringLiteral(property.name);
        if (!locale) continue;
        messages[locale] = flattenMessages(astMessageObject(property.initializer));
      }
    }
    node.forEachChild(visit);
  };
  visit(source);
  return messages;
};

const loadLocaleMessages = async (dir, i18n = {}, localePaths) => {
  const locales = i18n.locales ?? [i18n.source ?? 'zh-CN', i18n.default ?? 'en-US'];
  const messages = {};
  if (localePaths) {
    for (const [locale, files] of Object.entries(localePaths)) {
      const merged = {};
      for (const file of files) {
        try {
          Object.assign(merged, flattenMessages(JSON.parse(await readFile(file, 'utf8'))));
        } catch {
          // 缺失或无效的语言文件按空文案处理
        }
      }
      messages[locale] = merged;
    }
    return messages;
  }
  const messageDir = join(dir, i18n.dir ?? 'locales');
  for (const locale of locales) {
    const file = join(messageDir, `${locale}.json`);
    try {
      messages[locale] = flattenMessages(JSON.parse(await readFile(file, 'utf8')));
    } catch {
      messages[locale] = {};
    }
  }
  return messages;
};

const mapDistToSource = (target) => {
  const match = target.match(/(?:^|\/)dist\/(.+?)\.(?:m?js|d\.ts|d\.mts)$/);
  if (!match) return target;
  const base = match[1].replace(/\.d$/, '');
  const candidates = [];
  for (const ext of SOURCE_EXTENSIONS) candidates.push(`src/${base}${ext}`);
  for (const ext of SOURCE_EXTENSIONS) candidates.push(`src/${base}/index${ext}`);
  return candidates;
};

const resolveTargetCandidates = (dir, target) => {
  if (typeof target !== 'string' || !target) return [];
  const rel = target.replace(/^\.\//, '');
  const direct = resolve(dir, rel);
  if (!rel.includes('/dist/') && !rel.startsWith('dist/')) return [direct];
  return mapDistToSource(target).map((item) => resolve(dir, item));
};

/** 解析包入口：支持 package.json bin 与 exports 的源码映射。 */
export const resolveCliEntry = async (dir, pkg = {}) => {
  const bins =
    typeof pkg.bin === 'string'
      ? [pkg.bin]
      : pkg.bin && typeof pkg.bin === 'object'
        ? Object.values(pkg.bin)
        : [];
  for (const bin of bins) {
    for (const candidate of resolveTargetCandidates(dir, bin)) {
      if (await exists(candidate)) return candidate;
    }
  }
  for (const candidate of ['src/cli.ts', 'src/cli.mjs', 'src/cli.cjs', 'src/cli/index.ts']) {
    const file = resolve(dir, candidate);
    if (await exists(file)) return file;
  }
  return '';
};

const isCommandVariable = (node) =>
  ts.isVariableDeclaration(node) &&
  node.initializer &&
  ts.isNewExpression(node.initializer) &&
  ts.isIdentifier(node.initializer.expression) &&
  node.initializer.expression.text === 'Command';

const collectCommandVariables = (source) => {
  const names = new Set();
  const visit = (node) => {
    if (isCommandVariable(node) && ts.isIdentifier(node.name)) names.add(node.name.text);
    node.forEachChild(visit);
  };
  visit(source);
  return names;
};

const flattenChain = (expression) => {
  if (ts.isIdentifier(expression)) return { root: expression.text, calls: [] };
  if (ts.isCallExpression(expression) && ts.isPropertyAccessExpression(expression.expression)) {
    const inner = flattenChain(expression.expression.expression);
    if (!inner) return undefined;
    inner.calls.push({
      name: expression.expression.name.text,
      args: expression.arguments,
    });
    return inner;
  }
  return undefined;
};

const stringLiteral = (node) =>
  node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) ? node.text : '';

const commandIsHidden = (node) => {
  if (!node || !ts.isObjectLiteralExpression(node)) return false;
  return node.properties.some((property) => {
    if (!ts.isPropertyAssignment(property) || !property.name) return false;
    const name = ts.isIdentifier(property.name) ? property.name.text : stringLiteral(property.name);
    const enabled = property.initializer.kind === ts.SyntaxKind.TrueKeyword;
    return enabled && (name === 'hidden' || name === 'noHelp');
  });
};

const staticValue = (node) => {
  if (!node) return undefined;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isNumericLiteral(node)) return node.text;
  if (node.kind === ts.SyntaxKind.TrueKeyword) return 'true';
  if (node.kind === ts.SyntaxKind.FalseKeyword) return 'false';
  return undefined;
};

const createTextResolver = ({ messages = {}, locales = ['zh-CN', 'en-US'] }) => {
  const primary = locales.includes('zh-CN') ? 'zh-CN' : locales[0];
  const secondary = locales.includes('en-US')
    ? 'en-US'
    : (locales.find((l) => l !== primary) ?? primary);
  const fromPair = (zh, en) => ({
    [primary]: zh,
    [secondary]: en,
    ...(zh ? { 'zh-CN': zh } : {}),
    ...(en ? { 'en-US': en } : {}),
  });

  const fromMessageKey = (key) => {
    const result = {};
    for (const locale of locales) {
      const value = messages[locale]?.[key];
      if (typeof value === 'string') result[locale] = value;
    }
    if (!Object.keys(result).length) return undefined;
    return result;
  };

  const resolve = (node) => {
    if (!node) return undefined;
    const literal = stringLiteral(node);
    if (literal) return fromPair(literal, literal);
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const name = ts.isIdentifier(callee)
        ? callee.text
        : ts.isPropertyAccessExpression(callee)
          ? callee.name.text
          : '';
      const args = node.arguments;
      if (name === 't' || name === 'format') {
        const key = stringLiteral(args[0]);
        if (key) {
          const resolved = fromMessageKey(key);
          if (resolved) return resolved;
          return fromPair(key, key);
        }
      }
      if (name === 'text' || name === 'pair' || name === 'pass') {
        const zh = stringLiteral(args[0]);
        const en = stringLiteral(args[1]);
        if (zh || en) return fromPair(zh || en, en || zh);
      }
      if (name === 'pickUiText' || name === 'pickCliText') {
        const zh = stringLiteral(args[1]);
        const en = stringLiteral(args[2]);
        if (zh || en) return fromPair(zh || en, en || zh);
      }
      if (name === 'String' && args[0]) return resolve(args[0]);
    }
    return undefined;
  };

  return resolve;
};

const stripArgToken = (token) => {
  let inner = token.slice(1);
  if (inner.endsWith('>') || inner.endsWith(']')) inner = inner.slice(0, -1);
  return inner;
};

const parseArgumentSpec = (spec, description) => {
  const raw = String(spec ?? '').trim();
  if (!raw) return [];
  const tokens = raw.split(/\s+/).filter(Boolean);
  const args = [];
  for (const token of tokens) {
    const required = token.startsWith('<');
    const optional = token.startsWith('[');
    if (!required && !optional) continue;
    const inner = stripArgToken(token);
    const variadic = inner.endsWith('...');
    const name = variadic ? inner.slice(0, -3) : inner;
    args.push({
      name,
      required,
      ...(variadic ? { variadic: true } : {}),
      description: description ?? { 'zh-CN': '', 'en-US': '' },
    });
  }
  return args;
};

const parseOptionSpec = (flags, description, defaultNode, required = false) => {
  const cleaned = String(flags ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  const tokens = cleaned.flatMap((item) => item.split(/\s+/).filter(Boolean));
  let short = '';
  let long = '';
  let placeholder = '';
  let valueRequired = false;
  for (const token of tokens) {
    const entry = token.replace(/,$/, '');
    if (entry.startsWith('--')) long = entry;
    else if (entry.startsWith('-') && entry.length <= 3) short = entry;
    else if (entry.startsWith('<')) {
      placeholder = entry;
      valueRequired = true;
    } else if (entry.startsWith('[')) {
      placeholder = entry;
    }
  }
  const name = long || short;
  if (!name) return undefined;
  const option = {
    name,
    ...(short && long ? { alias: short } : {}),
    type: placeholder ? 'string' : 'boolean',
    ...(valueRequired || required ? { required: true } : {}),
    description: description ?? { 'zh-CN': '', 'en-US': '' },
  };
  const defaultValue = staticValue(defaultNode);
  if (defaultValue !== undefined) option.default = defaultValue;
  return option;
};

const commandSignature = (raw) => {
  const tokens = String(raw ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const name = tokens.shift() ?? '';
  const args = [];
  for (const token of tokens) {
    const required = token.startsWith('<');
    const optional = token.startsWith('[');
    if (!required && !optional) continue;
    const inner = stripArgToken(token);
    const variadic = inner.endsWith('...');
    const argName = variadic ? inner.slice(0, -3) : inner;
    args.push({
      name: argName,
      required,
      ...(variadic ? { variadic: true } : {}),
      description: { 'zh-CN': '', 'en-US': '' },
    });
  }
  return { name, args };
};

const usageFor = (name, args, options) => {
  const parts = [name];
  for (const arg of args) {
    const token = arg.variadic ? `${arg.name}...` : arg.name;
    parts.push(arg.required ? `<${token}>` : `[${token}]`);
  }
  if (options.length) parts.push('[options]');
  return parts.join(' ');
};

const rootUsageFor = (name, usage, args, options) => {
  const fallback = usageFor(name, args, options);
  const value = String(usage ?? '').trim();
  if (!value) return fallback;
  return value === name || value.startsWith(`${name} `) ? value : `${name} ${value}`;
};

/** 从 Commander 命令声明解析命令、参数与选项；描述支持 t('key')、text(zh, en) 与字面量。 */
export const parseCliCommands = (
  text,
  { file = 'cli.mjs', messages = {}, locales = ['zh-CN', 'en-US'] } = {},
) => {
  const source = parseSource(file, text);
  const programNames = collectCommandVariables(source);
  if (!programNames.size) return [];
  const resolveText = createTextResolver({ messages, locales });

  const programs = new Map();
  const ensureProgram = (name) => {
    if (!programs.has(name)) {
      programs.set(name, {
        name: '',
        description: undefined,
        usage: '',
        args: [],
        options: [],
        commands: [],
      });
    }
    return programs.get(name);
  };

  const applyCall = (target, call) => {
    const [first, second, third] = call.args;
    switch (call.name) {
      case 'name':
        target.name = stringLiteral(first) || target.name;
        break;
      case 'description':
        target.description = resolveText(first) ?? target.description;
        break;
      case 'usage':
        target.usage = stringLiteral(first) || target.usage;
        break;
      case 'alias':
        target.aliases = [
          ...(target.aliases ?? []),
          ...String(stringLiteral(first) || '')
            .split(/[,\s]+/)
            .map((item) => item.trim())
            .filter(Boolean),
        ];
        break;
      case 'option':
      case 'requiredOption': {
        const option = parseOptionSpec(
          stringLiteral(first),
          resolveText(second),
          third,
          call.name === 'requiredOption',
        );
        if (option) target.options.push(option);
        break;
      }
      case 'argument':
      case 'arguments': {
        const spec = stringLiteral(first);
        const args = parseArgumentSpec(spec, resolveText(second));
        if (call.name === 'arguments') {
          target.args.push(...args);
        } else if (args.length) {
          const [arg] = args;
          const existing = target.args.find((item) => item.name === arg.name);
          if (existing) {
            if (args.length === 1 && resolveText(second))
              existing.description = resolveText(second);
          } else {
            target.args.push(arg);
          }
        }
        break;
      }
      default:
        break;
    }
  };

  const visit = (node) => {
    if (ts.isExpressionStatement(node) && ts.isCallExpression(node.expression)) {
      const chain = flattenChain(node.expression);
      if (chain && programNames.has(chain.root)) {
        const program = ensureProgram(chain.root);
        let current = program;
        for (const call of chain.calls) {
          if (call.name === 'command') {
            const raw = stringLiteral(call.args[0]) || staticValue(call.args[0]) || '';
            if (!raw) continue;
            const signature = commandSignature(raw);
            const existing = program.commands.find((item) => item.name === signature.name);
            const command = existing ?? {
              name: signature.name,
              description: resolveText(call.args[1]),
              usage: '',
              args: [],
              options: [],
            };
            if (commandIsHidden(call.args[1])) command.hidden = true;
            if (!existing) program.commands.push(command);
            if (!existing) {
              for (const arg of signature.args) {
                if (!command.args.some((item) => item.name === arg.name)) command.args.push(arg);
              }
            }
            current = command;
            continue;
          }
          if (call.name === 'action') continue;
          applyCall(current, call);
        }
        return;
      }
    }
    node.forEachChild(visit);
  };
  visit(source);

  const result = [];
  for (const program of programs.values()) {
    if (
      !program.name &&
      !program.description &&
      !program.options.length &&
      !program.args.length &&
      !program.commands.length
    ) {
      continue;
    }
    const rootName = program.name || 'cli';
    if (
      program.description ||
      program.options.length ||
      program.args.length ||
      !program.commands.length
    ) {
      result.push({
        name: rootName,
        summary: program.description ?? { 'zh-CN': '', 'en-US': '' },
        usage: rootUsageFor(rootName, program.usage, program.args, program.options),
        args: program.args,
        options: program.options,
      });
    }
    for (const command of program.commands) {
      if (command.hidden) continue;
      result.push({
        name: command.name,
        ...(command.aliases?.length ? { aliases: command.aliases } : {}),
        summary: command.description ?? { 'zh-CN': '', 'en-US': '' },
        usage:
          command.usage || usageFor(`${rootName} ${command.name}`, command.args, command.options),
        args: command.args,
        options: command.options,
      });
    }
  }
  return result;
};

const localImportSpecifiers = (file, text) => {
  const source = parseSource(file, text);
  const specs = [];
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) continue;
    const specifier = statement.moduleSpecifier;
    if (!specifier || !ts.isStringLiteral(specifier)) continue;
    if (specifier.text.startsWith('.')) specs.push(specifier.text);
  }
  return specs;
};

const resolveModuleFile = async (base) => {
  const candidates = [base];
  for (const ext of SOURCE_EXTENSIONS) candidates.push(`${base}${ext}`);
  for (const ext of SOURCE_EXTENSIONS) candidates.push(join(base, `index${ext}`));
  for (const candidate of candidates) if (await exists(candidate)) return candidate;
  return '';
};

const findCommandsInModuleGraph = async (entry, options) => {
  const entryText = await readFile(entry, 'utf8');
  const direct = parseCliCommands(entryText, { ...options, file: entry });
  if (direct.length) return direct;
  const visited = new Set([entry]);
  const queue = [{ file: entry, depth: 0 }];
  while (queue.length) {
    const current = queue.shift();
    if (current.depth >= 4) continue;
    const text = await readFile(current.file, 'utf8').catch(() => '');
    for (const specifier of localImportSpecifiers(current.file, text)) {
      const base = resolve(dirname(current.file), specifier);
      const target = await resolveModuleFile(base);
      if (!target || visited.has(target)) continue;
      visited.add(target);
      const targetText = await readFile(target, 'utf8').catch(() => '');
      const commands = parseCliCommands(targetText, { ...options, file: target });
      if (commands.length) return commands;
      queue.push({ file: target, depth: current.depth + 1 });
    }
  }
  return [];
};

/** 定位 CLI 源码、读取包内文案并解析出命令文档。 */
export const parseCliCommandsForPackage = async (
  dir,
  {
    pkg = {},
    config = {},
    i18n = {},
    entryPath = '',
    entryPaths = [],
    cliFiles = [],
    localePaths,
  } = {},
) => {
  if (config?.commands?.length) return config.commands;
  const shouldParse = config?.kind === 'cli' || Boolean(pkg?.bin);
  if (!shouldParse) return [];
  let entries = [];
  if (cliFiles?.length) entries = cliFiles;
  else if (entryPaths?.length) entries = entryPaths;
  else if (entryPath) entries = [entryPath];
  else {
    const entry = await resolveCliEntry(dir, pkg);
    if (entry) entries = [entry];
  }
  if (!entries.length) return [];
  const localeConfig = i18n ?? {};
  const fileMessages = await loadLocaleMessages(dir, localeConfig, localePaths);
  const sourceMessages = {};
  for (const entry of entries) {
    const entryText = await readFile(entry, 'utf8');
    const extracted = extractSourceMessages(parseSource(entry, entryText));
    for (const [locale, messages] of Object.entries(extracted)) {
      sourceMessages[locale] = { ...(sourceMessages[locale] ?? {}), ...messages };
    }
  }
  const messages = {};
  for (const locale of new Set([...Object.keys(fileMessages), ...Object.keys(sourceMessages)])) {
    messages[locale] = { ...(sourceMessages[locale] ?? {}), ...(fileMessages[locale] ?? {}) };
  }
  const locales = localeConfig.locales ?? [
    localeConfig.source ?? 'zh-CN',
    localeConfig.default ?? 'en-US',
  ];
  const commands = [];
  const seen = new Set();
  for (const entry of entries) {
    for (const command of await findCommandsInModuleGraph(entry, { messages, locales })) {
      if (seen.has(command.name)) {
        throw new Error(`[docs] CLI 命令重复：${command.name}`);
      }
      seen.add(command.name);
      commands.push(command);
    }
  }
  return commands;
};
