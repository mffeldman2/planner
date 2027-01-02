# Planner

A personal planner that runs in the browser and installs to the home screen as a web app. No build step, no server: plain HTML, CSS and JavaScript served by GitHub Pages.

Live app: https://mffeldman2.github.io/planner/

## What is in it

- **Home**: opens first and is always today. A living header drawn in code, with four pictures to choose from in Settings: a koi pond (the fish follow the cursor or a finger and roam on their own), a cat peeking into an aquarium of goldfish (its eyes follow the pointer), a pixel cat in its room (tap the basket, bowl, yarn or litter box and it goes and uses it) and a cat walking across a sheet of glass seen from below. Then a calm line for anything overdue or due today or tomorrow, today's tasks, what is next on the schedule, and tiles for homework, food, water and medication (or the cycle, when no medication is listed) that open their own pages; medication can be ticked off from the tile.
  Countdowns (an exam, a trip) are added right there and show as "12 days" tiles until the date passes. Tap a tile to open its page: course, date, time and place, what is on the exam, a reading checklist, and the grade. The grade is the same entry as in Grades, so it can be changed in either place. Repeating tasks are set in Settings: pick the weekdays and, if you like, a date range, and the task appears in the to-do list of each matching day.
- **Plan**: one tab with a Day / Week / Month switch. For today, Day shows the hours and what is coming up (tasks are on Home); for any other day it also shows that day's tasks and energy.
  - **Day**: an hourly plan with optional end times, a to-do list, deadlines due that day, an energy battery you drag to set, and an optional food log. Each food entry gets a meal from its time (breakfast, lunch, dinner, snack); tap the label to pick another. Entries of the same meal share one card; "move" on a line sends just that one to another meal. A strip at the top shows how much of the day is done (tasks, daily habits, water and medication). To-do items can carry a priority (tap the mark: !!! high, !! medium, ! low) and sort by it. On today, unfinished tasks from the last 14 days appear under "Carried over" to move or drop. "Coming up" lists plans, calendar events and deadlines for the next 7 days.
  - **Week**: a focus for each day with today highlighted, or the same week as an hour-by-hour grid (switch between Focus and Hours). Below it: lunch and dinner for each day of the week (past days fill in from the food log) and a shopping list.
  - **Month**: a calendar with marks for homework, work deadlines, study and plans.
- **Habits**: a habit tracker, a sport tracker, today's medication, a seasonal wish list, and reading as a bookshelf. Books in progress stand on the top shelf (the first one cover out), articles waiting to be read lie in a pile (a long one can have a page count and stand with the books while it is being read), and everything read (books and articles) stands together on the lower shelf. "+ Add a book or an article" asks which it is. A tap on any of them opens it: pages, "finished / not finished yet", a cover and an optional spine (a photo, shrunk on the device, or pasted from the clipboard), and quotes kept as cards to swipe through.
- **Focus**: a focus timer, a breathing pause, background noise and saved music links.
- **Work / Study**: on first open the tab asks whether you have deadlines for work, study, both or neither, and shows only that. Work has deadlines, tasks and ideas. Study has homework with Done / Submitted checkboxes (each one opens its own page with notes, links to the task or its files, and steps; a date and a time are optional and can be added later with "+ date" and "+ time"), grades with weighted averages, and the grade needed on the final test to reach a target. Homework is grouped by course, each course in its own block (or sorted by deadline, your choice). Tap the name, course or date of a homework item or work deadline to change it in place. Submitted homework, finished work deadlines and done work tasks fold into one line at the bottom of the list ("Submitted · 2"); tap it to see them again. Choosing neither hides the tab; Settings bring it back. Nothing is deleted when you switch. With both switched on the page has Homework / Grades / Work sub-tabs, one on screen at a time.
- **Body**: cycle tracking with a tap calendar, symptoms, period history and predictions from your own averages, a medication checklist, a water glass that fills as you tap it or log a glass or a bottle, sleep hours from bedtime and wake-up time, and energy for the week. The page has Cycle / Food / Sleep & energy sub-tabs; the food log lives under Food, with arrows to fill in an earlier day.

On phones the menu is a bar of icons at the bottom and Settings is the round button at the top right.

**Settings** (the three-line button at the left of the menu) open as a side drawer. It holds the food log switch, the Work / Study choice, the Google Calendar connection, sync status with the sync password, and five themes: Colour, the bright cards; Glass, see-through panes over a soft colour wash; Dark, smoked glass over deep colour; and Aura, saturated cards lit from inside with thin white type; Light aura, the same glow on a warm white page, each card two palette colours round a bright centre. The choice syncs with the rest of the planner.

**Homework for a widget.** If the Google account has a calendar named `Homework`, the site keeps open homework that has a due date there as events (title, course, due date and time), and removes or updates them as homework is finished or changed. The planner only writes to that calendar and never shows it; hide it in Google Calendar to keep your own view clean. A Home Screen widget can then read homework from it. Without such a calendar nothing is written.

The food log is a timed list: add what you ate, then mark how it sat on that entry. It shows which food groups the day has and lacks, one tip, and foods that keep coming with the same feeling.

## Where data lives

Everything is saved in the browser's `localStorage` on the device, unencrypted. If you connect Google, a copy is kept in one file in the app-data folder of your own Google Drive, which is how your devices stay in step. That copy is encrypted on the device before upload (AES-256-GCM, key derived from your sync password with PBKDF2-SHA256), so Google stores only ciphertext. The password never leaves the device and cannot be recovered; if it is lost, the synced copy can be replaced from any device that still has the data.

Nothing is stored in this repository or on any server of the app's own. Book covers are kept as small pictures in the same local storage and travel in the same encrypted sync file.

Reminders (Settings → Reminders, turned on per device, with a choice of 2 days before, 1 day before and at the time) are the one exception: the app seals each reminder on the device and gives the reminder server in `push-worker/` only the sealed bytes and the time to send them. The server cannot read them. See `push-worker/README.md`.

Other requests the app makes: Google Calendar and Google Tasks when connected (events and tasks you send there are stored by Google as usual), and a title lookup straight to YouTube or Spotify when you save one of their links. Fonts are served from the app itself.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Markup and styles |
| `app.js` | All app logic |
| `sw.js` | Service worker for offline use |
| `manifest.webmanifest`, icons | Home-screen install |
| `fonts/` | Manrope and Outfit, served locally (SIL Open Font License) |
| `push-worker/` | Reminder server (a Cloudflare Worker) |

## Running your own copy

1. Fork the repository and turn on GitHub Pages for the `main` branch.
2. The app works without Google. To use Calendar, Tasks and sync, create your own OAuth client:
   - In Google Cloud Console create a project and enable the Google Calendar API, Google Drive API and Google Tasks API.
   - Configure the OAuth consent screen as External, in Testing mode, and add the Google accounts that will use the app as test users.
   - Create an OAuth client ID of type Web application with your Pages URL (with the trailing slash) as an authorised redirect URI.
   - Put the client ID in the `GOOGLE_CLIENT_ID` constant in `app.js`, or paste it into the app under Settings, Google Calendar.

## Known limits

- Google sign-in uses a one-hour access token with no refresh. When it has run out, the app asks Google for a new one quietly as you open it (no screen if you are still signed in to Google there). If Google wants you to sign in again, a red bar at the top says sync is paused; tap it to reconnect. Keeping a session with no renewals needs a small server to hold refresh tokens.
- Sync merges by part, and the latest edit wins, judged by each device's own clock. Lists of things (tasks, homework, work items, habits, books, shopping, medication, food entries) merge item by item: something added on one device and something ticked on another are both kept, and a deleted item stays deleted. Two devices editing the very same item, or the same plain field of a day, at the same moment can lose one edit. Both devices need this version for that to hold.
- Food hints match words from a built-in English, Russian and Hebrew list. They do not understand sentences or amounts.
- Cycle predictions are estimates from logged dates.
- `app.js` is generated from a single-file source that also runs as a Claude artifact, so it still carries some code that this standalone build never calls.
