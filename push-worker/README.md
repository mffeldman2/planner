# planner reminders

A tiny Cloudflare Worker that sends the planner's reminders on time.

The planner seals every reminder on the device (Web Push encryption, RFC 8291) and gives this Worker only the sealed bytes and the minute to send them. The Worker never gets the keys, so it cannot read what a reminder says. It stores: the device's push address, a random token the device chose, send times and sealed bytes.

- `GET /key` — the public key devices subscribe with (made on first use, the private half stays in the database)
- `POST /set` — replace this device's schedule
- `POST /off` — forget this device
- `POST /test` — send one sealed message to a registered device right now and report what the push service answered
- every minute it sends what is due and deletes it

Only requests from the planner's own site are accepted, and only real push services (Apple, Google, Mozilla, Microsoft) can be sent to.
