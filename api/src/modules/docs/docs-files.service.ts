import { readdir, readFile, writeFile, mkdir, rm, rename, stat } from 'fs/promises';
import { resolve as pathResolve, join, normalize, dirname, extname } from 'path';
import { env } from '../../config/env';

export interface FileNode {
  name: string;
  path: string;
  isDirectory: boolean;
  children?: FileNode[];
}

const DOCS_ROOT = pathResolve(env.MKDOCS_DOCS_PATH);

/**
 * Resolve and validate a relative path within MKDOCS_DOCS_PATH.
 * Throws if the resolved path escapes the docs root.
 */
function safeResolve(relativePath: string): string {
  const normalized = normalize(relativePath).replace(/^(\.\.(\/|\\|$))+/, '');
  const resolved = pathResolve(DOCS_ROOT, normalized);
  if (!resolved.startsWith(DOCS_ROOT)) {
    throw new PathTraversalError();
  }
  return resolved;
}

export class PathTraversalError extends Error {
  constructor() {
    super('Path traversal not allowed');
    this.name = 'PathTraversalError';
  }
}

export class FileNotFoundError extends Error {
  constructor(filePath: string) {
    super(`File not found: ${filePath}`);
    this.name = 'FileNotFoundError';
  }
}

/**
 * Recursively list the file tree under MKDOCS_DOCS_PATH.
 */
async function listTree(dir: string = DOCS_ROOT, relBase: string = ''): Promise<FileNode[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const nodes: FileNode[] = [];

  const sorted = entries
    .filter(e => !e.name.startsWith('.'))
    .sort((a, b) => {
      if (a.isDirectory() && !b.isDirectory()) return -1;
      if (!a.isDirectory() && b.isDirectory()) return 1;
      return a.name.localeCompare(b.name);
    });

  for (const entry of sorted) {
    const relPath = relBase ? `${relBase}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      const children = await listTree(join(dir, entry.name), relPath);
      nodes.push({ name: entry.name, path: relPath, isDirectory: true, children });
    } else {
      nodes.push({ name: entry.name, path: relPath, isDirectory: false });
    }
  }

  return nodes;
}

async function readFileContent(relativePath: string): Promise<string> {
  const fullPath = safeResolve(relativePath);
  try {
    return await readFile(fullPath, 'utf-8');
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new FileNotFoundError(relativePath);
    }
    throw err;
  }
}

async function writeFileContent(relativePath: string, content: string): Promise<void> {
  const fullPath = safeResolve(relativePath);
  await mkdir(dirname(fullPath), { recursive: true });
  await writeFile(fullPath, content, 'utf-8');
}

async function createFile(relativePath: string, content?: string, isDirectory?: boolean): Promise<void> {
  const fullPath = safeResolve(relativePath);

  try {
    await stat(fullPath);
    throw new Error(`Already exists: ${relativePath}`);
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      if ((err as Error).message?.startsWith('Already exists')) throw err;
      throw err;
    }
  }

  if (isDirectory) {
    await mkdir(fullPath, { recursive: true });
  } else {
    await mkdir(dirname(fullPath), { recursive: true });
    await writeFile(fullPath, content || '', 'utf-8');
  }
}

async function deleteFile(relativePath: string): Promise<void> {
  const fullPath = safeResolve(relativePath);
  try {
    const info = await stat(fullPath);
    if (info.isDirectory()) {
      const entries = await readdir(fullPath);
      if (entries.length > 0) {
        throw new Error('Directory is not empty');
      }
      await rm(fullPath, { recursive: false });
    } else {
      await rm(fullPath);
    }
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new FileNotFoundError(relativePath);
    }
    throw err;
  }
}

async function renameFile(fromPath: string, toPath: string): Promise<void> {
  const fullFrom = safeResolve(fromPath);
  const fullTo = safeResolve(toPath);

  try {
    await stat(fullFrom);
  } catch {
    throw new FileNotFoundError(fromPath);
  }

  await mkdir(dirname(fullTo), { recursive: true });
  await rename(fullFrom, fullTo);
}

function isEditableFile(relativePath: string): boolean {
  const ext = extname(relativePath).toLowerCase();
  return ['.md', '.txt', '.yml', '.yaml', '.json', '.css', '.html', '.js'].includes(ext);
}

export const docsFilesService = {
  listTree,
  readFileContent,
  writeFileContent,
  createFile,
  deleteFile,
  renameFile,
  safeResolve,
  isEditableFile,
};
