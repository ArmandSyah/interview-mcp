# Install Interview Workbench on Windows

Open the [public downloads page](https://armandsyah.github.io/interview-mcp/#downloads) and select **Download for Windows**. The Windows x64 preview comes as a ZIP file. Public downloads work without GitHub sign-in.

Installers built from this source include Python, the interview server, 370 coding questions, and five system design questions. The app starts its interview server automatically.
You can open the installed app without setting up Node.js, uv, or Python.
Open a question, select Python, and click **Run tests**. Local Python grading works offline on the first launch.
Other languages use Docker and Piston.

## Download a preview

The [package details](https://armandsyah.github.io/interview-mcp/downloads.json) list the source commit and SHA-256 checksum for each published ZIP.
Extract the Windows ZIP into a new directory. It contains one installer, `SHA256SUMS.txt`, `build-info.json`, and these instructions.
The build record identifies the version, source commit, architecture, installer byte count, and installer checksum.
Compare `sourceCommit` in that file with the Windows entry in the package details.

## Examine the download

Before installation, open PowerShell in the extracted directory.
Enter these commands:

```powershell
$previewInstaller = @(Get-ChildItem -File -Filter '*.exe')
if ($previewInstaller.Count -ne 1) { throw 'Expected one installer' }
(Get-FileHash -LiteralPath $previewInstaller[0].FullName -Algorithm SHA256).Hash.ToLowerInvariant()
Get-Content -LiteralPath .\SHA256SUMS.txt
```

Compare the hash values.
If the values are not the same:

1. Download the ZIP again.
2. Extract it into a new directory.

The checksum helps you find a changed download.
It does not identify the publisher.

The development installer has no publisher signature.
Windows can show **Unknown publisher**.
Use the public release record to check the source commit before installation.

## Install and start

1. When the hashes agree, run the installer.
2. Select installation for your Windows account.
3. Select a destination directory.
4. Complete installation.
5. Open **Interview Workbench** from the Start menu.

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

The installer keeps practice files after removal.
Reinstallation can use those saved files again.
Use **Export practice backup** before you change app versions.
Use an app version that can read the saved database format.

The backup export is an archive. The app has no archive restore UI.
The [local storage guide](../apps/desktop/README.md#local-storage-and-backups) describes the saved files and backups.

## Build and verification

### Optional workflow artifact for developers

To test a specific CI build, sign in to GitHub and open the Windows installer preview workflow.
Choose a successful run for your commit and download `interview-workbench-windows-preview` under **Artifacts**.
The workflow retains these artifacts for 30 days. Compare the extracted `build-info.json` with the run's commit.
Check the **Desktop** workflow result for that commit before installing. [Windows installer preview workflow](https://github.com/ArmandSyah/interview-mcp/actions/workflows/windows-installer.yml) · [GitHub artifact guide](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/download-workflow-artifacts?tool=webui)

### Installer checks and local builds

The preview workflow builds the Windows installer and tests it on a temporary GitHub runner.
The test installs the app into a directory with spaces in its name.
It saves code and design work, removes the app, and compares the saved files.
It also examines default application-data markers after removal.
Then it reinstalls the app and opens the saved work.

The **Desktop** workflow supplies the UI test results.
The installer test grades an incorrect and a correct Python answer with the bundled runtime. It checks that reinstallation preserves the completed attempt.
See [implementation status](../IMPLEMENTATION_STATUS.json) for recorded results and open audit work.

For a local package build, use Windows.
Install Git, Node.js 24, and uv as described in the desktop guide.
Enter these commands from the repository root:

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
