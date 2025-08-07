import dotenv from 'dotenv';

dotenv.config();

export type FeeRequirementConfig = {
  issuer: string;
  currency: string;
  minBalance: string; // as decimal string
};

export type UsageFeeConfig = {
  destination: string;
  issuer: string;
  currency: string;
  amount: string; // as decimal string
};

export type EnvConfig = {
  xrplWsUrl: string;
  xrplSeed: string;
  xrplNetworkTimeoutMs: number;
  ipfsEndpoint: string;
  ipfsAuthHeader?: string | undefined;
  feeRequirement?: FeeRequirementConfig | undefined;
  usageFee?: UsageFeeConfig | undefined;
  stateDir: string;
};

function requireEnv(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export function loadEnv(): EnvConfig {
  const xrplWsUrl = requireEnv('XRPL_WS_URL', 'wss://s.altnet.rippletest.net:51233');
  const xrplSeed = requireEnv('XRPL_SEED');
  const xrplNetworkTimeoutMs = Number(process.env.XRPL_TIMEOUT_MS ?? '20000');

  const ipfsEndpoint = requireEnv('IPFS_ENDPOINT', 'https://ipfs.infura.io:5001');
  const ipfsProjectId = process.env.IPFS_PROJECT_ID;
  const ipfsProjectSecret = process.env.IPFS_PROJECT_SECRET;
  const ipfsAuthHeader = ipfsProjectId && ipfsProjectSecret
    ? 'Basic ' + Buffer.from(`${ipfsProjectId}:${ipfsProjectSecret}`).toString('base64')
    : process.env.IPFS_AUTH_HEADER;

  const feeRequirement: FeeRequirementConfig | undefined = process.env.FEE_REQUIRED_ISSUER && process.env.FEE_REQUIRED_CURRENCY && process.env.FEE_MIN_BALANCE
    ? {
        issuer: process.env.FEE_REQUIRED_ISSUER!,
        currency: process.env.FEE_REQUIRED_CURRENCY!,
        minBalance: process.env.FEE_MIN_BALANCE!,
      }
    : undefined;

  const usageFee: UsageFeeConfig | undefined = process.env.FEE_DESTINATION && process.env.FEE_ISSUER && process.env.FEE_CURRENCY && process.env.FEE_AMOUNT
    ? {
        destination: process.env.FEE_DESTINATION!,
        issuer: process.env.FEE_ISSUER!,
        currency: process.env.FEE_CURRENCY!,
        amount: process.env.FEE_AMOUNT!,
      }
    : undefined;

  const stateDir = process.env.STATE_DIR ?? `${process.cwd()}/.hlxrp`;

  return {
    xrplWsUrl,
    xrplSeed,
    xrplNetworkTimeoutMs,
    ipfsEndpoint,
    ipfsAuthHeader,
    feeRequirement,
    usageFee,
    stateDir,
  };
}


