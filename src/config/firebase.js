import { initializeApp, getApps, getApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";

import { connectAuthEmulator, getAuth } from "firebase/auth";
import { getFunctions } from "firebase/functions";

import {
  initializeFirestore,
  connectFirestoreEmulator,
  persistentLocalCache,
  persistentMultipleTabManager,
  setLogLevel,
} from "firebase/firestore";

export const firestoreDebug = typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).get("firestoreDebug") === "1";

if (firestoreDebug) setLogLevel("debug");

export const useEmulators = import.meta.env.DEV && import.meta.env.VITE_USE_EMULATORS === "true";

export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
  ...(useEmulators && {
    projectId: "demo-rajainawa",
    apiKey: "demo-api-key",
    authDomain: "demo-rajainawa.firebaseapp.com",
  }),
};

const existingApp = getApps().length > 0;
const app = existingApp
  ? getApp()
  : initializeApp(firebaseConfig);

const appCheckSiteKey = import.meta.env.VITE_RECAPTCHA_ENTERPRISE_SITE_KEY;
if (!existingApp && import.meta.env.PROD && appCheckSiteKey) {
  initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider(appCheckSiteKey),
    isTokenAutoRefreshEnabled: true,
  });
}

// Firebase Authentication
export const auth = getAuth(app);
export const functions = getFunctions(app, "asia-south1");

// Firestore with persistent offline caching
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager(),
  }),
});

if (useEmulators) {
  connectAuthEmulator(auth, "http://127.0.0.1:9099");
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
}

export default app;
