# Publish the anonymous website

This build serves the full Free library, the editor, design tools, guides and demos from static files.
It saves drafts in the current browser profile. It has no account callbacks, checkout, grading server or model service.
Use the [staging project](../staging/README.md) for account tests. Existing accounts and desktop work do not change.

## Test without a Cloudflare account

Use Node.js 24 from the repository root. The example project name and address below are for local checks.
Use the actual production address before publishing. The verification command reads local files and prints a SHA-256 digest.

```sh
cd site
npm ci
npx playwright install chromium
export CLOUDFLARE_PRODUCTION_PROJECT=interview-workbench
export IWB_PUBLIC_URL=https://interview-workbench.pages.dev/
npm test
npm run build:production
node production/deploy.mjs --verify
node test/production-browser.mjs
node test/work-transfer-browser.mjs dist-production
python3 -m http.server 4173 --bind 127.0.0.1 --directory dist-production
```

Open [the local site](http://127.0.0.1:4173/). Press Ctrl+C to stop the server.
The browser test uses local files and the security policy from `_headers`. A plain local server ignores that file.
The deploy check binds the project name, public address, file paths and file contents to one digest.

## Configure once

1. Confirm Cloudflare Free and the available project allowance. Use [Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/) with production branch `main`.
2. Create a separate project for production. Use the assigned `pages.dev` address first.
3. In GitHub, set the repository variables in the table below.
4. Create the GitHub environment `workbench-production`. Limit deployments to `main`. Require a release reviewer before publishing.
5. Create a [Cloudflare token](https://developers.cloudflare.com/pages/how-to/use-direct-upload-with-continuous-integration/) with **Account → Cloudflare Pages → Edit** for this account.
6. Store the token only in the environment secret. Set the account variable in the same environment.

| Setting | Location | Value |
| --- | --- | --- |
| `CLOUDFLARE_PRODUCTION_PROJECT` | Repository variable | Name of the existing Direct Upload project |
| `IWB_PUBLIC_URL` | Repository variable | HTTPS origin of this project, with no path, query or fragment |
| `CLOUDFLARE_PRODUCTION_ACCOUNT_ID` | Environment variable | Cloudflare account ID, 32 lowercase hexadecimal characters |
| `CLOUDFLARE_PRODUCTION_API_TOKEN` | Environment secret | Account token with Pages edit access |

The token can affect other Pages projects in the account. Limit access to the environment and review the deployment code before approval.
The uploader checks the project, branch and domain before upload. An optional custom domain must already be active on that project.
No AWS credentials, database passwords, billing keys or model keys are necessary.

## Publish and recover

1. After merge, select **Actions → Cloudflare Pages production → Run workflow** on `main`. Leave **Publish** off.
2. Check the browser, transfer and file results. Confirm the chosen address in the repository settings.
3. Run the workflow again with **Publish** on. Review the commit and destination before approving the environment.
4. Open the home page, both guides and `/demos/` signed out. Verify both videos and the question links.
5. Save and reopen a code draft and a design checkpoint. Confirm that run and submit controls remain disabled.
6. Check `/robots.txt`, `/sitemap.xml`, both download anchors and the response headers. Check that an unknown page returns HTTP 404.
7. After these checks, update the [launch links](../../docs/launch/README.md) and submit the sitemap for the verified host.

A new domain has separate browser storage. Leave GitHub Pages available for old invitations and saved work.
Use **Transfer saved work** on the original site to download a copy. Import the file on the new site.
Verify the draft and checkpoint before deleting any copy. A transfer file can contain personal work.

If a check fails, stop invitations. Use [Pages rollback](https://developers.cloudflare.com/pages/platform/rollbacks/) to restore the previous production deployment.
On the first release, direct visitors back to GitHub Pages. Preserve both sites for recovery.
A rollback changes the served files. It does not move or erase local drafts.
