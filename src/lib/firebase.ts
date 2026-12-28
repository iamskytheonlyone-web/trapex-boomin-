import { initializeApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  User,
} from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

const configuredCustomAuthDomain = (
  (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined) || ''
).trim();
const currentHost = typeof window !== 'undefined' ? window.location.hostname.toLowerCase() : '';
const useCustomAuthDomain =
  Boolean(configuredCustomAuthDomain) &&
  (currentHost === configuredCustomAuthDomain.toLowerCase() ||
    currentHost === `www.${configuredCustomAuthDomain.toLowerCase()}`);

const app = initializeApp({
  ...firebaseConfig,
  authDomain: useCustomAuthDomain ? configuredCustomAuthDomain : firebaseConfig.authDomain,
});
export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const storage = getStorage(app);
storage.maxUploadRetryTime = 4000;
storage.maxOperationRetryTime = 4000;
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export interface AuthErrorDetails {
  code: string;
  message: string;
  isPopupBlocked: boolean;
}

export function isEmbeddedIframe(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

export function formatAuthError(error: unknown): AuthErrorDetails {
  const errObj = error as { code?: string; message?: string } | null;
  const code = errObj?.code || 'auth/unknown';
  const host = typeof window !== 'undefined' ? window.location.hostname : 'this site';

  switch (code) {
    case 'auth/popup-blocked':
      return {
        code,
        isPopupBlocked: true,
        message: isEmbeddedIframe()
          ? 'Your browser blocked the Google sign-up popup inside the preview frame. Allow popups in your browser address bar or open TRAPEX BOOMIN in a new tab.'
          : 'Your browser blocked the Google sign-in popup. Allow popups for this site or use full-page Google redirect below.',
      };
    case 'auth/popup-closed-by-user':
      return {
        code,
        isPopupBlocked: false,
        message: 'Google sign-in window was closed before finishing. Click the button again to continue.',
      };
    case 'auth/cancelled-popup-request':
      return {
        code,
        isPopupBlocked: false,
        message: 'A Google sign-in popup is already open. Complete or close it and try again.',
      };
    case 'auth/unauthorized-domain':
      return {
        code,
        isPopupBlocked: false,
        message: `Domain "${host}" is not authorized in Firebase Authentication. Add "${host}" under Firebase Console → Authentication → Settings → Authorized domains.`,
      };
    case 'auth/network-request-failed':
      return {
        code,
        isPopupBlocked: false,
        message: 'Network error reaching Google Sign-In. Check your internet connection and retry.',
      };
    case 'auth/operation-not-allowed':
      return {
        code,
        isPopupBlocked: false,
        message: 'Google Sign-In provider is not enabled in Firebase Authentication.',
      };
    default:
      return {
        code,
        isPopupBlocked: false,
        message: errObj?.message || 'Google authentication failed. Please try again.',
      };
  }
}

function buildGoogleProvider(loginHint?: string): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  const params: Record<string, string> = { prompt: 'select_account' };
  if (loginHint && loginHint.trim()) {
    params.login_hint = loginHint.trim();
  }
  provider.setCustomParameters(params);
  return provider;
}

export async function signInWithGoogleAccount(loginHint?: string): Promise<User> {
  const cred = await signInWithPopup(auth, buildGoogleProvider(loginHint));
  return cred.user;
}

export async function signInWithGoogleRedirect(loginHint?: string): Promise<void> {
  await signInWithRedirect(auth, buildGoogleProvider(loginHint));
}

export async function consumeGoogleRedirectResult(): Promise<User | null> {
  const result = await getRedirectResult(auth);
  return result?.user ?? null;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

testConnection();
