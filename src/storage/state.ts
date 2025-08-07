import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'fs';
import { loadEnv } from '../utils/env';

export type ChainState = {
  chainId: string;
  // Array of custody entries; each entry is one hop in the chain
  entries: CustodyEntry[];
};

export type CustodyEntry = {
  index: number; // 0-based hop
  ownerAddress: string; // XRPL classic address
  ownerEd25519PublicKeyBase64: string; // used for encryption visibility downstream
  fileCid: string; // IPFS CID (encrypted payload stored)
  metadataCid?: string; // IPFS CID for metadata JSON (optional)
  timestampMs: number;
  previousEntryTxHash?: string; // on-ledger linking
  txHash?: string; // transaction hash for this hop
};

export type LocalState = {
  chains: Record<string, ChainState>;
};

function ensureStateDir(): string {
  const env = loadEnv();
  if (!existsSync(env.stateDir)) mkdirSync(env.stateDir, { recursive: true });
  return env.stateDir;
}

function getStatePath(): string {
  const dir = ensureStateDir();
  return `${dir}/state.json`;
}

export function readState(): LocalState {
  const path = getStatePath();
  if (!existsSync(path)) return { chains: {} };
  return JSON.parse(readFileSync(path, 'utf8')) as LocalState;
}

export function writeState(state: LocalState): void {
  const path = getStatePath();
  writeFileSync(path, JSON.stringify(state, null, 2), 'utf8');
}

export function upsertChain(chain: ChainState): void {
  const state = readState();
  state.chains[chain.chainId] = chain;
  writeState(state);
}

export function getChain(chainId: string): ChainState | undefined {
  return readState().chains[chainId];
}


