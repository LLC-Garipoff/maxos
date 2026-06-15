#!/usr/bin/env node
import { createInterface } from 'node:readline/promises';
import { stdin, stdout, argv, exit, env } from 'node:process';
import { loadConfig, type Config } from './config.js';
import { runAgent, SYSTEM_PROMPT } from './agent.js';
import type { Message } from './llm.js';

const useColor = stdout.isTTY && env.NO_COLOR === undefined;
const paint = (code: string, s: string) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : s);
const c = {
  dim: (s: string) => paint('2', s),
  bold: (s: string) => paint('1', s),
  orange: (s: string) => paint('38;5;208', s),
  green: (s: string) => paint('32', s),
  red: (s: string) => paint('31', s),
  cyan: (s: string) => paint('36', s),
};

const HELP = `maxos — open-source coding agent on local models

Usage:
  maxos [options] [task]

  With a task argument, runs once and exits. Without it, opens an interactive session.

Options:
  -m, --model <name>      Local model (default: ${'$MAXOS_MODEL'} or qwen2.5-coder:7b)
  -u, --base-url <url>    OpenAI-compatible endpoint (default: http://localhost:11434/v1)
  -y, --yes               Auto-approve file writes and shell commands
  -h, --help              Show this help

Environment:
  MAXOS_MODEL, MAXOS_BASE_URL, MAXOS_API_KEY, MAXOS_MAX_STEPS, MAXOS_AUTO_APPROVE, MAXOS_TEMPERATURE

Requires a local OpenAI-compatible server (e.g. Ollama) serving a tool-capable model.`;

interface ParsedArgs {
  overrides: Partial<Config>;
  task: string | null;
  help: boolean;
}

function parseArgs(args: string[]): ParsedArgs {
  const overrides: Partial<Config> = {};
  const rest: string[] = [];
  let help = false;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    switch (arg) {
      case '-h':
      case '--help':
        help = true;
        break;
      case '-y':
      case '--yes':
        overrides.autoApprove = true;
        break;
      case '-m':
      case '--model':
        overrides.model = args[++i];
        break;
      case '-u':
      case '--base-url':
        overrides.baseUrl = args[++i];
        break;
      default:
        rest.push(arg);
    }
  }

  return { overrides, task: rest.length ? rest.join(' ') : null, help };
}

function bindHooks(rl: ReturnType<typeof createInterface>) {
  return {
    onAssistant(text: string) {
      stdout.write(`\n${text}\n`);
    },
    onToolCall(name: string, args: Record<string, unknown>) {
      const detail =
        name === 'run_bash'
          ? String(args.command ?? '')
          : name === 'write_file' || name === 'read_file' || name === 'list_dir'
            ? String(args.path ?? '')
            : JSON.stringify(args);
      stdout.write(c.dim(`  ↳ ${name}(${detail})\n`));
    },
    onToolResult(_name: string, result: string) {
      const firstLine = result.split('\n')[0] ?? '';
      const preview = firstLine.length > 100 ? `${firstLine.slice(0, 100)}…` : firstLine;
      stdout.write(c.dim(`    ${preview}\n`));
    },
    async approve(name: string, args: Record<string, unknown>): Promise<boolean> {
      const what =
        name === 'run_bash' ? `run: ${String(args.command ?? '')}` : `write: ${String(args.path ?? '')}`;
      const answer = (await rl.question(c.orange(`  ? ${what}  [y/N] `))).trim().toLowerCase();
      return answer === 'y' || answer === 'yes';
    },
  };
}

async function main(): Promise<void> {
  const { overrides, task, help } = parseArgs(argv.slice(2));
  if (help) {
    stdout.write(`${HELP}\n`);
    return;
  }

  const config = loadConfig(overrides);
  const rl = createInterface({ input: stdin, output: stdout });
  const hooks = bindHooks(rl);
  const history: Message[] = [{ role: 'system', content: SYSTEM_PROMPT }];

  const runOnce = async (prompt: string): Promise<void> => {
    history.push({ role: 'user', content: prompt });
    try {
      await runAgent(config, history, hooks);
    } catch (err) {
      stdout.write(c.red(`\nError: ${(err as Error).message}\n`));
    }
  };

  if (task) {
    await runOnce(task);
    rl.close();
    return;
  }

  stdout.write(
    `${c.orange(c.bold('maxOS'))} ${c.dim(`· ${config.model} · ${config.baseUrl}`)}\n` +
      `${c.dim('Local-only coding agent. Type a task, or "exit" to quit.')}\n`,
  );

  for (;;) {
    const input = (await rl.question(c.cyan('\n› '))).trim();
    if (!input) continue;
    if (input === 'exit' || input === 'quit') break;
    await runOnce(input);
  }

  rl.close();
}

main().catch((err) => {
  stdout.write(`${c.red(`Fatal: ${(err as Error).message}`)}\n`);
  exit(1);
});
