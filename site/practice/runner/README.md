# Browser execution

All eight languages use the same Workbench endpoint. When the candidate confirms a run, the browser posts the question ID, language, and source to `api/examples` under the site root. A custom run also includes an array of arguments. The request includes the Supabase access token. It omits cookies and rejects redirects. The server supplies the published examples. It runs each case in a new Firecracker microVM.

Serve the endpoint behind the same origin as the website. A static deployment alone cannot run code. The editor keeps the draft if execution is unavailable. Browser example results remain practice feedback. Only the authenticated judge can record a verified submission.

If a response is lost, confirm the same run in the same tab to retrieve its result.
The browser saves a random request ID and a hash of the account and request in session storage.
The retry record contains no token, source text, arguments or result. If storage is unavailable, the record lasts until reload.
The browser never retries automatically. If the result has expired, confirm a new run to use another start.

See the [judge setup](../../../services/code_judge/README.md).
