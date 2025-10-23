# Example Workflow: Build and Publish to CDN

This document provides a complete example workflow for building an SS14 fork and publishing it to Robust.CDN.

## Complete Workflow

Create `.github/workflows/publish-cdn.yml` in your SS14 fork repository:

```yaml
name: Build and Publish to CDN

on:
  push:
    branches:
      - master
      - main
  workflow_dispatch:

env:
  CDN_URL: 'https://cdn.example.com'
  FORK_NAME: 'your-fork'

jobs:
  build-and-publish:
    runs-on: ubuntu-latest

    steps:
      - name: Checkout repository
        uses: actions/checkout@v4
        with:
          submodules: recursive
          fetch-depth: 0

      - name: Setup .NET
        uses: actions/setup-dotnet@v4
        with:
          dotnet-version: '9.0.x'

      - name: Get Engine Tag
        run: |
          cd RobustToolbox
          git fetch --depth=1

      - name: Get engine version
        id: engine-version
        run: |
          cd RobustToolbox
          ENGINE_VERSION=$(git describe --tags --abbrev=0 | sed 's/^v//')
          echo "Engine version: ${ENGINE_VERSION}"
          echo "version=${ENGINE_VERSION}" >> $GITHUB_OUTPUT

      - name: Install dependencies
        run: dotnet restore

      - name: Build Packaging
        run: dotnet build Content.Packaging --configuration Release --no-restore /m

      - name: Package server
        run: dotnet run --project Content.Packaging server --platform win-x64 --platform linux-x64 --platform osx-x64 --platform linux-arm64

      - name: Package client
        run: dotnet run --project Content.Packaging client --no-wipe-release

      - name: Publish to CDN
        id: publish
        uses: WhoverseGames/robust-cdn-actions/publish@v1
        with:
          cdn-url: ${{ env.CDN_URL }}
          fork-name: ${{ env.FORK_NAME }}
          publish-token: ${{ secrets.CDN_PUBLISH_TOKEN }}
          version: ${{ github.sha }}
          engine-version: ${{ steps.engine-version.outputs.version }}
          files-directory: ./release

      - name: Summary
        run: |
          echo "## Publish Results" >> $GITHUB_STEP_SUMMARY
          echo "" >> $GITHUB_STEP_SUMMARY
          echo "- **Upload ID**: \`${{ steps.publish.outputs.upload-id }}\`" >> $GITHUB_STEP_SUMMARY
          echo "- **Total Files**: ${{ steps.publish.outputs.total-files }}" >> $GITHUB_STEP_SUMMARY
          echo "- **Uploaded**: ${{ steps.publish.outputs.uploaded-files }}" >> $GITHUB_STEP_SUMMARY
          echo "- **Deduplicated**: ${{ steps.publish.outputs.deduplicated-files }}" >> $GITHUB_STEP_SUMMARY
          echo "" >> $GITHUB_STEP_SUMMARY
          echo "Version \`${{ github.sha }}\` is now available on the CDN!" >> $GITHUB_STEP_SUMMARY

      - name: Upload artifacts (for debugging)
        if: failure()
        uses: actions/upload-artifact@v4
        with:
          name: build-artifacts
          path: ./release/
          retention-days: 7
```

## Setup Instructions

### 1. Configure Repository Secrets

Add the following secret to your repository:

- **Name**: `CDN_PUBLISH_TOKEN`
- **Value**: Your CDN publish token (obtained from the fork registration service)

To add secrets:
1. Go to your repository settings
2. Navigate to **Secrets and variables** → **Actions**
3. Click **New repository secret**
4. Add `CDN_PUBLISH_TOKEN` with your token value

### 2. Configure Environment Variables

Update the `env` section in the workflow with your fork details:

```yaml
env:
  CDN_URL: 'https://cdn.example.com'  # Your CDN base URL
  FORK_NAME: 'your-fork'               # Your fork identifier
```

### 3. Workflow Triggers

The workflow runs on:
- **Automatic**: Pushes to `master` or `main` branches
- **Manual**: Via workflow dispatch in the Actions tab

### 4. Verify Build Output

After the packaging steps, your `./release/` directory should contain:

```
release/
├── SS14.Client.zip
├── SS14.Server_linux-x64.zip
├── SS14.Server_win-x64.zip
├── SS14.Server_osx-x64.zip
└── SS14.Server_linux-arm64.zip
```

The publish action will automatically discover all these files.

## Workflow Breakdown

### Step 1: Repository Setup
```yaml
- name: Checkout repository
  uses: actions/checkout@v4
  with:
    submodules: recursive  # Clone RobustToolbox submodule
    fetch-depth: 0          # Full history for git describe
```

### Step 2: .NET Setup
```yaml
- name: Setup .NET
  uses: actions/setup-dotnet@v4
  with:
    dotnet-version: '9.0.x'
```

### Step 3: Get Engine Version
```yaml
- name: Get engine version
  id: engine-version
  run: |
    cd RobustToolbox
    ENGINE_VERSION=$(git describe --tags --abbrev=0 | sed 's/^v//')
    echo "version=${ENGINE_VERSION}" >> $GITHUB_OUTPUT
```

This extracts the engine version from RobustToolbox git tags (e.g., `v0.115.0.0` → `0.115.0.0`).

### Step 4: Build and Package
```yaml
- name: Build Packaging
  run: dotnet build Content.Packaging --configuration Release --no-restore /m

- name: Package server
  run: dotnet run --project Content.Packaging server --platform win-x64 --platform linux-x64 --platform osx-x64 --platform linux-arm64

- name: Package client
  run: dotnet run --project Content.Packaging client --no-wipe-release
```

### Step 5: Publish to CDN
```yaml
- name: Publish to CDN
  id: publish
  uses: WhoverseGames/robust-cdn-actions/publish@v1
  with:
    cdn-url: ${{ env.CDN_URL }}
    fork-name: ${{ env.FORK_NAME }}
    publish-token: ${{ secrets.CDN_PUBLISH_TOKEN }}
    version: ${{ github.sha }}
    engine-version: ${{ steps.engine-version.outputs.version }}
    files-directory: ./release
```

### Step 6: Display Results
```yaml
- name: Summary
  run: |
    echo "## Publish Results" >> $GITHUB_STEP_SUMMARY
    echo "- **Upload ID**: \`${{ steps.publish.outputs.upload-id }}\`" >> $GITHUB_STEP_SUMMARY
    echo "- **Total Files**: ${{ steps.publish.outputs.total-files }}" >> $GITHUB_STEP_SUMMARY
    echo "- **Uploaded**: ${{ steps.publish.outputs.uploaded-files }}" >> $GITHUB_STEP_SUMMARY
    echo "- **Deduplicated**: ${{ steps.publish.outputs.deduplicated-files }}" >> $GITHUB_STEP_SUMMARY
```

This creates a nice summary in the Actions UI showing how many files were uploaded vs deduplicated.

## Customization Options

### Different Platforms

To build for different platforms, modify the `Package server` step:

```yaml
- name: Package server
  run: dotnet run --project Content.Packaging server --platform linux-x64 --platform win-x64
```

Available platforms:
- `linux-x64`
- `win-x64`
- `osx-x64`
- `linux-arm64`

### Conditional Publishing

Only publish on specific branches:

```yaml
- name: Publish to CDN
  if: github.ref == 'refs/heads/main'
  uses: WhoverseGames/robust-cdn-actions/publish@v1
  # ...
```

### Different Triggers

Publish only on tags:

```yaml
on:
  push:
    tags:
      - 'v*.*.*'
```

Publish on pull requests (for testing):

```yaml
on:
  pull_request:
    branches:
      - main
```

### Custom Batch Settings

For slower connections or larger builds:

```yaml
- name: Publish to CDN
  uses: WhoverseGames/robust-cdn-actions/publish@v1
  with:
    # ... other inputs ...
    max-batch-size: 30           # Smaller batches (default: 45 MB)
    max-concurrent-uploads: 2    # Fewer concurrent uploads (default: 3)
```

## Troubleshooting

### Build Artifacts Not Found

If the publish step fails with "Client zip not found", ensure:
1. The packaging steps completed successfully
2. Files are in the `./release/` directory
3. Check the "Upload artifacts" step output if the workflow failed

### Authentication Errors

If you see 401 Unauthorized:
1. Verify `CDN_PUBLISH_TOKEN` secret is set correctly
2. Ensure the token hasn't expired
3. Check that the fork name matches your registration

### Missing Server Builds

If server builds aren't found:
1. Verify the packaging step included the desired platforms
2. Check that files match the pattern `SS14.Server_*.zip`
3. Review the publish step logs for discovered files

## Advanced: Matrix Builds

For building multiple configurations:

```yaml
jobs:
  build-and-publish:
    runs-on: ubuntu-latest
    strategy:
      matrix:
        configuration: [Release, Debug]

    steps:
      # ... build steps ...

      - name: Publish to CDN
        if: matrix.configuration == 'Release'  # Only publish release builds
        uses: WhoverseGames/robust-cdn-actions/publish@v1
        # ...
```

## See Also

- [Action README](./README.md) - Full action documentation
- [CLI Usage](./README.md#cli-usage) - Using the CLI tool locally
- [API Specification](../../robust-cdn-cf/docs/API-SPEC.md) - CDN API reference
