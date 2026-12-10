# Nuvio Recap

A year-in-review story for Nuvio users, in the style of a "wrapped" recap, built from their synced watch history.

**Try it: https://nuvio-recap.recaps.workers.dev**

It's a static site (plain HTML, CSS and JS, with no build step) and runs entirely in the browser.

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

## Run locally

```
python -m http.server 5173
```

Then open http://localhost:5173. Use "Preview with sample data" to see the recap without an account.

## Deploy (free)

It's a static folder with no build step and no server, so any free static host works.

- **Netlify Drop (quickest, no Git):** go to https://app.netlify.com/drop and drag the `nuvio-recap` folder onto the page. You get a URL right away. Make a free account to keep it permanently and to rename the site.
- **GitHub Pages:** push the folder to a public repository, then go to Settings → Pages → Deploy from branch → `main` / root. The site goes live at `https://<user>.github.io/<repo>/`.
- **Cloudflare Pages:** go to Workers & Pages → Create → Pages → Upload assets and upload the folder.

All three serve over HTTPS, which `crypto.getRandomValues` and the clipboard need.

## Security

- After the data loads, the app signs the Nuvio session out (`POST /auth/v1/logout?scope=local`). It also signs out if you cancel, hit an error or close the tab. The refresh token is never kept.
- `_headers` sets a strict Content-Security-Policy: scripts only from this site, no framing by other sites, no `<base>` or form targets. It also sets `nosniff`, `no-referrer` and a Permissions-Policy that turns off the camera, microphone and location. Cloudflare Pages and Netlify both apply it automatically.
- Network calls, posters and metadata are allowed to any HTTPS host, because people use self-hosted Nuvio servers and their own addons. Plain `http://` servers are not supported.
- Text from addons is escaped before it's shown, and the share card is drawn with canvas text.

## Known limits

- Rewatches count once. Nuvio keeps one watched row per movie or episode.
- History that's tracked only in Trakt (Trakt as the library source) isn't read yet.
- These endpoints are internal to Nuvio and could change without notice.
