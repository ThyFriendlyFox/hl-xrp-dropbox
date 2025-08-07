import { loadEnv } from '../utils/env';
import { fetch } from 'undici';

export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string };

export type ChatOptions = {
  model?: string;
  temperature?: number;
  maxTokens?: number;
};

export interface LLMProvider {
  sendMessage(messages: ChatMessage[], options?: ChatOptions): Promise<string>;
}

function getEnvString(name: string, fallback?: string): string | undefined {
  return process.env[name] ?? fallback;
}

export class OpenAICompatibleProvider implements LLMProvider {
  private readonly baseUrl: string;
  private readonly apiKey?: string | undefined;
  private readonly model: string;

  constructor() {
    this.baseUrl = getEnvString('LLM_BASE_URL', 'https://api.openai.com/v1')!;
    this.apiKey = getEnvString('LLM_API_KEY');
    this.model = getEnvString('LLM_MODEL', 'gpt-4o-mini')!;
  }

  async sendMessage(messages: ChatMessage[], options?: ChatOptions): Promise<string> {
    const body = {
      model: options?.model ?? this.model,
      messages,
      temperature: options?.temperature ?? 0.2,
      max_tokens: options?.maxTokens ?? 512,
    } as any;
    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(this.apiKey ? { Authorization: `Bearer ${this.apiKey}` } : {}),
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`LLM error ${res.status}`);
    const json: any = await res.json();
    const text = json.choices?.[0]?.message?.content ?? '';
    return text;
  }
}

export class OllamaProvider implements LLMProvider {
  private readonly baseUrl: string;
  private readonly model: string;
  constructor() {
    this.baseUrl = getEnvString('LLM_BASE_URL', 'http://localhost:11434')!;
    this.model = getEnvString('LLM_MODEL', 'llama3')!;
  }
  async sendMessage(messages: ChatMessage[], options?: ChatOptions): Promise<string> {
    const prompt = messages.map((m) => `${m.role.toUpperCase()}: ${m.content}`).join('\n');
    const res = await fetch(`${this.baseUrl}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: options?.model ?? this.model, prompt, stream: false }),
    });
    if (!res.ok) throw new Error(`Ollama error ${res.status}`);
    const json: any = await res.json();
    return json.response ?? '';
  }
}

export function createProvider(): LLMProvider {
  const provider = (process.env.LLM_PROVIDER ?? 'openai_compatible').toLowerCase();
  if (provider === 'ollama' || provider === 'local') return new OllamaProvider();
  return new OpenAICompatibleProvider();
}


