# Manual Windows release

1. Open Actions → Release Windows ZIP → Run workflow, choose main.
2. Enter a version without v (e.g. 0.1.0-beta.1). Draft and prerelease default to true.
3. The workflow installs dependencies, typechecks, tests, builds the x64 ZIP, checks its entries and creates a SHA256 checksum.
4. If successful, inspect the draft under Releases and publish it manually, or set draft=false when dispatching to publish immediately.
5. Download the ZIP and extract to a writable folder; run TempleCopilot.exe. Preserve data/, private/, logs/ and screenshots/ on upgrade. No private files belong in the public repository or release.
6. Duplicate tags/releases are rejected. Version is changed only in the build workspace, not committed. Release points to the workflow commit.
7. Unsigned preview: Windows warnings may appear. Build success does not establish game compatibility. Verify checksum and source before running.
8. Existing Windows preview workflow remains separate and does not publish releases.

Current dependency installation falls back to npm install until a lockfile is committed; commit a reviewed lockfile for reproducibility.
