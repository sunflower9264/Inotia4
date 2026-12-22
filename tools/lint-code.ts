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
  const walk = (node: ts.Node): void => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer &&
      isPrototypeAccess(node.initializer)
    ) {
      aliases.add(node.name.text);
    }
    ts.forEachChild(node, walk);
  };
  walk(sourceFile);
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

function debugOverrideMethod(call: ts.CallExpression): string | undefined {
  const expression = call.expression;
  if (ts.isPropertyAccessExpression(expression) && DEBUG_OVERRIDE_METHODS.has(expression.name.text)) {
    return expression.name.text;
  }
  if (
    ts.isElementAccessExpression(expression) &&
    expression.argumentExpression &&
    ts.isStringLiteralLike(expression.argumentExpression) &&
    DEBUG_OVERRIDE_METHODS.has(expression.argumentExpression.text)
  ) {
    return expression.argumentExpression.text;
  }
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

function browserAutomationViolations(
  fullPath: string,
  rel: string,
  content: string,
  violations: LintViolation[],
  scriptKind: ts.ScriptKind = ts.ScriptKind.TS,
): void {
  const sourceFile = ts.createSourceFile(fullPath, content, ts.ScriptTarget.Latest, true, scriptKind);
  const lineOf = (node: ts.Node): number => sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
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
      const name = calleeText(expression, sourceFile).split('.').at(-1);
      if (name && SPAWN_CALLS.has(name)) {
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

function collectTsFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...collectTsFiles(full));
    else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) results.push(full);
  }
  return results.sort();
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
    if (!rel.endsWith('.ts') || rel.endsWith('.d.ts')) continue;
    if (!rel.startsWith('src/') && !rel.startsWith('tools/') && !rel.startsWith('tests/')) continue;
    if (!fs.existsSync(full) || !fs.statSync(full).isFile()) continue;
    seen.add(rel);
    results.push(full);
  }
  return results.sort();
}

export function lintCode(rootDir: string, onlyFiles?: readonly string[]): LintViolation[] {
  const violations: LintViolation[] = [];
  const ratchet = loadRatchet(rootDir);
  const files = onlyFiles !== undefined
    ? normalizeSelectedFiles(rootDir, onlyFiles)
    : [path.join(rootDir, 'src'), path.join(rootDir, 'tools')]
        .flatMap(dir => collectTsFiles(dir))
        .concat(collectTsFiles(path.join(rootDir, 'tests')));

  if (onlyFiles === undefined) {
    const testsDir = path.join(rootDir, 'tests');
    if (fs.existsSync(testsDir)) {
      for (const entry of fs.readdirSync(testsDir, { withFileTypes: true })) {
        if (!entry.isFile() || !entry.name.endsWith('.mjs')) continue;
        const fullPath = path.join(testsDir, entry.name);
        const rel = toPosix(path.relative(rootDir, fullPath));
        browserAutomationViolations(fullPath, rel, fs.readFileSync(fullPath, 'utf8'), violations, ts.ScriptKind.JS);
      }
    }
  }

  for (const fullPath of files) {
    const rel = toPosix(path.relative(rootDir, fullPath));
    const content = fs.readFileSync(fullPath, 'utf8');
    const sourceFile = ts.createSourceFile(fullPath, content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    const isTests = rel.startsWith('tests/');
    const isSrcOrTools = rel.startsWith('src/') || rel.startsWith('tools/');
    const isSrcNonGenerated = rel.startsWith('src/') && !rel.startsWith('src/generated/');
    const isRendering = rel.startsWith('src/rendering/') && !DIRECT_SCENE_LOAD_ALLOWLIST.has(rel);
    const isInSrc = rel.startsWith('src/');
    const isTestSupport = rel.startsWith('tests/support/') || rel.startsWith('tests/helpers/');
    const overrideCounts = new Map<string, number>();
    const ratchetEntry = ratchet.files?.[rel] ?? {};
    const prototypeAliases = isTests ? collectPrototypeAliases(sourceFile) : new Set<string>();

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
    browserAutomationViolations(fullPath, rel, content, violations);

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
          const overrideMethod = debugOverrideMethod(node);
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
  const violations = lintCode(root, onlyFiles);
  if (violations.length > 0) {
    console.error(`lint-code 失败（共 ${violations.length} 处违规）：`);
    for (const v of violations) {
      console.error(`  - ${v.file}:${v.line} [${v.rule}] ${v.message}`);
    }
    process.exitCode = 1;
  } else {
    const fileCount = onlyFiles !== undefined
      ? normalizeSelectedFiles(root, onlyFiles).length
      : collectTsFiles(path.join(root, 'src')).length +
        collectTsFiles(path.join(root, 'tools')).length +
        collectTsFiles(path.join(root, 'tests')).length;
    console.log(`lint-code 通过：已检查 ${fileCount} 个 TypeScript 文件，0 处违规。`);
  }
}
