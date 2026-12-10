# The Wellness Hub website

The Wellness Hub by H.M Bashir, 190 Toller Lane, Bradford BD9 5JB.

`public/` is the whole site, unchanged from the Claude artifact of 10 December 2026, plus two small files:

- `fb-config.js` holds the Firebase settings and the admin email list.
- `fb-adapter.js` connects the site to Firebase (database and staff sign in) and runs the chat assistant from the question bank in the admin dashboard.

## Hosting

Live on GitHub Pages from the `public` folder. It also deploys to Firebase Hosting as it is: `firebase deploy`.

## Turning on the shared database (free Spark plan)

1. Create a Firebase project, add a Web app, copy its config into `public/fb-config.js`.
2. Turn on Firestore and Authentication with Google sign in. Add the site's domain under Authentication, Settings, Authorised domains.
3. Put the admin Google email in both `public/fb-config.js` and `firestore.rules`, then `firebase deploy --only firestore:rules`.

Until step 1 is done the site runs in demo mode: bookings, orders and admin edits stay in each visitor's own browser.

## Still to do

- Payments (shop checkout and booking deposits).
- Optional: AI chat replies through a Cloud Function (needs the paid Blaze plan and an API key). The free question bank answers work now.

## Chat assistant (Claude)

`chat-worker/` is a free Cloudflare Worker that calls Claude Haiku 5.5 with the clinic's details, the question bank, the shop and the public facts from the client PDFs. The API key is a Worker secret, never in the website.

1. `cd chat-worker && npx wrangler login`
2. `npx wrangler deploy`
3. `npx wrangler secret put ANTHROPIC_API_KEY` and paste the key.
4. Put the Worker address in `public/fb-config.js` as `WH_CHAT_URL`.

If the Worker is down or out of credit, the chat answers from the question bank instead. Set a monthly spend limit in the Claude Console.
