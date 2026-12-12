# Automatic desktop updates

A Windows user should install Interview Workbench once. When a newer version is ready, Workbench should download it and offer **Restart to update**. The next launch should reopen the same draft. Opening Workbench and running Python offline must work when the update service is unavailable.

## Start with the current Windows preview

The Windows previews at `e9f2c5f` and `3637aac` have an empty release verification key. Both use manual update checks. Their preview tags also differ from the version tags the checker accepts. Users with either preview need to run the first signed installer once. [Offline Python preview](https://github.com/ArmandSyah/interview-mcp/releases/tag/desktop-v0.2.0-windows-preview.3637aac) · [Earlier preview](https://github.com/ArmandSyah/interview-mcp/releases/tag/desktop-v0.2.0-preview.e9f2c5f) · [Release checker](../apps/desktop/src/main/updates.ts)

Ship one signed installer that existing Windows users run over their current installation. Keep the application ID, install location, user profile, and workspace paths. Test upgrades from each public Windows preview. Include an installation in a custom directory. New users start with this installer. Subsequent releases update from inside Workbench.

## What the user sees

1. Open Workbench. Show the editor immediately. In online mode, check after the workspace is ready. Check at most once per day by default.
2. Download a verified update in the background. Show its version and download size. Offer **Later** and **Restart to update** when ready.
3. On restart, finish or cancel any active test with the user's consent. Save coding drafts, design edits, and checkpoints. Reuse the existing backup and shutdown path.
4. Reopen the same workspace and show the installed version. A failed save keeps the current app open. A failed download leaves the current version usable.

Provide **Check now** and an automatic download preference in Settings. Remember both the preference and release channel across launches. In explicit offline mode, suppress scheduled checks and downloads. When a connection fails, retry after a delay. Keep update errors out of the test results and coach panel.

## Manual update checks

When a release key is configured, Workbench checks the signed package size and SHA-256 checksum during download.
After you approve the installer, Workbench saves a workspace backup and checks the file again.
If the file changed, Workbench keeps the backup and stops the installation.
Select **Check for signed updates** and download the installer again.

The [desktop test](../apps/desktop/tests/e2e/signed-update.spec.ts) replaces a file while the confirmation dialog is open.
It uses a temporary signing key and a simulated installer.
The release still needs a signed upgrade test on each target platform.

## Verify a signed release locally

The [release verifier](../apps/desktop/scripts/verify-release.ts) checks the files for one release without network access.
Use Node.js 24.2 or later in the 24.x series with the desktop dependencies installed.

1. Copy the tested installers, `signed-release.json`, and `SHA256SUMS.txt` into one directory.
2. Obtain the trusted Ed25519 public key in PEM format independently of the release files.
3. From `apps/desktop`, supply the directory, public key path, expected channel, and expected tag.

```sh
npm run verify:release -- /path/to/files /path/to/trusted-public.pem beta v0.3.0-beta.1
```

For a stable release, use `stable` and a tag such as `v0.3.0`.
Each checksum line must contain the lowercase SHA-256 digest, two spaces, and the exact file name.
The manifest must link directly to a GitHub release asset for the expected tag.
It can specify one installer per platform, architecture, and format.
Windows uses `.exe`, macOS uses `.dmg`, and Linux supports both `.deb` and `.AppImage`.
When a Linux release includes both formats for one architecture, the updater checks the [AppImage runtime variable](https://docs.appimage.org/packaging-guide/environment-variables.html).
If `APPIMAGE` contains a path, the updater selects the AppImage. Otherwise, it selects the Debian package.
If only one format matches the platform and architecture, the updater offers that file.

Use the name from the build for the installer, checksum and release URL.
The updater rejects encoded spaces in installer URLs.
New builds use the package name `interview-workbench`, the version and the processor architecture.
For example, the Linux x64 build produces `interview-workbench-0.2.0-x86_64.AppImage` and `interview-workbench_0.2.0_amd64.deb`.
Existing download links, installed executable names and profile paths do not change.

The command returns zero and reports the number of distinct installers when all checks pass.
It fails if the updater rejects the signature or metadata, or if an installer is missing or unlisted.
It compares each file's byte count and checksum with the signed manifest and checks the checksum list.
The command never launches installers, changes saved practice, or publishes files.

Check platform coverage, processor architecture, publisher signatures, and upgrade behavior separately.
The verifier does not inspect binary headers or verify manual ZIP downloads.
The [automated tests](../apps/desktop/tests/updates.test.ts) use a temporary key and synthetic files.

## Recover drafts after a failed update

If Workbench cannot read `workspace.json`, the **Cannot open workspace** dialog offers recovery.
The default **Close** button leaves the original profile in place.
Recovery creates a separate offline profile inside the damaged profile.
It keeps the old files, database, and credentials in place.

1. Select **Recover drafts from backup…**.
2. Select your own `pre-update-*.json` file from the `backups` folder.
   A manual Workbench export also works. Use a regular version 1 backup file of at most 128 MiB.
3. Check the number of recovered drafts and the number of unavailable drafts.
4. Close Workbench. Open it again to use the new **Recovered workspace** profile.
5. Review each restored draft before you run it. Run the current tests to get a new grade.

Workbench uses the current offline catalog to create new attempts.
It copies code and custom argument drafts for each supported language. It also copies design notes, diagrams and reusable diagram items.
Older backups can lack a separate argument draft. Recovery leaves that field empty and preserves the original backup.
It does not run restored code. The new profile uses default settings and has no account credentials.
Workbench selects the new profile only after all available drafts save successfully.
If no drafts or library items are available, Workbench keeps the original profile active.

The backup contains the workspace that was active during export.
It lacks the account information required to associate old attempts with a signed-in user.
Keep the backup private. Open it in a local text editor to read these records.

| Backup field | Records that remain in the file |
| --- | --- |
| `workspace.sessions` | Code for unavailable questions and languages, prior results, and coding chats |
| `workspace.designSessions` and `designs` | Design chats, previous checkpoints, and drafts for unavailable questions |
| `practice` and `workspace.reflectionDrafts` | Grades, practice history, reflections, and review dates |

If recovery fails, verify the backup and available disk space. Reopen Workbench to select another backup.
Keep any existing **Recovered workspace** folder. Workbench will not overwrite it.
An older app that predates this feature cannot select the new profile automatically.

The [recovery test](../apps/desktop/tests/e2e/workspace-load-close.spec.ts) exports drafts and a checkpoint before it damages a temporary profile.
It reopens the drafts in Electron and checks that the original file and backup retain their exact contents.

## Windows implementation

| Change | Location and required behavior |
| --- | --- |
| Produce distinct releases | Set one increasing version in the desktop package, built-in server, and signed release record. Use tags the checker accepts. For example, publish `v0.3.0-beta.1`, then `v0.3.0-beta.2`. Keep beta opt-in for stable users. Exclude unrelated releases and historical preview tags when selecting a candidate. |
| Publish installable files | Extend the Windows installer workflow and artifact script. Publish the signed NSIS setup executable directly on GitHub Releases. The current outer ZIP can stay available for manual installation. Generate the builder's update metadata and block maps for the executable. |
| Verify the update | Ship the release verification public key and configure the expected Windows publisher. Bind the updater metadata to the signed release record. Verify the selected version, channel, architecture, schema compatibility, final file digest, and publisher before installation. Keep signing credentials in the protected release job. |
| Download and apply | Keep `ReleaseUpdates` as the single release selector. Add a compatible, pinned `electron-updater` adapter for NSIS download and installation. Give the adapter only metadata authenticated by the selected release. Disable automatic installation on quit. Recheck the final file before handing it to the installer. |
| Preserve work | Extend the existing update commands and the distribution settings screen. Reuse the renderer's draft flush, backup, busy check, and single-instance shutdown. Start the installer only after a successful save. Restart exactly once in the same user profile. |
| Handle partial downloads | Keep the last working version and discard unverifiable files. Allow a full signed installer when a block map is unavailable. Show full download size before a metered or manual download. |

A block map identifies parts of a file that changed. The updater can request those parts when the release host supports HTTP range requests. Keep the previous release's assets available. Measure transferred bytes on a real upgrade. A full download can still be necessary. [electron-builder v26 update guide](https://www.electron.build/v26/docs/features/auto-update/) · [Differential downloads](https://www.electron.build/docs/features/auto-update/)

The first release can use the existing public GitHub repository. No AWS account is needed. Upload all immutable packages, metadata, and signatures to a draft release. Verify anonymous downloads and release checksums before publishing. Enable a platform's feed only after its installed upgrade passes. [Package configuration](../apps/desktop/package.json) · [Windows artifact script](../apps/desktop/scripts/windows-artifacts.mjs) · [Installer workflow](../.github/workflows/windows-installer.yml) · [Release requirements](public-release-plan.md)

The main process owns all update commands. Expose progress and restart actions through the existing preload interface. Test the packaged adapter because the desktop build excludes loose dependency files. [Settings screen](../apps/desktop/src/renderer/DistributionSettings.tsx) · [Preload interface](../apps/desktop/src/main/preload.ts) · [Main process bundle](../apps/desktop/scripts/build-main.mjs)

## macOS and Linux

| Platform | Proposed delivery |
| --- | --- |
| Apple silicon and Intel Macs | Keep the DMG for the first installation. Produce a signed update ZIP for each architecture. Use a Developer ID Application identity, notarize the release, and verify both architectures independently. An existing ad hoc preview needs the signed installer once. [macOS signing](https://www.electron.build/v26/docs/features/code-signing/code-signing-mac/) · [Required macOS update ZIP](https://www.electron.build/v26/docs/features/auto-update/) |
| Debian and Ubuntu | Deliver updates through a signed APT repository. Offer one-time repository enrollment to existing standalone package users. The system update manager then owns installation and its schedule. Verify an upgrade that retains the user's data. [Debian archive authentication](https://manpages.debian.org/stable/apt/apt-secure.8.en.html) |
| Linux AppImage | The build already produces an AppImage. If the download page offers it, qualify its in-app update path separately. Check file permissions, available space, and restart from the same location. [AppImage update support](https://www.electron.build/v26/docs/features/auto-update/) |

Release the desktop app, built-in interview server, catalog, and bundled Python judge together. A candidate can install an update while online, disconnect, and use everything the desktop installer includes. The browser website has its own deployment.

## Test Linux profile compatibility offline

Use two extracted Linux builds with different app versions. Select the previous release and a candidate built from this checkout.
Both builds must include the Python runtime, question `0008-alert-leaderboard`, and the URL shortener design question.
The test requires Linux user namespaces, `iproute2`, `xvfb-run`, and the desktop test dependencies.

From the repository root, set both executable paths and run the test.

```sh
cd apps/desktop
export INTERVIEW_DESKTOP_PREVIOUS_EXECUTABLE="/path/to/previous/opt/Interview Workbench/interview-workbench"
export INTERVIEW_DESKTOP_EXECUTABLE="$PWD/release/linux-unpacked/interview-workbench"
bash scripts/test-offline-linux.sh --upgrade
```

The script starts a temporary network namespace with only loopback. It uses a fresh profile for all three launches.
The previous build submits Python code and saves a design checkpoint with notes and a diagram.
It then edits the solution and the notes without submitting them.
The candidate checks the saved attempt, revisions, grade, and design data. It changes the code and submits again.
After rollback, the previous build checks the updated submission and restores the design checkpoint.
The test verifies that the edit before restoration remains in the history.
It saves a screenshot under `test-results-installer`.

## Test two Windows or macOS versions

Install the two versions in separate locations on one test machine.
Set `INTERVIEW_DESKTOP_PREVIOUS_EXECUTABLE` and `INTERVIEW_DESKTOP_EXECUTABLE` to their full executable paths.
On macOS, use the executable inside each application bundle.
Disconnect the test machine from the network. Run the following command from `apps/desktop`.

```sh
npx playwright test --config playwright.installer.config.ts tests/installers/native-upgrade.spec.ts
```

Repeat the test on Windows, Apple silicon and Intel Macs. The Windows installer workflow also tests removal and reinstallation of one build.

This check covers profile compatibility between the selected builds. Package signing, installer replacement, and backup recovery require separate tests.
Use a disposable profile for a downgrade. Restore a compatible backup before reopening real data with an older release.

## Release test and recovery

1. Install the public Windows preview on a disposable machine. Save a coding draft, a submission, and a system design checkpoint.
2. Install signed version A over the preview. Verify the records, settings, and install location. Publish signed version B to a test channel.
3. Open A and type another edit while B downloads. Choose **Later** and continue the session. Verify that the edit survives **Restart to update**.
4. Confirm B starts exactly once. Disconnect the machine. Reopen the draft, recover the checkpoint, and run the six Python cases for question `0008-alert-leaderboard`.
5. Repeat with an interrupted download, insufficient disk space, an unexpected publisher, and an incompatible data schema. Verify the installed version and saved work after each failure.
6. Test the previous two supported versions. Compare network bytes for a differential update and a full fallback. Check stable and beta isolation on every platform.

Pilot the Windows update with two signed beta versions. Widen delivery after the upgrade and offline checks pass. If a defective version ships, stop offering it and publish a higher fixed version. Retain the pre-update backup for recovery across schema changes. Follow the existing restore procedure before opening an older app against changed data. [Existing update and backup flow](../apps/desktop/src/main/index.ts)

**First milestone.** Upgrade the current public Windows installation to A once. Then move from A to B inside Workbench, retain the draft, and grade Python offline. The release owner must select a Windows signing identity and a protected location for the release signing key before that public pilot.
