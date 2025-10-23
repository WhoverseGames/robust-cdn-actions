# Robust CDN Publish Action

GitHub Action and CLI for publishing SS14 builds to Robust.CDN with automatic deduplication and optimized batch uploads.

## Features

- **Deduplication**: Only uploads files that don't already exist on the CDN
- **Batch uploads**: Efficiently groups files into optimized batches
- **Parallel processing**: Concurrent batch uploads for faster publishing
- **Progress tracking**: Detailed progress events for monitoring
- **Dual interface**: Use as GitHub Action or standalone CLI
- **Auto-discovery**: Automatically finds all server builds in the specified directory

## Quick Start

See [EXAMPLE-WORKFLOW.md](./EXAMPLE-WORKFLOW.md) for a complete, production-ready workflow example.

## GitHub Action Usage

### Basic Example

```yaml
- name: Publish to CDN
  uses: ./robust-cdn-actions/publish
  with:
    cdn-url: https://cdn.example.com
    fork-name: your-fork
    publish-token: ${{ secrets.CDN_PUBLISH_TOKEN }}
    version: ${{ github.sha }}
    engine-version: 0.115.0.0
    files-directory: ./release
```

The action will automatically find:
- `SS14.Client.zip` in the specified directory
- All `SS14.Server_*.zip` files (e.g., `SS14.Server_linux-x64.zip`, `SS14.Server_win-x64.zip`)

### Full Example with All Options

```yaml
- name: Publish to CDN
  uses: ./robust-cdn-actions/publish
  with:
    cdn-url: https://cdn.example.com
    fork-name: your-fork
    publish-token: ${{ secrets.CDN_PUBLISH_TOKEN }}
    version: ${{ github.sha }}
    engine-version: 0.115.0.0
    files-directory: ./release
    max-batch-size: 45
    max-concurrent-uploads: 3
```

### Inputs

| Input | Required | Default | Description |
|-------|----------|---------|-------------|
| `cdn-url` | Yes | - | CDN base URL (e.g., `https://cdn.example.com`) |
| `fork-name` | Yes | - | Fork identifier (e.g., `quantum-blue`) |
| `publish-token` | Yes | - | CDN publish token (Bearer token) |
| `version` | Yes | - | Git commit hash for this version |
| `engine-version` | Yes | - | SS14 engine version (e.g., `0.115.0.0`) |
| `files-directory` | Yes | - | Directory containing `SS14.Client.zip` and `SS14.Server_*.zip` files |
| `max-batch-size` | No | `45` | Maximum batch size in MB |
| `max-concurrent-uploads` | No | `3` | Maximum concurrent uploads |

### Outputs

| Output | Description |
|--------|-------------|
| `upload-id` | Upload session ID |
| `total-files` | Total number of files in manifest |
| `uploaded-files` | Number of files uploaded (not deduplicated) |
| `deduplicated-files` | Number of files deduplicated (already on CDN) |

### Using Outputs

```yaml
- name: Publish to CDN
  id: publish
  uses: ./robust-cdn-actions/publish
  with:
    cdn-url: https://cdn.example.com
    fork-name: your-fork
    publish-token: ${{ secrets.CDN_PUBLISH_TOKEN }}
    version: ${{ github.sha }}
    engine-version: 0.115.0.0
    files-directory: ./release

- name: Display results
  run: |
    echo "Upload ID: ${{ steps.publish.outputs.upload-id }}"
    echo "Total files: ${{ steps.publish.outputs.total-files }}"
    echo "Uploaded: ${{ steps.publish.outputs.uploaded-files }}"
    echo "Deduplicated: ${{ steps.publish.outputs.deduplicated-files }}"
```

## CLI Usage

### Installation

```bash
cd robust-cdn-actions/publish
npm install
npm run build
npm link
```

### Basic Usage

```bash
robust-cdn-publish publish \
  --cdn-url https://cdn.example.com \
  --fork your-fork \
  --token YOUR_TOKEN_HERE \
  --version 70e78b346ca31fb9bfd83bb28bb8a0ed9c0eb9ac \
  --engine-version 0.115.0.0 \
  --files-dir ./release
```

The CLI will automatically discover all `SS14.Server_*.zip` files in the directory.

### CLI Options

```
Options:
  --cdn-url <url>              CDN base URL
  --fork <name>                Fork identifier
  --token <token>              CDN publish token
  --version <hash>             Git commit hash
  --engine-version <version>   SS14 engine version
  --files-dir <path>           Directory containing build files
  --max-batch-size <mb>        Maximum batch size in MB (default: 45)
  --max-concurrent <count>     Maximum concurrent uploads (default: 3)
  --json                       Output result as JSON
  -h, --help                   Display help
```

### JSON Output

```bash
robust-cdn-publish publish \
  --cdn-url https://cdn.example.com \
  --fork your-fork \
  --token YOUR_TOKEN \
  --version 70e78b34... \
  --engine-version 0.115.0.0 \
  --files-dir ./release \
  --json
```

Output:
```json
{
  "uploadId": "550e8400-e29b-41d4-a716-446655440000",
  "totalFiles": 9121,
  "uploadedFiles": 234,
  "deduplicatedFiles": 8887
}
```

## Expected Directory Structure

The action expects the following files in the `files-directory`:

```
release/
├── SS14.Client.zip                    (required)
├── SS14.Server_linux-x64.zip         (optional)
├── SS14.Server_win-x64.zip           (optional)
├── SS14.Server_linux-arm64.zip       (optional)
└── SS14.Server_osx-x64.zip           (optional)
```

The action will:
1. Look for `SS14.Client.zip` (required)
2. Automatically find all files matching `SS14.Server_*.zip`
3. Extract platform names from filenames (e.g., `linux-x64` from `SS14.Server_linux-x64.zip`)

## Architecture

### Core Module (`src/lib/publish.ts`)

The main publish logic is separated into a reusable module that can be imported by both the GitHub Action and CLI:

```typescript
import { publishToRobustCDN } from './lib/publish';

const result = await publishToRobustCDN({
  cdnUrl: 'https://cdn.example.com',
  forkName: 'your-fork',
  publishToken: 'your-token',
  version: '70e78b34...',
  engineVersion: '0.115.0.0',
  clientZipPath: './release/SS14.Client.zip',
  serverBuilds: [
    { platform: 'linux-x64', path: './release/SS14.Server_linux-x64.zip' }
  ],
  onProgress: (event) => {
    console.log(event);
  }
});
```

### Publish Workflow

1. **Extract**: Extract all files from Client.zip
2. **Hash**: Compute BLAKE2B hashes for all files
3. **Start**: Send manifest to CDN, get list of missing files
4. **Upload blobs**: Upload missing files in optimized batches
5. **Upload server builds**: Upload server ZIPs for each platform
6. **Finish**: Finalize publish and mark version as available

### File Structure

```
publish/
├── src/
│   ├── lib/
│   │   ├── types.ts           # TypeScript type definitions
│   │   ├── hash.ts            # BLAKE2B hashing utilities
│   │   ├── compression.ts     # Zstd compression
│   │   ├── zip-extractor.ts   # ZIP file extraction
│   │   ├── cdn-client.ts      # CDN API client
│   │   └── publish.ts         # Core publish logic
│   ├── index.ts               # GitHub Action entry point
│   └── cli.ts                 # CLI entry point
├── action.yml                 # Action metadata
├── package.json
├── tsconfig.json
└── README.md
```

## Development

### Build

```bash
npm run build
```

### Package Action

```bash
npm run package
```

This bundles the action with all dependencies into `dist/action/index.js`.

### Test Locally

```bash
npm run cli -- publish \
  --cdn-url https://cdn.example.com \
  --fork test-fork \
  --token test-token \
  --version test-version \
  --engine-version 0.115.0.0 \
  --files-dir ./test/release
```

## API Reference

See the [Robust.CDN API Specification](../../robust-cdn-cf/docs/API-SPEC.md) for details on the publish endpoints.

## License

MIT
