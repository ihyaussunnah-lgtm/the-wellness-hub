/* The Wellness Hub, Firebase settings.
   Paste the web app config from Firebase console > Project settings > Your apps.
   While apiKey is empty the site runs exactly as before in demo mode:
   bookings, orders and admin edits are kept in each visitor's browser only. */
window.WH_FIREBASE = {
  apiKey: "",
  authDomain: "",
  projectId: "",
  storageBucket: "",
  messagingSenderId: "",
  appId: ""
};

/* Google accounts allowed to use the admin dashboard (#admin). Must match firestore.rules. */
window.WH_ADMINS = ["your.admin@gmail.com"];

/* Chat assistant: the address of the Cloudflare Worker in chat-worker/. Leave empty to use the free question bank only. */
window.WH_CHAT_URL = "https://wellness-hub-chat.mustafarazapl.workers.dev";
