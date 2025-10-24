/**
 * Binary Protocol Utilities for Robust CDN
 *
 * Implements the binary protocol specification for uploading and downloading
 * content blobs. See BINARY-PROTOCOL.md for full specification.
 */

export interface BlobEntry {
  hash: string;              // Hex BLAKE2B hash (64 chars)
  data: Buffer;              // File data (compressed or uncompressed)
  uncompressedSize: number;  // Size before compression
  compressedSize: number;    // 0 if uncompressed, actual size if compressed
}

/**
 * Build a blob batch for upload according to the binary protocol.
 *
 * Format: [hash(32) + uncompressed_size(4) + compressed_size(4) + data]... repeated
 *
 * @param blobs Array of blob entries to encode
 * @returns Binary buffer ready for upload
 */
export function buildBlobBatch(blobs: BlobEntry[]): Buffer {
  const chunks: Buffer[] = [];

  for (const blob of blobs) {
    // Convert hex hash to 32-byte buffer
    const hashBytes = Buffer.from(blob.hash, 'hex');
    if (hashBytes.length !== 32) {
      throw new Error(`Invalid hash length: ${blob.hash} (expected 64 hex chars / 32 bytes)`);
    }

    // Uncompressed size (4 bytes, little-endian)
    const uncompressedSizeBuffer = Buffer.alloc(4);
    uncompressedSizeBuffer.writeUInt32LE(blob.uncompressedSize, 0);

    // Compressed size (4 bytes, little-endian)
    // 0 = uncompressed, >0 = ZStd compressed
    const compressedSizeBuffer = Buffer.alloc(4);
    compressedSizeBuffer.writeUInt32LE(blob.compressedSize, 0);

    chunks.push(hashBytes);
    chunks.push(uncompressedSizeBuffer);
    chunks.push(compressedSizeBuffer);
    chunks.push(blob.data);
  }

  return Buffer.concat(chunks);
}

/**
 * Calculate the size of a blob batch in bytes
 *
 * @param blobs Array of blob entries
 * @returns Total size in bytes
 */
export function calculateBatchSize(blobs: BlobEntry[]): number {
  let size = 0;
  for (const blob of blobs) {
    // hash(32) + uncompressed_size(4) + compressed_size(4) + data
    size += 32 + 4 + 4 + blob.data.length;
  }
  return size;
}

/**
 * Create batches from blobs, ensuring each batch doesn't exceed maxBatchSize
 *
 * @param blobs Array of blob entries
 * @param maxBatchSize Maximum batch size in bytes (default: 50MB)
 * @returns Array of batches
 */
export function createBatches(blobs: BlobEntry[], maxBatchSize: number = 50 * 1024 * 1024): BlobEntry[][] {
  const batches: BlobEntry[][] = [];
  let currentBatch: BlobEntry[] = [];
  let currentBatchSize = 0;

  for (const blob of blobs) {
    // Calculate size of this entry: hash(32) + uncompressed_size(4) + compressed_size(4) + data
    const entrySize = 32 + 4 + 4 + blob.data.length;

    // If adding this blob would exceed the limit and we have blobs in current batch, start new batch
    if (currentBatchSize + entrySize > maxBatchSize && currentBatch.length > 0) {
      batches.push(currentBatch);
      currentBatch = [];
      currentBatchSize = 0;
    }

    currentBatch.push(blob);
    currentBatchSize += entrySize;
  }

  // Add the last batch if it has blobs
  if (currentBatch.length > 0) {
    batches.push(currentBatch);
  }

  return batches;
}
