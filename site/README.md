# Interview Workbench website

[Editor shortcuts, custom inputs, and runner availability](../docs/coding-editor.md)

Choose a coding question, run its worked examples, and resume your draft in the same browser profile. For system design, draw components and save checkpoints.
[Coding practice](https://armandsyah.github.io/interview-mcp/practice/) · [System design studio](https://armandsyah.github.io/interview-mcp/practice/design/)

Sign in and confirm the run before the browser sends code to the Workbench server. Each case requires a fresh microVM. Static hosting alone supports browsing, editing, and saving drafts. [Runner setup](practice/runner/README.md)
The source catalog contains 380 coding questions and the system design curriculum. Public Pages serves the catalog from its deployed revision.
[Browser and hosting guide](../docs/browser-practice.md)

Public browser practice works without an account. The repository also includes a separate site template with Supabase sign-in and Paddle sandbox checkout.
The public configuration connects both clients to the Interview Workbench Supabase project. In a question, select **Online interview** to sign in. Select **Create account** to request email confirmation. Account creation requires Supabase Auth to allow signups and deliver confirmation emails. Billing remains a separate operator setting.

See [Google and GitHub sign-in](../docs/provider-sign-in.md) for provider setup, redirect URLs, and account linking.

## Move saved work

Select **Transfer saved work** in either question library.
Download the file on the old website. Import the file on the new website.
Keep the file private because it contains your code and notes.
The app preserves existing drafts when the two versions differ.
See the [Cloudflare staging and rollback guide](staging/README.md) for tests, deployment settings, and recovery.

## Build and preview

```sh
npm ci
npm test
npm run build
python3 -m http.server 4173 --bind 127.0.0.1 --directory dist
```

Open `http://127.0.0.1:4173`.

## Public configuration

Edit `public/config.json` with public values only:

- `supabaseUrl`: the HTTPS Supabase project URL.
- `publishableKey`: a Supabase publishable key or legacy anonymous key.
- `billingUrl`: the same project's `/functions/v1/billing` URL.
- `paddleClientToken`: a Paddle sandbox client token that starts with `test_`.
- `paymentMode`: `sandbox`.
- `signupMode`: `private` or `public`. An omitted value defaults to `private`.
- Set `hostedCoach` to `enabled` or `disabled`. The default is disabled. Hosted coaching requires a configured Supabase project, a public key, and the deployed coaching service.

The build rejects unknown fields, secret keys, live tokens, and billing URLs outside the configured project. These checks also apply when accounts are disabled. The build copies only the listed website assets and removes stale output.

Never add a Supabase service key, Paddle API key, or webhook secret here. Store those secrets in server settings. Do not store card numbers or security codes. Paddle provides HTTPS checkout and its customer portal. The browser sends only a verified transaction identifier to Paddle checkout.

Keep `signupMode` set to `private` while there is no public signup launch. This hides account creation and preserves existing sign-in and billing. Supabase must also disable new signups. The website setting does not replace that server control.

Before public signup, configure a domain, Supabase email delivery, and the approved redirect origins. Enable new signups in Supabase and set `signupMode` to `public` only for that launch.

Deploy the billing migration and function before enabling checkout. Configure the site's HTTPS origin in the billing CORS allowlist and Supabase redirect allowlist. See `docs/paddle-integration.md` in the repository for server setup and remaining blockers.

Website sign-in applies to the browser session. The desktop app starts its own interview server for local practice.
For a remote desktop workspace, an operator can supply an account token. The billing service verifies subscription events before granting access.
[Desktop account setup](../docs/supabase-hosting.md#desktop-connection)

## Download limits

The public download page links GitHub Release assets for Windows x64, Debian or Ubuntu AMD64, and both Apple silicon and Intel Macs.
Use the source commit and checksum for the package you choose. The account template links the Windows offline preview and includes the ZIP file’s release checksum.
[Public downloads](https://armandsyah.github.io/interview-mcp/) · [Package details](https://armandsyah.github.io/interview-mcp/downloads.json)

## Verification

Configuration tests cover private signup defaults, allowed signup modes, disabled accounts, secret rejection, and billing destinations. Browser checks cover private sign-in, blocked signup attempts, and explicit public signup with mocked services. They do not prove a real provider integration.

Run the browser checks against the local preview:

```sh
npx playwright install chromium
npm run test:browser
```

These checks mock account and payment requests. They do not send email or charge cards. The Website workflow repeats them on pull requests.
