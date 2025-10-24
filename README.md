# Robust CDN Actions

Reusable GitHub Actions for SS14 fork automation and CDN publishing.

## Available Tools

### Publish Action

Publish SS14 builds to Robust.CDN with automatic deduplication and optimized batch uploads.

- **Type**: GitHub Action + CLI
- **Path**: `./publish`
- **Documentation**: [publish/README.md](./publish/README.md)
- **Example Workflow**: [publish/EXAMPLE-WORKFLOW.md](./publish/EXAMPLE-WORKFLOW.md)

**Quick Example:**
```yaml
- uses: WhoverseGames/robust-cdn-actions/publish@v1
  with:
    cdn-url: https://cdn.example.com
    fork-name: your-fork
    publish-token: ${{ secrets.CDN_PUBLISH_TOKEN }}
    version: ${{ github.sha }}
    engine-version: 0.115.0.0
    files-directory: ./release
```

### Migration Tool

Migrate SS14 builds between CDN instances during infrastructure migrations.

- **Type**: CLI tool only
- **Path**: `./migrate`
- **Documentation**: [migrate/README.md](./migrate/README.md)

**Quick Example:**
```bash
robust-cdn-migrate migrate \
  --source-cdn https://old-cdn.example.com \
  --source-fork my-fork \
  --target-cdn https://new-cdn.example.com \
  --target-fork my-fork \
  --target-token YOUR_TOKEN \
  --last 10
```

## Repository Structure

```
robust-cdn-actions/
├── publish/              # CDN publish action
│   ├── src/              # TypeScript source
│   ├── action.yml        # Action metadata
│   ├── README.md         # Action documentation
│   └── EXAMPLE-WORKFLOW.md  # Complete workflow example
├── migrate/              # CDN migration tool
│   ├── src/              # TypeScript source
│   └── README.md         # Tool documentation
├── shared/               # Shared utilities
│   ├── src/              # Binary protocol implementation
│   └── README.md         # Library documentation
└── README.md             # This file
```

## Usage

Each action can be referenced in your workflows using:

```yaml
uses: WhoverseGames/robust-cdn-actions/<action-name>@<version>
```

For example:
```yaml
uses: WhoverseGames/robust-cdn-actions/publish@v1
```

## Development

### Building Actions

Each action is self-contained in its subdirectory:

```bash
cd publish
npm install
npm run build
npm run package  # Creates bundled dist/action/index.js
```

### Testing Locally

The publish action includes a CLI interface for local testing:

```bash
cd publish
npm install
npm run build
npm link

robust-cdn-publish publish \
  --cdn-url https://cdn.example.com \
  --fork your-fork \
  --token YOUR_TOKEN \
  --version $(git rev-parse HEAD) \
  --engine-version 0.115.0.0 \
  --files-dir ./release
```

## License

MIT
