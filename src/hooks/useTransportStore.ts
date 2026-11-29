import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { SEED_BROKER_DATA } from '../data/seedData';
import { auth, db as firestoreDb, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import {
  AppSettings,
  BrokerDatabase,
  NotaAdjustment,
  Ritase,
  RitasePhoto,
  Vendor,
} from '../types/transport';
import { generateId, getTodayIso } from '../utils/formatters';
import { compressSuratJalanImage } from '../utils/imageCompress';
import { isElectronDesktop } from '../utils/printHelper';

const STORAGE_KEY = 'niagaangkut_broker_db_v2';
const PHOTOS_STORAGE_KEY = 'smarttransportir_sj_photos_v1';
const SETTINGS_STORAGE_KEY = 'smarttransportir_settings_v1';
const SETTINGS_DOC_ID = 'app';

export type CloudSyncStatus = 'local' | 'syncing' | 'synced' | 'error';

function sanitizeId(raw: unknown, prefix: string): string {
  const str = String(raw || '').trim();
  const cleaned = str.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120);
  return cleaned || generateId(prefix);
}

function clampStr(val: unknown, maxLen: number, fallback = ''): string {
  const s = String(val ?? '').trim();
  if (!s) return fallback;
  return s.slice(0, maxLen);
}

function nonNeg(val: unknown): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return 0;
  return num;
}

// Migrasi aman jika user masih punya data lama di v1
function migrateLegacyRitase(raw: Record<string, unknown>): Ritase {
  const hargaPusat = Number(raw.hargaPusatPerKg ?? raw.hargaJualPerKg ?? 0) || 0;
  const hargaVendor = Number(raw.hargaJualVendorPerKg ?? raw.oaVendorPerKg ?? 0) || 0;
  const uangJalan =
    Number(
      raw.uangJalan ?? (Number(raw.uangJalanAwal || 0) + Number(raw.tambahanUangJalan || 0))
    ) || 0;
  const rawPusatStatus = String(raw.pusatPaymentStatus ?? raw.customerPaymentStatus ?? '');
  const pusatPaymentStatus =
    rawPusatStatus === 'Sudah Dibayar Pusat' || rawPusatStatus === 'Sudah Dibayar Customer'
      ? 'Sudah Dibayar Pusat'
      : 'Belum Dibayar Pusat';

  const rawTol = raw.toleransiSusutPersen;
  const toleransiSusutPersen =
    rawTol !== undefined &&
    rawTol !== null &&
    String(rawTol).trim() !== '' &&
    !Number.isNaN(Number(rawTol))
      ? Math.max(0, Number(rawTol))
      : 0.3;

  return {
    id: sanitizeId(raw.id, 'rit'),
    tanggalMuat: clampStr(raw.tanggalMuat, 32, getTodayIso()),
    vendorId: sanitizeId(raw.vendorId, 'vnd'),
    nopol: clampStr(raw.nopol, 40, '-'),
    namaSopir: clampStr(raw.namaSopir, 120, '-'),
    jenisMuatan: clampStr(raw.jenisMuatan, 120, 'Barang Curah'),
    lokasiMuat: clampStr(raw.lokasiMuat, 150, '-'),
    lokasiBongkar: clampStr(raw.lokasiBongkar, 150, '-'),
    beratMuatKg: nonNeg(raw.beratMuatKg),
    beratBongkarKg: nonNeg(raw.beratBongkarKg),
    hargaPusatPerKg: nonNeg(hargaPusat),
    hargaJualVendorPerKg: nonNeg(hargaVendor),
    uangJalan: nonNeg(uangJalan),
    sumberUangJalan: raw.sumberUangJalan === 'Pusat' ? 'Pusat' : 'Broker',
    ujPusatMode:
      raw.sumberUangJalan === 'Pusat' &&
      (raw.ujPusatMode === 'Di Hold Broker' || Number(raw.uangJalanHoldBroker || 0) > 0)
        ? 'Di Hold Broker'
        : 'Transfer ke Vendor',
    uangJalanHoldBroker:
      raw.sumberUangJalan === 'Pusat'
        ? raw.uangJalanHoldBroker !== undefined &&
          raw.uangJalanHoldBroker !== null &&
          !Number.isNaN(Number(raw.uangJalanHoldBroker))
          ? Math.min(uangJalan, Math.max(0, Number(raw.uangJalanHoldBroker)))
          : raw.ujPusatMode === 'Di Hold Broker'
          ? uangJalan
          : 0
        : 0,
    biayaKartuGto: nonNeg(raw.biayaKartuGto),
    toleransiSusutPersen,
    hargaClaimSusutPerKg: nonNeg(raw.hargaClaimSusutPerKg),
    sjPhotoCount: nonNeg(raw.sjPhotoCount),
    docStatus:
      raw.docStatus === 'SJ & Tiket Timbang Lengkap'
        ? 'SJ & Tiket Timbang Lengkap'
        : 'SJ & Tiket Timbang Belum Balik',
    vendorPaymentStatus: raw.vendorPaymentStatus === 'Lunas' ? 'Lunas' : 'Belum Lunas',
    pusatPaymentStatus,
    paidAt: raw.paidAt ? clampStr(raw.paidAt, 32) : undefined,
    createdAt: clampStr(raw.createdAt, 32, getTodayIso()),
    updatedAt: clampStr(raw.updatedAt, 32, getTodayIso()),
  };
}

function loadLocalDatabase(): BrokerDatabase {
  try {
    const raw =
      localStorage.getItem(STORAGE_KEY) || localStorage.getItem('niagaangkut_broker_db_v1');
    if (!raw) return SEED_BROKER_DATA;
    const parsed = JSON.parse(raw) as Partial<BrokerDatabase>;
    if (Array.isArray(parsed.vendors) && Array.isArray(parsed.ritase)) {
      return {
        vendors: parsed.vendors,
        ritase: parsed.ritase.map((item) =>
          migrateLegacyRitase(item as unknown as Record<string, unknown>)
        ),
        notaAdjustments: parsed.notaAdjustments || {},
      };
    }
    return SEED_BROKER_DATA;
  } catch {
    return SEED_BROKER_DATA;
  }
}

function loadLocalPhotos(): Record<string, RitasePhoto[]> {
  try {
    const raw = localStorage.getItem(PHOTOS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, RitasePhoto[]>) : {};
  } catch {
    return {};
  }
}

function loadLocalSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { companyName: 'Smart Transportir', defaultClientName: '' };
    const parsed = JSON.parse(raw) as AppSettings;
    return {
      companyName: parsed.companyName ?? 'Smart Transportir',
      defaultClientName: parsed.defaultClientName ?? '',
      preferredPrinter: parsed.preferredPrinter ?? '',
    };
  } catch {
    return { companyName: 'Smart Transportir', defaultClientName: '' };
  }
}

function buildVendorFirestorePayload(v: Vendor, uid: string, isNew: boolean) {
  const base: Record<string, unknown> = {
    id: sanitizeId(v.id, 'vnd'),
    ownerId: uid,
    name: clampStr(v.name, 150, 'Vendor'),
    paymentInfo: clampStr(v.paymentInfo, 300, '-'),
    contactPerson: clampStr(v.contactPerson, 120, ''),
    notes: clampStr(v.notes, 500, ''),
    createdAt: clampStr(v.createdAt, 32, getTodayIso()),
    serverUpdatedAt: serverTimestamp(),
  };
  if (isNew) {
    base.serverCreatedAt = serverTimestamp();
  }
  return base;
}

function buildRitaseFirestorePayload(r: Ritase, uid: string, isNew: boolean) {
  const base: Record<string, unknown> = {
    id: sanitizeId(r.id, 'rit'),
    ownerId: uid,
    tanggalMuat: clampStr(r.tanggalMuat, 32, getTodayIso()),
    vendorId: sanitizeId(r.vendorId, 'vnd'),
    nopol: clampStr(r.nopol, 40, '-'),
    namaSopir: clampStr(r.namaSopir, 120, '-'),
    jenisMuatan: clampStr(r.jenisMuatan, 120, 'Barang Curah'),
    lokasiMuat: clampStr(r.lokasiMuat, 150, '-'),
    lokasiBongkar: clampStr(r.lokasiBongkar, 150, '-'),
    beratMuatKg: nonNeg(r.beratMuatKg),
    beratBongkarKg: nonNeg(r.beratBongkarKg),
    hargaPusatPerKg: nonNeg(r.hargaPusatPerKg),
    hargaJualVendorPerKg: nonNeg(r.hargaJualVendorPerKg),
    uangJalan: nonNeg(r.uangJalan),
    sumberUangJalan: r.sumberUangJalan === 'Pusat' ? 'Pusat' : 'Broker',
    ujPusatMode:
      r.sumberUangJalan === 'Pusat' && r.ujPusatMode === 'Di Hold Broker'
        ? 'Di Hold Broker'
        : 'Transfer ke Vendor',
    uangJalanHoldBroker: nonNeg(r.uangJalanHoldBroker),
    biayaKartuGto: nonNeg(r.biayaKartuGto),
    toleransiSusutPersen: nonNeg(
      r.toleransiSusutPersen !== undefined ? r.toleransiSusutPersen : 0.3
    ),
    hargaClaimSusutPerKg: nonNeg(r.hargaClaimSusutPerKg),
    sjPhotoCount: nonNeg(r.sjPhotoCount),
    docStatus:
      r.docStatus === 'SJ & Tiket Timbang Lengkap'
        ? 'SJ & Tiket Timbang Lengkap'
        : 'SJ & Tiket Timbang Belum Balik',
    vendorPaymentStatus: r.vendorPaymentStatus === 'Lunas' ? 'Lunas' : 'Belum Lunas',
    pusatPaymentStatus:
      r.pusatPaymentStatus === 'Sudah Dibayar Pusat'
        ? 'Sudah Dibayar Pusat'
        : 'Belum Dibayar Pusat',
    createdAt: clampStr(r.createdAt, 32, getTodayIso()),
    updatedAt: clampStr(r.updatedAt, 32, getTodayIso()),
    serverUpdatedAt: serverTimestamp(),
  };

  if (r.paidAt && String(r.paidAt).trim()) {
    base.paidAt = clampStr(r.paidAt, 32);
  }
  if (isNew) {
    base.serverCreatedAt = serverTimestamp();
  }
  return base;
}

function describeFirestoreError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err || '');
  const lower = msg.toLowerCase();
  if (lower.includes('quota exceeded') || lower.includes('resource-exhausted')) {
    return 'Kuota harian database cloud telah tercapai. Kuota akan pulih otomatis besok.';
  }
  if (lower.includes('permission') || lower.includes('insufficient')) {
    return 'Izin akses database cloud ditolak. Pastikan Anda login dengan akun Google yang terverifikasi.';
  }
  if (lower.includes('offline') || lower.includes('unavailable') || lower.includes('network')) {
    return 'Koneksi ke server cloud terputus atau perangkat sedang offline.';
  }
  return msg || 'Terjadi kendala saat menyinkronkan data ke Google Cloud.';
}

export function useTransportStore() {
  const [db, setDb] = useState<BrokerDatabase>(() => loadLocalDatabase());
  const [localPhotosMap, setLocalPhotosMap] = useState<Record<string, RitasePhoto[]>>(() =>
    loadLocalPhotos()
  );
  const [appSettings, setAppSettings] = useState<AppSettings>(() => loadLocalSettings());

  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [syncStatus, setSyncStatus] = useState<CloudSyncStatus>('local');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncRetryNonce, setSyncRetryNonce] = useState(0);
  const [cloudEmptyWithLocalData, setCloudEmptyWithLocalData] = useState(false);

  const cloudLoadedFlagsRef = useRef({ vendors: false, ritase: false });
  const cloudVendorsRef = useRef<Vendor[]>([]);
  const cloudRitaseRef = useRef<Ritase[]>([]);
  const cloudAdjustmentsRef = useRef<Record<string, NotaAdjustment>>({});
  const preLoginLocalDbRef = useRef<BrokerDatabase>(loadLocalDatabase());
  const preLoginLocalPhotosRef = useRef<Record<string, RitasePhoto[]>>(loadLocalPhotos());
  const appSettingsRef = useRef<AppSettings>(appSettings);
  appSettingsRef.current = appSettings;

  // Simpan selalu ke localStorage saat mode offline / local, atau cache salinan offline
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
      if (!user) {
        preLoginLocalDbRef.current = db;
      }
    } catch {
      // Ignore storage quota issues safely
    }
  }, [db, user]);

  useEffect(() => {
    try {
      localStorage.setItem(PHOTOS_STORAGE_KEY, JSON.stringify(localPhotosMap));
      if (!user) {
        preLoginLocalPhotosRef.current = localPhotosMap;
      }
    } catch {
      // Ignore storage quota issues safely
    }
  }, [localPhotosMap, user]);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(appSettings));
    } catch {
      // Ignore storage quota issues safely
    }
  }, [appSettings]);

  // Auth listener & redirect fallback result
  useEffect(() => {
    void getRedirectResult(auth).catch((err) => {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      const msg = err instanceof Error ? err.message : String(err || '');
      if (code && !code.includes('popup-closed')) {
        setSyncError(`Gagal masuk Google (${code}): ${msg}`);
      }
    });

    const unsubAuth = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthLoading(false);
      if (!nextUser) {
        cloudLoadedFlagsRef.current = { vendors: false, ritase: false };
        setCloudEmptyWithLocalData(false);
        setSyncStatus('local');
        setSyncError(null);
        setDb(loadLocalDatabase());
        setAppSettings(loadLocalSettings());
      }
    });
    return () => unsubAuth();
  }, []);

  useEffect(() => {
    if (!user) return;
    const uid = user.uid;
    setSyncStatus('syncing');
    setSyncError(null);
    cloudLoadedFlagsRef.current = { vendors: false, ritase: false };

    const checkInitialCloudEmpty = () => {
      if (!cloudLoadedFlagsRef.current.vendors || !cloudLoadedFlagsRef.current.ritase) return;
      setSyncStatus('synced');
      setSyncError(null);
      const cloudEmpty =
        cloudVendorsRef.current.length === 0 && cloudRitaseRef.current.length === 0;
      const localHasData =
        preLoginLocalDbRef.current.vendors.length > 0 ||
        preLoginLocalDbRef.current.ritase.length > 0;
      setCloudEmptyWithLocalData(cloudEmpty && localHasData);
    };

    const vendorsPath = `users/${uid}/vendors`;
    const ritasePath = `users/${uid}/ritase`;
    const adjPath = `users/${uid}/notaAdjustments`;
    const settingsPath = `users/${uid}/settings`;

    const unsubVendors = onSnapshot(
      query(collection(firestoreDb, vendorsPath), where('ownerId', '==', uid)),
      (snap) => {
        const list: Vendor[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: String(data.id || d.id),
              name: String(data.name || ''),
              paymentInfo: String(data.paymentInfo || ''),
              contactPerson: data.contactPerson ? String(data.contactPerson) : undefined,
              notes: data.notes ? String(data.notes) : undefined,
              createdAt: String(data.createdAt || getTodayIso()),
            };
          })
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

        cloudVendorsRef.current = list;
        cloudLoadedFlagsRef.current.vendors = true;
        setDb((prev) => ({ ...prev, vendors: list }));
        checkInitialCloudEmpty();
      },
      (err) => {
        setSyncStatus('error');
        setSyncError(describeFirestoreError(err));
        handleFirestoreError(err, OperationType.LIST, vendorsPath);
      }
    );

    const unsubRitase = onSnapshot(
      query(collection(firestoreDb, ritasePath), where('ownerId', '==', uid)),
      (snap) => {
        const list: Ritase[] = snap.docs
          .map((d) => migrateLegacyRitase({ ...(d.data() as Record<string, unknown>), id: d.id }))
          .sort((a, b) => b.tanggalMuat.localeCompare(a.tanggalMuat));

        cloudRitaseRef.current = list;
        cloudLoadedFlagsRef.current.ritase = true;
        setDb((prev) => ({ ...prev, ritase: list }));
        checkInitialCloudEmpty();
      },
      (err) => {
        setSyncStatus('error');
        setSyncError(describeFirestoreError(err));
        handleFirestoreError(err, OperationType.LIST, ritasePath);
      }
    );

    const unsubAdj = onSnapshot(
      query(collection(firestoreDb, adjPath), where('ownerId', '==', uid)),
      (snap) => {
        const map: Record<string, NotaAdjustment> = {};
        snap.docs.forEach((d) => {
          const data = d.data();
          map[d.id] = {
            biayaKartuGto: data.biayaKartuGto ? String(data.biayaKartuGto) : '0',
            tarifClaimPerKg: data.tarifClaimPerKg ? String(data.tarifClaimPerKg) : '0',
            tarifClaimPerRitase:
              data.tarifClaimPerRitase && typeof data.tarifClaimPerRitase === 'object'
                ? (data.tarifClaimPerRitase as Record<string, string>)
                : {},
          };
        });
        cloudAdjustmentsRef.current = map;
        setDb((prev) => ({ ...prev, notaAdjustments: map }));
      },
      (err) => {
        setSyncStatus('error');
        setSyncError(describeFirestoreError(err));
        handleFirestoreError(err, OperationType.LIST, adjPath);
      }
    );

    const unsubSettings = onSnapshot(
      doc(firestoreDb, settingsPath, SETTINGS_DOC_ID),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setAppSettings((prev) => ({
            companyName:
              data.companyName !== undefined ? String(data.companyName) : prev.companyName,
            defaultClientName:
              data.defaultClientName !== undefined
                ? String(data.defaultClientName)
                : prev.defaultClientName,
            preferredPrinter:
              data.preferredPrinter !== undefined
                ? String(data.preferredPrinter)
                : prev.preferredPrinter,
          }));
        }
      },
      (err) => {
        setSyncStatus('error');
        setSyncError(describeFirestoreError(err));
        handleFirestoreError(err, OperationType.GET, `${settingsPath}/${SETTINGS_DOC_ID}`);
      }
    );

    return () => {
      unsubVendors();
      unsubRitase();
      unsubAdj();
      unsubSettings();
    };
  }, [user, syncRetryNonce]);

  const signInWithGoogle = async (): Promise<'popup' | 'redirect'> => {
    setSyncError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      return 'popup';
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      const isTopLevelWindow = typeof window !== 'undefined' && window.self === window.top;
      if (
        code === 'auth/popup-blocked' &&
        isTopLevelWindow &&
        !isElectronDesktop() &&
        !Capacitor.isNativePlatform()
      ) {
        await signInWithRedirect(auth, googleProvider);
        return 'redirect';
      }
      throw err;
    }
  };

  const signOutGoogle = async () => {
    setSyncError(null);
    await signOut(auth);
  };

  const retrySync = useCallback(() => {
    setSyncError(null);
    setSyncRetryNonce((n) => n + 1);
  }, []);

  const clearSyncError = useCallback(() => {
    setSyncError(null);
  }, []);

  const uploadLocalToCloud = async () => {
    if (!user) return;
    const uid = user.uid;
    const sourceDb = preLoginLocalDbRef.current;
    const sourcePhotos = preLoginLocalPhotosRef.current;
    setSyncStatus('syncing');
    setSyncError(null);

    const vendorIdSet = new Set<string>();
    const vendorsToUpload = (sourceDb.vendors || []).map((v) => {
      const cleanId = sanitizeId(v.id, 'vnd');
      vendorIdSet.add(cleanId);
      return { ...v, id: cleanId };
    });

    for (const v of vendorsToUpload) {
      const p = `users/${uid}/vendors/${v.id}`;
      try {
        await setDoc(doc(firestoreDb, `users/${uid}/vendors`, v.id), buildVendorFirestorePayload(v, uid, true));
      } catch (err) {
        setSyncStatus('error');
        handleFirestoreError(err, OperationType.CREATE, p);
      }
    }

    const ritaseToUpload = (sourceDb.ritase || []).map((r) => ({
      ...r,
      id: sanitizeId(r.id, 'rit'),
      vendorId: sanitizeId(r.vendorId, 'vnd'),
    }));

    for (const r of ritaseToUpload) {
      const p = `users/${uid}/ritase/${r.id}`;
      try {
        await setDoc(doc(firestoreDb, `users/${uid}/ritase`, r.id), buildRitaseFirestorePayload(r, uid, true));
      } catch (err) {
        setSyncStatus('error');
        handleFirestoreError(err, OperationType.CREATE, p);
      }
    }

    const adjEntries = Object.entries(sourceDb.notaAdjustments || {});
    for (const [key, adj] of adjEntries) {
      const safeKey = sanitizeId(key, 'adj');
      const p = `users/${uid}/notaAdjustments/${safeKey}`;
      try {
        await setDoc(doc(firestoreDb, `users/${uid}/notaAdjustments`, safeKey), {
          id: safeKey,
          ownerId: uid,
          biayaKartuGto: clampStr(adj.biayaKartuGto ?? '0', 32, '0'),
          tarifClaimPerKg: clampStr(adj.tarifClaimPerKg ?? '0', 32, '0'),
          tarifClaimPerRitase: adj.tarifClaimPerRitase || {},
          serverCreatedAt: serverTimestamp(),
          serverUpdatedAt: serverTimestamp(),
        });
      } catch (err) {
        setSyncStatus('error');
        handleFirestoreError(err, OperationType.CREATE, p);
      }
    }

    // Upload local SJ photos after ritase docs exist
    for (const r of ritaseToUpload) {
      const photos = sourcePhotos[r.id] || [];
      for (const ph of photos) {
        const cleanPhId = sanitizeId(ph.id, 'sj');
        const p = `users/${uid}/ritasePhotos/${cleanPhId}`;
        try {
          await setDoc(doc(firestoreDb, `users/${uid}/ritasePhotos`, cleanPhId), {
            id: cleanPhId,
            ownerId: uid,
            ritaseId: r.id,
            dataUrl: ph.dataUrl,
            fileName: clampStr(ph.fileName, 180, 'surat-jalan.jpg'),
            ...(ph.caption ? { caption: clampStr(ph.caption, 200) } : {}),
            createdAt: clampStr(ph.createdAt, 32, getTodayIso()),
            serverCreatedAt: serverTimestamp(),
            serverUpdatedAt: serverTimestamp(),
          });
        } catch (err) {
          setSyncStatus('error');
          handleFirestoreError(err, OperationType.CREATE, p);
        }
      }
    }

    setCloudEmptyWithLocalData(false);
    setSyncStatus('synced');
  };

  const addVendor = (payload: Omit<Vendor, 'id' | 'createdAt'>) => {
    const newVendor: Vendor = {
      ...payload,
      name: clampStr(payload.name, 150, 'Vendor'),
      paymentInfo: clampStr(payload.paymentInfo, 300, '-'),
      contactPerson: payload.contactPerson ? clampStr(payload.contactPerson, 120) : '',
      notes: payload.notes ? clampStr(payload.notes, 500) : '',
      id: generateId('vnd'),
      createdAt: getTodayIso(),
    };

    if (user) {
      const uid = user.uid;
      const path = `users/${uid}/vendors/${newVendor.id}`;
      void setDoc(
        doc(firestoreDb, `users/${uid}/vendors`, newVendor.id),
        buildVendorFirestorePayload(newVendor, uid, true)
      ).catch((err) => handleFirestoreError(err, OperationType.CREATE, path));
      return newVendor;
    }

    setDb((prev) => ({
      ...prev,
      vendors: [newVendor, ...prev.vendors],
    }));
    return newVendor;
  };

  const updateVendor = (id: string, payload: Omit<Vendor, 'id' | 'createdAt'>) => {
    if (user) {
      const uid = user.uid;
      const path = `users/${uid}/vendors/${id}`;
      void updateDoc(doc(firestoreDb, `users/${uid}/vendors`, id), {
        name: clampStr(payload.name, 150, 'Vendor'),
        paymentInfo: clampStr(payload.paymentInfo, 300, '-'),
        contactPerson: clampStr(payload.contactPerson, 120, ''),
        notes: clampStr(payload.notes, 500, ''),
        serverUpdatedAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, path));
      return;
    }

    setDb((prev) => ({
      ...prev,
      vendors: prev.vendors.map((v) => (v.id === id ? { ...v, ...payload } : v)),
    }));
  };

  const deleteVendor = (id: string) => {
    if (user) {
      const uid = user.uid;
      const path = `users/${uid}/vendors/${id}`;
      void deleteDoc(doc(firestoreDb, `users/${uid}/vendors`, id)).catch((err) =>
        handleFirestoreError(err, OperationType.DELETE, path)
      );
      return;
    }

    setDb((prev) => ({
      ...prev,
      vendors: prev.vendors.filter((v) => v.id !== id),
    }));
  };

  const addRitase = (payload: Omit<Ritase, 'id' | 'createdAt' | 'updatedAt'>) => {
    const today = getTodayIso();
    const newRitase: Ritase = {
      ...payload,
      id: generateId('rit'),
      sjPhotoCount: nonNeg(payload.sjPhotoCount),
      paidAt: payload.vendorPaymentStatus === 'Lunas' ? today : undefined,
      createdAt: today,
      updatedAt: today,
    };

    if (user) {
      const uid = user.uid;
      const path = `users/${uid}/ritase/${newRitase.id}`;
      void setDoc(
        doc(firestoreDb, `users/${uid}/ritase`, newRitase.id),
        buildRitaseFirestorePayload(newRitase, uid, true)
      ).catch((err) => handleFirestoreError(err, OperationType.CREATE, path));
      return newRitase;
    }

    setDb((prev) => ({
      ...prev,
      ritase: [newRitase, ...prev.ritase],
    }));
    return newRitase;
  };

  const updateRitase = (id: string, payload: Omit<Ritase, 'id' | 'createdAt' | 'updatedAt'>) => {
    const today = getTodayIso();
    if (user) {
      const uid = user.uid;
      const existing = db.ritase.find((r) => r.id === id);
      const nextPaidAt =
        payload.vendorPaymentStatus === 'Lunas' ? existing?.paidAt || today : undefined;
      const path = `users/${uid}/ritase/${id}`;
      void updateDoc(doc(firestoreDb, `users/${uid}/ritase`, id), {
        tanggalMuat: clampStr(payload.tanggalMuat, 32, today),
        vendorId: sanitizeId(payload.vendorId, 'vnd'),
        nopol: clampStr(payload.nopol, 40, '-'),
        namaSopir: clampStr(payload.namaSopir, 120, '-'),
        jenisMuatan: clampStr(payload.jenisMuatan, 120, 'Barang Curah'),
        lokasiMuat: clampStr(payload.lokasiMuat, 150, '-'),
        lokasiBongkar: clampStr(payload.lokasiBongkar, 150, '-'),
        beratMuatKg: nonNeg(payload.beratMuatKg),
        beratBongkarKg: nonNeg(payload.beratBongkarKg),
        hargaPusatPerKg: nonNeg(payload.hargaPusatPerKg),
        hargaJualVendorPerKg: nonNeg(payload.hargaJualVendorPerKg),
        uangJalan: nonNeg(payload.uangJalan),
        sumberUangJalan: payload.sumberUangJalan === 'Pusat' ? 'Pusat' : 'Broker',
        ujPusatMode:
          payload.sumberUangJalan === 'Pusat' && payload.ujPusatMode === 'Di Hold Broker'
            ? 'Di Hold Broker'
            : 'Transfer ke Vendor',
        uangJalanHoldBroker: nonNeg(payload.uangJalanHoldBroker),
        biayaKartuGto: nonNeg(payload.biayaKartuGto),
        toleransiSusutPersen: nonNeg(
          payload.toleransiSusutPersen !== undefined ? payload.toleransiSusutPersen : 0.3
        ),
        hargaClaimSusutPerKg: nonNeg(payload.hargaClaimSusutPerKg),
        sjPhotoCount: nonNeg(payload.sjPhotoCount ?? existing?.sjPhotoCount ?? 0),
        docStatus: payload.docStatus,
        vendorPaymentStatus: payload.vendorPaymentStatus,
        pusatPaymentStatus: payload.pusatPaymentStatus,
        paidAt: nextPaidAt ? clampStr(nextPaidAt, 32) : deleteField(),
        updatedAt: today,
        serverUpdatedAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, path));
      return;
    }

    setDb((prev) => ({
      ...prev,
      ritase: prev.ritase.map((r) => {
        if (r.id !== id) return r;
        return {
          ...r,
          ...payload,
          paidAt: payload.vendorPaymentStatus === 'Lunas' ? r.paidAt || today : undefined,
          updatedAt: today,
        };
      }),
    }));
  };

  const updateRitaseTimbangan = (
    id: string,
    beratMuatKg: number,
    beratBongkarKg: number
  ) => {
    const today = getTodayIso();
    if (user) {
      const uid = user.uid;
      const path = `users/${uid}/ritase/${id}`;
      void updateDoc(doc(firestoreDb, `users/${uid}/ritase`, id), {
        beratMuatKg: nonNeg(beratMuatKg),
        beratBongkarKg: nonNeg(beratBongkarKg),
        updatedAt: today,
        serverUpdatedAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, path));
      return;
    }

    setDb((prev) => ({
      ...prev,
      ritase: prev.ritase.map((r) => {
        if (r.id !== id) return r;
        return {
          ...r,
          beratMuatKg: Math.max(0, Number(beratMuatKg) || 0),
          beratBongkarKg: Math.max(0, Number(beratBongkarKg) || 0),
          updatedAt: today,
        };
      }),
    }));
  };

  const deleteRitase = (id: string) => {
    if (user) {
      const uid = user.uid;
      const path = `users/${uid}/ritase/${id}`;
      void deleteDoc(doc(firestoreDb, `users/${uid}/ritase`, id)).catch((err) =>
        handleFirestoreError(err, OperationType.DELETE, path)
      );
      // Cleanup related photos best-effort
      void getDocs(
        query(
          collection(firestoreDb, `users/${uid}/ritasePhotos`),
          where('ownerId', '==', uid),
          where('ritaseId', '==', id)
        )
      )
        .then((snap) => Promise.all(snap.docs.map((d) => deleteDoc(d.ref))))
        .catch(() => {});
      return;
    }

    setDb((prev) => ({
      ...prev,
      ritase: prev.ritase.filter((r) => r.id !== id),
    }));
    setLocalPhotosMap((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const toggleDocStatus = (id: string) => {
    const today = getTodayIso();
    const target = db.ritase.find((r) => r.id === id);
    const nextDocStatus =
      target?.docStatus === 'SJ & Tiket Timbang Lengkap'
        ? 'SJ & Tiket Timbang Belum Balik'
        : 'SJ & Tiket Timbang Lengkap';

    if (user) {
      const uid = user.uid;
      const path = `users/${uid}/ritase/${id}`;
      void updateDoc(doc(firestoreDb, `users/${uid}/ritase`, id), {
        docStatus: nextDocStatus,
        updatedAt: today,
        serverUpdatedAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, path));
      return;
    }

    setDb((prev) => ({
      ...prev,
      ritase: prev.ritase.map((r) =>
        r.id === id ? { ...r, docStatus: nextDocStatus, updatedAt: today } : r
      ),
    }));
  };

  const markDocLengkap = (id: string) => {
    const today = getTodayIso();
    if (user) {
      const uid = user.uid;
      const path = `users/${uid}/ritase/${id}`;
      void updateDoc(doc(firestoreDb, `users/${uid}/ritase`, id), {
        docStatus: 'SJ & Tiket Timbang Lengkap',
        updatedAt: today,
        serverUpdatedAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, path));
      return;
    }

    setDb((prev) => ({
      ...prev,
      ritase: prev.ritase.map((r) =>
        r.id === id
          ? { ...r, docStatus: 'SJ & Tiket Timbang Lengkap', updatedAt: today }
          : r
      ),
    }));
  };

  const toggleVendorPaymentStatus = (id: string) => {
    const today = getTodayIso();
    const target = db.ritase.find((r) => r.id === id);
    const nextStatus = target?.vendorPaymentStatus === 'Lunas' ? 'Belum Lunas' : 'Lunas';

    if (user) {
      const uid = user.uid;
      const path = `users/${uid}/ritase/${id}`;
      void updateDoc(doc(firestoreDb, `users/${uid}/ritase`, id), {
        vendorPaymentStatus: nextStatus,
        paidAt: nextStatus === 'Lunas' ? today : deleteField(),
        updatedAt: today,
        serverUpdatedAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, path));
      return;
    }

    setDb((prev) => ({
      ...prev,
      ritase: prev.ritase.map((r) => {
        if (r.id !== id) return r;
        const nStatus = r.vendorPaymentStatus === 'Lunas' ? 'Belum Lunas' : 'Lunas';
        return {
          ...r,
          vendorPaymentStatus: nStatus,
          paidAt: nStatus === 'Lunas' ? today : undefined,
          updatedAt: today,
        };
      }),
    }));
  };

  const togglePusatPaymentStatus = (id: string) => {
    const today = getTodayIso();
    const target = db.ritase.find((r) => r.id === id);
    const nextStatus =
      target?.pusatPaymentStatus === 'Sudah Dibayar Pusat'
        ? 'Belum Dibayar Pusat'
        : 'Sudah Dibayar Pusat';

    if (user) {
      const uid = user.uid;
      const path = `users/${uid}/ritase/${id}`;
      void updateDoc(doc(firestoreDb, `users/${uid}/ritase`, id), {
        pusatPaymentStatus: nextStatus,
        updatedAt: today,
        serverUpdatedAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, path));
      return;
    }

    setDb((prev) => ({
      ...prev,
      ritase: prev.ritase.map((r) =>
        r.id === id ? { ...r, pusatPaymentStatus: nextStatus, updatedAt: today } : r
      ),
    }));
  };

  const markMultipleRitaseLunas = (ids: string[]) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const today = getTodayIso();

    if (user) {
      const uid = user.uid;
      const batch = writeBatch(firestoreDb);
      db.ritase.forEach((r) => {
        if (!idSet.has(r.id)) return;
        batch.update(doc(firestoreDb, `users/${uid}/ritase`, r.id), {
          vendorPaymentStatus: 'Lunas',
          paidAt: r.paidAt || today,
          updatedAt: today,
          serverUpdatedAt: serverTimestamp(),
        });
      });
      void batch.commit().catch((err) =>
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/ritase`)
      );
      return;
    }

    setDb((prev) => ({
      ...prev,
      ritase: prev.ritase.map((r) => {
        if (!idSet.has(r.id)) return r;
        return {
          ...r,
          vendorPaymentStatus: 'Lunas',
          paidAt: r.paidAt || today,
          updatedAt: today,
        };
      }),
    }));
  };

  const markMultiplePusatPaid = (ids: string[]) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const today = getTodayIso();

    if (user) {
      const uid = user.uid;
      const batch = writeBatch(firestoreDb);
      ids.forEach((id) => {
        batch.update(doc(firestoreDb, `users/${uid}/ritase`, id), {
          pusatPaymentStatus: 'Sudah Dibayar Pusat',
          updatedAt: today,
          serverUpdatedAt: serverTimestamp(),
        });
      });
      void batch.commit().catch((err) =>
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/ritase`)
      );
      return;
    }

    setDb((prev) => ({
      ...prev,
      ritase: prev.ritase.map((r) =>
        idSet.has(r.id)
          ? { ...r, pusatPaymentStatus: 'Sudah Dibayar Pusat', updatedAt: today }
          : r
      ),
    }));
  };

  const updateNotaAdjustment = (key: string, adj: NotaAdjustment) => {
    if (user) {
      const uid = user.uid;
      const safeKey = sanitizeId(key, 'adj');
      const path = `users/${uid}/notaAdjustments/${safeKey}`;
      const ref = doc(firestoreDb, `users/${uid}/notaAdjustments`, safeKey);
      const cleanFields = {
        biayaKartuGto: clampStr(adj.biayaKartuGto ?? '0', 32, '0'),
        tarifClaimPerKg: clampStr(adj.tarifClaimPerKg ?? '0', 32, '0'),
        tarifClaimPerRitase: adj.tarifClaimPerRitase || {},
      };
      void getDoc(ref)
        .then((snap) => {
          if (snap.exists()) {
            return updateDoc(ref, { ...cleanFields, serverUpdatedAt: serverTimestamp() });
          }
          return setDoc(ref, {
            id: safeKey,
            ownerId: uid,
            ...cleanFields,
            serverCreatedAt: serverTimestamp(),
            serverUpdatedAt: serverTimestamp(),
          });
        })
        .catch((err) => handleFirestoreError(err, OperationType.WRITE, path));
      return;
    }

    setDb((prev) => ({
      ...prev,
      notaAdjustments: {
        ...(prev.notaAdjustments || {}),
        [key]: adj,
      },
    }));
  };

  const updateAppSettings = useCallback(
    (patch: Partial<AppSettings>) => {
      const merged = { ...appSettingsRef.current, ...patch };
      appSettingsRef.current = merged;
      setAppSettings(merged);
      if (user) {
        const uid = user.uid;
        const path = `users/${uid}/settings/${SETTINGS_DOC_ID}`;
        const ref = doc(firestoreDb, `users/${uid}/settings`, SETTINGS_DOC_ID);
        const cleanFields = {
          companyName: clampStr(merged.companyName, 150, ''),
          defaultClientName: clampStr(merged.defaultClientName, 150, ''),
          preferredPrinter: clampStr(merged.preferredPrinter, 200, ''),
        };
        void getDoc(ref)
          .then((snap) => {
            if (snap.exists()) {
              return updateDoc(ref, { ...cleanFields, serverUpdatedAt: serverTimestamp() });
            }
            return setDoc(ref, {
              id: SETTINGS_DOC_ID,
              ownerId: uid,
              ...cleanFields,
              serverCreatedAt: serverTimestamp(),
              serverUpdatedAt: serverTimestamp(),
            });
          })
          .catch((err) => {
            setSyncStatus('error');
            setSyncError(describeFirestoreError(err));
            handleFirestoreError(err, OperationType.WRITE, path);
          });
      }
    },
    [user]
  );

  // Foto Surat Jalan CRUD
  const loadPhotosForRitase = useCallback(
    async (ritaseId: string): Promise<RitasePhoto[]> => {
      if (!user) {
        return localPhotosMap[ritaseId] || [];
      }
      const uid = user.uid;
      const path = `users/${uid}/ritasePhotos`;
      try {
        const snap = await getDocs(
          query(
            collection(firestoreDb, path),
            where('ownerId', '==', uid),
            where('ritaseId', '==', ritaseId)
          )
        );
        return snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: String(data.id || d.id),
              ritaseId: String(data.ritaseId || ritaseId),
              dataUrl: String(data.dataUrl || ''),
              fileName: String(data.fileName || 'surat-jalan.jpg'),
              caption: data.caption ? String(data.caption) : undefined,
              createdAt: String(data.createdAt || getTodayIso()),
            };
          })
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, path);
      }
    },
    [user, localPhotosMap]
  );

  const addRitasePhotos = useCallback(
    async (ritaseId: string, files: File[], caption?: string): Promise<RitasePhoto[]> => {
      const today = getTodayIso();
      const compressed = await Promise.all(files.map((f) => compressSuratJalanImage(f)));
      const newItems: RitasePhoto[] = compressed.map((item) => ({
        id: generateId('sj'),
        ritaseId,
        dataUrl: item.dataUrl,
        fileName: item.fileName,
        caption: caption ? clampStr(caption, 200) : undefined,
        createdAt: today,
      }));

      if (user) {
        const uid = user.uid;
        for (const photo of newItems) {
          const p = `users/${uid}/ritasePhotos/${photo.id}`;
          try {
            await setDoc(doc(firestoreDb, `users/${uid}/ritasePhotos`, photo.id), {
              id: photo.id,
              ownerId: uid,
              ritaseId: photo.ritaseId,
              dataUrl: photo.dataUrl,
              fileName: clampStr(photo.fileName, 180, 'surat-jalan.jpg'),
              ...(photo.caption ? { caption: photo.caption } : {}),
              createdAt: photo.createdAt,
              serverCreatedAt: serverTimestamp(),
              serverUpdatedAt: serverTimestamp(),
            });
          } catch (err) {
            handleFirestoreError(err, OperationType.CREATE, p);
          }
        }

        const existingRit = db.ritase.find((r) => r.id === ritaseId);
        const nextCount = (existingRit?.sjPhotoCount || 0) + newItems.length;
        const ritPath = `users/${uid}/ritase/${ritaseId}`;
        try {
          await updateDoc(doc(firestoreDb, `users/${uid}/ritase`, ritaseId), {
            sjPhotoCount: nextCount,
            updatedAt: today,
            serverUpdatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, ritPath);
        }

        return newItems;
      }

      setLocalPhotosMap((prev) => {
        const existingList = prev[ritaseId] || [];
        const updatedList = [...newItems, ...existingList];
        setDb((prevDb) => ({
          ...prevDb,
          ritase: prevDb.ritase.map((r) =>
            r.id === ritaseId ? { ...r, sjPhotoCount: updatedList.length, updatedAt: today } : r
          ),
        }));
        return {
          ...prev,
          [ritaseId]: updatedList,
        };
      });

      return newItems;
    },
    [user, db.ritase]
  );

  const deleteRitasePhoto = useCallback(
    async (ritaseId: string, photoId: string) => {
      const today = getTodayIso();
      if (user) {
        const uid = user.uid;
        const p = `users/${uid}/ritasePhotos/${photoId}`;
        try {
          await deleteDoc(doc(firestoreDb, `users/${uid}/ritasePhotos`, photoId));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, p);
        }

        const existingRit = db.ritase.find((r) => r.id === ritaseId);
        const nextCount = Math.max(0, (existingRit?.sjPhotoCount || 1) - 1);
        const ritPath = `users/${uid}/ritase/${ritaseId}`;
        try {
          await updateDoc(doc(firestoreDb, `users/${uid}/ritase`, ritaseId), {
            sjPhotoCount: nextCount,
            updatedAt: today,
            serverUpdatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, ritPath);
        }
        return;
      }

      setLocalPhotosMap((prev) => {
        const nextList = (prev[ritaseId] || []).filter((p) => p.id !== photoId);
        setDb((prevDb) => ({
          ...prevDb,
          ritase: prevDb.ritase.map((r) =>
            r.id === ritaseId ? { ...r, sjPhotoCount: nextList.length, updatedAt: today } : r
          ),
        }));
        return {
          ...prev,
          [ritaseId]: nextList,
        };
      });
    },
    [user, db.ritase]
  );

  const restoreDatabase = (nextDb: BrokerDatabase) => {
    const normalizedVendors = (nextDb.vendors || []).map((v) => ({
      ...v,
      id: sanitizeId(v.id, 'vnd'),
    }));
    const normalizedRitase = (nextDb.ritase || []).map((item) =>
      migrateLegacyRitase(item as unknown as Record<string, unknown>)
    );
    const normalizedAdj = nextDb.notaAdjustments || {};

    if (user) {
      const uid = user.uid;
      void (async () => {
        setSyncStatus('syncing');
        try {
          // Hapus data cloud sebelumnya lalu tulis data restore
          for (const colName of ['ritasePhotos', 'ritase', 'vendors', 'notaAdjustments']) {
            const snap = await getDocs(
              query(collection(firestoreDb, `users/${uid}/${colName}`), where('ownerId', '==', uid))
            );
            for (const d of snap.docs) {
              await deleteDoc(d.ref);
            }
          }
          for (const v of normalizedVendors) {
            await setDoc(
              doc(firestoreDb, `users/${uid}/vendors`, v.id),
              buildVendorFirestorePayload(v, uid, true)
            );
          }
          for (const r of normalizedRitase) {
            await setDoc(
              doc(firestoreDb, `users/${uid}/ritase`, r.id),
              buildRitaseFirestorePayload(r, uid, true)
            );
          }
          for (const [key, adj] of Object.entries(normalizedAdj)) {
            const safeKey = sanitizeId(key, 'adj');
            await setDoc(doc(firestoreDb, `users/${uid}/notaAdjustments`, safeKey), {
              id: safeKey,
              ownerId: uid,
              biayaKartuGto: clampStr(adj.biayaKartuGto ?? '0', 32, '0'),
              tarifClaimPerKg: clampStr(adj.tarifClaimPerKg ?? '0', 32, '0'),
              tarifClaimPerRitase: adj.tarifClaimPerRitase || {},
              serverCreatedAt: serverTimestamp(),
              serverUpdatedAt: serverTimestamp(),
            });
          }
          setSyncStatus('synced');
        } catch (err) {
          setSyncStatus('error');
          handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
        }
      })();
      return;
    }

    setDb({
      vendors: normalizedVendors,
      ritase: normalizedRitase,
      notaAdjustments: normalizedAdj,
    });
  };

  const clearAllData = () => {
    if (user) {
      const uid = user.uid;
      void (async () => {
        setSyncStatus('syncing');
        try {
          for (const colName of ['ritasePhotos', 'ritase', 'vendors', 'notaAdjustments']) {
            const snap = await getDocs(
              query(collection(firestoreDb, `users/${uid}/${colName}`), where('ownerId', '==', uid))
            );
            for (const d of snap.docs) {
              await deleteDoc(d.ref);
            }
          }
          setSyncStatus('synced');
        } catch (err) {
          setSyncStatus('error');
          handleFirestoreError(err, OperationType.DELETE, `users/${uid}`);
        }
      })();
      return;
    }

    setDb({
      vendors: [],
      ritase: [],
      notaAdjustments: {},
    });
    setLocalPhotosMap({});
  };

  const resetSampleData = () => {
    restoreDatabase(SEED_BROKER_DATA);
  };

  return {
    db,
    appSettings,
    user,
    authLoading,
    syncStatus,
    syncError,
    cloudEmptyWithLocalData,
    signInWithGoogle,
    signOutGoogle,
    retrySync,
    clearSyncError,
    uploadLocalToCloud,
    updateAppSettings,
    loadPhotosForRitase,
    addRitasePhotos,
    deleteRitasePhoto,
    addVendor,
    updateVendor,
    deleteVendor,
    addRitase,
    updateRitase,
    updateRitaseTimbangan,
    deleteRitase,
    toggleDocStatus,
    markDocLengkap,
    toggleVendorPaymentStatus,
    togglePusatPaymentStatus,
    markMultipleRitaseLunas,
    markMultiplePusatPaid,
    updateNotaAdjustment,
    restoreDatabase,
    clearAllData,
    resetSampleData,
  };
}
