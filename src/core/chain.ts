import { ChargeableActionGuard } from './guard';
import type { ChainCreateRequest, ChainCreateResult, FileAddRequest, FileAddResult, TransferRequest, TransferResult } from './models';
import { getChain, upsertChain } from '../storage/state';
import type { CustodyEntry } from '../storage/state';
import { ipfsAddBytes, ipfsGetBytes } from '../services/ipfs';
import { fromBase64, encryptForRecipient, decryptFromSender } from '../utils/crypto';
import { getWallet, submitAnchorMemo, fetchAnchorsByChainId } from '../services/xrp';

function ensureChainExists(req: ChainCreateRequest): ChainCreateResult {
  const exists = getChain(req.chainId);
  if (exists) return { chainId: req.chainId };
  const initialEntry: CustodyEntry[] = [];
  upsertChain({ chainId: req.chainId, entries: initialEntry });
  return { chainId: req.chainId };
}

export async function createChain(req: ChainCreateRequest): Promise<ChainCreateResult> {
  return ChargeableActionGuard.wrap('createChain', async () => ensureChainExists(req));
}

export async function addFile(req: FileAddRequest): Promise<FileAddResult> {
  return ChargeableActionGuard.wrap('addFile', async () => {
    const chain = getChain(req.chainId) ?? { chainId: req.chainId, entries: [] };
    const owner = req.ownerAddress;
    const senderSecretKey = fromBase64(req.ownerEd25519SecretKeyBase64);
    // Encrypt file for every downstream viewer key; store multi-recipient package (simple array)
    const multiRecipientPayload = [] as any[];
    for (const pubKeyBase64 of req.visibleToEd25519PublicKeysBase64) {
      const payload = encryptForRecipient(new Uint8Array(req.fileBytes), senderSecretKey, fromBase64(pubKeyBase64));
      multiRecipientPayload.push({ recipientPublicKey: pubKeyBase64, payload });
    }
    const filePackageBytes = new TextEncoder().encode(JSON.stringify({ type: 'encrypted-multi', entries: multiRecipientPayload }));
    const ipfsRes = await ipfsAddBytes(filePackageBytes);

    let metadataCid: string | undefined = undefined;
    if (req.metadata) {
      const metaBytes = new TextEncoder().encode(JSON.stringify(req.metadata));
      const metaRes = await ipfsAddBytes(metaBytes);
      metadataCid = metaRes.cid;
    }

    const newEntryBase = {
      index: chain.entries.length,
      ownerAddress: owner,
      ownerEd25519PublicKeyBase64: '',
      fileCid: ipfsRes.cid,
      timestampMs: Date.now(),
      previousEntryTxHash: chain.entries.length > 0 ? chain.entries[chain.entries.length - 1]?.txHash : undefined,
    } as Omit<CustodyEntry, 'metadataCid'> & Partial<Pick<CustodyEntry, 'metadataCid'>>;
    if (metadataCid) (newEntryBase as any).metadataCid = metadataCid;
    const newEntry: CustodyEntry = newEntryBase as CustodyEntry;
    chain.entries.push(newEntry);
    upsertChain(chain);
    // Anchor on-ledger
    const anchorBase: any = {
      ns: 'hlxrp',
      v: 1,
      kind: 'entry',
      chainId: chain.chainId,
      entryIndex: newEntry.index,
      fileCid: newEntry.fileCid,
      ownerAddress: newEntry.ownerAddress,
      timestampMs: newEntry.timestampMs,
    };
    if (metadataCid) anchorBase.metadataCid = metadataCid;
    if (newEntry.previousEntryTxHash) anchorBase.prevTx = newEntry.previousEntryTxHash;
    const anchorRes = await submitAnchorMemo(anchorBase);
    if ((anchorRes as any).result?.hash) newEntry.txHash = (anchorRes as any).result.hash as string;
    upsertChain(chain);
    return { chainId: chain.chainId, entryIndex: newEntry.index, fileCid: newEntry.fileCid, metadataCid, txHash: newEntry.txHash };
  });
}

export async function transferCustody(req: TransferRequest): Promise<TransferResult> {
  return ChargeableActionGuard.wrap('transferCustody', async () => {
    const chain = getChain(req.chainId);
    if (!chain) throw new Error(`Chain not found: ${req.chainId}`);
    const lastEntry = chain.entries[chain.entries.length - 1];
    if (!lastEntry) throw new Error('Cannot transfer custody from empty chain');
    const newEntryBase2 = {
      index: chain.entries.length,
      ownerAddress: req.toOwnerAddress,
      ownerEd25519PublicKeyBase64: req.toOwnerEd25519PublicKeyBase64,
      fileCid: lastEntry.fileCid,
      timestampMs: Date.now(),
      previousEntryTxHash: lastEntry.txHash,
    } as Omit<CustodyEntry, 'metadataCid'> & Partial<Pick<CustodyEntry, 'metadataCid'>>;
    if (lastEntry.metadataCid) (newEntryBase2 as any).metadataCid = lastEntry.metadataCid;
    const newEntry: CustodyEntry = newEntryBase2 as CustodyEntry;
    chain.entries.push(newEntry);
    upsertChain(chain);
    const anchorBase2: any = {
      ns: 'hlxrp',
      v: 1,
      kind: 'entry',
      chainId: chain.chainId,
      entryIndex: newEntry.index,
      fileCid: newEntry.fileCid,
      ownerAddress: newEntry.ownerAddress,
      timestampMs: newEntry.timestampMs,
    };
    if (newEntry.metadataCid) anchorBase2.metadataCid = newEntry.metadataCid;
    if (newEntry.previousEntryTxHash) anchorBase2.prevTx = newEntry.previousEntryTxHash;
    const anchorRes = await submitAnchorMemo(anchorBase2);
    if ((anchorRes as any).result?.hash) newEntry.txHash = (anchorRes as any).result.hash as string;
    upsertChain(chain);
    return { chainId: chain.chainId, entryIndex: newEntry.index, txHash: newEntry.txHash };
  });
}

export type FetchLatestVisibleRequest = {
  chainId: string;
  viewerEd25519SecretKeyBase64: string;
};

export type FetchLatestVisibleResult = {
  chainId: string;
  entryIndex: number;
  fileBytes: Uint8Array;
  metadata?: Record<string, unknown>;
};

export async function fetchLatestVisibleFile(req: FetchLatestVisibleRequest): Promise<FetchLatestVisibleResult> {
  return ChargeableActionGuard.wrap('fetchLatestVisibleFile', async () => {
    // Reconstruct from ledger anchors if available
    const anchors = await fetchAnchorsByChainId(req.chainId);
    let chain = getChain(req.chainId);
    if (anchors.length > 0) {
      const entries = anchors.map((a) => {
        const base: any = {
          index: a.entryIndex,
          ownerAddress: a.ownerAddress,
          ownerEd25519PublicKeyBase64: '',
          fileCid: a.fileCid,
          timestampMs: a.timestampMs,
        };
        if (a.metadataCid) base.metadataCid = a.metadataCid;
        if (a.prevTx) base.previousEntryTxHash = a.prevTx;
        if (a.txHash) base.txHash = a.txHash;
        return base as CustodyEntry;
      });
      chain = { chainId: req.chainId, entries };
      upsertChain(chain);
    }
    if (!chain || chain.entries.length === 0) throw new Error('No entries');
    const viewerSecret = fromBase64(req.viewerEd25519SecretKeyBase64);
    const last = chain.entries[chain.entries.length - 1];
    if (!last) throw new Error('No last entry');
    const encBytes = await ipfsGetBytes(last.fileCid);
    const pkg = JSON.parse(new TextDecoder().decode(encBytes)) as { type: string; entries: any[] };
    if (pkg.type !== 'encrypted-multi') throw new Error('Unsupported package');
    let plaintext: Uint8Array | null = null;
    for (const e of pkg.entries) {
      try {
        plaintext = decryptFromSender(e.payload, viewerSecret);
        if (plaintext) break;
      } catch (_) {}
    }
    if (!plaintext) throw new Error('Viewer key cannot decrypt');
    let metadata: Record<string, unknown> | undefined;
    if (last.metadataCid) {
      const metaBytes = await ipfsGetBytes(last.metadataCid);
      metadata = JSON.parse(new TextDecoder().decode(metaBytes));
    }
    const result: any = { chainId: chain.chainId, entryIndex: last.index, fileBytes: plaintext };
    if (metadata) result.metadata = metadata;
    return result as FetchLatestVisibleResult;
  });
}

export function listChain(chainId: string): { chainId: string; entries: CustodyEntry[] } | null {
  const chain = getChain(chainId);
  if (!chain) return null;
  return chain;
}

export function showEntry(chainId: string, index: number): CustodyEntry | null {
  const chain = getChain(chainId);
  if (!chain) return null;
  return chain.entries[index] ?? null;
}

export async function verifyChainFromLedger(chainId: string): Promise<{
  chainId: string;
  ok: boolean;
  issues: string[];
  count: number;
}> {
  const anchors = await fetchAnchorsByChainId(chainId);
  const issues: string[] = [];
  if (anchors.length === 0) return { chainId, ok: false, issues: ['No anchors found'], count: 0 };
  anchors.forEach((a, i) => {
    if (a.entryIndex !== i) issues.push(`Non-sequential index at tx ${a.txHash}: expected ${i}, got ${a.entryIndex}`);
    if (i > 0) {
      const prev = anchors[i - 1];
      const prevHash = prev?.txHash;
      if (a.prevTx && prevHash && a.prevTx !== prevHash) issues.push(`Broken prevTx at index ${i}: prevTx=${a.prevTx} expected=${prevHash}`);
    }
  });
  return { chainId, ok: issues.length === 0, issues, count: anchors.length };
}


