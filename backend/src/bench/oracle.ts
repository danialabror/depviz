/**
 * Independent reference (pembanding) for the real-codebase accuracy test.
 * Uses the TypeScript *type checker* (full program, with type inference) to list, for each
 * sampled file, the module edges and call-graph edges defined in docs/PENGUJIAN.md.
 *
 *   tsx src/bench/oracle.ts <repo> <worksheet.csv> <out.csv>
 */
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { analyzeProject } from '../analyzer/analyze.js';

const [repoArg, wsArg, outArg] = process.argv.slice(2);
const repo = path.resolve(repoArg);

function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}
const cell = (v: string | number) => { const s = String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

const rows = parseCsv(fs.readFileSync(wsArg, 'utf8').replace(/^﻿/, ''));
const header = rows[0];
const body = rows.slice(1);
const sampled = [...new Set(body.map((r) => r[2]))];

const result = await analyzeProject(repo);
const moduleSet = new Set(result.modules.map((m) => m.id));
// symbols indexed by file -> line -> ids
const symByLine = new Map<string, Map<number, string[]>>();
for (const s of result.symbols) {
  const m = symByLine.get(s.module) ?? new Map(); symByLine.set(s.module, m);
  const a = m.get(s.startLine) ?? []; a.push(s.id); m.set(s.startLine, a);
}

// ---- TypeScript program over every project file, options from the root tsconfig/jsconfig ----
let options: ts.CompilerOptions = {};
for (const name of ['tsconfig.json', 'jsconfig.json']) {
  const p = path.join(repo, name);
  if (fs.existsSync(p)) {
    const cfg = ts.readConfigFile(p, ts.sys.readFile);
    options = ts.parseJsonConfigFileContent(cfg.config ?? {}, ts.sys, repo).options;
    break;
  }
}
options = { ...options, allowJs: true, checkJs: false, noEmit: true, skipLibCheck: true, jsx: ts.JsxEmit.Preserve, types: [], composite: false, incremental: false };
const program = ts.createProgram(result.modules.map((m) => path.join(repo, m.id)), options);
const checker = program.getTypeChecker();
const rel = (f: string) => path.relative(repo, f).split(path.sep).join('/');

const lineOf = (sf: ts.SourceFile, pos: number) => sf.getLineAndCharacterOfPosition(pos).line + 1;

/** DepViz-style symbol id for a declaration node, if that node is a graph node. */
function symbolIdForDecl(decl: ts.Node): string | null {
  const sf = decl.getSourceFile();
  const file = rel(sf.fileName);
  const byLine = symByLine.get(file);
  if (!byLine) return null;
  const candidates: ts.Node[] = [decl];
  if (ts.isVariableDeclaration(decl) && decl.initializer) {
    let init: ts.Node = decl.initializer;
    for (let d = 0; d < 3; d++) {
      while (ts.isParenthesizedExpression(init) || ts.isAsExpression(init) || ts.isSatisfiesExpression(init)) init = init.expression;
      if (ts.isCallExpression(init)) { const fn = init.arguments.find((a) => ts.isArrowFunction(a) || ts.isFunctionExpression(a)); if (fn) { init = fn; break; } }
      break;
    }
    candidates.push(init);
  }
  if ((ts.isPropertyAssignment(decl) || ts.isPropertyDeclaration(decl)) && decl.initializer) candidates.push(decl.initializer);
  const name = (decl as { name?: ts.Node }).name;
  for (const c of candidates) {
    const ids = byLine.get(lineOf(sf, c.getStart(sf)));
    if (!ids) continue;
    const nm = name && (ts.isIdentifier(name) || ts.isPrivateIdentifier(name) || ts.isStringLiteral(name)) ? name.text : null;
    const hit = nm ? ids.find((id) => id.endsWith('#' + nm) || id.endsWith('.' + nm)) : null;
    if (hit) return hit;
    if (ts.isClassDeclaration(decl) || ts.isClassExpression(decl)) { const h = ids.find((id) => !id.split('#')[1].includes('.')); if (h) return h; }
    if (!nm && ids.length === 1) return ids[0];
    if (nm === null && ts.isExportAssignment(decl)) return ids[0];
  }
  return null;
}

/** innermost enclosing graph node of a position */
function enclosing(n: ts.Node): string | null {
  let p: ts.Node | undefined = n.parent;
  while (p && !ts.isSourceFile(p)) {
    if (ts.isFunctionLike(p) || ts.isClassLike(p)) {
      let decl: ts.Node = p;
      if ((ts.isArrowFunction(p) || ts.isFunctionExpression(p))) {
        // the symbol node is the function itself; try it, then its declaration parent
        const sf = p.getSourceFile(); const ids = symByLine.get(rel(sf.fileName))?.get(lineOf(sf, p.getStart(sf)));
        if (ids?.length === 1) return ids[0];
        let q: ts.Node = p.parent;
        while (q && (ts.isCallExpression(q) || ts.isParenthesizedExpression(q) || ts.isAsExpression(q))) q = q.parent;
        if (q && (ts.isVariableDeclaration(q) || ts.isPropertyAssignment(q) || ts.isPropertyDeclaration(q))) decl = q;
      }
      const id = symbolIdForDecl(decl);
      if (id) return id;
    }
    p = p.parent;
  }
  return null;
}

function resolveTarget(node: ts.Node): string | null {
  let sym = checker.getSymbolAtLocation(node);
  if (!sym && ts.isShorthandPropertyAssignment(node.parent)) sym = checker.getShorthandAssignmentValueSymbol(node.parent);
  if (!sym) return null;
  if (sym.flags & ts.SymbolFlags.Alias) { try { sym = checker.getAliasedSymbol(sym); } catch { return null; } }
  for (const d of sym.declarations ?? []) {
    const f = d.getSourceFile().fileName;
    if (f.includes('node_modules') || f.endsWith('.d.ts') || !moduleSet.has(rel(f))) continue;
    const id = symbolIdForDecl(d);
    if (id) return id;
  }
  return null;
}

const isTypePosition = (n: ts.Node) => { let p: ts.Node | undefined = n.parent; while (p && !ts.isSourceFile(p)) { if (ts.isTypeNode(p) || ts.isTypeAliasDeclaration(p) || ts.isInterfaceDeclaration(p)) return true; if (ts.isExpressionStatement(p) || ts.isBlock(p)) return false; p = p.parent; } return false; };

type Edge = { jenis: string; src: string; dst: string; line: number; kind: string };
const oracle = new Map<string, Edge>();
const add = (e: Edge) => { const k = `${e.jenis}|${e.src}|${e.dst}`; const o = oracle.get(k); if (!o) oracle.set(k, e); };

for (const file of sampled) {
  const sf = program.getSourceFile(path.join(repo, file));
  if (!sf) { console.error('not in program', file); continue; }
  const modTarget = (spec: ts.Node) => {
    const s = checker.getSymbolAtLocation(spec);
    const d = s?.valueDeclaration ?? s?.declarations?.[0];
    if (d && ts.isSourceFile(d)) { const r = rel(d.fileName); if (moduleSet.has(r)) return r; }
    if (ts.isStringLiteralLike(spec)) {
      const res = ts.resolveModuleName(spec.text, sf.fileName, options, ts.sys).resolvedModule;
      if (res && !res.isExternalLibraryImport) { const r = rel(res.resolvedFileName); if (moduleSet.has(r)) return r; }
    }
    return null;
  };
  const visit = (n: ts.Node) => {
    // ---- module edges ----
    if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier) {
      const t = modTarget(n.moduleSpecifier); if (t) add({ jenis: 'modul', src: file, dst: t, line: lineOf(sf, n.getStart(sf)), kind: 'import' });
    } else if (ts.isImportEqualsDeclaration(n) && ts.isExternalModuleReference(n.moduleReference)) {
      const t = modTarget(n.moduleReference.expression); if (t) add({ jenis: 'modul', src: file, dst: t, line: lineOf(sf, n.getStart(sf)), kind: 'require' });
    } else if (ts.isCallExpression(n) && n.arguments.length && ts.isStringLiteralLike(n.arguments[0]) &&
      (n.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(n.expression) && n.expression.text === 'require'))) {
      const t = modTarget(n.arguments[0]); if (t) add({ jenis: 'modul', src: file, dst: t, line: lineOf(sf, n.getStart(sf)), kind: 'dynamic/require' });
    }
    // ---- call graph edges ----
    let target: ts.Node | null = null; let kind = '';
    if (ts.isCallExpression(n) && n.expression.kind !== ts.SyntaxKind.ImportKeyword) { target = n.expression; kind = 'call'; }
    else if (ts.isNewExpression(n)) { target = n.expression; kind = 'new'; }
    else if (ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) { target = n.tagName; kind = 'jsx'; }
    if (target) {
      const nameNode = ts.isPropertyAccessExpression(target) ? target.name : ts.isIdentifier(target) ? target : null;
      if (nameNode) {
        const from = enclosing(n); const to = resolveTarget(nameNode);
        if (from && to) add({ jenis: 'fungsi', src: from, dst: to, line: lineOf(sf, n.getStart(sf)), kind });
        else if (!from && to && process.env.DIAG) { let q: ts.Node|undefined = n.parent; while (q && !ts.isSourceFile(q) && !ts.isFunctionLike(q)) q = q.parent; if (q && !ts.isSourceFile(q)) console.error('NOOWNER', file, lineOf(sf, n.getStart(sf)), to); }
      }
    } else if (ts.isIdentifier(n) && !isTypePosition(n)) {
      const p = n.parent;
      const isCallee = (ts.isCallExpression(p) || ts.isNewExpression(p)) && p.expression === n;
      const isDeclName = (p as { name?: ts.Node }).name === n && !ts.isShorthandPropertyAssignment(p);
      const isImportExport = ts.isImportSpecifier(p) || ts.isImportClause(p) || ts.isExportSpecifier(p) || ts.isNamespaceImport(p) || ts.isExportAssignment(p);
      const isJsxTag = (ts.isJsxOpeningElement(p) || ts.isJsxSelfClosingElement(p) || ts.isJsxClosingElement(p)) && p.tagName === n;
      const isPropName = ts.isPropertyAccessExpression(p);  // either the member name or the object of a member access
      const isQualified = ts.isQualifiedName(p);
      if (!isCallee && !isDeclName && !isImportExport && !isJsxTag && !isPropName && !isQualified) {
        const from = enclosing(n); const to = resolveTarget(n);
        if (from && to && from !== to) add({ jenis: 'fungsi', src: from, dst: to, line: lineOf(sf, n.getStart(sf)), kind: 'ref' });
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
}

// ---- compare with DepViz rows and write the pre-labelled worksheet ----
const key = (j: string, s: string, d: string) => `${j}|${s}|${d}`;
const seen = new Set<string>();
const out: (string | number)[][] = [[...header.slice(0, 8), 'pembanding']];
let agree = 0, sysOnly = 0, oracleOnly = 0;
for (const r of body) {
  const k = key(r[1], r[3], r[4]); seen.add(k);
  const inOracle = oracle.has(k);
  if (inOracle) agree++; else sysOnly++;
  out.push([r[0], r[1], r[2], r[3], r[4], r[5], inOracle ? 'Benar' : 'PERIKSA', r[7], inOracle ? 'sama' : 'hanya-sistem']);
}
let no = body.length;
for (const [k, e] of oracle) {
  if (seen.has(k)) continue;
  oracleOnly++;
  const fileOf = e.jenis === 'modul' ? e.src : e.src.split('#')[0];
  out.push([++no, e.jenis, fileOf, e.src, e.dst, e.line, 'PERIKSA', e.kind, 'hanya-pembanding']);
}
fs.writeFileSync(outArg, '﻿' + out.map((r) => r.map(cell).join(',')).join('\n') + '\n');
console.log(JSON.stringify({ repo: path.basename(repo), rows: body.length, agree, sysOnly, oracleOnly }));
