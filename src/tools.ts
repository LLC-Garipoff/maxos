import { readFile, writeFile, mkdir, readdir, stat } from 'node:fs/promises';
import { dirname, relative, resolve, sep } from 'node:path';
import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import type { ToolSchema } from './llm.js';

const execAsync = promisify(exec);

const MAX_OUTPUT = 16_000;

export interface ToolContext {
  cwd: string;
}

/** Resolve a user-supplied path and refuse anything escaping the workspace. */
function safeResolve(cwd: string, p: string): string {
  const root = resolve(cwd);
  const abs = resolve(root, p);
  if (abs !== root && !abs.startsWith(root + sep)) {
    throw new Error(`Path "${p}" escapes the working directory.`);
  }
  return abs;
}

function clamp(text: string): string {
  if (text.length <= MAX_OUTPUT) return text;
  return `${text.slice(0, MAX_OUTPUT)}\n… [truncated ${text.length - MAX_OUTPUT} chars]`;
}

export const toolSchemas: ToolSchema[] = [
  {
    type: 'function',
    function: {
      name: 'read_file',
      description: 'Read a UTF-8 text file, relative to the working directory.',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string', description: 'Path relative to the working directory.' } },
        required: ['path'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_dir',
      description: 'List the entries of a directory, relative to the working directory.',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string', description: 'Directory path. Defaults to ".".' } },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'write_file',
      description:
        'Create or overwrite a text file with the given content. Parent directories are created automatically.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Path relative to the working directory.' },
          content: { type: 'string', description: 'Full new content of the file.' },
        },
        required: ['path', 'content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'run_bash',
      description:
        'Run a shell command in the working directory and return its combined stdout/stderr. Use for builds, tests and inspection.',
      parameters: {
        type: 'object',
        properties: { command: { type: 'string', description: 'The shell command to run.' } },
        required: ['command'],
      },
    },
  },
];

export async function runTool(
  ctx: ToolContext,
  name: string,
  args: Record<string, unknown>,
): Promise<string> {
  switch (name) {
    case 'read_file': {
      const path = String(args.path ?? '');
      const abs = safeResolve(ctx.cwd, path);
      return clamp(await readFile(abs, 'utf8'));
    }

    case 'list_dir': {
      const path = String(args.path ?? '.');
      const abs = safeResolve(ctx.cwd, path);
      const entries = await readdir(abs);
      const lines = await Promise.all(
        entries.sort().map(async (entry) => {
          const info = await stat(resolve(abs, entry));
          return info.isDirectory() ? `${entry}/` : entry;
        }),
      );
      return lines.length ? lines.join('\n') : '(empty directory)';
    }

    case 'write_file': {
      const path = String(args.path ?? '');
      const content = String(args.content ?? '');
      const abs = safeResolve(ctx.cwd, path);
      await mkdir(dirname(abs), { recursive: true });
      await writeFile(abs, content, 'utf8');
      return `Wrote ${content.length} bytes to ${relative(ctx.cwd, abs) || path}.`;
    }

    case 'run_bash': {
      const command = String(args.command ?? '');
      if (!command.trim()) return 'Error: empty command.';
      try {
        const { stdout, stderr } = await execAsync(command, {
          cwd: ctx.cwd,
          timeout: 120_000,
          maxBuffer: 1024 * 1024 * 8,
        });
        const out = `${stdout}${stderr ? `\n[stderr]\n${stderr}` : ''}`.trim();
        return clamp(out || '(command produced no output)');
      } catch (err) {
        const e = err as { stdout?: string; stderr?: string; message: string };
        return clamp(
          `Command failed: ${e.message}\n${e.stdout ?? ''}${e.stderr ? `\n[stderr]\n${e.stderr}` : ''}`.trim(),
        );
      }
    }

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}
