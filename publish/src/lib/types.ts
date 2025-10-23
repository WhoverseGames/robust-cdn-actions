export interface PublishOptions {
  cdnUrl: string;
  forkName: string;
  publishToken: string;
  version: string;
  engineVersion: string;
  clientZipPath: string;
  serverBuilds: ServerBuild[];
  maxBatchSizeMB?: number;
  maxConcurrentUploads?: number;
  onProgress?: (event: ProgressEvent) => void;
}

export interface ServerBuild {
  platform: string;
  path: string;
}

export interface FileEntry {
  path: string;
  hash: string;
  size: number;
  data: Buffer;
}

export interface StartPublishRequest {
  version: string;
  engineVersion: string;
  files: Array<{
    path: string;
    hash: string;
    size: number;
  }>;
  serverBuilds: Array<{
    platform: string;
    fileName: string;
  }>;
}

export interface StartPublishResponse {
  uploadId: string;
  missingHashes: string[];
  totalFiles: number;
}

export interface BlobBatchResponse {
  receivedCount: number;
}

export interface ServerBuildResponse {
  received: boolean;
}

export interface FinishPublishRequest {
  uploadId: string;
}

export interface FinishPublishResponse {
  available: boolean;
  uploadId: string;
}

export interface PublishResult {
  uploadId: string;
  totalFiles: number;
  uploadedFiles: number;
  deduplicatedFiles: number;
}

export type ProgressEvent =
  | { type: 'extract-start'; zipPath: string }
  | { type: 'extract-complete'; fileCount: number }
  | { type: 'hash-progress'; current: number; total: number }
  | { type: 'hash-complete'; fileCount: number }
  | { type: 'publish-start'; totalFiles: number; missingFiles: number }
  | { type: 'batch-upload-start'; batchNumber: number; fileCount: number; sizeMB: number }
  | { type: 'batch-upload-complete'; batchNumber: number }
  | { type: 'server-build-upload'; platform: string }
  | { type: 'publish-complete'; result: PublishResult };
