export interface Config {
  /** Base URL of a local OpenAI-compatible endpoint (e.g. Ollama). */
  baseUrl: string;
  /** API key. Local runtimes ignore it, but the OpenAI schema requires one. */
  apiKey: string;
  /** Model name as known to the local runtime. Must support tool calling. */
  model: string;
  /** Maximum number of model turns before the agent gives up. */
  maxSteps: number;
  /** Skip per-action confirmation for write_file / run_bash. */
  autoApprove: boolean;
  /** Sampling temperature. */
  temperature: number;
  /** Directory the agent is allowed to read and write within. */
  cwd: string;
}

export function loadConfig(overrides: Partial<Config> = {}): Config {
  return {
    baseUrl: process.env.MAXOS_BASE_URL ?? 'http://localhost:11434/v1',
    apiKey: process.env.MAXOS_API_KEY ?? 'local',
    model: process.env.MAXOS_MODEL ?? 'qwen2.5-coder:7b',
    maxSteps: Number(process.env.MAXOS_MAX_STEPS ?? 30),
    autoApprove: process.env.MAXOS_AUTO_APPROVE === '1',
    temperature: Number(process.env.MAXOS_TEMPERATURE ?? 0.2),
    cwd: process.cwd(),
    ...overrides,
  };
}
