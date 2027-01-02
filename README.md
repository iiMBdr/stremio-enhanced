<p align="center">
  <a href="https://github.com/iiMBdr/iMBerio/releases/latest">
    <img src="./docs/assets/hero-banner.webp" alt="iMBerio: Stremio, with everything it was missing" width="100%">
  </a>
</p>

<p align="center">
  <a href="https://github.com/iiMBdr/iMBerio/releases/latest"><img src="./docs/assets/download-button.webp" alt="Download for Windows" width="260"></a>
</p>

<p align="center">
  <a href="https://github.com/iiMBdr/iMBerio/releases/latest"><img src="https://img.shields.io/github/v/release/iiMBdr/iMBerio?label=version&color=7B5BF5" alt="Latest version"></a>
  <img src="https://img.shields.io/badge/Windows-x64-7B5BF5" alt="Windows x64">
  <a href="./LICENSE.md"><img src="https://img.shields.io/badge/license-MIT-7B5BF5" alt="MIT license"></a>
</p>

<p align="center">
  <b>English</b> · <a href="./README.ar.md">العربية</a>
</p>

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#compare">What this version adds</a> ·
  <a href="#plugins">Plugins</a> ·
  <a href="#download">Download</a> ·
  <a href="#faq">FAQ</a>
</p>

**iMBerio** is a free desktop client for [Stremio](https://www.stremio.com/), built on the open-source [Stremio Enhanced](https://github.com/REVENGE977/stremio-enhanced). You sign in with your normal Stremio account, and your library comes with you. On top of that you get Trakt tracking, a proper episode calendar, watch parties with friends, and addons that are already set up.

<a id="features"></a>

## Features

### Know when the next episode is out

The Calendar tab counts down to every upcoming episode and shows how far you are in each show. Connect Trakt and your history syncs both ways, so you can mark an episode, a season or a whole series without leaving the app.

<img src="./docs/assets/screen-calendar.webp" alt="Calendar with episode countdowns and progress for each show" width="100%">

### Watch with friends

Add friends by `@username`, start a synced room and invite them in one click. Chat is end-to-end encrypted. Open a friend's profile to see your Taste Match, the favorites you share, and what they loved that you haven't seen.

<img src="./docs/assets/screen-taste-match.webp" alt="A friend's profile showing a 60% taste match, shared favorites and watch time" width="100%">

### See your stats and rank your favorites

Total watch time, viewing habits and streaks, next to S / A / B / C tier lists you can export as an image.

<img src="./docs/assets/screen-stats.webp" alt="Watch time statistics and an S-tier list" width="100%">

### Pick up where you left off

Put the shows you're halfway through at the top of Home, with a progress bar and a Resume button. Choose which rows appear below and drag them into order.

<img src="./docs/assets/screen-home.webp" alt="Home screen with a Resume button on the current show" width="100%">

### And while you watch

| | |
| :--- | :--- |
| **Skip Intro, Recap and Credits** | A skip button appears at the right moment, or press <kbd>S</kbd>. You can undo it. |
| **Cast X-Ray** | Pause to see who's in the episode. Pick an actor to see what else they've been in. |
| **Sharper picture** | Built-in MPV player with Anime4K, FSRCNNX, ArtCNN and AMD CAS. Switch live with <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>U</kbd>. |
| **Paste a link to open it** | Paste an IMDb, Trakt, Letterboxd or TMDB link into search to go straight to that title. |
| **Right-click any poster** | Mark as watched, add to your library or a tier, send it to a friend, or open it on IMDb. |
| **Controller support** | Xbox, PlayStation and Nintendo controllers work across the whole app. |

<a id="compare"></a>

## What this version adds

iMBerio is a fork of Stremio Enhanced. This is how the two differ today:

| | iMBerio | Stremio Enhanced |
| :--- | :---: | :---: |
| Episode calendar, watch stats and tier lists | ✅ | – |
| Two-way Trakt sync | ✅ | – |
| Friends, chat and Taste Match | ✅ | – |
| Cast X-Ray | ✅ | – |
| Addons set up on first launch | ✅ | – |
| Arabic subtitles by default | ✅ | – |
| Open pasted links, right-click posters | ✅ | – |
| Watch together | Built in | Community plugin |
| Skip Intro | Built in | Community plugin |
| MPV player, upscaling, controllers, Discord status | ✅ | ✅ |
| Platforms | Windows x64 | Windows, macOS, Linux |

<a id="plugins"></a>

## Plugins

These 12 come from iMBerio's own hub. Five are on from the first launch, and you can turn on the rest with one click under **Plugins**.

<img src="./docs/assets/screen-plugins.webp" alt="The Plugins panel with an on/off switch for each plugin" width="100%">

| | Plugin | What it does |
| :---: | :--- | :--- |
| | **On by default** | |
| <img src="./hub/icons/tvtime-calendar.png" width="40" alt=""> | **TVTime Calendar** | Episode calendar, Trakt sync, watch stats and tier lists. |
| <img src="./hub/icons/stremio-sync.png" width="40" alt=""> | **StremioSync** | Friends, encrypted chat and synced watch parties. |
| <img src="./hub/icons/addon-toggle.png" width="40" alt=""> | **Addon Toggle** | Turns an addon off and on again without losing its settings or API keys. |
| <img src="./hub/icons/discover-series-filters.png" width="40" alt=""> | **Discover Series Filters** | Filters Discover by ended, ongoing and number of seasons. |
| <img src="./hub/icons/discover-series-new.png" width="40" alt=""> | **Discover Series New** | Opens Discover on new series instead of popular movies. |
| | **Turn on when you want them** | |
| <img src="./hub/icons/smart-stream-cleaner.png" width="40" alt=""> | **Smart Stream Cleaner** | Puts the best quality with original audio first and tidies the stream list, with 8 layouts. |
| <img src="./hub/icons/ambient-glow.png" width="40" alt=""> | **Ambient Glow** | Fills the black bars with a live glow from the video. |
| <img src="./hub/icons/continue-watching-spotlight.png" width="40" alt=""> | **Continue Watching Spotlight** | Puts your current shows in the large banner on Home. |
| <img src="./hub/icons/board-catalogs.png" width="40" alt=""> | **Board Catalogs** | Chooses and reorders the rows on Home. |
| <img src="./hub/icons/popup-panels.png" width="40" alt=""> | **Popup Panels** | Opens Settings, Addons and Plugins in a floating panel. |
| <img src="./hub/icons/profile-hub.png" width="40" alt=""> | **Profile Hub** | Combines the profile menu and the friends list. |
| <img src="./hub/icons/ui-customizer.png" width="40" alt=""> | **UI Customizer** | Hides any part of the interface by clicking it in a preview. |

<a id="download"></a>

## Download

1. Get `iMBerio-Setup` from the [latest release](https://github.com/iiMBdr/iMBerio/releases/latest) and run it.
2. Sign in with your Stremio account.
3. To track what you watch, open **Calendar** and connect Trakt. This step is optional.

Torrentio, TorrentsDB, OpenSubtitles PRO (Arabic and English), Streaming Catalogs and Anime Kitsu are added to your account the first time you sign in. You can remove any of them under **Addons**.

> [!NOTE]
> The installer isn't code-signed, so Windows may show a SmartScreen warning. Choose **More info**, then **Run anyway**.

<a id="faq"></a>

## FAQ

<details>
<summary><b>Do I need a new account?</b></summary>
<br>

No. Use the Stremio account you already have.
</details>

<details>
<summary><b>Subtitles start in Arabic. How do I change that?</b></summary>
<br>

iMBerio sets Arabic once, and only if you never changed Stremio's default language. Pick another language in **Settings** and it stays that way.
</details>

<details>
<summary><b>What happens to my Trakt data?</b></summary>
<br>

The app talks to Trakt directly from your computer, with no iMBerio server in between. The [privacy policy](./PRIVACY.md) lists exactly what it reads and sends.
</details>

<details>
<summary><b>How do I update?</b></summary>
<br>

The app tells you in the top bar when an update is ready, and you install it from there.
</details>

<details>
<summary><b>How do I build it from source?</b></summary>
<br>

```bash
git clone https://github.com/iiMBdr/iMBerio.git
cd iMBerio
npm install
npm run dev        # run in development mode
npm run build:win  # build the Windows installer
```
</details>

## Credits

- Made by [iiMBdr](https://github.com/iiMBdr) and [iMAboud](https://github.com/iMAboud).
- Built on [Stremio Enhanced](https://github.com/REVENGE977/stremio-enhanced) by REVENGE977.
- The StremioSync plugin is based on [StremioSync](https://github.com/t6fb3m59/stremiosync-plugin) by LogicalKarma (AGPL-3.0).

<sub>iMBerio is an independent community project, not affiliated with Stremio, Trakt or TV Time. It doesn't host any content. Addons are run by third parties, and you are responsible for how you use them.</sub>
