import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  ImagePlus,
  PackageCheck,
  Plus,
  Save,
  Sparkles,
  Truck,
  X,
} from 'lucide-react';
import {
  Client,
  DocStatus,
  PusatPaymentStatus,
  Ritase,
  RitasePhoto,
  SjPhotoCategory,
  SumberUangJalan,
  UjPusatMode,
  Vendor,
  VendorPaymentStatus,
} from '../types/transport';
import {
  computeRitaseMetrics,
  formatRibuan,
  formatRp,
  getTodayIso,
} from '../utils/formatters';

interface TambahRitaseViewProps {
  vendors: Vendor[];
  clients?: Client[];
  ritase: Ritase[];
  editingRitase: Ritase | null;
  duplicatingRitase?: Ritase | null;
  onAddRitase: (payload: Omit<Ritase, 'id' | 'createdAt' | 'updatedAt'>) => Ritase | void;
  onUpdateRitase: (id: string, payload: Omit<Ritase, 'id' | 'createdAt' | 'updatedAt'>) => void;
  onAddRitasePhotos?: (
    ritaseId: string,
    files: File[],
    category: SjPhotoCategory,
    caption?: string
  ) => Promise<RitasePhoto[]>;
  onOpenSjPhotos?: (r: Ritase) => void;
  onCancelEdit: () => void;
  onGoToDaftar: () => void;
  onGoToVendors: () => void;
  onNotify: (message: string) => void;
}

const COMMODITY_PRESETS = [
  'Pakan Ayam',
  'Pakan Ikan',
  'Bungkil Kedelai (SBM)',
  'Gandum',
  'Tepung',
  'Polar',
  'Beras',
  'Jagung',
];

const UJ_PRESETS = [4000000, 8000000];

interface RitaseFormState {
  tanggalMuat: string;
  vendorId: string;
  clientId: string;
  nopol: string;
  namaSopir: string;
  jenisMuatan: string;
  lokasiMuat: string;
  lokasiBongkar: string;
  beratMuatKg: string;
  beratBongkarKg: string;
  hargaPusatPerKg: string;
  hargaJualVendorPerKg: string;
  uangJalan: string;
  sumberUangJalan: SumberUangJalan;
  ujPusatMode: UjPusatMode;
  uangJalanHoldBroker: string;
  biayaKartuGto: string;
  toleransiSusutPersen: string;
  hargaClaimSusutPerKg: string;
  docStatus: DocStatus;
  vendorPaymentStatus: VendorPaymentStatus;
  pusatPaymentStatus: PusatPaymentStatus;
}

function parseToleransiValue(raw: unknown): number {
  if (raw !== undefined && raw !== null && String(raw).trim() !== '' && !Number.isNaN(Number(raw))) {
    return Math.max(0, Number(raw));
  }
  return 0.3;
}

function createInitialFormState(defaultVendorId: string, defaultClientId = ''): RitaseFormState {
  return {
    tanggalMuat: getTodayIso(),
    vendorId: defaultVendorId,
    clientId: defaultClientId,
    nopol: '',
    namaSopir: '',
    jenisMuatan: '',
    lokasiMuat: '',
    lokasiBongkar: '',
    beratMuatKg: '',
    beratBongkarKg: '',
    hargaPusatPerKg: '',
    hargaJualVendorPerKg: '',
    uangJalan: '0',
    sumberUangJalan: 'Broker',
    ujPusatMode: 'Transfer ke Vendor',
    uangJalanHoldBroker: '0',
    biayaKartuGto: '',
    toleransiSusutPersen: '0.3',
    hargaClaimSusutPerKg: '',
    docStatus: 'SJ & Tiket Timbang Belum Balik',
    vendorPaymentStatus: 'Belum Lunas',
    pusatPaymentStatus: 'Belum Dibayar Pusat',
  };
}

interface PendingSjFile {
  id: string;
  file: File;
  previewUrl: string;
}

export function TambahRitaseView({
  vendors,
  clients = [],
  ritase,
  editingRitase,
  duplicatingRitase,
  onAddRitase,
  onUpdateRitase,
  onAddRitasePhotos,
  onOpenSjPhotos,
  onCancelEdit,
  onGoToDaftar,
  onGoToVendors,
  onNotify,
}: TambahRitaseViewProps) {
  const [form, setForm] = useState<RitaseFormState>(() =>
    createInitialFormState(vendors[0]?.id || '', clients[0]?.id || '')
  );
  const [pendingMuatFiles, setPendingMuatFiles] = useState<PendingSjFile[]>([]);
  const [pendingBongkarFiles, setPendingBongkarFiles] = useState<PendingSjFile[]>([]);
  const [savingWithPhotos, setSavingWithPhotos] = useState(false);

  const camMuatRef = useRef<HTMLInputElement>(null);
  const galMuatRef = useRef<HTMLInputElement>(null);
  const camBongkarRef = useRef<HTMLInputElement>(null);
  const galBongkarRef = useRef<HTMLInputElement>(null);

  const clearPendingPhotos = () => {
    setPendingMuatFiles((prev) => {
      prev.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      return [];
    });
    setPendingBongkarFiles((prev) => {
      prev.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      return [];
    });
  };

  const handlePickPendingFiles = (
    e: React.ChangeEvent<HTMLInputElement>,
    category: SjPhotoCategory
  ) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0) return;

    const entries: PendingSjFile[] = files.map((file, idx) => ({
      id: `${category}-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }));

    if (category === 'muat') {
      setPendingMuatFiles((prev) => [...prev, ...entries]);
    } else {
      setPendingBongkarFiles((prev) => [...prev, ...entries]);
    }
  };

  const removePendingFile = (category: SjPhotoCategory, id: string) => {
    const updater = (prev: PendingSjFile[]) => {
      const target = prev.find((item) => item.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.id !== id);
    };
    if (category === 'muat') {
      setPendingMuatFiles(updater);
    } else {
      setPendingBongkarFiles(updater);
    }
  };

  useEffect(() => {
    if (editingRitase) {
      setForm({
        tanggalMuat: editingRitase.tanggalMuat,
        vendorId: editingRitase.vendorId,
        clientId: editingRitase.clientId || '',
        nopol: editingRitase.nopol,
        namaSopir: editingRitase.namaSopir,
        jenisMuatan: editingRitase.jenisMuatan,
        lokasiMuat: editingRitase.lokasiMuat,
        lokasiBongkar: editingRitase.lokasiBongkar,
        beratMuatKg: editingRitase.beratMuatKg > 0 ? String(editingRitase.beratMuatKg) : '',
        beratBongkarKg:
          editingRitase.beratBongkarKg > 0 ? String(editingRitase.beratBongkarKg) : '',
        hargaPusatPerKg: String(editingRitase.hargaPusatPerKg),
        hargaJualVendorPerKg: String(editingRitase.hargaJualVendorPerKg),
        uangJalan: String(editingRitase.uangJalan),
        sumberUangJalan:
          editingRitase.sumberUangJalan === 'Pusat' ? 'Pusat' : 'Broker',
        ujPusatMode:
          editingRitase.sumberUangJalan === 'Pusat' &&
          (editingRitase.ujPusatMode === 'Di Hold Broker' ||
            (editingRitase.uangJalanHoldBroker || 0) > 0)
            ? 'Di Hold Broker'
            : 'Transfer ke Vendor',
        uangJalanHoldBroker:
          editingRitase.sumberUangJalan === 'Pusat'
            ? String(
                editingRitase.uangJalanHoldBroker !== undefined &&
                  editingRitase.uangJalanHoldBroker !== null
                  ? editingRitase.uangJalanHoldBroker
                  : editingRitase.ujPusatMode === 'Di Hold Broker'
                  ? editingRitase.uangJalan
                  : 0
              )
            : '0',
        biayaKartuGto:
          (editingRitase.biayaKartuGto || 0) > 0 ? String(editingRitase.biayaKartuGto) : '',
        toleransiSusutPersen: String(parseToleransiValue(editingRitase.toleransiSusutPersen)),
        hargaClaimSusutPerKg:
          (editingRitase.hargaClaimSusutPerKg || 0) > 0
            ? String(editingRitase.hargaClaimSusutPerKg)
            : '',
        docStatus: editingRitase.docStatus,
        vendorPaymentStatus: editingRitase.vendorPaymentStatus,
        pusatPaymentStatus: editingRitase.pusatPaymentStatus,
      });
    } else if (duplicatingRitase) {
      setForm({
        tanggalMuat: getTodayIso(),
        vendorId: duplicatingRitase.vendorId,
        clientId: duplicatingRitase.clientId || '',
        nopol: '',
        namaSopir: '',
        jenisMuatan: duplicatingRitase.jenisMuatan,
        lokasiMuat: duplicatingRitase.lokasiMuat,
        lokasiBongkar: duplicatingRitase.lokasiBongkar,
        beratMuatKg: '',
        beratBongkarKg: '',
        hargaPusatPerKg: String(duplicatingRitase.hargaPusatPerKg),
        hargaJualVendorPerKg: String(duplicatingRitase.hargaJualVendorPerKg),
        uangJalan: String(duplicatingRitase.uangJalan),
        sumberUangJalan:
          duplicatingRitase.sumberUangJalan === 'Pusat' ? 'Pusat' : 'Broker',
        ujPusatMode:
          duplicatingRitase.sumberUangJalan === 'Pusat' &&
          (duplicatingRitase.ujPusatMode === 'Di Hold Broker' ||
            (duplicatingRitase.uangJalanHoldBroker || 0) > 0)
            ? 'Di Hold Broker'
            : 'Transfer ke Vendor',
        uangJalanHoldBroker:
          duplicatingRitase.sumberUangJalan === 'Pusat'
            ? String(duplicatingRitase.uangJalanHoldBroker || 0)
            : '0',
        biayaKartuGto:
          (duplicatingRitase.biayaKartuGto || 0) > 0
            ? String(duplicatingRitase.biayaKartuGto)
            : '',
        toleransiSusutPersen: String(parseToleransiValue(duplicatingRitase.toleransiSusutPersen)),
        hargaClaimSusutPerKg:
          (duplicatingRitase.hargaClaimSusutPerKg || 0) > 0
            ? String(duplicatingRitase.hargaClaimSusutPerKg)
            : '',
        docStatus: 'SJ & Tiket Timbang Belum Balik',
        vendorPaymentStatus: 'Belum Lunas',
        pusatPaymentStatus: 'Belum Dibayar Pusat',
      });
    } else {
      setForm((prev) => ({
        ...createInitialFormState(vendors[0]?.id || '', clients[0]?.id || ''),
        vendorId: prev.vendorId || vendors[0]?.id || '',
        clientId: prev.clientId || clients[0]?.id || '',
      }));
    }
  }, [editingRitase, duplicatingRitase, vendors, clients]);

  const vendorFleetSuggestions = useMemo(() => {
    const relevant = ritase.filter((r) => !form.vendorId || r.vendorId === form.vendorId);
    const pairMap = new Map<string, { nopol: string; namaSopir: string }>();
    const nopolDriverMap = new Map<string, string>();
    const nopolSet = new Set<string>();
    const driverSet = new Set<string>();

    for (const r of relevant) {
      const n = r.nopol.trim().toUpperCase();
      const s = r.namaSopir.trim();
      if (n) nopolSet.add(n);
      if (s) driverSet.add(s);
      if (n && s && !nopolDriverMap.has(n)) nopolDriverMap.set(n, s);
      if (n || s) {
        const key = `${n}__${s.toLowerCase()}`;
        if (!pairMap.has(key)) pairMap.set(key, { nopol: n, namaSopir: s });
      }
    }

    for (const r of ritase) {
      const n = r.nopol.trim().toUpperCase();
      const s = r.namaSopir.trim();
      if (n) nopolSet.add(n);
      if (s) driverSet.add(s);
      if (n && s && !nopolDriverMap.has(n)) nopolDriverMap.set(n, s);
    }

    const lokasiMuatSet = new Set<string>();
    const lokasiBongkarSet = new Set<string>();
    for (const r of ritase) {
      if (r.lokasiMuat.trim()) lokasiMuatSet.add(r.lokasiMuat.trim());
      if (r.lokasiBongkar.trim()) lokasiBongkarSet.add(r.lokasiBongkar.trim());
    }

    return {
      pairs: Array.from(pairMap.values()).slice(0, 6),
      nopolDriverMap,
      nopols: Array.from(nopolSet),
      drivers: Array.from(driverSet),
      lokasiMuats: Array.from(lokasiMuatSet),
      lokasiBongkars: Array.from(lokasiBongkarSet),
    };
  }, [ritase, form.vendorId]);

  // Poin 3.5: Saran Tarif Harga Terakhir berdasarkan Rute & Vendor
  const suggestedRate = useMemo(() => {
    const muatQ = form.lokasiMuat.trim().toLowerCase();
    const bongkarQ = form.lokasiBongkar.trim().toLowerCase();
    const candidates = ritase
      .filter(
        (r) =>
          r.id !== editingRitase?.id &&
          (r.hargaPusatPerKg > 0 || r.hargaJualVendorPerKg > 0)
      )
      .sort((a, b) => b.tanggalMuat.localeCompare(a.tanggalMuat));

    if (candidates.length === 0) return null;

    if (muatQ && bongkarQ) {
      const exactVendorRoute = candidates.find(
        (r) =>
          r.vendorId === form.vendorId &&
          r.lokasiMuat.trim().toLowerCase() === muatQ &&
          r.lokasiBongkar.trim().toLowerCase() === bongkarQ
      );
      if (exactVendorRoute) {
        return {
          hargaPusat: exactVendorRoute.hargaPusatPerKg,
          hargaVendor: exactVendorRoute.hargaJualVendorPerKg,
          toleransiSusutPersen: parseToleransiValue(exactVendorRoute.toleransiSusutPersen),
          hargaClaimSusutPerKg: exactVendorRoute.hargaClaimSusutPerKg || 0,
          label: `Rute & vendor sama (${exactVendorRoute.lokasiMuat} → ${exactVendorRoute.lokasiBongkar})`,
        };
      }

      const exactRoute = candidates.find(
        (r) =>
          r.lokasiMuat.trim().toLowerCase() === muatQ &&
          r.lokasiBongkar.trim().toLowerCase() === bongkarQ
      );
      if (exactRoute) {
        return {
          hargaPusat: exactRoute.hargaPusatPerKg,
          hargaVendor: exactRoute.hargaJualVendorPerKg,
          toleransiSusutPersen: parseToleransiValue(exactRoute.toleransiSusutPersen),
          hargaClaimSusutPerKg: exactRoute.hargaClaimSusutPerKg || 0,
          label: `Rute sama (${exactRoute.lokasiMuat} → ${exactRoute.lokasiBongkar})`,
        };
      }
    }

    if (form.vendorId) {
      const vendorLatest = candidates.find((r) => r.vendorId === form.vendorId);
      if (vendorLatest) {
        return {
          hargaPusat: vendorLatest.hargaPusatPerKg,
          hargaVendor: vendorLatest.hargaJualVendorPerKg,
          toleransiSusutPersen: parseToleransiValue(vendorLatest.toleransiSusutPersen),
          hargaClaimSusutPerKg: vendorLatest.hargaClaimSusutPerKg || 0,
          label: `Tarif terakhir vendor (${vendorLatest.lokasiMuat} → ${vendorLatest.lokasiBongkar})`,
        };
      }
    }

    return null;
  }, [ritase, editingRitase?.id, form.vendorId, form.lokasiMuat, form.lokasiBongkar]);

  const liveMetrics = useMemo(() => {
    const dummyRitase: Ritase = {
      id: 'preview',
      tanggalMuat: form.tanggalMuat,
      vendorId: form.vendorId,
      nopol: form.nopol,
      namaSopir: form.namaSopir,
      jenisMuatan: form.jenisMuatan,
      lokasiMuat: form.lokasiMuat,
      lokasiBongkar: form.lokasiBongkar,
      beratMuatKg: Number(form.beratMuatKg) || 0,
      beratBongkarKg: Number(form.beratBongkarKg) || 0,
      hargaPusatPerKg: Number(form.hargaPusatPerKg) || 0,
      hargaJualVendorPerKg: Number(form.hargaJualVendorPerKg) || 0,
      uangJalan: Number(form.uangJalan) || 0,
      sumberUangJalan: form.sumberUangJalan,
      ujPusatMode: form.sumberUangJalan === 'Pusat' ? form.ujPusatMode : 'Transfer ke Vendor',
      uangJalanHoldBroker:
        form.sumberUangJalan === 'Pusat' && form.ujPusatMode === 'Di Hold Broker'
          ? Math.min(
              Math.max(0, Number(form.uangJalan) || 0),
              Math.max(0, Number(form.uangJalanHoldBroker) || 0)
            )
          : 0,
      biayaKartuGto: Math.max(0, Number(form.biayaKartuGto) || 0),
      toleransiSusutPersen: parseToleransiValue(form.toleransiSusutPersen),
      hargaClaimSusutPerKg: Math.max(0, Number(form.hargaClaimSusutPerKg) || 0),
      docStatus: form.docStatus,
      vendorPaymentStatus: form.vendorPaymentStatus,
      pusatPaymentStatus: form.pusatPaymentStatus,
      createdAt: '',
      updatedAt: '',
    };
    return computeRitaseMetrics(dummyRitase);
  }, [form]);

  const handleVendorChange = (nextVendorId: string) => {
    if (!editingRitase) {
      const latestForVendor = ritase.find((r) => r.vendorId === nextVendorId);
      setForm((prev) => ({
        ...prev,
        vendorId: nextVendorId,
        nopol: prev.nopol.trim() === '' && latestForVendor ? latestForVendor.nopol : prev.nopol,
        namaSopir:
          prev.namaSopir.trim() === '' && latestForVendor
            ? latestForVendor.namaSopir
            : prev.namaSopir,
      }));
    } else {
      setForm((prev) => ({ ...prev, vendorId: nextVendorId }));
    }
  };

  const handleNopolChange = (value: string) => {
    const normalized = value.trim().toUpperCase();
    const matchedDriver = vendorFleetSuggestions.nopolDriverMap.get(normalized);
    setForm((prev) => ({
      ...prev,
      nopol: value,
      namaSopir: matchedDriver || prev.namaSopir,
    }));
  };

  const submitRitase = async (openPhotosAfter: boolean) => {
    if (savingWithPhotos) return;
    if (!form.vendorId) {
      onNotify('Silakan tambahkan Vendor terlebih dahulu di menu Master Data Vendor.');
      return;
    }
    if (
      !form.jenisMuatan.trim() ||
      !form.nopol.trim() ||
      !form.namaSopir.trim() ||
      !form.lokasiMuat.trim() ||
      !form.lokasiBongkar.trim()
    ) {
      onNotify('Lengkapi Jenis Muatan, Nopol, Nama Sopir, Lokasi Muat, dan Lokasi Bongkar.');
      return;
    }

    const totalUjVal = Math.max(0, Number(form.uangJalan) || 0);
    const holdUjVal =
      form.sumberUangJalan === 'Pusat' && form.ujPusatMode === 'Di Hold Broker'
        ? Math.min(totalUjVal, Math.max(0, Number(form.uangJalanHoldBroker) || 0))
        : 0;
    const resolvedUjMode: UjPusatMode =
      form.sumberUangJalan === 'Pusat' && holdUjVal > 0
        ? 'Di Hold Broker'
        : 'Transfer ke Vendor';

    const payload: Omit<Ritase, 'id' | 'createdAt' | 'updatedAt'> = {
      tanggalMuat: form.tanggalMuat || getTodayIso(),
      vendorId: form.vendorId,
      clientId: form.clientId || undefined,
      nopol: form.nopol.trim().toUpperCase(),
      namaSopir: form.namaSopir.trim(),
      jenisMuatan: form.jenisMuatan.trim(),
      lokasiMuat: form.lokasiMuat.trim(),
      lokasiBongkar: form.lokasiBongkar.trim(),
      beratMuatKg: Math.max(0, Number(form.beratMuatKg) || 0),
      beratBongkarKg: Math.max(0, Number(form.beratBongkarKg) || 0),
      hargaPusatPerKg: Math.max(0, Number(form.hargaPusatPerKg) || 0),
      hargaJualVendorPerKg: Math.max(0, Number(form.hargaJualVendorPerKg) || 0),
      uangJalan: totalUjVal,
      sumberUangJalan: form.sumberUangJalan,
      ujPusatMode: resolvedUjMode,
      uangJalanHoldBroker: holdUjVal,
      biayaKartuGto: Math.max(0, Number(form.biayaKartuGto) || 0),
      toleransiSusutPersen: parseToleransiValue(form.toleransiSusutPersen),
      hargaClaimSusutPerKg: Math.max(0, Number(form.hargaClaimSusutPerKg) || 0),
      docStatus: form.docStatus,
      vendorPaymentStatus: form.vendorPaymentStatus,
      pusatPaymentStatus: form.pusatPaymentStatus,
    };

    if (editingRitase) {
      onUpdateRitase(editingRitase.id, payload);
      onNotify(`Ritase ${payload.nopol} (${payload.jenisMuatan}) berhasil diperbarui.`);
      if (openPhotosAfter && onOpenSjPhotos) {
        onOpenSjPhotos({ ...editingRitase, ...payload });
      } else {
        onGoToDaftar();
      }
      return;
    }

    const created = onAddRitase(payload);
    const muatToUpload = pendingMuatFiles.map((p) => p.file);
    const bongkarToUpload = pendingBongkarFiles.map((p) => p.file);

    if (created && onAddRitasePhotos && (muatToUpload.length > 0 || bongkarToUpload.length > 0)) {
      setSavingWithPhotos(true);
      try {
        if (muatToUpload.length > 0) {
          await onAddRitasePhotos(created.id, muatToUpload, 'muat');
        }
        if (bongkarToUpload.length > 0) {
          await onAddRitasePhotos(created.id, bongkarToUpload, 'bongkar');
        }
        onNotify(
          `Ritase ${payload.nopol} & foto SJ (${muatToUpload.length} Muat, ${bongkarToUpload.length} Bongkar) berhasil disimpan.`
        );
      } catch {
        onNotify(`Ritase ${payload.nopol} disimpan, namun sebagian foto SJ gagal diproses.`);
      } finally {
        setSavingWithPhotos(false);
      }
    } else {
      onNotify(`Ritase baru ${payload.nopol} (${payload.jenisMuatan}) berhasil disimpan.`);
    }

    clearPendingPhotos();
    setForm(createInitialFormState(form.vendorId, form.clientId));
    if (openPhotosAfter && created && onOpenSjPhotos) {
      onOpenSjPhotos(created);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitRitase(false);
  };

  const priceWarning =
    (Number(form.hargaPusatPerKg) || 0) > 0 &&
    (Number(form.hargaJualVendorPerKg) || 0) > (Number(form.hargaPusatPerKg) || 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-stone-900 dark:text-zinc-100 sm:text-2xl">
            {editingRitase ? 'Edit Data Ritase' : 'Tambah Ritase Baru'}
          </h1>
          <p className="mt-1 text-sm text-stone-500 dark:text-zinc-400">
            Fokus pengisian data ritase tanpa tercampur tabel arsip. Selisih Harga Pusat dan Harga Jual ke Vendor otomatis dihitung menjadi keuntungan.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            if (editingRitase) onCancelEdit();
            onGoToDaftar();
          }}
          className="inline-flex min-h-[40px] items-center gap-2 self-start rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-stone-800 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800 sm:self-auto whitespace-nowrap"
        >
          <ArrowLeft className="h-4 w-4" />
          Lihat Daftar Ritase
        </button>
      </div>

      {duplicatingRitase && !editingRitase && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-300 bg-teal-50 px-4 py-3 text-xs text-teal-900">
          <span>
            Mode <strong className="text-teal-900">Duplikat Ritase</strong> dari{' '}
            <strong className="font-mono text-teal-900">{duplicatingRitase.nopol}</strong> ({duplicatingRitase.jenisMuatan}). Tinggal isi <strong className="text-teal-900">Nopol, Sopir, dan Berat</strong> lalu simpan.
          </span>
          <button
            type="button"
            onClick={onCancelEdit}
            className="rounded-lg border border-teal-300 bg-teal-100 px-2.5 py-1 font-semibold text-teal-900 hover:bg-blue-800/60"
          >
            Batal Duplikat
          </button>
        </div>
      )}

      {vendors.length === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 dark:border-amber-700/80 bg-amber-50/90 dark:bg-amber-950/45 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
          <span>Anda belum memiliki data vendor. Tambahkan vendor terlebih dahulu sebelum mencatat ritase.</span>
          <button
            type="button"
            onClick={onGoToVendors}
            className="rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-500"
          >
            Buka Master Vendor
          </button>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 sm:p-6 space-y-5"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label htmlFor="rit-tgl" className="block text-xs font-semibold text-stone-700 dark:text-zinc-300">
              Tanggal Muat <span className="text-rose-700 dark:text-rose-400">*</span>
            </label>
            <input
              id="rit-tgl"
              type="date"
              required
              value={form.tanggalMuat}
              onChange={(e) => setForm((p) => ({ ...p, tanggalMuat: e.target.value }))}
              className="mt-1.5 w-full min-h-[42px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 font-mono text-sm text-stone-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
            />
          </div>

          <div>
            <label htmlFor="rit-vendor" className="block text-xs font-semibold text-stone-700 dark:text-zinc-300">
              Vendor Armada <span className="text-rose-700 dark:text-rose-400">*</span>
            </label>
            <select
              id="rit-vendor"
              required
              value={form.vendorId}
              onChange={(e) => handleVendorChange(e.target.value)}
              className="mt-1.5 w-full min-h-[42px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 text-sm text-stone-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
            >
              {vendors.length === 0 && <option value="">-- Belum ada vendor --</option>}
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </div>

          {clients.length > 0 && (
            <div className="sm:col-span-2 lg:col-span-3">
              <label htmlFor="rit-klien" className="block text-xs font-semibold text-stone-700 dark:text-zinc-300">
                Klien / Perusahaan Pemberi Muatan
              </label>
              <select
                id="rit-klien"
                value={form.clientId}
                onChange={(e) => setForm((p) => ({ ...p, clientId: e.target.value }))}
                className="mt-1.5 w-full sm:max-w-md min-h-[42px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 text-sm text-stone-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
              >
                <option value="">-- Klien Umum / Default --</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="sm:col-span-2 lg:col-span-1">
            <label htmlFor="rit-muatan" className="block text-xs font-semibold text-stone-700 dark:text-zinc-300">
              Jenis Muatan <span className="text-rose-700 dark:text-rose-400">*</span>
            </label>
            <input
              id="rit-muatan"
              type="text"
              list="commodity-presets"
              required
              value={form.jenisMuatan}
              onChange={(e) => setForm((p) => ({ ...p, jenisMuatan: e.target.value }))}
              placeholder="Pilih tombol atau ketik muatan..."
              className="mt-1.5 w-full min-h-[42px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 text-sm text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
            />
            <datalist id="commodity-presets">
              {COMMODITY_PRESETS.map((item) => (
                <option key={item} value={item} />
              ))}
            </datalist>
          </div>

          <div className="sm:col-span-2 lg:col-span-3 rounded-lg border border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-zinc-950/80 px-3.5 py-2.5">
            <div className="text-[11px] font-medium text-stone-500 dark:text-zinc-400">
              Pilih cepat Jenis Muatan:
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {COMMODITY_PRESETS.map((item) => {
                const active = form.jenisMuatan.trim().toLowerCase() === item.toLowerCase();
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, jenisMuatan: item }))}
                    className={`min-h-[30px] rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                      active
                        ? 'border-teal-700 bg-teal-800 text-white'
                        : 'border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-stone-800 dark:text-zinc-200 hover:border-teal-600 hover:bg-teal-50 hover:text-teal-900'
                    }`}
                  >
                    {item}
                  </button>
                );
              })}
            </div>
          </div>

          {vendorFleetSuggestions.pairs.length > 0 && (
            <div className="sm:col-span-2 lg:col-span-3 rounded-lg border border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-zinc-950/80 px-3.5 py-2.5">
              <div className="text-[11px] font-medium text-stone-500 dark:text-zinc-400">
                Isi cepat Nopol &amp; Sopir dari riwayat vendor:
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {vendorFleetSuggestions.pairs.map((pair, idx) => (
                  <button
                    key={`${pair.nopol}-${pair.namaSopir}-${idx}`}
                    type="button"
                    onClick={() =>
                      setForm((p) => ({
                        ...p,
                        nopol: pair.nopol,
                        namaSopir: pair.namaSopir,
                      }))
                    }
                    className="inline-flex min-h-[30px] items-center gap-1.5 rounded-md border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1 text-xs font-medium text-stone-800 dark:text-zinc-200 transition-colors hover:border-teal-600 hover:bg-teal-50 hover:text-teal-900"
                  >
                    <span className="font-mono font-semibold">{pair.nopol}</span>
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    <span>{pair.namaSopir}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="sm:col-span-2 lg:col-span-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="rit-nopol" className="block text-xs font-semibold text-stone-700 dark:text-zinc-300">
                Nopol Kendaraan <span className="text-rose-700 dark:text-rose-400">*</span>
              </label>
              <input
                id="rit-nopol"
                type="text"
                list="nopol-history"
                required
                value={form.nopol}
                onChange={(e) => handleNopolChange(e.target.value)}
                placeholder="Contoh: L 9421 UX"
                className="mt-1.5 w-full min-h-[42px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 font-mono text-sm uppercase text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
              />
              <datalist id="nopol-history">
                {vendorFleetSuggestions.nopols.map((np) => (
                  <option key={np} value={np} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="rit-sopir" className="block text-xs font-semibold text-stone-700 dark:text-zinc-300">
                Nama Sopir <span className="text-rose-700 dark:text-rose-400">*</span>
              </label>
              <input
                id="rit-sopir"
                type="text"
                list="driver-history"
                required
                value={form.namaSopir}
                onChange={(e) => setForm((p) => ({ ...p, namaSopir: e.target.value }))}
                placeholder="Contoh: Slamet Riyadi"
                className="mt-1.5 w-full min-h-[42px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 text-sm text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
              />
              <datalist id="driver-history">
                {vendorFleetSuggestions.drivers.map((drv) => (
                  <option key={drv} value={drv} />
                ))}
              </datalist>
            </div>
          </div>

          <div>
            <label htmlFor="rit-muat" className="block text-xs font-semibold text-stone-700 dark:text-zinc-300">
              Lokasi Muat <span className="text-rose-700 dark:text-rose-400">*</span>
            </label>
            <input
              id="rit-muat"
              type="text"
              list="lokasi-muat-history"
              required
              value={form.lokasiMuat}
              onChange={(e) => setForm((p) => ({ ...p, lokasiMuat: e.target.value }))}
              placeholder="Pelabuhan / Gudang Asal"
              className="mt-1.5 w-full min-h-[42px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 text-sm text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
            />
            <datalist id="lokasi-muat-history">
              {vendorFleetSuggestions.lokasiMuats.map((loc) => (
                <option key={loc} value={loc} />
              ))}
            </datalist>
          </div>

          <div>
            <label htmlFor="rit-bongkar" className="block text-xs font-semibold text-stone-700 dark:text-zinc-300">
              Lokasi Bongkar <span className="text-rose-700 dark:text-rose-400">*</span>
            </label>
            <input
              id="rit-bongkar"
              type="text"
              list="lokasi-bongkar-history"
              required
              value={form.lokasiBongkar}
              onChange={(e) => setForm((p) => ({ ...p, lokasiBongkar: e.target.value }))}
              placeholder="Pabrik / Gudang Tujuan"
              className="mt-1.5 w-full min-h-[42px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 text-sm text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
            />
            <datalist id="lokasi-bongkar-history">
              {vendorFleetSuggestions.lokasiBongkars.map((loc) => (
                <option key={loc} value={loc} />
              ))}
            </datalist>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="rit-bmuat" className="block text-xs font-semibold text-stone-700 dark:text-zinc-300">
                Berat Muat (Kg) <span className="text-[11px] font-normal text-stone-500 dark:text-zinc-400">(Opsional)</span>
              </label>
              <input
                id="rit-bmuat"
                type="number"
                min={0}
                step="1"
                value={form.beratMuatKg}
                onChange={(e) => setForm((p) => ({ ...p, beratMuatKg: e.target.value }))}
                placeholder="Isi setelah muat"
                className="mt-1.5 w-full min-h-[42px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 font-mono text-sm text-stone-900 dark:text-zinc-100 tabular-nums placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
              />
            </div>

            <div>
              <label htmlFor="rit-bbongkar" className="block text-xs font-semibold text-stone-700 dark:text-zinc-300">
                Berat Bongkar (Kg) <span className="text-[11px] font-normal text-stone-500 dark:text-zinc-400">(Opsional)</span>
              </label>
              <input
                id="rit-bbongkar"
                type="number"
                min={0}
                step="1"
                value={form.beratBongkarKg}
                onChange={(e) => setForm((p) => ({ ...p, beratBongkarKg: e.target.value }))}
                placeholder="Isi setelah bongkar"
                className="mt-1.5 w-full min-h-[42px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 font-mono text-sm text-stone-900 dark:text-zinc-100 tabular-nums placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
              />
            </div>
          </div>

          <div>
            <label htmlFor="rit-pusat" className="block text-xs font-semibold text-stone-700 dark:text-zinc-300">
              Harga Pusat per Kg (Rp) <span className="text-rose-700 dark:text-rose-400">*</span>
            </label>
            <input
              id="rit-pusat"
              type="number"
              min={0}
              step="1"
              required
              value={form.hargaPusatPerKg}
              onChange={(e) => setForm((p) => ({ ...p, hargaPusatPerKg: e.target.value }))}
              placeholder="Contoh: 245 (lebih tinggi)"
              className="mt-1.5 w-full min-h-[42px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 font-mono text-sm text-stone-900 dark:text-zinc-100 tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
            />
          </div>

          <div>
            <label htmlFor="rit-vendor-rate" className="block text-xs font-semibold text-stone-700 dark:text-zinc-300">
              Harga Jual ke Vendor per Kg (Rp) <span className="text-rose-700 dark:text-rose-400">*</span>
            </label>
            <input
              id="rit-vendor-rate"
              type="number"
              min={0}
              step="1"
              required
              value={form.hargaJualVendorPerKg}
              onChange={(e) => setForm((p) => ({ ...p, hargaJualVendorPerKg: e.target.value }))}
              placeholder="Contoh: 210 (lebih murah)"
              className="mt-1.5 w-full min-h-[42px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 font-mono text-sm text-stone-900 dark:text-zinc-100 tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
            />
          </div>

          <div className="flex flex-col justify-end">
            <div className="rounded-lg border border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-zinc-950/80 px-3.5 py-2.5 text-xs">
              <span className="text-stone-500 dark:text-zinc-400">Selisih Margin / Kg: </span>
              <span
                className={`font-mono font-bold tabular-nums ${
                  (Number(form.hargaPusatPerKg) || 0) - (Number(form.hargaJualVendorPerKg) || 0) >= 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {formatRp(
                  (Number(form.hargaPusatPerKg) || 0) - (Number(form.hargaJualVendorPerKg) || 0)
                )}
                /Kg
              </span>
            </div>
          </div>

          {suggestedRate && (
            <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-teal-200 bg-teal-50/70 px-3.5 py-2.5 text-xs">
              <div className="flex items-center gap-2 text-teal-900">
                <Sparkles className="h-4 w-4 text-teal-700 shrink-0" />
                <span>
                  <strong className="text-teal-900">Tarif Terakhir ({suggestedRate.label}):</strong>{' '}
                  <span className="font-mono">
                    Pusat {formatRp(suggestedRate.hargaPusat)}/Kg · Vendor{' '}
                    {formatRp(suggestedRate.hargaVendor)}/Kg · Tol. Susut{' '}
                    {String(suggestedRate.toleransiSusutPersen).replace('.', ',')}%
                  </span>
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  setForm((p) => ({
                    ...p,
                    hargaPusatPerKg: String(suggestedRate.hargaPusat),
                    hargaJualVendorPerKg: String(suggestedRate.hargaVendor),
                    toleransiSusutPersen: String(suggestedRate.toleransiSusutPersen),
                    hargaClaimSusutPerKg:
                      suggestedRate.hargaClaimSusutPerKg > 0
                        ? String(suggestedRate.hargaClaimSusutPerKg)
                        : p.hargaClaimSusutPerKg,
                  }))
                }
                className="inline-flex min-h-[30px] items-center rounded-md bg-teal-800 px-3 py-1 text-xs font-semibold text-white hover:bg-teal-900 whitespace-nowrap"
              >
                Pakai Tarif Ini
              </button>
            </div>
          )}

          <div className="sm:col-span-2 lg:col-span-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label htmlFor="rit-uangjalan" className="block text-xs font-semibold text-stone-700 dark:text-zinc-300">
                Uang Jalan / DP Awal (Rp)
              </label>
              <input
                id="rit-uangjalan"
                type="number"
                min={0}
                step="1000"
                value={form.uangJalan}
                onChange={(e) => setForm((p) => ({ ...p, uangJalan: e.target.value }))}
                className="mt-1.5 w-full min-h-[42px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 font-mono text-sm text-stone-900 dark:text-zinc-100 tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {UJ_PRESETS.map((amt) => {
                  const active = (Number(form.uangJalan) || 0) === amt;
                  return (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, uangJalan: String(amt) }))}
                      className={`min-h-[30px] rounded-md border px-2.5 py-1 font-mono text-xs font-semibold tabular-nums transition-colors ${
                        active
                          ? 'border-teal-700 bg-teal-800 text-white'
                          : 'border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-stone-800 dark:text-zinc-200 hover:border-teal-600 hover:bg-teal-50 hover:text-teal-900'
                      }`}
                    >
                      {formatRp(amt)}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, uangJalan: '0' }))}
                  className="min-h-[30px] rounded-md border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1 text-xs font-medium text-stone-500 dark:text-zinc-400 hover:bg-stone-100 dark:hover:bg-zinc-800 hover:text-stone-900 dark:hover:text-zinc-100"
                >
                  Reset 0
                </button>
              </div>
            </div>

            <div className="sm:col-span-1 lg:col-span-2">
              <span className="block text-xs font-semibold text-stone-700 dark:text-zinc-300">
                Sumber Pembayaran Uang Jalan
              </span>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, sumberUangJalan: 'Broker' }))}
                  className={`min-h-[42px] rounded-lg border px-3 py-2 text-left text-xs font-semibold transition-colors ${
                    form.sumberUangJalan === 'Broker'
                      ? 'border-teal-700 bg-teal-50 text-teal-900'
                      : 'border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 text-stone-500 dark:text-zinc-400 hover:bg-stone-100 dark:hover:bg-zinc-800 hover:text-stone-900 dark:hover:text-zinc-100'
                  }`}
                >
                  <div>Dari Broker</div>
                  <div className="text-[10px] font-normal opacity-80">Talangan kita dulu</div>
                </button>

                <button
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, sumberUangJalan: 'Pusat' }))}
                  className={`min-h-[42px] rounded-lg border px-3 py-2 text-left text-xs font-semibold transition-colors ${
                    form.sumberUangJalan === 'Pusat'
                      ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/45 text-amber-900 dark:text-amber-200'
                      : 'border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 text-stone-500 dark:text-zinc-400 hover:bg-stone-100 dark:hover:bg-zinc-800 hover:text-stone-900 dark:hover:text-zinc-100'
                  }`}
                >
                  <div>Dari Pusat</div>
                  <div className="text-[10px] font-normal opacity-80">Potong tagihan Pusat</div>
                </button>
              </div>
            </div>

            {form.sumberUangJalan === 'Pusat' && (
              <div className="sm:col-span-2 lg:col-span-3 rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50/60 dark:bg-amber-950/30 p-3.5 space-y-3">
                <span className="block text-xs font-semibold text-amber-900 dark:text-amber-200">
                  Penyaluran Uang Jalan dari Pusat
                </span>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() =>
                      setForm((p) => ({
                        ...p,
                        ujPusatMode: 'Transfer ke Vendor',
                        uangJalanHoldBroker: '0',
                      }))
                    }
                    className={`min-h-[44px] rounded-lg border px-3.5 py-2 text-left text-xs font-semibold transition-colors ${
                      form.ujPusatMode === 'Transfer ke Vendor'
                        ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/45 text-emerald-800 dark:text-emerald-300'
                        : 'border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 text-stone-500 dark:text-zinc-400 hover:bg-stone-100 dark:hover:bg-zinc-800 hover:text-stone-900 dark:hover:text-zinc-100'
                    }`}
                  >
                    <div>Transfer Semua ke Vendor</div>
                    <div className="text-[10px] font-normal opacity-85">
                      Potong tagihan Pusat &amp; potong penuh Nota/pembayaran Vendor
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setForm((p) => ({
                        ...p,
                        ujPusatMode: 'Di Hold Broker',
                        uangJalanHoldBroker:
                          Number(p.uangJalanHoldBroker) > 0
                            ? p.uangJalanHoldBroker
                            : p.uangJalan || '0',
                      }))
                    }
                    className={`min-h-[44px] rounded-lg border px-3.5 py-2 text-left text-xs font-semibold transition-colors ${
                      form.ujPusatMode === 'Di Hold Broker'
                        ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/45 text-amber-900 dark:text-amber-200'
                        : 'border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 text-stone-500 dark:text-zinc-400 hover:bg-stone-100 dark:hover:bg-zinc-800 hover:text-stone-900 dark:hover:text-zinc-100'
                    }`}
                  >
                    <div>Di Hold Broker (Sebagian / Semua)</div>
                    <div className="text-[10px] font-normal opacity-85">
                      Isi nominal UJ Di Hold; sisanya otomatis masuk transfer ke Vendor
                    </div>
                  </button>
                </div>

                {form.ujPusatMode === 'Di Hold Broker' && (
                  <div className="grid grid-cols-1 gap-3 border-t border-amber-800/40 pt-3 sm:grid-cols-2">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="rit-uj-hold"
                          className="block text-xs font-semibold text-amber-900 dark:text-amber-200"
                        >
                          Nominal UJ Di Hold Broker (Rp)
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setForm((p) => ({
                              ...p,
                              uangJalanHoldBroker: String(Math.max(0, Number(p.uangJalan) || 0)),
                            }))
                          }
                          className="rounded border border-amber-300/70 bg-amber-100 dark:bg-amber-900/45 px-2 py-0.5 text-[11px] font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-800/70 whitespace-nowrap"
                        >
                          Hold Semua
                        </button>
                      </div>
                      <input
                        id="rit-uj-hold"
                        type="number"
                        min={0}
                        max={Math.max(0, Number(form.uangJalan) || 0)}
                        step="50000"
                        value={form.uangJalanHoldBroker}
                        onChange={(e) => {
                          const totalUj = Math.max(0, Number(form.uangJalan) || 0);
                          const rawVal = e.target.value;
                          if (rawVal === '') {
                            setForm((p) => ({ ...p, uangJalanHoldBroker: '' }));
                            return;
                          }
                          const num = Math.max(0, Number(rawVal) || 0);
                          setForm((p) => ({
                            ...p,
                            uangJalanHoldBroker: String(totalUj > 0 ? Math.min(num, totalUj) : num),
                          }));
                        }}
                        placeholder="0"
                        className="mt-1.5 w-full min-h-[42px] rounded-lg border border-amber-300 dark:border-amber-700/80 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 font-mono text-sm text-amber-900 dark:text-amber-200 tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
                      />
                      {(Number(form.uangJalanHoldBroker) || 0) > (Number(form.uangJalan) || 0) && (
                        <p className="mt-1 text-[11px] text-rose-700 dark:text-rose-400">
                          Melebihi total UJ Pusat; otomatis dibatasi maksimal {formatRp(Number(form.uangJalan) || 0)}.
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col justify-end">
                      <div className="rounded-lg border border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-zinc-950/80 px-3.5 py-2.5 text-xs">
                        <div className="text-stone-500 dark:text-zinc-400">Otomatis Ditransfer ke Vendor (Potong Nota):</div>
                        <div className="mt-1 font-mono text-sm font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                          {formatRp(liveMetrics.uangJalanVendor)}
                        </div>
                        <div className="mt-0.5 text-[10px] text-stone-500 dark:text-zinc-400 font-mono tabular-nums">
                          Total UJ {formatRp(liveMetrics.uangJalan)} − Hold {formatRp(liveMetrics.uangJalanHoldBroker)}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="sm:col-span-2 lg:col-span-3 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="rit-gto" className="block text-xs font-semibold text-stone-700 dark:text-zinc-300">
                Biaya Kartu GTO (Rp){' '}
                <span className="text-[11px] font-normal text-stone-500 dark:text-zinc-400">(Opsional)</span>
              </label>
              <input
                id="rit-gto"
                type="number"
                min={0}
                step="1000"
                value={form.biayaKartuGto}
                onChange={(e) => setForm((p) => ({ ...p, biayaKartuGto: e.target.value }))}
                placeholder="0 (kosongkan jika tidak pakai)"
                className="mt-1.5 w-full min-h-[42px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 font-mono text-sm text-stone-900 dark:text-zinc-100 tabular-nums placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
              />
              <p className="mt-1 text-[11px] text-stone-500 dark:text-zinc-400">
                Jika &gt; 0, otomatis ditagihkan ke vendor di Nota.
              </p>
            </div>

            <div>
              <label htmlFor="rit-toleransi" className="block text-xs font-semibold text-stone-700 dark:text-zinc-300">
                Toleransi Susut Pabrik (%){' '}
                <span className="text-[11px] font-normal text-stone-500 dark:text-zinc-400">(Default 0,3%)</span>
              </label>
              <input
                id="rit-toleransi"
                type="number"
                min={0}
                max={100}
                step="0.05"
                value={form.toleransiSusutPersen}
                onChange={(e) => setForm((p) => ({ ...p, toleransiSusutPersen: e.target.value }))}
                placeholder="0.3"
                className="mt-1.5 w-full min-h-[42px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 font-mono text-sm text-stone-900 dark:text-zinc-100 tabular-nums placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
              />
              <p className="mt-1 text-[11px] text-stone-500 dark:text-zinc-400">
                Aturan pabrik tujuan (0,2 / 0,3 / 0,5). Isi 0 jika tanpa toleransi.
              </p>
            </div>

            <div>
              <label htmlFor="rit-harga-claim" className="block text-xs font-semibold text-stone-700 dark:text-zinc-300">
                Harga Claim Susut / Kg (Rp){' '}
                <span className="text-[11px] font-normal text-stone-500 dark:text-zinc-400">(Opsional)</span>
              </label>
              <input
                id="rit-harga-claim"
                type="number"
                min={0}
                step="100"
                value={form.hargaClaimSusutPerKg}
                onChange={(e) => setForm((p) => ({ ...p, hargaClaimSusutPerKg: e.target.value }))}
                placeholder="Contoh: 8000"
                className="mt-1.5 w-full min-h-[42px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 font-mono text-sm text-stone-900 dark:text-zinc-100 tabular-nums placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
              />
              <p className="mt-1 text-[11px] text-stone-500 dark:text-zinc-400">
                Harga barang/Kg bila susut melewati toleransi (otomatis terisi di Nota).
              </p>
            </div>
          </div>
        </div>

        {priceWarning && (
          <div className="flex items-center gap-2 rounded-lg border border-rose-700/60 bg-rose-50 dark:bg-rose-950/45 px-4 py-2.5 text-xs text-rose-900 dark:text-rose-200">
            <AlertTriangle className="h-4 w-4 text-rose-700 dark:text-rose-400 shrink-0" />
            <span>
              Perhatian: Harga Jual ke Vendor saat ini lebih besar daripada Harga Pusat sehingga keuntungan bernilai minus.
            </span>
          </div>
        )}

        {/* Live Calculation Strip */}
        <div className="grid grid-cols-2 gap-3 rounded-xl border border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-zinc-950/80 p-4 sm:grid-cols-4">
          <div>
            <div className="text-[11px] font-medium text-stone-500 dark:text-zinc-400">
              {liveMetrics.isSelesaiBongkar ? 'Selisih Susut Timbang' : 'Status Timbangan'}
            </div>
            {liveMetrics.isSelesaiBongkar ? (
              <>
                <div
                  className={`mt-1 font-mono text-sm font-bold tabular-nums ${
                    liveMetrics.susutKg > 0 &&
                    (Number(form.beratMuatKg) || 0) > 0 &&
                    liveMetrics.susutPersen > liveMetrics.toleransiSusutPersen
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {(Number(form.beratMuatKg) || 0) <= 0
                    ? `Bongkar ${formatRibuan(Number(form.beratBongkarKg) || 0)} Kg`
                    : liveMetrics.susutKg > 0
                    ? `-${formatRibuan(liveMetrics.susutKg)} Kg (${liveMetrics.susutPersen.toFixed(2)}%)`
                    : liveMetrics.susutKg < 0
                    ? `+${formatRibuan(Math.abs(liveMetrics.susutKg))} Kg (Lebih)`
                    : '0 Kg (0,00%)'}
                </div>
                {(Number(form.beratMuatKg) || 0) > 0 && (
                  <div className="text-[10px] font-mono text-stone-500 dark:text-zinc-400">
                    Tol. {String(liveMetrics.toleransiSusutPersen).replace('.', ',')}% (
                    {formatRibuan(
                      Math.round(
                        (Number(form.beratMuatKg) || 0) * (liveMetrics.toleransiSusutPersen / 100)
                      )
                    )}{' '}
                    Kg)
                  </div>
                )}
              </>
            ) : (
              <div className="mt-1 text-xs font-semibold text-amber-700 dark:text-amber-400">
                {liveMetrics.timbanganStatus === 'Dalam Perjalanan'
                  ? `Sudah Muat ${formatRibuan(Number(form.beratMuatKg) || 0)} Kg · Menunggu Bongkar`
                  : 'Menunggu Timbang Muat'}
              </div>
            )}
          </div>

          <div>
            <div className="text-[11px] font-medium text-stone-500 dark:text-zinc-400">
              {form.sumberUangJalan === 'Pusat'
                ? 'Sisa Tagihan Pusat (Potong UJ)'
                : 'Tagihan dari Pusat'}
            </div>
            <div className="mt-1 font-mono text-sm font-bold text-stone-900 dark:text-zinc-100 tabular-nums">
              {liveMetrics.isSelesaiBongkar ? formatRp(liveMetrics.tagihanPusat) : 'Menunggu Bongkar'}
            </div>
            {liveMetrics.isSelesaiBongkar && form.sumberUangJalan === 'Pusat' && liveMetrics.uangJalan > 0 && (
              <div className="text-[10px] text-amber-800 dark:text-amber-300 font-mono">
                Bruto {formatRp(liveMetrics.tagihanBrutoPusat)} − UJ {formatRp(liveMetrics.uangJalan)}
              </div>
            )}
          </div>

          <div>
            <div className="text-[11px] font-medium text-stone-500 dark:text-zinc-400">Ongkos ke Vendor</div>
            <div className="mt-1 font-mono text-sm font-bold text-stone-900 dark:text-zinc-100 tabular-nums">
              {liveMetrics.isSelesaiBongkar
                ? formatRp(liveMetrics.jumlahOngkosVendor)
                : 'Menunggu Bongkar'}
            </div>
            {form.sumberUangJalan === 'Pusat' &&
              liveMetrics.uangJalanHoldBroker > 0 && (
                <div className="text-[10px] text-amber-800 dark:text-amber-300 font-mono">
                  Tf Vendor {formatRp(liveMetrics.uangJalanVendor)} · Hold {formatRp(liveMetrics.uangJalanHoldBroker)}
                </div>
              )}
            {liveMetrics.biayaKartuGto > 0 && (
              <div className="text-[10px] text-amber-800 dark:text-amber-300 font-mono">
                Pot. GTO: {formatRp(liveMetrics.biayaKartuGto)}
              </div>
            )}
          </div>

          <div>
            <div className="text-[11px] font-medium text-stone-500 dark:text-zinc-400">Keuntungan (Sisa Pusat)</div>
            <div
              className={`mt-1 font-mono text-sm font-bold tabular-nums ${
                !liveMetrics.isSelesaiBongkar
                  ? 'text-stone-500 dark:text-zinc-400'
                  : liveMetrics.keuntungan >= 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-700 dark:text-rose-400'
              }`}
            >
              {liveMetrics.isSelesaiBongkar ? formatRp(liveMetrics.keuntungan) : '-'}
            </div>
          </div>
        </div>

        {/* Status Controls */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="rit-doc-status" className="block text-xs font-semibold text-stone-700 dark:text-zinc-300">
              Status Dokumen (SJ &amp; Timbangan)
            </label>
            <select
              id="rit-doc-status"
              value={form.docStatus}
              onChange={(e) => setForm((p) => ({ ...p, docStatus: e.target.value as DocStatus }))}
              className="mt-1.5 w-full min-h-[42px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 text-sm text-stone-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
            >
              <option value="SJ & Tiket Timbang Belum Balik">SJ &amp; Tiket Timbang Belum Balik</option>
              <option value="SJ & Tiket Timbang Lengkap">SJ &amp; Tiket Timbang Lengkap</option>
            </select>
          </div>

          <div>
            <label htmlFor="rit-vendor-pay" className="block text-xs font-semibold text-stone-700 dark:text-zinc-300">
              Status Pembayaran ke Vendor
            </label>
            <select
              id="rit-vendor-pay"
              value={form.vendorPaymentStatus}
              onChange={(e) =>
                setForm((p) => ({
                  ...p,
                  vendorPaymentStatus: e.target.value as VendorPaymentStatus,
                }))
              }
              className="mt-1.5 w-full min-h-[42px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 text-sm text-stone-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
            >
              <option value="Belum Lunas">Belum Lunas</option>
              <option value="Lunas">Lunas</option>
            </select>
          </div>

          <div>
            <label htmlFor="rit-pusat-pay" className="block text-xs font-semibold text-stone-700 dark:text-zinc-300">
              Status Pembayaran dari Pusat
            </label>
            <select
              id="rit-pusat-pay"
              value={form.pusatPaymentStatus}
              onChange={(e) =>
                setForm((p) => ({
                  ...p,
                  pusatPaymentStatus: e.target.value as PusatPaymentStatus,
                }))
              }
              className="mt-1.5 w-full min-h-[42px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 text-sm text-stone-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
            >
              <option value="Belum Dibayar Pusat">Belum Dibayar Pusat</option>
              <option value="Sudah Dibayar Pusat">Sudah Dibayar Pusat</option>
            </select>
          </div>
        </div>

        {/* Lampiran Foto SJ Muat & SJ Bongkar (Opsional) */}
        <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-zinc-950/80 p-4 space-y-3">
          <input
            ref={camMuatRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(e) => handlePickPendingFiles(e, 'muat')}
            className="hidden"
          />
          <input
            ref={galMuatRef}
            type="file"
            accept="image/*"
            multiple
            onChange={(e) => handlePickPendingFiles(e, 'muat')}
            className="hidden"
          />
          <input
            ref={camBongkarRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(e) => handlePickPendingFiles(e, 'bongkar')}
            className="hidden"
          />
          <input
            ref={galBongkarRef}
            type="file"
            accept="image/*"
            multiple
            onChange={(e) => handlePickPendingFiles(e, 'bongkar')}
            className="hidden"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-stone-800 dark:text-zinc-200">
                Foto Surat Jalan Muat &amp; Bongkar{' '}
                <span className="font-normal text-stone-500 dark:text-zinc-400">(Opsional — boleh dikosongkan)</span>
              </div>
              <p className="mt-0.5 text-[11px] text-stone-500 dark:text-zinc-400">
                Bisa diisi sebagian (SJ Muat dulu saat berangkat, SJ Bongkar menyusul setelah bongkar) atau tidak diisi sama sekali.
              </p>
            </div>
          </div>

          {editingRitase ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-zinc-950/80 px-3.5 py-2.5 text-xs">
              <div className="text-stone-700 dark:text-zinc-300">
                Terlampir saat ini:{' '}
                <span className="font-mono font-semibold text-teal-800">
                  SJ Muat ({editingRitase.sjMuatPhotoCount || 0})
                </span>{' '}
                ·{' '}
                <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                  SJ Bongkar ({editingRitase.sjBongkarPhotoCount || 0})
                </span>
                {(editingRitase.sjPhotoCount || 0) >
                  (editingRitase.sjMuatPhotoCount || 0) + (editingRitase.sjBongkarPhotoCount || 0) && (
                  <span className="ml-1.5 text-stone-500 dark:text-zinc-400">
                    (Total {editingRitase.sjPhotoCount} foto)
                  </span>
                )}
              </div>
              {onOpenSjPhotos && (
                <button
                  type="button"
                  onClick={() => onOpenSjPhotos(editingRitase)}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-teal-300 bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-900 hover:bg-teal-100"
                >
                  <Camera className="h-3.5 w-3.5" />
                  Kelola Foto SJ Muat / Bongkar
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {/* Foto SJ Muat */}
              <div className="rounded-lg border border-blue-900/50 bg-stone-50 dark:bg-zinc-950/80 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-900">
                    <Truck className="h-3.5 w-3.5 text-teal-700" />
                    Foto SJ Muat (Opsional)
                  </span>
                  <span className="font-mono text-[11px] text-stone-500 dark:text-zinc-400">
                    {pendingMuatFiles.length} dipilih
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => camMuatRef.current?.click()}
                    className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg bg-blue-600/90 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-900"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    Kamera
                  </button>
                  <button
                    type="button"
                    onClick={() => galMuatRef.current?.click()}
                    className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-2.5 py-1.5 text-xs font-semibold text-stone-800 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800"
                  >
                    <ImagePlus className="h-3.5 w-3.5 text-teal-700" />
                    Galeri / File
                  </button>
                </div>
                {pendingMuatFiles.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {pendingMuatFiles.map((item) => (
                      <div
                        key={item.id}
                        className="relative h-14 w-14 overflow-hidden rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80"
                      >
                        <img
                          src={item.previewUrl}
                          alt={item.file.name}
                          className="h-full w-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => removePendingFile('muat', item.id)}
                          aria-label="Hapus foto SJ Muat terpilih"
                          className="absolute right-0.5 top-0.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-black/80 text-white hover:bg-rose-600"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Foto SJ Bongkar */}
              <div className="rounded-lg border border-emerald-900/50 bg-stone-50 dark:bg-zinc-950/80 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                    <PackageCheck className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                    Foto SJ Bongkar (Opsional)
                  </span>
                  <span className="font-mono text-[11px] text-stone-500 dark:text-zinc-400">
                    {pendingBongkarFiles.length} dipilih
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => camBongkarRef.current?.click()}
                    className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg bg-emerald-700/90 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-600"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    Kamera
                  </button>
                  <button
                    type="button"
                    onClick={() => galBongkarRef.current?.click()}
                    className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-2.5 py-1.5 text-xs font-semibold text-stone-800 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800"
                  >
                    <ImagePlus className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                    Galeri / File
                  </button>
                </div>
                {pendingBongkarFiles.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {pendingBongkarFiles.map((item) => (
                      <div
                        key={item.id}
                        className="relative h-14 w-14 overflow-hidden rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80"
                      >
                        <img
                          src={item.previewUrl}
                          alt={item.file.name}
                          className="h-full w-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => removePendingFile('bongkar', item.id)}
                          aria-label="Hapus foto SJ Bongkar terpilih"
                          className="absolute right-0.5 top-0.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-black/80 text-white hover:bg-rose-600"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-stone-200 dark:border-zinc-800 pt-4">
          {editingRitase ? (
            <>
              {onOpenSjPhotos && (
                <button
                  type="button"
                  onClick={() => onOpenSjPhotos(editingRitase)}
                  className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-teal-300 bg-teal-50 px-4 py-2 text-sm font-semibold text-teal-900 hover:bg-teal-100"
                >
                  <Camera className="h-4 w-4" />
                  Foto SJ ({editingRitase.sjPhotoCount || 0})
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onCancelEdit();
                  onGoToDaftar();
                }}
                className="inline-flex min-h-[42px] items-center justify-center rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-4 py-2 text-sm font-medium text-stone-700 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800"
              >
                Batal Edit
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                clearPendingPhotos();
                setForm(createInitialFormState(vendors[0]?.id || ''));
              }}
              className="inline-flex min-h-[42px] items-center justify-center rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-4 py-2 text-sm font-medium text-stone-700 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800"
            >
              Reset Form
            </button>
          )}

          {!editingRitase && onOpenSjPhotos && (
            <button
              type="button"
              disabled={savingWithPhotos}
              onClick={() => {
                void submitRitase(true);
              }}
              className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-emerald-300 dark:border-emerald-700/80 bg-emerald-50 dark:bg-emerald-950/45 px-4 py-2 text-sm font-semibold text-emerald-800 dark:text-emerald-300 transition-colors hover:bg-emerald-100 dark:hover:bg-emerald-900/60 disabled:opacity-50"
            >
              <Camera className="h-4 w-4" />
              Simpan &amp; Foto SJ
            </button>
          )}

          <button
            type="submit"
            disabled={savingWithPhotos}
            className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-teal-800 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-teal-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:opacity-50"
          >
            {editingRitase ? <Save className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {savingWithPhotos
              ? 'Menyimpan...'
              : editingRitase
              ? 'Simpan Perubahan Ritase'
              : 'Simpan Data Ritase'}
          </button>
        </div>
      </form>
    </div>
  );
}
