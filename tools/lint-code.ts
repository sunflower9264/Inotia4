import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

export interface LintViolation {
  file: string;
  line: number;
  rule: string;
  message: string;
}

export const DEFAULT_MAX_FILE_LINES = 900;
export const DEFAULT_MAX_FUNCTION_LINES = 200;
export const DEFAULT_MAX_COMPLEXITY = 65;

export const COMPLEXITY_RATCHET: Readonly<Record<string, number>> = {
  'src/application/story-reference-validation.ts:validateStoryReferences': 94,
  'src/domain/party-tactics.ts:choosePartyAction': 77,
  'src/domain/story-world.ts:apply': 73,
  'src/debug/quest-jump-index.ts:buildIndex': 68,
  'src/domain/bag.ts:verifyBagState': 67,
};

const EMPTY_CATCH_ALLOWLIST = new Set<string>();
const DIRECT_WEB_STORAGE_ALLOWLIST = new Set<string>([
  'src/application/device-storage.ts',
  'src/application/save-storage.ts',
]);
const DIRECT_WEB_STORAGE_GLOBALS = new Set<string>(['localStorage', 'sessionStorage']);

/** Phaser Scene 加载器上会直接下载运行时资源的成员。 */
const SCENE_LOAD_METHODS = new Set<string>([
  'image',
  'spritesheet',
  'atlas',
  'multiatlas',
  'audio',
  'video',
  'json',
  'xml',
  'text',
  'html',
  'binary',
  'bitmapFont',
  'tilemapTiledJSON',
  'tilemapCSV',
  'plugin',
  'scene',
  'pack',
  'animation',
]);
const DIRECT_SCENE_LOAD_ALLOWLIST = new Set<string>(['src/rendering/scene-assets.ts']);
const HARDCODED_SERVICE_URL = /^https?:\/\//;
const ALLOWED_URL_LITERALS = new Set<string>(['http://www.w3.org/2000/svg']);

const STALE_WORK_REF = new RegExp('\\bwork/(?:findings|tools)/');
const TS_SUPPRESSION_REF = /@ts-(?:ignore|expect-error|nocheck)\b/;

const PROTOTYPE_MOCK_METHODS = new Set<string>(['method', 'getter', 'setter', 'property']);
const PROTOTYPE_MUTATING_CALLS = new Set<string>([
  'Object.defineProperty',
  'Object.defineProperties',
  'Object.assign',
  'Reflect.set',
  'Reflect.deleteProperty',
  'Reflect.defineProperty',
]);
const PROTOTYPE_SET_CALLS = new Set<string>(['Object.setPrototypeOf', 'Reflect.setPrototypeOf']);
const BROWSER_MODULE_PATTERN = /^(?:playwright|@playwright\/test|puppeteer|puppeteer-core|selenium-webdriver|webdriverio)(?:\/|$)/;
const BROWSER_BINARY_PATTERN = /\b(?:chromium|google-chrome|chrome|firefox|playwright|puppeteer)\b/i;
const SPAWN_CALLS = new Set<string>(['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync']);
const DEBUG_OVERRIDE_METHODS = new Set<string>(['forceAvailable', 'forceProgress', 'installTrustedState']);
const SEQUEL_STORY_FORBIDDEN_LITERALS = new Set<string>(['script-complete', 'item-give', 'money-give']);
const SEQUEL_STORY_DIRECT_STATE_CALLS = new Set<string>(['applyStoryCommands', 'recordQuestFact']);
const SEQUEL_SESSION_ACCEPT_ALLOWANCE: Readonly<Record<string, number>> = {
  'tests/support/sequel-test-helpers.ts': 1,
};
const SEQUEL_SESSION_COMPLETE_ALLOWANCE: Readonly<Record<string, number>> = {
  'tests/support/sequel-test-helpers.ts': 1,
};

function isSequelStoryTestFile(rel: string): boolean {
  if (rel === 'tests/support/sequel-test-helpers.ts') return true;
  const base = path.posix.basename(rel);
  return path.posix.dirname(rel) === 'tests' && base.startsWith('sequel-') && base.endsWith('.test.ts');
}

function isSequelDirectStoryStateCall(callee: string): boolean {
  const method = callee.split('.').at(-1) ?? '';
  if (SEQUEL_STORY_DIRECT_STATE_CALLS.has(method)) return true;
  if (/(?:^|\.)director\.notify$/.test(callee)) return true;
  if (/(?:^|\.)session\.mark$/.test(callee)) return true;
  return false;
}

interface LintRatchet {
  files?: Readonly<Record<string, Readonly<Record<string, number>>>>;
}

function loadRatchet(rootDir: string): LintRatchet {
  const file = path.join(rootDir, 'tools', 'lint-code-ratchet.json');
  if (!fs.existsSync(file)) return { files: {} };
  const raw: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { files: {} };
  const source = (raw as { files?: unknown }).files;
  if (!source || typeof source !== 'object' || Array.isArray(source)) return { files: {} };
  const files: Record<string, Record<string, number>> = {};
  for (const [fileKey, value] of Object.entries(source as Record<string, unknown>)) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    const counts: Record<string, number> = {};
    for (const [method, count] of Object.entries(value as Record<string, unknown>)) {
      if (typeof count === 'number' && Number.isInteger(count) && count >= 0) counts[method] = count;
    }
    files[fileKey] = counts;
  }
  return { files };
}

function unwrapExpression(node: ts.Expression): ts.Expression {
  let current = node;
  while (
    ts.isParenthesizedExpression(current) ||
    ts.isAsExpression(current) ||
    ts.isSatisfiesExpression(current) ||
    ts.isNonNullExpression(current) ||
    ts.isTypeAssertionExpression(current)
  ) {
    current = current.expression;
  }
  return current;
}

function propertyNameText(node: ts.PropertyName | ts.BindingName): string | null {
  if (ts.isIdentifier(node) || ts.isStringLiteralLike(node)) return node.text;
  return null;
}

function isPrototypeAccess(node: ts.Node): boolean {
  if (ts.isPropertyAccessExpression(node) && node.name.text === 'prototype') return true;
  return (
    ts.isElementAccessExpression(node) &&
    !!node.argumentExpression &&
    ts.isStringLiteralLike(node.argumentExpression) &&
    node.argumentExpression.text === 'prototype'
  );
}

function containsPrototypeAccess(node: ts.Node, aliases?: ReadonlySet<string>): boolean {
  let found = false;
  const walk = (current: ts.Node): void => {
    if (found) return;
    if (isPrototypeAccess(current)) {
      found = true;
      return;
    }
    if (aliases && ts.isIdentifier(current) && aliases.has(current.text) && !isPropertyOrDeclName(current)) {
      found = true;
      return;
    }
    ts.forEachChild(current, walk);
  };
  walk(node);
  return found;
}

function collectPrototypeAliases(sourceFile: ts.SourceFile): Set<string> {
  const aliases = new Set<string>();
  const candidates: { local: string; init: ts.Expression }[] = [];
  const walk = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      const init = unwrapExpression(node.initializer);
      if (isPrototypeAccess(init)) aliases.add(node.name.text);
      else if (ts.isIdentifier(init)) candidates.push({ local: node.name.text, init });
    }
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isIdentifier(node.left)
    ) {
      candidates.push({ local: node.left.text, init: node.right });
    }
    ts.forEachChild(node, walk);
  };
  walk(sourceFile);
  let changed = true;
  while (changed) {
    changed = false;
    for (const candidate of candidates) {
      if (aliases.has(candidate.local)) continue;
      const init = unwrapExpression(candidate.init);
      if (isPrototypeAccess(init) || (ts.isIdentifier(init) && aliases.has(init.text))) {
        aliases.add(candidate.local);
        changed = true;
      }
    }
  }
  return aliases;
}

function isPrototypeWriteTarget(node: ts.Expression, aliases?: ReadonlySet<string>): boolean {
  if (isPrototypeAccess(node)) return true;
  if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
    return isPrototypeAccess(node.expression) || (!!aliases && ts.isIdentifier(node.expression) && aliases.has(node.expression.text));
  }
  return !!aliases && ts.isIdentifier(node) && aliases.has(node.text);
}

function calleeText(node: ts.Expression, sourceFile: ts.SourceFile): string {
  if (ts.isPropertyAccessExpression(node)) {
    return `${node.expression.getText(sourceFile)}.${node.name.text}`;
  }
  if (ts.isIdentifier(node)) return node.text;
  return node.getText(sourceFile);
}

function importSpecifierName(node: ts.Node): string | undefined {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
    return node.moduleSpecifier && ts.isStringLiteralLike(node.moduleSpecifier) ? node.moduleSpecifier.text : undefined;
  }
  if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
    const expression = node.moduleReference.expression;
    return ts.isStringLiteralLike(expression) ? expression.text : undefined;
  }
  if (ts.isLiteralTypeNode(node) && ts.isStringLiteralLike(node.literal)) return node.literal.text;
  return undefined;
}

function overrideMemberName(node: ts.Expression): string | undefined {
  const target = unwrapExpression(node);
  if (ts.isPropertyAccessExpression(target) && DEBUG_OVERRIDE_METHODS.has(target.name.text)) {
    return target.name.text;
  }
  if (
    ts.isElementAccessExpression(target) &&
    target.argumentExpression &&
    ts.isStringLiteralLike(target.argumentExpression) &&
    DEBUG_OVERRIDE_METHODS.has(target.argumentExpression.text)
  ) {
    return target.argumentExpression.text;
  }
  if (ts.isCallExpression(target)) {
    const callee = unwrapExpression(target.expression);
    if (ts.isPropertyAccessExpression(callee) && callee.name.text === 'get') {
      const object = unwrapExpression(callee.expression);
      if (ts.isIdentifier(object) && object.text === 'Reflect') {
        const nameNode = target.arguments[1];
        if (nameNode && ts.isStringLiteralLike(nameNode) && DEBUG_OVERRIDE_METHODS.has(nameNode.text)) {
          return nameNode.text;
        }
      }
    }
  }
  return undefined;
}

function collectDebugOverrideAliases(sourceFile: ts.SourceFile): Map<string, string> {
  const aliases = new Map<string, string>();
  const candidates: { local: string; init: ts.Expression }[] = [];
  const methodFromExpression = (expression: ts.Expression): string | undefined => {
    const init = unwrapExpression(expression);
    const direct = overrideMemberName(init);
    if (direct) return direct;
    if (ts.isIdentifier(init)) return aliases.get(init.text);
    if (ts.isCallExpression(init)) {
      const callee = unwrapExpression(init.expression);
      if (ts.isPropertyAccessExpression(callee) && callee.name.text === 'bind') {
        const target = unwrapExpression(callee.expression);
        return overrideMemberName(target) ?? (ts.isIdentifier(target) ? aliases.get(target.text) : undefined);
      }
    }
    return undefined;
  };
  const addPattern = (pattern: ts.BindingName): void => {
    if (!ts.isObjectBindingPattern(pattern)) return;
    for (const element of pattern.elements) {
      if (element.dotDotDotToken || !ts.isIdentifier(element.name)) continue;
      const method = propertyNameText(element.propertyName ?? element.name);
      if (method && DEBUG_OVERRIDE_METHODS.has(method)) aliases.set(element.name.text, method);
    }
  };
  const walk = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node)) {
      if (ts.isObjectBindingPattern(node.name)) addPattern(node.name);
      else if (ts.isIdentifier(node.name) && node.initializer) {
        candidates.push({ local: node.name.text, init: node.initializer });
      }
    }
    if (ts.isParameter(node) && ts.isObjectBindingPattern(node.name)) addPattern(node.name);
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken
    ) {
      if (ts.isIdentifier(node.left)) {
        candidates.push({ local: node.left.text, init: node.right });
      } else if (ts.isObjectLiteralExpression(node.left)) {
        for (const property of node.left.properties) {
          if (ts.isShorthandPropertyAssignment(property) && DEBUG_OVERRIDE_METHODS.has(property.name.text)) {
            aliases.set(property.name.text, property.name.text);
          } else if (ts.isPropertyAssignment(property) && ts.isIdentifier(property.initializer)) {
            const method = propertyNameText(property.name);
            if (method && DEBUG_OVERRIDE_METHODS.has(method)) aliases.set(property.initializer.text, method);
          }
        }
      }
    }
    ts.forEachChild(node, walk);
  };
  walk(sourceFile);
  let changed = true;
  while (changed) {
    changed = false;
    for (const candidate of candidates) {
      if (aliases.has(candidate.local)) continue;
      const method = methodFromExpression(candidate.init);
      if (method) {
        aliases.set(candidate.local, method);
        changed = true;
      }
    }
  }
  return aliases;
}

function debugOverrideMethod(
  call: ts.CallExpression,
  aliases: ReadonlyMap<string, string>,
): string | undefined {
  const expression = unwrapExpression(call.expression);
  const direct = overrideMemberName(expression);
  if (direct) return direct;
  if (ts.isPropertyAccessExpression(expression)) {
    const object = unwrapExpression(expression.expression);
    if (ts.isIdentifier(object) && object.text === 'Reflect' && expression.name.text === 'apply') {
      const first = call.arguments[0];
      if (!first) return undefined;
      const target = unwrapExpression(first);
      return overrideMemberName(target) ?? (ts.isIdentifier(target) ? aliases.get(target.text) : undefined);
    }
    if (expression.name.text === 'call' || expression.name.text === 'apply') {
      const target = unwrapExpression(expression.expression);
      return overrideMemberName(target) ?? (ts.isIdentifier(target) ? aliases.get(target.text) : undefined);
    }
  }
  if (ts.isIdentifier(expression)) return aliases.get(expression.text);
  return undefined;
}

function literalTexts(node: ts.Node): string[] {
  const texts: string[] = [];
  const walk = (current: ts.Node): void => {
    if (ts.isStringLiteral(current) || ts.isNoSubstitutionTemplateLiteral(current)) texts.push(current.text);
    ts.forEachChild(current, walk);
  };
  walk(node);
  return texts;
}

const CHILD_PROCESS_SPECIFIERS = new Set<string>(['node:child_process', 'child_process']);

function isChildProcessModuleExpression(node: ts.Expression): boolean {
  const expression = unwrapExpression(node);
  const call = ts.isAwaitExpression(expression) ? unwrapExpression(expression.expression) : expression;
  if (!ts.isCallExpression(call)) return false;
  const argument = call.arguments[0];
  if (!argument || !ts.isStringLiteralLike(argument) || !CHILD_PROCESS_SPECIFIERS.has(argument.text)) return false;
  const callee = unwrapExpression(call.expression);
  if (callee.kind === ts.SyntaxKind.ImportKeyword) return true;
  return ts.isIdentifier(callee) && callee.text === 'require';
}

interface ChildProcessAliases {
  spawnAliases: Set<string>;
  namespaces: Set<string>;
}

function collectChildProcessAliases(sourceFile: ts.SourceFile): ChildProcessAliases {
  const spawnAliases = new Set<string>();
  const namespaces = new Set<string>();
  const walk = (node: ts.Node): void => {
    if (
      ts.isImportDeclaration(node) &&
      ts.isStringLiteralLike(node.moduleSpecifier) &&
      CHILD_PROCESS_SPECIFIERS.has(node.moduleSpecifier.text)
    ) {
      const clause = node.importClause;
      if (clause && !clause.isTypeOnly) {
        if (clause.name) namespaces.add(clause.name.text);
        if (clause.namedBindings) {
          if (ts.isNamespaceImport(clause.namedBindings)) {
            namespaces.add(clause.namedBindings.name.text);
          } else if (ts.isNamedImports(clause.namedBindings)) {
            for (const element of clause.namedBindings.elements) {
              if (element.isTypeOnly) continue;
              const imported = (element.propertyName ?? element.name).text;
              if (SPAWN_CALLS.has(imported)) spawnAliases.add(element.name.text);
            }
          }
        }
      }
    } else if (ts.isVariableDeclaration(node) && node.initializer && isChildProcessModuleExpression(node.initializer)) {
      if (ts.isIdentifier(node.name)) {
        namespaces.add(node.name.text);
      } else if (ts.isObjectBindingPattern(node.name)) {
        for (const element of node.name.elements) {
          if (element.dotDotDotToken || !ts.isIdentifier(element.name)) continue;
          const imported = propertyNameText(element.propertyName ?? element.name);
          if (imported && SPAWN_CALLS.has(imported)) spawnAliases.add(element.name.text);
        }
      }
    } else if (ts.isVariableDeclaration(node) && node.initializer && ts.isIdentifier(node.name)) {
      const init = unwrapExpression(node.initializer);
      if (ts.isPropertyAccessExpression(init) && SPAWN_CALLS.has(init.name.text)) {
        const object = unwrapExpression(init.expression);
        if ((ts.isIdentifier(object) && namespaces.has(object.text)) || isChildProcessModuleExpression(object)) {
          spawnAliases.add(node.name.text);
        }
      } else if (ts.isIdentifier(init) && spawnAliases.has(init.text)) {
        spawnAliases.add(node.name.text);
      }
    }
    ts.forEachChild(node, walk);
  };
  walk(sourceFile);
  return { spawnAliases, namespaces };
}

function isSpawnCall(expression: ts.Expression, aliases: ChildProcessAliases): boolean {
  const callee = unwrapExpression(expression);
  if (ts.isIdentifier(callee)) {
    return SPAWN_CALLS.has(callee.text) || aliases.spawnAliases.has(callee.text);
  }
  if (ts.isPropertyAccessExpression(callee)) {
    const member = callee.name.text;
    if (!SPAWN_CALLS.has(member)) return false;
    const object = unwrapExpression(callee.expression);
    if (ts.isIdentifier(object) && aliases.namespaces.has(object.text)) return true;
    return isChildProcessModuleExpression(object);
  }
  return false;
}

function browserAutomationViolations(
  rel: string,
  sourceFile: ts.SourceFile,
  violations: LintViolation[],
): void {
  const lineOf = (node: ts.Node): number => sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
  const aliases = collectChildProcessAliases(sourceFile);
  const visit = (node: ts.Node): void => {
    const line = lineOf(node);
    const specifier = importSpecifierName(node);
    if (specifier && BROWSER_MODULE_PATTERN.test(specifier)) {
      violations.push({ file: rel, line, rule: 'no-browser-automation', message: `Browser automation module "${specifier}" is forbidden` });
    }
    if (ts.isCallExpression(node)) {
      const expression = node.expression;
      const isDynamicImport = expression.kind === ts.SyntaxKind.ImportKeyword;
      const isRequire = ts.isIdentifier(expression) && expression.text === 'require';
      if ((isDynamicImport || isRequire) && node.arguments.length > 0) {
        for (const text of literalTexts(node.arguments[0]!)) {
          if (BROWSER_MODULE_PATTERN.test(text)) {
            violations.push({ file: rel, line, rule: 'no-browser-automation', message: `Browser automation module "${text}" is forbidden` });
          }
        }
      }
      if (isSpawnCall(expression, aliases)) {
        for (const argument of node.arguments) {
          for (const text of literalTexts(argument)) {
            if (BROWSER_BINARY_PATTERN.test(text)) {
              violations.push({ file: rel, line, rule: 'no-browser-automation', message: `Launching browser binary in "${text}" is forbidden` });
            }
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
}

function isPropertyOrDeclName(id: ts.Identifier): boolean {
  const parent = id.parent;
  if (ts.isPropertyAccessExpression(parent) && parent.name === id) return true;
  if (ts.isQualifiedName(parent) && parent.right === id) return true;
  if (
    (ts.isPropertyAssignment(parent) ||
      ts.isPropertySignature(parent) ||
      ts.isPropertyDeclaration(parent) ||
      ts.isMethodSignature(parent) ||
      ts.isMethodDeclaration(parent) ||
      ts.isGetAccessorDeclaration(parent) ||
      ts.isSetAccessorDeclaration(parent)) &&
    parent.name === id
  ) {
    return true;
  }
  if (ts.isBindingElement(parent) && (parent.propertyName === id || parent.name === id)) return true;
  if ((ts.isParameter(parent) || ts.isVariableDeclaration(parent)) && parent.name === id) return true;
  if (ts.isImportSpecifier(parent) && (parent.propertyName === id || parent.name === id)) return true;
  if (ts.isTypeReferenceNode(parent) || ts.isTypeParameterDeclaration(parent)) return true;
  return false;
}

function toPosix(filePath: string): string {
  return filePath.split(path.sep).join('/');
}

function isLintableFile(fileName: string): boolean {
  if (fileName.endsWith('.d.ts')) return false;
  return fileName.endsWith('.ts') || fileName.endsWith('.mjs') || fileName.endsWith('.js');
}

function collectLintFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'dist') continue;
      results.push(...collectLintFiles(full));
    } else if (isLintableFile(entry.name)) {
      results.push(full);
    }
  }
  return results.sort();
}

function scriptKindFor(rel: string): ts.ScriptKind {
  return rel.endsWith('.mjs') || rel.endsWith('.js') ? ts.ScriptKind.JS : ts.ScriptKind.TS;
}

type FunctionWithBody =
  | ts.FunctionDeclaration
  | ts.FunctionExpression
  | ts.ArrowFunction
  | ts.MethodDeclaration
  | ts.ConstructorDeclaration
  | ts.GetAccessorDeclaration
  | ts.SetAccessorDeclaration;

function isFunctionWithBody(node: ts.Node): node is FunctionWithBody {
  return (
    ts.isFunctionDeclaration(node) ||
    ts.isFunctionExpression(node) ||
    ts.isArrowFunction(node) ||
    ts.isMethodDeclaration(node) ||
    ts.isConstructorDeclaration(node) ||
    ts.isGetAccessorDeclaration(node) ||
    ts.isSetAccessorDeclaration(node)
  );
}

function functionLabel(node: FunctionWithBody): string {
  if (ts.isConstructorDeclaration(node)) return 'constructor';
  if (node.name && ts.isIdentifier(node.name)) return node.name.text;
  if (ts.isVariableDeclaration(node.parent) && ts.isIdentifier(node.parent.name)) return node.parent.name.text;
  return '<anonymous>';
}

function cyclomaticComplexity(fnNode: FunctionWithBody): number {
  let complexity = 1;
  const walk = (node: ts.Node): void => {
    if (node !== fnNode && isFunctionWithBody(node)) return;
    if (
      ts.isIfStatement(node) ||
      ts.isForStatement(node) ||
      ts.isForInStatement(node) ||
      ts.isForOfStatement(node) ||
      ts.isWhileStatement(node) ||
      ts.isDoStatement(node) ||
      ts.isCaseClause(node) ||
      ts.isCatchClause(node) ||
      ts.isConditionalExpression(node)
    ) {
      complexity++;
    } else if (ts.isBinaryExpression(node)) {
      const op = node.operatorToken.kind;
      if (
        op === ts.SyntaxKind.AmpersandAmpersandToken ||
        op === ts.SyntaxKind.BarBarToken ||
        op === ts.SyntaxKind.QuestionQuestionToken
      ) {
        complexity++;
      }
    }
    ts.forEachChild(node, walk);
  };
  if (fnNode.body) walk(fnNode.body);
  return complexity;
}

function collectCommentViolations(rel: string, content: string, violations: LintViolation[]): void {
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, false, ts.LanguageVariant.Standard, content);
  let token = scanner.scan();
  while (token !== ts.SyntaxKind.EndOfFileToken) {
    if (token === ts.SyntaxKind.SingleLineCommentTrivia || token === ts.SyntaxKind.MultiLineCommentTrivia) {
      const comment = scanner.getTokenText();
      if (STALE_WORK_REF.test(comment)) {
        const line = content.slice(0, scanner.getTokenStart()).split('\n').length;
        violations.push({ file: rel, line, rule: 'no-stale-work-ref', message: 'Stale work/findings or work/tools comment reference' });
      }
      if (TS_SUPPRESSION_REF.test(comment)) {
        const line = content.slice(0, scanner.getTokenStart()).split('\n').length;
        violations.push({ file: rel, line, rule: 'no-ts-suppression', message: 'TypeScript suppression directive is forbidden' });
      }
    }
    token = scanner.scan();
  }
}

function normalizeSelectedFiles(rootDir: string, onlyFiles: readonly string[]): string[] {
  const results: string[] = [];
  const seen = new Set<string>();
  for (const raw of onlyFiles) {
    const full = path.resolve(rootDir, raw);
    const rel = toPosix(path.relative(rootDir, full));
    if (seen.has(rel)) continue;
    if (!isLintableFile(path.posix.basename(rel))) continue;
    if (!rel.startsWith('src/') && !rel.startsWith('tools/') && !rel.startsWith('tests/')) continue;
    if (!fs.existsSync(full) || !fs.statSync(full).isFile()) continue;
    seen.add(rel);
    results.push(full);
  }
  return results.sort();
}

function resolveLintFiles(rootDir: string, onlyFiles?: readonly string[]): string[] {
  if (onlyFiles !== undefined) return normalizeSelectedFiles(rootDir, onlyFiles);
  return [
    path.join(rootDir, 'src'),
    path.join(rootDir, 'tools'),
    path.join(rootDir, 'tests'),
  ].flatMap(dir => collectLintFiles(dir));
}

export interface LintReport {
  violations: LintViolation[];
  fileCount: number;
}

export function lintCodeReport(rootDir: string, onlyFiles?: readonly string[]): LintReport {
  const files = resolveLintFiles(rootDir, onlyFiles);
  return { violations: lintResolvedCode(rootDir, files), fileCount: files.length };
}

export function lintCode(rootDir: string, onlyFiles?: readonly string[]): LintViolation[] {
  return lintCodeReport(rootDir, onlyFiles).violations;
}

function lintResolvedCode(rootDir: string, files: readonly string[]): LintViolation[] {
  const violations: LintViolation[] = [];
  const ratchet = loadRatchet(rootDir);

  for (const fullPath of files) {
    const rel = toPosix(path.relative(rootDir, fullPath));
    const content = fs.readFileSync(fullPath, 'utf8');
    const sourceFile = ts.createSourceFile(fullPath, content, ts.ScriptTarget.Latest, true, scriptKindFor(rel));
    const isTests = rel.startsWith('tests/');
    const isSrcOrTools = rel.startsWith('src/') || rel.startsWith('tools/');
    const isSrcNonGenerated = rel.startsWith('src/') && !rel.startsWith('src/generated/');
    const isRendering = rel.startsWith('src/rendering/') && !DIRECT_SCENE_LOAD_ALLOWLIST.has(rel);
    const isInSrc = rel.startsWith('src/');
    const isTestSupport = rel.startsWith('tests/support/') || rel.startsWith('tests/helpers/');
    const isSequelStoryFile = isSequelStoryTestFile(rel);
    let sequelSessionAcceptCalls = 0;
    let sequelSessionCompleteCalls = 0;
    const overrideCounts = new Map<string, number>();
    const ratchetEntry = ratchet.files?.[rel] ?? {};
    const prototypeAliases = isTests ? collectPrototypeAliases(sourceFile) : new Set<string>();
    const overrideAliases = isTests ? collectDebugOverrideAliases(sourceFile) : new Map<string, string>();

    if (isTests && rel.endsWith('.test.ts') && path.posix.dirname(rel) !== 'tests') {
      violations.push({
        file: rel,
        line: 1,
        rule: 'no-nested-test-file',
        message: 'Test entrypoints must stay flat in tests/*.test.ts',
      });
    }

    if (isSrcNonGenerated) {
      const lineCount = content.split('\n').length;
      const maxLines = DEFAULT_MAX_FILE_LINES;
      if (lineCount > maxLines) {
        violations.push({ file: rel, line: 1, rule: 'max-file-lines', message: `File has ${lineCount} lines (limit ${maxLines})` });
      }
    }

    if (isSrcOrTools || isTests) collectCommentViolations(rel, content, violations);
    browserAutomationViolations(rel, sourceFile, violations);

    const visit = (node: ts.Node): void => {
      const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;

      if (node.kind === ts.SyntaxKind.AnyKeyword) {
        violations.push({ file: rel, line, rule: 'no-explicit-any', message: 'Explicit `any` is forbidden' });
      }

      if (ts.isImportTypeNode(node)) {
        violations.push({ file: rel, line, rule: 'no-inline-import-type', message: 'Use top-level `import type` instead of inline `import(...)` type expressions' });
      }

      if (
        ts.isEnumDeclaration(node) ||
        (ts.isModuleDeclaration(node) && node.body && !(ts.getCombinedModifierFlags(node) & ts.ModifierFlags.Ambient)) ||
        ts.isParameterPropertyDeclaration(node, node.parent)
      ) {
        violations.push({ file: rel, line, rule: 'no-non-erasable-syntax', message: 'Non-erasable TypeScript syntax is forbidden' });
      }

      if (isSrcOrTools && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && STALE_WORK_REF.test(node.text)) {
        violations.push({ file: rel, line, rule: 'no-stale-work-ref', message: 'Stale work/findings or work/tools string reference' });
      }

      if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && isInSrc) {
        if (HARDCODED_SERVICE_URL.test(node.text) && !ALLOWED_URL_LITERALS.has(node.text)) {
          violations.push({
            file: rel,
            line,
            rule: 'no-hardcoded-service-url',
            message: `Service URL "${node.text}" is hardcoded; read it from application/endpoints.ts`,
          });
        }
      }

      if (isSrcNonGenerated && ts.isPropertyAccessExpression(node) && node.name.text === 'toast') {
        violations.push({
          file: rel,
          line,
          rule: 'no-blocking-toast',
          message: 'Blocking toast is forbidden; use GameUI.showInstant',
        });
      }

      if (
        isSrcNonGenerated &&
        ((ts.isIdentifier(node) && node.text === 'feedbackText') ||
          ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && node.text === 'feedbackText'))
      ) {
        violations.push({
          file: rel,
          line,
          rule: 'no-feedback-text',
          message: 'QuestGoal.feedbackText was removed; return results as data instead',
        });
      }

      if (
        isRendering &&
        ts.isPropertyAccessExpression(node) &&
        SCENE_LOAD_METHODS.has(node.name.text) &&
        ts.isPropertyAccessExpression(node.expression) &&
        node.expression.name.text === 'load'
      ) {
        violations.push({
          file: rel,
          line,
          rule: 'no-direct-scene-load',
          message: 'Phaser resource downloads must go through loadSceneAssets',
        });
      }

      if ((isSrcOrTools || isTests) && ts.isCatchClause(node) && node.block.statements.length === 0 && !EMPTY_CATCH_ALLOWLIST.has(rel)) {
        const inner = content.slice(node.block.getStart(sourceFile) + 1, node.block.getEnd() - 1).trim();
        if (!inner) {
          violations.push({ file: rel, line, rule: 'no-empty-catch', message: 'Empty catch block without explanatory comment' });
        }
      }

      if (isSequelStoryFile) {
        if (
          (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) &&
          SEQUEL_STORY_FORBIDDEN_LITERALS.has(node.text)
        ) {
          violations.push({
            file: rel,
            line,
            rule: 'no-sequel-fake-story-state',
            message: `Sequel story tests must use real player actions instead of ${node.text}`,
          });
        }
        if (ts.isCallExpression(node)) {
          const callee = calleeText(node.expression, sourceFile);
          if (/(?:^|\.)session\.accept$/.test(callee)) {
            sequelSessionAcceptCalls++;
            if (sequelSessionAcceptCalls > (SEQUEL_SESSION_ACCEPT_ALLOWANCE[rel] ?? 0)) {
              violations.push({
                file: rel,
                line,
                rule: 'no-sequel-fake-story-state',
                message: 'Sequel story tests must accept quests through real NPC or story events instead of Session.accept',
              });
            }
          } else if (/(?:^|\.)session\.complete$/.test(callee)) {
            sequelSessionCompleteCalls++;
            const firstArgument = node.arguments[0];
            const exceptionQuest = ts.isStringLiteralLike(firstArgument) && firstArgument.text === 'quest-453';
            if (!exceptionQuest || sequelSessionCompleteCalls > (SEQUEL_SESSION_COMPLETE_ALLOWANCE[rel] ?? 0)) {
              violations.push({
                file: rel,
                line,
                rule: 'no-sequel-fake-story-state',
                message: 'Sequel story tests must complete quests through real ready placement or NPC interaction instead of Session.complete',
              });
            }
          } else if (isSequelDirectStoryStateCall(callee)) {
            violations.push({
              file: rel,
              line,
              rule: 'no-sequel-fake-story-state',
              message: 'Sequel story tests must use real player actions instead of direct story state commands',
            });
          }
        }
      }

      if (isTests) {
        if (
          ts.isBinaryExpression(node) &&
          node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
          node.operatorToken.kind <= ts.SyntaxKind.LastAssignment &&
          isPrototypeWriteTarget(node.left, prototypeAliases)
        ) {
          violations.push({ file: rel, line, rule: 'no-prototype-tampering', message: 'Tests must not assign to a production prototype' });
        }
        if (ts.isDeleteExpression(node) && isPrototypeWriteTarget(node.expression, prototypeAliases)) {
          violations.push({ file: rel, line, rule: 'no-prototype-tampering', message: 'Tests must not delete production prototype members' });
        }
        if (ts.isCallExpression(node)) {
          const name = calleeText(node.expression, sourceFile);
          const lastPart = name.split('.').at(-1) ?? '';
          const firstArgument = node.arguments[0];
          if (firstArgument && PROTOTYPE_MOCK_METHODS.has(lastPart) && containsPrototypeAccess(firstArgument, prototypeAliases)) {
            violations.push({ file: rel, line, rule: 'no-prototype-tampering', message: `Tests must not mock production prototype via ${lastPart}(...)` });
          }
          const objectMethod = name.startsWith('Object.') || name.startsWith('Reflect.');
          if (objectMethod && PROTOTYPE_SET_CALLS.has(name)) {
            violations.push({ file: rel, line, rule: 'no-prototype-tampering', message: `Tests must not call ${name}` });
          }
          if (objectMethod && PROTOTYPE_MUTATING_CALLS.has(name) && firstArgument && containsPrototypeAccess(firstArgument, prototypeAliases)) {
            violations.push({ file: rel, line, rule: 'no-prototype-tampering', message: `Tests must not modify a production prototype via ${name}` });
          }
          const secondArgument = node.arguments[1];
          if (
            objectMethod &&
            lastPart === 'defineProperty' &&
            secondArgument &&
            ts.isStringLiteralLike(secondArgument) &&
            secondArgument.text === 'prototype'
          ) {
            violations.push({ file: rel, line, rule: 'no-prototype-tampering', message: 'Tests must not redefine a prototype property' });
          }
          const overrideMethod = debugOverrideMethod(node, overrideAliases);
          if (overrideMethod) overrideCounts.set(overrideMethod, (overrideCounts.get(overrideMethod) ?? 0) + 1);
        }
      }

      if (
        isTestSupport &&
        ts.isPropertyAssignment(node) &&
        ((ts.isIdentifier(node.name) && node.name.text === 'kind') ||
          (ts.isStringLiteralLike(node.name) && node.name.text === 'kind')) &&
        ts.isStringLiteralLike(node.initializer) &&
        node.initializer.text === 'place'
      ) {
        violations.push({
          file: rel,
          line,
          rule: 'no-imperative-test-speaker-fabrication',
          message: 'Shared story test drivers must not fabricate speakers with kind: place',
        });
      }

      if (
        isSrcNonGenerated &&
        !DIRECT_WEB_STORAGE_ALLOWLIST.has(rel) &&
        ts.isIdentifier(node) &&
        DIRECT_WEB_STORAGE_GLOBALS.has(node.text) &&
        !isPropertyOrDeclName(node)
      ) {
        violations.push({
          file: rel,
          line,
          rule: 'no-direct-web-storage',
          message: `Direct \`${node.text}\` access is forbidden outside device-storage.ts / save-storage.ts`,
        });
      }

      if (isSrcNonGenerated && isFunctionWithBody(node) && node.body) {
        const endLine = sourceFile.getLineAndCharacterOfPosition(node.getEnd()).line + 1;
        const length = endLine - line + 1;
        const label = functionLabel(node);
        const key = `${rel}:${label}`;
        const maxFunc = DEFAULT_MAX_FUNCTION_LINES;
        if (length > maxFunc) {
          violations.push({ file: rel, line, rule: 'max-function-lines', message: `Function ${label} has ${length} lines (limit ${maxFunc})` });
        }
        const complexity = cyclomaticComplexity(node);
        const maxComplexity = COMPLEXITY_RATCHET[key] ?? DEFAULT_MAX_COMPLEXITY;
        if (complexity > maxComplexity) {
          violations.push({
            file: rel,
            line,
            rule: 'max-cyclomatic-complexity',
            message: `Function ${label} has cyclomatic complexity ${complexity} (limit ${maxComplexity})`,
          });
        }
      }

      ts.forEachChild(node, visit);
    };

    visit(sourceFile);

    for (const [method, count] of overrideCounts) {
      const allowed = isTestSupport ? 0 : (ratchetEntry[method] ?? 0);
      if (count > allowed) {
        violations.push({
          file: rel,
          line: 1,
          rule: 'no-quest-debug-override-leak',
          message: `${method} calls ${count} exceed frozen allowance ${allowed}; zero in tests/support and tests/helpers`,
        });
      }
    }
  }

  return violations;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const argv = process.argv.slice(2);
  const filesFlag = argv.indexOf('--files');
  const onlyFiles = filesFlag >= 0 ? argv.slice(filesFlag + 1) : undefined;
  const report = lintCodeReport(root, onlyFiles);
  if (report.violations.length > 0) {
    console.error(`lint-code 失败（共 ${report.violations.length} 处违规）：`);
    for (const v of report.violations) {
      console.error(`  - ${v.file}:${v.line} [${v.rule}] ${v.message}`);
    }
    process.exitCode = 1;
  } else {
    console.log(`lint-code 通过：已检查 ${report.fileCount} 个代码文件，0 处违规。`);
  }
}
