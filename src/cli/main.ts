#!/usr/bin/env node
import yargs, { Argv } from 'yargs';
import { hideBin } from 'yargs/helpers';
import { createChain, addFile, transferCustody, fetchLatestVisibleFile, listChain, showEntry, verifyChainFromLedger } from '../core/chain';
import { readFileSync } from 'fs';
import { loadEnv } from '../utils/env';
import { startAssistantTUI } from '../assistant/tui';
import { startMenu } from './menu';
import { generateEd25519Keypair, toBase64 } from '../utils/crypto';

function loadBytes(path: string): Uint8Array {
  return new Uint8Array(readFileSync(path));
}

async function main() {
  loadEnv();
  const argv = yargs(hideBin(process.argv))
    .command(
      'assistant',
      'Launch interactive assistant TUI',
      (y: Argv) => y.option('workspace', { type: 'string', demandOption: false }),
      async (args: any) => {
        await startAssistantTUI({ workspace: (args['workspace'] as string) ?? process.cwd() });
      }
    )
    .command(
      'menu',
      'Launch guided CLI menu',
      (y: Argv) => y,
      async () => {
        await startMenu();
      }
    )
    .command(
      'create-chain',
      'Create a new cert chain',
      (y: Argv) =>
        y
          .option('chain-id', { type: 'string', demandOption: true })
          .option('owner-address', { type: 'string', demandOption: true })
          .option('owner-pubkey-b64', { type: 'string', demandOption: true }),
      async (args: any) => {
        const res = await createChain({
          chainId: args['chain-id'] as string,
          initialOwnerAddress: args['owner-address'] as string,
          initialOwnerEd25519PublicKeyBase64: args['owner-pubkey-b64'] as string,
        });
        console.log(JSON.stringify(res, null, 2));
      }
    )
    .command(
      'keygen',
      'Generate an ed25519 keypair (base64)',
      (y: Argv) => y,
      async () => {
        const kp = generateEd25519Keypair();
        console.log(JSON.stringify({ publicKeyBase64: toBase64(kp.publicKey), secretKeyBase64: toBase64(kp.secretKey) }, null, 2));
      }
    )
    .command(
      'list-chain',
      'List entries in a chain (from local cache; fetching occurs on other commands)',
      (y: Argv) => y.option('chain-id', { type: 'string', demandOption: true }),
      async (args: any) => {
        const res = listChain(args['chain-id'] as string);
        console.log(JSON.stringify(res, null, 2));
      }
    )
    .command(
      'show-entry',
      'Show a specific entry by index',
      (y: Argv) => y.option('chain-id', { type: 'string', demandOption: true }).option('index', { type: 'number', demandOption: true }),
      async (args: any) => {
        const res = showEntry(args['chain-id'] as string, Number(args['index']));
        console.log(JSON.stringify(res, null, 2));
      }
    )
    .command(
      'verify-chain',
      'Verify chain continuity from on-ledger anchors',
      (y: Argv) => y.option('chain-id', { type: 'string', demandOption: true }),
      async (args: any) => {
        const res = await verifyChainFromLedger(args['chain-id'] as string);
        console.log(JSON.stringify(res, null, 2));
        if (!res.ok) process.exitCode = 2;
      }
    )
    .command(
      'add-file',
      'Add encrypted file to a chain',
      (y: Argv) =>
        y
          .option('chain-id', { type: 'string', demandOption: true })
          .option('file', { type: 'string', demandOption: true })
          .option('owner-address', { type: 'string', demandOption: true })
          .option('owner-secret-b64', { type: 'string', demandOption: true })
          .option('visible-to-b64', { type: 'array', demandOption: true, describe: 'List of ed25519 public keys base64' })
          .option('metadata-json', { type: 'string', demandOption: false }),
      async (args: any) => {
        const fileBytes = loadBytes(args['file'] as string);
        const metadata = args['metadata-json'] ? JSON.parse(args['metadata-json'] as string) : undefined;
        const res = await addFile({
          chainId: args['chain-id'] as string,
          fileBytes,
          ownerAddress: args['owner-address'] as string,
          ownerEd25519SecretKeyBase64: args['owner-secret-b64'] as string,
          visibleToEd25519PublicKeysBase64: (args['visible-to-b64'] as string[]) ?? [],
          metadata,
        });
        console.log(JSON.stringify(res, null, 2));
      }
    )
    .command(
      'transfer',
      'Transfer custody to next owner',
      (y: Argv) =>
        y
          .option('chain-id', { type: 'string', demandOption: true })
          .option('from-secret-b64', { type: 'string', demandOption: true })
          .option('to-address', { type: 'string', demandOption: true })
          .option('to-pubkey-b64', { type: 'string', demandOption: true })
          .option('note', { type: 'string', demandOption: false }),
      async (args: any) => {
        const res = await transferCustody({
          chainId: args['chain-id'] as string,
          fromOwnerEd25519SecretKeyBase64: args['from-secret-b64'] as string,
          toOwnerAddress: args['to-address'] as string,
          toOwnerEd25519PublicKeyBase64: args['to-pubkey-b64'] as string,
          note: args['note'] as string | undefined,
        });
        console.log(JSON.stringify(res, null, 2));
      }
    )
    .command(
      'fetch-latest',
      'Fetch and decrypt the latest file visible to a viewer key',
      (y: Argv) =>
        y
          .option('chain-id', { type: 'string', demandOption: true })
          .option('viewer-secret-b64', { type: 'string', demandOption: true })
          .option('out', { type: 'string', demandOption: false, describe: 'Output file path; if omitted, base64 to stdout' }),
      async (args: any) => {
        const res = await fetchLatestVisibleFile({
          chainId: args['chain-id'] as string,
          viewerEd25519SecretKeyBase64: args['viewer-secret-b64'] as string,
        });
        const outPath = args['out'] as string | undefined;
        if (outPath) {
          const fs = await import('fs');
          fs.writeFileSync(outPath, Buffer.from(res.fileBytes));
          console.log(JSON.stringify({ chainId: res.chainId, entryIndex: res.entryIndex, output: outPath, metadata: res.metadata }, null, 2));
        } else {
          console.log(JSON.stringify({
            chainId: res.chainId,
            entryIndex: res.entryIndex,
            fileBase64: Buffer.from(res.fileBytes).toString('base64'),
            metadata: res.metadata,
          }, null, 2));
        }
      }
    )
    .demandCommand(1)
    .strict()
    .help().argv;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});


