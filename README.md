# Nuvio Recap

A year-in-review story for Nuvio users, in the style of a "wrapped" recap, built from their synced watch history.

**Try it: https://nuvio-recap.recaps.workers.dev**

It's plain HTML, CSS and JS with no build step, in `public/`, and it runs in the browser. A small Cloudflare Worker (`worker/index.js`) serves it and holds the one secret Trakt sign-in needs. Without the Worker, the site still works with Nuvio alone.

## How it talks to Nuvio

Nuvio has no documented public API. The app uses the same Supabase-backed sync endpoints that the official apps use. These come from the open-source clients (`NuvioMedia/NuvioTV` and `tapframe/NuvioMobile`):

| Step | Call |
|---|---|
| Discover the server | `GET {server}/.well-known/nuvio` returns `backend_url` and `publishable_key`. This also works for self-hosted servers. |
| Start sign-in | `POST /rest/v1/rpc/start_device_login_session` with `{p_device_nonce, p_redirect_base_url, p_device_type, p_device_name}`. Returns a code and a `nuvio.tv/link?code=…` URL. |
| Wait for approval | `POST /rest/v1/rpc/poll_tv_login_session` with `{p_code, p_device_nonce}` until `status` is `approved` |
| Get a session | `POST /functions/v1/tv-logins-exchange` with `{code, device_nonce}` returns `access_token` |
| Or: email sign-in (optional) | `POST /auth/v1/token?grant_type=password` with `{email, password}` |
| Profiles | `POST /rest/v1/rpc/sync_pull_profiles` |
| Watched items | `POST /rest/v1/rpc/sync_pull_watched_items` with `{p_profile_id, p_page, p_page_size}` |
| Resume points | `POST /rest/v1/rpc/sync_pull_watch_progress` with `{p_profile_id}` |
| Library | `POST /rest/v1/rpc/sync_pull_library` with `{p_profile_id, p_limit, p_offset}` |

By default, sign-in works like linking a Nuvio TV: the person signs in on nuvio.tv and approves the app, so this site never handles a password. Email and password sign-in is offered as an option. The password goes straight from the browser to the Nuvio server, the field is cleared right away, and neither the email nor the password is stored. The access token stays in memory and is dropped when the tab closes.

Every data call sends the `apikey` header with the publishable key and `Authorization: Bearer <access_token>`. `p_profile_id` is the profile's `profile_index`. The server allows CORS from any origin, so no backend is needed.

The app only reads data. It never calls the `sync_push_*` or `sync_delete_*` endpoints.

Metadata (posters, genres, runtime, cast and year) comes from `{addon}/meta/{type}/{id}.json`. The user's own metadata addon is tried first, and Cinemeta fills in anything it misses.

## Trakt and Simkl

People who also track on Trakt or Simkl can connect those accounts to add their history. Both use a device code: the person approves on trakt.tv or simkl.com, and this site never sees a password. Each token is used once to read the history, then revoked right away.

| Service | Sign-in | History |
|---|---|---|
| Trakt | `POST /oauth/device/code`, then poll `POST /oauth/device/token`. Both go through the Worker (`/api/trakt/device/*`), because older Trakt apps need a client secret at the token step. Newer apps have none. | `GET /sync/history?start_at&end_at&limit=1000&page=N&extended=full`, called from the browser. This returns every play, so rewatches count. |
| Simkl | AUTH V2 device flow: `POST /oauth2/device`, then poll `POST /oauth2/token`. No secret is needed, so it runs in the browser. | `GET /sync/all-items/{movies,shows,anime}/all?extended=full&episode_watched_at=yes` |

Watches from different services are matched by IMDb id (else TMDB) plus season and episode. A watch less than 12 hours from one already counted is treated as the same watch, because Nuvio often scrobbles to Trakt too.

### Setting up the apps

1. **Trakt:** create an app at https://trakt.tv/oauth/applications/new. Newer Trakt apps show only a Client ID, which is all this site needs. Older ones also show a Client Secret.
2. **Simkl:** at https://simkl.com/settings/developer/, register an **AUTH V2** app of the type "TV, devices & command line". This site only uses the device flow, so that type needs no redirect URI and no secret.
3. In Cloudflare, go to Workers & Pages → this Worker → Settings → Variables and Secrets and add:
   - `TRAKT_CLIENT_ID` (Text)
   - `TRAKT_CLIENT_SECRET` (**Secret**), only if your Trakt app has one
   - `SIMKL_CLIENT_ID` (Text)

   `wrangler.jsonc` sets `keep_vars`, so deploys leave these alone. Never commit the secret.

A source with no settings is hidden on the page.

## Run locally

```
npx wrangler dev
```

Then open http://localhost:8787. Put the ids in `.dev.vars` (ignored by git), for example `TRAKT_CLIENT_ID=…`. Use "Preview with sample data" to see the recap without an account. For Nuvio alone, `python -m http.server 5173 --directory public` also works.

## Deploy (free)

The live site is a Cloudflare Worker connected to this repository. Every push to `main` deploys in about a minute and a half. To run your own copy, fork the repository, then in Cloudflare go to Workers & Pages → Create → Import a repository and pick the fork. `wrangler.jsonc` holds the settings.

Any static host can serve `public/` on its own. Nuvio sign-in works there, but the Trakt and Simkl rows stay hidden.

## Security

- After the data loads, the app signs the Nuvio session out (`POST /auth/v1/logout?scope=local`). It also signs out if you cancel, hit an error or close the tab. The refresh token is never kept.
- Trakt and Simkl tokens are used once to read the history, then revoked (`/oauth/revoke`, `/oauth2/revoke`). The Trakt refresh token never leaves the Worker. The Worker keeps no data, accepts its `POST` routes only from this site's own pages, and sends every response with `Cache-Control: no-store`.
- If a Trakt client secret is used, it lives only in Cloudflare as an encrypted secret, never in this repository.
- `_headers` sets a strict Content-Security-Policy: scripts only from this site, no framing by other sites, no `<base>` or form targets. It also sets `nosniff`, `no-referrer` and a Permissions-Policy that turns off the camera, microphone and location. Cloudflare Pages and Netlify both apply it automatically.
- Network calls, posters and metadata are allowed to any HTTPS host, because people use self-hosted Nuvio servers and their own addons. Plain `http://` servers are not supported.
- Text from addons is escaped before it's shown, and the share card is drawn with canvas text.

## Known limits

- Nuvio keeps one watched row per movie or episode, so Nuvio rewatches count once. Trakt rewatches count.
- Simkl history before an episode-level date (shows marked complete in one go) may be missing from the year.
- Titles that Simkl knows only by an anime id (MAL, AniDB) get no poster from Cinemeta.
- These endpoints are internal to Nuvio and could change without notice.
