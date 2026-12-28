/* Photo Sorter — Firebase configuration
 *
 * Project: photo-sorter-kjv (created 2026-12-28, free Spark plan).
 * Email/Password auth enabled; Firestore in us-east1.
 * See SETUP_FIREBASE.md.
 *
 * Note: a Firebase web apiKey is not a secret — it identifies your project.
 * Security comes from Firestore rules (firestore.rules), not hiding this.
 */
window.PHOTO_SORTER_FIREBASE_CONFIG = {
  apiKey: "AIzaSyCYauO90-uKuXStOpezzyxYRkSNvJIEiVQ",
  authDomain: "photo-sorter-kjv.firebaseapp.com",
  projectId: "photo-sorter-kjv",
  storageBucket: "photo-sorter-kjv.firebasestorage.app",
  messagingSenderId: "1017888298076",
  appId: "1:1017888298076:web:779c25c73606afe73bc299"
};

/* Admin allowlist: anyone signing in with one of these emails is an admin
 * and can open admin.html. Same email is in firestore.rules. */
window.PHOTO_SORTER_ADMIN_EMAILS = [
  "varghesejerrinjoe@gmail.com"
];
