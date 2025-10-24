# Robust CDN Shared Library

Shared utilities for Robust CDN actions, including binary protocol implementation.

## Overview

This package contains common code shared between the publish action and migration tool to ensure consistent implementation of the Robust CDN binary protocol.

## Binary Protocol

The library implements the binary protocol specification for uploading content blobs to Robust CDN.

### Protocol Format

Upload format:
```
[hash(32) + uncompressed_size(4) + compressed_size(4) + data]... repeated
```

Where:
- **hash**: 32-byte BLAKE2B hash (raw bytes, not hex)
- **uncompressed_size**: 4-byte little-endian uint32
- **compressed_size**: 4-byte little-endian uint32 (0 if uncompressed, actual size if ZStd compressed)
- **data**: File data (compressed or uncompressed)

### Usage

```typescript
import { buildBlobBatch, createBatches, BlobEntry } from '@robust-cdn-actions/shared';

// Prepare blobs
const blobs: BlobEntry[] = [
  {
    hash: '01674A736E34F6BCA8D9C141197E22BEE9A382B7D0DF9812AED3C03D769BE53F',
    data: compressedData,
    uncompressedSize: 1024,
    compressedSize: 512  // 0 if uncompressed
  }
];

// Create batches (max 50 MB per batch)
const batches = createBatches(blobs, 50 * 1024 * 1024);

// Build binary data for each batch
for (const batch of batches) {
  const binaryData = buildBlobBatch(batch);
  // Upload binaryData...
}
```

## API Reference

### `BlobEntry`

```typescript
interface BlobEntry {
  hash: string;              // Hex BLAKE2B hash (64 chars)
  data: Buffer;              // File data (compressed or uncompressed)
  uncompressedSize: number;  // Size before compression
  compressedSize: number;    // 0 if uncompressed, actual size if compressed
}
```

### `buildBlobBatch(blobs: BlobEntry[]): Buffer`

Builds a binary buffer from blob entries according to the protocol specification.

### `createBatches(blobs: BlobEntry[], maxBatchSize?: number): BlobEntry[][]`

Splits blobs into batches ensuring each batch doesn't exceed `maxBatchSize` (default: 50 MB).

### `calculateBatchSize(blobs: BlobEntry[]): number`

Calculates the total size of a batch in bytes.

## See Also

- [BINARY-PROTOCOL.md](../../robust-cdn-cf/docs/BINARY-PROTOCOL.md) - Full protocol specification
- [Publish Action](../publish/README.md) - Publishing new builds
- [Migration Tool](../migrate/README.md) - Migrating between CDN instances
