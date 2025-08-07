import { runStep, persistBenchResult, type BenchSuiteResult } from './core';
import { generateEd25519Keypair, toBase64 } from '../utils/crypto';
import { createChain, addFile, transferCustody, fetchLatestVisibleFile, verifyChainFromLedger } from '../core/chain';

export async function runLiveSuite() {
  delete process.env.BENCH_MOCK;
  const steps = [] as any[];
  const kpA = generateEd25519Keypair();
  const kpB = generateEd25519Keypair();
  const chainId = `live-${Date.now()}`;
  steps.push(await runStep('keygen', async () => ({ A: toBase64(kpA.publicKey), B: toBase64(kpB.publicKey) })));
  steps.push(
    await runStep('create-chain', async () => {
      const res = await createChain({ chainId, initialOwnerAddress: process.env.BENCH_OWNER_ADDR ?? 'rOWNER', initialOwnerEd25519PublicKeyBase64: toBase64(kpA.publicKey) });
      return res as any;
    })
  );
  steps.push(
    await runStep('add-file', async () => {
      const bytes = new TextEncoder().encode('hello world');
      const res = await addFile({ chainId, fileBytes: bytes, ownerAddress: process.env.BENCH_OWNER_ADDR ?? 'rOWNER', ownerEd25519SecretKeyBase64: toBase64(kpA.secretKey), visibleToEd25519PublicKeysBase64: [toBase64(kpA.publicKey), toBase64(kpB.publicKey)], metadata: { live: true } });
      return res as any;
    })
  );
  steps.push(
    await runStep('transfer', async () => {
      const res = await transferCustody({ chainId, fromOwnerEd25519SecretKeyBase64: toBase64(kpA.secretKey), toOwnerAddress: process.env.BENCH_TO_ADDR ?? 'rTO', toOwnerEd25519PublicKeyBase64: toBase64(kpB.publicKey) });
      return res as any;
    })
  );
  steps.push(
    await runStep('fetch-latest', async () => {
      const res = await fetchLatestVisibleFile({ chainId, viewerEd25519SecretKeyBase64: toBase64(kpB.secretKey) });
      return { entryIndex: res.entryIndex, size: res.fileBytes.length } as any;
    })
  );
  steps.push(await runStep('verify-ledger', async () => (await verifyChainFromLedger(chainId)) as any));

  const totalMs = steps.reduce((a, s) => a + s.durationMs, 0);
  const ok = steps.every((s) => s.ok);
  const result: BenchSuiteResult = { suite: 'live', steps, totalMs, ok };
  persistBenchResult('live', result);
  if (!ok) process.exit(2);
}

if (require.main === module) {
  runLiveSuite().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}


