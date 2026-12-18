import path from 'node:path';
import fs from 'node:fs';
import ts from 'typescript';
import { toPosix } from './scanner.js';

export type Resolution =
  | { type: 'internal'; module: string }
  | { type: 'external'; packageName: string }
  | { type: 'unresolved' };

/**
 * Module resolution through the TypeScript Compiler API.
 *
 * Babel only produces syntax trees; it cannot tell which file `@/utils` or
 * `../lib` refers to. The TypeScript compiler implements the exact resolution
 * rules used by editors and bundlers (tsconfig `paths`/`baseUrl`, index files,
 * extension substitution such as `./a.js` -> `a.ts`, package.json `exports`).
 */
export class ModuleResolver {
  readonly tsconfigPath: string | null;
  private readonly options: ts.CompilerOptions;
  private readonly cache: ts.ModuleResolutionCache;
  private readonly host: ts.ModuleResolutionHost;
  private readonly memo = new Map<string, Resolution>();

  constructor(
    private readonly root: string,
    private readonly knownModules: Set<string>,
  ) {
    this.tsconfigPath = findConfig(root);
    this.options = loadCompilerOptions(root, this.tsconfigPath);
    this.host = {
      fileExists: ts.sys.fileExists,
      readFile: ts.sys.readFile,
      directoryExists: ts.sys.directoryExists,
      realpath: ts.sys.realpath,
      getCurrentDirectory: () => root,
      getDirectories: ts.sys.getDirectories,
    };
    this.cache = ts.createModuleResolutionCache(root, (f) => f, this.options);
  }

  resolve(specifier: string, fromAbsFile: string): Resolution {
    const key = `${path.dirname(fromAbsFile)}\u0000${specifier}`;
    const hit = this.memo.get(key);
    if (hit) return hit;
    const result = this.resolveUncached(specifier, fromAbsFile);
    this.memo.set(key, result);
    return result;
  }

  private resolveUncached(specifier: string, fromAbsFile: string): Resolution {
    if (specifier.startsWith('node:')) return { type: 'external', packageName: specifier };

    const { resolvedModule } = ts.resolveModuleName(specifier, fromAbsFile, this.options, this.host, this.cache);
    if (resolvedModule && !resolvedModule.isExternalLibraryImport) {
      const internal = this.toInternal(resolvedModule.resolvedFileName);
      if (internal) return { type: 'internal', module: internal };
    }

    const isRelative = specifier.startsWith('.') || specifier.startsWith('/');
    if (!isRelative) {
      // Not a project file: a package or Node built-in, unless a path alias failed to resolve.
      if (resolvedModule?.isExternalLibraryImport || !this.looksLikeAlias(specifier)) {
        return { type: 'external', packageName: packageNameOf(specifier) };
      }
    }
    // Fallback for plain-JS projects whose files TypeScript refuses to pick (e.g. .cjs without allowJs).
    if (isRelative) {
      const fallback = this.manualResolve(path.resolve(path.dirname(fromAbsFile), specifier));
      if (fallback) return { type: 'internal', module: fallback };
    }
    return { type: 'unresolved' };
  }

  private looksLikeAlias(specifier: string): boolean {
    const paths = this.options.paths ?? {};
    return Object.keys(paths).some((pattern) => {
      const prefix = pattern.replace(/\*.*$/, '');
      return specifier.startsWith(prefix);
    });
  }

  /** Maps a resolved `.d.ts`/source path back to a scanned project module. */
  private toInternal(resolvedFile: string): string | null {
    const rel = toPosix(path.relative(this.root, resolvedFile));
    if (rel.startsWith('..')) return null;
    if (this.knownModules.has(rel)) return rel;
    // `foo.d.ts` next to `foo.js` (JS projects shipping typings)
    const stripped = rel.replace(/\.d\.(m|c)?ts$/, '');
    for (const ext of ['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx']) {
      if (this.knownModules.has(stripped + ext)) return stripped + ext;
    }
    return null;
  }

  private manualResolve(absNoExt: string): string | null {
    const candidates = [absNoExt];
    for (const ext of ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts']) candidates.push(absNoExt + ext);
    for (const ext of ['.ts', '.tsx', '.js', '.jsx']) candidates.push(path.join(absNoExt, 'index' + ext));
    for (const c of candidates) {
      const rel = toPosix(path.relative(this.root, c));
      if (this.knownModules.has(rel)) return rel;
    }
    return null;
  }
}

function packageNameOf(specifier: string): string {
  const parts = specifier.split('/');
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
}

function findConfig(root: string): string | null {
  for (const name of ['tsconfig.json', 'jsconfig.json']) {
    const p = path.join(root, name);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function loadCompilerOptions(root: string, configPath: string | null): ts.CompilerOptions {
  const defaults: ts.CompilerOptions = {
    allowJs: true,
    checkJs: false,
    jsx: ts.JsxEmit.Preserve,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    resolveJsonModule: false,
    allowImportingTsExtensions: true,
    noEmit: true,
  };
  if (!configPath) return defaults;

  const read = ts.readConfigFile(configPath, ts.sys.readFile);
  if (read.error) return defaults;
  const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, path.dirname(configPath));
  const options = { ...defaults, ...parsed.options, allowJs: true, noEmit: true };
  // Classic resolution ignores node_modules and index files; upgrade it.
  if (!parsed.options.moduleResolution || parsed.options.moduleResolution === ts.ModuleResolutionKind.Classic) {
    options.moduleResolution = ts.ModuleResolutionKind.Bundler;
    options.module = ts.ModuleKind.ESNext;
  }
  if (options.baseUrl === undefined && options.paths) options.baseUrl = root;
  return options;
}
