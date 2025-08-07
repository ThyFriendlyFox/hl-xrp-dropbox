import xrpl, { Client, Wallet, xrpToDrops, type AccountInfoResponse, type Payment, type SubmitResponse, type TxResponse } from 'xrpl';
import { loadEnv, type UsageFeeConfig, type FeeRequirementConfig } from '../utils/env';
import { sha256 } from '../utils/crypto';

let clientSingleton: Client | null = null;
let walletSingleton: Wallet | null = null;

export function getClient(): Client {
  if (clientSingleton) return clientSingleton;
  const { xrplWsUrl } = loadEnv();
  clientSingleton = new Client(xrplWsUrl, { connectionTimeout: loadEnv().xrplNetworkTimeoutMs });
  return clientSingleton;
}

export async function ensureConnected(): Promise<Client> {
  const client = getClient();
  if (!client.isConnected()) await client.connect();
  return client;
}

export function getWallet(): Wallet {
  if (walletSingleton) return walletSingleton;
  const { xrplSeed } = loadEnv();
  walletSingleton = Wallet.fromSeed(xrplSeed);
  return walletSingleton;
}

export async function getAccountInfo(address?: string): Promise<AccountInfoResponse> {
  const client = await ensureConnected();
  const classicAddress = address ?? getWallet().address;
  return client.request({ command: 'account_info', account: classicAddress });
}

export async function submitPaymentXRP(destination: string, xrpAmount: string): Promise<TxResponse> {
  if (process.env.BENCH_MOCK === '1') {
    return { id: '0', type: 'response', result: { hash: `MOCK-${Date.now()}` } } as any;
  }
  const client = await ensureConnected();
  const wallet = getWallet();

  const prepared = await client.autofill({
    TransactionType: 'Payment',
    Account: wallet.address,
    Amount: xrpToDrops(xrpAmount),
    Destination: destination,
  } as Payment);
  const signed = wallet.sign(prepared);
  const res = await client.submitAndWait(signed.tx_blob);
  return res;
}

export async function submitPaymentIssuedToken(
  destination: string,
  issuer: string,
  currency: string,
  amountDecimal: string
): Promise<TxResponse> {
  if (process.env.BENCH_MOCK === '1') {
    return { id: '0', type: 'response', result: { hash: `MOCK-${Date.now()}` } } as any;
  }
  const client = await ensureConnected();
  const wallet = getWallet();

  const prepared = await client.autofill({
    TransactionType: 'Payment',
    Account: wallet.address,
    Amount: { currency, issuer, value: amountDecimal },
    Destination: destination,
  } as Payment);
  const signed = wallet.sign(prepared);
  const res = await client.submitAndWait(signed.tx_blob);
  return res;
}

export type TrustlineBalance = {
  currency: string;
  issuer: string;
  value: string;
};

export async function getTrustlines(address?: string): Promise<TrustlineBalance[]> {
  if (process.env.BENCH_MOCK === '1') {
    return [
      {
        currency: process.env.FEE_REQUIRED_CURRENCY ?? 'TOK',
        issuer: process.env.FEE_REQUIRED_ISSUER ?? 'rMOCK',
        value: process.env.FEE_MIN_BALANCE ?? '1000',
      },
    ];
  }
  const client = await ensureConnected();
  const account = address ?? getWallet().address;
  const res = await client.request({ command: 'account_lines', account });
  return (res.result.lines as any[]).map((l) => ({ currency: l.currency, issuer: l.account, value: l.balance }));
}

export async function checkMinBalance(requirement: FeeRequirementConfig): Promise<boolean> {
  const balances = await getTrustlines();
  const line = balances.find((b) => b.currency === requirement.currency && b.issuer === requirement.issuer);
  if (!line) return false;
  return Number(line.value) >= Number(requirement.minBalance);
}

export async function chargeUsageFeeIfConfigured(): Promise<TxResponse | null> {
  const env = loadEnv();
  if (!env.usageFee) return null;
  const fee = env.usageFee as UsageFeeConfig;
  const res = await submitPaymentIssuedToken(fee.destination, fee.issuer, fee.currency, fee.amount);
  return res;
}

function toHex(str: string): string {
  return Buffer.from(str, 'utf8').toString('hex').toUpperCase();
}

export type AnchorPayload = {
  ns: 'hlxrp';
  v: number;
  kind: 'entry';
  chainId: string;
  entryIndex: number;
  fileCid: string;
  metadataCid?: string;
  prevTx?: string;
  ownerAddress: string;
  timestampMs: number;
  payloadHash: string; // hex
};

export async function submitAnchorMemo(payload: Omit<AnchorPayload, 'payloadHash'>): Promise<TxResponse> {
  if (process.env.BENCH_MOCK === '1') {
    return { id: '0', type: 'response', result: { hash: `MOCK-${Date.now()}` } } as any;
  }
  const json = JSON.stringify(payload);
  const hashHex = Buffer.from(sha256(json)).toString('hex');
  const withHash: AnchorPayload = { ...payload, payloadHash: hashHex };
  const wallet = getWallet();
  const client = await ensureConnected();
  const Memos = [
    {
      Memo: {
        MemoType: toHex('application/json'),
        MemoFormat: toHex('hlxrp/anchor'),
        MemoData: toHex(JSON.stringify(withHash)),
      },
    },
  ];
  const prepared = await client.autofill({
    TransactionType: 'Payment',
    Account: wallet.address,
    Amount: '1', // 1 drop to self
    Destination: wallet.address,
    Memos,
  } as any);
  const signed = wallet.sign(prepared);
  const res = await client.submitAndWait(signed.tx_blob);
  return res;
}

export type AnchorRecord = AnchorPayload & { txHash: string; ledgerIndex: number };

export async function fetchAnchorsByChainId(chainId: string): Promise<AnchorRecord[]> {
  if (process.env.BENCH_MOCK === '1') {
    return [];
  }
  const client = await ensureConnected();
  const account = getWallet().address;
  const anchors: AnchorRecord[] = [];
  let marker: any = undefined;
  do {
    const res: any = await client.request({
      command: 'account_tx',
      account,
      limit: 200,
      marker,
      forward: true,
    });
    marker = res.result.marker;
    for (const tx of res.result.transactions ?? []) {
      const txObj = tx.tx;
      const memos = txObj.Memos as any[] | undefined;
      if (!memos) continue;
      for (const m of memos) {
        const memo = m.Memo;
        if (!memo?.MemoFormat || !memo?.MemoData) continue;
        const format = Buffer.from(memo.MemoFormat, 'hex').toString('utf8');
        if (format !== 'hlxrp/anchor') continue;
        try {
          const jsonStr = Buffer.from(memo.MemoData, 'hex').toString('utf8');
          const payload = JSON.parse(jsonStr) as AnchorPayload;
          if (payload.ns === 'hlxrp' && payload.kind === 'entry' && payload.chainId === chainId) {
            anchors.push({ ...payload, txHash: tx.tx.hash, ledgerIndex: tx.tx.ledger_index });
          }
        } catch (_) {}
      }
    }
  } while (marker);
  anchors.sort((a, b) => a.entryIndex - b.entryIndex);
  return anchors;
}


