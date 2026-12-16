# Context AI

The Panel Ferry web and mobile readers can use this optional Cloudflare Worker for contextual translation. Text requests send extracted text, adjacent dialogue, language codes and a short-lived Firebase ID token. When the reader opts in to AI artwork recognition, the Worker can receive one JPEG crop and nearby transcriptions so Gemma can read and translate missed dialogue. Publisher URLs, cookies and passwords stay on the device. The Worker stores daily request counts keyed by a hash of the Firebase UID and a service-wide estimate of reserved Neurons. It discards earlier counts on the next successful reservation. Keep request-body, model-prompt and response logging disabled.

## Deployment

1. Sign in to an authorized Cloudflare Workers Free account with `npx wrangler login`. Keep the account on Free to avoid metered overage. Enable the free Workers AI binding in your account if prompted.
2. Confirm `FIREBASE_PROJECT` in `wrangler.toml`. Add your production web origin to `CORS_ORIGINS` when you move GitHub Pages to a custom domain. The app uses the same verified Firebase identities for web and native. The `null` origin supports the iOS custom URL scheme. Requests with that origin still require the same bearer token. Omit it if you deploy for web only.
3. Deploy the [membership Worker](../membership/README.md) first. The reader sends its chapter digest in `X-Panel-Chapter` and the relay checks that reservation through `READER_ACCESS` before using AI. Run `npm ci`, `npm test`, then `npx wrangler deploy` from this directory. The deployed Worker origin is configured in `reader/web-config.js`, which the Pages build uses by default. For another deployment, set `PANELFERRY_AI_ORIGIN` in GitHub Actions to override the web endpoint.
4. Sign into the reader with a verified account. Enable Context AI in translation settings or choose it for a chapter. Check that the indicator identifies Context AI on eligible translations. Test artwork recognition with a synthetic JPEG containing dialogue in a known position. Verify Korean questions, stutters and names against the original text on a licensed test chapter.

## Requests and limits

Use `POST /v1/translate` with a verified Firebase bearer token. A text request contains `from`, `to`, `texts`, `context` and `dialogue` and returns `{texts}` in the original order. With `partial: true`, the response uses `null` for individual lines without a usable result. Older clients receive an error if any line is missing. For artwork, send `from`, `to`, optional `context`, and `image: {mime: "image/jpeg", data}`. Use standard base64 in `data` and a JPEG up to 384 KiB and 1,280 pixels per side. The response contains `{regions}`, with up to 12 regions carrying `text`, `translated`, `lang`, `confidence` and `box`. Each box uses normalized `[x, y, width, height]` in the supplied crop. Russian and Ukrainian artwork translations must contain Cyrillic lettering. An empty list means the model returned no legible dialogue. The reader checks placement and keeps originals available for review.

Gemma 4 translates recognized dialogue and reads opted-in artwork crops. The Worker uses JSON output and scales generation to the length of the input, with a ceiling of 2,048 tokens for text and 1,600 for artwork. Both modes share a daily pool of 120 requests per verified reader and up to 300 across the service. A separate service-wide ceiling of 9,000 estimated Neurons applies to that same pool. The estimate counts UTF-8 prompt bytes conservatively, adds allowances for the chat template and one JPEG, and reserves the full output ceiling at the published model rates. This can reduce the request count for large batches. Cloudflare enforces its account-wide Workers Free allocation of 10,000 Neurons per UTC day, which covers any other Workers AI activity on the account. Requests count once reserved, including later model errors. Automatic can fall back to on-device translation when Context AI misses a line or reaches its allowance.

For repeated dialogue the reader can include a `positions` array parallel to `texts`. Each zero-based position refers to a numbered utterance in the supplied scene, even when a retry omits other lines. Returned IDs still correspond to the current request, not the larger scene.

Package tests use mocked model responses to verify the protocol, conservative reservations and structured output validation.

## Private chapter shelf

The same deployment serves `POST /v1/chapters` to verified Firebase accounts. This is separate from the AI chapter reservation and from the Firestore settings document. A request never selects an owner: the verified subject determines a separate SQLite Durable Object named `chapters-v1:<hashed reader ID>` using the existing AI_QUOTA binding. The shared daily reservation object is not used for shelf traffic. Do not log request bodies, titles, user identifiers or tokens.

- `list` returns up to 50 metadata rows without content; `get` reads one edition by ID. An ID is the digest of the target language and canonical chapter fingerprint.
- `put` carries a title, target, ID, gzip/base64 content and `expected` revision (empty on first save). `remove` uses the last known revision. A stale revision yields HTTP 409. Clients check for a lost acknowledgement before reporting a conflict. They never silently replace a different cloud copy.
- Clients allowlist fields, cap inflation at 4 MiB and never restore image locators from the cloud. Source text and image digests must match before the reader applies a translation. The server caps each encoded body at 768 KiB, combined content at 5 MiB, and successful writes at 150 per reader per UTC day. Each row expires 90 days after its last write. Reads filter expired rows; the object's alarm reclaims them.
- Account removal calls `close` after reauthentication and the membership service's protected-account check. This purges the shelf and leaves an empty closed marker so a stale device cannot upload. Existing clients predating chapter sync cannot call this operation; direct users to the updated reader for account removal.

Run the package tests with Node 22 or later (SQLite fixtures) and `node tests/cloud-chapters.mjs` from the repository root for the reader workflow. The per-reader data limits are not a capacity guarantee. Review actual aggregate storage, requests, model usage and latency before expanding the audience. No service-plan or AI budget increase is part of this deployment.

[Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)
[Gemma 4 model reference](https://developers.cloudflare.com/workers-ai/models/gemma-4-26b-a4b-it/)
[Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)
