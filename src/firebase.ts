import { initializeApp } from "firebase/app";
import { initializeAuth, browserLocalPersistence, browserSessionPersistence, inMemoryPersistence } from "firebase/auth";
import { initializeFirestore, memoryLocalCache } from "firebase/firestore";

export const firebaseConfig = {
  apiKey: "AIzaSyBHcqwXzObF0VnpfItBaJM_dDmJ__9GXts",
  authDomain: "nabslodgeadminportal.firebaseapp.com",
  projectId: "nabslodgeadminportal",
  storageBucket: "nabslodgeadminportal.firebasestorage.app",
  messagingSenderId: "50209218106",
  appId: "1:50209218106:web:864932c086ec0468eb9f03"
};

export const app = initializeApp(firebaseConfig);
export const auth = initializeAuth(app, {
  persistence: [browserLocalPersistence, browserSessionPersistence, inMemoryPersistence]
});
export const db = initializeFirestore(app, {
  localCache: memoryLocalCache({})
});
console.log("Firestore DB initialized:", db);
console.log("Firestore DB app name:", db.app.name);

// Secondary app for creating users without signing out the current manager
export const secondaryApp = initializeApp(firebaseConfig, "SecondaryApp");
export const secondaryAuth = initializeAuth(secondaryApp, {
  persistence: inMemoryPersistence
});

export const secondaryDb = initializeFirestore(secondaryApp, {
  localCache: memoryLocalCache({})
});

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
  }
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}


