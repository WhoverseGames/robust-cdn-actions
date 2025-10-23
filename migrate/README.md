# Robust CDN Migration Tool

CLI tool for migrating SS14 builds between Robust CDN instances. Useful for moving content from an old CDN to a new one during infrastructure migrations.

## Features

- **Download from source CDN** using the binary download protocol
- **Upload to target CDN** with automatic deduplication
- **Flexible version selection**: Migrate all versions, last N versions, or specific versions
- **Dry run mode**: Preview what would be migrated without uploading
- **Progress tracking**: Detailed progress output for each version
- **Automatic deduplication**: Only uploads files that don't exist on target CDN

## Installation

```bash
cd migrate
npm install
npm run build
npm link
```

## Usage

### Basic Examples

**Migrate all versions:**
```bash
robust-cdn-migrate migrate \
  --source-cdn https://old-cdn.example.com \
  --source-fork my-fork \
  --target-cdn https://new-cdn.example.com \
  --target-fork my-fork \
  --target-token YOUR_TOKEN \
  --all
```

**Migrate last 5 versions:**
```bash
robust-cdn-migrate migrate \
  --source-cdn https://old-cdn.example.com \
  --source-fork my-fork \
  --target-cdn https://new-cdn.example.com \
  --target-fork my-fork \
  --target-token YOUR_TOKEN \
  --last 5
```

**Migrate specific versions:**
```bash
robust-cdn-migrate migrate \
  --source-cdn https://old-cdn.example.com \
  --source-fork my-fork \
  --target-cdn https://new-cdn.example.com \
  --target-fork my-fork \
  --target-token YOUR_TOKEN \
  --versions 70e78b346ca31fb9,abc123def456
```

**Dry run (preview without uploading):**
```bash
robust-cdn-migrate migrate \
  --source-cdn https://old-cdn.example.com \
  --source-fork my-fork \
  --target-cdn https://new-cdn.example.com \
  --target-fork my-fork \
  --target-token YOUR_TOKEN \
  --last 10 \
  --dry-run
```

### CLI Options

```
Options:
  --source-cdn <url>         Source CDN URL
  --source-fork <name>       Source fork name
  --target-cdn <url>         Target CDN URL
  --target-fork <name>       Target fork name
  --target-token <token>     Target CDN publish token
  --all                      Migrate all versions
  --last <n>                 Migrate last N versions
  --versions <versions>      Migrate specific versions (comma-separated)
  --dry-run                  Preview migration without uploading
  --json                     Output result as JSON
  -h, --help                 Display help
```

**Note:** Must specify exactly one of `--all`, `--last`, or `--versions`.

## How It Works

### 1. Fetch Source Manifest
The tool fetches the server manifest from the source CDN to get a list of all available versions.

### 2. Filter Versions
Based on the provided options (`--all`, `--last`, or `--versions`), it selects which versions to migrate.

### 3. Download Each Version
For each selected version:
- Downloads the client manifest (list of all files)
- Uses the binary download protocol (`POST /download`) to fetch all client files
- Downloads server builds (`SS14.Server_*.zip`) for each platform

### 4. Upload to Target CDN
For each version:
- Starts a new publish session on the target CDN
- Target CDN returns which files are already present (deduplication)
- Uploads only the missing files
- Uploads server builds
- Finalizes the publish

## Example Output

```
Fetching source CDN manifest...
Found 42 total versions
Selected 5 versions for migration

[1/5] Processing version 70e78b34...
  Downloading client manifest... ✓
  Downloading 9121 client files... ✓
  Downloading server build (linux-x64)... ✓
  Downloading server build (win-x64)... ✓
  Downloaded 9121 client files, 2 server builds
  Uploading to target CDN... ✓
  Uploaded: 234 files, Deduplicated: 8887 files

[2/5] Processing version abc123de...
  Downloading client manifest... ✓
  Downloading 9123 client files... ✓
  Downloading server build (linux-x64)... ✓
  Downloading server build (win-x64)... ✓
  Downloaded 9123 client files, 2 server builds
  Uploading to target CDN... ✓
  Uploaded: 12 files, Deduplicated: 9111 files

...

✓ Migration complete! Processed 5 versions

Migration Summary:
  Versions migrated: 5
  Total files uploaded: 450
  Total files deduplicated: 45155
```

## JSON Output

Use `--json` for machine-readable output:

```bash
robust-cdn-migrate migrate \
  --source-cdn https://old-cdn.example.com \
  --source-fork my-fork \
  --target-cdn https://new-cdn.example.com \
  --target-fork my-fork \
  --target-token YOUR_TOKEN \
  --last 5 \
  --json
```

Output:
```json
{
  "migratedVersions": 5,
  "totalUploaded": 450,
  "totalDeduplicated": 45155
}
```

## Use Cases

### 1. Infrastructure Migration
Moving from an old CDN infrastructure to a new one:
```bash
robust-cdn-migrate migrate \
  --source-cdn https://old-infrastructure.com \
  --source-fork my-fork \
  --target-cdn https://new-infrastructure.com \
  --target-fork my-fork \
  --target-token NEW_TOKEN \
  --all
```

### 2. Fork Copying
Copying a fork's builds to a new fork name:
```bash
robust-cdn-migrate migrate \
  --source-cdn https://cdn.example.com \
  --source-fork original-fork \
  --target-cdn https://cdn.example.com \
  --target-fork new-fork \
  --target-token NEW_FORK_TOKEN \
  --all
```

### 3. Recent Builds Only
Migrating only recent builds to save time/bandwidth:
```bash
robust-cdn-migrate migrate \
  --source-cdn https://old-cdn.example.com \
  --source-fork my-fork \
  --target-cdn https://new-cdn.example.com \
  --target-fork my-fork \
  --target-token TOKEN \
  --last 10
```

### 4. Testing/Preview
Preview what would be migrated before committing:
```bash
robust-cdn-migrate migrate \
  --source-cdn https://old-cdn.example.com \
  --source-fork my-fork \
  --target-cdn https://new-cdn.example.com \
  --target-fork my-fork \
  --target-token TOKEN \
  --last 5 \
  --dry-run
```

## Technical Details

### Binary Download Protocol

The tool uses the Robust CDN binary download protocol (`POST /fork/{fork}/version/{version}/download`):

1. Sends request with file indices as 4-byte little-endian integers
2. Receives response with file data in binary format
3. Parses stream header and file headers to extract each file

### Deduplication

The target CDN automatically deduplicates files:
- Tool sends complete manifest to target CDN
- Target CDN returns list of missing file hashes
- Tool only uploads files that don't exist on target
- Significantly reduces upload time for incremental migrations

### Engine Version

**Note:** The current implementation uses a placeholder engine version (`0.0.0.0`) because the source CDN manifest doesn't store this information. This may need to be updated based on your specific requirements.

## Limitations

- Does not preserve original publish timestamps (uses current time)
- Requires engine version to be known or uses placeholder
- All client files are downloaded and re-uploaded (cannot skip unchanged files between source and target without full comparison)
- Large migrations may take significant time depending on network speed

## Troubleshooting

### Authentication Errors

If you see 401 Unauthorized on the target CDN:
- Verify `--target-token` is correct
- Ensure the token hasn't expired
- Check that `--target-fork` matches the fork registered with the token

### Download Failures

If downloads from source CDN fail:
- Verify `--source-cdn` URL is correct
- Check that `--source-fork` exists on the source CDN
- Ensure the source CDN is accessible

### Memory Issues

For large migrations, the tool loads entire versions into memory. If you encounter out-of-memory errors:
- Migrate fewer versions at a time using `--last`
- Increase Node.js memory limit: `NODE_OPTIONS="--max-old-space-size=4096" robust-cdn-migrate ...`

## Development

### Build

```bash
npm run build
```

### Test Locally

```bash
npm run cli -- migrate \
  --source-cdn https://test-cdn.example.com \
  --source-fork test-fork \
  --target-cdn https://new-cdn.example.com \
  --target-fork test-fork \
  --target-token TEST_TOKEN \
  --last 1 \
  --dry-run
```

## See Also

- [Publish Action](../publish/README.md) - Publishing new builds to CDN
- [API Specification](../../robust-cdn-cf/docs/API-SPEC.md) - CDN API reference
- [Binary Download Protocol](../../robust-cdn-cf/docs/API-SPEC.md#post-forkforkversionversiondownload) - Download protocol details

## License

MIT
