# Browser practice and hosting

Open [Interview Workbench](https://armandsyah.github.io/interview-mcp/practice/) in a browser. Search the 380-question library for **Merge Nearby Delivery Holds**. Select a language and edit the starter. Open **Practice coach** for a hint. If the runner is available, sign in and select **Run examples**. Return in the same browser profile to resume. **Save file** downloads your code.

The browser stores a separate draft, visible hints, and public example results for each question and language. Clearing site data removes these records. Passing the worked examples is a practice result. The desktop app also supports its graded test suite, full whiteboard, and optional model providers.

## Resume a shared interview

On either client, open **Online interview** and sign in to the same account.
Under **Saved in this account**, select **Resume** for the interview you want.
Each interview keeps its own answers, even if you practice the same question twice.

**Share answer** sends the answer for the current stage. Unsent answers stay in the open dialog.
If another device changes the stage, select the original stage under **Earlier stage** and choose **Revisit stage**.
If the interview has ended, you can still copy the text from the open dialog.
Closing the dialog, signing out or switching accounts clears unsent answers.

After your plan expires, use **Export interview** to download your shared history.
To download an existing report, select **Open interview debrief**, then **Export debrief**.
Neither file includes unsent answers.

## Use a chat subscription

Open the coach panel and expand **Use ChatGPT or Claude**. Review **Text to copy**. Select the draft checkbox to include your code or design notes. Select **Copy excerpt**, then open the provider you use. Paste the excerpt and send it in that chat. You sign in with the provider there. Responses stay in the provider’s chat.

The in-app coach uses its configured model independently. The desktop app starts its built-in interview server when you open it. To use its tools from another Model Context Protocol (MCP) client, follow the [MCP setup guide](mcp-server.md).

## System design

Open the [browser design studio](https://armandsyah.github.io/interview-mcp/practice/design/). Select a system design question. Draw components and connections. Record your decisions. Save a checkpoint before revising your approach. The studio stores your work in the current browser profile.

## Execution

The web app uses one hosted runner for Python, C++, Go, Java, C#, Rust, JavaScript and TypeScript.
A microVM is a temporary virtual machine that separates the run from the web app.
A static site alone cannot execute code. The hosted service must be available for a run.

Sign in before you run code. Review the code and inputs. Confirm the run to send the selected draft, question ID and language to Interview Workbench.
The service loads the worked inputs for the question. A custom run also sends the arguments you enter.
If the service is unavailable, you can still edit and export your draft.
Canceling a request does not recall data that the server already received.

The browser stores the results with the tested draft. An edit marks those results as stale.
A custom run does not change your grade. Use the desktop download to practice Python offline with its bundled runner.

**Practice coach** offers hints in order and discusses the first current failure. On supported devices, **Ask a follow-up** uses the browser’s built-in language model. The browser may download the model on first use. Device support depends on the browser and available resources. The desktop app supports an installed Ollama model or a configured Anthropic account. [Chrome Prompt API](https://developer.chrome.com/docs/ai/prompt-api)

## Hosting choices

| Option | Fit and cost | Limits relevant to this app |
| --- | --- | --- |
| Existing GitHub Pages | Free public project demo and installer links. Browser practice needs no account, database, or backend secret. | Published site limit of 1 GB and a soft 100 GB monthly traffic limit. GitHub restricts use as hosting for a commercial SaaS. [Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) |
| Cloudflare Pages | Alternative static host for a public product. Static asset requests are free. Use the same build directory. | Free plan allows 500 builds per month and 25 MiB per asset. Functions share the Workers quota. [Platform limits](https://developers.cloudflare.com/pages/platform/limits/) · [Functions pricing](https://developers.cloudflare.com/pages/functions/pricing/) |
| Supabase plus an isolated runner | Add opt-in accounts, cloud sync, and server-verified submissions. Keep compiler jobs outside the database and web request process. | The Free plan includes 500 MB database space and may pause after inactivity. Pro starts at $25 per month. Check the [deployment comparison](deployments/2026-12-12-staging-review.md) before a staging test. [Supabase pricing](https://supabase.com/pricing) |

For paid production use, move the frontend to a commercial-compatible host. Use a dedicated execution service with per-user quotas, deadlines, output limits, and disabled runner network access. Budget model usage separately. Keep the current free browser path available during outages. No paid resources are required for the public demo.

## Reproduce the site

From the repository root, run the catalog generator after changes to the public questions or language harnesses.

```sh
uv run python -m tools.browser_catalog
cd site
npm ci
npm test
npm run build
python3 -m http.server 4173 --bind 127.0.0.1 --directory dist
```

Open <http://127.0.0.1:4173/practice/>. In another terminal, run the browser checks from `site`.

```sh
npx playwright install chromium
npm run test:practice
```

The public site uses the `gh-pages` branch. Publish `site/dist/practice/` at `gh-pages:/practice/`. Copy `site/public/appearance.css` and `appearance.js` to the root for the download page. Six worked examples include text alternatives and local SVGs rendered from the PlantUML sources in `problems/figures/`.

After Pages deploys, run this command from the repository root. Use the same build that you published.

```sh
uv run python -m tools.verify_browser_release
```

The command downloads every file in the published practice build without an account. It compares each file's SHA-256 checksum with the local copy. A missing or stale file reports its path and causes the command to fail. To check a preview, pass its practice URL as an argument.
