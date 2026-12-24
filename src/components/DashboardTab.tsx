import React, { useMemo, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Building2,
  Check,
  CheckCircle2,
  Clock3,
  Copy,
  FileDown,
  FileSpreadsheet,
  FileWarning,
  Printer,
  Receipt,
  RefreshCw,
  Wallet,
} from 'lucide-react';
import {
  AnalitikFilters,
  AppSettings,
  Client,
  DashboardFilters,
  DashboardSubMenu,
  NotaAdjustment,
  NotaArchiveRecord,
  Ritase,
  Vendor,
} from '../types/transport';
import { DashboardAnalitikView } from './DashboardAnalitikView';
import { DashboardDetailType, DashboardDetailView } from './DashboardDetailView';
import { exportTagihanPusatExcel } from '../utils/excelExport';
import { exportTagihanKlienPdf } from '../utils/pdfExport';
import {
  computeRitaseMetrics,
  formatBulanLabel,
  formatRibuan,
  formatRp,
  formatTanggalPendek,
  getCurrentMonthIso,
  getDaysSince,
  getTodayIso,
  isRitaseProfitBerjalan,
} from '../utils/formatters';
import {
  type DesktopPrinter,
  getDesktopPrinters,
  isElectronDesktop,
  printCurrentPage,
  savePageAsPdf,
} from '../utils/printHelper';

interface DashboardTabProps {
  vendors: Vendor[];
  clients?: Client[];
  ritase: Ritase[];
  notaAdjustments: Record<string, NotaAdjustment>;
  subMenu: DashboardSubMenu;
  filters?: DashboardFilters;
  onFiltersChange?: (next: DashboardFilters) => void;
  analitikFilters?: AnalitikFilters;
  onAnalitikFiltersChange?: (next: AnalitikFilters) => void;
  appSettings?: AppSettings;
  onUpdateAppSettings?: (patch: Partial<AppSettings>) => void;
  onChangeSubMenu: (sub: DashboardSubMenu) => void;
  onGoToVendorNota: (vendorId: string) => void;
  onGoToKewajibanVendor?: () => void;
  onGoToTagihanKlien?: () => void;
  onGoToProfitBerjalan?: () => void;
  onGoToUnreturnedSj: () => void;
  onGoToTambahRitase: () => void;
  onGoToProfitCair?: () => void;
  onAddNotaArchive?: (payload: Omit<NotaArchiveRecord, 'id' | 'createdAt'>) => NotaArchiveRecord;
  onMarkMultiplePusatPaid: (ids: string[]) => void;
  onTogglePusatPaymentStatus: (id: string) => void;
  onNotify: (message: string) => void;
}

export function DashboardTab({
  vendors,
  clients = [],
  ritase,
  notaAdjustments,
  subMenu,
  filters: externalFilters,
  onFiltersChange,
  analitikFilters,
  onAnalitikFiltersChange,
  appSettings,
  onUpdateAppSettings,
  onChangeSubMenu,
  onGoToVendorNota,
  onGoToKewajibanVendor,
  onGoToTagihanKlien,
  onGoToProfitBerjalan,
  onGoToUnreturnedSj,
  onGoToTambahRitase,
  onGoToProfitCair,
  onAddNotaArchive,
  onMarkMultiplePusatPaid,
  onTogglePusatPaymentStatus,
  onNotify,
}: DashboardTabProps) {
  const [localFilters, setLocalFilters] = useState<DashboardFilters>({
    selectedMonth: 'all',
    selectedVendorId: vendors[0]?.id || '',
    pusatVendorFilter: 'all',
    pusatClientFilter: 'all',
    pusatPayFilter: 'unpaid',
    pusatDateFrom: '',
    pusatDateTo: '',
    excludedPusatByKey: {},
  });
  const activeFilters = externalFilters ?? localFilters;
  const {
    selectedMonth,
    selectedVendorId,
    pusatVendorFilter,
    pusatClientFilter,
    pusatPayFilter,
    pusatDateFrom,
    pusatDateTo,
    excludedPusatByKey,
  } = activeFilters;
  const updateFilters = (patch: Partial<DashboardFilters>) => {
    const next = { ...activeFilters, ...patch };
    if (onFiltersChange) onFiltersChange(next);
    else setLocalFilters(next);
  };
  const setSelectedMonth = (v: string) => updateFilters({ selectedMonth: v });
  const setSelectedVendorId = (v: string) => updateFilters({ selectedVendorId: v });
  const setPusatVendorFilter = (v: string) => updateFilters({ pusatVendorFilter: v });
  const setPusatClientFilter = (v: string) => updateFilters({ pusatClientFilter: v });
  const setPusatPayFilter = (v: 'unpaid' | 'paid' | 'all') =>
    updateFilters({ pusatPayFilter: v });
  const setPusatDateFrom = (v: string) => updateFilters({ pusatDateFrom: v });
  const setPusatDateTo = (v: string) => updateFilters({ pusatDateTo: v });
  const [clientName, setClientName] = useState<string>(appSettings?.defaultClientName || '');
  const [clientPaymentInfo, setClientPaymentInfo] = useState<string>(
    appSettings?.defaultClientPaymentInfo || ''
  );
  const [companyName, setCompanyName] = useState<string>(
    appSettings?.companyName || 'Smart Transportir'
  );
  const [showVendorColumn, setShowVendorColumn] = useState<boolean>(false);
  const pusatExclusionKey = `${pusatClientFilter}::${pusatVendorFilter}`;
  const excludedPusatIds = useMemo(
    () => new Set(excludedPusatByKey[pusatExclusionKey] || []),
    [excludedPusatByKey, pusatExclusionKey]
  );
  const setExcludedPusatForCurrent = (nextSet: Set<string>) => {
    updateFilters({
      excludedPusatByKey: {
        ...excludedPusatByKey,
        [pusatExclusionKey]: Array.from(nextSet),
      },
    });
  };
  const [copiedPusatWa, setCopiedPusatWa] = useState(false);
  const [exportingPusatExcel, setExportingPusatExcel] = useState(false);
  const [exportingPusatPdf, setExportingPusatPdf] = useState(false);
  const [printers, setPrinters] = useState<DesktopPrinter[]>([]);
  const [selectedPrinter, setSelectedPrinter] = useState<string>(
    appSettings?.preferredPrinter || ''
  );
  const [activeDetail, setActiveDetail] = useState<DashboardDetailType | null>(null);

  const isDesktop = isElectronDesktop();
  const isNativeAndroid = Capacitor.isNativePlatform();

  const refreshPrinters = async () => {
    if (!isDesktop) return;
    const list = await getDesktopPrinters();
    setPrinters(list);
    if (list.length > 0 && !selectedPrinter) {
      const def = list.find((p) => p.isDefault) || list[0];
      if (def) setSelectedPrinter(def.name);
    }
  };

  React.useEffect(() => {
    if (appSettings?.defaultClientName !== undefined) {
      setClientName(appSettings.defaultClientName);
    }
  }, [appSettings?.defaultClientName]);

  React.useEffect(() => {
    if (appSettings?.companyName !== undefined) {
      setCompanyName(appSettings.companyName || 'Smart Transportir');
    }
  }, [appSettings?.companyName]);

  React.useEffect(() => {
    if (appSettings?.preferredPrinter !== undefined) {
      setSelectedPrinter(appSettings.preferredPrinter);
    }
  }, [appSettings?.preferredPrinter]);

  React.useEffect(() => {
    if (isDesktop && subMenu === 'tagihan-pusat') {
      void refreshPrinters();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDesktop, subMenu]);

  React.useEffect(() => {
    if (subMenu !== 'ringkasan') {
      setActiveDetail(null);
    }
  }, [subMenu]);

  const availableMonths = useMemo(() => {
    const months = new Set<string>();
    months.add(getCurrentMonthIso());
    for (const r of ritase) {
      if (r.tanggalMuat && r.tanggalMuat.length >= 7) {
        months.add(r.tanggalMuat.slice(0, 7));
      }
    }
    return Array.from(months).sort((a, b) => b.localeCompare(a));
  }, [ritase]);

  const filteredRitase = useMemo(() => {
    if (selectedMonth === 'all') return ritase;
    return ritase.filter((r) => r.tanggalMuat.startsWith(selectedMonth));
  }, [ritase, selectedMonth]);

  const vendorMap = useMemo(() => {
    const map = new Map<string, Vendor>();
    for (const v of vendors) map.set(v.id, v);
    return map;
  }, [vendors]);

  const summary = useMemo(() => {
    let tagihanPusatBelumDibayar = 0;
    let countPusatBelumDibayar = 0;
    let tagihanPusatTertahanSj = 0;
    let countPusatTertahanSj = 0;
    let sisaKewajibanVendor = 0;
    let countVendorBelumLunas = 0;
    let sisaVendorTertahanSj = 0;
    let countVendorTertahanSj = 0;
    let totalTagihanBrutoRunning = 0;
    let profitOnTheGo = 0;
    let profitOnTheGoCount = 0;
    let sjBelumBalikCount = 0;
    let sjTelatCount = 0;
    let piutangMacetCount = 0;
    let pendingBongkarCount = 0;

    for (const r of filteredRitase) {
      const m = computeRitaseMetrics(r);
      const isSjLengkap = r.docStatus === 'SJ & Tiket Timbang Lengkap';
      const ageDays = getDaysSince(r.tanggalMuat);

      if (!m.isSelesaiBongkar) {
        pendingBongkarCount += 1;
      } else {
        // Profit berjalan di Dashboard HANYA menghitung yang SJ-nya sudah pulang (lengkap) & belum cair penuh
        if (isRitaseProfitBerjalan(r)) {
          profitOnTheGo += m.keuntungan;
          profitOnTheGoCount += 1;
          totalTagihanBrutoRunning += m.tagihanBrutoPusat;
        }

        if (r.pusatPaymentStatus === 'Belum Dibayar Pusat') {
          if (isSjLengkap) {
            tagihanPusatBelumDibayar += m.tagihanPusat;
            countPusatBelumDibayar += 1;
            if (ageDays >= 14) piutangMacetCount += 1;
          } else {
            tagihanPusatTertahanSj += m.tagihanPusat;
            countPusatTertahanSj += 1;
          }
        }

        if (r.vendorPaymentStatus === 'Belum Lunas') {
          if (isSjLengkap) {
            sisaKewajibanVendor += m.sisaKewajibanVendor;
            countVendorBelumLunas += 1;
          } else {
            sisaVendorTertahanSj += m.sisaKewajibanVendor;
            countVendorTertahanSj += 1;
          }
        }
      }

      if (!isSjLengkap) {
        sjBelumBalikCount += 1;
        if (ageDays >= 7) sjTelatCount += 1;
      }
    }

    return {
      tagihanPusatBelumDibayar,
      countPusatBelumDibayar,
      tagihanPusatTertahanSj,
      countPusatTertahanSj,
      sisaKewajibanVendor,
      countVendorBelumLunas,
      sisaVendorTertahanSj,
      countVendorTertahanSj,
      totalTagihanBrutoRunning,
      profitOnTheGo,
      profitOnTheGoCount,
      sjBelumBalikCount,
      sjTelatCount,
      piutangMacetCount,
      pendingBongkarCount,
      totalRitaseCount: filteredRitase.length,
    };
  }, [filteredRitase]);

  const vendorSummaries = useMemo(() => {
    const map = new Map<
      string,
      {
        vendorId: string;
        vendorName: string;
        paymentInfo: string;
        totalRitase: number;
        unpaidCount: number;
        unpaidAmount: number;
        heldSjCount: number;
        heldSjAmount: number;
        totalTonase: number;
        totalNilaiOngkos: number;
        items: Ritase[];
      }
    >();

    for (const v of vendors) {
      map.set(v.id, {
        vendorId: v.id,
        vendorName: v.name,
        paymentInfo: v.paymentInfo,
        totalRitase: 0,
        unpaidCount: 0,
        unpaidAmount: 0,
        heldSjCount: 0,
        heldSjAmount: 0,
        totalTonase: 0,
        totalNilaiOngkos: 0,
        items: [],
      });
    }

    for (const r of filteredRitase) {
      const m = computeRitaseMetrics(r);
      let row = map.get(r.vendorId);
      if (!row) {
        row = {
          vendorId: r.vendorId,
          vendorName: 'Vendor Terhapus / Lainnya',
          paymentInfo: '-',
          totalRitase: 0,
          unpaidCount: 0,
          unpaidAmount: 0,
          heldSjCount: 0,
          heldSjAmount: 0,
          totalTonase: 0,
          totalNilaiOngkos: 0,
          items: [],
        };
        map.set(r.vendorId, row);
      }
      row.totalRitase += 1;
      row.totalTonase += r.beratBongkarKg || 0;
      row.totalNilaiOngkos += m.jumlahOngkosVendor;
      row.items.push(r);
      if (m.isSelesaiBongkar && r.vendorPaymentStatus === 'Belum Lunas') {
        if (r.docStatus === 'SJ & Tiket Timbang Lengkap') {
          row.unpaidCount += 1;
          row.unpaidAmount += m.sisaKewajibanVendor;
        } else {
          row.heldSjCount += 1;
          row.heldSjAmount += m.sisaKewajibanVendor;
        }
      }
    }

    return Array.from(map.values());
  }, [vendors, filteredRitase]);

  const activeVendorDetail = useMemo(() => {
    return (
      vendorSummaries.find((v) => v.vendorId === selectedVendorId) ||
      vendorSummaries[0] ||
      null
    );
  }, [vendorSummaries, selectedVendorId]);

  const vendorsWithUnpaidCount = useMemo(
    () => vendorSummaries.filter((v) => v.unpaidCount > 0).length,
    [vendorSummaries]
  );

  const { pusatBillingItems, pusatPendingBongkarCount, pusatPendingSjCount } = useMemo(() => {
    const matched = filteredRitase.filter((r) => {
      if (pusatVendorFilter !== 'all' && r.vendorId !== pusatVendorFilter) return false;
      if (pusatClientFilter !== 'all' && (r.clientId || '') !== pusatClientFilter) return false;
      if (pusatDateFrom && r.tanggalMuat < pusatDateFrom) return false;
      if (pusatDateTo && r.tanggalMuat > pusatDateTo) return false;
      if (pusatPayFilter === 'unpaid' && r.pusatPaymentStatus !== 'Belum Dibayar Pusat')
        return false;
      if (pusatPayFilter === 'paid' && r.pusatPaymentStatus !== 'Sudah Dibayar Pusat')
        return false;
      return true;
    });

    const selesaiBongkar = matched.filter((r) => computeRitaseMetrics(r).isSelesaiBongkar);
    const ready = selesaiBongkar
      .filter((r) => r.docStatus === 'SJ & Tiket Timbang Lengkap')
      .sort((a, b) => a.tanggalMuat.localeCompare(b.tanggalMuat));

    return {
      pusatBillingItems: ready,
      pusatPendingBongkarCount: matched.length - selesaiBongkar.length,
      pusatPendingSjCount: selesaiBongkar.length - ready.length,
    };
  }, [filteredRitase, pusatVendorFilter, pusatClientFilter, pusatPayFilter, pusatDateFrom, pusatDateTo]);

  const selectedPusatItems = useMemo(
    () => pusatBillingItems.filter((r) => !excludedPusatIds.has(r.id)),
    [pusatBillingItems, excludedPusatIds]
  );

  const togglePusatItemSelection = (id: string) => {
    const next = new Set(excludedPusatIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setExcludedPusatForCurrent(next);
  };

  const toggleAllPusatSelection = () => {
    const allSelected =
      pusatBillingItems.length > 0 && selectedPusatItems.length === pusatBillingItems.length;
    if (allSelected) {
      setExcludedPusatForCurrent(new Set(pusatBillingItems.map((r) => r.id)));
    } else {
      setExcludedPusatForCurrent(new Set());
    }
  };

  const pusatPeriodeLabel =
    pusatDateFrom || pusatDateTo
      ? `${pusatDateFrom ? formatTanggalPendek(pusatDateFrom) : 'Awal'} s/d ${
          pusatDateTo ? formatTanggalPendek(pusatDateTo) : 'Sekarang'
        }`
      : formatBulanLabel(selectedMonth);

  const pusatBillingTotals = useMemo(() => {
    let totalTonase = 0;
    let totalTagihanBrutoPusat = 0;
    let totalPotonganUjPusat = 0;
    let totalTagihanPusat = 0;
    let totalOngkosVendor = 0;
    let totalKeuntungan = 0;
    let unpaidCount = 0;

    for (const r of selectedPusatItems) {
      const m = computeRitaseMetrics(r);
      totalTonase += r.beratBongkarKg || 0;
      totalTagihanBrutoPusat += m.tagihanBrutoPusat;
      totalPotonganUjPusat += m.uangJalanPusat;
      totalTagihanPusat += m.tagihanPusat;
      totalOngkosVendor += m.jumlahOngkosVendor;
      totalKeuntungan += m.keuntungan;
      if (r.pusatPaymentStatus === 'Belum Dibayar Pusat') {
        unpaidCount += 1;
      }
    }

    return {
      totalTonase,
      totalTagihanBrutoPusat,
      totalPotonganUjPusat,
      totalTagihanPusat,
      totalOngkosVendor,
      totalKeuntungan,
      unpaidCount,
    };
  }, [selectedPusatItems]);

  const saveClientArchive = (statusLabel: string) => {
    if (!onAddNotaArchive || selectedPusatItems.length === 0) return;
    const nomorNota = `INV-${getTodayIso().replace(/-/g, '')}-${Math.random()
      .toString(36)
      .slice(2, 5)
      .toUpperCase()}`;
    onAddNotaArchive({
      nomorNota,
      type: 'klien',
      partyId: pusatClientFilter,
      partyName: clientName.trim() || 'Pimpinan / Bagian Keuangan',
      partyPaymentInfo: clientPaymentInfo.trim(),
      periodeLabel: pusatPeriodeLabel,
      statusLabel,
      totalRitase: selectedPusatItems.length,
      totalTonaseKg: pusatBillingTotals.totalTonase,
      totalBruto: pusatBillingTotals.totalTagihanBrutoPusat,
      totalUangJalan: pusatBillingTotals.totalPotonganUjPusat,
      totalGto: 0,
      totalClaim: 0,
      totalBersih: pusatBillingTotals.totalTagihanPusat,
      items: selectedPusatItems.map((r) => {
        const m = computeRitaseMetrics(r);
        return {
          ritaseId: r.id,
          tanggalMuat: r.tanggalMuat,
          nopol: r.nopol,
          namaSopir: r.namaSopir,
          vendorName: vendorMap.get(r.vendorId)?.name,
          jenisMuatan: r.jenisMuatan,
          lokasiMuat: r.lokasiMuat,
          lokasiBongkar: r.lokasiBongkar,
          beratBongkarKg: r.beratBongkarKg,
          tarifPerKg: r.hargaPusatPerKg,
          ongkosBruto: m.tagihanBrutoPusat,
          uangJalan: m.uangJalanPusat,
        };
      }),
    });
    return nomorNota;
  };

  const handleCopyPusatWa = async () => {
    if (selectedPusatItems.length === 0) return;
    const scopeLabel =
      pusatVendorFilter === 'all'
        ? 'Semua Armada'
        : vendorMap.get(pusatVendorFilter)?.name || 'Armada Terpilih';

    const lines: string[] = ['*RINCIAN TAGIHAN ANGKUTAN*'];
    if (clientName.trim()) {
      lines.push(`Kepada Yth: ${clientName.trim()}`);
    }
    if (companyName.trim()) {
      lines.push(`Dari: ${companyName.trim()}`);
    }
    lines.push(`Periode: ${pusatPeriodeLabel}`);
    if (showVendorColumn) {
      lines.push(`Armada: ${scopeLabel}`);
    }
    lines.push('');

    selectedPusatItems.forEach((r, idx) => {
      const m = computeRitaseMetrics(r);
      const vName = vendorMap.get(r.vendorId)?.name || 'Armada';
      const vendorPart = showVendorColumn ? ` (${vName})` : '';
      const ujNote =
        m.uangJalanPusat > 0 ? ` - Pot. Uang Jalan ${formatRp(m.uangJalanPusat)}` : '';
      lines.push(
        `${idx + 1}. ${formatTanggalPendek(r.tanggalMuat)} | ${r.nopol}${vendorPart} | ${
          r.jenisMuatan
        } (${r.lokasiMuat} -> ${r.lokasiBongkar}) | ${formatRibuan(
          r.beratBongkarKg
        )} Kg x ${formatRp(r.hargaPusatPerKg)}${ujNote} = ${formatRp(m.tagihanPusat)}`
      );
    });

    lines.push('');
    lines.push(`Total Tonase Bongkar: ${formatRibuan(pusatBillingTotals.totalTonase)} Kg`);
    if (pusatBillingTotals.totalPotonganUjPusat > 0) {
      lines.push(`Jumlah Tagihan: ${formatRp(pusatBillingTotals.totalTagihanBrutoPusat)}`);
      lines.push(
        `Potongan Uang Jalan: -${formatRp(pusatBillingTotals.totalPotonganUjPusat)}`
      );
    }
    lines.push(
      `*${
        pusatBillingTotals.totalPotonganUjPusat > 0 ? 'Total Sisa Tagihan' : 'Total Tagihan'
      }: ${formatRp(pusatBillingTotals.totalTagihanPusat)}*`
    );
    if (clientPaymentInfo.trim()) {
      lines.push('');
      lines.push(`*Pembayaran transfer ke:* ${clientPaymentInfo.trim()}`);
    }

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedPusatWa(true);
      onNotify('Rincian tagihan angkutan berhasil disalin untuk WhatsApp.');
      setTimeout(() => setCopiedPusatWa(false), 2500);
    } catch {
      onNotify('Gagal menyalin ke clipboard.');
    }
  };

  const handleExportPusatExcel = async () => {
    if (selectedPusatItems.length === 0 || exportingPusatExcel) return;
    setExportingPusatExcel(true);
    try {
      const scopeLabel =
        pusatVendorFilter === 'all'
          ? 'Semua Armada'
          : vendorMap.get(pusatVendorFilter)?.name || 'Armada Terpilih';
      const fileName = await exportTagihanPusatExcel({
        items: selectedPusatItems,
        vendorMap,
        scopeLabel,
        periodeLabel: pusatPeriodeLabel,
        clientName: clientName.trim() || undefined,
        companyName: companyName.trim() || 'Smart Transportir',
        showVendorColumn,
      });
      onNotify(`File Excel tagihan angkutan (${fileName}) berhasil dibuat.`);
    } catch {
      onNotify('Gagal mengekspor Excel tagihan angkutan.');
    } finally {
      setExportingPusatExcel(false);
    }
  };

  const handleExportPusatPdf = async () => {
    if (selectedPusatItems.length === 0 || exportingPusatPdf) return;
    setExportingPusatPdf(true);
    try {
      const scopeLabel =
        pusatVendorFilter === 'all'
          ? 'Semua Armada'
          : vendorMap.get(pusatVendorFilter)?.name || 'Armada Terpilih';
      const res = await exportTagihanKlienPdf({
        clientName: clientName.trim() || 'Pimpinan / Bagian Keuangan',
        companyName: companyName.trim() || 'Smart Transportir',
        paymentInfo: clientPaymentInfo.trim() || undefined,
        armadaLabel: scopeLabel,
        periodeLabel: pusatPeriodeLabel,
        showVendorColumn,
        vendorMap,
        items: selectedPusatItems,
        totalTonase: pusatBillingTotals.totalTonase,
        totalTagihanBrutoPusat: pusatBillingTotals.totalTagihanBrutoPusat,
        totalPotonganUjPusat: pusatBillingTotals.totalPotonganUjPusat,
        totalTagihanPusat: pusatBillingTotals.totalTagihanPusat,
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
      onNotify('Gagal membuat file PDF tagihan angkutan.');
    } finally {
      setExportingPusatPdf(false);
    }
  };

  const marginPersen =
    summary.totalTagihanBrutoRunning > 0
      ? ((summary.profitOnTheGo / summary.totalTagihanBrutoRunning) * 100).toFixed(1)
      : '0,0';

  const subMenuTitle =
    subMenu === 'ringkasan'
      ? 'Dashboard & Profit'
      : subMenu === 'analitik'
      ? 'Dashboard · Grafik & Analitik'
      : subMenu === 'per-vendor'
      ? 'Dashboard · Detail Per Vendor'
      : 'Dashboard · Tagihan Klien';

  return (
    <div className="space-y-6">
      {/* Header & Filter Periode */}
      <div className="no-print flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-stone-900 dark:text-zinc-100 sm:text-2xl">
            {subMenuTitle}
          </h1>
          <p className="mt-1 text-sm text-stone-500 dark:text-zinc-400">
            {subMenu === 'analitik'
              ? 'Analisis grafik lingkaran untuk profit, ritase, tonase, claim susut aktif, dan arus uang jalan.'
              : subMenu === 'tagihan-pusat'
              ? 'Cetak dan ekspor invoice tagihan angkutan yang rapi untuk klien (tanpa data vendor maupun profit internal).'
              : 'Profit berjalan hanya menghitung ritase yang sudah bongkar & SJ sudah lengkap. Profit sudah cair tersedia di menu tersendiri.'}
          </p>
        </div>

        {subMenu !== 'analitik' && (
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            {subMenu === 'ringkasan' && (
              <button
                type="button"
                onClick={() => onChangeSubMenu('analitik')}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-xs font-semibold text-stone-800 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800 whitespace-nowrap"
              >
                <BarChart3 className="h-3.5 w-3.5 text-teal-700" />
                Grafik &amp; Analitik
              </button>
            )}
            <label htmlFor="dashboard-month-filter" className="text-xs font-medium text-stone-500 dark:text-zinc-400 whitespace-nowrap">
              Periode:
            </label>
            <select
              id="dashboard-month-filter"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="min-h-[40px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm font-medium text-stone-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
            >
              <option value="all">Semua Waktu ({ritase.length} ritase)</option>
              {availableMonths.map((m) => (
                <option key={m} value={m}>
                  {formatBulanLabel(m)}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* SUB-MENU ANALITIK & GRAFIK */}
      {subMenu === 'analitik' && (
        <DashboardAnalitikView
          vendors={vendors}
          ritase={ritase}
          notaAdjustments={notaAdjustments}
          filters={analitikFilters}
          onFiltersChange={onAnalitikFiltersChange}
          onGoToTambahRitase={onGoToTambahRitase}
        />
      )}

      {/* Peringatan Umur SJ & Piutang Macet */}
      {subMenu === 'ringkasan' && !activeDetail && (summary.sjTelatCount > 0 || summary.piutangMacetCount > 0) && (
        <div className="no-print grid grid-cols-1 gap-3 md:grid-cols-2">
          {summary.sjTelatCount > 0 && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-300 dark:border-amber-700/80 bg-amber-50/90 dark:bg-amber-950/45 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
                <span>
                  <strong className="text-amber-900 dark:text-amber-200">{summary.sjTelatCount} ritase</strong> SJ belum balik lebih dari 7 hari.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveDetail('sj-belum')}
                className="shrink-0 font-semibold text-amber-900 dark:text-amber-200 underline hover:text-amber-950 dark:hover:text-amber-100"
              >
                Cek
              </button>
            </div>
          )}
          {summary.piutangMacetCount > 0 && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-300 dark:border-rose-700/80 bg-rose-50/90 dark:bg-rose-950/45 px-4 py-3 text-xs text-rose-900 dark:text-rose-200">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-700 dark:text-rose-400" />
                <span>
                  <strong className="text-rose-900 dark:text-rose-200">{summary.piutangMacetCount} tagihan klien</strong> belum cair lebih dari 14 hari.
                </span>
              </div>
              <button
                type="button"
                onClick={() => onChangeSubMenu('tagihan-pusat')}
                className="shrink-0 font-semibold text-rose-900 dark:text-rose-200 underline hover:text-rose-950 dark:hover:text-rose-100"
              >
                Tagih
              </button>
            </div>
          )}
        </div>
      )}

      {/* Tatap Muka Rincian Khusus per Kartu Dashboard */}
      {subMenu === 'ringkasan' && activeDetail && (
        <DashboardDetailView
          detailType={activeDetail}
          selectedMonth={selectedMonth}
          ritase={filteredRitase}
          vendors={vendors}
          clients={clients}
          onBack={() => setActiveDetail(null)}
          onGoToTagihanKlien={(clientId) => {
            if (clientId) {
              updateFilters({
                pusatClientFilter: clientId,
                pusatPayFilter: 'unpaid',
                pusatVendorFilter: 'all',
              });
              onChangeSubMenu('tagihan-pusat');
            } else if (onGoToTagihanKlien) {
              onGoToTagihanKlien();
            } else {
              onChangeSubMenu('tagihan-pusat');
            }
          }}
          onGoToVendorNota={(vId) => {
            if (vId === 'all' && onGoToKewajibanVendor) onGoToKewajibanVendor();
            else onGoToVendorNota(vId);
          }}
          onGoToProfitCair={onGoToProfitCair}
          onGoToUnreturnedSj={onGoToUnreturnedSj}
        />
      )}

      {/* 4 Kartu Ringkasan Utama — klik membuka tatap muka rincian sendiri */}
      {subMenu === 'ringkasan' && !activeDetail && (
        <div className="no-print grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div
            role="button"
            tabIndex={0}
            onClick={() => setActiveDetail('piutang')}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setActiveDetail('piutang');
              }
            }}
            className="group cursor-pointer rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 text-left transition-all hover:-translate-y-0.5 hover:border-teal-500 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-stone-500 dark:text-zinc-400">
                Piutang Siap Tagih (SJ Lengkap)
              </span>
              <Receipt className="h-4 w-4 text-stone-500 dark:text-zinc-400 shrink-0 transition-colors group-hover:text-teal-700" />
            </div>
            <div className="mt-3 font-mono text-xl font-bold tracking-tight text-stone-900 dark:text-zinc-100 tabular-nums">
              {formatRp(summary.tagihanPusatBelumDibayar)}
            </div>
            <div className="mt-2 flex items-center justify-between gap-2 text-xs text-stone-500 dark:text-zinc-400">
              <span>{summary.countPusatBelumDibayar} ritase siap ditagih</span>
              <span className="font-semibold text-teal-700 whitespace-nowrap group-hover:underline">
                Rincian →
              </span>
            </div>
            {summary.countPusatTertahanSj > 0 && (
              <p className="mt-1 font-mono text-[11px] text-amber-800 dark:text-amber-300 tabular-nums">
                Tertahan SJ: {summary.countPusatTertahanSj} ({formatRp(summary.tagihanPusatTertahanSj)})
              </p>
            )}
          </div>

          <div
            role="button"
            tabIndex={0}
            onClick={() => setActiveDetail('kewajiban')}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setActiveDetail('kewajiban');
              }
            }}
            className="group cursor-pointer rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 text-left transition-all hover:-translate-y-0.5 hover:border-amber-400 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-stone-500 dark:text-zinc-400">
                Kewajiban Vendor (SJ Lengkap)
              </span>
              <Wallet className="h-4 w-4 text-stone-500 dark:text-zinc-400 shrink-0 transition-colors group-hover:text-amber-700" />
            </div>
            <div
              className={`mt-3 font-mono text-xl font-bold tracking-tight tabular-nums ${
                summary.sisaKewajibanVendor === 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
              }`}
            >
              {formatRp(summary.sisaKewajibanVendor)}
            </div>
            <div className="mt-2 flex items-center justify-between gap-2 text-xs text-stone-500 dark:text-zinc-400">
              <span>
                {summary.countVendorBelumLunas === 0
                  ? 'Semua siap bayar lunas'
                  : `${summary.countVendorBelumLunas} ritase siap bayar`}
              </span>
              <span className="font-semibold text-teal-700 whitespace-nowrap group-hover:underline">
                Rincian →
              </span>
            </div>
            {summary.countVendorTertahanSj > 0 && (
              <p className="mt-1 font-mono text-[11px] text-rose-700 dark:text-rose-400 tabular-nums">
                Tertahan SJ: {summary.countVendorTertahanSj} ({formatRp(summary.sisaVendorTertahanSj)})
              </p>
            )}
          </div>

          <div
            role="button"
            tabIndex={0}
            onClick={() => setActiveDetail('profit')}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setActiveDetail('profit');
              }
            }}
            className="group cursor-pointer rounded-xl border border-teal-200 bg-white dark:bg-zinc-900 p-5 text-left transition-all hover:-translate-y-0.5 hover:border-teal-500 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-teal-800">
                Profit Berjalan (SJ Sudah Pulang)
              </span>
              <Clock3 className="h-4 w-4 text-teal-700 shrink-0" />
            </div>
            <div
              className={`mt-3 font-mono text-xl font-bold tracking-tight tabular-nums ${
                summary.profitOnTheGo >= 0 ? 'text-teal-800' : 'text-rose-700 dark:text-rose-400'
              }`}
            >
              {formatRp(summary.profitOnTheGo)}
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-xs text-stone-500 dark:text-zinc-400 tabular-nums">
              <span>
                {summary.profitOnTheGoCount} ritase · Margin {marginPersen.replace('.', ',')}%
              </span>
              {onGoToProfitCair ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onGoToProfitCair();
                  }}
                  className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap"
                >
                  Profit Cair →
                </button>
              ) : (
                <span className="font-semibold text-teal-800 whitespace-nowrap group-hover:underline">
                  Rincian →
                </span>
              )}
            </div>
          </div>

          <div
            role="button"
            tabIndex={0}
            onClick={() => setActiveDetail('sj-belum')}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setActiveDetail('sj-belum');
              }
            }}
            className="group cursor-pointer rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 text-left transition-all hover:-translate-y-0.5 hover:border-amber-400 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-stone-500 dark:text-zinc-400">
                SJ Balik Belum Diterima
              </span>
              {summary.sjBelumBalikCount > 0 ? (
                <FileWarning className="h-4 w-4 text-amber-700 dark:text-amber-400 shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
              )}
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span
                className={`font-mono text-xl font-bold tracking-tight tabular-nums ${
                  summary.sjBelumBalikCount > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {summary.sjBelumBalikCount}
              </span>
              <span className="text-sm text-stone-500 dark:text-zinc-400">ritase</span>
            </div>
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="text-xs text-stone-500 dark:text-zinc-400">
                {summary.sjBelumBalikCount === 0
                  ? 'Semua SJ lengkap'
                  : summary.sjTelatCount > 0
                  ? `${summary.sjTelatCount} telat > 7 hari`
                  : 'Menunggu dokumen'}
              </span>
              <span className="text-xs font-semibold text-teal-700 group-hover:underline whitespace-nowrap">
                Rincian →
              </span>
            </div>
          </div>
        </div>
      )}

      {/* SUB-MENU 1: RINGKASAN UTAMA */}
      {subMenu === 'ringkasan' && !activeDetail && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="flex flex-col justify-between rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-stone-900 dark:text-zinc-100">
                <Building2 className="h-4 w-4 text-teal-700" />
                Kewajiban Per Vendor
              </div>
              <p className="mt-2 text-sm text-stone-500 dark:text-zinc-400">
                {vendorsWithUnpaidCount === 0
                  ? 'Semua vendor sudah lunas pada periode ini.'
                  : `Ada ${vendorsWithUnpaidCount} dari ${vendors.length} vendor yang memiliki tagihan belum lunas.`}
              </p>
            </div>
            <div className="mt-4 pt-3 border-t border-stone-200 dark:border-zinc-800 flex items-center justify-between">
              <span className="font-mono text-xs text-stone-500 dark:text-zinc-400 tabular-nums">
                Total belum lunas:{' '}
                <strong className="text-stone-900 dark:text-zinc-100">{formatRp(summary.sisaKewajibanVendor)}</strong>
              </span>
              <button
                type="button"
                onClick={() => onChangeSubMenu('per-vendor')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:text-teal-900 whitespace-nowrap"
              >
                Pilih Vendor
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-stone-900 dark:text-zinc-100">
                <Receipt className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                Tagihan Angkutan Klien (Siap Cetak)
              </div>
              <p className="mt-2 text-sm text-stone-500 dark:text-zinc-400">
                {summary.countPusatBelumDibayar === 0
                  ? 'Seluruh tagihan angkutan pada periode ini sudah dibayar.'
                  : `Terdapat ${summary.countPusatBelumDibayar} ritase yang belum ditagihkan / dibayar oleh klien.`}
              </p>
            </div>
            <div className="mt-4 pt-3 border-t border-stone-200 dark:border-zinc-800 flex items-center justify-between">
              <span className="font-mono text-xs text-stone-500 dark:text-zinc-400 tabular-nums">
                Total belum dibayar:{' '}
                <strong className="text-stone-900 dark:text-zinc-100">{formatRp(summary.tagihanPusatBelumDibayar)}</strong>
              </span>
              <button
                type="button"
                onClick={() => onChangeSubMenu('tagihan-pusat')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:text-teal-900 whitespace-nowrap"
              >
                Cetak Tagihan Klien
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SUB-MENU 2: PILIH VENDOR */}
      {subMenu === 'per-vendor' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <label htmlFor="sub-select-vendor" className="block text-xs font-semibold text-stone-700 dark:text-zinc-300">
                  Pilih Vendor yang Ingin Dilihat
                </label>
                <select
                  id="sub-select-vendor"
                  value={activeVendorDetail?.vendorId || ''}
                  onChange={(e) => setSelectedVendorId(e.target.value)}
                  className="mt-1.5 w-full sm:w-80 min-h-[42px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 text-sm font-semibold text-stone-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                >
                  {vendorSummaries.map((v) => (
                    <option key={v.vendorId} value={v.vendorId}>
                      {v.vendorName} — Sisa {formatRp(v.unpaidAmount)}
                    </option>
                  ))}
                </select>
              </div>

              {activeVendorDetail && (
                <button
                  type="button"
                  onClick={() => onGoToVendorNota(activeVendorDetail.vendorId)}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-teal-800 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-900 whitespace-nowrap self-start sm:self-end"
                >
                  Cetak Nota Vendor Ini
                  <ArrowUpRight className="h-4 w-4" />
                </button>
              )}
            </div>

            {vendorSummaries.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2 border-t border-stone-200 dark:border-zinc-800 pt-3">
                {vendorSummaries.map((v) => {
                  const isCurrent = activeVendorDetail?.vendorId === v.vendorId;
                  return (
                    <button
                      key={v.vendorId}
                      type="button"
                      onClick={() => setSelectedVendorId(v.vendorId)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                        isCurrent
                          ? 'border-teal-700 bg-teal-50 text-teal-800 font-semibold'
                          : 'border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 text-stone-700 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800'
                      }`}
                    >
                      {v.vendorName}{' '}
                      <span className="font-mono text-[11px] opacity-80">
                        ({v.unpaidCount} blm lunas)
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {activeVendorDetail ? (
            <div className="overflow-hidden rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
              <div className="grid grid-cols-2 gap-4 border-b border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-zinc-950/80 p-5 sm:grid-cols-4">
                <div>
                  <div className="text-xs text-stone-500 dark:text-zinc-400">Siap Tagih (SJ Lengkap)</div>
                  <div
                    className={`mt-1 font-mono text-lg font-bold tabular-nums ${
                      activeVendorDetail.unpaidAmount === 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {formatRp(activeVendorDetail.unpaidAmount)}
                  </div>
                  {activeVendorDetail.heldSjCount > 0 && (
                    <div className="mt-0.5 font-mono text-[11px] text-rose-700 dark:text-rose-400 tabular-nums">
                      Tertahan SJ: {activeVendorDetail.heldSjCount} ({formatRp(activeVendorDetail.heldSjAmount)})
                    </div>
                  )}
                </div>
                <div>
                  <div className="text-xs text-stone-500 dark:text-zinc-400">Ritase Siap Bayar</div>
                  <div className="mt-1 font-mono text-lg font-bold text-stone-900 dark:text-zinc-100 tabular-nums">
                    {activeVendorDetail.unpaidCount} / {activeVendorDetail.totalRitase}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-stone-500 dark:text-zinc-400">Total Tonase Bongkar</div>
                  <div className="mt-1 font-mono text-lg font-bold text-stone-900 dark:text-zinc-100 tabular-nums">
                    {formatRibuan(activeVendorDetail.totalTonase)} Kg
                  </div>
                </div>
                <div>
                  <div className="text-xs text-stone-500 dark:text-zinc-400">Total Ongkos (Arsip+Aktif)</div>
                  <div className="mt-1 font-mono text-lg font-bold text-stone-900 dark:text-zinc-100 tabular-nums">
                    {formatRp(activeVendorDetail.totalNilaiOngkos)}
                  </div>
                </div>
              </div>

              {activeVendorDetail.items.length === 0 ? (
                <div className="p-8 text-center text-sm text-stone-500 dark:text-zinc-400">
                  Belum ada data ritase untuk vendor ini pada periode terpilih.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-stone-200 dark:border-zinc-800 bg-stone-50/70 dark:bg-zinc-950/60 font-semibold text-stone-500 dark:text-zinc-400">
                        <th className="px-4 py-3">Tanggal</th>
                        <th className="px-3 py-3">Nopol / Sopir</th>
                        <th className="px-3 py-3">Muatan &amp; Rute</th>
                        <th className="px-3 py-3 text-right">Bongkar (Kg)</th>
                        <th className="px-3 py-3 text-right">Ongkos Vendor</th>
                        <th className="px-3 py-3 text-right">Uang Jalan</th>
                        <th className="px-4 py-3 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-200/80 dark:divide-zinc-800">
                      {activeVendorDetail.items
                        .slice()
                        .sort((a, b) => b.tanggalMuat.localeCompare(a.tanggalMuat))
                        .map((r) => {
                          const m = computeRitaseMetrics(r);
                          return (
                            <tr key={r.id} className="hover:bg-stone-50 dark:hover:bg-zinc-800/60">
                              <td className="px-4 py-3 font-mono text-stone-800 dark:text-zinc-200 tabular-nums">
                                {formatTanggalPendek(r.tanggalMuat)}
                              </td>
                              <td className="px-3 py-3">
                                <span className="font-mono font-semibold text-teal-700">
                                  {r.nopol}
                                </span>
                                <span className="text-slate-600"> · </span>
                                <span className="text-stone-700 dark:text-zinc-300">{r.namaSopir}</span>
                              </td>
                              <td className="px-3 py-3 text-stone-700 dark:text-zinc-300">
                                {r.jenisMuatan} ({r.lokasiMuat} → {r.lokasiBongkar})
                              </td>
                              <td className="px-3 py-3 text-right font-mono text-stone-800 dark:text-zinc-200 tabular-nums">
                                {m.isSelesaiBongkar ? formatRibuan(r.beratBongkarKg) : m.timbanganStatus}
                              </td>
                              <td className="px-3 py-3 text-right font-mono font-semibold text-stone-900 dark:text-zinc-100 tabular-nums">
                                {m.isSelesaiBongkar ? formatRp(m.jumlahOngkosVendor) : '-'}
                              </td>
                              <td className="px-3 py-3 text-right font-mono text-stone-700 dark:text-zinc-300 tabular-nums">
                                <div>
                                  {formatRp(m.uangJalan)} ({m.sumberUangJalan}
                                  {m.sumberUangJalan === 'Pusat'
                                    ? m.uangJalanHoldBroker > 0
                                      ? m.uangJalanVendor > 0
                                        ? ' · Sebagian Hold'
                                        : ' · Hold Broker'
                                      : ' · Tf Vendor'
                                    : ''}
                                  )
                                </div>
                                {m.uangJalanHoldBroker > 0 && (
                                  <div className="text-[10px] text-amber-800 dark:text-amber-300">
                                    Tf {formatRp(m.uangJalanVendor)} · Hold {formatRp(m.uangJalanHoldBroker)}
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3 text-right font-semibold">
                                <span
                                  className={
                                    r.vendorPaymentStatus === 'Lunas'
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : 'text-amber-700 dark:text-amber-400'
                                  }
                                >
                                  {r.vendorPaymentStatus === 'Lunas' ? 'LUNAS' : 'Belum Lunas'}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-8 text-center text-sm text-stone-500 dark:text-zinc-400">
              Belum ada vendor terdaftar.
            </div>
          )}
        </div>
      )}

      {/* SUB-MENU 3: TAGIHAN ANGKUTAN KLIEN (BERSIH TANPA KATA PUSAT & TANPA PROFIT) */}
      {subMenu === 'tagihan-pusat' && (
        <div className="space-y-4">
          <div className="no-print rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4">
            {/* Baris 1: Pilih Master Klien, Nama Klien, Nama Pengirim, Rekening Tujuan */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {clients.length > 0 && (
                <div>
                  <label htmlFor="pusat-client-filter" className="block text-xs font-semibold text-stone-700 dark:text-zinc-300">
                    Pilih Klien (Master Klien)
                  </label>
                  <select
                    id="pusat-client-filter"
                    value={pusatClientFilter}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPusatClientFilter(val);
                      if (val !== 'all') {
                        const found = clients.find((c) => c.id === val);
                        if (found) {
                          setClientName(found.name);
                          if (found.paymentInfo) setClientPaymentInfo(found.paymentInfo);
                        }
                      }
                    }}
                    className="mt-1.5 w-full min-h-[40px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 text-sm font-medium text-stone-900 dark:text-zinc-100"
                  >
                    <option value="all">Semua Klien</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label htmlFor="invoice-client-name" className="block text-xs font-semibold text-stone-700 dark:text-zinc-300">
                  Kepada Yth. (Nama Perusahaan / Klien)
                </label>
                <input
                  id="invoice-client-name"
                  type="text"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  onBlur={() =>
                    onUpdateAppSettings?.({ defaultClientName: clientName.trim() })
                  }
                  placeholder="Contoh: PT Charoen Pokphand / Bagian Keuangan"
                  className="mt-1.5 w-full min-h-[40px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 text-sm text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                />
              </div>

              <div>
                <label htmlFor="invoice-company-name" className="block text-xs font-semibold text-stone-700 dark:text-zinc-300">
                  Dari / Nama Usaha Anda
                </label>
                <input
                  id="invoice-company-name"
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  onBlur={() =>
                    onUpdateAppSettings?.({
                      companyName: companyName.trim() || 'Smart Transportir',
                    })
                  }
                  placeholder="Smart Transportir"
                  className="mt-1.5 w-full min-h-[40px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 text-sm text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                />
              </div>

              <div>
                <label htmlFor="invoice-payment-info" className="block text-xs font-semibold text-stone-700 dark:text-zinc-300">
                  Rekening Tujuan Transfer (Punya Kita)
                </label>
                <input
                  id="invoice-payment-info"
                  type="text"
                  value={clientPaymentInfo}
                  onChange={(e) => setClientPaymentInfo(e.target.value)}
                  onBlur={() =>
                    onUpdateAppSettings?.({ defaultClientPaymentInfo: clientPaymentInfo.trim() })
                  }
                  placeholder="BCA 1234567890 a/n ..."
                  className="mt-1.5 w-full min-h-[40px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 font-mono text-sm text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                />
              </div>

              <div className="flex flex-col justify-end">
                <label className="flex min-h-[40px] cursor-pointer items-center gap-2.5 rounded-lg border border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-zinc-950/80 px-3.5 py-2 text-xs font-medium text-stone-800 dark:text-zinc-200 select-none">
                  <input
                    type="checkbox"
                    checked={showVendorColumn}
                    onChange={(e) => setShowVendorColumn(e.target.checked)}
                    className="h-4 w-4 rounded border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-blue-500 focus:ring-teal-600"
                  />
                  <span>Tampilkan kolom nama vendor di cetakan</span>
                </label>
              </div>
            </div>

            {/* Baris 2: Filter Armada, Status Pembayaran Klien, Rentang Tanggal, Total Tagihan */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <div>
                <label htmlFor="pusat-vendor-filter" className="block text-xs font-semibold text-stone-700 dark:text-zinc-300">
                  Filter Armada / Vendor
                </label>
                <select
                  id="pusat-vendor-filter"
                  value={pusatVendorFilter}
                  onChange={(e) => setPusatVendorFilter(e.target.value)}
                  className="mt-1.5 w-full min-h-[40px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 text-sm font-medium text-stone-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                >
                  <option value="all">Semua Armada (Gabungan)</option>
                  {vendors.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="pusat-pay-filter" className="block text-xs font-semibold text-stone-700 dark:text-zinc-300">
                  Status Pembayaran Klien
                </label>
                <select
                  id="pusat-pay-filter"
                  value={pusatPayFilter}
                  onChange={(e) =>
                    setPusatPayFilter(e.target.value as 'unpaid' | 'paid' | 'all')
                  }
                  className="mt-1.5 w-full min-h-[40px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 text-sm text-stone-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                >
                  <option value="unpaid">Belum Dibayar</option>
                  <option value="paid">Sudah Dibayar</option>
                  <option value="all">Semua Status</option>
                </select>
              </div>

              <div>
                <label htmlFor="pusat-date-from" className="block text-xs font-semibold text-stone-700 dark:text-zinc-300">
                  Dari Tanggal Muat
                </label>
                <input
                  id="pusat-date-from"
                  type="date"
                  value={pusatDateFrom}
                  onChange={(e) => setPusatDateFrom(e.target.value)}
                  className="mt-1.5 w-full min-h-[40px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 font-mono text-sm text-stone-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                />
              </div>

              <div>
                <label htmlFor="pusat-date-to" className="block text-xs font-semibold text-stone-700 dark:text-zinc-300">
                  Sampai Tanggal Muat
                </label>
                <div className="mt-1.5 flex items-center gap-2">
                  <input
                    id="pusat-date-to"
                    type="date"
                    value={pusatDateTo}
                    onChange={(e) => setPusatDateTo(e.target.value)}
                    className="w-full min-h-[40px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 font-mono text-sm text-stone-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                  />
                  {(pusatDateFrom || pusatDateTo) && (
                    <button
                      type="button"
                      onClick={() => {
                        setPusatDateFrom('');
                        setPusatDateTo('');
                      }}
                      className="min-h-[40px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-2.5 py-2 text-xs font-medium text-stone-700 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800 whitespace-nowrap"
                    >
                      Reset
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-col justify-end rounded-lg border border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-zinc-950/80 px-4 py-2.5">
                <div className="text-[11px] font-medium text-stone-500 dark:text-zinc-400">
                  Dipilih {selectedPusatItems.length}/{pusatBillingItems.length} Ritase ·{' '}
                  {formatRibuan(pusatBillingTotals.totalTonase)} Kg
                </div>
                <div className="font-mono text-lg font-bold text-stone-900 dark:text-zinc-100 tabular-nums">
                  {formatRp(pusatBillingTotals.totalTagihanPusat)}
                </div>
              </div>
            </div>

            {/* Pilihan Printer Windows PC */}
            {isDesktop && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-zinc-950/80 px-3.5 py-2.5">
                <label htmlFor="pusat-printer-select" className="text-xs font-semibold text-stone-700 dark:text-zinc-300 whitespace-nowrap">
                  Printer PC:
                </label>
                <select
                  id="pusat-printer-select"
                  value={selectedPrinter}
                  onChange={(e) => {
                    const next = e.target.value;
                    setSelectedPrinter(next);
                    onUpdateAppSettings?.({ preferredPrinter: next });
                  }}
                  className="min-h-[36px] flex-1 min-w-[200px] max-w-sm rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1 text-xs text-stone-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                >
                  {printers.length === 0 ? (
                    <option value="">Printer Default Windows</option>
                  ) : (
                    printers.map((p) => (
                      <option key={p.name} value={p.name}>
                        {p.displayName || p.name}
                        {p.isDefault ? ' (Default)' : ''}
                      </option>
                    ))
                  )}
                </select>
                <button
                  type="button"
                  onClick={refreshPrinters}
                  title="Muat ulang daftar printer"
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1 text-xs font-medium text-stone-700 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Refresh Printer
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 dark:border-zinc-800 pt-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={pusatBillingTotals.unpaidCount === 0}
                  onClick={() => {
                    const unpaidIds = selectedPusatItems
                      .filter((r) => r.pusatPaymentStatus === 'Belum Dibayar Pusat')
                      .map((r) => r.id);
                    const noNota = saveClientArchive('Sudah Dibayar');
                    onMarkMultiplePusatPaid(unpaidIds);
                    onNotify(
                      noNota
                        ? `${unpaidIds.length} tagihan ditandai Sudah Dibayar & diarsipkan (${noNota}).`
                        : `${unpaidIds.length} tagihan ditandai Sudah Dibayar.`
                    );
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700/80 bg-emerald-50 dark:bg-emerald-950/45 px-3.5 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Tandai Terpilih Dibayar ({pusatBillingTotals.unpaidCount})
                </button>

                {onAddNotaArchive && (
                  <button
                    type="button"
                    disabled={selectedPusatItems.length === 0}
                    onClick={() => {
                      const noNota = saveClientArchive(
                        pusatPayFilter === 'paid' ? 'Sudah Dibayar' : 'Diterbitkan / Belum Dibayar'
                      );
                      if (noNota) {
                        onNotify(`Tagihan Klien disimpan ke Riwayat Arsip (${noNota}).`);
                      }
                    }}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-1.5 text-xs font-semibold text-stone-800 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800 disabled:opacity-45 whitespace-nowrap"
                  >
                    <Archive className="h-3.5 w-3.5" />
                    Simpan Arsip
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={selectedPusatItems.length === 0}
                  onClick={handleCopyPusatWa}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3.5 py-1.5 text-xs font-semibold text-stone-800 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800 disabled:opacity-45 whitespace-nowrap"
                >
                  {copiedPusatWa ? (
                    <Check className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedPusatWa ? 'Tersalin' : 'Salin Tagihan WA'}
                </button>

                <button
                  type="button"
                  disabled={pusatBillingItems.length === 0 || exportingPusatExcel}
                  onClick={handleExportPusatExcel}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700/80 bg-emerald-800 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-45 whitespace-nowrap"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  {exportingPusatExcel ? 'Menyiapkan...' : 'Download Excel (.xlsx)'}
                </button>

                {isDesktop ? (
                  <>
                    <button
                      type="button"
                      disabled={pusatBillingItems.length === 0}
                      onClick={() =>
                        savePageAsPdf(`Tagihan-Angkutan-${getTodayIso()}.pdf`, onNotify)
                      }
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-teal-300 bg-teal-50 px-3.5 py-1.5 text-xs font-semibold text-teal-900 hover:bg-teal-100 disabled:opacity-45 whitespace-nowrap"
                    >
                      <FileDown className="h-3.5 w-3.5" />
                      Simpan PDF
                    </button>

                    <button
                      type="button"
                      disabled={pusatBillingItems.length === 0}
                      onClick={() =>
                        printCurrentPage({
                          deviceName: selectedPrinter,
                          silent: true,
                          onNotify,
                        })
                      }
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-teal-800 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-900 disabled:opacity-45 whitespace-nowrap"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Print Langsung
                    </button>

                    <button
                      type="button"
                      disabled={pusatBillingItems.length === 0}
                      onClick={() =>
                        printCurrentPage({
                          deviceName: selectedPrinter,
                          silent: false,
                          onNotify,
                        })
                      }
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-1.5 text-xs font-semibold text-stone-800 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800 disabled:opacity-45 whitespace-nowrap"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Print (Dialog)
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={pusatBillingItems.length === 0 || exportingPusatPdf}
                      onClick={handleExportPusatPdf}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-teal-800 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-900 disabled:opacity-45 whitespace-nowrap"
                    >
                      <FileDown className="h-3.5 w-3.5" />
                      {exportingPusatPdf
                        ? 'Menyiapkan PDF...'
                        : isNativeAndroid
                        ? 'Simpan / Cetak PDF'
                        : 'Simpan PDF'}
                    </button>

                    {!isNativeAndroid && (
                      <button
                        type="button"
                        disabled={pusatBillingItems.length === 0}
                        onClick={() => printCurrentPage({ onNotify })}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3.5 py-1.5 text-xs font-semibold text-stone-800 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800 disabled:opacity-45 whitespace-nowrap"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        Cetak / Print Tagihan
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>

          {(pusatPendingBongkarCount > 0 || pusatPendingSjCount > 0) && (
            <div className="no-print space-y-2">
              {pusatPendingBongkarCount > 0 && (
                <div className="rounded-xl border border-amber-300 dark:border-amber-700/80 bg-amber-50 dark:bg-amber-950/45 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
                  Ada <strong className="text-amber-900 dark:text-amber-200">{pusatPendingBongkarCount} ritase</strong> belum diisi Berat Bongkar, sehingga belum dimasukkan ke tagihan.
                </div>
              )}
              {pusatPendingSjCount > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 dark:border-amber-700/80 bg-amber-50 dark:bg-amber-950/45 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
                  <span>
                    Ada <strong className="text-amber-900 dark:text-amber-200">{pusatPendingSjCount} ritase</strong> sudah bongkar tetapi Surat Jalan belum balik (belum lengkap), sehingga belum dimasukkan ke tagihan klien.
                  </span>
                  <button
                    type="button"
                    onClick={onGoToUnreturnedSj}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber-300/70 bg-amber-100 dark:bg-amber-900/45 px-2.5 py-1 text-xs font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-800/60"
                  >
                    Cek SJ Belum Balik
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Printable White Paper Preview — Bebas kata "Pusat" & bebas data profit/vendor internal */}
          <div className="print-only-container rounded-xl border border-stone-300 bg-white p-5 sm:p-8 text-black">
            <h2 className="text-center text-lg font-bold tracking-tight text-black sm:text-xl">
              RINCIAN TAGIHAN ANGKUTAN
            </h2>

            <div className="mt-4 mb-4 grid grid-cols-1 gap-y-1 text-xs text-black sm:grid-cols-2 sm:gap-x-6 sm:text-sm">
              <div className="grid grid-cols-[120px_12px_1fr] gap-y-1">
                <div className="font-semibold">Kepada Yth.</div>
                <div className="font-semibold">:</div>
                <div className="font-semibold">
                  {clientName.trim() || 'Pimpinan / Bagian Keuangan'}
                </div>

                <div className="font-semibold">Dari</div>
                <div className="font-semibold">:</div>
                <div>{companyName.trim() || 'Smart Transportir'}</div>

                {showVendorColumn && (
                  <>
                    <div className="font-semibold">Armada</div>
                    <div className="font-semibold">:</div>
                    <div>
                      {pusatVendorFilter === 'all'
                        ? 'Semua Armada'
                        : vendorMap.get(pusatVendorFilter)?.name || '-'}
                    </div>
                  </>
                )}
              </div>

              <div className="grid grid-cols-[120px_12px_1fr] gap-y-1 sm:justify-end">
                <div className="font-semibold">Periode</div>
                <div className="font-semibold">:</div>
                <div>{pusatPeriodeLabel}</div>

                <div className="font-semibold">Tanggal Cetak</div>
                <div className="font-semibold">:</div>
                <div>{formatTanggalPendek(getTodayIso())}</div>
              </div>
            </div>

            {pusatBillingItems.length === 0 ? (
              <div className="py-10 text-center text-sm text-stone-500">
                Tidak ada data tagihan angkutan untuk filter saat ini.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="print-table w-full border-collapse border border-slate-900 text-xs text-black">
                  <thead>
                    <tr className="bg-slate-200 font-bold text-black">
                      <th className="no-print border border-slate-900 px-2 py-2 text-center w-9">
                        <input
                          type="checkbox"
                          checked={
                            pusatBillingItems.length > 0 &&
                            selectedPusatItems.length === pusatBillingItems.length
                          }
                          onChange={toggleAllPusatSelection}
                          aria-label="Pilih semua ritase tagihan"
                          className="h-4 w-4 accent-blue-600"
                        />
                      </th>
                      <th className="border border-slate-900 px-2 py-2 text-center w-9">No</th>
                      <th className="border border-slate-900 px-2 py-2 text-center whitespace-nowrap">
                        Tanggal
                      </th>
                      {showVendorColumn && (
                        <th className="border border-slate-900 px-2 py-2 text-left">
                          Armada / Vendor
                        </th>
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
                        Harga/Kg
                      </th>
                      {pusatBillingTotals.totalPotonganUjPusat > 0 && (
                        <>
                          <th className="border border-slate-900 px-2 py-2 text-right whitespace-nowrap">
                            Jumlah Tagihan
                          </th>
                          <th className="border border-slate-900 px-2 py-2 text-right whitespace-nowrap">
                            Pot. Uang Jalan
                          </th>
                        </>
                      )}
                      <th className="border border-slate-900 px-2 py-2 text-right whitespace-nowrap">
                        {pusatBillingTotals.totalPotonganUjPusat > 0
                          ? 'Sisa Tagihan'
                          : 'Total Tagihan'}
                      </th>
                      <th className="no-print border border-slate-900 px-2 py-2 text-center whitespace-nowrap">
                        Status Bayar (1-Klik)
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {pusatBillingItems.map((r, idx) => {
                      const m = computeRitaseMetrics(r);
                      const isPusatPaid = r.pusatPaymentStatus === 'Sudah Dibayar Pusat';
                      const isChecked = !excludedPusatIds.has(r.id);
                      const displayNo = isChecked
                        ? selectedPusatItems.findIndex((item) => item.id === r.id) + 1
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
                              onChange={() => togglePusatItemSelection(r.id)}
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
                          {showVendorColumn && (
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
                          <td className="border border-slate-900 px-2 py-1.5 text-right font-mono tabular-nums">
                            {formatRibuan(r.beratBongkarKg)}
                          </td>
                          <td className="border border-slate-900 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                            {formatRp(r.hargaPusatPerKg)}
                          </td>
                          {pusatBillingTotals.totalPotonganUjPusat > 0 && (
                            <>
                              <td className="border border-slate-900 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                                {formatRp(m.tagihanBrutoPusat)}
                              </td>
                              <td className="border border-slate-900 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                                {m.uangJalanPusat > 0 ? formatRp(m.uangJalanPusat) : '-'}
                              </td>
                            </>
                          )}
                          <td className="border border-slate-900 px-2 py-1.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                            {formatRp(m.tagihanPusat)}
                          </td>
                          <td className="no-print border border-slate-900 px-2 py-1.5 text-center whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                onTogglePusatPaymentStatus(r.id);
                                onNotify(
                                  isPusatPaid
                                    ? `Tagihan ${r.nopol} diubah menjadi Belum Dibayar.`
                                    : `Tagihan ${r.nopol} ditandai Sudah Dibayar.`
                                );
                              }}
                              className={`inline-flex min-h-[28px] items-center gap-1 rounded border px-2 py-1 text-[11px] font-bold transition-colors ${
                                isPusatPaid
                                  ? 'border-emerald-300 bg-emerald-100 text-emerald-900 hover:bg-emerald-200'
                                  : 'border-amber-300 bg-amber-100 text-amber-950 hover:bg-amber-200'
                              }`}
                            >
                              <CheckCircle2 className="h-3 w-3 shrink-0" />
                              {isPusatPaid ? 'Sudah Dibayar' : 'Belum Dibayar'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                    <tr className="print-row-highlight bg-slate-200 font-bold text-black">
                      <td className="no-print border border-slate-900 px-2 py-2"></td>
                      <td
                        colSpan={7 + (showVendorColumn ? 1 : 0)}
                        className="border border-slate-900 px-3 py-2 text-right"
                      >
                        {pusatBillingTotals.totalPotonganUjPusat > 0
                          ? 'Total Sisa Tagihan Angkutan'
                          : 'Total Tagihan Angkutan'}
                      </td>
                      <td className="border border-slate-900 px-2 py-2 text-right font-mono tabular-nums">
                        {formatRibuan(pusatBillingTotals.totalTonase)}
                      </td>
                      <td className="border border-slate-900 px-2 py-2"></td>
                      {pusatBillingTotals.totalPotonganUjPusat > 0 && (
                        <>
                          <td className="border border-slate-900 px-2 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                            {formatRp(pusatBillingTotals.totalTagihanBrutoPusat)}
                          </td>
                          <td className="border border-slate-900 px-2 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                            {formatRp(pusatBillingTotals.totalPotonganUjPusat)}
                          </td>
                        </>
                      )}
                      <td className="border border-slate-900 px-2 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatRp(pusatBillingTotals.totalTagihanPusat)}
                      </td>
                      <td className="no-print border border-slate-900 px-2 py-2"></td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}

            {clientPaymentInfo.trim() && (
              <div className="mt-5 border-t border-slate-400 pt-3 text-xs text-black sm:text-sm">
                <div className="font-bold">Pembayaran dapat ditransfer ke rekening berikut:</div>
                <div className="mt-0.5 font-mono">{clientPaymentInfo.trim()}</div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
