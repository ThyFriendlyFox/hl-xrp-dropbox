import { create } from 'ipfs-http-client';
import { loadEnv } from '../utils/env';
import { createHash } from 'crypto';
import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'fs';

export type IpfsAddResult = {
  cid: string;
  size: number;
};

export function createIpfsClient() {
  const env = loadEnv();
  const headers: Record<string, string> = {};
  if (env.ipfsAuthHeader) headers['Authorization'] = env.ipfsAuthHeader;
  return create({ url: env.ipfsEndpoint, headers });
}

export async function ipfsAddBytes(data: Uint8Array): Promise<IpfsAddResult> {
  if (process.env.BENCH_MOCK === '1') {
    const env = loadEnv();
    const dir = `${env.stateDir}/ipfs`;
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    const hash = createHash('sha256').update(Buffer.from(data)).digest('hex');
    const path = `${dir}/${hash}.bin`;
    writeFileSync(path, Buffer.from(data));
    return { cid: `mock-${hash}`, size: data.length };
  }
  const client = createIpfsClient();
  const res = await client.add(data);
  return { cid: res.cid.toString(), size: Number(res.size ?? 0) };
}

export async function ipfsGetBytes(cid: string): Promise<Uint8Array> {
  if (process.env.BENCH_MOCK === '1' && cid.startsWith('mock-')) {
    const env = loadEnv();
    const dir = `${env.stateDir}/ipfs`;
    const hash = cid.replace('mock-', '');
    const path = `${dir}/${hash}.bin`;
    return new Uint8Array(readFileSync(path));
  }
  const client = createIpfsClient();
  const chunks: Uint8Array[] = [];
  for await (const chunk of client.cat(cid)) {
    chunks.push(chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk));
  }
  const length = chunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(length);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}


