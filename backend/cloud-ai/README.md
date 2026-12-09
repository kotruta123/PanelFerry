# Context AI

The Panel Ferry web and mobile readers can use this optional Cloudflare Worker for contextual translation. Text requests send extracted text, adjacent dialogue, language codes and a short-lived Firebase ID token. When the reader opts in to AI artwork recognition, the Worker can receive one JPEG crop and nearby transcriptions so Gemma can read and translate missed dialogue. Publisher URLs, cookies and passwords stay on the device. The Worker stores daily request counts keyed by a hash of the Firebase UID and a service-wide estimate of reserved Neurons. It discards earlier counts on the next successful reservation. Keep request-body, model-prompt and response logging disabled.

## Deployment

1. Sign in to an authorized Cloudflare Workers Free account with `npx wrangler login`. Keep the account on Free to avoid metered overage. Enable the free Workers AI binding in your account if prompted.
2. Confirm `FIREBASE_PROJECT` in `wrangler.toml`. Add your production web origin to `CORS_ORIGINS` when you move GitHub Pages to a custom domain. The app uses the same verified Firebase identities for web and native. The `null` origin supports the iOS custom URL scheme. Requests with that origin still require the same bearer token. Omit it if you deploy for web only.
3. Run `npm ci`, `npm test`, then `npx wrangler deploy` from this directory. The deployed Worker origin is configured in `reader/web-config.js`, which the Pages build uses by default. For another deployment, set `PANELFERRY_AI_ORIGIN` in GitHub Actions to override the web endpoint.
4. Sign into the reader with a verified account. Enable Context AI in translation settings or choose it for a chapter. Check that the indicator identifies Context AI on eligible translations. Test artwork recognition with a synthetic JPEG containing dialogue in a known position. Verify Korean questions, stutters and names against the original text on a licensed test chapter.

## Requests and limits

Use `POST /v1/translate` with a verified Firebase bearer token. A text request contains `from`, `to`, `texts`, `context` and `dialogue` and returns `{texts}` in the original order. With `partial: true`, the response uses `null` for individual lines without a usable result. Older clients receive an error if any line is missing. For artwork, send `from`, `to`, optional `context`, and `image: {mime: "image/jpeg", data}`. Use standard base64 in `data` and a JPEG up to 384 KiB and 1,280 pixels per side. The response contains `{regions}`, with up to 12 regions carrying `text`, `translated`, `lang`, `confidence` and `box`. Each box uses normalized `[x, y, width, height]` in the supplied crop. Russian and Ukrainian artwork translations must contain Cyrillic lettering. An empty list means the model returned no legible dialogue. The reader checks placement and keeps originals available for review.

GPT-OSS-120B translates recognized dialogue. Gemma 4 reads opted-in artwork crops. The Worker uses JSON output and caps generation at 1,536 tokens for text and 1,600 for artwork. Both modes share a daily pool of 32 requests per verified reader and up to 100 across the service. A separate service-wide ceiling of 9,000 estimated Neurons applies to that same pool. The estimate counts UTF-8 prompt bytes conservatively, adds allowances for the chat template and one JPEG, and reserves the full output ceiling at the published model rates. This can reduce the request count for large batches. Cloudflare enforces its account-wide Workers Free allocation of 10,000 Neurons per UTC day, which covers any other Workers AI activity on the account. Requests count once reserved, including later model errors. The reader can fall back to on-device translation when Context AI misses a line or reaches its allowance.

Package tests use mocked model responses to verify the protocol, conservative reservations and structured output validation.

[Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)
[GPT-OSS-120B model reference](https://developers.cloudflare.com/workers-ai/models/gpt-oss-120b/)
[Gemma 4 model reference](https://developers.cloudflare.com/workers-ai/models/gemma-4-26b-a4b-it/)
[Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)
