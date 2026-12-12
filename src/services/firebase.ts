import { initializeApp, FirebaseApp } from 'firebase/app';
import {
  initializeAppCheck,
  ReCaptchaV3Provider,
  ReCaptchaEnterpriseProvider,
  AppCheck,
} from 'firebase/app-check';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  ...(import.meta.env.VITE_FIREBASE_MEASUREMENT_ID
    ? { measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID }
    : {}),
};

if (
  !firebaseConfig.apiKey ||
  !firebaseConfig.projectId ||
  !firebaseConfig.appId
) {
  console.warn(
    '[Online Pad] Missing required Firebase VITE_* configuration. Copy .env.example to .env for local development.',
  );
}

const app = initializeApp(firebaseConfig);

function initAppCheck(firebaseApp: FirebaseApp): AppCheck | null {
  const siteKey = import.meta.env.VITE_FIREBASE_APPCHECK_SITE_KEY?.trim();
  if (!siteKey || siteKey.startsWith('your_')) {
    return null;
  }

  // Strictly restrict App Check debug mode to local development builds (tree-shaken out of prod)
  if (import.meta.env.DEV && typeof window !== 'undefined') {
    const isLocalhost =
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1';

    if (isLocalhost) {
      const devToken = import.meta.env.VITE_FIREBASE_APPCHECK_DEBUG_TOKEN?.trim();
      if (devToken === 'true' || !devToken) {
        window.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
      } else {
        window.FIREBASE_APPCHECK_DEBUG_TOKEN = devToken;
      }
    }
  }

  try {
    const providerType = import.meta.env.VITE_FIREBASE_APPCHECK_PROVIDER;
    const provider =
      providerType === 'enterprise'
        ? new ReCaptchaEnterpriseProvider(siteKey)
        : new ReCaptchaV3Provider(siteKey);

    return initializeAppCheck(firebaseApp, {
      provider,
      isTokenAutoRefreshEnabled: true,
    });
  } catch (err) {
    // Keep app resilient if a privacy extension or offline state blocks reCAPTCHA bootstrap
    console.warn('[Online Pad] App Check initialization deferred:', err);
    return null;
  }
}

// Initialize App Check before Firestore or any other Firebase service is instantiated
export const appCheck = initAppCheck(app);
export const db = getFirestore(app);
