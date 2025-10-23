import { createHash } from 'crypto';

export function blake2bHash(data: Buffer): string {
  const hash = createHash('blake2b512');
  hash.update(data);
  return hash.digest('hex').substring(0, 64).toUpperCase();
}

export function hexToBytes(hex: string): Buffer {
  return Buffer.from(hex, 'hex');
}
