import { initializeApp, type FirebaseOptions } from 'firebase/app';
import { CustomProvider, initializeAppCheck } from 'firebase/app-check';
import { getAI, GoogleAIBackend, type AI } from 'firebase/ai';

declare global {
  // Read by the App Check SDK to switch into debug-token mode.
  var FIREBASE_APPCHECK_DEBUG_TOKEN: string | boolean | undefined;
}

function requireEnv(name: string, value: string | undefined): string {
  if (!value) throw new Error(`Missing ${name}. Copy .env.example to .env and fill it in, then rebuild.`);
  return value;
}

function readFirebaseOptions(): FirebaseOptions {
  const env = import.meta.env;
  return {
    apiKey: requireEnv('VITE_FIREBASE_API_KEY', env.VITE_FIREBASE_API_KEY),
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: requireEnv('VITE_FIREBASE_PROJECT_ID', env.VITE_FIREBASE_PROJECT_ID),
    appId: requireEnv('VITE_FIREBASE_APP_ID', env.VITE_FIREBASE_APP_ID),
  };
}

/**
 * Extensions have no web domain for reCAPTCHA, and MV3 forbids loading its remote script,
 * so App Check runs on a debug token (allowed by the hackathon rules). The custom provider
 * is never asked for a token in debug mode; it exists only to satisfy the SDK.
 */
function protectWithAppCheck(app: ReturnType<typeof initializeApp>): void {
  globalThis.FIREBASE_APPCHECK_DEBUG_TOKEN = requireEnv(
    'VITE_APPCHECK_DEBUG_TOKEN',
    import.meta.env.VITE_APPCHECK_DEBUG_TOKEN,
  );
  initializeAppCheck(app, {
    provider: new CustomProvider({
      getToken: () => Promise.reject(new Error('Blackout uses an App Check debug token; no attestation provider.')),
    }),
    isTokenAutoRefreshEnabled: true,
  });
}

export function createFirebaseAI(): AI {
  const app = initializeApp(readFirebaseOptions());
  protectWithAppCheck(app);
  return getAI(app, { backend: new GoogleAIBackend() });
}
