export interface MigrateOptions {
  sourceCdnUrl: string;
  sourceForkName: string;
  targetCdnUrl: string;
  targetForkName: string;
  targetPublishToken: string;
  versionFilter: VersionFilter;
  dryRun?: boolean;
  onProgress?: (event: ProgressEvent) => void;
}

export type VersionFilter =
  | { type: 'all' }
  | { type: 'last'; count: number }
  | { type: 'specific'; versions: string[] };

export interface ServerManifest {
  builds: {
    [versionHash: string]: {
      time: string;
      client: {
        url: string;
        sha256: string;
      };
      server: {
        [platform: string]: {
          url: string;
          sha256: string;
          size: number;
        };
      };
    };
  };
}

export interface ClientManifestEntry {
  hash: string;
  path: string;
}

export interface DownloadedVersion {
  version: string;
  engineVersion: string;
  clientFiles: Array<{
    path: string;
    hash: string;
    data: Buffer;
    uncompressedSize: number;
    compressedSize: number;
  }>;
  serverBuilds: Array<{
    platform: string;
    data: Buffer;
  }>;
}

export type ProgressEvent =
  | { type: 'fetch-manifest' }
  | { type: 'manifest-fetched'; totalVersions: number; selectedVersions: number }
  | { type: 'version-start'; version: string; index: number; total: number }
  | { type: 'download-client-manifest'; version: string }
  | { type: 'download-client-files'; version: string; fileCount: number }
  | { type: 'download-client-file'; version: string; current: number; total: number }
  | { type: 'download-server-build'; version: string; platform: string }
  | { type: 'version-downloaded'; version: string; clientFiles: number; serverBuilds: number }
  | { type: 'upload-start'; version: string; totalBatches: number }
  | { type: 'upload-batch'; version: string; batchNumber: number; totalBatches: number; fileCount: number; sizeMB: number }
  | { type: 'upload-complete'; version: string; uploaded: number; deduplicated: number }
  | { type: 'migration-complete'; totalVersions: number };
