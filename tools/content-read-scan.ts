import path from 'node:path';
import ts from 'typescript';

export interface ScannedImport {
  target: string | null;
  runtimeNames: readonly string[];
  /** 本地标识符到导出名的映射，用于识别 `import { foo as bar }`。 */
  localNames?: Readonly<Record<string, string>>;
  /** 命名空间导入的本地标识符，用于识别 `ns.foo(...)`。 */
  namespaces?: readonly string[];
}

export interface ContentScanContext {
  fileRel?: string;
  imports?: readonly ScannedImport[];
}

type ScannerTarget =
  | { kind: 'content-dir'; index: number }
  | { kind: 'root-with-content'; index: number }
  | { kind: 'options-content-dir'; index: number; key: string };

/** 接收内容目录并扫描其中 JSON 文件的已登记工具函数（按导出模块路径登记）。 */
export const CONTENT_DIRECTORY_SCANNERS: Readonly<
  Record<string, Readonly<Record<string, ScannerTarget>>>
> = {
  'tools/asset-keep.ts': {
    collectAssetKeep: { kind: 'content-dir', index: 0 },
  },
  'tools/content-build.ts': {
    buildContent: { kind: 'content-dir', index: 0 },
    planClipDedupe: { kind: 'content-dir', index: 0 },
  },
  'tools/content-manifest.ts': {
    buildContentManifest: { kind: 'content-dir', index: 0 },
    writeContentManifest: { kind: 'content-dir', index: 1 },
  },
  'tools/asset-report.ts': {
    reportAssets: { kind: 'options-content-dir', index: 0, key: 'contentRoot' },
  },
  'tools/build-version.ts': {
    hashTree: { kind: 'content-dir', index: 0 },
    computeVersions: { kind: 'root-with-content', index: 0 },
  },
  'tools/prune-assets.ts': {
    pruneAssets: { kind: 'options-content-dir', index: 0, key: 'contentDir' },
  },
};

const DYN = '\u0000';
const PARAM_START = '\u0001';
const PARAM_END = '\u0002';
const PARAM_RE = new RegExp(`${PARAM_START}\\d+:\\d+${PARAM_END}`, 'g');
const HAS_PARAM_RE = new RegExp(`${PARAM_START}\\d+:\\d+${PARAM_END}`);
const PATH_MEMBER_NAMES = new Set<string>(['join', 'resolve', 'dirname', 'basename']);

interface EvalValue {
  pattern: string | null;
  mapFile?: boolean;
  items?: readonly EvalValue[];
}

const UNKNOWN: EvalValue = { pattern: null };

interface FunctionInfo {
  id: number;
  name: string | null;
  params: string[];
  body: ts.Block | ts.Expression;
  parentScope: Scope | null;
  defaults: (ts.Expression | null)[];
  templates: string[];
  returns: string[];
  analyzed: boolean;
}

interface Binding {
  kind: 'value' | 'function';
  init?: ts.Expression;
  fn?: FunctionInfo;
}

interface Scope {
  parent: Scope | null;
  bindings: Map<string, Binding>;
  env: Map<string, EvalValue>;
  fn: FunctionInfo | null;
}

function unwrap(node: ts.Expression): ts.Expression {
  let current: ts.Expression = node;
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

function paramMark(fnId: number, index: number): string {
  return `${PARAM_START}${fnId}:${index}${PARAM_END}`;
}

function normalizePattern(raw: string): string {
  const trailing = raw.endsWith('/');
  let normalized = path.posix.normalize(raw || '.');
  if (normalized.startsWith('./')) normalized = normalized.slice(2);
  if (!normalized) normalized = '.';
  if (trailing && !normalized.endsWith('/')) normalized += '/';
  return normalized;
}

function joinPatterns(parts: readonly string[]): string {
  const raw = parts.join('/');
  return normalizePattern(raw);
}

function classifyContentPath(pattern: string): { bucket?: string; all?: boolean; dynamic?: boolean } | null {
  let normalized = path.posix.normalize(pattern.replace(/\\/g, '/'));
  if (normalized.startsWith('../')) normalized = normalized.replace(/^(?:\.\.\/)+/, '');
  let rest: string | null = null;
  if (normalized.startsWith('public/content/')) rest = normalized.slice('public/content/'.length);
  else if (normalized === 'public/content') rest = '';
  else if (normalized.startsWith('/public/content/')) rest = normalized.slice('/public/content/'.length);
  else if (normalized.startsWith('content/')) rest = normalized.slice('content/'.length);
  else if (normalized === 'content') rest = '';
  else if (normalized.startsWith('/content/')) rest = normalized.slice('/content/'.length);
  if (rest === null) return null;
  if (rest.startsWith('maps/') || rest === 'maps' || rest.startsWith('maps.')) return { bucket: 'maps' };
  if (rest === '' || rest === '.') return { all: true };
  if (rest.startsWith(DYN) || rest.includes(`/${DYN}`)) return { dynamic: true };
  const fileMatch = /^([a-z0-9-]+)(?:\.json)?$/.exec(rest);
  if (fileMatch) return { bucket: fileMatch[1]! };
  return { dynamic: true };
}

function classifyContentDirectory(pattern: string | null): 'all' | 'maps' | null {
  if (!pattern) return null;
  let normalized = normalizePattern(pattern.replace(/\\/g, '/')).replace(/\/$/, '');
  while (normalized.startsWith('./')) normalized = normalized.slice(2);
  if (normalized === 'public/content') return 'all';
  if (normalized === 'public/content/maps' || normalized.startsWith('public/content/maps/')) return 'maps';
  if (normalized.startsWith('public/content/')) return 'all';
  return null;
}

function propertyName(node: ts.PropertyName | undefined): string | null {
  if (!node) return null;
  if (ts.isIdentifier(node) || ts.isStringLiteral(node) || ts.isNumericLiteral(node)) return node.text;
  return null;
}

function calleeName(callee: ts.Expression): string | null {
  const target = unwrap(callee);
  if (ts.isIdentifier(target)) return target.text;
  if (ts.isPropertyAccessExpression(target)) return target.name.text;
  return null;
}

function propertyObjectName(callee: ts.Expression): string | null {
  const target = unwrap(callee);
  if (!ts.isPropertyAccessExpression(target)) return null;
  const object = unwrap(target.expression);
  if (ts.isIdentifier(object)) return object.text;
  if (ts.isPropertyAccessExpression(object)) return object.name.text;
  return null;
}

class FileContentScanner {
  private readonly sourceFile: ts.SourceFile;
  private readonly fileRel: string;
  private readonly knownBuckets: ReadonlySet<string>;
  private readonly buckets = new Set<string>();
  private readonly importsByLocal = new Map<string, { target: string; importedName: string }>();
  private readonly importNamespaces = new Map<string, string>();
  private readonly pathFunctions = new Set<string>();
  private readonly pathNamespaces = new Set<string>(['path']);
  private readonly urlFunctions = new Set<string>(['fileURLToPath']);
  private nextFunctionId = 1;
  private rootScope: Scope | null = null;
  private evalDepth = 0;

  constructor(source: string, fileRel: string, knownBuckets: ReadonlySet<string>, context: ContentScanContext) {
    this.sourceFile = ts.createSourceFile(fileRel, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    this.fileRel = fileRel;
    this.knownBuckets = knownBuckets;
    const sourceNamedAliases = new Map<string, string[]>();
    const sourceNamespaces: string[] = [];
    for (const statement of this.sourceFile.statements) {
      if (!ts.isImportDeclaration(statement) || !ts.isStringLiteralLike(statement.moduleSpecifier)) continue;
      const clause = statement.importClause;
      if (!clause || clause.isTypeOnly) continue;
      if (clause.namedBindings && ts.isNamespaceImport(clause.namedBindings)) {
        sourceNamespaces.push(clause.namedBindings.name.text);
      }
      if (clause.namedBindings && ts.isNamedImports(clause.namedBindings)) {
        for (const element of clause.namedBindings.elements) {
          if (element.isTypeOnly) continue;
          const imported = (element.propertyName ?? element.name).text;
          const local = element.name.text;
          let locals = sourceNamedAliases.get(imported);
          if (!locals) {
            locals = [];
            sourceNamedAliases.set(imported, locals);
          }
          if (!locals.includes(local)) locals.push(local);
        }
      }
    }
    for (const imp of context.imports ?? []) {
      if (!imp.target) continue;
      if (imp.localNames) {
        for (const [local, imported] of Object.entries(imp.localNames)) {
          this.importsByLocal.set(local, { target: imp.target, importedName: imported });
        }
      } else {
        for (const name of imp.runtimeNames) {
          if (name === '*' || name === 'default') continue;
          const aliases = sourceNamedAliases.get(name);
          const locals = aliases && aliases.length > 0 ? aliases : [name];
          for (const local of locals) {
            this.importsByLocal.set(local, { target: imp.target, importedName: name });
          }
        }
      }
      if (imp.namespaces) {
        for (const namespace of imp.namespaces) {
          this.importNamespaces.set(namespace, imp.target);
        }
      } else if (imp.runtimeNames.includes('*')) {
        for (const namespace of sourceNamespaces) {
          this.importNamespaces.set(namespace, imp.target);
        }
      }
    }
    this.collectPathImports();
  }

  run(): Set<string> {
    const scope: Scope = { parent: null, bindings: new Map(), env: new Map(), fn: null };
    this.rootScope = scope;
    const statements = this.sourceFile.statements;
    this.prepareBindings(statements, scope);
    this.walkStatements(statements, scope);
    return this.buckets;
  }

  private collectPathImports(): void {
    for (const statement of this.sourceFile.statements) {
      if (!ts.isImportDeclaration(statement)) continue;
      if (!ts.isStringLiteral(statement.moduleSpecifier)) continue;
      const specifier = statement.moduleSpecifier.text;
      if (specifier !== 'node:path' && specifier !== 'path' && specifier !== 'node:url' && specifier !== 'url') continue;
      const clause = statement.importClause;
      if (!clause) continue;
      if (clause.name) {
        if (specifier.endsWith('path')) this.pathNamespaces.add(clause.name.text);
      }
      if (clause.namedBindings && ts.isNamespaceImport(clause.namedBindings)) {
        if (specifier.endsWith('path')) this.pathNamespaces.add(clause.namedBindings.name.text);
      }
      if (clause.namedBindings && ts.isNamedImports(clause.namedBindings)) {
        for (const element of clause.namedBindings.elements) {
          const local = element.name.text;
          const imported = (element.propertyName ?? element.name).text;
          if (specifier.endsWith('path') && PATH_MEMBER_NAMES.has(imported)) this.pathFunctions.add(local);
          if (specifier.endsWith('url') && imported === 'fileURLToPath') this.urlFunctions.add(local);
        }
      }
    }
  }

  private prepareBindings(statements: readonly ts.Statement[], scope: Scope): void {
    for (const statement of statements) {
      if (ts.isFunctionDeclaration(statement) && statement.name && statement.body) {
        const fn = this.createFunction(statement.name.text, statement, statement.body, scope);
        scope.bindings.set(statement.name.text, { kind: 'function', fn });
        continue;
      }
      if (!ts.isVariableStatement(statement)) continue;
      for (const declaration of statement.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name) || !declaration.initializer) continue;
        const init = declaration.initializer;
        if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) {
          const fn = this.createFunction(declaration.name.text, init, init.body, scope);
          scope.bindings.set(declaration.name.text, { kind: 'function', fn });
        } else {
          scope.bindings.set(declaration.name.text, { kind: 'value', init });
        }
      }
    }
  }

  private createFunction(
    name: string | null,
    node: ts.FunctionLikeDeclaration,
    body: ts.Block | ts.Expression,
    parentScope: Scope | null,
  ): FunctionInfo {
    const params: string[] = [];
    for (const parameter of node.parameters) {
      params.push(ts.isIdentifier(parameter.name) ? parameter.name.text : '');
    }
    return {
      id: this.nextFunctionId++,
      name,
      params,
      body,
      parentScope,
      defaults: node.parameters.map(parameter => parameter.initializer ?? null),
      templates: [],
      returns: [],
      analyzed: false,
    };
  }

  private walkStatements(statements: readonly ts.Statement[], scope: Scope): void {
    for (const statement of statements) this.walkStatement(statement, scope);
  }

  private walkStatement(statement: ts.Statement, scope: Scope): void {
    if (ts.isFunctionDeclaration(statement)) {
      if (statement.name) {
        const existing = scope.bindings.get(statement.name.text)?.fn;
        if (existing) this.analyzeFunction(existing);
      }
      return;
    }
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name) && declaration.initializer) {
          const init = declaration.initializer;
          const binding = scope.bindings.get(declaration.name.text);
          if (binding?.kind === 'function' && binding.fn) this.analyzeFunction(binding.fn);
          else if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) {
            const fn = this.createFunction(declaration.name.text, init, init.body, scope);
            scope.bindings.set(declaration.name.text, { kind: 'function', fn });
            this.analyzeFunction(fn);
          } else {
            const value = this.evalExpr(init, scope);
            scope.env.set(declaration.name.text, value);
          }
        } else if (declaration.initializer) {
          this.evalExpr(declaration.initializer, scope);
        }
      }
      return;
    }
    if (ts.isExpressionStatement(statement)) {
      this.evalExpr(statement.expression, scope);
      return;
    }
    if (ts.isReturnStatement(statement)) {
      if (statement.expression) {
        const value = this.evalExpr(statement.expression, scope);
        if (scope.fn && value.pattern !== null) scope.fn.returns.push(value.pattern);
      }
      return;
    }
    if (ts.isBlock(statement)) {
      const inner: Scope = { parent: scope, bindings: new Map(), env: new Map(), fn: scope.fn };
      this.prepareBindings(statement.statements, inner);
      this.walkStatements(statement.statements, inner);
      return;
    }
    if (ts.isIfStatement(statement)) {
      this.evalExpr(statement.expression, scope);
      this.walkStatement(statement.thenStatement, scope);
      if (statement.elseStatement) this.walkStatement(statement.elseStatement, scope);
      return;
    }
    if (ts.isForStatement(statement)) {
      if (statement.initializer) {
        if (ts.isVariableDeclarationList(statement.initializer)) {
          for (const decl of statement.initializer.declarations) if (decl.initializer) this.evalExpr(decl.initializer, scope);
        } else this.evalExpr(statement.initializer, scope);
      }
      if (statement.condition) this.evalExpr(statement.condition, scope);
      if (statement.incrementor) this.evalExpr(statement.incrementor, scope);
      this.walkStatement(statement.statement, scope);
      return;
    }
    if (ts.isForOfStatement(statement)) {
      const iterable = this.evalExpr(statement.expression, scope);
      const binding = ts.isVariableDeclarationList(statement.initializer) ? statement.initializer.declarations[0] : undefined;
      if (iterable.items && iterable.items.length > 0 && binding && ts.isIdentifier(binding.name)) {
        for (const item of iterable.items) {
          const inner: Scope = { parent: scope, bindings: new Map(), env: new Map(), fn: scope.fn };
          inner.env.set(binding.name.text, item);
          this.walkStatement(statement.statement, inner);
        }
        return;
      }
      const inner: Scope = { parent: scope, bindings: new Map(), env: new Map(), fn: scope.fn };
      if (binding && ts.isIdentifier(binding.name)) inner.env.set(binding.name.text, UNKNOWN);
      this.walkStatement(statement.statement, inner);
      return;
    }
    if (ts.isForInStatement(statement)) {
      this.evalExpr(statement.expression, scope);
      const inner: Scope = { parent: scope, bindings: new Map(), env: new Map(), fn: scope.fn };
      if (ts.isVariableDeclarationList(statement.initializer)) {
        for (const decl of statement.initializer.declarations) {
          if (ts.isIdentifier(decl.name)) inner.env.set(decl.name.text, UNKNOWN);
        }
      }
      this.walkStatement(statement.statement, inner);
      return;
    }
    if (ts.isWhileStatement(statement) || ts.isDoStatement(statement)) {
      this.evalExpr(statement.expression, scope);
      this.walkStatement(statement.statement, scope);
      return;
    }
    if (ts.isTryStatement(statement)) {
      this.walkStatement(statement.tryBlock, scope);
      if (statement.catchClause) this.walkStatement(statement.catchClause.block, scope);
      if (statement.finallyBlock) this.walkStatement(statement.finallyBlock, scope);
      return;
    }
    if (ts.isSwitchStatement(statement)) {
      this.evalExpr(statement.expression, scope);
      for (const clause of statement.caseBlock.clauses) this.walkStatements(clause.statements, scope);
      return;
    }
    if (ts.isLabeledStatement(statement)) {
      this.walkStatement(statement.statement, scope);
      return;
    }
    if (ts.isThrowStatement(statement)) {
      if (statement.expression) this.evalExpr(statement.expression, scope);
    }
  }

  private analyzeFunction(fn: FunctionInfo): void {
    if (fn.analyzed) return;
    fn.analyzed = true;
    const parent = fn.parentScope ?? this.rootScope!;
    const scope: Scope = { parent, bindings: new Map(), env: new Map(), fn };
    for (let index = 0; index < fn.params.length; index++) {
      const name = fn.params[index]!;
      if (!name) continue;
      const defaultNode = fn.defaults[index];
      const value = defaultNode ? this.evalExpr(defaultNode, parent) : { pattern: paramMark(fn.id, index) };
      scope.env.set(name, value);
    }
    if (ts.isBlock(fn.body)) {
      this.prepareBindings(fn.body.statements, scope);
      this.walkStatements(fn.body.statements, scope);
    } else {
      const value = this.evalExpr(fn.body, scope);
      if (value.pattern !== null) fn.returns.push(value.pattern);
    }
  }

  private analyzeAnonymousFunction(node: ts.ArrowFunction | ts.FunctionExpression, scope: Scope): void {
    const fn = this.createFunction(null, node, node.body, scope);
    const inner: Scope = { parent: scope, bindings: new Map(), env: new Map(), fn };
    // 回调参数没有稳定来源，按动态值处理，避免把未知内容路径误判成具体桶。
    for (const parameter of node.parameters) {
      if (ts.isIdentifier(parameter.name)) inner.env.set(parameter.name.text, { pattern: DYN });
    }
    if (ts.isBlock(node.body)) {
      this.prepareBindings(node.body.statements, inner);
      this.walkStatements(node.body.statements, inner);
    } else {
      this.evalExpr(node.body, inner);
    }
  }

  private lookupFunction(name: string, scope: Scope): FunctionInfo | null {
    for (let current: Scope | null = scope; current; current = current.parent) {
      const binding = current.bindings.get(name);
      if (binding?.kind === 'function' && binding.fn) return binding.fn;
    }
    return null;
  }

  private lookupValue(name: string, scope: Scope, visiting = new Set<string>()): EvalValue {
    for (let current: Scope | null = scope; current; current = current.parent) {
      if (current.env.has(name)) return current.env.get(name)!;
      const binding = current.bindings.get(name);
      if (binding?.kind === 'value' && binding.init) {
        if (visiting.has(name)) return UNKNOWN;
        visiting.add(name);
        const value = this.evalExpr(binding.init, current);
        visiting.delete(name);
        current.env.set(name, value);
        return value;
      }
    }
    return UNKNOWN;
  }

  private addBucket(bucket: string): void {
    if (bucket === 'maps' || this.knownBuckets.has(bucket)) this.buckets.add(bucket);
  }

  private addAllBuckets(): void {
    for (const bucket of this.knownBuckets) this.buckets.add(bucket);
  }

  private recordValue(value: EvalValue, scope: Scope): void {
    if (value.pattern === null) return;
    if (HAS_PARAM_RE.test(value.pattern)) {
      const fn = scope.fn;
      if (fn) {
        const existing = fn.templates.includes(value.pattern);
        if (!existing) fn.templates.push(value.pattern);
      }
      return;
    }
    const classified = classifyContentPath(value.pattern);
    if (!classified) return;
    if (classified.all) {
      this.addAllBuckets();
      return;
    }
    if (classified.bucket) {
      this.addBucket(classified.bucket);
      return;
    }
    if (classified.dynamic) {
      if (value.mapFile) this.addBucket('maps');
      else this.addAllBuckets();
    }
  }

  private substitute(pattern: string, fn: FunctionInfo, args: readonly EvalValue[]): EvalValue {
    let mapFile = false;
    const replaced = pattern.replace(PARAM_RE, (token) => {
      const match = /^\u0001(\d+):(\d+)\u0002$/.exec(token);
      if (!match || Number(match[1]) !== fn.id) return token;
      const arg = args[Number(match[2])];
      if (!arg) return DYN;
      if (arg.mapFile) mapFile = true;
      return arg.pattern ?? DYN;
    });
    return { pattern: replaced, mapFile };
  }

  private evalExpr(node: ts.Expression, scope: Scope): EvalValue {
    if (this.evalDepth > 120) return UNKNOWN;
    this.evalDepth++;
    try {
      return this.evalExprInner(node, scope);
    } finally {
      this.evalDepth--;
    }
  }

  private evalExprInner(node: ts.Expression, scope: Scope): EvalValue {
    const target = unwrap(node);
    if (ts.isStringLiteral(target) || ts.isNoSubstitutionTemplateLiteral(target)) {
      return { pattern: target.text };
    }
    if (ts.isNumericLiteral(target)) return { pattern: target.text };
    if (ts.isIdentifier(target)) return this.lookupValue(target.text, scope);
    if (ts.isTemplateExpression(target)) return this.evalTemplate(target, scope);
    if (ts.isBinaryExpression(target)) return this.evalBinary(target, scope);
    if (ts.isConditionalExpression(target)) {
      this.evalExpr(target.whenTrue, scope);
      this.evalExpr(target.whenFalse, scope);
      return UNKNOWN;
    }
    if (ts.isPropertyAccessExpression(target)) return this.evalPropertyAccess(target, scope);
    if (ts.isElementAccessExpression(target)) {
      this.evalExpr(target.expression, scope);
      this.evalExpr(target.argumentExpression, scope);
      return UNKNOWN;
    }
    if (ts.isCallExpression(target)) return this.evalCall(target, scope);
    if (ts.isNewExpression(target)) return this.evalNew(target, scope);
    if (ts.isAwaitExpression(target)) return this.evalExpr(target.expression, scope);
    if (ts.isPrefixUnaryExpression(target) || ts.isPostfixUnaryExpression(target)) {
      this.evalExpr(target.operand, scope);
      return UNKNOWN;
    }
    if (ts.isArrowFunction(target) || ts.isFunctionExpression(target)) {
      this.analyzeAnonymousFunction(target, scope);
      return UNKNOWN;
    }
    if (ts.isArrayLiteralExpression(target)) {
      const items: EvalValue[] = [];
      let allKnown = true;
      for (const element of target.elements) {
        if (ts.isSpreadElement(element)) {
          allKnown = false;
          this.evalExpr(element.expression, scope);
          continue;
        }
        const value = this.evalExpr(element, scope);
        if (value.pattern === null) allKnown = false;
        items.push(value);
      }
      return allKnown ? { pattern: null, items } : UNKNOWN;
    }
    if (ts.isObjectLiteralExpression(target)) {
      for (const property of target.properties) {
        if (ts.isPropertyAssignment(property)) this.evalExpr(property.initializer, scope);
        else if (ts.isSpreadAssignment(property)) this.evalExpr(property.expression, scope);
      }
      return UNKNOWN;
    }
    if (ts.isTaggedTemplateExpression(target)) {
      this.evalTemplate(target.template, scope);
      return UNKNOWN;
    }
    return UNKNOWN;
  }

  private evalTemplate(template: ts.TemplateExpression | ts.NoSubstitutionTemplateLiteral, scope: Scope): EvalValue {
    if (ts.isNoSubstitutionTemplateLiteral(template)) return { pattern: template.text };
    let pattern = template.head.text;
    let mapFile = false;
    for (const span of template.templateSpans) {
      const value = this.evalExpr(span.expression, scope);
      if (value.mapFile) mapFile = true;
      pattern += value.pattern ?? DYN;
      pattern += span.literal.text;
    }
    return { pattern, mapFile };
  }

  private evalBinary(node: ts.BinaryExpression, scope: Scope): EvalValue {
    const left = this.evalExpr(node.left, scope);
    const right = this.evalExpr(node.right, scope);
    const operator = node.operatorToken.kind;
    if (operator === ts.SyntaxKind.PlusToken) {
      if (left.pattern === null && right.pattern === null) return UNKNOWN;
      const pattern = (left.pattern ?? DYN) + (right.pattern ?? DYN);
      return { pattern, mapFile: Boolean(left.mapFile || right.mapFile) };
    }
    return UNKNOWN;
  }

  private evalPropertyAccess(node: ts.PropertyAccessExpression, scope: Scope): EvalValue {
    const meta = node.expression;
    if (ts.isMetaProperty(meta) && meta.name.text === 'meta' && node.name.text === 'url') {
      return { pattern: this.fileRel };
    }
    this.evalExpr(node.expression, scope);
    if (node.name.text === 'file') {
      return { pattern: `content/maps/${DYN}.json`, mapFile: true };
    }
    return UNKNOWN;
  }

  private evalNew(node: ts.NewExpression, scope: Scope): EvalValue {
    const callee = unwrap(node.expression);
    if (!ts.isIdentifier(callee) || callee.text !== 'URL') {
      for (const arg of node.arguments ?? []) this.evalExpr(arg, scope);
      return UNKNOWN;
    }
    const args = node.arguments ?? [];
    const argNode = args[0];
    const baseNode = args[1];
    const argValue = argNode ? this.evalExpr(argNode, scope) : UNKNOWN;
    const argPattern = argValue.pattern ?? DYN;
    if (!baseNode) return UNKNOWN;
    const basePattern = ts.isPropertyAccessExpression(baseNode) &&
      ts.isMetaProperty(baseNode.expression) && baseNode.name.text === 'url'
      ? `${path.posix.dirname(this.fileRel)}/`
      : this.evalExpr(baseNode, scope).pattern;
    if (!basePattern) return { pattern: argPattern, mapFile: argValue.mapFile };
    if (argPattern.startsWith('/')) return { pattern: argPattern, mapFile: argValue.mapFile };
    const baseDir = basePattern.endsWith('/') ? basePattern : `${path.posix.dirname(basePattern)}/`;
    const resolved = joinPatterns([baseDir, argPattern]);
    return { pattern: resolved, mapFile: argValue.mapFile };
  }

  private evalPathCall(name: string, args: readonly ts.Expression[], scope: Scope): EvalValue {
    const values = args.map(arg => this.evalExpr(arg, scope));
    const patterns = values.map(value => value.pattern ?? DYN);
    if (name === 'dirname') {
      return { pattern: patterns[0] ? path.posix.dirname(patterns[0]) : null };
    }
    if (name === 'basename') {
      return { pattern: patterns[0] ? path.posix.basename(patterns[0]) : null };
    }
    return { pattern: joinPatterns(patterns), mapFile: values.some(v => v.mapFile) };
  }

  private isPathCall(node: ts.CallExpression, scope: Scope): string | null {
    const callee = unwrap(node.expression);
    if (ts.isIdentifier(callee) && this.pathFunctions.has(callee.text) && !this.lookupFunction(callee.text, scope)) {
      return callee.text;
    }
    if (ts.isPropertyAccessExpression(callee)) {
      const object = unwrap(callee.expression);
      if (ts.isIdentifier(object) && this.pathNamespaces.has(object.text)) {
        const name = callee.name.text;
        if (PATH_MEMBER_NAMES.has(name)) return name;
      }
    }
    return null;
  }

  private evalCall(node: ts.CallExpression, scope: Scope): EvalValue {
    const rawCallee = unwrap(node.expression);
    const name = calleeName(rawCallee);
    if (name === 'URL') {
      return this.evalNew(node as unknown as ts.NewExpression, scope);
    }
    const pathCall = this.isPathCall(node, scope);
    if (pathCall) return this.evalPathCall(pathCall, node.arguments, scope);
    if (name && this.urlFunctions.has(name)) {
      const value = node.arguments[0] ? this.evalExpr(node.arguments[0], scope) : UNKNOWN;
      return value;
    }
    if (name && (name === 'readFileSync' || name === 'readFile' || name === 'fetch')) {
      const value = node.arguments[0] ? this.evalExpr(node.arguments[0], scope) : UNKNOWN;
      this.recordValue(value, scope);
      for (const arg of node.arguments.slice(1)) this.evalExpr(arg, scope);
      return value;
    }
    if (name && (name === 'readdirSync' || name === 'readdir')) {
      const value = node.arguments[0] ? this.evalExpr(node.arguments[0], scope) : UNKNOWN;
      const directory = classifyContentDirectory(value.pattern);
      if (directory === 'all') this.addAllBuckets();
      else if (directory === 'maps') this.addBucket('maps');
      for (const arg of node.arguments.slice(1)) this.evalExpr(arg, scope);
      return value;
    }
    if (ts.isPropertyAccessExpression(rawCallee) &&
      ts.isIdentifier(rawCallee.expression) && rawCallee.expression.text === 'JSON' && rawCallee.name.text === 'parse') {
      return node.arguments[0] ? this.evalExpr(node.arguments[0], scope) : UNKNOWN;
    }
    if (ts.isPropertyAccessExpression(rawCallee) && rawCallee.name.text === 'replace') {
      return this.evalReplace(node, scope);
    }
    if (ts.isIdentifier(rawCallee)) {
      const fn = this.lookupFunction(rawCallee.text, scope);
      if (fn) return this.evalLocalFunctionCall(fn, node, scope);
      const imported = this.importsByLocal.get(rawCallee.text);
      if (imported) {
        const scanned = this.evalImportedScanner(imported.target, imported.importedName, node, scope);
        if (scanned) return scanned;
      }
      if (imported?.importedName === 'loadContentCatalog'
        && imported.target === 'tests/support/combat-test-harness.ts') {
        const value = node.arguments[0] ? this.evalExpr(node.arguments[0], scope) : UNKNOWN;
        const name = value.pattern?.replace(/\.json$/, '');
        if (name && this.knownBuckets.has(name)) this.addBucket(name);
        return UNKNOWN;
      }
    }
    if (ts.isPropertyAccessExpression(rawCallee)) {
      const object = unwrap(rawCallee.expression);
      if (ts.isIdentifier(object)) {
        const namespaceTarget = this.importNamespaces.get(object.text);
        if (namespaceTarget) {
          const scanned = this.evalImportedScanner(namespaceTarget, rawCallee.name.text, node, scope);
          if (scanned) return scanned;
        }
      }
      const objectName = propertyObjectName(rawCallee);
      if (objectName === 'JSON' && rawCallee.name.text === 'stringify') {
        for (const arg of node.arguments) this.evalExpr(arg, scope);
        return UNKNOWN;
      }
    }
    if (!ts.isIdentifier(rawCallee)) this.evalExpr(rawCallee, scope);
    for (const arg of node.arguments) this.evalExpr(arg, scope);
    return UNKNOWN;
  }

  private evalReplace(node: ts.CallExpression, scope: Scope): EvalValue {
    const callee = unwrap(node.expression) as ts.PropertyAccessExpression;
    const object = this.evalExpr(callee.expression, scope);
    if (object.pattern === null) return UNKNOWN;
    const first = node.arguments[0];
    const second = node.arguments[1];
    if (!first || !second) return UNKNOWN;
    const replacement = ts.isStringLiteral(second) ? second.text : null;
    if (replacement === null) return UNKNOWN;
    let pattern = object.pattern;
    if (ts.isStringLiteral(first) || ts.isNoSubstitutionTemplateLiteral(first)) {
      if (first.text === 'content/' && pattern.startsWith('content/')) pattern = pattern.slice('content/'.length);
      else if (first.text === '.json' && pattern.endsWith('.json')) pattern = pattern.slice(0, -'.json'.length);
      else return UNKNOWN;
    } else if (ts.isRegularExpressionLiteral(first)) {
      const literal = first.text;
      if (literal.includes('^content\\/') && replacement === '' && pattern.startsWith('content/')) {
        pattern = pattern.slice('content/'.length);
      } else if (literal.includes('\\.json$') && replacement === '' && pattern.endsWith('.json')) {
        pattern = pattern.slice(0, -'.json'.length);
      } else {
        return UNKNOWN;
      }
    } else {
      return UNKNOWN;
    }
    return { pattern, mapFile: object.mapFile };
  }

  private evalLocalFunctionCall(fn: FunctionInfo, node: ts.CallExpression, scope: Scope): EvalValue {
    const args = node.arguments.map(arg => this.evalExpr(arg, scope));
    this.analyzeFunction(fn);
    for (const template of fn.templates) {
      this.recordValue(this.substitute(template, fn, args), scope);
    }
    const returns = fn.returns.map(pattern => this.substitute(pattern, fn, args));
    if (returns.length === 0) return UNKNOWN;
    if (fn.templates.length === 0) {
      for (const value of returns) this.recordValue(value, scope);
    }
    const first = returns[0]!;
    if (returns.every(value => value.pattern === first.pattern)) return first;
    return UNKNOWN;
  }

  private evalImportedScanner(
    target: string,
    importedName: string,
    node: ts.CallExpression,
    scope: Scope,
  ): EvalValue | null {
    const spec = CONTENT_DIRECTORY_SCANNERS[target]?.[importedName];
    if (!spec) return null;
    const args = node.arguments;
    for (let index = 0; index < args.length; index++) {
      if (index === spec.index) continue;
      this.evalExpr(args[index]!, scope);
    }
    let directoryPattern: string | null = null;
    if (spec.kind === 'content-dir') {
      const arg = args[spec.index];
      directoryPattern = arg ? this.evalExpr(arg, scope).pattern : null;
    } else if (spec.kind === 'root-with-content') {
      const arg = args[spec.index];
      const root = arg ? this.evalExpr(arg, scope).pattern : null;
      if (root) directoryPattern = joinPatterns([root, 'public/content']);
    } else {
      const arg = args[spec.index];
      if (arg && ts.isObjectLiteralExpression(arg)) {
        for (const property of arg.properties) {
          if (!ts.isPropertyAssignment(property)) continue;
          const value = this.evalExpr(property.initializer, scope);
          if (propertyName(property.name) === spec.key) directoryPattern = value.pattern;
        }
      } else if (arg) {
        directoryPattern = this.evalExpr(arg, scope).pattern;
      }
    }
    const directory = classifyContentDirectory(directoryPattern);
    if (directory === 'all') this.addAllBuckets();
    else if (directory === 'maps') this.addBucket('maps');
    return UNKNOWN;
  }
}

export function extractDirectContentBuckets(
  source: string,
  knownBuckets: ReadonlySet<string>,
  fileRel = 'unknown.ts',
  context: ContentScanContext = {},
): Set<string> {
  return new FileContentScanner(source, fileRel, knownBuckets, context).run();
}