# Panel Ferry web

The [public test site](https://kotruta123.github.io/PanelFerry/) is built from `reader/`, which Android and iOS also package. The shared reader handles comics and images, the shelf, panel OCR, available local translation models, reading progress, manual dialogue edits, and fullscreen. Web and mobile use the same Firebase account and synchronization rules for the built-in catalog. Offline artwork and private imported files stay in the browser or device where they were imported. The web app caches its shell after the first visit and offers an installable shortcut in compatible browsers.

**Open Korean test chapter** imports the fixture as an ordinary webpage and runs the installed pipeline. **On-device** and **Offline language packs** work without an account or a plan check once the required language packs are downloaded. Online AI translation requires sign-in and checks the account’s AI chapter allowance. The fixture includes original lettering and a synthetic ad slot. **Try the sample chapter** uses a built-in translation for checking reader controls without a model download.

## Hosting and supported websites

The Pages workflow publishes a static build. Open CORS-enabled URLs and import PNG, JPEG, WebP, ZIP, or CBZ without a relay. Supported publishers that block CORS require the [publisher import Worker](../backend/web-import/README.md). The browser extracts readable text, links for supported chapter navigation, and artwork from static markup. Sites that require browser sessions, JavaScript-generated panels, or gated content can be opened using **Publisher site** when an import is available. The mobile apps retain their separate native publisher WebView. Image ads baked into the art are subject to the reader’s separate promotional-image detection.

The browser never activates imported publisher scripts, frames, or popups. The ad filter removes known network URLs and recognized static ad slots before the reader loads their images. Mobile publisher views also filter delayed overlays in open shadow roots and suppress unsolicited popup navigation when filtering is enabled.

## Cloud configuration

The Pages build uses the deployed public Worker origins in `reader/web-config.js` by default. To use different Workers, set the following repository variables under **Settings → Secrets and variables → Actions → Variables**. Each value is the HTTPS origin of an authorized Worker. The Pages workflow will pick them up on a new run. Native packaging uses the public endpoints in `reader/web-config.js` and needs a new app build when those change.

| Variable | Service |
| --- | --- |
| `PANELFERRY_IMPORT_ORIGIN` | Supported publisher import and image relay |
| `PANELFERRY_AI_ORIGIN` | Context AI for verified readers |

Cloudflare Workers Free has an account-wide daily allocation of 10,000 AI Neurons. The Context AI Worker also enforces reader and service quotas. **Cloud AI** uses Gemma 4 to translate recognized text with nearby dialogue. **Cloud image recognition** optionally sends cropped artwork and nearby dialogue to Gemma 4 when local OCR needs help. **On-device** needs no account unless online AI assistance or cloud image recognition is enabled. **AI translation** uses the public AI Horde chat API directly and requires no Cloudflare allowance, but still requires sign-in and an AI chapter allowance. [Context AI Worker](../backend/cloud-ai/README.md) · [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)

To move the test site to a custom domain, update Pages and DNS, allow the new origin in both Workers, and add the new hostname to Firebase’s authorized domains if account actions use that hostname. Browser storage belongs to its original origin. Sign in and sync supported metadata before switching domains. [GitHub Pages custom domains](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages/about-custom-domains-and-github-pages)

## Local verification

```sh
node tools/build_pages.mjs
python -m http.server --directory outputs/pages 8080
node tests/web-account.mjs
node tests/web-import.mjs
node tests/fullscreen.mjs
node --test backend/web-import/index.test.mjs
npm --prefix backend/cloud-ai ci
npm --prefix backend/cloud-ai test
```

Open the local reader at `http://127.0.0.1:8080/`. The fixture works from that same origin. The test runners use an installed Chromium browser for DOM checks. Set `CHROME_PATH` explicitly if needed.
