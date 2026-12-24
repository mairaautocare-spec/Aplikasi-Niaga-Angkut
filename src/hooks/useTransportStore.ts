import { useCallback, useEffect, useState } from 'react';
import { SEED_BROKER_DATA } from '../data/seedData';
import {
  AppSettings,
  BrokerDatabase,
  Client,
  NotaAdjustment,
  NotaArchiveRecord,
  Ritase,
  RitasePhoto,
  SjPhotoCategory,
  Vendor,
} from '../types/transport';
import { generateId, getTodayIso } from '../utils/formatters';
import { compressSuratJalanImage } from '../utils/imageCompress';

const STORAGE_KEY = 'niagaangkut_broker_db_v2';
const PHOTOS_STORAGE_KEY = 'smarttransportir_sj_photos_v1';
const SETTINGS_STORAGE_KEY = 'smarttransportir_settings_v1';

export interface MergeRestoreSummary {
  addedVendors: number;
  updatedVendors: number;
  addedClients: number;
  addedRitase: number;
  updatedRitase: number;
  addedArchives: number;
  addedPhotos: number;
}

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

function normalizeTextKey(val: unknown): string {
  return String(val ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function normalizeNopolKey(val: unknown): string {
  return String(val ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function buildPhotoSignature(photo: RitasePhoto): string {
  const url = String(photo.dataUrl || '');
  return `${photo.category || ''}:${url.length}:${url.slice(0, 64)}:${url.slice(-32)}`;
}

function normalizePhotoCategory(raw: unknown): SjPhotoCategory | undefined {
  if (raw === 'muat' || raw === 'bongkar') return raw;
  return undefined;
}

function countPhotosByCategory(list: RitasePhoto[] | undefined) {
  const items = list || [];
  let muat = 0;
  let bongkar = 0;
  for (const p of items) {
    if (p.category === 'muat') muat += 1;
    else if (p.category === 'bongkar') bongkar += 1;
  }
  return { total: items.length, muat, bongkar };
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
    clientId: raw.clientId ? sanitizeId(raw.clientId, 'cln') : undefined,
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
    sjMuatPhotoCount: nonNeg(raw.sjMuatPhotoCount),
    sjBongkarPhotoCount: nonNeg(raw.sjBongkarPhotoCount),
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
        clients: Array.isArray(parsed.clients) ? parsed.clients : [],
        ritase: parsed.ritase.map((item) =>
          migrateLegacyRitase(item as unknown as Record<string, unknown>)
        ),
        notaAdjustments: parsed.notaAdjustments || {},
        notaArchives: Array.isArray(parsed.notaArchives) ? parsed.notaArchives : [],
      };
    }
    return { ...SEED_BROKER_DATA, clients: [], notaArchives: [] };
  } catch {
    return { ...SEED_BROKER_DATA, clients: [], notaArchives: [] };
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
    if (!raw) {
      return {
        companyName: 'Smart Transportir',
        defaultClientName: '',
        defaultClientPaymentInfo: '',
        themeMode: 'light',
        themeAccent: 'teal',
        themeBg: 'alabaster',
      };
    }
    const parsed = JSON.parse(raw) as AppSettings;
    return {
      companyName: parsed.companyName ?? 'Smart Transportir',
      defaultClientName: parsed.defaultClientName ?? '',
      defaultClientPaymentInfo: parsed.defaultClientPaymentInfo ?? '',
      preferredPrinter: parsed.preferredPrinter ?? '',
      lastBackupAt: parsed.lastBackupAt,
      lastDataChangedAt: parsed.lastDataChangedAt,
      themeMode: parsed.themeMode === 'dark' ? 'dark' : 'light',
      themeAccent: parsed.themeAccent ?? 'teal',
      themeBg: parsed.themeBg ?? 'alabaster',
    };
  } catch {
    return {
      companyName: 'Smart Transportir',
      defaultClientName: '',
      defaultClientPaymentInfo: '',
      themeMode: 'light',
      themeAccent: 'teal',
      themeBg: 'alabaster',
    };
  }
}

function buildRitaseFingerprint(r: Ritase, vendorNameLookup: Map<string, string>): string {
  const vendorLabel = vendorNameLookup.get(r.vendorId) || r.vendorId;
  return [
    r.tanggalMuat,
    normalizeTextKey(vendorLabel),
    normalizeNopolKey(r.nopol),
    normalizeTextKey(r.namaSopir),
    normalizeTextKey(r.jenisMuatan),
    normalizeTextKey(r.lokasiMuat),
    normalizeTextKey(r.lokasiBongkar),
    Number(r.beratMuatKg) || 0,
    Number(r.beratBongkarKg) || 0,
    Number(r.hargaPusatPerKg) || 0,
    Number(r.hargaJualVendorPerKg) || 0,
    Number(r.uangJalan) || 0,
  ].join('|');
}

export function useTransportStore() {
  const [db, setDb] = useState<BrokerDatabase>(() => loadLocalDatabase());
  const [localPhotosMap, setLocalPhotosMap] = useState<Record<string, RitasePhoto[]>>(() =>
    loadLocalPhotos()
  );
  const [appSettings, setAppSettings] = useState<AppSettings>(() => loadLocalSettings());

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    } catch {
      // Ignore storage quota issues safely
    }
  }, [db]);

  useEffect(() => {
    try {
      localStorage.setItem(PHOTOS_STORAGE_KEY, JSON.stringify(localPhotosMap));
    } catch {
      // Ignore storage quota issues safely
    }
  }, [localPhotosMap]);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(appSettings));
    } catch {
      // Ignore storage quota issues safely
    }
  }, [appSettings]);

  const touchDataChanged = useCallback(() => {
    setAppSettings((prev) => ({ ...prev, lastDataChangedAt: new Date().toISOString() }));
  }, []);

  const markBackupCompleted = useCallback(() => {
    setAppSettings((prev) => ({ ...prev, lastBackupAt: new Date().toISOString() }));
  }, []);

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

    setDb((prev) => ({
      ...prev,
      vendors: [newVendor, ...prev.vendors],
    }));
    touchDataChanged();
    return newVendor;
  };

  const updateVendor = (id: string, payload: Omit<Vendor, 'id' | 'createdAt'>) => {
    setDb((prev) => ({
      ...prev,
      vendors: prev.vendors.map((v) => (v.id === id ? { ...v, ...payload } : v)),
    }));
    touchDataChanged();
  };

  const deleteVendor = (id: string) => {
    setDb((prev) => ({
      ...prev,
      vendors: prev.vendors.filter((v) => v.id !== id),
    }));
    touchDataChanged();
  };

  const addClient = (payload: Omit<Client, 'id' | 'createdAt'>) => {
    const newClient: Client = {
      id: generateId('cln'),
      name: clampStr(payload.name, 150, 'Klien'),
      paymentInfo: payload.paymentInfo ? clampStr(payload.paymentInfo, 300) : '',
      contactPerson: payload.contactPerson ? clampStr(payload.contactPerson, 120) : '',
      notes: payload.notes ? clampStr(payload.notes, 500) : '',
      createdAt: getTodayIso(),
    };

    setDb((prev) => ({
      ...prev,
      clients: [newClient, ...(prev.clients || [])],
    }));
    touchDataChanged();
    return newClient;
  };

  const updateClient = (id: string, payload: Omit<Client, 'id' | 'createdAt'>) => {
    setDb((prev) => ({
      ...prev,
      clients: (prev.clients || []).map((c) =>
        c.id === id
          ? {
              ...c,
              name: clampStr(payload.name, 150, 'Klien'),
              paymentInfo: payload.paymentInfo ? clampStr(payload.paymentInfo, 300) : '',
              contactPerson: payload.contactPerson ? clampStr(payload.contactPerson, 120) : '',
              notes: payload.notes ? clampStr(payload.notes, 500) : '',
            }
          : c
      ),
    }));
    touchDataChanged();
  };

  const deleteClient = (id: string) => {
    setDb((prev) => ({
      ...prev,
      clients: (prev.clients || []).filter((c) => c.id !== id),
    }));
    touchDataChanged();
  };

  const addNotaArchive = (
    payload: Omit<NotaArchiveRecord, 'id' | 'createdAt'>
  ): NotaArchiveRecord => {
    const record: NotaArchiveRecord = {
      ...payload,
      id: generateId('arc'),
      createdAt: new Date().toISOString(),
    };
    setDb((prev) => ({
      ...prev,
      notaArchives: [record, ...(prev.notaArchives || [])],
    }));
    touchDataChanged();
    return record;
  };

  const deleteNotaArchive = (id: string) => {
    setDb((prev) => ({
      ...prev,
      notaArchives: (prev.notaArchives || []).filter((a) => a.id !== id),
    }));
    touchDataChanged();
  };

  const addRitase = (payload: Omit<Ritase, 'id' | 'createdAt' | 'updatedAt'>) => {
    const today = getTodayIso();
    const newRitase: Ritase = {
      ...payload,
      id: generateId('rit'),
      sjPhotoCount: nonNeg(payload.sjPhotoCount),
      sjMuatPhotoCount: nonNeg(payload.sjMuatPhotoCount),
      sjBongkarPhotoCount: nonNeg(payload.sjBongkarPhotoCount),
      paidAt: payload.vendorPaymentStatus === 'Lunas' ? today : undefined,
      createdAt: today,
      updatedAt: today,
    };

    setDb((prev) => ({
      ...prev,
      ritase: [newRitase, ...prev.ritase],
    }));
    touchDataChanged();
    return newRitase;
  };

  const updateRitase = (id: string, payload: Omit<Ritase, 'id' | 'createdAt' | 'updatedAt'>) => {
    const today = getTodayIso();
    setDb((prev) => ({
      ...prev,
      ritase: prev.ritase.map((r) => {
        if (r.id !== id) return r;
        return {
          ...r,
          ...payload,
          sjPhotoCount:
            payload.sjPhotoCount !== undefined ? nonNeg(payload.sjPhotoCount) : r.sjPhotoCount,
          sjMuatPhotoCount:
            payload.sjMuatPhotoCount !== undefined
              ? nonNeg(payload.sjMuatPhotoCount)
              : r.sjMuatPhotoCount,
          sjBongkarPhotoCount:
            payload.sjBongkarPhotoCount !== undefined
              ? nonNeg(payload.sjBongkarPhotoCount)
              : r.sjBongkarPhotoCount,
          paidAt: payload.vendorPaymentStatus === 'Lunas' ? r.paidAt || today : undefined,
          updatedAt: today,
        };
      }),
    }));
    touchDataChanged();
  };

  const updateRitaseTimbangan = (
    id: string,
    beratMuatKg: number,
    beratBongkarKg: number
  ) => {
    const today = getTodayIso();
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
    setDb((prev) => ({
      ...prev,
      ritase: prev.ritase.map((r) => {
        if (r.id !== id) return r;
        const nextDocStatus =
          r.docStatus === 'SJ & Tiket Timbang Lengkap'
            ? 'SJ & Tiket Timbang Belum Balik'
            : 'SJ & Tiket Timbang Lengkap';
        return { ...r, docStatus: nextDocStatus, updatedAt: today };
      }),
    }));
  };

  const markDocLengkap = (id: string) => {
    const today = getTodayIso();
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
    setDb((prev) => ({
      ...prev,
      ritase: prev.ritase.map((r) => {
        if (r.id !== id) return r;
        const nextStatus =
          r.pusatPaymentStatus === 'Sudah Dibayar Pusat'
            ? 'Belum Dibayar Pusat'
            : 'Sudah Dibayar Pusat';
        return { ...r, pusatPaymentStatus: nextStatus, updatedAt: today };
      }),
    }));
  };

  const markMultipleRitaseLunas = (ids: string[]) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const today = getTodayIso();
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
    setDb((prev) => ({
      ...prev,
      notaAdjustments: {
        ...(prev.notaAdjustments || {}),
        [key]: adj,
      },
    }));
    touchDataChanged();
  };

  const updateAppSettings = useCallback((patch: Partial<AppSettings>) => {
    setAppSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  // Foto Surat Jalan CRUD (lokal di perangkat & ikut dalam Backup JSON)
  const loadPhotosForRitase = useCallback(
    async (ritaseId: string): Promise<RitasePhoto[]> => {
      return localPhotosMap[ritaseId] || [];
    },
    [localPhotosMap]
  );

  const addRitasePhotos = useCallback(
    async (
      ritaseId: string,
      files: File[],
      category: SjPhotoCategory = 'muat',
      caption?: string
    ): Promise<RitasePhoto[]> => {
      const today = getTodayIso();
      const compressed = await Promise.all(files.map((f) => compressSuratJalanImage(f)));
      const newItems: RitasePhoto[] = compressed.map((item) => ({
        id: generateId('sj'),
        ritaseId,
        category,
        dataUrl: item.dataUrl,
        fileName: item.fileName,
        caption: caption ? clampStr(caption, 200) : undefined,
        createdAt: today,
      }));

      setLocalPhotosMap((prev) => {
        const existingList = prev[ritaseId] || [];
        const updatedList = [...newItems, ...existingList];
        const counts = countPhotosByCategory(updatedList);
        setDb((prevDb) => ({
          ...prevDb,
          ritase: prevDb.ritase.map((r) =>
            r.id === ritaseId
              ? {
                  ...r,
                  sjPhotoCount: counts.total,
                  sjMuatPhotoCount: counts.muat,
                  sjBongkarPhotoCount: counts.bongkar,
                  updatedAt: today,
                }
              : r
          ),
        }));
        return {
          ...prev,
          [ritaseId]: updatedList,
        };
      });

      return newItems;
    },
    []
  );

  const deleteRitasePhoto = useCallback(async (ritaseId: string, photoId: string) => {
    const today = getTodayIso();
    setLocalPhotosMap((prev) => {
      const nextList = (prev[ritaseId] || []).filter((p) => p.id !== photoId);
      const counts = countPhotosByCategory(nextList);
      setDb((prevDb) => ({
        ...prevDb,
        ritase: prevDb.ritase.map((r) =>
          r.id === ritaseId
            ? {
                ...r,
                sjPhotoCount: counts.total,
                sjMuatPhotoCount: counts.muat,
                sjBongkarPhotoCount: counts.bongkar,
                updatedAt: today,
              }
            : r
        ),
      }));
      if (nextList.length === 0) {
        const copy = { ...prev };
        delete copy[ritaseId];
        return copy;
      }
      return {
        ...prev,
        [ritaseId]: nextList,
      };
    });
  }, []);

  /**
   * Gabungkan backup (semua atau per rentang tanggal) ke database saat ini
   * dengan deduplikasi ID + fingerprint ritase/vendor/foto agar tidak pernah double.
   */
  const mergeDatabase = (
    incomingDb: BrokerDatabase,
    incomingPhotos?: Record<string, RitasePhoto[]>
  ): MergeRestoreSummary => {
    const normalizedVendors: Vendor[] = (incomingDb.vendors || []).map((v) => ({
      id: sanitizeId(v.id, 'vnd'),
      name: clampStr(v.name, 150, 'Vendor'),
      paymentInfo: clampStr(v.paymentInfo, 300, '-'),
      contactPerson: v.contactPerson ? clampStr(v.contactPerson, 120) : '',
      notes: v.notes ? clampStr(v.notes, 500) : '',
      createdAt: clampStr(v.createdAt, 32, getTodayIso()),
    }));

    const normalizedRitase: Ritase[] = (incomingDb.ritase || []).map((item) =>
      migrateLegacyRitase(item as unknown as Record<string, unknown>)
    );

    // 1. Deduplicate Vendors
    const nextVendors = [...db.vendors];
    const vendorIdxById = new Map<string, number>();
    const vendorIdxByName = new Map<string, number>();
    nextVendors.forEach((v, idx) => {
      vendorIdxById.set(v.id, idx);
      const nk = normalizeTextKey(v.name);
      if (nk) vendorIdxByName.set(nk, idx);
    });

    const vendorIdRemap = new Map<string, string>();
    let addedVendors = 0;
    let updatedVendors = 0;

    for (const v of normalizedVendors) {
      const nameKey = normalizeTextKey(v.name);
      let existingIdx = vendorIdxById.get(v.id);
      if (existingIdx === undefined && nameKey) {
        existingIdx = vendorIdxByName.get(nameKey);
      }

      if (existingIdx !== undefined) {
        const current = nextVendors[existingIdx];
        vendorIdRemap.set(v.id, current.id);
        const mergedVendor: Vendor = {
          ...current,
          name: v.name || current.name,
          paymentInfo:
            v.paymentInfo && v.paymentInfo !== '-' ? v.paymentInfo : current.paymentInfo,
          contactPerson: v.contactPerson || current.contactPerson,
          notes: v.notes || current.notes,
        };
        if (
          mergedVendor.name !== current.name ||
          mergedVendor.paymentInfo !== current.paymentInfo ||
          mergedVendor.contactPerson !== current.contactPerson ||
          mergedVendor.notes !== current.notes
        ) {
          nextVendors[existingIdx] = mergedVendor;
          updatedVendors += 1;
        }
      } else {
        const newIdx = nextVendors.length;
        nextVendors.push(v);
        vendorIdxById.set(v.id, newIdx);
        if (nameKey) vendorIdxByName.set(nameKey, newIdx);
        vendorIdRemap.set(v.id, v.id);
        addedVendors += 1;
      }
    }

    // 1b. Deduplicate Clients
    const normalizedClients: Client[] = (incomingDb.clients || []).map((c) => ({
      id: sanitizeId(c.id, 'cln'),
      name: clampStr(c.name, 150, 'Klien'),
      paymentInfo: c.paymentInfo ? clampStr(c.paymentInfo, 300) : '',
      contactPerson: c.contactPerson ? clampStr(c.contactPerson, 120) : '',
      notes: c.notes ? clampStr(c.notes, 500) : '',
      createdAt: clampStr(c.createdAt, 32, getTodayIso()),
    }));
    const nextClients = [...(db.clients || [])];
    const clientIdxById = new Map<string, number>();
    const clientIdxByName = new Map<string, number>();
    nextClients.forEach((c, idx) => {
      clientIdxById.set(c.id, idx);
      const nk = normalizeTextKey(c.name);
      if (nk) clientIdxByName.set(nk, idx);
    });
    const clientIdRemap = new Map<string, string>();
    let addedClients = 0;

    for (const c of normalizedClients) {
      const nk = normalizeTextKey(c.name);
      let existingIdx = clientIdxById.get(c.id);
      if (existingIdx === undefined && nk) existingIdx = clientIdxByName.get(nk);
      if (existingIdx !== undefined) {
        const current = nextClients[existingIdx];
        clientIdRemap.set(c.id, current.id);
        nextClients[existingIdx] = {
          ...current,
          paymentInfo: c.paymentInfo || current.paymentInfo,
          contactPerson: c.contactPerson || current.contactPerson,
          notes: c.notes || current.notes,
        };
      } else {
        const idx = nextClients.length;
        nextClients.push(c);
        clientIdxById.set(c.id, idx);
        if (nk) clientIdxByName.set(nk, idx);
        clientIdRemap.set(c.id, c.id);
        addedClients += 1;
      }
    }

    // Build vendor name lookup across merged vendors & incoming vendors
    const finalVendorNameMap = new Map<string, string>();
    nextVendors.forEach((v) => finalVendorNameMap.set(v.id, v.name));
    normalizedVendors.forEach((v) => {
      if (!finalVendorNameMap.has(v.id)) finalVendorNameMap.set(v.id, v.name);
    });

    // 2. Deduplicate Ritase by ID and natural trip fingerprint
    const nextRitase = [...db.ritase];
    const ritaseIdxById = new Map<string, number>();
    const ritaseIdxByFingerprint = new Map<string, number>();
    nextRitase.forEach((r, idx) => {
      ritaseIdxById.set(r.id, idx);
      ritaseIdxByFingerprint.set(buildRitaseFingerprint(r, finalVendorNameMap), idx);
    });

    const ritaseIdRemap = new Map<string, string>();
    let addedRitase = 0;
    let updatedRitase = 0;

    for (const r of normalizedRitase) {
      const mappedVendorId = vendorIdRemap.get(r.vendorId) || r.vendorId;
      const mappedClientId = r.clientId ? clientIdRemap.get(r.clientId) || r.clientId : undefined;
      const candidate: Ritase = {
        ...r,
        vendorId: mappedVendorId,
        clientId: mappedClientId,
      };
      const fp = buildRitaseFingerprint(candidate, finalVendorNameMap);

      let existingIdx = ritaseIdxById.get(candidate.id);
      if (existingIdx === undefined) {
        existingIdx = ritaseIdxByFingerprint.get(fp);
      }

      if (existingIdx !== undefined) {
        const existing = nextRitase[existingIdx];
        ritaseIdRemap.set(r.id, existing.id);
        nextRitase[existingIdx] = {
          ...candidate,
          id: existing.id,
          createdAt: existing.createdAt || candidate.createdAt,
          sjPhotoCount: Math.max(existing.sjPhotoCount || 0, candidate.sjPhotoCount || 0),
          sjMuatPhotoCount: Math.max(
            existing.sjMuatPhotoCount || 0,
            candidate.sjMuatPhotoCount || 0
          ),
          sjBongkarPhotoCount: Math.max(
            existing.sjBongkarPhotoCount || 0,
            candidate.sjBongkarPhotoCount || 0
          ),
        };
        updatedRitase += 1;
      } else {
        const newIdx = nextRitase.length;
        nextRitase.push(candidate);
        ritaseIdxById.set(candidate.id, newIdx);
        ritaseIdxByFingerprint.set(fp, newIdx);
        ritaseIdRemap.set(r.id, candidate.id);
        addedRitase += 1;
      }
    }

    nextRitase.sort((a, b) => b.tanggalMuat.localeCompare(a.tanggalMuat));

    // 3. Merge Nota Adjustments
    const nextAdj: Record<string, NotaAdjustment> = {
      ...(db.notaAdjustments || {}),
    };
    for (const [k, adj] of Object.entries(incomingDb.notaAdjustments || {})) {
      const mappedKey = vendorIdRemap.get(k) || k;
      const prevAdj = nextAdj[mappedKey];
      nextAdj[mappedKey] = {
        biayaKartuGto: adj.biayaKartuGto ?? prevAdj?.biayaKartuGto ?? '0',
        tarifClaimPerKg: adj.tarifClaimPerKg ?? prevAdj?.tarifClaimPerKg ?? '0',
        tarifClaimPerRitase: {
          ...(prevAdj?.tarifClaimPerRitase || {}),
          ...(adj.tarifClaimPerRitase || {}),
        },
      };
    }

    // 4. Merge Foto Surat Jalan (Anti-Double)
    let addedPhotos = 0;
    const nextPhotosMap: Record<string, RitasePhoto[]> = { ...localPhotosMap };
    if (incomingPhotos && typeof incomingPhotos === 'object') {
      for (const [rawRitId, photoList] of Object.entries(incomingPhotos)) {
        if (!Array.isArray(photoList) || photoList.length === 0) continue;
        const targetRitId = ritaseIdRemap.get(rawRitId) || rawRitId;
        const existingList = [...(nextPhotosMap[targetRitId] || [])];
        const existingIds = new Set(existingList.map((p) => p.id));
        const existingSigs = new Set(existingList.map((p) => buildPhotoSignature(p)));

        for (const rawPhoto of photoList) {
          if (!rawPhoto || typeof rawPhoto.dataUrl !== 'string' || !rawPhoto.dataUrl) continue;
          const cleanPhoto: RitasePhoto = {
            id: sanitizeId(rawPhoto.id, 'sj'),
            ritaseId: targetRitId,
            category: normalizePhotoCategory(rawPhoto.category),
            dataUrl: rawPhoto.dataUrl,
            fileName: clampStr(rawPhoto.fileName, 180, 'surat-jalan.jpg'),
            caption: rawPhoto.caption ? clampStr(rawPhoto.caption, 200) : undefined,
            createdAt: clampStr(rawPhoto.createdAt, 32, getTodayIso()),
          };
          const sig = buildPhotoSignature(cleanPhoto);
          if (existingIds.has(cleanPhoto.id) || existingSigs.has(sig)) {
            continue;
          }
          existingIds.add(cleanPhoto.id);
          existingSigs.add(sig);
          existingList.push(cleanPhoto);
          addedPhotos += 1;
        }

        if (existingList.length > 0) {
          nextPhotosMap[targetRitId] = existingList;
        }
      }
    }

    const syncedRitase = nextRitase.map((r) => {
      const list = nextPhotosMap[r.id];
      if (!list) return r;
      const counts = countPhotosByCategory(list);
      return {
        ...r,
        sjPhotoCount: counts.total,
        sjMuatPhotoCount: counts.muat,
        sjBongkarPhotoCount: counts.bongkar,
      };
    });

    // 3b. Merge Nota Archives
    const nextArchives: NotaArchiveRecord[] = [...(db.notaArchives || [])];
    const archiveIds = new Set(nextArchives.map((a) => a.id));
    let addedArchives = 0;
    for (const arch of incomingDb.notaArchives || []) {
      if (!arch || !arch.id || archiveIds.has(arch.id)) continue;
      archiveIds.add(arch.id);
      nextArchives.push(arch);
      addedArchives += 1;
    }
    nextArchives.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    setDb({
      vendors: nextVendors,
      clients: nextClients,
      ritase: syncedRitase,
      notaAdjustments: nextAdj,
      notaArchives: nextArchives,
    });
    setLocalPhotosMap(nextPhotosMap);
    touchDataChanged();

    return {
      addedVendors,
      updatedVendors,
      addedClients,
      addedRitase,
      updatedRitase,
      addedArchives,
      addedPhotos,
    };
  };

  const restoreDatabase = (
    nextDb: BrokerDatabase,
    nextPhotos?: Record<string, RitasePhoto[]>
  ) => {
    const normalizedVendors = (nextDb.vendors || []).map((v) => ({
      ...v,
      id: sanitizeId(v.id, 'vnd'),
    }));
    const normalizedClients = (nextDb.clients || []).map((c) => ({
      ...c,
      id: sanitizeId(c.id, 'cln'),
    }));
    const normalizedRitase = (nextDb.ritase || []).map((item) =>
      migrateLegacyRitase(item as unknown as Record<string, unknown>)
    );
    const normalizedAdj = nextDb.notaAdjustments || {};
    const normalizedArchives = Array.isArray(nextDb.notaArchives) ? nextDb.notaArchives : [];

    if (nextPhotos && typeof nextPhotos === 'object') {
      const cleanPhotos: Record<string, RitasePhoto[]> = {};
      for (const [ritId, list] of Object.entries(nextPhotos)) {
        if (!Array.isArray(list) || list.length === 0) continue;
        const cleanRitId = sanitizeId(ritId, 'rit');
        cleanPhotos[cleanRitId] = list
          .filter((p) => p && typeof p.dataUrl === 'string' && p.dataUrl)
          .map((p) => ({
            id: sanitizeId(p.id, 'sj'),
            ritaseId: cleanRitId,
            category: normalizePhotoCategory(p.category),
            dataUrl: p.dataUrl,
            fileName: clampStr(p.fileName, 180, 'surat-jalan.jpg'),
            caption: p.caption ? clampStr(p.caption, 200) : undefined,
            createdAt: clampStr(p.createdAt, 32, getTodayIso()),
          }));
      }
      setLocalPhotosMap(cleanPhotos);
      const ritaseWithCounts = normalizedRitase.map((r) => {
        const list = cleanPhotos[r.id];
        if (!list) return r;
        const counts = countPhotosByCategory(list);
        return {
          ...r,
          sjPhotoCount: counts.total,
          sjMuatPhotoCount: counts.muat,
          sjBongkarPhotoCount: counts.bongkar,
        };
      });
      setDb({
        vendors: normalizedVendors,
        clients: normalizedClients,
        ritase: ritaseWithCounts,
        notaAdjustments: normalizedAdj,
        notaArchives: normalizedArchives,
      });
      touchDataChanged();
      return;
    }

    setDb({
      vendors: normalizedVendors,
      clients: normalizedClients,
      ritase: normalizedRitase,
      notaAdjustments: normalizedAdj,
      notaArchives: normalizedArchives,
    });
    touchDataChanged();
  };

  const clearAllData = () => {
    setDb({
      vendors: [],
      clients: [],
      ritase: [],
      notaAdjustments: {},
      notaArchives: [],
    });
    setLocalPhotosMap({});
    touchDataChanged();
  };

  const resetSampleData = () => {
    setLocalPhotosMap({});
    restoreDatabase(SEED_BROKER_DATA);
  };

  return {
    db,
    localPhotosMap,
    appSettings,
    updateAppSettings,
    markBackupCompleted,
    loadPhotosForRitase,
    addRitasePhotos,
    deleteRitasePhoto,
    addVendor,
    updateVendor,
    deleteVendor,
    addClient,
    updateClient,
    deleteClient,
    addNotaArchive,
    deleteNotaArchive,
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
    mergeDatabase,
    restoreDatabase,
    clearAllData,
    resetSampleData,
  };
}
