import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Firestore,
} from 'firebase/firestore';
import type {
  AllowedRemoteTool,
  ChatMessageItem,
  CommandLogItem,
  DeviceRecord,
  JarvisPreferences,
  MemoryItem,
  RemoteCommandRequest,
  RoutineItem,
} from '../shared/types';
import { SENSITIVE_TOOLS } from '../shared/types';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'gen-lang-client-0599956093.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'gen-lang-client-0599956093',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'gen-lang-client-0599956093.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '992149417896',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
};

const DATABASE_ID =
  import.meta.env.VITE_FIREBASE_DATABASE_ID || 'ai-studio-android-jarvis-5e02155b-0bac-4be0-a57f-409737fef1dc';

export const isFirebaseConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.appId);

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;

if (isFirebaseConfigured) {
  app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  // Always use the provisioned named database ID matching Android!
  db = getFirestore(app, DATABASE_ID);
}

export function subscribeAuth(cb: (user: User | null) => void): () => void {
  if (!auth) {
    cb(null);
    return () => {};
  }
  return onAuthStateChanged(auth, cb);
}

export async function signInWithGoogle(): Promise<User | null> {
  if (!auth) throw new Error('Set VITE_FIREBASE_API_KEY and VITE_FIREBASE_APP_ID in Vercel Environment Variables.');
  const provider = new GoogleAuthProvider();
  const result = await signInWithPopup(auth, provider);
  return result.user;
}

export async function signOutJarvis(): Promise<void> {
  if (!auth) return;
  await signOut(auth);
}

export async function getCurrentIdToken(): Promise<string | null> {
  if (!auth?.currentUser) return null;
  return auth.currentUser.getIdToken();
}

export function getWebDeviceId(): string {
  const key = 'jarvis_web_device_id';
  const existing = localStorage.getItem(key);
  if (existing && /^[a-zA-Z0-9_-]+$/.test(existing)) return existing;
  const created = `web_${Math.random().toString(36).slice(2, 10)}`;
  localStorage.setItem(key, created);
  return created;
}

export async function registerWebDevice(uid: string): Promise<void> {
  if (!db) return;
  const deviceId = getWebDeviceId();
  const ref = doc(db, 'users', uid, 'devices', deviceId);
  await setDoc(
    ref,
    {
      userId: uid,
      deviceId,
      name: 'JARVIS Web Console',
      platform: 'web',
      status: 'online',
      capabilities: ['voice', 'routines'],
      paired: true,
      lastSeenAt: serverTimestamp(),
      createdAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export function subscribeMemories(uid: string, cb: (items: MemoryItem[]) => void): () => void {
  if (!db) return () => {};
  const q = query(collection(db, 'users', uid, 'memories'), orderBy('updatedAt', 'desc'));
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MemoryItem, 'id'>) })));
  });
}

export async function addCloudMemory(uid: string, category: string, memoryKey: string, memoryValue: string): Promise<void> {
  if (!db) return;
  await addDoc(collection(db, 'users', uid, 'memories'), {
    userId: uid,
    category: category.trim().slice(0, 40) || 'note',
    memoryKey: memoryKey.trim().slice(0, 120),
    memoryValue: memoryValue.trim().slice(0, 2000),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export async function deleteCloudMemory(uid: string, memoryId: string): Promise<void> {
  if (!db) return;
  await deleteDoc(doc(db, 'users', uid, 'memories', memoryId));
}

export function subscribeMessages(uid: string, cb: (items: ChatMessageItem[]) => void): () => void {
  if (!db) return () => {};
  const q = query(collection(db, 'users', uid, 'messages'), orderBy('createdAt', 'asc'), limit(100));
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessageItem, 'id'>) })));
  });
}

export async function appendCloudMessage(
  uid: string,
  role: 'user' | 'assistant' | 'system',
  content: string,
  providerLabel: string,
  statusTag: string
): Promise<void> {
  if (!db) return;
  await addDoc(collection(db, 'users', uid, 'messages'), {
    userId: uid,
    role,
    content: content.trim().slice(0, 12000),
    providerLabel: providerLabel.slice(0, 120),
    statusTag: statusTag.slice(0, 60),
    createdAt: serverTimestamp(),
  });
}

export function subscribeRoutines(uid: string, cb: (items: RoutineItem[]) => void): () => void {
  if (!db) return () => {};
  const q = query(collection(db, 'users', uid, 'routines'), orderBy('createdAt', 'asc'));
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RoutineItem, 'id'>) })));
  });
}

export function subscribeCommands(uid: string, cb: (items: CommandLogItem[]) => void): () => void {
  if (!db) return () => {};
  const q = query(collection(db, 'users', uid, 'commands'), orderBy('createdAt', 'desc'), limit(25));
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CommandLogItem, 'id'>) })));
  });
}

export async function appendCloudCommand(
  uid: string,
  rawCommand: string,
  toolName: string,
  status: string,
  resultMessage: string
): Promise<void> {
  if (!db) return;
  const cleanRaw = rawCommand.trim().slice(0, 1000) || 'command';
  const cleanTool = toolName.trim().slice(0, 120) || 'assistant';
  const cleanStatus = status.trim().slice(0, 60) || 'logged';
  await addDoc(collection(db, 'users', uid, 'commands'), {
    userId: uid,
    rawCommand: cleanRaw,
    toolName: cleanTool,
    status: cleanStatus,
    resultMessage: resultMessage.trim().slice(0, 2000),
    createdAt: serverTimestamp(),
  });
}

export function subscribeDevices(uid: string, cb: (items: DeviceRecord[]) => void): () => void {
  if (!db) return () => {};
  const q = query(collection(db, 'users', uid, 'devices'));
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DeviceRecord, 'id'>) })));
  });
}

export async function revokeDeviceAccess(uid: string, deviceId: string): Promise<void> {
  if (!db) return;
  await updateDoc(doc(db, 'users', uid, 'devices', deviceId), {
    paired: false,
    status: 'offline',
    lastSeenAt: serverTimestamp(),
  });
}

export function subscribeRemoteCommands(uid: string, cb: (items: RemoteCommandRequest[]) => void): () => void {
  if (!db) return () => {};
  const q = query(collection(db, 'users', uid, 'deviceCommands'), orderBy('createdAt', 'desc'), limit(40));
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RemoteCommandRequest, 'id'>) })));
  });
}

export async function sendRemoteCommandRequest(
  uid: string,
  targetDeviceId: string,
  toolName: AllowedRemoteTool,
  target: string,
  numericValue?: number
): Promise<void> {
  if (!db) throw new Error('Connect Firebase first to dispatch authenticated remote commands.');
  const sensitive = SENSITIVE_TOOLS.has(toolName);
  const payload: Record<string, unknown> = {
    userId: uid,
    sourceDeviceId: getWebDeviceId(),
    targetDeviceId,
    toolName,
    target: target.slice(0, 500),
    paramsJson: '{}',
    status: sensitive ? 'awaiting_confirmation' : 'pending',
    requiresConfirmation: sensitive,
    confirmedByTarget: false,
    resultMessage: sensitive ? 'Awaiting confirmation on target Windows device.' : 'Queued for target device validation.',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (typeof numericValue === 'number') {
    payload.numericValue = Math.round(numericValue);
  }
  await addDoc(collection(db, 'users', uid, 'deviceCommands'), payload);
}

export async function syncSafePreferences(uid: string, prefs: JarvisPreferences): Promise<void> {
  if (!db) return;
  // Strictly non-secret preferences only — never API keys or tokens!
  await setDoc(doc(db, 'users', uid, 'preferences', 'main'), {
    userId: uid,
    ownerName: prefs.ownerName.slice(0, 60),
    assistantName: prefs.assistantName.slice(0, 40),
    themeId: prefs.themeId,
    voiceLanguage: prefs.voiceLanguage,
    speechRate: prefs.speechRate,
    locationName: prefs.locationName.slice(0, 120),
    locationLat: prefs.locationLat,
    locationLon: prefs.locationLon,
    defaultAiProvider: prefs.defaultAiProvider,
    welcomeAnimationEnabled: prefs.welcomeAnimationEnabled,
    voiceGreetingEnabled: prefs.voiceGreetingEnabled,
    dailyBriefingEnabled: prefs.dailyBriefingEnabled,
    reducedAnimations: prefs.reducedAnimations,
    memoryEnabled: prefs.memoryEnabled,
    customPrimaryHex: prefs.customPrimaryHex,
    customSecondaryHex: prefs.customSecondaryHex,
    customAccentHex: prefs.customAccentHex,
    customBgHex: prefs.customBgHex,
    updatedAt: serverTimestamp(),
  });
}
