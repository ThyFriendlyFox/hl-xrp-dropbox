export type ChainCreateRequest = {
  chainId: string; // unique identifier for cert chain (e.g., heat number)
  initialOwnerAddress: string; // XRPL classic address
  initialOwnerEd25519PublicKeyBase64: string;
};

export type ChainCreateResult = {
  chainId: string;
};

export type FileAddRequest = {
  chainId: string;
  fileBytes: Uint8Array;
  ownerAddress: string;
  ownerEd25519SecretKeyBase64: string; // used to encrypt for next owners
  visibleToEd25519PublicKeysBase64: string[]; // downstream visibility keys
  metadata?: Record<string, unknown>;
};

export type FileAddResult = {
  chainId: string;
  entryIndex: number;
  fileCid: string;
  metadataCid?: string | undefined;
  txHash?: string | undefined;
};

export type TransferRequest = {
  chainId: string;
  fromOwnerEd25519SecretKeyBase64: string;
  toOwnerAddress: string;
  toOwnerEd25519PublicKeyBase64: string;
  note?: string | undefined;
};

export type TransferResult = {
  chainId: string;
  entryIndex: number;
  txHash?: string | undefined;
};


