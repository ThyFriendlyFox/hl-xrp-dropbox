import * as nacl from 'tweetnacl';
import * as ed2curve from 'ed2curve';
import { createHash } from 'crypto';

export type EncryptedPayload = {
  nonce: string; // base64
  ciphertext: string; // base64
  senderPublicKey: string; // base64 ed25519
};

export function sha256(data: Uint8Array | string): Uint8Array {
  const hash = createHash('sha256');
  if (typeof data === 'string') hash.update(Buffer.from(data));
  else hash.update(Buffer.from(data));
  return new Uint8Array(hash.digest());
}

export function generateEd25519Keypair(): { publicKey: Uint8Array; secretKey: Uint8Array } {
  return nacl.sign.keyPair();
}

export function encryptForRecipient(
  plaintext: Uint8Array,
  senderSecretKeyEd25519: Uint8Array,
  recipientPublicKeyEd25519: Uint8Array
): EncryptedPayload {
  const senderCurve = ed2curve.convertSecretKey(senderSecretKeyEd25519);
  const recipientCurve = ed2curve.convertPublicKey(recipientPublicKeyEd25519);
  if (!senderCurve || !recipientCurve) throw new Error('Key conversion to curve25519 failed');

  const nonce = nacl.randomBytes(nacl.box.nonceLength);
  const ciphertext = nacl.box(plaintext, nonce, recipientCurve, senderCurve);
  return {
    nonce: Buffer.from(nonce).toString('base64'),
    ciphertext: Buffer.from(ciphertext).toString('base64'),
    senderPublicKey: Buffer.from(nacl.sign.keyPair.fromSecretKey(senderSecretKeyEd25519).publicKey).toString('base64'),
  };
}

export function decryptFromSender(
  payload: EncryptedPayload,
  recipientSecretKeyEd25519: Uint8Array,
  senderPublicKeyEd25519Base64?: string
): Uint8Array {
  const recipientCurve = ed2curve.convertSecretKey(recipientSecretKeyEd25519);
  const nonce = Buffer.from(payload.nonce, 'base64');
  const ciphertext = Buffer.from(payload.ciphertext, 'base64');
  const senderEd25519 = senderPublicKeyEd25519Base64
    ? Buffer.from(senderPublicKeyEd25519Base64, 'base64')
    : Buffer.from(payload.senderPublicKey, 'base64');
  const senderCurve = ed2curve.convertPublicKey(new Uint8Array(senderEd25519));
  if (!recipientCurve || !senderCurve) throw new Error('Key conversion to curve25519 failed');
  const plaintext = nacl.box.open(new Uint8Array(ciphertext), new Uint8Array(nonce), senderCurve, recipientCurve);
  if (!plaintext) throw new Error('Decryption failed');
  return plaintext;
}

export function concatBytes(...arrays: Uint8Array[]): Uint8Array {
  const length = arrays.reduce((acc, a) => acc + a.length, 0);
  const out = new Uint8Array(length);
  let offset = 0;
  for (const arr of arrays) {
    out.set(arr, offset);
    offset += arr.length;
  }
  return out;
}

export function toBase64(data: Uint8Array): string {
  return Buffer.from(data).toString('base64');
}

export function fromBase64(data: string): Uint8Array {
  return new Uint8Array(Buffer.from(data, 'base64'));
}


