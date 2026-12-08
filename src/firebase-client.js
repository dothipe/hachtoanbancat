/* © Hiệp Hữu Nguyễn */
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
  setDoc,
  updateDoc,
  deleteDoc,
  deleteField,
  query,
  orderBy,
  limit,
  startAfter,
  serverTimestamp,
  increment,
  onSnapshot,
  writeBatch,
  runTransaction,
  Timestamp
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

export const ADMIN_EMAIL = 'aosomi@gmail.com';
export const TRIAL_ORDER_LIMIT = 30;
export const DEFAULT_TRIAL_STARTS_AT_MS = Date.parse('2028-01-01T00:00:00+07:00');

async function loadFirebaseConfig() {
  try {
    const configUrl = new URL('../firebase-applet-config.json', import.meta.url);
    const res = await fetch(configUrl, { cache: 'no-store' });
    if (res.ok) {
      const json = await res.json();
      if (json && json.apiKey && json.projectId) return json;
    }
  } catch (err) {
    // Fallback to embedded Firebase configuration when local config file is unavailable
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
  const msg = error instanceof Error && error.message
    ? error.message
    : `Không thể thực hiện thao tác (${operationType}).`;
  const wrapped = new Error(msg);
  if (error && typeof error === 'object' && 'code' in error && error.code) {
    wrapped.code = error.code;
  }
  throw wrapped;
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    // Ignore initial offline probe failure
  }
}
testConnection();

const clipStr = (v, max = 120) => String(v ?? '').trim().slice(0, max);

function requireUid() {
  const user = auth.currentUser;
  if (!user) throw new Error('Bạn chưa đăng nhập.');
  return user.uid;
}

export function isCurrentUserAdmin() {
  const user = auth.currentUser;
  if (!user || !user.email) return false;
  return String(user.email).trim().toLowerCase() === ADMIN_EMAIL && user.emailVerified !== false;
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

export async function getIdToken(forceRefresh = false) {
  const user = auth.currentUser;
  if (!user) return null;
  try {
    return await user.getIdToken(forceRefresh);
  } catch {
    return null;
  }
}

export function onAuthChange(cb) {
  return onAuthStateChanged(auth, cb);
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

function makeCodedError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

function isPermissionDeniedError(err) {
  const code = err && typeof err.code === 'string' ? err.code : '';
  return code === 'permission-denied' || code.endsWith('/permission-denied');
}

export async function getAppConfig() {
  if (!auth.currentUser) {
    return {
      trialStartsAt: new Date(DEFAULT_TRIAL_STARTS_AT_MS),
      trialStartsAtMs: DEFAULT_TRIAL_STARTS_AT_MS,
      isDefault: true
    };
  }
  const docPath = 'config/app';
  try {
    const snap = await getDoc(doc(db, docPath));
    if (!snap.exists()) {
      return {
        trialStartsAt: new Date(DEFAULT_TRIAL_STARTS_AT_MS),
        trialStartsAtMs: DEFAULT_TRIAL_STARTS_AT_MS,
        isDefault: true
      };
    }
    const data = snap.data() || {};
    const ms = toMs(data.trialStartsAt) || DEFAULT_TRIAL_STARTS_AT_MS;
    return {
      trialStartsAt: new Date(ms),
      trialStartsAtMs: ms,
      updatedAt: data.updatedAt || null,
      isDefault: false
    };
  } catch (error) {
    return {
      trialStartsAt: new Date(DEFAULT_TRIAL_STARTS_AT_MS),
      trialStartsAtMs: DEFAULT_TRIAL_STARTS_AT_MS,
      isDefault: true
    };
  }
}

export async function adminSetTrialStartsAt(dateOrMs) {
  if (!isCurrentUserAdmin()) {
    throw new Error('Chỉ tài khoản quản trị mới có quyền cấu hình ngày bắt đầu giới hạn.');
  }
  let ms = 0;
  if (dateOrMs instanceof Date) {
    ms = dateOrMs.getTime();
  } else if (typeof dateOrMs === 'number') {
    ms = dateOrMs;
  } else {
    ms = Date.parse(String(dateOrMs || ''));
  }
  if (!Number.isFinite(ms) || ms <= 0) {
    throw new Error('Thời gian bắt đầu dùng thử không hợp lệ.');
  }
  const docPath = 'config/app';
  try {
    await setDoc(doc(db, docPath), {
      trialStartsAt: Timestamp.fromMillis(ms),
      updatedAt: serverTimestamp()
    });
    return {
      trialStartsAt: new Date(ms),
      trialStartsAtMs: ms,
      isDefault: false
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function getUserProfile() {
  const uid = requireUid();
  const docPath = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, docPath));
    if (!snap.exists()) return null;
    return { uid: snap.id, ...snap.data() };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }
}

export async function ensureUserProfile(existingOrderCountHint = null) {
  const user = auth.currentUser;
  if (!user) throw new Error('Bạn chưa đăng nhập.');
  const uid = user.uid;
  const docPath = `users/${uid}`;
  const userRef = doc(db, docPath);
  const email = clipStr(user.email || '', 200);
  const displayName = clipStr(user.displayName || '', 120);
  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      const existingData = snap.data() || {};
      const patch = {
        lastLoginAt: serverTimestamp(),
        email,
        displayName
      };
      if (!('trialOrders' in existingData)) {
        patch.trialOrders = 0;
      }
      await updateDoc(userRef, patch);
      const fresh = await getDoc(userRef);
      return { uid, ...(fresh.exists() ? fresh.data() : { ...existingData, ...patch }) };
    }
    let initialOrders = 0;
    if (typeof existingOrderCountHint === 'number' && Number.isFinite(existingOrderCountHint)) {
      initialOrders = Math.max(0, Math.floor(existingOrderCountHint));
    } else {
      const custSnap = await getDocs(collection(db, `users/${uid}/customers`));
      const counts = await Promise.all(
        custSnap.docs.map(async c => (await getDocs(collection(db, `users/${uid}/customers/${c.id}/orders`))).size)
      );
      initialOrders = counts.reduce((a, b) => a + b, 0);
    }
    const payload = {
      email,
      displayName,
      createdAt: serverTimestamp(),
      lastLoginAt: serverTimestamp(),
      plan: 'trial',
      ordersCreated: initialOrders,
      trialOrders: 0,
      paidUntil: null,
      adminNote: ''
    };
    const statsRef = doc(db, 'stats/public');
    let canBumpStats = false;
    if (initialOrders <= 500) {
      try {
        const statsSnap = await getDoc(statsRef);
        if (statsSnap.exists()) canBumpStats = true;
      } catch {
        canBumpStats = false;
      }
    }
    const writeNewProfile = async withStats => {
      const batch = writeBatch(db);
      batch.set(userRef, payload);
      if (withStats) {
        batch.update(statsRef, {
          users: increment(1),
          orders: increment(initialOrders),
          updatedAt: serverTimestamp()
        });
      }
      await batch.commit();
    };
    try {
      await writeNewProfile(canBumpStats);
    } catch (batchErr) {
      if (canBumpStats && isPermissionDeniedError(batchErr)) {
        await writeNewProfile(false);
      } else {
        throw batchErr;
      }
    }
    const fresh = await getDoc(userRef);
    return { uid, ...(fresh.exists() ? fresh.data() : payload) };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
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
  const userPath = `users/${uid}`;
  const admin = isCurrentUserAdmin();
  const runCreateTx = async includeStats => {
    const payload = buildOrderPayload(meta, stateStr);
    const txRes = await runTransaction(db, async tx => {
      const userRef = doc(db, userPath);
      const cfgRef = doc(db, 'config/app');
      const statsRef = doc(db, 'stats/public');
      const userSnap = await tx.get(userRef);
      const cfgSnap = await tx.get(cfgRef);
      const statsSnap = includeStats ? await tx.get(statsRef) : null;
      const profile = userSnap.exists() ? userSnap.data() : null;
      const cfgData = cfgSnap.exists() ? cfgSnap.data() : null;
      const startsAtMs = (cfgData && cfgData.trialStartsAt && toMs(cfgData.trialStartsAt)) || DEFAULT_TRIAL_STARTS_AT_MS;
      const trialActive = Date.now() >= startsAtMs;
      const curOrders = profile ? Math.max(0, Number(profile.ordersCreated || 0)) : 0;
      const curTrial = profile ? Math.max(0, Number(profile.trialOrders || 0)) : 0;

      if (!admin) {
        if (!profile) {
          throw makeCodedError('NO_PROFILE', 'Không tìm thấy hồ sơ người dùng. Vui lòng tải lại trang.');
        }
        if (profile.plan === 'locked') {
          throw makeCodedError('ACCOUNT_LOCKED', 'Tài khoản của bạn đang bị khóa, không thể tạo mã hàng mới.');
        }
        if (trialActive) {
          if (profile.plan === 'paid') {
            const untilMs = toMs(profile.paidUntil);
            if (!untilMs || untilMs <= Date.now()) {
              throw makeCodedError('PAID_EXPIRED', 'Gói trả phí đã hết hạn, vui lòng liên hệ Hiệp Hữu Nguyễn (Zalo 0968210586, aosomi@gmail.com) để gia hạn.');
            }
          } else if (curTrial >= TRIAL_ORDER_LIMIT) {
            throw makeCodedError('TRIAL_LIMIT', 'Bạn đã dùng hết 30 đơn dùng thử, liên hệ Hiệp Hữu Nguyễn (Zalo 0968210586, aosomi@gmail.com) để nâng cấp.');
          }
        }
      }

      const orderRef = doc(collection(db, colPath));
      tx.set(orderRef, payload);

      const nextOrdersCreated = profile ? curOrders + 1 : null;
      const nextTrialOrders = profile ? (trialActive ? curTrial + 1 : curTrial) : null;
      if (profile) {
        if (trialActive) {
          tx.update(userRef, {
            ordersCreated: nextOrdersCreated,
            trialOrders: nextTrialOrders
          });
        } else {
          tx.update(userRef, {
            ordersCreated: nextOrdersCreated
          });
        }
        if (includeStats && statsSnap && statsSnap.exists()) {
          tx.update(statsRef, {
            orders: increment(1),
            updatedAt: serverTimestamp()
          });
        }
      }
      return { id: orderRef.id, payload, nextOrdersCreated, nextTrialOrders };
    });
    return txRes;
  };
  try {
    let txRes;
    try {
      txRes = await runCreateTx(true);
    } catch (txErr) {
      if (isPermissionDeniedError(txErr)) {
        txRes = await runCreateTx(false);
      } else {
        throw txErr;
      }
    }
    const createdSnap = await getDoc(doc(db, `${colPath}/${txRes.id}`));
    return {
      id: txRes.id,
      ...(createdSnap.exists() ? createdSnap.data() : txRes.payload),
      _ordersCreated: txRes.nextOrdersCreated,
      _trialOrders: txRes.nextTrialOrders
    };
  } catch (error) {
    if (error && (error.code === 'TRIAL_LIMIT' || error.code === 'PAID_EXPIRED' || error.code === 'ACCOUNT_LOCKED' || error.code === 'NO_PROFILE')) {
      throw error;
    }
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

export async function listAllUsers() {
  if (!isCurrentUserAdmin()) {
    throw new Error('Chỉ tài khoản quản trị mới có quyền xem danh sách người dùng.');
  }
  const colPath = 'users';
  try {
    const q = query(collection(db, colPath), orderBy('lastLoginAt', 'desc'));
    const snap = await getDocs(q);
    return snap.docs.map(d => ({ uid: d.id, ...d.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function adminUpdateUser(targetUid, patch) {
  if (!isCurrentUserAdmin()) {
    throw new Error('Chỉ tài khoản quản trị mới có quyền cập nhật người dùng.');
  }
  const docPath = `users/${targetUid}`;
  const clean = {};
  if (patch && 'plan' in patch) {
    if (!['trial', 'paid', 'locked'].includes(patch.plan)) {
      throw new Error('Gói tài khoản không hợp lệ.');
    }
    clean.plan = patch.plan;
  }
  if (patch && 'paidUntil' in patch) {
    if (patch.paidUntil == null) {
      clean.paidUntil = null;
    } else if (patch.paidUntil instanceof Date) {
      clean.paidUntil = Timestamp.fromDate(patch.paidUntil);
    } else if (typeof patch.paidUntil === 'number' && Number.isFinite(patch.paidUntil)) {
      clean.paidUntil = Timestamp.fromMillis(patch.paidUntil);
    } else {
      clean.paidUntil = patch.paidUntil;
    }
  }
  if (patch && 'ordersCreated' in patch) {
    const n = Math.floor(Number(patch.ordersCreated));
    clean.ordersCreated = Number.isFinite(n) && n >= 0 ? n : 0;
  }
  if (patch && 'trialOrders' in patch) {
    const n = Math.floor(Number(patch.trialOrders));
    clean.trialOrders = Number.isFinite(n) && n >= 0 ? n : 0;
  }
  if (patch && 'adminNote' in patch) {
    clean.adminNote = String(patch.adminNote ?? '').slice(0, 1000);
  }
  try {
    await updateDoc(doc(db, docPath), clean);
    const snap = await getDoc(doc(db, docPath));
    return snap.exists() ? { uid: snap.id, ...snap.data() } : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function getPublicStats() {
  try {
    const snap = await getDoc(doc(db, 'stats/public'));
    if (!snap.exists()) return null;
    const data = snap.data() || {};
    return {
      users: Math.max(0, Math.floor(Number(data.users || 0))),
      orders: Math.max(0, Math.floor(Number(data.orders || 0))),
      updatedAt: data.updatedAt || null
    };
  } catch (error) {
    return null;
  }
}

export function subscribePublicStats(cb) {
  if (typeof cb !== 'function') return () => {};
  try {
    return onSnapshot(
      doc(db, 'stats/public'),
      snap => {
        if (!snap.exists()) {
          cb(null);
          return;
        }
        const data = snap.data() || {};
        cb({
          users: Math.max(0, Math.floor(Number(data.users || 0))),
          orders: Math.max(0, Math.floor(Number(data.orders || 0))),
          updatedAt: data.updatedAt || null
        });
      },
      () => {
        cb(null);
      }
    );
  } catch {
    cb(null);
    return () => {};
  }
}

export async function adminPublishPublicStats() {
  if (!isCurrentUserAdmin()) {
    throw new Error('Chỉ tài khoản quản trị mới có quyền cập nhật số liệu công khai.');
  }
  const docPath = 'stats/public';
  try {
    const snap = await getDocs(collection(db, 'users'));
    const users = snap.size;
    let orders = 0;
    snap.docs.forEach(d => {
      const val = Number(d.data()?.ordersCreated || 0);
      if (Number.isFinite(val) && val > 0) orders += Math.floor(val);
    });
    await setDoc(doc(db, docPath), {
      users,
      orders,
      updatedAt: serverTimestamp()
    });
    const fresh = await getDoc(doc(db, docPath));
    const data = fresh.exists() ? fresh.data() : { users, orders, updatedAt: new Date() };
    return {
      users: Math.max(0, Math.floor(Number(data.users ?? users))),
      orders: Math.max(0, Math.floor(Number(data.orders ?? orders))),
      updatedAt: data.updatedAt || new Date()
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

function mapVisibleTestimonials(snap) {
  return snap.docs
    .map(d => ({ id: d.id, ...d.data() }))
    .filter(t => t.visible === true)
    .slice(0, 10);
}

export async function listVisibleTestimonials() {
  try {
    const q = query(collection(db, 'testimonials'), orderBy('createdAt', 'desc'), limit(60));
    const snap = await getDocs(q);
    return mapVisibleTestimonials(snap);
  } catch (error) {
    return [];
  }
}

export async function listVisibleTestimonialsPage(pageSize = 20, beforeCreatedAtMs = null) {
  const target = Math.max(1, Math.min(100, Math.floor(Number(pageSize) || 20)));
  const batchLimit = target * 3;
  const collected = [];
  let cursorDoc = null;
  let cursorTs = null;
  if (beforeCreatedAtMs != null && Number.isFinite(Number(beforeCreatedAtMs)) && Number(beforeCreatedAtMs) > 0) {
    cursorTs = Timestamp.fromMillis(Math.floor(Number(beforeCreatedAtMs)));
  }
  try {
    for (let round = 0; round < 20; round++) {
      const constraints = [orderBy('createdAt', 'desc')];
      if (cursorDoc) {
        constraints.push(startAfter(cursorDoc));
      } else if (cursorTs) {
        constraints.push(startAfter(cursorTs));
      }
      constraints.push(limit(batchLimit));
      const snap = await getDocs(query(collection(db, 'testimonials'), ...constraints));
      if (snap.empty) break;
      for (const d of snap.docs) {
        const item = { id: d.id, ...d.data() };
        if (item.visible === true) {
          collected.push(item);
          if (collected.length >= target) break;
        }
      }
      if (collected.length >= target || snap.docs.length < batchLimit) break;
      cursorDoc = snap.docs[snap.docs.length - 1];
    }
    return collected.slice(0, target);
  } catch (error) {
    return [];
  }
}

export function subscribeTestimonials(cb) {
  if (typeof cb !== 'function') return () => {};
  try {
    const q = query(collection(db, 'testimonials'), orderBy('createdAt', 'desc'), limit(60));
    return onSnapshot(
      q,
      snap => {
        cb(mapVisibleTestimonials(snap));
      },
      () => {}
    );
  } catch {
    return () => {};
  }
}

export async function getMyTestimonial() {
  const user = auth.currentUser;
  if (!user) return null;
  const docPath = `testimonials/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, docPath));
    if (!snap.exists()) return null;
    return { id: snap.id, ...snap.data() };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }
}

export async function submitMyTestimonial({ workshop, person, quote }) {
  const user = auth.currentUser;
  if (!user) throw new Error('Vui lòng đăng nhập Google để viết nhận xét.');
  const uid = user.uid;
  const cleanWorkshop = clipStr(workshop, 120);
  const cleanPerson = clipStr(person, 120);
  const cleanQuote = clipStr(quote, 600);
  if (!cleanWorkshop) throw new Error('Tên xưởng / đơn vị phải có từ 1 đến 120 ký tự.');
  if (cleanQuote.length < 5) throw new Error('Nội dung nhận xét phải có từ 5 đến 600 ký tự.');
  const rawPhoto = String(user.photoURL || '').trim();
  const validPhotoURL = /^https:\/\/[^ ]+$/.test(rawPhoto) && rawPhoto.length <= 500 ? rawPhoto : '';
  const docPath = `testimonials/${uid}`;
  const docRef = doc(db, docPath);
  try {
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const patch = {
        workshop: cleanWorkshop,
        person: cleanPerson,
        quote: cleanQuote
      };
      if (validPhotoURL) patch.photoURL = validPhotoURL;
      await updateDoc(docRef, patch);
    } else {
      const payload = {
        workshop: cleanWorkshop,
        person: cleanPerson,
        quote: cleanQuote,
        uid,
        visible: true,
        createdAt: serverTimestamp()
      };
      if (validPhotoURL) payload.photoURL = validPhotoURL;
      await setDoc(docRef, payload);
    }
    const fresh = await getDoc(docRef);
    return {
      id: docRef.id,
      ...(fresh.exists()
        ? fresh.data()
        : { workshop: cleanWorkshop, person: cleanPerson, quote: cleanQuote, uid, visible: true, ...(validPhotoURL ? { photoURL: validPhotoURL } : {}) })
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function deleteMyTestimonial() {
  const uid = requireUid();
  const docPath = `testimonials/${uid}`;
  try {
    await deleteDoc(doc(db, docPath));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function listAllTestimonials() {
  if (!isCurrentUserAdmin()) {
    throw new Error('Chỉ tài khoản quản trị mới có quyền quản lý nhận xét.');
  }
  const colPath = 'testimonials';
  try {
    const q = query(collection(db, colPath), orderBy('createdAt', 'desc'));
    const snap = await getDocs(q);
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

const LOGO_DATA_URL_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
function validateTestimonialLogo(logo) {
  if (typeof logo !== 'string') {
    throw new Error('Logo xưởng không hợp lệ.');
  }
  if (!LOGO_DATA_URL_RE.test(logo)) {
    throw new Error('Logo xưởng phải là ảnh PNG, JPEG hoặc WEBP dạng base64.');
  }
  if (logo.length > 60000) {
    throw new Error('Logo xưởng vượt quá dung lượng tối đa cho phép (60 KB).');
  }
  return logo;
}

export async function adminCreateTestimonial({ workshop, person, quote, visible, logo }) {
  if (!isCurrentUserAdmin()) {
    throw new Error('Chỉ tài khoản quản trị mới có quyền thêm nhận xét.');
  }
  const cleanWorkshop = clipStr(workshop, 120);
  const cleanPerson = clipStr(person, 120);
  const cleanQuote = clipStr(quote, 600);
  if (!cleanWorkshop) throw new Error('Tên xưởng / đơn vị không được để trống.');
  if (!cleanQuote) throw new Error('Nội dung nhận xét không được để trống.');
  const payload = {
    workshop: cleanWorkshop,
    person: cleanPerson,
    quote: cleanQuote,
    visible: Boolean(visible),
    createdAt: serverTimestamp()
  };
  if (typeof logo === 'string' && logo.length > 0) {
    payload.logo = validateTestimonialLogo(logo);
  } else if (logo !== undefined && logo !== null && logo !== '') {
    throw new Error('Logo xưởng không hợp lệ.');
  }
  const colPath = 'testimonials';
  try {
    const ref = await addDoc(collection(db, colPath), payload);
    const snap = await getDoc(ref);
    return {
      id: ref.id,
      ...(snap.exists()
        ? snap.data()
        : { workshop: cleanWorkshop, person: cleanPerson, quote: cleanQuote, visible: Boolean(visible), ...(payload.logo ? { logo: payload.logo } : {}) })
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, colPath);
  }
}

export async function adminUpdateTestimonial(id, { workshop, person, quote, visible, logo }) {
  if (!isCurrentUserAdmin()) {
    throw new Error('Chỉ tài khoản quản trị mới có quyền sửa nhận xét.');
  }
  const cleanWorkshop = clipStr(workshop, 120);
  const cleanPerson = clipStr(person, 120);
  const cleanQuote = clipStr(quote, 600);
  if (!cleanWorkshop) throw new Error('Tên xưởng / đơn vị không được để trống.');
  if (!cleanQuote) throw new Error('Nội dung nhận xét không được để trống.');
  const patch = {
    workshop: cleanWorkshop,
    person: cleanPerson,
    quote: cleanQuote,
    visible: Boolean(visible)
  };
  if (logo === '' || logo === null) {
    patch.logo = deleteField();
  } else if (logo !== undefined) {
    patch.logo = validateTestimonialLogo(logo);
  }
  const docPath = `testimonials/${id}`;
  try {
    await updateDoc(doc(db, docPath), patch);
    const snap = await getDoc(doc(db, docPath));
    return snap.exists() ? { id: snap.id, ...snap.data() } : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function adminDeleteTestimonial(id) {
  if (!isCurrentUserAdmin()) {
    throw new Error('Chỉ tài khoản quản trị mới có quyền xóa nhận xét.');
  }
  const docPath = `testimonials/${id}`;
  try {
    await deleteDoc(doc(db, docPath));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

window.HTBC_FB = {
  ADMIN_EMAIL,
  TRIAL_ORDER_LIMIT,
  DEFAULT_TRIAL_STARTS_AT_MS,
  auth,
  db,
  Timestamp,
  onAuthChange,
  signInGoogle,
  signOutUser,
  getIdToken,
  isCurrentUserAdmin,
  getAppConfig,
  adminSetTrialStartsAt,
  getUserProfile,
  ensureUserProfile,
  listCustomers,
  createCustomer,
  renameCustomer,
  deleteCustomer,
  listOrders,
  getOrder,
  createOrder,
  saveOrder,
  touchOrderOpened,
  deleteOrder,
  listAllUsers,
  adminUpdateUser,
  getPublicStats,
  subscribePublicStats,
  adminPublishPublicStats,
  listVisibleTestimonials,
  listVisibleTestimonialsPage,
  subscribeTestimonials,
  getMyTestimonial,
  submitMyTestimonial,
  deleteMyTestimonial,
  listAllTestimonials,
  adminCreateTestimonial,
  adminUpdateTestimonial,
  adminDeleteTestimonial
};

window.dispatchEvent(new CustomEvent('htbc-fb-ready'));
