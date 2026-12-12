# Google and GitHub sign-in

Email sign-in still works. To enable another provider, configure Supabase first, then rebuild both clients.
A new provider can create an account if the project allows signups.
The website setting `signupMode` only controls the email signup form.
Use Supabase Auth to enforce the signup policy.

## Set up each environment

1. Create a [Google web client](https://supabase.com/docs/guides/auth/social-login/auth-google) and a [GitHub OAuth app](https://supabase.com/docs/guides/auth/social-login/auth-github).
2. Register the Supabase callback shown in the project dashboard with both providers.
   For a hosted project, this URL is `https://<project-ref>.supabase.co/auth/v1/callback`.
3. Enter each client ID and secret under **Authentication → Providers** in Supabase.
   Keep secrets out of the website, app, and repository.
4. Enable each provider and [manual identity linking](https://supabase.com/docs/guides/auth/auth-identity-linking).
5. Add the two [redirect patterns](https://supabase.com/docs/guides/auth/redirect-urls) below under **Authentication → URL Configuration**.
   Replace the example website address with the exact deployment path.
   Each client adds a new random state to the query string for each attempt.

| Client | Allowed redirect |
| --- | --- |
| Website | `https://workbench.example/auth-callback.html?state=*` |
| Desktop | `http://127.0.0.1:45873/interview-auth?state=*` |

Keep the host and path fixed. Preserve any existing email confirmation redirects.
For a deployment under `/interview-mcp/`, include that path before `auth-callback.html`.

## Enable the controls

Add these public fields to the existing `site/public/config.json` for the target environment.

```json
{
  "oauthProviders": "google,github",
  "oauthCallbackUrl": "https://workbench.example/auth-callback.html"
}
```

Use `google` or `github` to enable only that provider.
Omit both fields to hide these controls.
The website only shows them when the callback origin matches the current website.
Desktop uses the fixed loopback address and requires `hostedInterview` to be `enabled`.
For desktop development, set `INTERVIEW_SUPABASE_OAUTH_PROVIDERS=google,github` with the existing project URL and publishable key.
The previous single-provider variable `INTERVIEW_SUPABASE_OAUTH_PROVIDER` still works.

Rebuild the site and the desktop app with `npm run build` in each package.
Test the deployed callback in the intended environment before release.
Local tests simulate provider responses and cannot confirm a project setting or a provider registration.

## Sign in or link an account

Choose **Continue with Google** or **Continue with GitHub**.
The website opens a separate window. Desktop opens the system browser.
Both use [Proof Key for Code Exchange](https://supabase.com/docs/guides/auth/sessions/pkce-flow).
Only the client that started the request holds its verifier.
Close the interview dialog to cancel, or select **Cancel sign-in** on the account page.
The request expires after two minutes.

Supabase can automatically link verified addresses that match.
If the provider uses another email address, first sign in to the account you want to keep.
Select **Link Google** or **Link GitHub** from that account.
An identity already in use by another account cannot move through this flow.
Both clients check the [linked identities](https://supabase.com/docs/reference/javascript/auth-getuseridentities) after Supabase returns the sign-in code.
The selected provider must appear under the original account ID before the app confirms the link.
The original session, subscription and shared interview history stay with that account.
Signing in does not upload local drafts.

## Verify the installation

1. Sign in with a test account on the website.
2. Create a shared interview only after you select what to share.
3. Link another provider from the same account.
4. Sign in through that provider on desktop.
5. Verify that the same account shows the original interview and subscription.
6. Use a separate test account to check that it cannot read or update that interview.
