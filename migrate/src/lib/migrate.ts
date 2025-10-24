import { MigrateOptions, DownloadedVersion, ProgressEvent } from './types';
import { SourceCDNClient } from './source-cdn-client';
import { TargetCDNClient } from './target-cdn-client';

export async function migrateCDN(options: MigrateOptions): Promise<{
  migratedVersions: number;
  totalUploaded: number;
  totalDeduplicated: number;
}> {
  const {
    sourceCdnUrl,
    sourceForkName,
    targetCdnUrl,
    targetForkName,
    targetPublishToken,
    versionFilter,
    dryRun = false,
    onProgress
  } = options;

  const emit = (event: ProgressEvent) => {
    if (onProgress) onProgress(event);
  };

  const sourceClient = new SourceCDNClient(sourceCdnUrl, sourceForkName);
  const targetClient = new TargetCDNClient(targetCdnUrl, targetForkName, targetPublishToken, emit);

  // Fetch server manifest
  emit({ type: 'fetch-manifest' });
  const serverManifest = await sourceClient.fetchServerManifest();

  // Get version list
  const allVersions = Object.keys(serverManifest.builds).sort((a, b) => {
    const timeA = new Date(serverManifest.builds[a].time).getTime();
    const timeB = new Date(serverManifest.builds[b].time).getTime();
    return timeB - timeA; // Most recent first
  });

  // Filter versions based on criteria
  let selectedVersions: string[];
  switch (versionFilter.type) {
    case 'all':
      selectedVersions = allVersions;
      break;
    case 'last':
      selectedVersions = allVersions.slice(0, versionFilter.count);
      break;
    case 'specific':
      selectedVersions = versionFilter.versions.filter(v => allVersions.includes(v));
      break;
  }

  emit({
    type: 'manifest-fetched',
    totalVersions: allVersions.length,
    selectedVersions: selectedVersions.length
  });

  let totalUploaded = 0;
  let totalDeduplicated = 0;

  // Process each version
  for (let i = 0; i < selectedVersions.length; i++) {
    const version = selectedVersions[i];

    emit({
      type: 'version-start',
      version,
      index: i + 1,
      total: selectedVersions.length
    });

    // Download version from source
    const downloadedVersion = await downloadVersion(sourceClient, version, serverManifest, emit);

    emit({
      type: 'version-downloaded',
      version,
      clientFiles: downloadedVersion.clientFiles.length,
      serverBuilds: downloadedVersion.serverBuilds.length
    });

    if (!dryRun) {
      // Upload to target (progress events emitted by targetClient)
      const { uploaded, deduplicated } = await targetClient.uploadVersion(downloadedVersion);

      totalUploaded += uploaded;
      totalDeduplicated += deduplicated;

      emit({
        type: 'upload-complete',
        version,
        uploaded,
        deduplicated
      });
    }
  }

  emit({
    type: 'migration-complete',
    totalVersions: selectedVersions.length
  });

  return {
    migratedVersions: selectedVersions.length,
    totalUploaded,
    totalDeduplicated
  };
}

async function downloadVersion(
  sourceClient: SourceCDNClient,
  version: string,
  serverManifest: any,
  emit: (event: ProgressEvent) => void
): Promise<DownloadedVersion> {
  const buildInfo = serverManifest.builds[version];

  // Download client manifest
  emit({ type: 'download-client-manifest', version });
  const clientManifest = await sourceClient.fetchClientManifest(version);

  emit({
    type: 'download-client-files',
    version,
    fileCount: clientManifest.length
  });

  // Download client files using binary protocol
  const clientFilesMap = await sourceClient.downloadClientFiles(version, clientManifest);

  // Convert map to array with hashes and size information
  const clientFiles = clientManifest.map(entry => {
    const fileInfo = clientFilesMap.get(entry.path);
    if (!fileInfo) {
      throw new Error(`Missing file data for ${entry.path}`);
    }
    return {
      path: entry.path,
      hash: entry.hash,
      data: fileInfo.data,
      uncompressedSize: fileInfo.uncompressedSize,
      compressedSize: fileInfo.compressedSize
    };
  });

  // Download server builds
  const serverBuilds = [];
  const platforms = Object.keys(buildInfo.server);

  for (const platform of platforms) {
    emit({ type: 'download-server-build', version, platform });
    const data = await sourceClient.downloadServerBuild(version, platform);
    serverBuilds.push({ platform, data });
  }

  // Extract engine version from build info (we'll use a placeholder for now)
  // In a real scenario, you might need to extract this from the client zip or manifest
  const engineVersion = '0.0.0.0'; // Placeholder

  return {
    version,
    engineVersion,
    clientFiles,
    serverBuilds
  };
}
