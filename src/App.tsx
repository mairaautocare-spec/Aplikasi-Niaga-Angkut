import React, { useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import {
  AlertTriangle,
  Archive,
  Briefcase,
  Building2,
  Calendar,
  Check,
  ClipboardList,
  Copy,
  Download,
  Eraser,
  FileCode2,
  FileSpreadsheet,
  LayoutDashboard,
  MoreVertical,
  PlusCircle,
  Printer,
  RotateCcw,
  Share2,
  TrendingUp,
  Upload,
  X,
} from 'lucide-react';
import { ArsipNotaTab } from './components/ArsipNotaTab';
import { ClientTab } from './components/ClientTab';
import { DaftarRitaseView } from './components/DaftarRitaseView';
import { DashboardTab } from './components/DashboardTab';
import { NotaVendorTab } from './components/NotaVendorTab';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { ProfitCairTab } from './components/ProfitCairTab';
import { SjPhotoModal } from './components/SjPhotoModal';
import { TambahRitaseView } from './components/TambahRitaseView';
import { VendorTab } from './components/VendorTab';
import { useTransportStore } from './hooks/useTransportStore';
import {
  BrokerDatabase,
  DashboardSubMenu,
  MainMenuId,
  Ritase,
  RitasePhoto,
  SjPhotoCategory,
} from './types/transport';
import { importDaftarRitaseFromExcel } from './utils/excelImport';
import {
  formatTanggalPendek,
  getDaysSince,
  getTodayIso,
  isRitaseSelesaiPenuh,
} from './utils/formatters';
import { isElectronDesktop, saveTextFileDesktop } from './utils/printHelper';

export default function App() {
  const {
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
  } = useTransportStore();

  const [activeMenu, setActiveMenu] = useState<MainMenuId>('dashboard');
  const [dashboardSubMenu, setDashboardSubMenu] = useState<DashboardSubMenu>('ringkasan');
  const [sidebarOpenDesktop, setSidebarOpenDesktop] = useState<boolean>(true);
  const [sidebarOpenMobile, setSidebarOpenMobile] = useState<boolean>(false);

  const [editingRitase, setEditingRitase] = useState<Ritase | null>(null);
  const [duplicatingRitase, setDuplicatingRitase] = useState<Ritase | null>(null);
  const [notaVendorId, setNotaVendorId] = useState<string>('');
  const [ritaseSjFilter, setRitaseSjFilter] = useState<'all' | 'belum' | 'lengkap'>('all');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  // Selective Backup JSON State
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [backupScope, setBackupScope] = useState<'all' | 'single-date' | 'date-range'>('all');
  const [backupSingleDate, setBackupSingleDate] = useState<string>(() => getTodayIso());
  const [backupStartDate, setBackupStartDate] = useState<string>(() => getTodayIso());
  const [backupEndDate, setBackupEndDate] = useState<string>(() => getTodayIso());
  const [backupIncludePhotos, setBackupIncludePhotos] = useState<boolean>(true);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupFeedback, setBackupFeedback] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [showRawBackupText, setShowRawBackupText] = useState(false);
  const [copiedBackup, setCopiedBackup] = useState(false);

  // Anti-Double Restore State
  const [restoreModalOpen, setRestoreModalOpen] = useState(false);
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [restoreText, setRestoreText] = useState('');
  const [importingExcel, setImportingExcel] = useState(false);

  // Foto Surat Jalan Modal State
  const [photoModalRitaseId, setPhotoModalRitaseId] = useState<string | null>(null);
  const [photoModalList, setPhotoModalList] = useState<RitasePhoto[]>([]);
  const [photoModalLoading, setPhotoModalLoading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const excelInputRef = useRef<HTMLInputElement>(null);
  const rawBackupTextareaRef = useRef<HTMLTextAreaElement>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3800);
  };

  const { activeRitaseCount, completedRitaseCount } = useMemo(() => {
    let active = 0;
    let completed = 0;
    for (const r of db.ritase) {
      if (isRitaseSelesaiPenuh(r)) completed += 1;
      else active += 1;
    }
    return { activeRitaseCount: active, completedRitaseCount: completed };
  }, [db.ritase]);

  const backupReminder = useMemo(() => {
    if (db.ritase.length === 0) return null;
    const lastBackupAt = appSettings.lastBackupAt;
    const lastChangedAt = appSettings.lastDataChangedAt;
    if (!lastBackupAt) {
      return {
        title: 'Belum pernah backup data offline',
        detail: `Saat ini ada ${db.ritase.length} ritase tersimpan lokal di perangkat ini. Backup rutin ke file JSON agar data aman.`,
      };
    }
    const daysSinceBackup = getDaysSince(lastBackupAt.slice(0, 10));
    if (daysSinceBackup >= 3) {
      return {
        title: `Pengingat Backup: sudah ${daysSinceBackup} hari belum backup`,
        detail: `Backup terakhir ${formatTanggalPendek(lastBackupAt.slice(0, 10))}. Simpan salinan terbaru agar data tetap aman.`,
      };
    }
    if (lastChangedAt && lastChangedAt > lastBackupAt) {
      const daysSinceChange = getDaysSince(lastChangedAt.slice(0, 10));
      if (daysSinceChange >= 1) {
        return {
          title: 'Ada perubahan data yang belum dibackup',
          detail: `Backup terakhir ${formatTanggalPendek(lastBackupAt.slice(0, 10))}. Disarankan backup ulang hari ini.`,
        };
      }
    }
    return null;
  }, [db.ritase.length, appSettings.lastBackupAt, appSettings.lastDataChangedAt]);

  const photoModalRitase = useMemo(
    () => (photoModalRitaseId ? db.ritase.find((r) => r.id === photoModalRitaseId) || null : null),
    [db.ritase, photoModalRitaseId]
  );

  const openSjPhotosModal = async (r: Ritase) => {
    setPhotoModalRitaseId(r.id);
    setPhotoModalList([]);
    setPhotoModalLoading(true);
    try {
      const list = await loadPhotosForRitase(r.id);
      setPhotoModalList(list);
    } catch {
      showToast('Gagal memuat foto Surat Jalan.');
    } finally {
      setPhotoModalLoading(false);
    }
  };

  const handleUploadSjPhotos = async (
    ritaseId: string,
    files: File[],
    category: SjPhotoCategory,
    caption?: string
  ) => {
    const added = await addRitasePhotos(ritaseId, files, category, caption);
    setPhotoModalList((prev) => [...added, ...prev]);
  };

  const handleDeleteSjPhoto = async (ritaseId: string, photoId: string) => {
    await deleteRitasePhoto(ritaseId, photoId);
    setPhotoModalList((prev) => prev.filter((p) => p.id !== photoId));
  };

  const handleToggleMenuDrawer = () => {
    if (window.innerWidth < 1024) {
      setSidebarOpenMobile((o) => !o);
    } else {
      setSidebarOpenDesktop((o) => !o);
    }
  };

  const navigateTo = (menu: MainMenuId, sub?: DashboardSubMenu) => {
    if (menu !== 'tambah-ritase') {
      setEditingRitase(null);
      setDuplicatingRitase(null);
    }
    if (menu !== 'daftar-ritase') {
      setRitaseSjFilter('all');
    }
    if (menu === 'dashboard' && sub) {
      setDashboardSubMenu(sub);
    }
    setActiveMenu(menu);
    setSidebarOpenMobile(false);
  };

  const backupFilteredPreview = useMemo(() => {
    let fromDate = '';
    let toDate = '';
    let filteredRitase = db.ritase;

    if (backupScope === 'single-date') {
      const target = backupSingleDate || getTodayIso();
      fromDate = target;
      toDate = target;
      filteredRitase = db.ritase.filter((r) => r.tanggalMuat === target);
    } else if (backupScope === 'date-range') {
      const a = backupStartDate || getTodayIso();
      const b = backupEndDate || getTodayIso();
      fromDate = a <= b ? a : b;
      toDate = a <= b ? b : a;
      filteredRitase = db.ritase.filter(
        (r) => r.tanggalMuat >= fromDate && r.tanggalMuat <= toDate
      );
    }

    const filteredVendors =
      backupScope === 'all'
        ? db.vendors
        : (() => {
            const vendorIds = new Set(filteredRitase.map((r) => r.vendorId));
            return db.vendors.filter((v) => vendorIds.has(v.id));
          })();

    const filteredAdjustments: BrokerDatabase['notaAdjustments'] =
      backupScope === 'all'
        ? db.notaAdjustments || {}
        : (() => {
            const vendorIds = new Set(filteredVendors.map((v) => v.id));
            const out: NonNullable<BrokerDatabase['notaAdjustments']> = {};
            for (const [k, v] of Object.entries(db.notaAdjustments || {})) {
              if (vendorIds.has(k)) {
                out[k] = v;
              }
            }
            return out;
          })();

    const ritaseIdSet = new Set(filteredRitase.map((r) => r.id));
    const filteredPhotos: Record<string, RitasePhoto[]> = {};
    let photoCount = 0;

    for (const [rId, list] of Object.entries(localPhotosMap)) {
      if ((backupScope === 'all' || ritaseIdSet.has(rId)) && Array.isArray(list) && list.length > 0) {
        filteredPhotos[rId] = list;
        photoCount += list.length;
      }
    }

    return {
      fromDate,
      toDate,
      ritase: filteredRitase,
      vendors: filteredVendors,
      clients: db.clients || [],
      notaAdjustments: filteredAdjustments,
      notaArchives: backupScope === 'all' ? db.notaArchives || [] : [],
      photos: filteredPhotos,
      photoCount,
    };
  }, [db, localPhotosMap, backupScope, backupSingleDate, backupStartDate, backupEndDate]);

  const isBackupEmptyForScope =
    backupScope !== 'all' && backupFilteredPreview.ritase.length === 0;

  const buildBackupJsonString = () => {
    const payload: Record<string, unknown> = {
      app: 'Smart Transportir',
      version: 3,
      scope: backupScope,
      ...(backupFilteredPreview.fromDate ? { dateFrom: backupFilteredPreview.fromDate } : {}),
      ...(backupFilteredPreview.toDate ? { dateTo: backupFilteredPreview.toDate } : {}),
      exportedAt: new Date().toISOString(),
      data: {
        vendors: backupFilteredPreview.vendors,
        clients: backupFilteredPreview.clients,
        ritase: backupFilteredPreview.ritase,
        notaAdjustments: backupFilteredPreview.notaAdjustments,
        notaArchives: backupFilteredPreview.notaArchives,
      },
    };
    if (backupIncludePhotos && Object.keys(backupFilteredPreview.photos).length > 0) {
      payload.photos = backupFilteredPreview.photos;
    }
    return JSON.stringify(payload, null, 2);
  };

  const makeBackupFileName = () => {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    if (backupScope === 'single-date') {
      return `backup-smart-transportir-tgl-${backupFilteredPreview.fromDate || getTodayIso()}.json`;
    }
    if (backupScope === 'date-range') {
      return `backup-smart-transportir-${backupFilteredPreview.fromDate || getTodayIso()}_sd_${backupFilteredPreview.toDate || getTodayIso()}.json`;
    }
    return `backup-smart-transportir-semua-${getTodayIso()}-${hh}${mm}.json`;
  };

  const openBackupModal = () => {
    setBackupFeedback(null);
    setShowRawBackupText(false);
    setCopiedBackup(false);
    setBackupModalOpen(true);
  };

  const triggerBrowserBlobDownload = (jsonString: string, fileName: string) => {
    const blob = new Blob([jsonString], {
      type: 'application/json;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.style.display = 'none';
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    setTimeout(() => {
      URL.revokeObjectURL(url);
      if (link.parentNode) {
        link.parentNode.removeChild(link);
      }
    }, 10000);
  };

  const copyTextWithFallback = async (text: string): Promise<boolean> => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        // Fallback to textarea execCommand below
      }
    }

    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.left = '-9999px';
      textarea.style.top = '0';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      textarea.setSelectionRange(0, text.length);
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  };

  const shareNativeAndroidBackup = async (
    jsonString: string,
    fileName: string
  ): Promise<'shared' | 'canceled' | 'failed'> => {
    try {
      const writeResult = await Filesystem.writeFile({
        path: fileName,
        data: jsonString,
        directory: Directory.Cache,
        encoding: Encoding.UTF8,
      });

      let fileUri = writeResult.uri;
      if (!fileUri) {
        const uriRes = await Filesystem.getUri({
          directory: Directory.Cache,
          path: fileName,
        });
        fileUri = uriRes.uri;
      }

      await Share.share({
        title: fileName,
        files: [fileUri],
        dialogTitle: 'Simpan / Bagikan File Backup JSON',
      });
      return 'shared';
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
      if (msg.includes('cancel') || msg.includes('abort')) {
        return 'canceled';
      }

      try {
        await Share.share({
          title: fileName,
          text: jsonString,
          dialogTitle: 'Bagikan Kode Backup JSON',
        });
        return 'shared';
      } catch (err2) {
        const msg2 = err2 instanceof Error ? err2.message.toLowerCase() : String(err2).toLowerCase();
        if (msg2.includes('cancel') || msg2.includes('abort')) {
          return 'canceled';
        }
        return 'failed';
      }
    }
  };

  const handleShareBackupFile = async (
    providedJson?: string,
    providedFileName?: string
  ) => {
    if (!providedJson && isBackupEmptyForScope) {
      const msg = 'Tidak ada data ritase pada tanggal tersebut untuk dibackup.';
      setBackupFeedback({ type: 'error', text: msg });
      showToast(msg);
      return;
    }
    const jsonString = providedJson ?? buildBackupJsonString();
    const fileName = providedFileName ?? makeBackupFileName();
    setBackupBusy(true);

    try {
      if (Capacitor.isNativePlatform()) {
        const res = await shareNativeAndroidBackup(jsonString, fileName);
        if (res === 'shared') {
          markBackupCompleted();
          const msg =
            'Menu Bagikan Android terbuka. Pilih "Simpan ke File / Drive / WhatsApp" untuk menyimpan file .json.';
          setBackupFeedback({ type: 'info', text: msg });
          showToast(msg);
        } else if (res === 'canceled') {
          setBackupFeedback({
            type: 'info',
            text: 'Proses bagikan dibatalkan. Anda masih bisa menyalin kode JSON di bawah.',
          });
        } else {
          setShowRawBackupText(true);
          const msg =
            'Tidak bisa membuka menu Bagikan di perangkat ini. Gunakan tombol "Salin Kode Backup" di bawah.';
          setBackupFeedback({ type: 'error', text: msg });
          showToast(msg);
        }
        return;
      }

      const blob = new Blob([jsonString], {
        type: 'application/json;charset=utf-8;',
      });

      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        const jsonFile = new File([blob], fileName, { type: 'application/json' });
        const txtFile = new File([blob], fileName, { type: 'text/plain' });

        try {
          if (!navigator.canShare || navigator.canShare({ files: [jsonFile] })) {
            await navigator.share({ files: [jsonFile], title: fileName });
            markBackupCompleted();
            const msg = 'File .json berhasil dibagikan.';
            setBackupFeedback({ type: 'success', text: msg });
            showToast(msg);
            return;
          }
          if (navigator.canShare({ files: [txtFile] })) {
            await navigator.share({ files: [txtFile], title: fileName });
            markBackupCompleted();
            const msg = 'File .json berhasil dibagikan.';
            setBackupFeedback({ type: 'success', text: msg });
            showToast(msg);
            return;
          }
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            return;
          }
        }

        try {
          await navigator.share({ title: fileName, text: jsonString });
          markBackupCompleted();
          const msg = 'Data backup berhasil dibagikan sebagai teks.';
          setBackupFeedback({ type: 'success', text: msg });
          showToast(msg);
          return;
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            return;
          }
        }
      }

      if (isElectronDesktop()) {
        const res = await saveTextFileDesktop(fileName, jsonString);
        if (res.handled) {
          if (!res.canceled && res.filePath) {
            markBackupCompleted();
            const msg = `Backup tersimpan di: ${res.filePath}`;
            setBackupFeedback({ type: 'success', text: msg });
            showToast(msg);
          }
          return;
        }
      }

      triggerBrowserBlobDownload(jsonString, fileName);
      markBackupCompleted();
      const msg = `File ${fileName} berhasil diunduh (cek folder Download).`;
      setBackupFeedback({ type: 'success', text: msg });
      showToast(msg);
    } finally {
      setBackupBusy(false);
    }
  };

  const handleDownloadBackupFile = async () => {
    if (isBackupEmptyForScope) {
      const msg = 'Tidak ada data ritase pada tanggal tersebut untuk dibackup.';
      setBackupFeedback({ type: 'error', text: msg });
      showToast(msg);
      return;
    }
    const jsonString = buildBackupJsonString();
    const fileName = makeBackupFileName();
    setBackupBusy(true);
    setBackupFeedback(null);

    try {
      if (isElectronDesktop()) {
        try {
          const res = await saveTextFileDesktop(fileName, jsonString);
          if (res.handled) {
            if (res.canceled) {
              setBackupFeedback({ type: 'info', text: 'Penyimpanan file dibatalkan.' });
            } else if (res.filePath) {
              markBackupCompleted();
              const msg = `Backup berhasil disimpan di: ${res.filePath}`;
              setBackupFeedback({ type: 'success', text: msg });
              showToast(msg);
            }
            return;
          }
        } catch {
          // Fallback to browser download below if desktop bridge threw
        }
      }

      if (Capacitor.isNativePlatform()) {
        const attempts: Array<{
          directory: Directory;
          path: string;
          label: string;
          recursive: boolean;
        }> = [
          {
            directory: Directory.Documents,
            path: `SmartTransportir/${fileName}`,
            label: `Documents/SmartTransportir/${fileName}`,
            recursive: true,
          },
          {
            directory: Directory.Documents,
            path: fileName,
            label: `Documents/${fileName}`,
            recursive: false,
          },
          {
            directory: Directory.External,
            path: fileName,
            label: `Android/data/com.niagaangkut.app/files/${fileName}`,
            recursive: false,
          },
        ];

        for (const attempt of attempts) {
          try {
            await Filesystem.writeFile({
              path: attempt.path,
              data: jsonString,
              directory: attempt.directory,
              encoding: Encoding.UTF8,
              recursive: attempt.recursive,
            });
            markBackupCompleted();
            const msg = `Backup berhasil tersimpan di HP: ${attempt.label}`;
            setBackupFeedback({ type: 'success', text: msg });
            showToast(msg);
            return;
          } catch {
            // Try next directory option
          }
        }

        // If Android Scoped Storage blocked direct file write on this device, open Native Share Sheet
        const shareStatus = await shareNativeAndroidBackup(jsonString, fileName);
        if (shareStatus === 'shared') {
          markBackupCompleted();
          const msg =
            'Izin folder Documents dibatasi HP. Gunakan menu Bagikan yang terbuka untuk menyimpan file .json ke File Manager / Drive / WA.';
          setBackupFeedback({ type: 'info', text: msg });
          showToast(msg);
        } else if (shareStatus === 'canceled') {
          setBackupFeedback({
            type: 'info',
            text: 'Penyimpanan dibatalkan. Anda bisa tekan "Bagikan File (.json)" atau "Salin Kode Backup" di bawah.',
          });
        } else {
          setShowRawBackupText(true);
          const msg =
            'Gagal menyimpan langsung ke folder HP. Kode backup JSON sudah ditampilkan di bawah untuk disalin manual.';
          setBackupFeedback({ type: 'error', text: msg });
          showToast(msg);
        }
        return;
      }

      triggerBrowserBlobDownload(jsonString, fileName);
      markBackupCompleted();
      const msg = `File ${fileName} berhasil diunduh ke folder Download.`;
      setBackupFeedback({ type: 'success', text: msg });
      showToast(msg);
    } finally {
      setBackupBusy(false);
    }
  };

  const handleCopyBackupJson = async () => {
    if (isBackupEmptyForScope) {
      const msg = 'Tidak ada data ritase pada tanggal tersebut untuk disalin.';
      setBackupFeedback({ type: 'error', text: msg });
      showToast(msg);
      return;
    }
    const jsonString = buildBackupJsonString();
    const ok = await copyTextWithFallback(jsonString);
    if (ok) {
      markBackupCompleted();
      setCopiedBackup(true);
      const msg = 'Kode backup JSON tersalin! Tempel ke WhatsApp, Catatan, atau PC.';
      setBackupFeedback({ type: 'success', text: msg });
      showToast(msg);
      setTimeout(() => setCopiedBackup(false), 2500);
    } else {
      setShowRawBackupText(true);
      const msg =
        'Salin otomatis diblokir perangkat. Teks JSON sudah dibuka di bawah — tekan & tahan lalu Pilih Semua → Salin.';
      setBackupFeedback({ type: 'error', text: msg });
      showToast(msg);
    }
  };

  const applyRestoreFromText = (rawText: string) => {
    try {
      const parsed = JSON.parse(rawText.trim());
      const candidate: Partial<BrokerDatabase> =
        parsed && parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed;
      const parsedPhotos =
        parsed && parsed.photos && typeof parsed.photos === 'object'
          ? (parsed.photos as Record<string, RitasePhoto[]>)
          : undefined;

      if (!Array.isArray(candidate.vendors) || !Array.isArray(candidate.ritase)) {
        showToast(
          'Format JSON tidak valid. Pastikan berasal dari Backup Data Smart Transportir / NiagaAngkut.'
        );
        return false;
      }

      const incomingDb: BrokerDatabase = {
        vendors: candidate.vendors,
        clients: Array.isArray(candidate.clients) ? candidate.clients : [],
        ritase: candidate.ritase,
        notaAdjustments: candidate.notaAdjustments || {},
        notaArchives: Array.isArray(candidate.notaArchives) ? candidate.notaArchives : [],
      };

      if (restoreMode === 'merge') {
        const summary = mergeDatabase(incomingDb, parsedPhotos);
        const photoNote = summary.addedPhotos > 0 ? `, +${summary.addedPhotos} foto SJ` : '';
        showToast(
          `Restore Anti-Double: +${summary.addedRitase} ritase baru, ${summary.updatedRitase} diperbarui (tanpa duplikat)${photoNote}.`
        );
      } else {
        restoreDatabase(incomingDb, parsedPhotos);
        showToast(
          `Restore (Timpa Semua): ${candidate.vendors.length} vendor dan ${candidate.ritase.length} ritase dipulihkan.`
        );
      }
      return true;
    } catch {
      showToast('Gagal membaca JSON. Pastikan isi file atau teks backup lengkap & tidak terpotong.');
      return false;
    }
  };

  const processExcelImport = async (files: File[]) => {
    setImportingExcel(true);
    try {
      if (restoreMode === 'merge') {
        const emptyDb: BrokerDatabase = { vendors: [], ritase: [], notaAdjustments: {} };
        const result = await importDaftarRitaseFromExcel(files, emptyDb, true);
        const summary = mergeDatabase(result.database);
        showToast(
          `Import Excel Anti-Double: +${summary.addedRitase} ritase baru, ${summary.updatedRitase} diperbarui, +${summary.addedVendors} vendor baru.`
        );
      } else {
        const result = await importDaftarRitaseFromExcel(files, db, true);
        restoreDatabase(result.database);
        const parts: string[] = [];
        if (result.importedRitaseCount > 0) {
          parts.push(`${result.importedRitaseCount} ritase`);
        }
        parts.push(`${result.totalVendorCount} vendor`);
        if (result.updatedVendorInfoCount > 0) {
          parts.push(`${result.updatedVendorInfoCount} rekening vendor diperbarui`);
        }
        showToast(`Import Excel (Timpa Semua): ${parts.join(', ')}.`);
      }
      setRestoreModalOpen(false);
      setRestoreText('');
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Gagal membaca file Excel. Pastikan menggunakan file Daftar-Ritase-*.xlsx atau Nota-Pembayaran-*.xlsx dari Smart Transportir.';
      showToast(msg);
    } finally {
      setImportingExcel(false);
    }
  };

  const handleRestoreFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.name.toLowerCase().endsWith('.xlsx')) {
      await processExcelImport([file]);
      return;
    }

    try {
      const text = await file.text();
      if (applyRestoreFromText(text)) {
        setRestoreModalOpen(false);
        setRestoreText('');
      }
    } catch {
      showToast('Gagal membuka file backup yang dipilih.');
    }
  };

  const handleRestoreExcelChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0) return;
    await processExcelImport(files);
  };

  const isEmptyDb = db.vendors.length === 0 && db.ritase.length === 0;

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-slate-900 text-slate-100">
      <div className="space-y-6 p-4">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3 lg:hidden">
          <span className="font-display text-base font-bold text-slate-100">
            Menu Navigasi
          </span>
          <button
            type="button"
            onClick={() => setSidebarOpenMobile(false)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800"
            aria-label="Tutup menu"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav aria-label="Menu Sidebar" className="space-y-1.5">
          {/* 1. Dashboard & Sub-menu disamping kiri */}
          <div>
            <button
              type="button"
              onClick={() => navigateTo('dashboard', 'ringkasan')}
              className={`flex w-full min-h-[42px] items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-semibold transition-colors ${
                activeMenu === 'dashboard'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <LayoutDashboard className="h-4 w-4 shrink-0" />
              <span>Dashboard &amp; Profit</span>
            </button>

            {/* Sub-menu Dashboard di samping kiri */}
            <div className="mt-1 ml-4 space-y-1 border-l border-slate-800 pl-3">
              <button
                type="button"
                onClick={() => navigateTo('dashboard', 'ringkasan')}
                className={`flex w-full min-h-[34px] items-center rounded-md px-2.5 py-1.5 text-left text-xs font-medium transition-colors ${
                  activeMenu === 'dashboard' && dashboardSubMenu === 'ringkasan'
                    ? 'bg-slate-800 text-blue-400 font-semibold'
                    : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
                }`}
              >
                Ringkasan Utama
              </button>
              <button
                type="button"
                onClick={() => navigateTo('dashboard', 'analitik')}
                className={`flex w-full min-h-[34px] items-center rounded-md px-2.5 py-1.5 text-left text-xs font-medium transition-colors ${
                  activeMenu === 'dashboard' && dashboardSubMenu === 'analitik'
                    ? 'bg-slate-800 text-blue-400 font-semibold'
                    : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
                }`}
              >
                Grafik &amp; Analitik
              </button>
              <button
                type="button"
                onClick={() => navigateTo('dashboard', 'per-vendor')}
                className={`flex w-full min-h-[34px] items-center rounded-md px-2.5 py-1.5 text-left text-xs font-medium transition-colors ${
                  activeMenu === 'dashboard' && dashboardSubMenu === 'per-vendor'
                    ? 'bg-slate-800 text-blue-400 font-semibold'
                    : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
                }`}
              >
                Pilih Vendor ({db.vendors.length})
              </button>
              <button
                type="button"
                onClick={() => navigateTo('dashboard', 'tagihan-pusat')}
                className={`flex w-full min-h-[34px] items-center rounded-md px-2.5 py-1.5 text-left text-xs font-medium transition-colors ${
                  activeMenu === 'dashboard' && dashboardSubMenu === 'tagihan-pusat'
                    ? 'bg-slate-800 text-blue-400 font-semibold'
                    : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
                }`}
              >
                Tagihan Klien
              </button>
            </div>
          </div>

          {/* 2. Menu Terpisah: Tambah Ritase */}
          <button
            type="button"
            onClick={() => {
              setEditingRitase(null);
              setDuplicatingRitase(null);
              navigateTo('tambah-ritase');
            }}
            className={`flex w-full min-h-[42px] items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-semibold transition-colors ${
              activeMenu === 'tambah-ritase'
                ? 'bg-blue-600 text-white'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <PlusCircle className="h-4 w-4 shrink-0" />
            <span>Tambah Ritase</span>
          </button>

          {/* 3. Menu Terpisah: Ritase Berjalan */}
          <button
            type="button"
            onClick={() => navigateTo('daftar-ritase')}
            className={`flex w-full min-h-[42px] items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold transition-colors ${
              activeMenu === 'daftar-ritase'
                ? 'bg-blue-600 text-white'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <span className="flex items-center gap-3">
              <ClipboardList className="h-4 w-4 shrink-0" />
              <span>Ritase Berjalan</span>
            </span>
            <span className="font-mono text-xs opacity-80">{activeRitaseCount}</span>
          </button>

          {/* 4. Menu Terpisah: Ritase Selesai (Arsip Beres) */}
          <button
            type="button"
            onClick={() => navigateTo('ritase-selesai')}
            className={`flex w-full min-h-[42px] items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold transition-colors ${
              activeMenu === 'ritase-selesai'
                ? 'bg-emerald-700 text-white'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <span className="flex items-center gap-3">
              <Archive className="h-4 w-4 shrink-0" />
              <span>Ritase Selesai</span>
            </span>
            <span className="font-mono text-xs opacity-80">{completedRitaseCount}</span>
          </button>

          {/* 5. Menu Terpisah: Profit Sudah Cair */}
          <button
            type="button"
            onClick={() => navigateTo('profit-cair')}
            className={`flex w-full min-h-[42px] items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold transition-colors ${
              activeMenu === 'profit-cair'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <span className="flex items-center gap-3">
              <TrendingUp className="h-4 w-4 shrink-0" />
              <span>Profit Sudah Cair</span>
            </span>
            <span className="font-mono text-xs opacity-80">{completedRitaseCount}</span>
          </button>

          {/* 6. Cetak Rincian Pembayaran Vendor */}
          <button
            type="button"
            onClick={() => navigateTo('nota')}
            className={`flex w-full min-h-[42px] items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-semibold transition-colors ${
              activeMenu === 'nota'
                ? 'bg-blue-600 text-white'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Printer className="h-4 w-4 shrink-0" />
            <span>Cetak Nota Vendor</span>
          </button>

          {/* 7. Cetak Tagihan Klien */}
          <button
            type="button"
            onClick={() => navigateTo('dashboard', 'tagihan-pusat')}
            className={`flex w-full min-h-[42px] items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-semibold transition-colors ${
              activeMenu === 'dashboard' && dashboardSubMenu === 'tagihan-pusat'
                ? 'bg-blue-600 text-white'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Printer className="h-4 w-4 shrink-0" />
            <span>Cetak Tagihan Klien</span>
          </button>

          {/* 8. Riwayat / Arsip Nota */}
          <button
            type="button"
            onClick={() => navigateTo('arsip-nota')}
            className={`flex w-full min-h-[42px] items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold transition-colors ${
              activeMenu === 'arsip-nota'
                ? 'bg-blue-600 text-white'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <span className="flex items-center gap-3">
              <Archive className="h-4 w-4 shrink-0" />
              <span>Riwayat Arsip Nota</span>
            </span>
            <span className="font-mono text-xs opacity-80">
              {(db.notaArchives || []).length}
            </span>
          </button>

          {/* 9. Master Data Vendor */}
          <button
            type="button"
            onClick={() => navigateTo('vendor')}
            className={`flex w-full min-h-[42px] items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold transition-colors ${
              activeMenu === 'vendor'
                ? 'bg-blue-600 text-white'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <span className="flex items-center gap-3">
              <Building2 className="h-4 w-4 shrink-0" />
              <span>Master Data Vendor</span>
            </span>
            <span className="font-mono text-xs opacity-80">{db.vendors.length}</span>
          </button>

          {/* 10. Master Data Klien */}
          <button
            type="button"
            onClick={() => navigateTo('klien')}
            className={`flex w-full min-h-[42px] items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold transition-colors ${
              activeMenu === 'klien'
                ? 'bg-blue-600 text-white'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <span className="flex items-center gap-3">
              <Briefcase className="h-4 w-4 shrink-0" />
              <span>Master Data Klien</span>
            </span>
            <span className="font-mono text-xs opacity-80">{(db.clients || []).length}</span>
          </button>
        </nav>
      </div>

      {/* Arsip & Pengelolaan Data Lokal di bawah Sidebar */}
      <div className="border-t border-slate-800 p-4 space-y-2">
        <PWAInstallButton
          variant="sidebar"
          onInstalled={() =>
            showToast('Aplikasi Smart Transportir berhasil diinstall ke perangkat Anda!')
          }
        />

        <button
          type="button"
          onClick={openBackupModal}
          className="flex w-full min-h-[38px] items-center gap-2.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
        >
          <Download className="h-3.5 w-3.5 shrink-0" />
          <span>Backup Data (JSON)</span>
        </button>

        <button
          type="button"
          onClick={() => setRestoreModalOpen(true)}
          className="flex w-full min-h-[38px] items-center gap-2.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
        >
          <Upload className="h-3.5 w-3.5 shrink-0" />
          <span>Restore / Import Data</span>
        </button>

        {isEmptyDb ? (
          <button
            type="button"
            onClick={() => {
              resetSampleData();
              showToast('Data contoh berhasil dimuat kembali.');
            }}
            className="flex w-full min-h-[38px] items-center gap-2.5 rounded-lg border border-blue-700/60 bg-blue-950/60 px-3 py-2 text-xs font-semibold text-blue-300 hover:bg-blue-900/60"
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" />
            <span>Muat Data Contoh</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmClearOpen(true)}
            className="flex w-full min-h-[38px] items-center gap-2.5 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs font-medium text-slate-400 hover:border-rose-800 hover:bg-rose-950/50 hover:text-rose-300"
          >
            <Eraser className="h-3.5 w-3.5 shrink-0" />
            <span>Kosongkan Data</span>
          </button>
        )}

        <div className="pt-1 text-center font-mono text-[10px] text-slate-500">
          Smart Transportir v2.6 · Offline Lokal
        </div>
      </div>
    </div>
  );

  return (
    <div className="app-shell-root min-h-screen bg-slate-950 text-slate-100">
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,.txt,.xlsx,application/json,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        onChange={handleRestoreFileChange}
        className="hidden"
        aria-label="Pilih file JSON atau Excel untuk Restore Data"
      />
      <input
        ref={excelInputRef}
        type="file"
        multiple
        accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        onChange={handleRestoreExcelChange}
        className="hidden"
        aria-label="Pilih file Excel Daftar Ritase atau Nota Vendor untuk Import Data"
      />

      {/* Top Header Bar dengan Tombol Titik Tiga di Kiri Atas */}
      <header className="no-print sticky top-0 z-30 border-b border-slate-800 bg-slate-900/95 backdrop-blur-xs">
        <div className="flex h-14 items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            {/* Tombol Titik Tiga di Kiri Atas untuk buka/tutup menu */}
            <button
              type="button"
              onClick={handleToggleMenuDrawer}
              aria-label="Buka atau tutup menu navigasi"
              title="Pilih menu & sub-menu"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-700 bg-slate-950 text-slate-200 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <MoreVertical className="h-5 w-5" />
            </button>

            <span className="font-display text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap">
              Smart Transportir
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">

            <PWAInstallButton
              variant="header"
              onInstalled={() =>
                showToast('Aplikasi Smart Transportir berhasil diinstall ke perangkat Anda!')
              }
            />

            <button
              type="button"
              onClick={() => {
                setEditingRitase(null);
                setDuplicatingRitase(null);
                navigateTo('tambah-ritase');
              }}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-500 whitespace-nowrap"
            >
              <PlusCircle className="h-4 w-4" />
              <span>Tambah Ritase</span>
            </button>
          </div>
        </div>
      </header>

      {/* Workspace Body: Left Sidebar + Main Viewport */}
      <div className="flex min-h-[calc(100vh-3.5rem)]">
        {/* Desktop Sidebar */}
        {sidebarOpenDesktop && (
          <aside className="no-print hidden lg:block w-64 shrink-0 border-r border-slate-800 bg-slate-900">
            <div className="sticky top-14 h-[calc(100vh-3.5rem)] overflow-y-auto">
              {sidebarContent}
            </div>
          </aside>
        )}

        {/* Mobile Drawer Sidebar (triggered by top-left 3 dots button) */}
        {sidebarOpenMobile && (
          <div className="no-print fixed inset-0 z-50 flex lg:hidden">
            <div
              className="fixed inset-0 bg-black/70 backdrop-blur-[1px]"
              onClick={() => setSidebarOpenMobile(false)}
              aria-hidden="true"
            />
            <aside className="relative z-10 h-full w-72 max-w-[85vw] border-r border-slate-800 bg-slate-900 shadow-2xl overflow-y-auto">
              {sidebarContent}
            </aside>
          </div>
        )}

        {/* Main Content */}
        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl space-y-5">
            {backupReminder && (
              <div className="no-print flex flex-col gap-3 rounded-xl border border-amber-500/40 bg-amber-950/30 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <div>
                    <p className="text-xs font-semibold text-amber-200">{backupReminder.title}</p>
                    <p className="mt-0.5 text-[11px] text-amber-300/80">{backupReminder.detail}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={openBackupModal}
                  className="inline-flex min-h-[34px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-100 hover:bg-amber-500/30"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Backup Sekarang</span>
                </button>
              </div>
            )}

            {activeMenu === 'dashboard' && (
              <DashboardTab
                vendors={db.vendors}
                clients={db.clients || []}
                ritase={db.ritase}
                notaAdjustments={db.notaAdjustments || {}}
                subMenu={dashboardSubMenu}
                appSettings={appSettings}
                onUpdateAppSettings={updateAppSettings}
                onChangeSubMenu={(sub) => setDashboardSubMenu(sub)}
                onGoToVendorNota={(vId) => {
                  setNotaVendorId(vId);
                  navigateTo('nota');
                }}
                onGoToUnreturnedSj={() => {
                  setRitaseSjFilter('belum');
                  navigateTo('daftar-ritase');
                }}
                onGoToTambahRitase={() => {
                  setEditingRitase(null);
                  setDuplicatingRitase(null);
                  navigateTo('tambah-ritase');
                }}
                onGoToProfitCair={() => navigateTo('profit-cair')}
                onAddNotaArchive={addNotaArchive}
                onMarkMultiplePusatPaid={markMultiplePusatPaid}
                onTogglePusatPaymentStatus={togglePusatPaymentStatus}
                onNotify={showToast}
              />
            )}

            {activeMenu === 'tambah-ritase' && (
              <TambahRitaseView
                vendors={db.vendors}
                clients={db.clients || []}
                ritase={db.ritase}
                editingRitase={editingRitase}
                duplicatingRitase={duplicatingRitase}
                onAddRitase={addRitase}
                onUpdateRitase={updateRitase}
                onAddRitasePhotos={addRitasePhotos}
                onOpenSjPhotos={openSjPhotosModal}
                onCancelEdit={() => {
                  setEditingRitase(null);
                  setDuplicatingRitase(null);
                }}
                onGoToDaftar={() => {
                  setEditingRitase(null);
                  setDuplicatingRitase(null);
                  navigateTo('daftar-ritase');
                }}
                onGoToVendors={() => navigateTo('vendor')}
                onNotify={showToast}
              />
            )}

            {activeMenu === 'daftar-ritase' && (
              <DaftarRitaseView
                mode="active"
                vendors={db.vendors}
                clients={db.clients || []}
                ritase={db.ritase}
                initialSjFilter={ritaseSjFilter}
                onGoToTambah={() => {
                  setEditingRitase(null);
                  setDuplicatingRitase(null);
                  navigateTo('tambah-ritase');
                }}
                onEditRitase={(r) => {
                  setDuplicatingRitase(null);
                  setEditingRitase(r);
                  setActiveMenu('tambah-ritase');
                }}
                onDuplicateRitase={(r) => {
                  setEditingRitase(null);
                  setDuplicatingRitase(r);
                  setActiveMenu('tambah-ritase');
                }}
                onOpenSjPhotos={openSjPhotosModal}
                onUpdateTimbangan={updateRitaseTimbangan}
                onDeleteRitase={deleteRitase}
                onToggleDocStatus={toggleDocStatus}
                onToggleVendorPaymentStatus={toggleVendorPaymentStatus}
                onTogglePusatPaymentStatus={togglePusatPaymentStatus}
                onNotify={showToast}
              />
            )}

            {activeMenu === 'ritase-selesai' && (
              <DaftarRitaseView
                mode="completed"
                vendors={db.vendors}
                clients={db.clients || []}
                ritase={db.ritase}
                initialSjFilter="all"
                onGoToTambah={() => {
                  setEditingRitase(null);
                  setDuplicatingRitase(null);
                  navigateTo('tambah-ritase');
                }}
                onEditRitase={(r) => {
                  setDuplicatingRitase(null);
                  setEditingRitase(r);
                  setActiveMenu('tambah-ritase');
                }}
                onDuplicateRitase={(r) => {
                  setEditingRitase(null);
                  setDuplicatingRitase(r);
                  setActiveMenu('tambah-ritase');
                }}
                onOpenSjPhotos={openSjPhotosModal}
                onUpdateTimbangan={updateRitaseTimbangan}
                onDeleteRitase={deleteRitase}
                onToggleDocStatus={toggleDocStatus}
                onToggleVendorPaymentStatus={toggleVendorPaymentStatus}
                onTogglePusatPaymentStatus={togglePusatPaymentStatus}
                onNotify={showToast}
              />
            )}

            {activeMenu === 'profit-cair' && (
              <ProfitCairTab
                vendors={db.vendors}
                clients={db.clients || []}
                ritase={db.ritase}
                onNotify={showToast}
              />
            )}

            {activeMenu === 'nota' && (
              <NotaVendorTab
                vendors={db.vendors}
                ritase={db.ritase}
                notaAdjustments={db.notaAdjustments || {}}
                selectedVendorIdProp={notaVendorId}
                preferredPrinter={appSettings.preferredPrinter}
                onSelectPrinter={(printerName) =>
                  updateAppSettings({ preferredPrinter: printerName })
                }
                onUpdateNotaAdjustment={updateNotaAdjustment}
                onMarkMultipleLunas={markMultipleRitaseLunas}
                onAddNotaArchive={addNotaArchive}
                onGoToUnreturnedSj={() => {
                  setRitaseSjFilter('belum');
                  navigateTo('daftar-ritase');
                }}
                onNotify={showToast}
              />
            )}

            {activeMenu === 'arsip-nota' && (
              <ArsipNotaTab
                archives={db.notaArchives || []}
                onDeleteArchive={deleteNotaArchive}
                onNotify={showToast}
              />
            )}

            {activeMenu === 'vendor' && (
              <VendorTab
                vendors={db.vendors}
                ritase={db.ritase}
                onAddVendor={addVendor}
                onUpdateVendor={updateVendor}
                onDeleteVendor={deleteVendor}
                onNotify={showToast}
              />
            )}

            {activeMenu === 'klien' && (
              <ClientTab
                clients={db.clients || []}
                ritase={db.ritase}
                onAddClient={addClient}
                onUpdateClient={updateClient}
                onDeleteClient={deleteClient}
                onNotify={showToast}
              />
            )}
          </div>
        </main>
      </div>

      {/* Modal Backup Data (Semua / Per Tanggal / Rentang Tanggal + Foto SJ) */}
      {backupModalOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-slate-800 bg-slate-900 p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-100">
                  Backup Data JSON (Lokal)
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  Pilih backup semua data, per tanggal tertentu, atau rentang tanggal. Saat di-restore ke HP/PC lain, data otomatis digabungkan tanpa double.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBackupModalOpen(false)}
                aria-label="Tutup modal backup"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Pilihan Cakupan Backup */}
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                <Calendar className="h-3.5 w-3.5 text-blue-400" />
                <span>Pilih Data yang Ingin Dibackup</span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setBackupScope('all');
                    setBackupFeedback(null);
                  }}
                  className={`min-h-[36px] rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    backupScope === 'all'
                      ? 'border-blue-500 bg-blue-600/20 text-blue-200'
                      : 'border-slate-800 bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                  }`}
                >
                  Semua Data
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBackupScope('single-date');
                    setBackupFeedback(null);
                  }}
                  className={`min-h-[36px] rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    backupScope === 'single-date'
                      ? 'border-blue-500 bg-blue-600/20 text-blue-200'
                      : 'border-slate-800 bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                  }`}
                >
                  Per Tanggal
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBackupScope('date-range');
                    setBackupFeedback(null);
                  }}
                  className={`min-h-[36px] rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    backupScope === 'date-range'
                      ? 'border-blue-500 bg-blue-600/20 text-blue-200'
                      : 'border-slate-800 bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                  }`}
                >
                  Dari – Sampai
                </button>
              </div>

              {backupScope === 'single-date' && (
                <div>
                  <label htmlFor="backup-single-date" className="block text-[11px] font-medium text-slate-400">
                    Pilih Tanggal Muat
                  </label>
                  <input
                    id="backup-single-date"
                    type="date"
                    value={backupSingleDate}
                    onChange={(e) => {
                      setBackupSingleDate(e.target.value);
                      setBackupFeedback(null);
                    }}
                    className="mt-1 w-full min-h-[38px] rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-xs text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  />
                </div>
              )}

              {backupScope === 'date-range' && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="backup-start-date" className="block text-[11px] font-medium text-slate-400">
                      Dari Tanggal
                    </label>
                    <input
                      id="backup-start-date"
                      type="date"
                      value={backupStartDate}
                      onChange={(e) => {
                        setBackupStartDate(e.target.value);
                        setBackupFeedback(null);
                      }}
                      className="mt-1 w-full min-h-[38px] rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-xs text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label htmlFor="backup-end-date" className="block text-[11px] font-medium text-slate-400">
                      Sampai Tanggal
                    </label>
                    <input
                      id="backup-end-date"
                      type="date"
                      value={backupEndDate}
                      onChange={(e) => {
                        setBackupEndDate(e.target.value);
                        setBackupFeedback(null);
                      }}
                      className="mt-1 w-full min-h-[38px] rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-xs text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                    />
                  </div>
                </div>
              )}

              <label className="flex items-center gap-2 pt-0.5 text-xs text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={backupIncludePhotos}
                  onChange={(e) => setBackupIncludePhotos(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-900 text-blue-500 focus:ring-blue-500"
                />
                <span>
                  Sertakan Foto Surat Jalan ({backupFilteredPreview.photoCount} foto)
                </span>
              </label>

              <div
                className={`rounded-lg border px-3 py-2 text-xs font-mono tabular-nums ${
                  isBackupEmptyForScope
                    ? 'border-amber-800/80 bg-amber-950/40 text-amber-300'
                    : 'border-slate-800 bg-slate-900 text-slate-200'
                }`}
              >
                {isBackupEmptyForScope ? (
                  <span>
                    Tidak ada ritase pada{' '}
                    {backupScope === 'single-date'
                      ? `tanggal ${formatTanggalPendek(backupFilteredPreview.fromDate)}`
                      : `${formatTanggalPendek(backupFilteredPreview.fromDate)} s/d ${formatTanggalPendek(backupFilteredPreview.toDate)}`}
                    .
                  </span>
                ) : (
                  <span>
                    Siap backup: {backupFilteredPreview.ritase.length} ritase ·{' '}
                    {backupFilteredPreview.vendors.length} vendor ·{' '}
                    {backupIncludePhotos ? backupFilteredPreview.photoCount : 0} foto SJ
                  </span>
                )}
              </div>
            </div>

            {backupFeedback && (
              <div
                className={`rounded-lg border px-3 py-2.5 text-xs leading-relaxed ${
                  backupFeedback.type === 'success'
                    ? 'border-emerald-700/80 bg-emerald-950/60 text-emerald-200'
                    : backupFeedback.type === 'error'
                      ? 'border-rose-700/80 bg-rose-950/60 text-rose-200'
                      : 'border-blue-700/80 bg-blue-950/60 text-blue-200'
                }`}
              >
                {backupFeedback.text}
              </div>
            )}

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={backupBusy || isBackupEmptyForScope}
                onClick={handleDownloadBackupFile}
                className="flex w-full min-h-[42px] items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-45"
              >
                <Download className="h-4 w-4 shrink-0" />
                <span>
                  {backupBusy
                    ? 'Menyiapkan File Backup...'
                    : 'Unduh / Simpan File (.json) ke HP & PC'}
                </span>
              </button>

              <button
                type="button"
                disabled={backupBusy || isBackupEmptyForScope}
                onClick={() => handleShareBackupFile()}
                className="flex w-full min-h-[40px] items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-950 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-45"
              >
                <Share2 className="h-4 w-4 shrink-0" />
                <span>Bagikan File (.json) ke WA / Drive / File</span>
              </button>

              <button
                type="button"
                disabled={backupBusy || isBackupEmptyForScope}
                onClick={handleCopyBackupJson}
                className="flex w-full min-h-[40px] items-center justify-center gap-2 rounded-lg border border-emerald-700 bg-emerald-950/70 px-4 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-900/60 disabled:opacity-45"
              >
                {copiedBackup ? (
                  <Check className="h-4 w-4 shrink-0 text-emerald-400" />
                ) : (
                  <Copy className="h-4 w-4 shrink-0" />
                )}
                <span>
                  {copiedBackup
                    ? 'Kode Backup Tersalin!'
                    : 'Salin Kode Backup (untuk WA / Pindah ke PC)'}
                </span>
              </button>

              <button
                type="button"
                disabled={isBackupEmptyForScope}
                onClick={() => setShowRawBackupText((prev) => !prev)}
                className="flex w-full min-h-[36px] items-center justify-center gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-4 py-1.5 text-[11px] font-medium text-slate-300 hover:bg-slate-800 disabled:opacity-45"
              >
                <FileCode2 className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {showRawBackupText
                    ? 'Sembunyikan Teks Kode JSON'
                    : 'Lihat / Pilih Manual Teks Kode JSON'}
                </span>
              </button>
            </div>

            {showRawBackupText && !isBackupEmptyForScope && (
              <div className="space-y-2 border-t border-slate-800 pt-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-300">
                    Kode Backup JSON (Manual):
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      rawBackupTextareaRef.current?.focus();
                      rawBackupTextareaRef.current?.select();
                      handleCopyBackupJson();
                    }}
                    className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
                  >
                    Pilih Semua &amp; Salin
                  </button>
                </div>
                <textarea
                  ref={rawBackupTextareaRef}
                  readOnly
                  rows={5}
                  value={buildBackupJsonString()}
                  onFocus={(e) => e.currentTarget.select()}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5 font-mono text-[10px] text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                />
              </div>
            )}

            <p className="text-[11px] leading-relaxed text-slate-400">
              Di HP Android, file tersimpan ke folder <strong className="text-slate-200">Documents/SmartTransportir/</strong> atau bisa dikirim lewat tombol Bagikan (WA / Drive / Bluetooth) lalu di-Restore dengan mode Anti-Double di PC.
            </p>
          </div>
        </div>
      )}

      {/* Modal Restore / Import Data (Anti-Double Merge atau Timpa Semua) */}
      {restoreModalOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-slate-800 bg-slate-900 p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-100">
                  Restore / Pindah Data
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  Pulihkan file backup <code className="text-slate-300">.json</code> (semua / per tanggal), kode JSON, atau file Excel <code className="text-slate-300">.xlsx</code>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRestoreModalOpen(false)}
                aria-label="Tutup modal restore"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Pilihan Mode Restore (Anti-Double vs Timpa Semua) */}
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 space-y-2">
              <div className="text-xs font-semibold text-slate-200">
                Mode Restore Data
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setRestoreMode('merge')}
                  className={`rounded-lg border p-2.5 text-left transition-colors ${
                    restoreMode === 'merge'
                      ? 'border-emerald-500 bg-emerald-950/60 text-emerald-100'
                      : 'border-slate-800 bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                  }`}
                >
                  <div className="text-xs font-bold">Gabungkan &amp; Anti-Double</div>
                  <div className="mt-0.5 text-[10px] leading-snug opacity-85">
                    Direkomendasikan. Tambah data baru &amp; perbarui yang sama tanpa menggandakan data lama.
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setRestoreMode('replace')}
                  className={`rounded-lg border p-2.5 text-left transition-colors ${
                    restoreMode === 'replace'
                      ? 'border-amber-500 bg-amber-950/60 text-amber-100'
                      : 'border-slate-800 bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                  }`}
                >
                  <div className="text-xs font-bold">Timpa Semua Data</div>
                  <div className="mt-0.5 text-[10px] leading-snug opacity-85">
                    Hapus seluruh data di perangkat ini lalu ganti penuh dengan isi file backup.
                  </div>
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex w-full min-h-[42px] items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
            >
              <Upload className="h-4 w-4 shrink-0" />
              <span>Pilih File Backup (.json)</span>
            </button>

            {/* Pindah Data via Excel (.xlsx) */}
            <div className="rounded-lg border border-emerald-800/60 bg-emerald-950/30 p-3.5 space-y-2.5">
              <div className="text-xs font-semibold text-emerald-300">
                Import dari Excel (.xlsx) — Ritase &amp; Nota Vendor
              </div>
              <p className="text-[11px] leading-relaxed text-slate-300">
                Mendukung file <strong className="text-white">Daftar-Ritase-*.xlsx</strong> dan{' '}
                <strong className="text-white">Nota-Pembayaran-*.xlsx</strong> (mengikuti Mode Restore di atas).
              </p>

              <button
                type="button"
                disabled={importingExcel}
                onClick={() => excelInputRef.current?.click()}
                className="flex w-full min-h-[40px] items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-600 disabled:opacity-50"
              >
                <FileSpreadsheet className="h-4 w-4 shrink-0" />
                <span>
                  {importingExcel ? 'Membaca File Excel...' : 'Pilih File Excel (.xlsx)'}
                </span>
              </button>
            </div>

            <div className="border-t border-slate-800 pt-3 space-y-2">
              <label htmlFor="restore-json-paste" className="block text-xs font-semibold text-slate-300">
                Atau Tempel Kode Backup JSON di Sini:
              </label>
              <textarea
                id="restore-json-paste"
                rows={3}
                value={restoreText}
                onChange={(e) => setRestoreText(e.target.value)}
                placeholder='{"app":"Smart Transportir","version":3,...}'
                className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5 font-mono text-[11px] text-slate-100 placeholder:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              />
              <button
                type="button"
                disabled={!restoreText.trim()}
                onClick={() => {
                  if (applyRestoreFromText(restoreText)) {
                    setRestoreModalOpen(false);
                    setRestoreText('');
                  }
                }}
                className="w-full min-h-[40px] rounded-lg border border-blue-600 bg-blue-950/70 px-4 py-2 text-xs font-semibold text-blue-200 hover:bg-blue-900/70 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                Pulihkan dari Kode yang Ditempel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Clear All Data */}
      {confirmClearOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[1px]"
          role="alertdialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
            <h3 className="text-base font-semibold text-slate-100">
              Kosongkan Semua Data &amp; Mulai dari Nol?
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-400">
              Semua data vendor dan ritase yang tersimpan di browser saat ini akan dikosongkan
              agar Anda bisa mulai memasukkan data operasional asli. Pastikan Anda sudah menekan{' '}
              <strong className="text-slate-100">Backup Data (JSON)</strong> jika masih ada data penting.
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmClearOpen(false)}
                className="inline-flex min-h-[40px] items-center justify-center rounded-lg border border-slate-700 bg-slate-950 px-4 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  clearAllData();
                  setConfirmClearOpen(false);
                  showToast('Semua data telah dikosongkan. Anda siap memulai dari nol.');
                }}
                className="inline-flex min-h-[40px] items-center justify-center rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-500"
              >
                Ya, Kosongkan Semua
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Foto Surat Jalan per Ritase */}
      <SjPhotoModal
        ritase={photoModalRitase}
        vendorName={
          photoModalRitase
            ? db.vendors.find((v) => v.id === photoModalRitase.vendorId)?.name || 'Vendor'
            : ''
        }
        photos={photoModalList}
        loading={photoModalLoading}
        onClose={() => setPhotoModalRitaseId(null)}
        onUploadFiles={handleUploadSjPhotos}
        onDeletePhoto={handleDeleteSjPhoto}
        onMarkDocLengkap={markDocLengkap}
        onNotify={showToast}
      />

      <OfflineIndicator />

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-4 right-4 z-[70] max-w-sm rounded-lg border border-slate-700 bg-slate-800 px-4 py-3 text-xs font-medium text-slate-100 shadow-2xl"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
