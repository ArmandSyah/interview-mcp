# Install Interview Workbench on Windows

[Download the Windows x64 preview](https://github.com/ArmandSyah/interview-mcp/releases/download/desktop-v0.2.0-online-preview.fa34425/interview-workbench-windows-preview.fa34425.zip) · [Release notes](https://github.com/ArmandSyah/interview-mcp/releases/tag/desktop-v0.2.0-online-preview.fa34425) · [Package checksums](https://github.com/ArmandSyah/interview-mcp/releases/download/desktop-v0.2.0-online-preview.fa34425/SHA256SUMS.txt)

The public preview `fa34425` includes 370 coding questions, 136 system design questions, Python, and the interview server.
The app starts its server automatically. You can run Python tests offline on the first launch without installing developer tools.
Other languages require Docker and Piston. Hosted grading was unavailable at release.

This development installer has no publisher signature. Windows can show **Unknown publisher**.
A matching checksum verifies the file against the published copy. It cannot verify the publisher.

## Check the ZIP and installer

Open PowerShell in the download directory. Check the ZIP before you extract it.

```powershell
$zip = '.\interview-workbench-windows-preview.fa34425.zip'
(Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant()
```

Compare the result with the ZIP entry in the [release checksums](https://github.com/ArmandSyah/interview-mcp/releases/download/desktop-v0.2.0-online-preview.fa34425/SHA256SUMS.txt).
If the values differ, stop and download the ZIP again.

Extract the ZIP into a new directory. Open PowerShell in that directory.
Check the installer against the checksum inside the ZIP.

```powershell
$installer = '.\Interview Workbench Setup 0.2.0.exe'
(Get-FileHash -LiteralPath $installer -Algorithm SHA256).Hash.ToLowerInvariant()
Get-Content -LiteralPath .\SHA256SUMS.txt
```

Compare the installer hash only with the entry in the extracted file. If the values differ, do not run the installer.

The archive also contains `INSTALL-WINDOWS.md` and `build-info.json`.
For this preview, `sourceCommit` in the build record identifies [`b9e0118`](https://github.com/ArmandSyah/interview-mcp/commit/b9e0118782aec201edb0ede0aa788382a09b818d).
GitHub built that merge commit for the [Windows installer test](https://github.com/ArmandSyah/interview-mcp/actions/runs/46889779694).
It has the same source files as the [release commit `fa34425`](https://github.com/ArmandSyah/interview-mcp/commit/fa34425465fc640aabef6f24a756922d0bce6d3b).

## Install and start

1. When the hashes agree, run the installer.
2. Select installation for your Windows account.
3. Select a destination directory.
4. Complete installation.
5. Open **Interview Workbench** from the Start menu.
6. Open a coding question and select Python.
7. Enter your solution.
8. Select **Run tests**.

If your build shows **Practice offline**, select it in the top bar to keep practice on this PC.
The app remembers this choice after restart. You can run Python tests, use built-in hints, and save system design work.
Select **Return to previous connection** to use your saved server and model settings.

In a new workspace with a network connection, the app checks your running local Ollama service for an installed model that supports chat and tool calls.
If it finds one, it selects that model. Otherwise, you can practice with built-in hints.
Change the provider in **Settings → AI coach**. Later launches keep your saved choice, including **Off**.
The [desktop guide](../apps/desktop/README.md) gives instructions for optional Docker and AI setup.
Installation does not download a model or start Docker.

## Remove or reinstall

Before removal, close **Interview Workbench**.
Use **Installed apps** or **Apps & features** in Windows Settings.
Select **Interview Workbench**.
Then select **Uninstall**.

The uninstaller leaves your practice files on this computer.
Reinstallation can use those saved files again.
Use **Export practice backup** before you change app versions.
Use an app version that can read the saved database format.

The backup export is an archive. The app has no archive restore UI.
The [local storage guide](../apps/desktop/README.md#local-storage-and-backups) describes the saved files and backups.

## Build and verification

The [installer check](https://github.com/ArmandSyah/interview-mcp/actions/runs/46889779694) passed for this preview.
The separate [desktop workflow](https://github.com/ArmandSyah/interview-mcp/actions/runs/46889779965) reported failures in Windows packaged tests and Linux formatting.
The Apple silicon job ended before the installed tests finished.
The [continuous integration workflow](https://github.com/ArmandSyah/interview-mcp/actions/runs/46889779889) also reported a failure during the secret scan.

### Optional workflow artifact for developers

To test a specific build, sign in to GitHub and open the [Desktop workflow](https://github.com/ArmandSyah/interview-mcp/actions/workflows/desktop.yml).
Choose a successful run for your commit and download `interview-workbench-windows-preview` under **Artifacts**.
The workflow retains these artifacts for 30 days. Compare the extracted `build-info.json` with the run's commit.
For a manual build, use [Windows installer preview](https://github.com/ArmandSyah/interview-mcp/actions/workflows/windows-installer.yml).
Manual previews and changes to the installation guide alone skip the full desktop test suite.

### Installer checks and local builds

The Desktop workflow builds one Windows installer for the preview and all three groups of installed app tests.
Each group checks the installer against the SHA-256 checksum from the build.
The preview job checks it again after the installation test, before it uploads the download.
The test installs the app into a directory with spaces in its name.
It saves code and design work, removes the app, and compares the saved files.
It also examines default application-data markers after removal.
Then it reinstalls the app and opens the saved work.

The **Desktop** workflow supplies the UI test results.
The installer test grades an incorrect and a correct Python answer with the bundled runtime. It checks that reinstallation preserves the completed attempt.
See [implementation status](../IMPLEMENTATION_STATUS.json) for recorded results and open audit work.

For a local package build, use Windows.
Install Git, Node.js 24, and uv as described in the desktop guide.
Run the following commands from the repository root.

```powershell
uv sync --frozen --dev --python 3.12
cd apps/desktop
npm ci
npm run install:electron
npm run backend
npm run build
npx electron-builder --win nsis --x64 --publish never
node scripts/windows-artifacts.mjs
```

The files are in `apps/desktop/release`.
Use the GitHub workflow for the installer lifecycle test.
The test stops unless `RUNNER_ENVIRONMENT` is `github-hosted`.

The metadata script uses `GITHUB_SHA` and `GITHUB_RUN_ID` for build identity.
When a variable has no value, the script records `null`.
