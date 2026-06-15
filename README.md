# maxOS

**An open-source coding agent that runs entirely on local, on-device language models.**

maxOS reads and edits files in your project and runs shell commands to build, test
and inspect — driven by a model that runs on your own machine. No code, prompt, or
file ever leaves your computer. Model inference is delegated to a local,
OpenAI-compatible runtime (such as [Ollama](https://ollama.com) or `llama.cpp`);
maxOS itself is the agent loop, the tools, and the CLI around it.

It is built and maintained by **ООО «Гарипофф» (LLC Garipoff)** as the open core of
the [maxOS](https://maxos.space) project.

> Status: early (`0.1`). The agent loop, the tools and the local-model transport work
> today. The roadmap below is honest about what is and isn't here yet.

## Why local-only

Cloud coding agents send your source, your prompts and often your shell output to a
third-party server. For a lot of work — proprietary code, regulated data, NDA'd
projects, or just a slow/absent network — that is a non-starter. maxOS makes the
on-device path the only path: if your machine can run a capable code model, you get
an agent that never phones home.

## Requirements

- **Node.js ≥ 20**
- A **local OpenAI-compatible model server**. The simplest is Ollama:
  ```sh
  # install ollama from https://ollama.com, then pull a tool-capable code model:
  ollama pull qwen2.5-coder:7b
  ```
  The model **must support tool / function calling** (e.g. `qwen2.5-coder`,
  `llama3.1`). Pure chat models without tool support won't drive the agent.

## Install

```sh
git clone https://github.com/LLC-Garipoff/maxos.git
cd maxos
npm install
npm run build
npm link        # exposes the `maxos` command globally
```

## Usage

Interactive session in the current project:

```sh
maxos
```

One-shot task:

```sh
maxos "add a --version flag to the CLI and update the README"
```

Options:

```
-m, --model <name>     local model (default: qwen2.5-coder:7b)
-u, --base-url <url>   OpenAI-compatible endpoint (default: http://localhost:11434/v1)
-y, --yes              auto-approve file writes and shell commands
-h, --help             show help
```

Anything can also be set via environment variables: `MAXOS_MODEL`,
`MAXOS_BASE_URL`, `MAXOS_API_KEY`, `MAXOS_MAX_STEPS`, `MAXOS_AUTO_APPROVE`,
`MAXOS_TEMPERATURE`.

By default maxOS **asks for confirmation** before writing a file or running a shell
command. Pass `--yes` to run unattended.

## How it works

```
your task
   │
   ▼
┌────────────────────────────────────────────────┐
│  agent loop (src/agent.ts)                      │
│                                                 │
│   ┌─ local model ───────────┐                   │
│   │  OpenAI-compatible        │   tool_calls     │
│   │  /chat/completions        │ ───────────────► │  read_file
│   │  with tool schemas        │ ◄─────────────── │  list_dir
│   └───────────────────────────┘   tool result    │  write_file (asks first)
│                                                   │  run_bash   (asks first)
└────────────────────────────────────────────────┘
```

1. maxOS sends the conversation plus a set of tool schemas to the local model.
2. The model either answers, or asks to call a tool.
3. maxOS executes the tool inside the working directory (writes and shell commands
   are confirmed first) and feeds the result back.
4. The loop continues until the model answers without calling a tool.

All paths are sandboxed to the working directory; a tool call that tries to escape it
is rejected.

The codebase is intentionally small and has **zero runtime dependencies**:

| file            | role                                              |
| --------------- | ------------------------------------------------- |
| `src/cli.ts`    | argument parsing, REPL, approval prompts, output  |
| `src/agent.ts`  | the plan → call tool → observe loop               |
| `src/llm.ts`    | transport to a local OpenAI-compatible endpoint   |
| `src/tools.ts`  | `read_file`, `list_dir`, `write_file`, `run_bash` |
| `src/config.ts` | defaults and environment configuration            |

## Roadmap

- A repository indexer for retrieval over large codebases. The performance-critical
  parts here are where a native **Rust** core is planned — the TypeScript agent loop
  stays the orchestrator.
- A self-contained binary that bundles the runtime so Node is not required.
- A patch/diff edit tool alongside whole-file writes.
- Transports beyond OpenAI-compatible (direct `llama.cpp`, MLX on Apple Silicon).

## maxOS and SpotMax

maxOS is the open, local-first agent core. **SpotMax** is the desktop assistant the
team builds on the same idea — an OS-integrated tool (the name is *Spotlight* + *max*)
that started as a coding and interview companion and now also helps with real-time
conversations with foreign counterparts. The thread connecting them is one
conviction: the model that helps you should run next to you, not in someone else's
datacenter.

## License

[Apache-2.0](./LICENSE) © 2026 ООО «Гарипофф» (LLC Garipoff)
