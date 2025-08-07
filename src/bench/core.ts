import { writeFileSync, mkdirSync, existsSync, appendFileSync } from 'fs';
import { loadEnv } from '../utils/env';

export type BenchStepResult = {
  name: string;
  ok: boolean;
  durationMs: number;
  details?: Record<string, unknown>;
  error?: string;
};

export async function runStep(name: string, fn: () => Promise<Record<string, unknown>>): Promise<BenchStepResult> {
  const started = Date.now();
  try {
    const details = await fn();
    return { name, ok: true, durationMs: Date.now() - started, details };
  } catch (e: any) {
    return { name, ok: false, durationMs: Date.now() - started, error: e.message };
  }
}

export type BenchSuiteResult = {
  suite: string;
  steps: BenchStepResult[];
  totalMs: number;
  ok: boolean;
};

export function persistBenchResult(suite: string, result: BenchSuiteResult) {
  const env = loadEnv();
  const dir = `${env.stateDir}/bench`;
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  const jsonlPath = `${dir}/${suite}-${Date.now()}.jsonl`;
  for (const s of result.steps) {
    appendFileSync(jsonlPath, JSON.stringify(s) + '\n');
  }
}


