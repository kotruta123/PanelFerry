# Panel Ferry web imports

The web import worker supports the browser reader with a fixed list of public publisher hosts and associated image hosts. The deployed `panelferry-web-import.panelferry.workers.dev` endpoint is configured in `reader/web-config.js` and the Pages build uses it by default. GitHub Pages can also open CORS-enabled HTTPS sources directly. Local image and CBZ imports run entirely in the browser.

The web reader preserves paragraph and image order in a clean reading view. It extracts content from detached HTML and applies the bundled ad host and slot filters before an approved image is loaded. It cannot run a publisher's JavaScript or reproduce publishers' live layout, embedded iframes, private sessions, or script-only chapters. Use the Android or iOS reader for the publisher layout and use local files for content that requires browser credentials.

MangaDNA chapter links can load chapter images from `cdn01.mangadna.com/online/` and `cdn33.mangadna.com/chapters/`. MangaForFree chapter links can load same-site artwork under `/wp-content/uploads/WP-manga/data/`. The Worker checks the publisher and media path again after redirects.

## Deployment

1. From this directory, run `node --test index.test.mjs`.
2. In `wrangler.toml`, set `READER_ORIGINS` to the exact HTTPS reader origin, without a path. Include additional exact origins separated by commas when moving to a custom domain. The default is the Panel Ferry GitHub Pages account.
3. In a Cloudflare account using Workers Free, run `npx wrangler login` and `npx wrangler deploy`. Set `PANELFERRY_IMPORT_ORIGIN` in GitHub Actions to override the origin defined in `reader/web-config.js`. Deployment requires authorized access to the operator's Cloudflare account.

The Worker sends HTTPS GET requests to allowlisted publisher and image hosts. It does not forward reader credentials, cookies, source HTML as active content, or arbitrary request headers. Each redirect is checked again. Images and HTML have separate type and size limits. Review and update the allowlist if a publisher changes endpoints. CORS limits browser access to configured origins. Cloudflare enforces its own request quotas, and publisher availability still varies by network and region.

[Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
