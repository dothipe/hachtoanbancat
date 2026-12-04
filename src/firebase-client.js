import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  orderBy,
  serverTimestamp,
  writeBatch
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

const EMBEDDED_FIREBASE_CONFIG = {
  projectId: 'ncs-vscs-asia',
  appId: '1:943194734991:web:34323897509e784f4c4bfa',
  apiKey: 'AIzaSyCKiMEzohowJ3UbWTliL6cibRpzrJrwdF0',
  authDomain: 'ncs-vscs-asia.firebaseapp.com',
  firestoreDatabaseId: 'ai-studio-hachtoanbancat-8b92f0ad-c274-4907-ae8a-16f6a3ab1d30',
  storageBucket: 'ncs-vscs-asia.firebasestorage.app',
  messagingSenderId: '943194734991',
  measurementId: '',
  oAuthClientId: '943194734991-7v9se9ats7api7j1h8nghicb3nvkl0p0.apps.googleusercontent.com',
  recaptchaSiteKey: ''
};

async function loadFirebaseConfig() {
  try {
    const configUrl = new URL('../firebase-applet-config.json', import.meta.url);
    const res = await fetch(configUrl, { cache: 'no-store' });
    if (res.ok) {
      const json = await res.json();
      if (json && json.apiKey && json.projectId) return json;
    }
  } catch (err) {
    console.warn('Không đọc được firebase-applet-config.json, dùng cấu hình mặc định:', err);
  }
  return EMBEDDED_FIREBASE_CONFIG;
}

const firebaseConfig = await loadFirebaseConfig();
const app = initializeApp(firebaseConfig);
export const db = firebaseConfig.firestoreDatabaseId
  ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
  : getFirestore(app);
export const auth = getAuth(app);

export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write'
};

export function handleFirestoreError(error, operationType, path) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid || null,
      email: auth.currentUser?.email || null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId || null,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email
      })) || []
    },
    operationType,
    path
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

const clipStr = (v, max = 120) => String(v ?? '').trim().slice(0, max);

function requireUid() {
  const user = auth.currentUser;
  if (!user) throw new Error('Bạn chưa đăng nhập.');
  return user.uid;
}

const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: 'select_account' });

export async function signInGoogle() {
  const res = await signInWithPopup(auth, provider);
  return res.user;
}

export async function signOutUser() {
  await signOut(auth);
}

export function onAuthChange(cb) {
  return onAuthStateChanged(auth, cb);
}

export async function listCustomers() {
  const uid = requireUid();
  const colPath = `users/${uid}/customers`;
  try {
    const q = query(collection(db, colPath), orderBy('createdAt', 'desc'));
    const snap = await getDocs(q);
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function createCustomer(name) {
  const uid = requireUid();
  const cleanName = clipStr(name, 120);
  if (!cleanName) throw new Error('Tên khách hàng không được để trống.');
  const colPath = `users/${uid}/customers`;
  try {
    const ref = await addDoc(collection(db, colPath), {
      name: cleanName,
      createdAt: serverTimestamp()
    });
    const snap = await getDoc(ref);
    return { id: ref.id, ...(snap.data() || { name: cleanName }) };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, colPath);
  }
}

export async function renameCustomer(customerId, name) {
  const uid = requireUid();
  const cleanName = clipStr(name, 120);
  if (!cleanName) throw new Error('Tên khách hàng không được để trống.');
  const docPath = `users/${uid}/customers/${customerId}`;
  try {
    await updateDoc(doc(db, docPath), { name: cleanName });
    return cleanName;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function deleteCustomer(customerId) {
  const uid = requireUid();
  const ordersPath = `users/${uid}/customers/${customerId}/orders`;
  const customerPath = `users/${uid}/customers/${customerId}`;
  try {
    const snap = await getDocs(collection(db, ordersPath));
    const docs = snap.docs;
    for (let i = 0; i < docs.length; i += 400) {
      const batch = writeBatch(db);
      docs.slice(i, i + 400).forEach(d => batch.delete(d.ref));
      await batch.commit();
    }
    await deleteDoc(doc(db, customerPath));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, customerPath);
  }
}

const toMs = ts => {
  if (!ts) return 0;
  try {
    if (typeof ts.toMillis === 'function') return ts.toMillis() || 0;
    if (typeof ts.toDate === 'function') return ts.toDate().getTime() || 0;
    if (ts.seconds) return ts.seconds * 1000;
    const t = new Date(ts).getTime();
    return isNaN(t) ? 0 : t;
  } catch {
    return 0;
  }
};

export async function listOrders(customerId) {
  const uid = requireUid();
  const colPath = `users/${uid}/customers/${customerId}/orders`;
  try {
    const snap = await getDocs(collection(db, colPath));
    const items = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    items.sort((a, b) => Math.max(toMs(b.lastOpenedAt), toMs(b.updatedAt)) - Math.max(toMs(a.lastOpenedAt), toMs(a.updatedAt)));
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function getOrder(customerId, orderId) {
  const uid = requireUid();
  const docPath = `users/${uid}/customers/${customerId}/orders/${orderId}`;
  try {
    const snap = await getDoc(doc(db, docPath));
    if (!snap.exists()) return null;
    return { id: snap.id, ...snap.data() };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }
}

function buildOrderPayload(meta, stateStr) {
  const state = String(stateStr || '');
  if (state.length < 2 || state.length > 900000) {
    throw new Error('Dữ liệu mã hàng vượt quá giới hạn dung lượng (900KB).');
  }
  const ts = serverTimestamp();
  return {
    code: clipStr(meta?.code, 120),
    buyer: clipStr(meta?.buyer, 120),
    by: clipStr(meta?.by, 120),
    state,
    updatedAt: ts,
    lastOpenedAt: ts
  };
}

export async function createOrder(customerId, meta, stateStr) {
  const uid = requireUid();
  const colPath = `users/${uid}/customers/${customerId}/orders`;
  try {
    const payload = buildOrderPayload(meta, stateStr);
    const ref = await addDoc(collection(db, colPath), payload);
    const snap = await getDoc(ref);
    return { id: ref.id, ...(snap.data() || payload) };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, colPath);
  }
}

export async function saveOrder(customerId, orderId, meta, stateStr) {
  const uid = requireUid();
  const docPath = `users/${uid}/customers/${customerId}/orders/${orderId}`;
  try {
    const payload = buildOrderPayload(meta, stateStr);
    await updateDoc(doc(db, docPath), payload);
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function touchOrderOpened(customerId, orderId, hasUpdatedAt = true) {
  const uid = requireUid();
  const docPath = `users/${uid}/customers/${customerId}/orders/${orderId}`;
  try {
    const ts = serverTimestamp();
    const patch = hasUpdatedAt ? { lastOpenedAt: ts } : { lastOpenedAt: ts, updatedAt: ts };
    await updateDoc(doc(db, docPath), patch);
    return patch;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function deleteOrder(customerId, orderId) {
  const uid = requireUid();
  const docPath = `users/${uid}/customers/${customerId}/orders/${orderId}`;
  try {
    await deleteDoc(doc(db, docPath));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

window.HTBC_FB = {
  auth,
  db,
  onAuthChange,
  signInGoogle,
  signOutUser,
  listCustomers,
  createCustomer,
  renameCustomer,
  deleteCustomer,
  listOrders,
  getOrder,
  createOrder,
  saveOrder,
  touchOrderOpened,
  deleteOrder
};

window.dispatchEvent(new CustomEvent('htbc-fb-ready'));
