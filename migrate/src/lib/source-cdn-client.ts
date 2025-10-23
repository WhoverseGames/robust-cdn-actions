import { ServerManifest, ClientManifestEntry } from './types';

export class SourceCDNClient {
  constructor(
    private readonly baseUrl: string,
    private readonly forkName: string
  ) {}

  async fetchServerManifest(): Promise<ServerManifest> {
    const response = await fetch(`${this.baseUrl}/fork/${this.forkName}/manifest`);

    if (!response.ok) {
      throw new Error(`Failed to fetch server manifest: ${response.status} ${response.statusText}`);
    }

    return await response.json();
  }

  async fetchClientManifest(version: string): Promise<ClientManifestEntry[]> {
    const response = await fetch(
      `${this.baseUrl}/fork/${this.forkName}/version/${version}/manifest`
    );

    if (!response.ok) {
      throw new Error(`Failed to fetch client manifest for ${version}: ${response.status}`);
    }

    const text = await response.text();
    return this.parseClientManifest(text);
  }

  private parseClientManifest(text: string): ClientManifestEntry[] {
    const lines = text.split('\n').filter(l => l.trim());

    // Skip header line
    if (lines[0] !== 'Robust Content Manifest 1') {
      throw new Error('Invalid manifest format');
    }

    const entries: ClientManifestEntry[] = [];

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      const spaceIndex = line.indexOf(' ');

      if (spaceIndex === -1) continue;

      const hash = line.substring(0, spaceIndex);
      const path = line.substring(spaceIndex + 1);

      entries.push({ hash, path });
    }

    return entries;
  }

  async downloadClientFiles(
    version: string,
    manifestEntries: ClientManifestEntry[]
  ): Promise<Map<string, Buffer>> {
    // Build request body: array of file indices (4-byte little-endian integers)
    const indices = manifestEntries.map((_, index) => index);
    const requestBody = Buffer.alloc(indices.length * 4);

    for (let i = 0; i < indices.length; i++) {
      requestBody.writeUInt32LE(indices[i], i * 4);
    }

    const response = await fetch(
      `${this.baseUrl}/fork/${this.forkName}/version/${version}/download`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-Robust-Download-Protocol': '1'
        },
        body: requestBody
      }
    );

    if (!response.ok) {
      throw new Error(`Failed to download client files: ${response.status}`);
    }

    const responseData = Buffer.from(await response.arrayBuffer());

    return this.parseDownloadResponse(responseData, manifestEntries);
  }

  private parseDownloadResponse(
    data: Buffer,
    manifestEntries: ClientManifestEntry[]
  ): Map<string, Buffer> {
    const files = new Map<string, Buffer>();
    let offset = 0;

    // Read stream header (4 bytes)
    const flags = data.readUInt32LE(offset);
    offset += 4;

    const preCompressed = (flags & 0x01) !== 0;

    // Read each file
    for (let i = 0; i < manifestEntries.length; i++) {
      const entry = manifestEntries[i];

      if (preCompressed) {
        // Read uncompressed size (4 bytes)
        const uncompressedSize = data.readUInt32LE(offset);
        offset += 4;

        // Read compressed size (4 bytes)
        const compressedSize = data.readUInt32LE(offset);
        offset += 4;

        // Read file data
        const fileData = data.subarray(offset, offset + (compressedSize || uncompressedSize));
        offset += (compressedSize || uncompressedSize);

        // TODO: Decompress if compressed
        // For now, assume we're storing the compressed version
        files.set(entry.path, fileData);
      } else {
        // Read uncompressed size (4 bytes)
        const size = data.readUInt32LE(offset);
        offset += 4;

        // Read file data
        const fileData = data.subarray(offset, offset + size);
        offset += size;

        files.set(entry.path, fileData);
      }
    }

    return files;
  }

  async downloadServerBuild(version: string, platform: string): Promise<Buffer> {
    const fileName = `SS14.Server_${platform}.zip`;
    const response = await fetch(
      `${this.baseUrl}/fork/${this.forkName}/version/${version}/file/${fileName}`
    );

    if (!response.ok) {
      throw new Error(`Failed to download server build ${platform}: ${response.status}`);
    }

    return Buffer.from(await response.arrayBuffer());
  }
}
