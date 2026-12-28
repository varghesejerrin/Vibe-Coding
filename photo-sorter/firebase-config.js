/* Photo Sorter — Firebase configuration
 *
 * READY-TO-CONNECT: replace every "PASTE_..." placeholder below with the
 * values from your Firebase project (see SETUP_FIREBASE.md).
 * Until then the site runs in local/demo mode: the tool works, login is
 * disabled, and no usage data is sent anywhere.
 *
 * Note: a Firebase web apiKey is not a secret — it identifies your project.
 * Security comes from Firestore rules (firestore.rules), not hiding this.
 */
window.PHOTO_SORTER_FIREBASE_CONFIG = {
  apiKey: "PASTE_YOUR_API_KEY",
  authDomain: "PASTE_YOUR_PROJECT.firebaseapp.com",
  projectId: "PASTE_YOUR_PROJECT_ID",
  storageBucket: "PASTE_YOUR_PROJECT.appspot.com",
  messagingSenderId: "PASTE_YOUR_SENDER_ID",
  appId: "PASTE_YOUR_APP_ID"
};

/* Admin allowlist: put your email(s) here (the one you will sign up with).
 * Anyone signing in with one of these emails is an admin and can open
 * admin.html. You must ALSO put the same email in firestore.rules.
 * Example: ["kjvholdingcompany@gmail.com"]  — placeholder until you edit. */
window.PHOTO_SORTER_ADMIN_EMAILS = [
  "PASTE_YOUR_ADMIN_EMAIL@example.com"
];
