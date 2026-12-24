import React, { useEffect, useMemo, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  Archive,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  FileDown,
  FileSpreadsheet,
  Printer,
  RefreshCw,
} from 'lucide-react';
import {
  NotaAdjustment,
  NotaArchiveRecord,
  NotaVendorFilters,
  Ritase,
  Vendor,
} from '../types/transport';
import { exportNotaVendorExcel } from '../utils/excelExport';
import { exportNotaVendorPdf } from '../utils/pdfExport';
import {
  computeRitaseMetrics,
  formatRibuan,
  formatRp,
  formatTanggalPendek,
  formatUangJalanCell,
  getTodayIso,
} from '../utils/formatters';
import {
  type DesktopPrinter,
  getDesktopPrinters,
  isElectronDesktop,
  printCurrentPage,
  savePageAsPdf,
} from '../utils/printHelper';

interface NotaVendorTabProps {
  vendors: Vendor[];
  ritase: Ritase[];
  notaAdjustments: Record<string, NotaAdjustment>;
  selectedVendorIdProp?: string;
  filters?: NotaVendorFilters;
  onFiltersChange?: (next: NotaVendorFilters) => void;
  preferredPrinter?: string;
  onSelectPrinter?: (printerName: string) => void;
  onUpdateNotaAdjustment: (key: string, adj: NotaAdjustment) => void;
  onMarkMultipleLunas: (ids: string[]) => void;
  onAddNotaArchive?: (payload: Omit<NotaArchiveRecord, 'id' | 'createdAt'>) => NotaArchiveRecord;
  onGoToUnreturnedSj?: () => void;
  onNotify: (message: string) => void;
}

type NotaStatusFilter = 'unpaid' | 'paid' | 'all';

const DEFAULT_ADJ: NotaAdjustment = {
  biayaKartuGto: '0',
  tarifClaimPerKg: '0',
  tarifClaimPerRitase: {},
};

export function NotaVendorTab({
  vendors,
  ritase,
  notaAdjustments,
  selectedVendorIdProp,
  filters: externalFilters,
  onFiltersChange,
  preferredPrinter,
  onSelectPrinter,
  onUpdateNotaAdjustment,
  onMarkMultipleLunas,
  onAddNotaArchive,
  onGoToUnreturnedSj,
  onNotify,
}: NotaVendorTabProps) {
  const [localFilters, setLocalFilters] = useState<NotaVendorFilters>({
    vendorId: selectedVendorIdProp || vendors[0]?.id || 'all',
    dateFrom: '',
    dateTo: '',
    statusFilter: 'unpaid',
    excludedByVendor: {},
  });
  const activeFilters = externalFilters ?? localFilters;
  const { vendorId, dateFrom, dateTo, statusFilter, excludedByVendor } = activeFilters;
  const updateFilters = (patch: Partial<NotaVendorFilters>) => {
    const next = { ...activeFilters, ...patch };
    if (onFiltersChange) onFiltersChange(next);
    else setLocalFilters(next);
  };
  const setVendorId = (v: string) => updateFilters({ vendorId: v });
  const setDateFrom = (v: string) => updateFilters({ dateFrom: v });
  const setDateTo = (v: string) => updateFilters({ dateTo: v });
  const setStatusFilter = (v: NotaStatusFilter) => updateFilters({ statusFilter: v });
  const exclusionKey = vendorId || 'all';
  const excludedIds = useMemo(
    () => new Set(excludedByVendor[exclusionKey] || []),
    [excludedByVendor, exclusionKey]
  );
  const setExcludedForCurrentVendor = (nextSet: Set<string>) => {
    updateFilters({
      excludedByVendor: {
        ...excludedByVendor,
        [exclusionKey]: Array.from(nextSet),
      },
    });
  };

  const [copiedWa, setCopiedWa] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [confirmLunasOpen, setConfirmLunasOpen] = useState(false);
  const [printers, setPrinters] = useState<DesktopPrinter[]>([]);
  const [selectedPrinter, setSelectedPrinter] = useState<string>(preferredPrinter || '');

  const isDesktop = isElectronDesktop();
  const isNativeAndroid = Capacitor.isNativePlatform();

  const refreshPrinters = async () => {
    if (!isDesktop) return;
    const list = await getDesktopPrinters();
    setPrinters(list);
    if (list.length > 0 && !selectedPrinter) {
      const def = list.find((p) => p.isDefault) || list[0];
      if (def) {
        setSelectedPrinter(def.name);
        onSelectPrinter?.(def.name);
      }
    }
  };

  useEffect(() => {
    if (preferredPrinter) {
      setSelectedPrinter(preferredPrinter);
    }
  }, [preferredPrinter]);

  useEffect(() => {
    if (isDesktop) {
      void refreshPrinters();
    }
  }, [isDesktop]);

  useEffect(() => {
    if (!externalFilters && selectedVendorIdProp) {
      setLocalFilters((prev) => ({ ...prev, vendorId: selectedVendorIdProp }));
    }
  }, [selectedVendorIdProp, externalFilters]);

  useEffect(() => {
    if (!vendorId && vendors.length > 0) {
      updateFilters({ vendorId: vendors[0].id });
    }
  }, [vendors, vendorId]);

  const activeAdjKey = vendorId || 'all';
  const currentAdj: NotaAdjustment = notaAdjustments[activeAdjKey] || DEFAULT_ADJ;

  const setRitaseClaimTarif = (ritaseId: string, value: string) => {
    onUpdateNotaAdjustment(activeAdjKey, {
      ...currentAdj,
      tarifClaimPerRitase: {
        ...(currentAdj.tarifClaimPerRitase || {}),
        [ritaseId]: value,
      },
    });
  };

  const vendorMap = useMemo(() => {
    const map = new Map<string, Vendor>();
    for (const v of vendors) map.set(v.id, v);
    return map;
  }, [vendors]);

  const isAllVendors = vendorId === 'all';
  const selectedVendor = useMemo(
    () => (isAllVendors ? null : vendors.find((v) => v.id === vendorId) || null),
    [vendors, vendorId, isAllVendors]
  );

  const { filteredItems, pendingBongkarCount, pendingSjCount } = useMemo(() => {
    if (!vendorId) {
      return { filteredItems: [], pendingBongkarCount: 0, pendingSjCount: 0 };
    }
    const matched = ritase.filter((r) => {
      if (!isAllVendors && r.vendorId !== vendorId) return false;
      if (dateFrom && r.tanggalMuat < dateFrom) return false;
      if (dateTo && r.tanggalMuat > dateTo) return false;
      if (statusFilter === 'unpaid' && r.vendorPaymentStatus !== 'Belum Lunas') return false;
      if (statusFilter === 'paid' && r.vendorPaymentStatus !== 'Lunas') return false;
      return true;
    });

    const selesaiBongkar = matched.filter((r) => computeRitaseMetrics(r).isSelesaiBongkar);
    const ready = selesaiBongkar
      .filter((r) => r.docStatus === 'SJ & Tiket Timbang Lengkap')
      .sort((a, b) => a.tanggalMuat.localeCompare(b.tanggalMuat));

    return {
      filteredItems: ready,
      pendingBongkarCount: matched.length - selesaiBongkar.length,
      pendingSjCount: selesaiBongkar.length - ready.length,
    };
  }, [ritase, vendorId, isAllVendors, dateFrom, dateTo, statusFilter]);

  const selectedItems = useMemo(
    () => filteredItems.filter((r) => !excludedIds.has(r.id)),
    [filteredItems, excludedIds]
  );

  const toggleItemSelection = (id: string) => {
    const next = new Set(excludedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setExcludedForCurrentVendor(next);
  };

  const toggleAllSelection = () => {
    const allSelected =
      filteredItems.length > 0 && selectedItems.length === filteredItems.length;
    if (allSelected) {
      setExcludedForCurrentVendor(new Set(filteredItems.map((r) => r.id)));
    } else {
      setExcludedForCurrentVendor(new Set());
    }
  };

  const totals = useMemo(() => {
    let totalTonase = 0;
    let totalJumlahOngkos = 0;
    let totalUangJalan = 0;
    let totalGto = 0;
    let unpaidCount = 0;
    const gtoItems: { r: Ritase; biayaKartuGto: number }[] = [];

    const ritaseDetails = selectedItems.map((r) => {
      const m = computeRitaseMetrics(r);
      totalTonase += r.beratBongkarKg || 0;
      totalJumlahOngkos += m.jumlahOngkosVendor;
      totalUangJalan += m.uangJalanVendor;
      totalGto += m.biayaKartuGto;
      if (m.biayaKartuGto > 0) {
        gtoItems.push({ r, biayaKartuGto: m.biayaKartuGto });
      }
      if (r.vendorPaymentStatus === 'Belum Lunas') {
        unpaidCount += 1;
      }

      const beratMuatKg = r.beratMuatKg || 0;
      const beratBongkarKg = r.beratBongkarKg || 0;
      const susutAktualKg =
        beratMuatKg > 0 && beratBongkarKg > 0
          ? Math.max(0, beratMuatKg - beratBongkarKg)
          : 0;
      const susutPersen =
        beratMuatKg > 0 && beratBongkarKg > 0
          ? (susutAktualKg / beratMuatKg) * 100
          : 0;

      // Toleransi susut sesuai persentase masing-masing ritase (default 0,3%)
      const toleransiPersen = m.toleransiSusutPersen;
      const toleransiKg = beratMuatKg > 0 ? beratMuatKg * (toleransiPersen / 100) : 0;
      const susutKenaClaimKg =
        beratMuatKg > 0 ? Math.max(0, susutAktualKg - toleransiKg) : 0;
      const kenaClaim = susutKenaClaimKg > 0;

      const perRitaseTarif = currentAdj.tarifClaimPerRitase?.[r.id];
      const defaultNotaTarif =
        currentAdj.tarifClaimPerKg && Number(currentAdj.tarifClaimPerKg) > 0
          ? currentAdj.tarifClaimPerKg
          : undefined;
      const ritaseSavedTarif =
        (r.hargaClaimSusutPerKg || 0) > 0 ? String(r.hargaClaimSusutPerKg) : undefined;
      const tarifStr = perRitaseTarif ?? defaultNotaTarif ?? ritaseSavedTarif ?? '0';
      const hargaClaimPerKg = Math.max(0, Number(tarifStr) || 0);
      const claimSusutRp = kenaClaim ? Math.round(susutKenaClaimKg * hargaClaimPerKg) : 0;

      return {
        r,
        beratMuatKg,
        beratBongkarKg,
        susutAktualKg,
        susutPersen,
        toleransiPersen,
        toleransiKg,
        susutKenaClaimKg,
        kenaClaim,
        tarifStr,
        hargaClaimPerKg,
        claimSusutRp,
      };
    });

    const claimItems = ritaseDetails.filter((d) => d.kenaClaim);
    const adaClaim = claimItems.length > 0;
    const totalSusutKenaClaimKg = claimItems.reduce((sum, d) => sum + d.susutKenaClaimKg, 0);
    const totalClaimSusutRp = claimItems.reduce((sum, d) => sum + d.claimSusutRp, 0);

    const gtoVal = totalGto;
    const kekuranganPembayaran = totalJumlahOngkos - gtoVal - totalClaimSusutRp - totalUangJalan;

    return {
      ritaseDetails,
      claimItems,
      adaClaim,
      totalSusutKenaClaimKg,
      totalClaimSusutRp,
      totalTonase,
      totalJumlahOngkos,
      totalUangJalan,
      gtoVal,
      gtoItems,
      kekuranganPembayaran,
      unpaidCount,
    };
  }, [selectedItems, currentAdj]);

  const formatKgDesimal = (val: number) =>
    val.toLocaleString('id-ID', {
      minimumFractionDigits: val % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    });

  const formatPersenLabel = (val: number) =>
    String(Number(val.toFixed(2))).replace('.', ',');

  const handleCopyWhatsApp = async () => {
    const vendorLabel = isAllVendors
      ? 'Semua Vendor (Rekap Gabungan)'
      : selectedVendor?.name || '-';
    const paymentLabel = isAllVendors
      ? 'Sesuai rekening masing-masing vendor'
      : selectedVendor?.paymentInfo || '-';

    const periodeText =
      dateFrom || dateTo
        ? `${dateFrom ? formatTanggalPendek(dateFrom) : 'Awal'} s/d ${
            dateTo ? formatTanggalPendek(dateTo) : 'Sekarang'
          }`
        : 'Semua Tanggal';

    const lines: string[] = [
      '*RINCIAN ONGKOS PEMBAYARAN*',
      `Vendor: *${vendorLabel}*`,
      `Periode: ${periodeText}`,
      `Status Data: ${
        statusFilter === 'unpaid'
          ? 'Belum Lunas'
          : statusFilter === 'paid'
          ? 'Arsip Lunas'
          : 'Semua Data'
      }`,
      '',
      '*Daftar Ritase:*',
    ];

    selectedItems.forEach((r, idx) => {
      const m = computeRitaseMetrics(r);
      const vPrefix = isAllVendors ? `[${vendorMap.get(r.vendorId)?.name || 'Vendor'}] ` : '';
      const extras: string[] = [];
      if (m.uangJalanVendor > 0) extras.push(`DP: ${formatRp(m.uangJalanVendor)}`);
      if (m.biayaKartuGto > 0) extras.push(`GTO: ${formatRp(m.biayaKartuGto)}`);
      lines.push(
        `${idx + 1}. ${vPrefix}${formatTanggalPendek(r.tanggalMuat)} | ${r.nopol} (${r.namaSopir}) | ${
          r.jenisMuatan
        } | ${r.lokasiMuat} -> ${r.lokasiBongkar} | ${formatRibuan(
          r.beratBongkarKg
        )} Kg x ${formatRp(r.hargaJualVendorPerKg)} = ${formatRp(m.jumlahOngkosVendor)}${
          extras.length > 0 ? ` (${extras.join(', ')})` : ''
        }`
      );
    });

    lines.push('');
    lines.push(`Total Tonase: ${formatRibuan(totals.totalTonase)} Kg`);
    lines.push(`Total Ongkos Angkutan: ${formatRp(totals.totalJumlahOngkos)}`);
    if (totals.gtoVal > 0) {
      const gtoDetailText = totals.gtoItems
        .map((g) =>
          totals.gtoItems.length > 1
            ? `${g.r.nopol} (${formatTanggalPendek(g.r.tanggalMuat)}: ${formatRp(g.biayaKartuGto)})`
            : `${g.r.nopol} · ${formatTanggalPendek(g.r.tanggalMuat)}`
        )
        .join(' | ');
      lines.push(`Biaya Kartu GTO (${gtoDetailText}): -${formatRp(totals.gtoVal)}`);
    }
    if (totals.adaClaim) {
      lines.push(
        `Total Claim Susut Timbangan (${totals.claimItems.length} Ritase): -${formatRp(
          totals.totalClaimSusutRp
        )}`
      );
    }
    lines.push(`DP / Uang Jalan: -${formatRp(totals.totalUangJalan)}`);
    lines.push(`*Kekurangan Pembayaran (Total Transfer): ${formatRp(totals.kekuranganPembayaran)}*`);

    if (totals.adaClaim) {
      lines.push('');
      lines.push('*Rincian Claim Susut (Khusus Ritase Melebihi Toleransi):*');
      totals.claimItems.forEach((item, idx) => {
        lines.push(
          `${idx + 1}. ${formatTanggalPendek(item.r.tanggalMuat)} | ${item.r.nopol} | ${
            item.r.jenisMuatan
          } | Muat ${formatRibuan(item.beratMuatKg)} Kg -> Bongkar ${formatRibuan(
            item.beratBongkarKg
          )} Kg | Susut ${formatRibuan(item.susutAktualKg)} Kg (${item.susutPersen.toFixed(
            2
          )}%) | Tol ${formatPersenLabel(item.toleransiPersen)}%: ${formatKgDesimal(
            item.toleransiKg
          )} Kg | Kena Claim ${formatKgDesimal(item.susutKenaClaimKg)} Kg x ${formatRp(
            item.hargaClaimPerKg
          )} = ${formatRp(item.claimSusutRp)}`
        );
      });
    }

    lines.push('');
    lines.push(`*Pembayaran:* ${paymentLabel}`);

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedWa(true);
      onNotify('Teks ringkasan WhatsApp berhasil disalin.');
      setTimeout(() => setCopiedWa(false), 2500);
    } catch {
      onNotify('Gagal menyalin otomatis. Silakan periksa izin clipboard browser.');
    }
  };

  const saveVendorArchive = (statusLabel: string) => {
    if (!onAddNotaArchive || selectedItems.length === 0) return;
    const vendorLabel = isAllVendors
      ? 'Semua Vendor (Rekap Gabungan)'
      : selectedVendor?.name || '-';
    const paymentLabel = isAllVendors
      ? 'Sesuai rekening masing-masing vendor'
      : selectedVendor?.paymentInfo || '-';
    const periodeLabel =
      dateFrom || dateTo
        ? `${dateFrom ? formatTanggalPendek(dateFrom) : 'Awal'} s/d ${
            dateTo ? formatTanggalPendek(dateTo) : 'Sekarang'
          }`
        : 'Semua Tanggal';
    const nomorNota = `VND-${getTodayIso().replace(/-/g, '')}-${Math.random()
      .toString(36)
      .slice(2, 5)
      .toUpperCase()}`;

    onAddNotaArchive({
      nomorNota,
      type: 'vendor',
      partyId: vendorId,
      partyName: vendorLabel,
      partyPaymentInfo: paymentLabel,
      periodeLabel,
      statusLabel,
      totalRitase: selectedItems.length,
      totalTonaseKg: totals.totalTonase,
      totalBruto: totals.totalJumlahOngkos,
      totalUangJalan: totals.totalUangJalan,
      totalGto: totals.gtoVal,
      totalClaim: totals.totalClaimSusutRp,
      totalBersih: totals.kekuranganPembayaran,
      items: totals.ritaseDetails.map((d) => {
        const m = computeRitaseMetrics(d.r);
        return {
          ritaseId: d.r.id,
          tanggalMuat: d.r.tanggalMuat,
          nopol: d.r.nopol,
          namaSopir: d.r.namaSopir,
          vendorName: vendorMap.get(d.r.vendorId)?.name,
          jenisMuatan: d.r.jenisMuatan,
          lokasiMuat: d.r.lokasiMuat,
          lokasiBongkar: d.r.lokasiBongkar,
          beratBongkarKg: d.r.beratBongkarKg,
          tarifPerKg: d.r.hargaJualVendorPerKg,
          ongkosBruto: m.jumlahOngkosVendor,
          uangJalan: m.uangJalanVendor,
          biayaKartuGto: m.biayaKartuGto,
          claimSusutRp: d.claimSusutRp,
        };
      }),
    });
    return nomorNota;
  };

  const handleConfirmMarkAllLunas = () => {
    const unpaidIds = selectedItems
      .filter((r) => r.vendorPaymentStatus === 'Belum Lunas')
      .map((r) => r.id);
    const noNota = saveVendorArchive('LUNAS');
    onMarkMultipleLunas(unpaidIds);
    setConfirmLunasOpen(false);
    onNotify(
      noNota
        ? `${unpaidIds.length} ritase ditandai LUNAS & disimpan ke Riwayat Arsip (${noNota}).`
        : `${unpaidIds.length} item ritase pada nota ini ditandai LUNAS. Seluruh data dan angkanya tetap tersimpan utuh di arsip.`
    );
  };

  const handleExportExcel = async () => {
    if (selectedItems.length === 0 || exportingExcel) return;
    setExportingExcel(true);
    try {
      const vendorLabel = isAllVendors
        ? 'Semua Vendor (Rekap Gabungan)'
        : selectedVendor?.name || '-';
      const paymentLabel = isAllVendors
        ? 'Sesuai rekening masing-masing vendor pada Master Data'
        : selectedVendor?.paymentInfo || '-';
      const periodeLabel =
        dateFrom || dateTo
          ? `${dateFrom ? formatTanggalPendek(dateFrom) : 'Awal'} s/d ${
              dateTo ? formatTanggalPendek(dateTo) : 'Sekarang'
            }`
          : 'Semua Tanggal';
      const statusLabel =
        statusFilter === 'unpaid'
          ? 'Belum Lunas'
          : statusFilter === 'paid'
          ? 'Arsip Lunas'
          : 'Semua Data';

      const fileName = await exportNotaVendorExcel({
        vendorName: vendorLabel,
        paymentInfo: paymentLabel,
        periodeLabel,
        statusLabel,
        isAllVendors,
        vendorMap,
        items: selectedItems,
        claimItems: totals.claimItems,
        totalTonase: totals.totalTonase,
        totalJumlahOngkos: totals.totalJumlahOngkos,
        totalUangJalan: totals.totalUangJalan,
        gtoVal: totals.gtoVal,
        gtoItems: totals.gtoItems.map((g) => ({
          nopol: g.r.nopol,
          tanggalMuat: g.r.tanggalMuat,
          biayaKartuGto: g.biayaKartuGto,
        })),
        adaClaim: totals.adaClaim,
        claimCount: totals.claimItems.length,
        totalClaimSusutRp: totals.totalClaimSusutRp,
        kekuranganPembayaran: totals.kekuranganPembayaran,
      });
      onNotify(`File Excel ${fileName} berhasil dibuat.`);
    } catch {
      onNotify('Gagal membuat file Excel. Silakan coba lagi.');
    } finally {
      setExportingExcel(false);
    }
  };

  const handleExportPdf = async () => {
    if (selectedItems.length === 0 || exportingPdf) return;
    setExportingPdf(true);
    try {
      const vendorLabel = isAllVendors
        ? 'Semua Vendor (Rekap Gabungan)'
        : selectedVendor?.name || '-';
      const paymentLabel = isAllVendors
        ? 'Sesuai rekening masing-masing vendor pada Master Data'
        : selectedVendor?.paymentInfo || '-';
      const periodeLabel =
        dateFrom || dateTo
          ? `${dateFrom ? formatTanggalPendek(dateFrom) : 'Awal'} s/d ${
              dateTo ? formatTanggalPendek(dateTo) : 'Sekarang'
            }`
          : 'Semua Tanggal';
      const statusLabel =
        statusFilter === 'unpaid'
          ? 'Belum Lunas'
          : statusFilter === 'paid'
          ? 'Arsip Lunas'
          : 'Semua Data';

      const res = await exportNotaVendorPdf({
        vendorName: vendorLabel,
        paymentInfo: paymentLabel,
        periodeLabel,
        statusLabel,
        isAllVendors,
        vendorMap,
        items: selectedItems,
        claimItems: totals.claimItems,
        totalTonase: totals.totalTonase,
        totalJumlahOngkos: totals.totalJumlahOngkos,
        totalUangJalan: totals.totalUangJalan,
        gtoVal: totals.gtoVal,
        gtoItems: totals.gtoItems.map((g) => ({
          nopol: g.r.nopol,
          tanggalMuat: g.r.tanggalMuat,
          biayaKartuGto: g.biayaKartuGto,
        })),
        adaClaim: totals.adaClaim,
        claimCount: totals.claimItems.length,
        totalClaimSusutRp: totals.totalClaimSusutRp,
        kekuranganPembayaran: totals.kekuranganPembayaran,
      });

      if (res.sharedOnNative) {
        onNotify(
          res.savedDocumentsPath
            ? `PDF tersimpan di ${res.savedDocumentsPath} & siap dibagikan/dicetak.`
            : `File PDF ${res.fileName} siap disimpan atau dibagikan.`
        );
      } else {
        onNotify(`File PDF ${res.fileName} berhasil diunduh.`);
      }
    } catch {
      onNotify('Gagal membuat file PDF. Silakan coba lagi.');
    } finally {
      setExportingPdf(false);
    }
  };

  const colSpanCount = isAllVendors ? 8 : 7;

  return (
    <div className="space-y-6">
      {/* Control Panel (Dark UI, Hidden when printing) */}
      <div className="no-print space-y-5">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-stone-900 dark:text-zinc-100 sm:text-2xl">
            Cetak Rincian Pembayaran Vendor
          </h1>
          <p className="mt-1 text-sm text-stone-500 dark:text-zinc-400">
            Biaya Kartu GTO &amp; Claim Susut otomatis mengikuti data per ritase — barisnya hanya muncul di nota jika ada tagihan GTO atau susut melewati batas toleransi.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Filter Laporan */}
          <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 lg:col-span-6">
            <h2 className="text-sm font-semibold text-stone-900 dark:text-zinc-100 border-b border-stone-200 dark:border-zinc-800 pb-2.5">
              Filter Laporan Nota
            </h2>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="nota-vendor" className="block text-xs font-semibold text-stone-700 dark:text-zinc-300">
                  Pilih Vendor
                </label>
                <select
                  id="nota-vendor"
                  value={vendorId}
                  onChange={(e) => setVendorId(e.target.value)}
                  className="mt-1.5 w-full min-h-[42px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 text-sm font-medium text-stone-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                >
                  <option value="all">Semua Vendor (Rekap Gabungan)</option>
                  {vendors.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="nota-from" className="block text-xs font-semibold text-stone-700 dark:text-zinc-300">
                  Dari Tanggal Muat
                </label>
                <input
                  id="nota-from"
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="mt-1.5 w-full min-h-[40px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 font-mono text-sm text-stone-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                />
              </div>

              <div>
                <label htmlFor="nota-to" className="block text-xs font-semibold text-stone-700 dark:text-zinc-300">
                  Sampai Tanggal Muat
                </label>
                <input
                  id="nota-to"
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="mt-1.5 w-full min-h-[40px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 font-mono text-sm text-stone-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                />
              </div>

              <div className="sm:col-span-2 flex flex-col gap-2 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <label htmlFor="nota-status" className="block text-xs font-semibold text-stone-700 dark:text-zinc-300">
                    Filter Status Data
                  </label>
                  <select
                    id="nota-status"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as NotaStatusFilter)}
                    className="mt-1.5 w-full min-h-[40px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 text-sm text-stone-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                  >
                    <option value="unpaid">Hanya yang Belum Lunas (Default)</option>
                    <option value="paid">Arsip yang Sudah Lunas (Cetak Ulang)</option>
                    <option value="all">Semua (Belum Lunas + Arsip Lunas)</option>
                  </select>
                </div>
                {(dateFrom || dateTo || statusFilter !== 'unpaid' || excludedIds.size > 0) && (
                  <button
                    type="button"
                    onClick={() => {
                      updateFilters({
                        dateFrom: '',
                        dateTo: '',
                        statusFilter: 'unpaid',
                        excludedByVendor: {
                          ...excludedByVendor,
                          [exclusionKey]: [],
                        },
                      });
                    }}
                    className="min-h-[40px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 text-xs font-medium text-stone-700 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800 whitespace-nowrap"
                  >
                    Reset Filter
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Potongan Khusus Nota Ini */}
          <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 lg:col-span-6">
            <div className="flex items-center justify-between border-b border-stone-200 dark:border-zinc-800 pb-2.5">
              <h2 className="text-sm font-semibold text-stone-900 dark:text-zinc-100">
                Potongan Khusus Nota Ini
              </h2>
              <button
                type="button"
                onClick={() => onUpdateNotaAdjustment(activeAdjKey, DEFAULT_ADJ)}
                className="text-[11px] font-medium text-stone-500 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-100"
              >
                Reset Harga Claim
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {/* Ringkasan Kartu GTO otomatis dari masing-masing ritase */}
              <div
                className={`rounded-lg border p-3.5 text-xs ${
                  totals.gtoVal > 0
                    ? 'border-teal-200 bg-teal-50'
                    : 'border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-zinc-950/80'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-stone-800 dark:text-zinc-200">
                    Biaya Kartu GTO (Dari Data Ritase)
                  </span>
                  <span
                    className={`font-mono font-bold tabular-nums ${
                      totals.gtoVal > 0 ? 'text-teal-800' : 'text-stone-500 dark:text-zinc-400'
                    }`}
                  >
                    {totals.gtoVal > 0 ? formatRp(totals.gtoVal) : 'Tidak Ada'}
                  </span>
                </div>
                {totals.gtoVal > 0 ? (
                  <div className="mt-2 space-y-1 border-t border-blue-800/40 pt-2 text-[11px] text-stone-700 dark:text-zinc-300">
                    {totals.gtoItems.map((g) => (
                      <div key={`gto-${g.r.id}`} className="flex justify-between gap-2 font-mono">
                        <span>
                          {formatTanggalPendek(g.r.tanggalMuat)} · {g.r.nopol}
                        </span>
                        <span className="text-teal-900">{formatRp(g.biayaKartuGto)}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-1 text-[11px] text-stone-500 dark:text-zinc-400">
                    Tidak ada ritase yang memakai Kartu GTO. Baris GTO otomatis disembunyikan dari Nota.
                  </p>
                )}
              </div>

              {/* Harga Claim Susut Default Nota + Status Toleransi Susut Per Ritase */}
              <div
                className={`rounded-lg border p-3.5 space-y-3 ${
                  totals.adaClaim
                    ? 'border-amber-300 dark:border-amber-700/80 bg-amber-50/80 dark:bg-amber-950/40'
                    : 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/45'
                }`}
              >
                <div>
                  <label
                    htmlFor="nota-default-harga-claim"
                    className="block text-xs font-semibold text-stone-800 dark:text-zinc-200"
                  >
                    Harga Claim Susut per Kg (Default Nota Ini)
                  </label>
                  <input
                    id="nota-default-harga-claim"
                    type="number"
                    min={0}
                    step="100"
                    value={
                      currentAdj.tarifClaimPerKg && currentAdj.tarifClaimPerKg !== '0'
                        ? currentAdj.tarifClaimPerKg
                        : ''
                    }
                    onChange={(e) =>
                      onUpdateNotaAdjustment(activeAdjKey, {
                        ...currentAdj,
                        tarifClaimPerKg: e.target.value,
                      })
                    }
                    placeholder="Masukkan harga barang/Kg (misal: 8000)"
                    className="mt-1.5 w-full min-h-[38px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-1.5 font-mono text-sm text-stone-900 dark:text-zinc-100 tabular-nums placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
                  />
                  <p className="mt-1 text-[11px] text-stone-500 dark:text-zinc-400">
                    Otomatis dipakai untuk ritase yang susutnya melewati batas toleransi (bisa juga diisi berbeda per nopol jika muncul di bawah).
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 dark:border-zinc-800 pt-2.5 text-xs">
                  <span className="font-semibold text-stone-800 dark:text-zinc-200">
                    Pengecekan Susut Per Nopol / Ritase
                  </span>
                  <span
                    className={`font-mono font-semibold ${
                      totals.adaClaim ? 'text-amber-800 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {totals.claimItems.length} / {filteredItems.length} ritase kena claim
                  </span>
                </div>

                {totals.adaClaim ? (
                  <div className="border-t border-amber-700/40 pt-3 space-y-3">
                    {totals.claimItems.map((item) => (
                      <div
                        key={`claim-input-${item.r.id}`}
                        className="rounded-lg border border-amber-700/50 bg-stone-50 dark:bg-zinc-950/80 p-3 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-amber-800 dark:text-amber-300">
                            {formatTanggalPendek(item.r.tanggalMuat)} · {item.r.nopol} ·{' '}
                            {item.r.jenisMuatan}
                          </span>
                          <span className="font-mono font-bold text-amber-900 dark:text-amber-200 tabular-nums">
                            {formatRp(item.claimSusutRp)}
                          </span>
                        </div>

                        <div className="grid grid-cols-3 gap-2 text-[11px] text-stone-500 dark:text-zinc-400 font-mono tabular-nums">
                          <div>
                            Muat: <span className="text-stone-800 dark:text-zinc-200">{formatRibuan(item.beratMuatKg)} Kg</span>
                          </div>
                          <div>
                            Susut:{' '}
                            <span className="text-amber-800 dark:text-amber-300">
                              {formatRibuan(item.susutAktualKg)} Kg ({item.susutPersen.toFixed(2)}%)
                            </span>
                          </div>
                          <div>
                            Tol {formatPersenLabel(item.toleransiPersen)}%:{' '}
                            <span className="text-stone-800 dark:text-zinc-200">{formatKgDesimal(item.toleransiKg)} Kg</span>
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor={`nota-harga-claim-${item.r.id}`}
                            className="block text-xs font-semibold text-stone-800 dark:text-zinc-200"
                          >
                            Harga Barang per Kg untuk Claim ({item.r.nopol})
                          </label>
                          <input
                            id={`nota-harga-claim-${item.r.id}`}
                            type="number"
                            min={0}
                            step="100"
                            value={item.tarifStr}
                            onChange={(e) => setRitaseClaimTarif(item.r.id, e.target.value)}
                            placeholder="Masukkan harga barang per kg..."
                            className="mt-1 w-full min-h-[38px] rounded-lg border border-amber-300/60 bg-stone-50 dark:bg-zinc-950/80 px-3 py-1.5 font-mono text-sm text-stone-900 dark:text-zinc-100 tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
                          />
                          <p className="mt-1 text-[11px] text-stone-500 dark:text-zinc-400 font-mono tabular-nums">
                            ({formatRibuan(item.susutAktualKg)} − {formatKgDesimal(item.toleransiKg)}) Kg ={' '}
                            {formatKgDesimal(item.susutKenaClaimKg)} Kg × {formatRp(item.hargaClaimPerKg)} ={' '}
                            {formatRp(item.claimSusutRp)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    Semua ritase pada filter ini berada dalam batas toleransi susut. Baris &amp; rincian claim susut tidak ditampilkan di Nota.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Info ritase belum bongkar atau SJ belum balik */}
        {(pendingBongkarCount > 0 || pendingSjCount > 0) && (
          <div className="space-y-2">
            {pendingBongkarCount > 0 && (
              <div className="rounded-xl border border-amber-300 dark:border-amber-700/80 bg-amber-50 dark:bg-amber-950/45 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
                Ada <strong className="text-amber-900 dark:text-amber-200">{pendingBongkarCount} ritase</strong> sesuai filter ini yang{' '}
                <strong className="text-amber-900 dark:text-amber-200">belum diisi Berat Bongkar</strong> (masih di jalan), sehingga belum dimasukkan ke rincian nota agar tagihan tidak salah hitung.
              </div>
            )}
            {pendingSjCount > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 dark:border-amber-700/80 bg-amber-50 dark:bg-amber-950/45 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
                <span>
                  Ada <strong className="text-amber-900 dark:text-amber-200">{pendingSjCount} ritase</strong> sudah bongkar tetapi{' '}
                  <strong className="text-amber-900 dark:text-amber-200">Surat Jalan belum balik (belum lengkap)</strong>, sehingga belum dimasukkan ke nota/tagihan vendor.
                </span>
                {onGoToUnreturnedSj && (
                  <button
                    type="button"
                    onClick={onGoToUnreturnedSj}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber-300/70 bg-amber-100 dark:bg-amber-900/45 px-2.5 py-1 text-xs font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-800/60"
                  >
                    Cek SJ Belum Balik
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Action Buttons Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-5 py-4">
          <div className="text-xs text-stone-500 dark:text-zinc-400">
            Dipilih <strong className="text-stone-900 dark:text-zinc-100">{selectedItems.length}/{filteredItems.length}</strong> ritase
            {totals.unpaidCount > 0 && (
              <span>
                {' '}
                (<strong className="text-amber-700 dark:text-amber-400">{totals.unpaidCount}</strong> belum lunas)
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={totals.unpaidCount === 0}
              onClick={() => setConfirmLunasOpen(true)}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-emerald-300 dark:border-emerald-700/80 bg-emerald-50 dark:bg-emerald-950/45 px-4 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400 transition-colors hover:bg-emerald-100 dark:hover:bg-emerald-900/60 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
            >
              <CheckCircle2 className="h-4 w-4" />
              Tandai Terpilih LUNAS ({totals.unpaidCount})
            </button>

            {onAddNotaArchive && (
              <button
                type="button"
                disabled={selectedItems.length === 0}
                onClick={() => {
                  const noNota = saveVendorArchive(
                    statusFilter === 'paid' ? 'Arsip Lunas' : 'Diterbitkan / Belum Lunas'
                  );
                  if (noNota) {
                    onNotify(`Nota Vendor disimpan ke Riwayat Arsip (${noNota}).`);
                  }
                }}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3.5 py-2 text-xs font-semibold text-stone-800 dark:text-zinc-200 transition-colors hover:bg-stone-100 dark:hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
              >
                <Archive className="h-4 w-4" />
                Simpan Arsip
              </button>
            )}

            <button
              type="button"
              disabled={selectedItems.length === 0}
              onClick={handleCopyWhatsApp}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-4 py-2 text-xs font-semibold text-stone-800 dark:text-zinc-200 transition-colors hover:bg-stone-100 dark:hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
            >
              {copiedWa ? (
                <Check className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
              {copiedWa ? 'Teks WA Tersalin' : 'Salin Teks Ringkasan WA'}
            </button>

            <button
              type="button"
              disabled={filteredItems.length === 0 || exportingExcel}
              onClick={handleExportExcel}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-emerald-600 bg-emerald-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
            >
              <FileSpreadsheet className="h-4 w-4" />
              {exportingExcel ? 'Menyiapkan Excel...' : 'Cetak / Download Excel (.xlsx)'}
            </button>

            {isDesktop ? (
              <>
                <div className="flex items-center gap-1.5 rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-2.5 py-1">
                  <select
                    aria-label="Pilih Printer"
                    value={selectedPrinter}
                    onChange={(e) => {
                      setSelectedPrinter(e.target.value);
                      onSelectPrinter?.(e.target.value);
                    }}
                    className="max-w-[190px] bg-transparent py-1 text-xs text-stone-800 dark:text-zinc-200 focus:outline-none"
                  >
                    {printers.length === 0 ? (
                      <option value="" className="bg-white dark:bg-zinc-900">
                        Printer Default Windows
                      </option>
                    ) : (
                      printers.map((p) => (
                        <option key={p.name} value={p.name} className="bg-white dark:bg-zinc-900">
                          {p.displayName}
                          {p.isDefault ? ' (Default)' : ''}
                        </option>
                      ))
                    )}
                  </select>
                  <button
                    type="button"
                    onClick={() => void refreshPrinters()}
                    title="Muat ulang daftar printer"
                    aria-label="Muat ulang daftar printer"
                    className="rounded p-1 text-stone-500 dark:text-zinc-400 hover:bg-stone-100 dark:hover:bg-zinc-800 hover:text-stone-900 dark:hover:text-zinc-100"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                </div>

                {selectedPrinter && (
                  <button
                    type="button"
                    disabled={filteredItems.length === 0}
                    onClick={() =>
                      void printCurrentPage({
                        deviceName: selectedPrinter,
                        silent: true,
                        onNotify,
                      })
                    }
                    className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
                  >
                    <Printer className="h-4 w-4" />
                    Print Langsung
                  </button>
                )}

                <button
                  type="button"
                  disabled={filteredItems.length === 0}
                  onClick={() =>
                    savePageAsPdf(
                      `Nota-Vendor-${(selectedVendor?.name || 'Semua').replace(/\s+/g, '-')}-${getTodayIso()}.pdf`,
                      onNotify
                    )
                  }
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-teal-300 bg-teal-50 px-4 py-2 text-xs font-semibold text-teal-900 transition-colors hover:bg-teal-100 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
                >
                  <FileDown className="h-4 w-4" />
                  Simpan PDF
                </button>

                <button
                  type="button"
                  disabled={filteredItems.length === 0}
                  onClick={() =>
                    void printCurrentPage({
                      deviceName: selectedPrinter || undefined,
                      silent: false,
                      onNotify,
                    })
                  }
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-teal-800 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-900 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
                >
                  <Printer className="h-4 w-4" />
                  Print (Dialog)
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={filteredItems.length === 0 || exportingPdf}
                  onClick={handleExportPdf}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-teal-800 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-900 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
                >
                  <FileDown className="h-4 w-4" />
                  {exportingPdf
                    ? 'Menyiapkan PDF...'
                    : isNativeAndroid
                    ? 'Simpan / Cetak PDF'
                    : 'Simpan PDF'}
                </button>

                {!isNativeAndroid && (
                  <button
                    type="button"
                    disabled={filteredItems.length === 0}
                    onClick={() =>
                      void printCurrentPage({
                        onNotify,
                      })
                    }
                    className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-4 py-2 text-xs font-semibold text-stone-800 dark:text-zinc-200 transition-colors hover:bg-stone-100 dark:hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
                  >
                    <Printer className="h-4 w-4" />
                    Cetak / Print
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* PREVIEW KERTAS NOTA PUTIH (A4 Landscape 1:1) */}
      <div className="print-only-container rounded-xl border border-stone-300 bg-white p-5 sm:p-8 text-black">
        <h2 className="text-center text-lg font-bold tracking-tight text-black sm:text-xl">
          Rincian Ongkos Pembayaran
        </h2>

        <div className="mt-5 mb-4 grid grid-cols-[105px_12px_1fr] gap-y-1 text-xs text-black sm:text-sm">
          <div className="font-semibold">Vendor</div>
          <div className="font-semibold">:</div>
          <div className="font-semibold">
            {isAllVendors ? 'Semua Vendor (Rekap Gabungan)' : selectedVendor?.name || '-'}
          </div>

          <div className="font-semibold">Pembayaran</div>
          <div className="font-semibold">:</div>
          <div>
            {isAllVendors
              ? 'Sesuai rekening masing-masing vendor pada Master Data'
              : selectedVendor?.paymentInfo || '-'}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="print-table w-full border-collapse border border-slate-900 text-xs text-black">
            <thead>
              <tr className="bg-slate-200 font-bold text-black">
                <th className="no-print border border-slate-900 px-2 py-2 text-center w-9">
                  <input
                    type="checkbox"
                    checked={
                      filteredItems.length > 0 && selectedItems.length === filteredItems.length
                    }
                    onChange={toggleAllSelection}
                    aria-label="Pilih semua ritase nota"
                    className="h-4 w-4 accent-blue-600"
                  />
                </th>
                <th className="border border-slate-900 px-2 py-2 text-center w-9">No</th>
                <th className="border border-slate-900 px-2 py-2 text-center whitespace-nowrap">
                  Tanggal
                </th>
                {isAllVendors && (
                  <th className="border border-slate-900 px-2 py-2 text-left">Vendor</th>
                )}
                <th className="border border-slate-900 px-2 py-2 text-center whitespace-nowrap">
                  Nopol
                </th>
                <th className="border border-slate-900 px-2 py-2 text-left">Sopir</th>
                <th className="border border-slate-900 px-2 py-2 text-left">Jenis Muatan</th>
                <th className="border border-slate-900 px-2 py-2 text-left">Muat</th>
                <th className="border border-slate-900 px-2 py-2 text-left">Bongkar</th>
                <th className="border border-slate-900 px-2 py-2 text-right whitespace-nowrap">
                  Tonase (Kg)
                </th>
                <th className="border border-slate-900 px-2 py-2 text-right whitespace-nowrap">
                  OA/Kg (Rp)
                </th>
                <th className="border border-slate-900 px-2 py-2 text-right whitespace-nowrap">
                  Jumlah Ongkos (Rp)
                </th>
                <th className="border border-slate-900 px-2 py-2 text-right whitespace-nowrap">
                  Uang Jalan (Rp)
                </th>
              </tr>
            </thead>

            <tbody>
              {filteredItems.length === 0 ? (
                <tr>
                  <td
                    colSpan={isAllVendors ? 12 : 11}
                    className="border border-slate-900 px-4 py-8 text-center text-sm text-stone-500"
                  >
                    Tidak ada ritase untuk vendor dan filter yang dipilih.
                  </td>
                </tr>
              ) : (
                filteredItems.map((r, idx) => {
                  const m = computeRitaseMetrics(r);
                  const isChecked = !excludedIds.has(r.id);
                  const displayNo = isChecked
                    ? selectedItems.findIndex((item) => item.id === r.id) + 1
                    : idx + 1;
                  return (
                    <tr
                      key={r.id}
                      className={!isChecked ? 'no-print opacity-45 bg-slate-100' : ''}
                    >
                      <td className="no-print border border-slate-900 px-2 py-1.5 text-center">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleItemSelection(r.id)}
                          aria-label={`Pilih ${r.nopol}`}
                          className="h-4 w-4 accent-blue-600"
                        />
                      </td>
                      <td className="border border-slate-900 px-2 py-1.5 text-center font-mono tabular-nums">
                        {displayNo}
                      </td>
                      <td className="border border-slate-900 px-2 py-1.5 text-center font-mono whitespace-nowrap tabular-nums">
                        {formatTanggalPendek(r.tanggalMuat)}
                      </td>
                      {isAllVendors && (
                        <td className="border border-slate-900 px-2 py-1.5">
                          {vendorMap.get(r.vendorId)?.name || '-'}
                        </td>
                      )}
                      <td className="border border-slate-900 px-2 py-1.5 text-center font-mono font-semibold whitespace-nowrap">
                        {r.nopol}
                      </td>
                      <td className="border border-slate-900 px-2 py-1.5">{r.namaSopir}</td>
                      <td className="border border-slate-900 px-2 py-1.5">{r.jenisMuatan}</td>
                      <td className="border border-slate-900 px-2 py-1.5">{r.lokasiMuat}</td>
                      <td className="border border-slate-900 px-2 py-1.5">{r.lokasiBongkar}</td>
                      <td className="border border-slate-900 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatRibuan(r.beratBongkarKg)}
                      </td>
                      <td className="border border-slate-900 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatRp(r.hargaJualVendorPerKg)}
                      </td>
                      <td className="border border-slate-900 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatRp(m.jumlahOngkosVendor)}
                      </td>
                      <td className="border border-slate-900 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatUangJalanCell(m.uangJalanVendor)}
                      </td>
                    </tr>
                  );
                })
              )}

              {/* Baris Total 1: Total Ongkos Angkutan */}
              <tr className="font-bold">
                <td className="no-print border border-slate-900 px-2 py-1.5"></td>
                <td colSpan={colSpanCount} className="border border-slate-900 px-2.5 py-1.5 text-right">
                  Total Ongkos Angkutan
                </td>
                <td className="border border-slate-900 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                  {formatRibuan(totals.totalTonase)}
                </td>
                <td className="border border-slate-900 px-2 py-1.5"></td>
                <td className="border border-slate-900 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                  {formatRp(totals.totalJumlahOngkos)}
                </td>
                <td className="border border-slate-900 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                  {formatUangJalanCell(totals.totalUangJalan)}
                </td>
              </tr>

              {/* Baris Total 2: Biaya Kartu GTO (HANYA muncul jika total GTO > 0) */}
              {totals.gtoVal > 0 && (
                <tr>
                  <td className="no-print border border-slate-900 px-2 py-1.5"></td>
                  <td colSpan={colSpanCount} className="border border-slate-900 px-2.5 py-1.5 text-right">
                    <div className="font-bold">Biaya Kartu GTO</div>
                    <div className="mt-0.5 font-mono text-[11px] font-normal text-slate-700">
                      {totals.gtoItems
                        .map((g) =>
                          totals.gtoItems.length > 1
                            ? `${g.r.nopol} (${formatTanggalPendek(g.r.tanggalMuat)}: ${formatRp(
                                g.biayaKartuGto
                              )})`
                            : `${g.r.nopol} · ${formatTanggalPendek(g.r.tanggalMuat)}`
                        )
                        .join(' | ')}
                    </div>
                  </td>
                  <td className="border border-slate-900 px-2 py-1.5"></td>
                  <td className="border border-slate-900 px-2 py-1.5"></td>
                  <td className="border border-slate-900 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap align-middle">
                    {formatRp(totals.gtoVal)}
                  </td>
                  <td className="border border-slate-900 px-2 py-1.5"></td>
                </tr>
              )}

              {/* Baris Total 3: Claim Susut Timbangan (HANYA muncul jika ada ritase yang susutnya > toleransi) */}
              {totals.adaClaim && (
                <tr>
                  <td className="no-print border border-slate-900 px-2 py-1.5"></td>
                  <td colSpan={colSpanCount} className="border border-slate-900 px-2.5 py-1.5 text-right font-bold">
                    {totals.claimItems.length === 1
                      ? `Claim Susut Timbangan (${totals.claimItems[0].r.nopol} · ${formatKgDesimal(
                          totals.claimItems[0].susutKenaClaimKg
                        )} Kg × ${formatRp(totals.claimItems[0].hargaClaimPerKg)})`
                      : `Total Claim Susut Timbangan (${totals.claimItems.length} Ritase Melebihi Toleransi)`}
                  </td>
                  <td className="border border-slate-900 px-2 py-1.5"></td>
                  <td className="border border-slate-900 px-2 py-1.5"></td>
                  <td className="border border-slate-900 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                    {formatRp(totals.totalClaimSusutRp)}
                  </td>
                  <td className="border border-slate-900 px-2 py-1.5"></td>
                </tr>
              )}

              {/* Baris Total 4: DP/Uang Jalan */}
              <tr>
                <td className="no-print border border-slate-900 px-2 py-1.5"></td>
                <td colSpan={colSpanCount} className="border border-slate-900 px-2.5 py-1.5 text-right font-bold">
                  DP/Uang Jalan
                </td>
                <td className="border border-slate-900 px-2 py-1.5"></td>
                <td className="border border-slate-900 px-2 py-1.5"></td>
                <td className="border border-slate-900 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                  {formatRp(totals.totalUangJalan)}
                </td>
                <td className="border border-slate-900 px-2 py-1.5"></td>
              </tr>

              {/* Baris Total 5: Kekurangan Pembayaran */}
              <tr className="print-row-highlight bg-slate-200 font-bold text-black">
                <td className="no-print border border-slate-900 px-2 py-2"></td>
                <td colSpan={colSpanCount} className="border border-slate-900 px-2.5 py-2 text-right">
                  Kekurangan Pembayaran
                </td>
                <td className="border border-slate-900 px-2 py-2"></td>
                <td className="border border-slate-900 px-2 py-2"></td>
                <td className="border border-slate-900 px-2 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                  {formatRp(totals.kekuranganPembayaran)}
                </td>
                <td className="border border-slate-900 px-2 py-2"></td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Rincian Claim Susut (HANYA muncul jika ada ritase kena claim, dan HANYA memuat ritase yang susut melebihi toleransi) */}
        {totals.adaClaim && (
          <div className="mt-5 border-t border-slate-400 pt-4 text-xs text-black space-y-3">
            <div className="font-bold uppercase tracking-wide text-black">
              Rincian Muatan &amp; Perhitungan Claim Susut (Khusus Ritase Melebihi Toleransi)
            </div>

            <div className="overflow-x-auto">
              <table className="print-table w-full border-collapse border border-slate-900 text-xs text-black">
                <thead>
                  <tr className="bg-slate-200 font-bold text-black">
                    <th className="border border-slate-900 px-2 py-1.5 text-center w-9">No</th>
                    <th className="border border-slate-900 px-2 py-1.5 text-center whitespace-nowrap">
                      Tanggal Muat
                    </th>
                    <th className="border border-slate-900 px-2 py-1.5 text-center whitespace-nowrap">
                      Nopol
                    </th>
                    <th className="border border-slate-900 px-2 py-1.5 text-left">Jenis Muatan</th>
                    <th className="border border-slate-900 px-2 py-1.5 text-right whitespace-nowrap">
                      Muat Awal (Kg)
                    </th>
                    <th className="border border-slate-900 px-2 py-1.5 text-right whitespace-nowrap">
                      Bongkar (Kg)
                    </th>
                    <th className="border border-slate-900 px-2 py-1.5 text-right whitespace-nowrap">
                      Susut (Kg / %)
                    </th>
                    <th className="border border-slate-900 px-2 py-1.5 text-right whitespace-nowrap">
                      Batas Toleransi
                    </th>
                    <th className="border border-slate-900 px-2 py-1.5 text-right whitespace-nowrap">
                      Kena Claim (Kg)
                    </th>
                    <th className="border border-slate-900 px-2 py-1.5 text-right whitespace-nowrap">
                      Perhitungan Claim (Rp)
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {totals.claimItems.map((item, idx) => (
                    <tr key={`susut-${item.r.id}`}>
                      <td className="border border-slate-900 px-2 py-1 text-center font-mono tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="border border-slate-900 px-2 py-1 text-center font-mono whitespace-nowrap tabular-nums">
                        {formatTanggalPendek(item.r.tanggalMuat)}
                      </td>
                      <td className="border border-slate-900 px-2 py-1 text-center font-mono font-semibold whitespace-nowrap">
                        {item.r.nopol}
                      </td>
                      <td className="border border-slate-900 px-2 py-1">{item.r.jenisMuatan}</td>
                      <td className="border border-slate-900 px-2 py-1 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatRibuan(item.beratMuatKg)}
                      </td>
                      <td className="border border-slate-900 px-2 py-1 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatRibuan(item.beratBongkarKg)}
                      </td>
                      <td className="border border-slate-900 px-2 py-1 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatRibuan(item.susutAktualKg)} Kg ({item.susutPersen.toFixed(2)}%)
                      </td>
                      <td className="border border-slate-900 px-2 py-1 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatKgDesimal(item.toleransiKg)} Kg ({formatPersenLabel(item.toleransiPersen)}%)
                      </td>
                      <td className="border border-slate-900 px-2 py-1 text-right font-mono font-bold tabular-nums whitespace-nowrap">
                        {formatKgDesimal(item.susutKenaClaimKg)} Kg
                      </td>
                      <td className="border border-slate-900 px-2 py-1 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatKgDesimal(item.susutKenaClaimKg)} × {formatRp(item.hargaClaimPerKg)} ={' '}
                        <strong>{formatRp(item.claimSusutRp)}</strong>
                      </td>
                    </tr>
                  ))}
                  <tr className="font-bold bg-slate-100">
                    <td colSpan={9} className="border border-slate-900 px-2 py-1.5 text-right">
                      Total Claim Susut Timbangan
                    </td>
                    <td className="border border-slate-900 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                      {formatRp(totals.totalClaimSusutRp)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="rounded border border-slate-900 px-3.5 py-2.5 text-xs text-black space-y-1">
              <div className="font-bold">Ringkasan Ritase Kena Claim Susut:</div>
              {totals.claimItems.map((item) => (
                <div key={`summary-claim-${item.r.id}`} className="flex flex-wrap justify-between gap-2">
                  <span>
                    {formatTanggalPendek(item.r.tanggalMuat)} · {item.r.nopol} ({item.r.jenisMuatan}):{' '}
                    ({formatKgDesimal(item.susutAktualKg)} − {formatKgDesimal(item.toleransiKg)}) Kg ={' '}
                    {formatKgDesimal(item.susutKenaClaimKg)} Kg × {formatRp(item.hargaClaimPerKg)}/Kg
                  </span>
                  <span className="font-mono font-bold tabular-nums">
                    {formatRp(item.claimSusutRp)}
                  </span>
                </div>
              ))}

              <div className="flex flex-wrap justify-between gap-2 border-t border-slate-400 pt-1.5 font-bold">
                <span>Total Sisa Pembayaran (Transfer)</span>
                <span className="font-mono tabular-nums">
                  {formatRp(totals.kekuranganPembayaran)}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {confirmLunasOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[1px]"
          role="alertdialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 shadow-2xl">
            <h3 className="text-base font-semibold text-stone-900 dark:text-zinc-100">
              Tandai {totals.unpaidCount} Ritase Sebagai LUNAS?
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-stone-500 dark:text-zinc-400">
              Semua item ritase belum lunas pada nota ini akan diubah statusnya menjadi{' '}
              <strong className="text-stone-900 dark:text-zinc-100">LUNAS</strong>. Seluruh data tonase, OA/Kg, DP,
              ongkos, dan keuntungan akan tetap tersimpan utuh sebagai arsip dan bisa dicetak
              ulang kapan saja lewat filter &ldquo;Arsip yang Sudah Lunas&rdquo;.
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmLunasOpen(false)}
                className="inline-flex min-h-[40px] items-center justify-center rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-4 py-2 text-sm font-medium text-stone-800 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmMarkAllLunas}
                className="inline-flex min-h-[40px] items-center justify-center rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500"
              >
                Ya, Tandai Lunas
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
