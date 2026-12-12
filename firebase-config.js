// Configuration Firebase des présences (projet aslmvolleyball06, identifiant technique aslm-volley).
// Ces valeurs ne sont pas secrètes : la sécurité vient des règles Firestore (firestore.rules).
// "self" marche à la fois dans la page et dans le service worker (sw.js).
self.FIREBASE_CONFIG = {
  apiKey: "AIzaSyDV3WxpQMUkuRI_oLz7CjuDmT1ArCfOm_A",
  authDomain: "aslm-volley.firebaseapp.com",
  projectId: "aslm-volley",
  storageBucket: "aslm-volley.firebasestorage.app",
  messagingSenderId: "1076303699917",
  appId: "1:1076303699917:web:7d15a663ab25f18f726e84"
};
// Clé publique des notifications (Firebase > Cloud Messaging > Certificats push Web).
self.FIREBASE_VAPID = "BPRi1-WaE87fUaI7XvTJdQiOPnSISUEy3tTXyG3hfQhBP-qjhTGpZQ4D_3eT1ysB6p1Soy-gdAu9cKRATaoOfc8";
