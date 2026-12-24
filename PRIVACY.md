# Privacy Policy — iMBerio (Stremio Enhanced)

**Last updated:** December 24, 2026

This Privacy Policy explains how **iMBerio** (also known as **Stremio Enhanced**, open-source desktop client maintained at [github.com/iiMBdr/stremio-enhanced](https://github.com/iiMBdr/stremio-enhanced)) handles your data when you use the application and its optional **Trakt** integration (TVTime Calendar & Tracking plugin).

## 1. Trakt Integration

Connecting your **Trakt** account is completely optional. All requests between iMBerio and Trakt go **directly from your local device to `api.trakt.tv`** using Trakt's official OAuth 2.0 Device Authentication flow. We do not operate any backend server that proxies, logs, or stores your Trakt credentials or viewing history.

### What Data iMBerio Reads from Trakt
When you authorize iMBerio with Trakt, the app reads the following data solely to display your personal calendar, watch progress, and statistics inside the desktop app:
- Your Trakt profile settings (`/users/settings`) and username.
- Your upcoming TV episode schedule (`/calendars/my/shows`).
- Your watched shows, watched movies, watch history, watchlist, ratings, custom lists, stats, and hidden/dropped shows (`/sync/watched/*`, `/sync/history`, `/sync/watchlist/*`, `/sync/ratings`, `/users/*/lists`, `/users/*/stats`, `/users/hidden/*`, `/users/likes/comments`).

### What Data iMBerio Sends to Trakt
iMBerio only sends data to Trakt when you explicitly trigger an action in the app:
- **Authentication:** Device authorization code requests (`POST /oauth/device/code`) and token exchanges/refreshes (`POST /oauth/device/token`). iMBerio never sees or collects your Trakt password.
- **Watch History Updates:** When you mark an episode, season, or show as watched or unwatched, iMBerio sends the corresponding media IDs (Trakt/IMDb/TMDB IDs) and action to `POST /sync/history` or `POST /sync/history/remove`.
- **Hidden / Dropped Show Updates:** When you hide, drop, or restore a show in your calendar/progress view, iMBerio sends the show identifier to `POST /users/hidden/dropped`, `POST /users/hidden/progress_watched`, or their `/remove` endpoints (and `/users/hidden/calendar/remove`).

## 2. Where Your Tokens and Data Are Stored

- **Local Storage:** Your Trakt OAuth access token, refresh token, and cached calendar data are stored locally on your device inside the app's local storage.
- **Optional Encrypted Cloud Sync:** If you are signed into a Stremio account, iMBerio backs up your Trakt OAuth token in encrypted form (AES-256-GCM, encrypted locally on your device) inside your own private Stremio account datastore so you do not need to re-authenticate after reinstalling the app. The developers cannot read or access this data.
- **No Analytics or Third-Party Sharing:** iMBerio does not sell, rent, track, or share your Trakt data or personal information with any third parties or analytics services.

## 3. How to Disconnect Trakt and Delete Your Data

You can disconnect your Trakt account at any time in either of two ways:

1. **Inside iMBerio:**
   - Open the **Calendar** tab in iMBerio.
   - Click the **Trakt / Account** button in the calendar header to open the Trakt settings dialog.
   - Click **Disconnect**. This immediately clears your local Trakt OAuth tokens and removes the encrypted Trakt backup from your Stremio account datastore.
2. **Directly on Trakt:**
   - Visit [https://trakt.tv/oauth/authorized_applications](https://trakt.tv/oauth/authorized_applications).
   - Locate **iMBerio** (or **iMA**) in your connected applications list and click **Revoke**. This immediately invalidates all tokens issued to the app.

## 4. Open-Source Transparency & Contact

iMBerio is open-source software. You can inspect all Trakt API calls in the repository at [https://github.com/iiMBdr/stremio-enhanced](https://github.com/iiMBdr/stremio-enhanced).

For privacy questions or data deletion inquiries, open an issue at [https://github.com/iiMBdr/stremio-enhanced/issues](https://github.com/iiMBdr/stremio-enhanced/issues).
