# Russian interface (parked draft)

Not loaded by the app. Kept here so the work is not lost.

The idea: a Language choice in Settings (English / Русский). The planner stays written in English and
`i18n_ru.js` swaps interface text after it lands in the page: exact strings from `RU`, strings with numbers
through `RX`. Dates, weekdays and hours are switched at the source (`MONTHS`, `DOW`, `D3`, `D1`, `M3`,
`niceDate`, `tfmt`, `hourLab`).

Decisions already made: translate everything including tab names (Планер, Привычки, Фокус, Работа, Тело),
no letter "ё", headings in the UKIJ Tor font (the font file still has to be added), "how did it sit?" = «как зашло?».

State when parked (16 Dec 2026): worked in a local test on all tabs, with a handful of gaps left.
Before shipping: the Google Calendar error strings also appear in `build_pwa.py`, which makes its
uniqueness check fail, so the build script needs adjusting.
