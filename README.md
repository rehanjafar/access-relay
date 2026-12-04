# Access Relay

A fictional venue routes access incidents through a volunteer report, coordinator verification, and published directions. Reports on the current route hide its directions pending review. A newer report invalidates an earlier approval. This demo does not determine real-world accessibility.

## Run the local rehearsal

Use Node.js 24 and npm. No provider accounts, credentials, or microphone are needed for the local rehearsal.

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:8080. Report the north elevator as out of service. Confirm visitor directions disappear. Try to publish East as a volunteer (denied), then as coordinator after checking the verification box (accepted). Report another issue and refresh. Reset local demo to repeat. The local role selector is only a rehearsal device. Publishing on the shared Docker server requires Alter.

## Check the local build

`npm test` tests the application rules; `npm run test:smoke` builds the site, starts it on an ephemeral local port, and checks the browser assets and rehearsal API over HTTP. It does not call any providers.

## Add voice

Create a **new** public practice ElevenAgents agent with no sensitive data. Copy its ID to the Voice section. Configure two client tools with **Wait for response** enabled:

| Tool | Required string fields | Result |
|---|---|---|
| report_issue | route (north/east), description | Records an observation and returns whether it was saved |
| get_route | none | Current published route, verification time, review status and fallback |

Suggested instructions: “Only discuss fictional River Hall. Ask which route is affected if unclear. Use report_issue for observations. Never claim a report is verified. Call get_route for every route question. If route is null or needsReview is true, direct the visitor to the information desk. Read the supplied steps verbatim and never infer another route.” Click Start voice, allow the mic, report a fictional closure, and ask for directions.

## Deploy to Maritime and configure Alter

1. In [Maritime](https://maritime.sh/docs/web-apps), create a web agent from this GitHub repo. It builds the included Dockerfile. Use a reachable HTTPS URL for the fictional demo and set `DATA_DIR=/data/access-relay` in the agent environment. Verify the volume is attached. The app listens on the supplied PORT.
2. In [Alter](https://docs.alterauth.com/guides/connect-a-custom-api/), create an application and a custom provider restricted to your Maritime hostname, with an API-key credential injected as `X-Api-Key`. Create a high-entropy provider secret. Its preflight is GET `/api/alter-check`. Import `https://YOUR-HOST/api/openapi.json` or manually map POST `/api/alter-publish` as `publish_route`. Treat the preflight as a read and publishing as the protected write.
3. Save the provider secret in Alter and in the Maritime environment as `ALTER_PROVIDER_SECRET`. Create a grant for the backend and require a human approval gate for the publish operation. Use a test approver, then separately confirm that a publish request returns pending before you trust the policy. Never share or reuse the secrets between teams.
4. Configure `ALTER_API_KEY`, `ALTER_GRANT_ID`, `ALTER_TARGET_URL` (full HTTPS callback path), and an independent random `COORDINATOR_TOKEN` in Maritime. Enter that token in the coordinator field. A request without it is rejected by the app. The coordinator's authorized submission goes to Alter, which makes the provider request using its stored credential. The callback checks the incident revision again after approval. Click the approval link, approve as the configured approver, and refresh the visitor route.
5. Rehearse a rejection, an approved publish, and a stale approval (file another report before approving). Confirm history says “Alter provider grant.” Reopen the Maritime workspace and confirm state persists. This account-backed path requires a real grant and was not exercised by the local rehearsal.

No sponsor codes or keys belong in commits. This is a practice project. Follow the organizers' fresh-repo and reuse rules for judged work.
