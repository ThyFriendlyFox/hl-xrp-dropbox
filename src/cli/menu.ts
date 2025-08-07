import { prompt } from 'enquirer';
import chalk from 'chalk';
import { generateEd25519Keypair, toBase64 } from '../utils/crypto';
import { createChain, addFile, transferCustody, fetchLatestVisibleFile, verifyChainFromLedger } from '../core/chain';
import { readFileSync, writeFileSync } from 'fs';

export async function startMenu() {
  console.log(chalk.green('HL-XRP Interactive Menu'));
  while (true) {
    const { action } = await prompt<{ action: string }>({
      type: 'select',
      name: 'action',
      message: 'Choose an action',
      choices: [
        'Keygen',
        'Create Chain',
        'Add File',
        'Transfer Custody',
        'Fetch Latest (Viewer)',
        'Verify Chain (Ledger)',
        'Exit',
      ],
    });
    if (action === 'Exit') break;
    try {
      if (action === 'Keygen') {
        const kp = generateEd25519Keypair();
        console.log(JSON.stringify({ publicKeyBase64: toBase64(kp.publicKey), secretKeyBase64: toBase64(kp.secretKey) }, null, 2));
      } else if (action === 'Create Chain') {
        const a = await prompt<{ chainId: string; ownerAddress: string; ownerPubB64: string }>([
          { type: 'input', name: 'chainId', message: 'Chain ID' },
          { type: 'input', name: 'ownerAddress', message: 'Owner XRPL Address' },
          { type: 'input', name: 'ownerPubB64', message: 'Owner ed25519 Public Key (base64)' },
        ]);
        const res = await createChain({ chainId: a.chainId, initialOwnerAddress: a.ownerAddress, initialOwnerEd25519PublicKeyBase64: a.ownerPubB64 });
        console.log(JSON.stringify(res, null, 2));
      } else if (action === 'Add File') {
        const a = await prompt<{ chainId: string; file: string; ownerAddress: string; ownerSecretB64: string; visibleTo: string; metadata: string }>([
          { type: 'input', name: 'chainId', message: 'Chain ID' },
          { type: 'input', name: 'file', message: 'File path' },
          { type: 'input', name: 'ownerAddress', message: 'Owner XRPL Address' },
          { type: 'input', name: 'ownerSecretB64', message: 'Owner ed25519 Secret Key (base64)' },
          { type: 'input', name: 'visibleTo', message: 'Viewer ed25519 public keys (base64, comma-separated)' },
          { type: 'input', name: 'metadata', message: 'Metadata JSON (optional)', initial: '' },
        ]);
        const visible = a.visibleTo.split(',').map((s) => s.trim()).filter((s) => !!s);
        const bytes = new Uint8Array(readFileSync(a.file));
        const metadata = a.metadata ? JSON.parse(a.metadata) : undefined;
        const res = await addFile({ chainId: a.chainId, fileBytes: bytes, ownerAddress: a.ownerAddress, ownerEd25519SecretKeyBase64: a.ownerSecretB64, visibleToEd25519PublicKeysBase64: visible, metadata });
        console.log(JSON.stringify(res, null, 2));
      } else if (action === 'Transfer Custody') {
        const a = await prompt<{ chainId: string; fromSecretB64: string; toAddress: string; toPubB64: string; note: string }>([
          { type: 'input', name: 'chainId', message: 'Chain ID' },
          { type: 'input', name: 'fromSecretB64', message: 'From ed25519 Secret Key (base64)' },
          { type: 'input', name: 'toAddress', message: 'To XRPL Address' },
          { type: 'input', name: 'toPubB64', message: 'To ed25519 Public Key (base64)' },
          { type: 'input', name: 'note', message: 'Note (optional)', initial: '' },
        ]);
        const res = await transferCustody({ chainId: a.chainId, fromOwnerEd25519SecretKeyBase64: a.fromSecretB64, toOwnerAddress: a.toAddress, toOwnerEd25519PublicKeyBase64: a.toPubB64, note: a.note || undefined });
        console.log(JSON.stringify(res, null, 2));
      } else if (action === 'Fetch Latest (Viewer)') {
        const a = await prompt<{ chainId: string; viewerSecretB64: string; out: string }>([
          { type: 'input', name: 'chainId', message: 'Chain ID' },
          { type: 'input', name: 'viewerSecretB64', message: 'Viewer ed25519 Secret Key (base64)' },
          { type: 'input', name: 'out', message: 'Output file (optional)', initial: '' },
        ]);
        const res = await fetchLatestVisibleFile({ chainId: a.chainId, viewerEd25519SecretKeyBase64: a.viewerSecretB64 });
        if (a.out) {
          writeFileSync(a.out, Buffer.from(res.fileBytes));
          console.log(JSON.stringify({ chainId: res.chainId, entryIndex: res.entryIndex, output: a.out, metadata: res.metadata }, null, 2));
        } else {
          console.log(JSON.stringify({ chainId: res.chainId, entryIndex: res.entryIndex, fileBase64: Buffer.from(res.fileBytes).toString('base64'), metadata: res.metadata }, null, 2));
        }
      } else if (action === 'Verify Chain (Ledger)') {
        const a = await prompt<{ chainId: string }>([{ type: 'input', name: 'chainId', message: 'Chain ID' }]);
        const res = await verifyChainFromLedger(a.chainId);
        console.log(JSON.stringify(res, null, 2));
      }
    } catch (e: any) {
      console.error(chalk.red(e.message));
    }
  }
}


