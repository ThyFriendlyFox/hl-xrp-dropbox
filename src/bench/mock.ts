import { runStep, persistBenchResult, type BenchSuiteResult } from './core';
import { generateEd25519Keypair, toBase64 } from '../utils/crypto';
import { createChain, addFile, transferCustody, fetchLatestVisibleFile, verifyChainFromLedger } from '../core/chain';

export async function runMockSuite() {
  process.env.BENCH_MOCK = '1';
  const steps = [] as any[];
  const kpA = generateEd25519Keypair();
  const kpB = generateEd25519Keypair();
  const chainId = `mock-${Date.now()}`;
  steps.push(await runStep('keygen', async () => ({ A: toBase64(kpA.publicKey), B: toBase64(kpB.publicKey) })));
  steps.push(
    await runStep('create-chain', async () => {
      const res = await createChain({ chainId, initialOwnerAddress: 'rMOCKA', initialOwnerEd25519PublicKeyBase64: toBase64(kpA.publicKey) });
      return res as any;
    })
  );
  steps.push(
    await runStep('add-file', async () => {
      const bytes = new TextEncoder().encode('hello world');
      const res = await addFile({ chainId, fileBytes: bytes, ownerAddress: 'rMOCKA', ownerEd25519SecretKeyBase64: toBase64(kpA.secretKey), visibleToEd25519PublicKeysBase64: [toBase64(kpA.publicKey), toBase64(kpB.publicKey)], metadata: { mock: true } });
      return res as any;
    })
  );
  steps.push(
    await runStep('transfer', async () => {
      const res = await transferCustody({ chainId, fromOwnerEd25519SecretKeyBase64: toBase64(kpA.secretKey), toOwnerAddress: 'rMOCKB', toOwnerEd25519PublicKeyBase64: toBase64(kpB.publicKey) });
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
  const result: BenchSuiteResult = { suite: 'mock', steps, totalMs, ok };
  persistBenchResult('mock', result);
  if (!ok) process.exit(2);
}

if (require.main === module) {
  runMockSuite().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}


