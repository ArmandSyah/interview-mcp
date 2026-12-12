# Public release plan

The browser workspace and desktop previews are public. Browser practice opens without an account. Public account registration and checkout remain separate release steps. [Practice in your browser](https://armandsyah.github.io/interview-mcp/practice/) · [Desktop downloads](https://armandsyah.github.io/interview-mcp/#downloads)
The later [subscription comparison](subscription-options.md) evaluates a USD 10 monthly service, signup, and download hosting.
That proposal preserves existing perpetual pack licenses and free local practice.
The desktop app is the first release.
The [Supabase guide](supabase-hosting.md) identifies the deployed tools and remaining work.

## App and cost limits

The app has a coding workspace and a system-design workspace.
Select **System design** to open the built-in Excalidraw whiteboard.
Select **Coding** to open the code editor.
The MCP engine can also supply practice tools to VS Code.
There is no VS Code whiteboard extension.

Local practice must continue without an account or internet connection after installation.
The Windows preview at `3637aac` includes a Python runner. Install it, open a Python question, and select **Run tests**. The Linux and Mac previews at `e9f2c5f` use Docker and Piston for grading. [Windows preview](https://github.com/ArmandSyah/interview-mcp/releases/tag/desktop-v0.2.0-windows-preview.3637aac) · [Linux and Mac previews](https://github.com/ArmandSyah/interview-mcp/releases/tag/desktop-v0.2.0-preview.e9f2c5f)
On first launch, the desktop app selects an installed local Ollama model if it supports chat and tool calls.
Other users can choose a provider in Settings or use built-in hints.
The user supplies a local model or an API key for the user's account.

Desktop languages that use Piston run in the local Docker service.
A virtual private server (VPS) and a hosted model are not necessary for the first release.

This plan does not change saved attempts, checkpoints, or reflections.
Those records keep their content revisions and local ownership.
An account must not cause an automatic upload of practice data.

## Release sequence

| Stage | Deliverable | Condition before the next stage |
| --- | --- | --- |
| Local preview | Coding, code tests, submissions, design whiteboard, saved drafts, and unsigned installers. | Native source tests and packaged tests give correct results with Piston. |
| Public desktop release | Signed installers, release notes, checksums, license notices, and installation instructions. | Installation and upgrade tests give correct results on clean machines for each release platform. |
| First paid pack | Reviewed questions, a specified price, checkout, and signed pack licenses. | Purchase, duplicate notification, refund, and download recovery tests give correct results. |
| Optional accounts | Sign-up, sign-in, purchase recovery, and account deletion. | Identity isolation and session revocation tests give correct results. |
| Optional hosted practice | Supabase practice storage and MCP tools, with local code execution. | Account access, cost limit, isolation, and recovery tests give correct results. |

The table gives release requirements, not test results.

## User sign-ups

Accounts are optional for local practice.
Purchase recovery is the first account feature. Practice synchronization is not part of this feature.
The app must keep a **Continue locally** button.
Sign-out must not erase local drafts or purchased packs.

The Python HTTP server uses database-issued bearer keys. It does not accept Supabase session tokens.
The Supabase Edge Function accepts Supabase account tokens after token verification.
These are different servers.
The desktop can use a Supabase account token that an operator supplies.
Automatic sign-in and token refresh are not available.

An identity provider identifies the user and supplies a session token.
The private Edge Function uses Supabase Auth for token verification.
Desktop sign-in with the provider is part of the plan.
The plan uses GitHub sign-in as the first method. A configured mail service is necessary for email recovery.
Before provider selection, examine the service regions, limits, email costs, and mail delivery.

The desktop app is a public OAuth client. It must not contain an OAuth client secret.

Use the system browser, not an embedded login page.
Use the authorization code flow with Proof Key for Code Exchange (PKCE).
A PKCE verifier is a value that the app keeps for one authorization request.
PKCE makes this verifier necessary to get tokens with the authorization code.
The design must obey [OAuth for native apps](https://www.rfc-editor.org/rfc/rfc8252).
Before provider selection, do a native PKCE prototype with registered callback URLs on each target platform.

Sign-in procedure in this plan:

1. Make a random state value and a PKCE verifier in the Electron main process.
2. Start a temporary callback listener on `127.0.0.1`.
3. Open the configured authorization URL in the system browser.
4. Accept only the configured callback path and the initial state value.
5. Get the access token and refresh token with the authorization code and verifier.
6. After success, cancellation, or timeout, close the listener.
7. Keep the refresh token in OS secure storage.
8. Keep the access token in memory in the Electron main process.

If OS secure storage is not available, the account session must not continue after the app stops.
The renderer must not receive tokens. The Python practice engine must not receive account credentials.
Each concurrent sign-in request must use a different state value and verifier.
Expired codes, incorrect state values, and token exchange failures must not make sessions.
The [Supabase PKCE guide](https://supabase.com/docs/guides/auth/sessions/pkce-flow) gives instructions for code exchange and the verifier.

### Account records and ownership

These records are part of the plan. They are not records in the installed SQLite schema.

An account identifies one registered user. A purchase records one payment order.
An account session gives access after sign-in. It is not a practice session.
An entitlement is a record that gives access to a purchased pack.

- An account has one permanent ID and zero or more purchases. The ID must not contain personal information.
- After claim verification, each purchase has one account. Before claim verification, a purchase can have no account.
- An account can have zero or more sessions. Each session has one account.
- Each purchase has one provider order ID. The service must reject requests for duplicate orders.
- A purchase can give one or more entitlements. Each entitlement has one purchase.
- Each entitlement identifies one pack and its licensed version range.
- A payment notification identifies a provider event. Duplicate notifications must not make duplicate entitlements.
- New local workspaces have no account association. An account can have more than one local workspace.

An email address is contact information, not an account ID or proof of purchase ownership.
The service must validate a purchase claim with the payment provider or a single-use claim token.
The service must not merge accounts only because their email addresses are the same.

The service must obey the retention policy when it removes hosted identity and recovery records during account deletion.
The deletion operation must identify financial records that the service cannot immediately remove.
Local practice and offline licenses stay on the user's computer until the user removes them.
User consent, a conflict policy, and a deletion contract are necessary before practice synchronization.

## Revenue model

The first paid item in this plan is a question pack. A subscription is not necessary for basic practice.
The app keeps its Apache 2.0 license. A paid pack has a license for its content.

The price of the app is USD 0.
The app keeps the editor, whiteboard, saved drafts, sample hints, and local execution.
Paid packs add questions and explanations that a reviewer examined independently.
Do not include copies of LeetCode questions or content without publication rights.
Do not supply hosted AI or code execution without limits.

The price experiment in this plan is USD 19 to USD 29 for one pack.
These prices are not published prices. They do not show that users will make purchases.

First record the number of users that complete the sample questions and send requests for more questions.
Then record purchases, refunds, support time, and the number of users with more than one practice session.
After you collect this data, select a price. Collect usage data only with user consent.

The pack format gives continued offline access to purchased releases.
Its date limit is for new pack releases. Users can use installed content after this date.
The format cannot immediately cancel an offline license after a refund.
The refund policy must give that information. A different license contract is necessary for a subscription.

### Checkout and fulfillment

This plan uses Lemon Squeezy as the hosted checkout provider.
It is the merchant of record for its transactions.
Provider approval is necessary. The provider must accept sellers in the selected country.

Its published base fee is 5% plus USD 0.50 for each sale. The provider can add other fees.
The platform fee uses the full order total. This total can include tax.
Examine the [pricing page](https://www.lemonsqueezy.com/pricing) and [fee terms](https://docs.lemonsqueezy.com/help/getting-started/fees).

Before launch, examine these terms again. This plan is not tax advice.

For an order total of USD 29, the base fee is USD 1.95.
The remaining USD 27.05 is before taxes, other fees, refunds, support, and content costs.
This example is not a revenue forecast.

The first preview can use manual fulfillment after payment verification.
The owner signs a license in a different directory.
This directory must not be in the source repository or installer build inputs.
The owner supplies the pack and license files.
The app validates signatures locally. A license server is not necessary during practice.

Automatic fulfillment adds a small HTTPS service, not a public Piston server.
A webhook is a payment notification that the checkout provider sends to that service.

The service must validate the webhook signature before it changes purchase records.
It must process duplicate notifications, retries, and refunds. Notifications can have a different time sequence from payments.
Before it supplies a license, the service must make sure that the order status is correct.
The service must not accept a checkout success page as payment verification.
Do not put signing keys or payment API secrets in the app or source repository.

## Deployment without a practice server

The first public release contains installer downloads and documentation.
Use GitHub Releases for installer assets. See [GitHub release documentation](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases).
The [download website plan](download-site-plan.md) uses static hosting and versioned installer links.
The update verifier accepts assets from this repository's GitHub Releases only.
A verifier change and new tests are necessary before the app can use a different download host.

Local SQLite is the practice database.
No central database is necessary for the desktop release without paid packs.
An always-on license service is not necessary for manual pack fulfillment.
Thus, a VPS is not a prerequisite for the first users.

If automatic fulfillment becomes necessary, compare a small managed function with a small server.
Before you configure a service, set a monthly cost limit.
Store only identity, purchase, entitlement, and notification records in the hosted database.
Keep user code and diagram images out of the payment service.

Use a durable queue for license requests.
If the user does not get a license, send it again.
Before paid transactions, do a backup and restore test of purchase records.

An optional service for hosted practice has different design requirements.
Piston must operate on isolated execution workers, not on a server with payment credentials or an account database.
The local privileged-container setup is not an isolation boundary for users of a public service.
Limits for each user, abuse controls, monitoring, and recovery procedures are necessary for the hosted service.
Do not make port 2000 available to internet clients.

## Packaging and public release

PyInstaller bundles the Python MCP engine.
Electron Builder packages that engine with the desktop UI and public examples.
Node.js, uv, and Python are not necessary to start a packaged app.
Windows users need Docker only for languages that use Piston in the selected build.

The package formats are Linux AppImage, Linux Debian package, Windows installer, and macOS disk image.
The Desktop workflow runs native jobs on Linux, Windows, Apple silicon Macs, and Intel Macs. Check the native job for the commit listed with each download. [Desktop workflow](../.github/workflows/desktop.yml)
Local Linux artifacts are unsigned previews.

Linux runs service tests, source tests and packaging in parallel.
Linux splits the source and installed suites into three jobs each.
The three installed jobs and a separate offline job extract the same Debian package.
The third installed job checks both clients after the UI tests, even if those tests fail.
The offline job runs with only loopback available. It must pass, and a failure does not stop the installed tests.

Windows and full Mac runs split the service tests across the source jobs.
The packaging jobs run the five tests that require the bundled backend.
An ordinary Mac run has no separate source jobs, so its packaging job runs all service tests.
The Windows jobs install the same Windows package. Both Mac jobs for one architecture use the same disk image.

For each sharded suite, CI compares the reported test IDs with the list that Playwright discovered before the split.
Each test must occur exactly once. Missing shards, unfinished tests and runner errors fail the check.
The temporary 99% threshold counts only tests that ran. CI applies it separately to each complete source or installed suite.
Review the failed test names in the job summary even if the suite meets the threshold.

Before a public release:

1. Set one version for the app, engine, and release manifest.
2. Do the backend, desktop, Docker integration, and native UI tests.
3. Prepare each supported package on its target operating system.
4. Do packaged tests in a different directory from the source checkout.
5. Do installation, upgrade, backup, and uninstall tests on clean machines.
6. Examine the dependency and font license inventory.
7. Add platform signatures and macOS notarization where applicable.
8. Configure public verification keys without adding private keys to the repository.
9. Sign a manifest that contains each installer's hash, byte count, platform, and architecture.
10. Prepare release notes, checksums, support instructions, and limits.
11. Create a draft release for the owner's inspection.
12. Get owner approval before publication.

OS signatures identify the installer publisher. The signed update manifest authenticates the download metadata.
These mechanisms are different. Release tests are necessary for the two mechanisms.

The app and engine must use the same release version.
An installer must not open a database version that it cannot read.
Recovery uses the backup from before the upgrade. It does not use an unsupported database downgrade.

The release must keep practice records when the user uninstalls or upgrades the app.
Data removal must be a different user-requested operation.
An installer must not start Docker, download a model, or send practice data without the user's request.

## Work that is not part of this plan

This document does not configure accounts or make a domain purchase.
It does not select a service plan with a charge or publish an installer.
Owner approval is mandatory for provider costs, pack terms, production keys, and the public release.
Accounts and checkout are subsequent work.
