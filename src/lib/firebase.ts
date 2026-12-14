import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive.file',
] as const;

const cfg = firebaseConfig as Record<string, string | undefined>;
const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const db = cfg.firestoreDatabaseId
  ? getFirestore(app, cfg.firestoreDatabaseId)
  : getFirestore(app);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();
for (const scope of WORKSPACE_SCOPES) {
  googleAuthProvider.addScope(scope);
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
  path: string | null,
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
void testConnection();

// In-memory only cache for Google OAuth access token (never stored in localStorage/sessionStorage)
let cachedGoogleAccessToken: string | null = null;

onAuthStateChanged(auth, (fbUser) => {
  if (!fbUser) {
    cachedGoogleAccessToken = null;
  }
});

export function getGoogleAccessToken(): string | null {
  return cachedGoogleAccessToken;
}

export function clearGoogleAccessToken(): void {
  cachedGoogleAccessToken = null;
}

export async function signInWithGoogle() {
  const result = await signInWithPopup(auth, googleAuthProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (credential?.accessToken) {
    cachedGoogleAccessToken = credential.accessToken;
  }
  return result;
}

export async function connectGoogleSheetsAccess(): Promise<string> {
  const sheetsProvider = new GoogleAuthProvider();
  for (const scope of WORKSPACE_SCOPES) {
    sheetsProvider.addScope(scope);
  }
  sheetsProvider.setCustomParameters({ prompt: 'consent' });

  const currentUser = auth.currentUser;
  const result = currentUser
    ? await reauthenticateWithPopup(currentUser, sheetsProvider)
    : await signInWithPopup(auth, sheetsProvider);

  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Izin akses Google Workspace (Sheets & Drive) tidak diperoleh dari jendela Google.');
  }
  cachedGoogleAccessToken = credential.accessToken;
  return credential.accessToken;
}

export const connectGoogleWorkspaceAccess = connectGoogleSheetsAccess;

export const logOutFirebase = async () => {
  cachedGoogleAccessToken = null;
  await signOut(auth);
};

export async function syncOrgSnapshotToFirestore(params: {
  orgName: string;
  subUnit: string;
  district: string;
  city: string;
  activePeriod: string;
  address: string;
  memberCount: number;
  activityCount: number;
  kasBalance: number;
  summaryNote: string;
}) {
  const fbUser = auth.currentUser;
  if (!fbUser) {
    throw new Error('Silakan hubungkan akun Google Firebase terlebih dahulu.');
  }

  if (fbUser.email?.toLowerCase() === 'francescoramadhan48@gmail.com') {
    const settingsRef = doc(db, 'org_settings', 'primary');
    const settingsPath = 'org_settings/primary';
    try {
      const existingSnap = await getDoc(settingsRef);
      if (existingSnap.exists()) {
        await updateDoc(settingsRef, {
          orgName: params.orgName.slice(0, 120),
          subUnit: params.subUnit.slice(0, 160),
          district: params.district.slice(0, 120),
          city: params.city.slice(0, 120),
          activePeriod: params.activePeriod.slice(0, 40),
          address: params.address.slice(0, 250),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(settingsRef, {
          orgName: params.orgName.slice(0, 120),
          subUnit: params.subUnit.slice(0, 160),
          district: params.district.slice(0, 120),
          city: params.city.slice(0, 120),
          activePeriod: params.activePeriod.slice(0, 40),
          address: params.address.slice(0, 250),
          ownerId: fbUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, settingsPath);
    }
  }

  const snapshotId = `snap_${Date.now()}`;
  const snapshotPath = `org_snapshots/${snapshotId}`;
  try {
    await setDoc(doc(db, 'org_snapshots', snapshotId), {
      orgName: params.orgName.slice(0, 120),
      memberCount: Math.max(0, Math.round(params.memberCount)),
      activityCount: Math.max(0, Math.round(params.activityCount)),
      kasBalance: Number(params.kasBalance) || 0,
      summaryNote: params.summaryNote.slice(0, 400),
      status: 'aktif',
      ownerId: fbUser.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, snapshotPath);
  }

  return snapshotId;
}

export async function listMyOrgSnapshots() {
  const fbUser = auth.currentUser;
  if (!fbUser) return [];

  const path = 'org_snapshots';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', fbUser.uid),
      limit(10),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as {
        orgName: string;
        memberCount: number;
        activityCount: number;
        kasBalance: number;
        summaryNote: string;
        status: string;
      }),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

let memorySessionToken: string | null = null;

export function setMemorySessionToken(token: string | null) {
  memorySessionToken = token;
}

export function getMemorySessionToken(): string | null {
  return memorySessionToken;
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  await auth.authStateReady();
  const user = auth.currentUser;
  const headers = new Headers(init.headers);

  if (memorySessionToken) {
    headers.set('Authorization', `Bearer ${memorySessionToken}`);
  } else if (user) {
    const token = await user.getIdToken();
    headers.set('Authorization', `Bearer ${token}`);
  }

  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'SaktiTaruna');

  return fetch(input, { ...init, headers, credentials: 'include' });
}
