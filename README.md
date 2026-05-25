# SFMC Journey Builder Custom Split Activity: Send Data to API

This starter implements a Marketing Cloud Engagement Journey Builder `RestDecision` custom activity.

It sends these fields to a configurable API endpoint:

- `RelatieNummer` - populated from the Journey Entry Source field `KlantNR`.
- `Brand` - selected in the configuration UI.
- `TemplateId` - entered in the configuration UI.

It routes contacts to one of these paths:

- `success` - required data was present and the target API call succeeded.
- `missingData` - `RelatieNummer`/`KlantNR`, `Brand`, or `TemplateId` was empty or unresolved at runtime.
- `apiError` - the target API returned a non-2xx response, returned an application-level error, or timed out.

## Hosted endpoints

The app exposes:

- `/index.html` - configuration UI shown inside Journey Builder.
- `/customActivity.js` - Postmonger-based frontend logic.
- `/config.json` - dynamic Journey Builder custom activity configuration.
- `/save`, `/validate`, `/publish`, `/unpublish`, `/stop` - lifecycle endpoints.
- `/execute` - called for each contact entering the activity; forwards data to `TARGET_API_URL` and returns `branchResult`.

## RelatieNummer binding

`RelatieNummer` is no longer sourced from `{{Contact.Key}}`.

The expected Journey Data binding is:

```text
{{Event.APIEvent-xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx.KlantNR}}
```

The `APIEvent-...` value is journey-specific. When the activity UI opens, `customActivity.js` calls the Postmonger `requestTriggerEventDefinition` event. If Journey Builder returns the Entry Event key, the UI automatically replaces the placeholder with:

```text
{{Event.<detected-event-key>.KlantNR}}
```

The payload sent to the downstream API still uses the API field name `RelatieNummer`:

```json
{
  "RelatieNummer": "123456789",
  "Brand": "VGZ",
  "TemplateId": "WELCOME_001"
}
```

## Local run

```bash
cp .env.example .env
npm install
npm run dev
```

Open:

```text
http://localhost:3000/health
http://localhost:3000/config.json
```

For local tunneling tests with Journey Builder, expose the app with an HTTPS tunnel such as ngrok and set `PUBLIC_BASE_URL` to the HTTPS tunnel URL.

## Validate the success path locally

```bash
curl -X POST http://localhost:3000/execute \
  -H "Content-Type: application/json" \
  -d @samples/example-execute-payload.json
```

With no `TARGET_API_URL`, expected response:

```json
{
  "branchResult": "success",
  "status": "MOCK_OK",
  "apiStatusCode": 0,
  "message": "No TARGET_API_URL configured. The activity is running in local echo mode.",
  "correlationId": "",
  "missingFields": "",
  "errorCode": "",
  "isError": "false"
}
```

## Validate the missing-data path locally

```bash
curl -X POST http://localhost:3000/execute \
  -H "Content-Type: application/json" \
  -d @samples/example-execute-payload-missing-klantnr.json
```

Expected response:

```json
{
  "branchResult": "missingData",
  "status": "MISSING_DATA",
  "apiStatusCode": 0,
  "message": "Missing required field(s): RelatieNummer",
  "correlationId": "",
  "missingFields": "RelatieNummer",
  "errorCode": "MISSING_REQUIRED_DATA",
  "isError": "true"
}
```

Journey Builder uses `branchResult` to route the contact to the matching outcome path.

## CloudPage target endpoint for development

1. In Marketing Cloud Engagement, create a CloudPage or Code Resource.
2. Paste the code in `samples/cloudpage-test-endpoint.html`.
3. Publish the page.
4. Copy the published URL into `.env` as `TARGET_API_URL`.
5. Restart the Node app.

The CloudPage returns JSON with `status`, `message`, `correlationId`, and the values it received. To force an API error in the CloudPage test endpoint, use `TemplateId = FORCE_ERROR`.

## Replace the CloudPage with the real API

Change only environment configuration:

```text
TARGET_API_URL=https://api.example.com/path/to/endpoint
TARGET_API_AUTH_HEADER_NAME=Authorization
TARGET_API_AUTH_HEADER_VALUE=Bearer your-token-or-api-key
```

Keep the Journey Builder activity unchanged unless the payload fields or response mapping change.

## Register in Marketing Cloud Engagement

1. Host this app on a public HTTPS endpoint.
2. Go to Marketing Cloud Engagement Setup > Apps > Installed Packages.
3. Create or open an installed package.
4. Add a Journey Builder Activity component.
5. Use the hosted base URL as the endpoint URL.
6. Copy the generated Journey Builder component key into `APPLICATION_EXTENSION_KEY`.
7. Redeploy or restart the app.
8. Verify `https://your-host/config.json` contains the same key in both `key` and `configurationArguments.applicationExtensionKey`.

If you previously dragged the older REST version of this activity onto a journey, remove it from the canvas and drag the updated activity again so Journey Builder loads the `RestDecision` type and outcomes.

## Configure in Journey Builder

1. Configure the Journey Entry Source first.
2. Make sure the sendable entry Data Extension contains a field named `KlantNR`.
3. Drag this custom split activity onto the canvas.
4. Open the configuration modal.
5. Confirm that `Detected Entry Event Key` is populated.
6. Confirm that `RelatieNummer` has been auto-set to something like:

```text
{{Event.APIEvent-11111111-2222-3333-4444-555555555555.KlantNR}}
```

7. Select `Brand`.
8. Enter `TemplateId`.
9. Click Done.
10. Connect the three outcomes in the journey canvas:
    - Success
    - Missing required data
    - API error

## Production notes

- Host the app on a public HTTPS endpoint.
- Do not use `{{Contact.Key}}` for `RelatieNummer`; this implementation expects `KlantNR` from Journey Data.
- Keep `USE_JWT=false` during the initial build. Turn it on only after adding JWT verification to `/execute` and lifecycle endpoints.
- The `/execute` endpoint intentionally returns HTTP 200 for business errors so Journey Builder can route contacts via `branchResult` instead of treating the call as a failed activity execution.
- Add future personalization fields in four places:
  1. `public/index.html`
  2. `public/customActivity.js`
  3. `server.js` config schema and default `inArguments`
  4. `.env` `FORWARDED_FIELDS` and `REQUIRED_FIELDS` as needed
