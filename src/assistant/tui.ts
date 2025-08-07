import blessed from 'blessed';
import chalk from 'chalk';
import { createProvider, type ChatMessage } from './provider';
import { mkdirSync, existsSync, appendFileSync } from 'fs';
import { loadEnv } from '../utils/env';
import { spawn } from 'child_process';

export type AssistantOptions = { workspace?: string };

export async function startAssistantTUI(opts: AssistantOptions = {}) {
  const screen = blessed.screen({ smartCSR: true, title: 'HL-XRP Assistant' });
  const log = blessed.log({
    parent: screen,
    top: 0,
    left: 0,
    width: '100%',
    height: '90%',
    tags: true,
    scrollable: true,
    alwaysScroll: true,
    border: 'line',
    label: 'Conversation',
  });
  const input = blessed.textbox({
    parent: screen,
    bottom: 0,
    left: 0,
    width: '100%',
    height: 3,
    inputOnFocus: true,
    border: 'line',
    label: 'Input (:tutorial, /run <cmd>, :provider set <p>, :model set <m>)',
  });

  const provider = createProvider();
  let model = process.env.LLM_MODEL ?? 'gpt-4o-mini';
  const messages: ChatMessage[] = [
    {
      role: 'system',
      content:
        'You are an assistant for a headless XRPL custody+IPFS tool. Keep answers concise. When asked to run actions, suggest exact CLI commands. Do not fabricate outputs.',
    },
  ];

  const env = loadEnv();
  const logDir = `${env.stateDir}/assistant`;
  if (!existsSync(logDir)) mkdirSync(logDir, { recursive: true });
  const logPath = `${logDir}/session-${Date.now()}.log`;

  function append(text: string) {
    log.add(text);
    screen.render();
    const toWrite = text.replace(/(sk-)[A-Za-z0-9_-]+/g, '$1***') + '\n';
    appendFileSync(logPath, toWrite);
  }

  append(chalk.green('Assistant started. Type :tutorial to begin, or /run <command> to execute.'));
  if (opts.workspace) append(chalk.gray(`Workspace: ${opts.workspace}`));

  async function runCli(cmd: string) {
    append(chalk.cyan(`$ ${cmd}`));
    return new Promise<void>((resolve) => {
      const child = spawn('bash', ['-lc', cmd], { env: process.env });
      child.stdout.on('data', (d) => append(chalk.gray(d.toString())));
      child.stderr.on('data', (d) => append(chalk.red(d.toString())));
      child.on('close', () => resolve());
    });
  }

  async function handleLine(line: string) {
    const trimmed = line.trim();
    if (!trimmed) return;
    if (trimmed.startsWith('/:') || trimmed.startsWith('/.')) {
      // support shorthand '/<folder> --assistant' as first message
      append(chalk.yellow('Interpreting shorthand — launching assistant already active.'));
      return;
    }
    if (trimmed === ':tutorial') {
      append(chalk.yellow('Tutorial start: 1) env check, 2) keygen, 3) create-chain, 4) add-file, 5) transfer, 6) fetch-latest'));
      append(chalk.gray('Use /run to execute suggested commands.'));
      return;
    }
    if (trimmed.startsWith(':provider set ')) {
      const p = trimmed.split(' ').slice(2).join(' ');
      process.env.LLM_PROVIDER = p;
      append(chalk.yellow(`Provider set to ${p}`));
      return;
    }
    if (trimmed.startsWith(':model set ')) {
      model = trimmed.split(' ').slice(2).join(' ');
      process.env.LLM_MODEL = model;
      append(chalk.yellow(`Model set to ${model}`));
      return;
    }
    if (trimmed.startsWith(':env show')) {
      const redacted = { ...process.env } as Record<string, string>;
      for (const k of Object.keys(redacted)) if (k.includes('KEY') || k.includes('SECRET')) redacted[k] = '***';
      append(chalk.gray(JSON.stringify(redacted, null, 2)));
      return;
    }
    if (trimmed.startsWith('/run ')) {
      const cmd = trimmed.slice(5);
      await runCli(`npm run cli -- ${cmd}`);
      return;
    }

    // LLM answer
    messages.push({ role: 'user', content: trimmed });
    append(chalk.blue('Thinking...'));
    try {
      const text = await provider.sendMessage(messages, { model });
      messages.push({ role: 'assistant', content: text });
      append(text);
    } catch (e: any) {
      append(chalk.red(`LLM error: ${e.message}`));
    }
  }

  input.on('submit', async (v: string) => {
    input.clearValue();
    screen.render();
    await handleLine(v);
  });

  screen.key(['C-c', 'q'], () => process.exit(0));
  input.focus();
  screen.render();
}


