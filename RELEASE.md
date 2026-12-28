# Manual Windows release

1. Open Actions → Release Windows ZIP → Run workflow, choose main.
2. Enter a version without v (e.g. 0.1.0-beta.1). Draft and prerelease default to true.
3. The workflow installs dependencies, typechecks, tests, builds the x64 ZIP, checks its entries and creates a SHA256 checksum.
4. If successful, inspect the draft under Releases and publish it manually, or set draft=false when dispatching to publish immediately.
5. Download the ZIP and extract to a writable folder; run TempleCopilot.exe. Preserve data/, private/, logs/ and screenshots/ on upgrade. No private files belong in the public repository or release.
6. Duplicate tags/releases are rejected. Version is changed only in the build workspace, not committed. Release points to the workflow commit.
7. Unsigned preview: Windows warnings may appear. Build success does not establish game compatibility. Verify checksum and source before running.
8. Existing Windows preview workflow remains separate and does not publish releases.

Windows CI and the release workflow install dependencies from the committed lockfile with `npm ci`.

## Portable updater contract

Keep the asset names above, the GitHub SHA-256 asset digest, the portable-update-v1.txt resource and the portable data-root resolver. Publish a higher stable SemVer or a beta.N tag. The updater scans the latest 30 public release records. Its trust boundary is the GitHub release account and workflow. Checksums are not independent publisher signatures.

A running App restarts itself through the original executable once a build is pending (src/main/index.ts, `updates:restart`). It writes .temple-updates/restart.json first; a version already named there is never restarted into automatically again.

The original executable dispatches to a staged version under .temple-updates on the next launch. Do not point shortcuts into the staging directory. New versions share the original data directory. A pending build only becomes current after renderer initialization. Keep previous builds for fallback. Remove unused version directories only with the app closed, keeping the versions referenced by current and pending. Test a staged upgrade and failed boot with synthetic data before publishing.
