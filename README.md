# Planner

A personal planner that runs in the browser and installs to the home screen as a web app. No build step, no server: plain HTML, CSS and JavaScript served by GitHub Pages.

Live app: https://mffeldman2.github.io/planner/

## What is in it

- **Today**: an hourly plan with optional end times, top 3, to-do list, focus timer, breathing pause, energy level, saved music links and background noise.
- **Week**: a focus for each day, a habit tracker and a sport tracker.
- **Month**: a calendar with homework, study and plan marks, and a seasonal bucket list.
- **Study**: homework with deadlines and Done / Submitted checkboxes, grades with weighted averages, and the grade needed on the final test to reach a target.
- **Body**: cycle tracking with a tap calendar, symptoms, period history and predictions from your own averages, a medication checklist, energy for the week and an optional food log with word-based food-group hints.

## Where data lives

Everything is saved in the browser's `localStorage` on the device, unencrypted. If you connect Google, a copy is kept in one file in the app-data folder of your own Google Drive, which is how your devices stay in step. That copy is encrypted on the device before upload (AES-256-GCM, key derived from your sync password with PBKDF2-SHA256), so Google stores only ciphertext. The password never leaves the device and cannot be recovered; if it is lost, the synced copy can be replaced from any device that still has the data.

Nothing is stored in this repository or on any server of the app's own.

Other requests the app makes: Google Calendar and Google Tasks when connected (events and tasks you send there are stored by Google as usual), and a title lookup straight to YouTube or Spotify when you save one of their links. Fonts are served from the app itself.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Markup and styles |
| `app.js` | All app logic |
| `sw.js` | Service worker for offline use |
| `manifest.webmanifest`, icons | Home-screen install |
| `fonts/` | Manrope and Outfit, served locally (SIL Open Font License) |

## Running your own copy

1. Fork the repository and turn on GitHub Pages for the `main` branch.
2. The app works without Google. To use Calendar, Tasks and sync, create your own OAuth client:
   - In Google Cloud Console create a project and enable the Google Calendar API, Google Drive API and Google Tasks API.
   - Configure the OAuth consent screen as External, in Testing mode, and add the Google accounts that will use the app as test users.
   - Create an OAuth client ID of type Web application with your Pages URL (with the trailing slash) as an authorised redirect URI.
   - Put the client ID in the `GOOGLE_CLIENT_ID` constant in `app.js`, or paste it into the app under Month, Google Calendar.

## Known limits

- Google sign-in uses a one-hour access token with no refresh, so sync pauses about once an hour until you tap Reconnect. Keeping a session longer needs a small server to hold refresh tokens.
- Sync merges by part (each list, each field of each day) and the latest edit wins, judged by each device's own clock. Two devices editing the same part at the same moment can lose one edit.
- Food hints match words from a built-in English, Russian and Hebrew list. They do not understand sentences or amounts.
- Cycle predictions are estimates from logged dates.
- `app.js` is generated from a single-file source that also runs as a Claude artifact, so it still carries some code that this standalone build never calls.
