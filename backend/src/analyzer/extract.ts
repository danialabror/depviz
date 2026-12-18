import { parse, type ParserPlugin } from '@babel/parser';
import _traverse, { type NodePath, type Scope } from '@babel/traverse';
import * as t from '@babel/types';
import type { ModuleEdgeKind, SymbolKind, SymbolNode } from './types.js';

// @babel/traverse ships CommonJS; unwrap the default export under ESM.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const traverse = ((_traverse as any).default ?? _traverse) as typeof _traverse.default;

/** Where a name points to, seen from inside one file. */
export type Target =
  | { type: 'local'; name: string }
  | { type: 'import'; specifier: string; imported: string };

export interface CallSite {
  from: string;
  line: number;
  kind: 'call' | 'new' | 'jsx' | 'ref';
  target: Target;
  member?: string;
}

export interface ImportRecord {
  specifier: string;
  line: number;
  kind: ModuleEdgeKind;
  typeOnly: boolean;
  names: string[];
}

export type ExportEntry = { type: 'local'; name: string } | { type: 'import'; specifier: string; imported: string };

export interface FileFacts {
  module: string;
  symbols: SymbolNode[];
  imports: ImportRecord[];
  exports: Map<string, ExportEntry>;
  starExports: string[];
  calls: CallSite[];
  /** class symbol id -> what it extends */
  superClasses: Map<string, Target>;
  errors: string[];
}

const ASSET_RE = /\.(css|scss|sass|less|styl|svg|png|jpe?g|gif|webp|avif|ico|bmp|json|md|mdx|html|txt|woff2?|ttf|eot|mp4|webm|mp3|wav|wasm|graphql|gql|ya?ml)(\?.*)?$/i;

function parserPlugins(file: string): ParserPlugin[] {
  if (/\.(ts|mts|cts)$/.test(file)) return ['typescript', 'decorators-legacy'];
  if (file.endsWith('.tsx')) return ['typescript', 'jsx', 'decorators-legacy'];
  return ['jsx', 'decorators-legacy'];
}

/**
 * Parses one file with Babel Parser and extracts:
 *  - declarations (functions, classes, methods, arrow functions) = graph nodes
 *  - import/export statements = module edges and the export table
 *  - call sites with the syntactic target of each callee (resolved later, globally)
 */
function extractFactsUnsafe(module: string, source: string): FileFacts {
  const facts: FileFacts = {
    module,
    symbols: [],
    imports: [],
    exports: new Map(),
    starExports: [],
    calls: [],
    superClasses: new Map(),
    errors: [],
  };

  let ast: t.File;
  try {
    ast = parse(source, {
      sourceType: 'unambiguous',
      plugins: parserPlugins(module),
      errorRecovery: true,
      allowReturnOutsideFunction: true,
      allowImportExportEverywhere: true,
      allowAwaitOutsideFunction: true,
      allowUndeclaredExports: true,
    });
  } catch (err) {
    facts.errors.push((err as Error).message);
    return facts;
  }
  for (const e of (ast as unknown as { errors?: { message: string }[] }).errors ?? []) facts.errors.push(e.message);

  const symbolIds = new Set<string>();
  /** AST node of a symbol's body -> symbol id (for attributing calls). */
  const ownerOf = new Map<t.Node, string>();
  /** program-level local names that come from import / require */
  const localImports = new Map<string, { specifier: string; imported: string }>();
  /** program-level declared names (functions, classes, objects with methods, variables) */
  const localDecls = new Set<string>();
  /** class name -> field name -> class name of the field's value (from `new X()` or type annotations) */
  const fieldTypes = new Map<string, Map<string, string>>();

  const addSymbol = (name: string, qualifiedName: string, kind: SymbolKind, node: t.Node, exported: boolean, parent?: string) => {
    const id = `${module}#${qualifiedName}`;
    if (symbolIds.has(id)) return id;
    symbolIds.add(id);
    facts.symbols.push({
      id,
      name,
      qualifiedName,
      kind,
      module,
      startLine: node.loc?.start.line ?? 0,
      endLine: node.loc?.end.line ?? 0,
      exported,
      parent,
    });
    ownerOf.set(node, id);
    return id;
  };

  const addImport = (specifier: string, line: number, kind: ModuleEdgeKind, typeOnly: boolean, names: string[]) => {
    if (ASSET_RE.test(specifier)) return;
    facts.imports.push({ specifier, line, kind, typeOnly, names });
  };

  const isFunctionLike = (n: t.Node | null | undefined): n is t.ArrowFunctionExpression | t.FunctionExpression =>
    !!n && (t.isArrowFunctionExpression(n) || t.isFunctionExpression(n));

  /** `memo(() => ...)`, `forwardRef(function X() {...})`, `withAuth(Component)` style wrappers. */
  const unwrapFunction = (n: t.Node | null | undefined): t.ArrowFunctionExpression | t.FunctionExpression | null => {
    let cur = n;
    for (let depth = 0; cur && depth < 3; depth++) {
      if (t.isTSAsExpression(cur) || t.isTSSatisfiesExpression(cur) || t.isParenthesizedExpression(cur)) cur = cur.expression;
      if (isFunctionLike(cur)) return cur;
      if (t.isCallExpression(cur)) {
        const fnArg = cur.arguments.find((a) => isFunctionLike(a));
        if (fnArg) return fnArg as t.ArrowFunctionExpression | t.FunctionExpression;
        return null;
      }
      return null;
    }
    return null;
  };

  const registerClass = (name: string, cls: t.ClassDeclaration | t.ClassExpression, exported: boolean) => {
    const classId = addSymbol(name, name, 'class', cls, exported);
    if (cls.superClass) {
      if (t.isIdentifier(cls.superClass)) facts.superClasses.set(classId, { type: 'local', name: cls.superClass.name });
      else if (t.isMemberExpression(cls.superClass) && t.isIdentifier(cls.superClass.object) && t.isIdentifier(cls.superClass.property)) {
        // React.Component etc. – external, nothing to resolve
      }
    }
    const fields = new Map<string, string>();
    fieldTypes.set(name, fields);
    for (const member of cls.body.body) {
      if ((t.isClassMethod(member) || t.isClassPrivateMethod(member)) && member.key) {
        const key = memberKeyName(member.key);
        if (!key) continue;
        addSymbol(key, `${name}.${key}`, 'method', member, exported, classId);
        if (t.isClassMethod(member) && member.kind === 'constructor') {
          for (const param of member.params) {
            // TS parameter properties: constructor(private repo: UserRepository)
            if (t.isTSParameterProperty(param) && t.isIdentifier(param.parameter)) {
              const typeName = typeNameOf(param.parameter.typeAnnotation);
              if (typeName) fields.set(param.parameter.name, typeName);
            }
          }
        }
      } else if ((t.isClassProperty(member) || t.isClassPrivateProperty(member)) && member.key) {
        const key = memberKeyName(member.key);
        if (!key) continue;
        const fn = unwrapFunction(member.value);
        if (fn) addSymbol(key, `${name}.${key}`, 'method', fn, exported, classId);
        else if (member.value && t.isNewExpression(member.value) && t.isIdentifier(member.value.callee)) fields.set(key, member.value.callee.name);
        else {
          const typeName = typeNameOf((member as t.ClassProperty).typeAnnotation);
          if (typeName) fields.set(key, typeName);
        }
      }
    }
  };

  const registerObjectMethods = (name: string, obj: t.ObjectExpression, exported: boolean) => {
    for (const prop of obj.properties) {
      if (t.isObjectMethod(prop)) {
        const key = memberKeyName(prop.key);
        if (key) addSymbol(key, `${name}.${key}`, 'method', prop, exported);
      } else if (t.isObjectProperty(prop)) {
        const key = memberKeyName(prop.key);
        const fn = unwrapFunction(prop.value as t.Node);
        if (key && fn) addSymbol(key, `${name}.${key}`, 'method', fn, exported);
      }
    }
  };

  const registerDeclaration = (decl: t.Node, exported: boolean) => {
    if (t.isFunctionDeclaration(decl) || t.isTSDeclareFunction(decl)) {
      if (decl.id && t.isFunctionDeclaration(decl)) {
        localDecls.add(decl.id.name);
        addSymbol(decl.id.name, decl.id.name, 'function', decl, exported);
        if (exported) facts.exports.set(decl.id.name, { type: 'local', name: decl.id.name });
      }
    } else if (t.isClassDeclaration(decl) && decl.id) {
      localDecls.add(decl.id.name);
      registerClass(decl.id.name, decl, exported);
      if (exported) facts.exports.set(decl.id.name, { type: 'local', name: decl.id.name });
    } else if (t.isVariableDeclaration(decl)) {
      for (const d of decl.declarations) {
        if (t.isIdentifier(d.id)) {
          const name = d.id.name;
          localDecls.add(name);
          if (exported) facts.exports.set(name, { type: 'local', name });
          const req = requireCall(d.init);
          if (req) {
            localImports.set(name, { specifier: req, imported: '*' });
            continue;
          }
          const lazySpec = lazyImportSpecifier(d.init);
          if (lazySpec) {
            // const Page = lazy(() => import('./Page')) -> Page is the default export of ./Page
            localImports.set(name, { specifier: lazySpec, imported: 'default' });
            continue;
          }
          const fn = unwrapFunction(d.init);
          if (fn) addSymbol(name, name, t.isArrowFunctionExpression(fn) ? 'arrow' : 'function', fn, exported);
          else if (t.isClassExpression(d.init)) registerClass(name, d.init, exported);
          else if (t.isObjectExpression(d.init)) registerObjectMethods(name, d.init, exported);
        } else if (t.isObjectPattern(d.id)) {
          const req = requireCall(d.init);
          for (const p of d.id.properties) {
            if (t.isObjectProperty(p) && t.isIdentifier(p.value)) {
              const importedName = memberKeyName(p.key) ?? p.value.name;
              if (req) localImports.set(p.value.name, { specifier: req, imported: importedName });
              else localDecls.add(p.value.name);
              if (exported) facts.exports.set(p.value.name, { type: 'local', name: p.value.name });
            }
          }
        }
      }
    }
  };

  // ---------- Pass A: top-level statements (declarations, imports, exports) ----------
  for (const stmt of ast.program.body) {
    const line = stmt.loc?.start.line ?? 0;
    if (t.isImportDeclaration(stmt)) {
      const specifier = stmt.source.value;
      const names: string[] = [];
      const stmtTypeOnly = stmt.importKind === 'type' || stmt.importKind === 'typeof';
      let allTypeOnly = stmtTypeOnly && stmt.specifiers.length > 0;
      if (!stmtTypeOnly && stmt.specifiers.length > 0) {
        allTypeOnly = stmt.specifiers.every((s) => t.isImportSpecifier(s) && (s.importKind === 'type' || s.importKind === 'typeof'));
      }
      for (const s of stmt.specifiers) {
        const imported = t.isImportDefaultSpecifier(s)
          ? 'default'
          : t.isImportNamespaceSpecifier(s)
            ? '*'
            : t.isIdentifier(s.imported)
              ? s.imported.name
              : s.imported.value;
        names.push(imported);
        localImports.set(s.local.name, { specifier, imported });
      }
      addImport(specifier, line, 'import', allTypeOnly, names);
    } else if (t.isExportNamedDeclaration(stmt)) {
      const typeOnly = stmt.exportKind === 'type';
      if (stmt.source) {
        const specifier = stmt.source.value;
        const names: string[] = [];
        for (const s of stmt.specifiers) {
          const exportedName = t.isIdentifier(s.exported) ? s.exported.name : s.exported.value;
          if (t.isExportSpecifier(s)) {
            const local = s.local.name;
            names.push(local);
            facts.exports.set(exportedName, { type: 'import', specifier, imported: local });
          } else if (t.isExportNamespaceSpecifier(s)) {
            names.push('*');
            facts.exports.set(exportedName, { type: 'import', specifier, imported: '*' });
          }
        }
        addImport(specifier, line, 'reexport', typeOnly, names);
      } else if (stmt.declaration) {
        registerDeclaration(stmt.declaration, true);
      } else {
        // export { a, b as c } — resolved after all locals are known
        for (const s of stmt.specifiers) {
          if (t.isExportSpecifier(s)) {
            const exportedName = t.isIdentifier(s.exported) ? s.exported.name : s.exported.value;
            facts.exports.set(exportedName, { type: 'local', name: s.local.name });
          }
        }
      }
    } else if (t.isExportAllDeclaration(stmt)) {
      facts.starExports.push(stmt.source.value);
      addImport(stmt.source.value, line, 'reexport', stmt.exportKind === 'type', ['*']);
    } else if (t.isExportDefaultDeclaration(stmt)) {
      const d = stmt.declaration;
      if ((t.isFunctionDeclaration(d) || t.isClassDeclaration(d)) && d.id) {
        registerDeclaration(d, true);
        facts.exports.set('default', { type: 'local', name: d.id.name });
      } else if (t.isFunctionDeclaration(d)) {
        addSymbol('default', 'default', 'function', d, true);
        facts.exports.set('default', { type: 'local', name: 'default' });
      } else if (t.isClassDeclaration(d)) {
        registerClass('default', d, true);
        facts.exports.set('default', { type: 'local', name: 'default' });
      } else if (t.isIdentifier(d)) {
        facts.exports.set('default', { type: 'local', name: d.name });
      } else if (isFunctionLike(d)) {
        addSymbol('default', 'default', t.isArrowFunctionExpression(d) ? 'arrow' : 'function', d, true);
        facts.exports.set('default', { type: 'local', name: 'default' });
      } else if (t.isCallExpression(d)) {
        // export default memo(Component) / connect(...)(Component)
        const idArg = d.arguments.find((a) => t.isIdentifier(a)) as t.Identifier | undefined;
        if (idArg) facts.exports.set('default', { type: 'local', name: idArg.name });
        else {
          const fn = unwrapFunction(d);
          if (fn) {
            addSymbol('default', 'default', t.isArrowFunctionExpression(fn) ? 'arrow' : 'function', fn, true);
            facts.exports.set('default', { type: 'local', name: 'default' });
          }
        }
      } else if (t.isObjectExpression(d)) {
        registerObjectMethods('default', d, true);
        facts.exports.set('default', { type: 'local', name: 'default' });
      }
    } else if (t.isExpressionStatement(stmt) && t.isAssignmentExpression(stmt.expression)) {
      registerCommonJsExport(stmt.expression);
    } else {
      registerDeclaration(stmt, false);
    }
  }

  function registerCommonJsExport(assign: t.AssignmentExpression) {
    const left = assign.left;
    const right = assign.right;
    // module.exports = X
    if (isMemberChain(left, ['module', 'exports'])) {
      if (t.isIdentifier(right)) facts.exports.set('default', { type: 'local', name: right.name });
      else if (t.isObjectExpression(right)) {
        for (const p of right.properties) {
          if (t.isObjectProperty(p) && t.isIdentifier(p.value)) {
            const key = memberKeyName(p.key);
            if (key) facts.exports.set(key, { type: 'local', name: p.value.name });
          } else if (t.isObjectMethod(p)) {
            const key = memberKeyName(p.key);
            if (key) {
              addSymbol(key, key, 'function', p, true);
              facts.exports.set(key, { type: 'local', name: key });
            }
          } else if (t.isObjectProperty(p)) {
            const key = memberKeyName(p.key);
            const fn = unwrapFunction(p.value as t.Node);
            if (key && fn) {
              addSymbol(key, key, t.isArrowFunctionExpression(fn) ? 'arrow' : 'function', fn, true);
              facts.exports.set(key, { type: 'local', name: key });
            }
          }
        }
      } else {
        const fn = unwrapFunction(right);
        if (fn) {
          addSymbol('default', 'default', t.isArrowFunctionExpression(fn) ? 'arrow' : 'function', fn, true);
          facts.exports.set('default', { type: 'local', name: 'default' });
        } else if (t.isClassExpression(right)) {
          registerClass(right.id?.name ?? 'default', right, true);
          facts.exports.set('default', { type: 'local', name: right.id?.name ?? 'default' });
        }
      }
      return;
    }
    // exports.foo = ... / module.exports.foo = ...
    if (t.isMemberExpression(left) && !left.computed && t.isIdentifier(left.property)) {
      const obj = left.object;
      if ((t.isIdentifier(obj) && obj.name === 'exports') || isMemberChain(obj, ['module', 'exports'])) {
        const key = left.property.name;
        const fn = unwrapFunction(right);
        if (fn) {
          addSymbol(key, key, t.isArrowFunctionExpression(fn) ? 'arrow' : 'function', fn, true);
          facts.exports.set(key, { type: 'local', name: key });
        } else if (t.isIdentifier(right)) {
          facts.exports.set(key, { type: 'local', name: right.name });
        }
      }
    }
  }

  // Exported names that point at an imported binding become re-exports.
  for (const [name, entry] of facts.exports) {
    if (entry.type === 'local' && !localDecls.has(entry.name) && localImports.has(entry.name)) {
      const imp = localImports.get(entry.name)!;
      facts.exports.set(name, { type: 'import', specifier: imp.specifier, imported: imp.imported });
    }
  }
  // `class A extends Base` where Base was imported.
  for (const [classId, sup] of facts.superClasses) {
    if (sup.type !== 'local') continue;
    const imp = localImports.get(sup.name);
    if (imp) facts.superClasses.set(classId, { type: 'import', specifier: imp.specifier, imported: imp.imported });
    else if (!localDecls.has(sup.name)) facts.superClasses.delete(classId);
  }
  // Mark symbols exported through `export { x }` lists.
  const exportedLocals = new Set([...facts.exports.values()].filter((e) => e.type === 'local').map((e) => (e as { name: string }).name));
  for (const s of facts.symbols) {
    const owner = s.qualifiedName.split('.')[0];
    if (exportedLocals.has(owner)) s.exported = true;
  }

  // ---------- Pass B: walk the whole tree for calls, dynamic imports and require() ----------
  const programScopeRef: { scope: Scope | null } = { scope: null };

  /** Find the symbol whose body contains `path`. */
  const enclosingSymbol = (path: NodePath): string | null => {
    let p: NodePath | null = path.parentPath;
    while (p) {
      const id = ownerOf.get(p.node);
      if (id) return id;
      p = p.parentPath;
    }
    return null;
  };

  const enclosingClassName = (path: NodePath): string | null => {
    let p: NodePath | null = path.parentPath;
    while (p) {
      if ((t.isClassDeclaration(p.node) || t.isClassExpression(p.node))) {
        if (p.node.id) return p.node.id.name;
        const parent = p.parentPath?.node;
        if (parent && t.isVariableDeclarator(parent) && t.isIdentifier(parent.id)) return parent.id.name;
        if (parent && t.isExportDefaultDeclaration(parent)) return 'default';
        return null;
      }
      p = p.parentPath;
    }
    return null;
  };

  /** Resolve a name in a given scope to a file-level target, if it refers to something module-level. */
  const targetForName = (name: string, scope: Scope): Target | null => {
    const binding = scope.getBinding(name);
    if (!binding) return null; // global (console, window, ...)
    if (binding.scope !== programScopeRef.scope) {
      // const helper = require('./helper') / const mod = await import('./mod') inside a function
      const node = binding.path.node;
      if (t.isVariableDeclarator(node)) {
        let init = node.init;
        if (init && t.isAwaitExpression(init)) init = init.argument;
        const spec = requireCall(init) ?? dynamicImportCall(init);
        if (spec) {
          if (t.isIdentifier(node.id)) return { type: 'import', specifier: spec, imported: '*' };
          if (t.isObjectPattern(node.id)) {
            for (const p of node.id.properties) {
              if (t.isObjectProperty(p) && t.isIdentifier(p.value, { name })) return { type: 'import', specifier: spec, imported: memberKeyName(p.key) ?? name };
            }
          }
        }
      }
      return null; // parameter / ordinary local variable
    }
    const imp = localImports.get(name);
    if (imp) return { type: 'import', specifier: imp.specifier, imported: imp.imported };
    if (localDecls.has(name)) return { type: 'local', name };
    return null;
  };

  /** Class name of a local variable/parameter, from `new X()` or a `: X` annotation. */
  const instanceClassOf = (name: string, scope: Scope): string | null => {
    const binding = scope.getBinding(name);
    if (!binding) return null;
    const node = binding.path.node;
    if (t.isVariableDeclarator(node)) {
      let init = node.init;
      if (init && t.isAwaitExpression(init)) init = init.argument;
      if (init && t.isNewExpression(init) && t.isIdentifier(init.callee)) return init.callee.name;
      if (t.isIdentifier(node.id)) return typeNameOf(node.id.typeAnnotation);
    }
    if (t.isIdentifier(node)) return typeNameOf(node.typeAnnotation); // function parameter
    if (t.isAssignmentPattern(node) && t.isIdentifier(node.left)) return typeNameOf(node.left.typeAnnotation);
    if (t.isTSParameterProperty(node) && t.isIdentifier(node.parameter)) return typeNameOf(node.parameter.typeAnnotation);
    return null;
  };

  const recordCall = (path: NodePath, callee: t.Node, kind: CallSite['kind']) => {
    const from = enclosingSymbol(path);
    if (!from) return; // top-level side-effect code is not part of the call graph
    const line = path.node.loc?.start.line ?? 0;
    const scope = path.scope;

    if (t.isIdentifier(callee) || t.isJSXIdentifier(callee)) {
      if (t.isJSXIdentifier(callee) && /^[a-z]/.test(callee.name)) return; // <div>
      const target = targetForName(callee.name, scope);
      if (target) facts.calls.push({ from, line, kind, target });
      return;
    }

    const isMember = t.isMemberExpression(callee) || t.isOptionalMemberExpression(callee) || t.isJSXMemberExpression(callee);
    if (!isMember) return;
    const obj = (callee as t.MemberExpression).object as t.Node;
    const prop = (callee as t.MemberExpression).property as t.Node;
    if ((callee as t.MemberExpression).computed) return;
    const member = t.isIdentifier(prop) || t.isJSXIdentifier(prop) ? prop.name : t.isPrivateName(prop) ? `#${prop.id.name}` : null;
    if (!member) return;

    // exports.helper() / exports.helper used as a value (CommonJS self-reference)
    if (t.isIdentifier(obj, { name: 'exports' }) && !scope.getBinding('exports')) {
      facts.calls.push({ from, line, kind, target: { type: 'local', name: member } });
      return;
    }
    // ns.sub.fn() where ns is a namespace import (export * as sub)
    if (t.isMemberExpression(obj) && !obj.computed && t.isIdentifier(obj.object) && t.isIdentifier(obj.property)) {
      const base = targetForName(obj.object.name, scope);
      if (base?.type === 'import' && base.imported === '*') {
        facts.calls.push({ from, line, kind, target: base, member: `${obj.property.name}.${member}` });
        return;
      }
    }
    if (t.isThisExpression(obj)) {
      const cls = enclosingClassName(path);
      if (cls) facts.calls.push({ from, line, kind, target: { type: 'local', name: cls }, member });
      return;
    }
    if (t.isSuper(obj)) {
      const cls = enclosingClassName(path);
      const classId = cls ? `${module}#${cls}` : null;
      const sup = classId ? facts.superClasses.get(classId) : null;
      if (sup) facts.calls.push({ from, line, kind, target: sup, member });
      return;
    }
    if (t.isIdentifier(obj) || t.isJSXIdentifier(obj)) {
      // `const repo = new ProductRepository(); repo.find()` (any scope) – instance of a known class
      const cls = instanceClassOf(obj.name, scope);
      if (cls) {
        const target = targetForName(cls, scope);
        if (target) {
          facts.calls.push({ from, line, kind, target, member });
          return;
        }
      }
      // `UserService.create()`, `api.get()`, `ns.helper()` – class, object or namespace import
      const direct = targetForName(obj.name, scope);
      if (direct) facts.calls.push({ from, line, kind, target: direct, member });
      return;
    }
    // this.repo.find()
    if (t.isMemberExpression(obj) && t.isThisExpression(obj.object) && t.isIdentifier(obj.property) && !obj.computed) {
      const cls = enclosingClassName(path);
      const fieldCls = cls ? fieldTypes.get(cls)?.get(obj.property.name) : undefined;
      if (fieldCls) {
        const target = targetForName(fieldCls, scope);
        if (target) facts.calls.push({ from, line, kind, target, member });
      }
    }
  };

  traverse(ast, {
    Program(path) {
      programScopeRef.scope = path.scope;
    },
    // this.repo = new Repo() inside constructors / methods
    AssignmentExpression(path) {
      const { left, right } = path.node;
      if (t.isMemberExpression(left) && t.isThisExpression(left.object) && t.isIdentifier(left.property) && t.isNewExpression(right) && t.isIdentifier(right.callee)) {
        const cls = enclosingClassName(path);
        if (cls) {
          if (!fieldTypes.has(cls)) fieldTypes.set(cls, new Map());
          fieldTypes.get(cls)!.set(left.property.name, right.callee.name);
        }
      }
    },
    CallExpression(path) {
      const { callee, arguments: args } = path.node;
      // require('x') not bound at the top level, e.g. inside a function
      if (t.isIdentifier(callee, { name: 'require' }) && !path.scope.getBinding('require')) {
        const first = args[0];
        if (t.isStringLiteral(first)) {
          const isTopLevelDecl = path.parentPath.isVariableDeclarator() && path.parentPath.parentPath?.parentPath?.isProgram();
          addImport(first.value, path.node.loc?.start.line ?? 0, 'require', false, isTopLevelDecl ? ['*'] : ['*']);
        }
        return;
      }
      if (t.isImport(callee)) {
        const first = args[0];
        if (t.isStringLiteral(first)) addImport(first.value, path.node.loc?.start.line ?? 0, 'dynamic', false, ['*']);
        else if (t.isTemplateLiteral(first) && first.expressions.length === 0) addImport(first.quasis[0].value.cooked ?? '', path.node.loc?.start.line ?? 0, 'dynamic', false, ['*']);
        return;
      }
      recordCall(path, callee, 'call');
    },
    OptionalCallExpression(path) {
      recordCall(path, path.node.callee, 'call');
    },
    NewExpression(path) {
      recordCall(path, path.node.callee, 'new');
    },
    JSXOpeningElement(path) {
      recordCall(path, path.node.name, 'jsx');
    },
    MemberExpression(path) {
      const { object, property, computed } = path.node;
      if (computed || !t.isIdentifier(object, { name: 'exports' }) || !t.isIdentifier(property)) return;
      const parent = path.parentPath.node;
      if (t.isAssignmentExpression(parent) && parent.left === path.node) return;
      if ((t.isCallExpression(parent) || t.isOptionalCallExpression(parent)) && parent.callee === path.node) return;
      recordCall(path, path.node, 'ref');
    },
    // A module-level function/class used as a value: callbacks, event handlers, `extends Base`, `instanceof X`.
    Identifier(path) {
      const parent = path.parentPath;
      if (!parent) return;
      const pn = parent.node;
      if ((t.isCallExpression(pn) || t.isNewExpression(pn) || t.isOptionalCallExpression(pn)) && pn.callee === path.node) return;
      if ((t.isMemberExpression(pn) || t.isOptionalMemberExpression(pn)) && pn.object === path.node) return;
      if (t.isTSTypeReference(pn) || t.isTSQualifiedName(pn) || t.isTSExpressionWithTypeArguments(pn) || t.isTSTypeQuery(pn)) return;
      if (t.isExportSpecifier(pn) || t.isExportDefaultDeclaration(pn)) return;
      if (!path.isReferencedIdentifier()) return;
      const name = path.node.name;
      if (!localDecls.has(name) && !localImports.has(name)) return;
      recordCall(path, path.node, 'ref');
    },
  });

  // Babel keeps a NodePath cache per AST; drop it so large projects don't build up GC pressure.
  (traverse as unknown as { cache?: { clear(): void } }).cache?.clear();
  return facts;
}

function memberKeyName(key: t.Node): string | null {
  if (t.isIdentifier(key)) return key.name;
  if (t.isStringLiteral(key)) return key.value;
  if (t.isPrivateName(key)) return `#${key.id.name}`;
  return null;
}

function typeNameOf(annotation: t.Node | null | undefined): string | null {
  if (!annotation) return null;
  let node: t.Node = annotation;
  if (t.isTSTypeAnnotation(node)) node = node.typeAnnotation;
  if (t.isTSTypeReference(node) && t.isIdentifier(node.typeName)) return node.typeName.name;
  return null;
}

function requireCall(init: t.Node | null | undefined): string | null {
  if (!init) return null;
  if (t.isCallExpression(init) && t.isIdentifier(init.callee, { name: 'require' }) && t.isStringLiteral(init.arguments[0])) {
    return init.arguments[0].value;
  }
  return null;
}

function dynamicImportCall(init: t.Node | null | undefined): string | null {
  if (init && t.isCallExpression(init) && t.isImport(init.callee) && t.isStringLiteral(init.arguments[0])) return init.arguments[0].value;
  return null;
}

/** lazy(() => import('./x')), React.lazy(...), dynamic(() => import('./x')) */
function lazyImportSpecifier(init: t.Node | null | undefined): string | null {
  if (!init || !t.isCallExpression(init)) return null;
  const callee = init.callee;
  const name = t.isIdentifier(callee) ? callee.name : t.isMemberExpression(callee) && t.isIdentifier(callee.property) ? callee.property.name : null;
  if (name !== 'lazy' && name !== 'dynamic' && name !== 'loadable') return null;
  const fn = init.arguments[0];
  if (!fn || !(t.isArrowFunctionExpression(fn) || t.isFunctionExpression(fn))) return null;
  let body: t.Node | null | undefined = fn.body;
  if (t.isBlockStatement(body)) {
    const ret = body.body.find((st) => t.isReturnStatement(st)) as t.ReturnStatement | undefined;
    body = ret?.argument;
  }
  return dynamicImportCall(body);
}

function isMemberChain(node: t.Node, names: [string, string]): boolean {
  return (
    t.isMemberExpression(node) &&
    !node.computed &&
    t.isIdentifier(node.object, { name: names[0] }) &&
    t.isIdentifier(node.property, { name: names[1] })
  );
}

/** Never let one problematic file abort the whole analysis: record the error and skip the file. */
export function extractFacts(module: string, source: string): FileFacts {
  try {
    return extractFactsUnsafe(module, source);
  } catch (err) {
    return { module, symbols: [], imports: [], exports: new Map(), starExports: [], calls: [], superClasses: new Map(), errors: [`Gagal dianalisis: ${(err as Error).message}`] };
  }
}
