import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Camera,
  CheckCircle2,
  Clock3,
  FileWarning,
  Receipt,
  Search,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { Client, Ritase, Vendor } from '../types/transport';
import {
  computeRitaseMetrics,
  formatBulanLabel,
  formatRibuan,
  formatRp,
  formatTanggalPendek,
  getDaysSince,
  isRitaseProfitBerjalan,
} from '../utils/formatters';

export type DashboardDetailType = 'piutang' | 'kewajiban' | 'profit' | 'sj-belum';

interface DashboardDetailViewProps {
  detailType: DashboardDetailType;
  selectedMonth: string;
  ritase: Ritase[];
  vendors: Vendor[];
  clients: Client[];
  onBack: () => void;
  onGoToTagihanKlien: (clientId?: string) => void;
  onGoToVendorNota: (vendorId: string) => void;
  onGoToProfitCair?: () => void;
  onGoToUnreturnedSj: () => void;
}

export function DashboardDetailView({
  detailType,
  selectedMonth,
  ritase,
  vendors,
  clients,
  onBack,
  onGoToTagihanKlien,
  onGoToVendorNota,
  onGoToProfitCair,
  onGoToUnreturnedSj,
}: DashboardDetailViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [vendorFilter, setVendorFilter] = useState('all');
  const [clientFilter, setClientFilter] = useState('all');
  const [sjScope, setSjScope] = useState<'ready' | 'held' | 'all'>('ready');
  const [agingScope, setAgingScope] = useState<'all' | 'late' | 'normal'>('all');
  const [profitSort, setProfitSort] = useState<'profit-desc' | 'profit-asc' | 'newest' | 'oldest'>(
    'profit-desc'
  );

  const vendorMap = useMemo(() => {
    const map = new Map<string, Vendor>();
    for (const v of vendors) map.set(v.id, v);
    return map;
  }, [vendors]);

  const clientMap = useMemo(() => {
    const map = new Map<string, Client>();
    for (const c of clients) map.set(c.id, c);
    return map;
  }, [clients]);

  const periodeLabel =
    selectedMonth === 'all' ? 'Semua Waktu' : formatBulanLabel(selectedMonth);

  const matchesSearchAndParties = (r: Ritase) => {
    if (vendorFilter !== 'all' && r.vendorId !== vendorFilter) return false;
    if (clientFilter !== 'all' && (r.clientId || '') !== clientFilter) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    const vendorName = (vendorMap.get(r.vendorId)?.name || '').toLowerCase();
    const clientName = (r.clientId ? clientMap.get(r.clientId)?.name || '' : '').toLowerCase();
    return (
      r.nopol.toLowerCase().includes(q) ||
      r.namaSopir.toLowerCase().includes(q) ||
      r.jenisMuatan.toLowerCase().includes(q) ||
      r.lokasiMuat.toLowerCase().includes(q) ||
      r.lokasiBongkar.toLowerCase().includes(q) ||
      vendorName.includes(q) ||
      clientName.includes(q)
    );
  };

  // Precomputed rows & totals for each detail screen (exact parity with DashboardTab summary)
  const data = useMemo(() => {
    const rows = ritase.map((r) => {
      const m = computeRitaseMetrics(r);
      const isSjLengkap = r.docStatus === 'SJ & Tiket Timbang Lengkap';
      const ageDays = getDaysSince(r.tanggalMuat);
      return { r, m, isSjLengkap, ageDays };
    });

    // 1. Piutang Klien
    const piutangAll = rows.filter(
      (x) => x.m.isSelesaiBongkar && x.r.pusatPaymentStatus === 'Belum Dibayar Pusat'
    );
    const piutangReady = piutangAll.filter((x) => x.isSjLengkap);
    const piutangHeld = piutangAll.filter((x) => !x.isSjLengkap);
    const piutangMacet = piutangReady.filter((x) => x.ageDays >= 14);

    // 2. Kewajiban Vendor
    const kewajibanAll = rows.filter(
      (x) => x.m.isSelesaiBongkar && x.r.vendorPaymentStatus === 'Belum Lunas'
    );
    const kewajibanReady = kewajibanAll.filter((x) => x.isSjLengkap);
    const kewajibanHeld = kewajibanAll.filter((x) => !x.isSjLengkap);

    // 3. Profit Berjalan
    const profitAll = rows.filter((x) => x.m.isSelesaiBongkar && isRitaseProfitBerjalan(x.r));

    // 4. SJ Belum Balik
    const sjBelumAll = rows.filter((x) => !x.isSjLengkap);
    const sjBelumLate = sjBelumAll.filter((x) => x.ageDays >= 7);
    const sjBelumNormal = sjBelumAll.filter((x) => x.ageDays < 7);

    return {
      piutangAll,
      piutangReady,
      piutangHeld,
      piutangMacet,
      kewajibanAll,
      kewajibanReady,
      kewajibanHeld,
      profitAll,
      sjBelumAll,
      sjBelumLate,
      sjBelumNormal,
    };
  }, [ritase]);

  const vendorDebtRecap = useMemo(() => {
    const map = new Map<
      string,
      { vendorId: string; vendorName: string; readyCount: number; readyAmount: number; heldCount: number }
    >();
    for (const x of data.kewajibanAll) {
      const vName = vendorMap.get(x.r.vendorId)?.name || 'Vendor Lainnya';
      const entry = map.get(x.r.vendorId) || {
        vendorId: x.r.vendorId,
        vendorName: vName,
        readyCount: 0,
        readyAmount: 0,
        heldCount: 0,
      };
      if (x.isSjLengkap) {
        entry.readyCount += 1;
        entry.readyAmount += x.m.sisaKewajibanVendor;
      } else {
        entry.heldCount += 1;
      }
      map.set(x.r.vendorId, entry);
    }
    return Array.from(map.values()).sort((a, b) => b.readyAmount - a.readyAmount);
  }, [data.kewajibanAll, vendorMap]);

  const profitVendorRecap = useMemo(() => {
    const map = new Map<
      string,
      { vendorId: string; vendorName: string; count: number; bruto: number; vendorCost: number; profit: number }
    >();
    for (const x of data.profitAll) {
      const vName = vendorMap.get(x.r.vendorId)?.name || 'Vendor Lainnya';
      const entry = map.get(x.r.vendorId) || {
        vendorId: x.r.vendorId,
        vendorName: vName,
        count: 0,
        bruto: 0,
        vendorCost: 0,
        profit: 0,
      };
      entry.count += 1;
      entry.bruto += x.m.tagihanBrutoPusat;
      entry.vendorCost += x.m.jumlahOngkosVendor;
      entry.profit += x.m.keuntungan;
      map.set(x.r.vendorId, entry);
    }
    return Array.from(map.values()).sort((a, b) => b.profit - a.profit);
  }, [data.profitAll, vendorMap]);

  const activeRows = useMemo(() => {
    if (detailType === 'piutang') {
      const base =
        sjScope === 'ready'
          ? data.piutangReady
          : sjScope === 'held'
          ? data.piutangHeld
          : data.piutangAll;
      return base
        .filter((x) => matchesSearchAndParties(x.r))
        .sort((a, b) => a.r.tanggalMuat.localeCompare(b.r.tanggalMuat));
    }
    if (detailType === 'kewajiban') {
      const base =
        sjScope === 'ready'
          ? data.kewajibanReady
          : sjScope === 'held'
          ? data.kewajibanHeld
          : data.kewajibanAll;
      return base
        .filter((x) => matchesSearchAndParties(x.r))
        .sort((a, b) => a.r.tanggalMuat.localeCompare(b.r.tanggalMuat));
    }
    if (detailType === 'profit') {
      const list = data.profitAll.filter((x) => matchesSearchAndParties(x.r));
      return list.sort((a, b) => {
        if (profitSort === 'profit-desc') return b.m.keuntungan - a.m.keuntungan;
        if (profitSort === 'profit-asc') return a.m.keuntungan - b.m.keuntungan;
        if (profitSort === 'newest') return b.r.tanggalMuat.localeCompare(a.r.tanggalMuat);
        return a.r.tanggalMuat.localeCompare(b.r.tanggalMuat);
      });
    }
    // sj-belum
    const base =
      agingScope === 'late'
        ? data.sjBelumLate
        : agingScope === 'normal'
        ? data.sjBelumNormal
        : data.sjBelumAll;
    return base
      .filter((x) => matchesSearchAndParties(x.r))
      .sort((a, b) => a.r.tanggalMuat.localeCompare(b.r.tanggalMuat));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    detailType,
    sjScope,
    agingScope,
    profitSort,
    searchQuery,
    vendorFilter,
    clientFilter,
    data,
    vendorMap,
    clientMap,
  ]);

  const headerMeta = {
    piutang: {
      title: 'Rincian Piutang Klien',
      subtitle: `Daftar ritase yang belum dibayar klien pada periode ${periodeLabel}. Klik "Tagih" hanya saat ingin membuat invoice / menagih.`,
      icon: Receipt,
      iconColor: 'text-teal-700',
    },
    kewajiban: {
      title: 'Rincian Kewajiban Vendor',
      subtitle: `Daftar ongkos angkut yang belum lunas ke vendor pada periode ${periodeLabel}. Klik "Bayar / Nota" saat siap melunasi.`,
      icon: Wallet,
      iconColor: 'text-amber-700 dark:text-amber-400',
    },
    profit: {
      title: 'Rincian Profit Berjalan',
      subtitle: `Selisih tagihan klien dan ongkos vendor untuk ritase yang sudah bongkar & SJ lengkap pada periode ${periodeLabel}.`,
      icon: Clock3,
      iconColor: 'text-teal-700',
    },
    'sj-belum': {
      title: 'Rincian SJ Belum Balik',
      subtitle: `Daftar ritase yang Surat Jalan & tiket timbangnya belum diterima pada periode ${periodeLabel}, diurutkan dari yang paling lama.`,
      icon: FileWarning,
      iconColor: 'text-amber-700 dark:text-amber-400',
    },
  }[detailType];

  const HeaderIcon = headerMeta.icon;

  const piutangReadySum = data.piutangReady.reduce((s, x) => s + x.m.tagihanPusat, 0);
  const piutangHeldSum = data.piutangHeld.reduce((s, x) => s + x.m.tagihanPusat, 0);
  const piutangMacetSum = data.piutangMacet.reduce((s, x) => s + x.m.tagihanPusat, 0);

  const kewajibanReadySum = data.kewajibanReady.reduce((s, x) => s + x.m.sisaKewajibanVendor, 0);
  const kewajibanHeldSum = data.kewajibanHeld.reduce((s, x) => s + x.m.sisaKewajibanVendor, 0);

  const profitSum = data.profitAll.reduce((s, x) => s + x.m.keuntungan, 0);
  const profitBrutoSum = data.profitAll.reduce((s, x) => s + x.m.tagihanBrutoPusat, 0);
  const profitVendorSum = data.profitAll.reduce((s, x) => s + x.m.jumlahOngkosVendor, 0);
  const profitMarginPct =
    profitBrutoSum > 0 ? ((profitSum / profitBrutoSum) * 100).toFixed(1).replace('.', ',') : '0,0';

  const sjHeldPiutang = data.sjBelumAll
    .filter((x) => x.m.isSelesaiBongkar && x.r.pusatPaymentStatus === 'Belum Dibayar Pusat')
    .reduce((s, x) => s + x.m.tagihanPusat, 0);
  const sjHeldVendor = data.sjBelumAll
    .filter((x) => x.m.isSelesaiBongkar && x.r.vendorPaymentStatus === 'Belum Lunas')
    .reduce((s, x) => s + x.m.sisaKewajibanVendor, 0);

  const activeTonaseTotal = activeRows.reduce((s, x) => s + (x.r.beratBongkarKg || 0), 0);
  const activeNominalTotal = activeRows.reduce((s, x) => {
    if (detailType === 'piutang') return s + x.m.tagihanPusat;
    if (detailType === 'kewajiban') return s + x.m.sisaKewajibanVendor;
    if (detailType === 'profit') return s + x.m.keuntungan;
    return s + (x.m.isSelesaiBongkar && x.r.pusatPaymentStatus === 'Belum Dibayar Pusat' ? x.m.tagihanPusat : 0);
  }, 0);
  const activeVendorHeldTotal = activeRows.reduce((s, x) => {
    if (
      detailType === 'sj-belum' &&
      x.m.isSelesaiBongkar &&
      x.r.vendorPaymentStatus === 'Belum Lunas'
    ) {
      return s + x.m.sisaKewajibanVendor;
    }
    return s;
  }, 0);

  return (
    <div className="no-print space-y-5">
      {/* Top Bar: Back + Title + Explicit Action CTA */}
      <div className="flex flex-col gap-3 rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-800/80 px-3 py-1.5 text-xs font-semibold text-stone-800 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-700 transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Kembali</span>
          </button>
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-stone-900 dark:text-zinc-100 sm:text-lg">
              <HeaderIcon className={`h-4 w-4 shrink-0 ${headerMeta.iconColor}`} />
              <span>{headerMeta.title}</span>
            </h2>
            <p className="mt-0.5 text-xs text-stone-500 dark:text-zinc-400">
              {headerMeta.subtitle}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {detailType === 'piutang' && (
            <button
              type="button"
              onClick={() => onGoToTagihanKlien(clientFilter !== 'all' ? clientFilter : undefined)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-teal-800 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-900 whitespace-nowrap"
            >
              <Receipt className="h-3.5 w-3.5" />
              <span>Masuk Tagihan Klien</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}

          {detailType === 'kewajiban' && (
            <button
              type="button"
              onClick={() => onGoToVendorNota(vendorFilter !== 'all' ? vendorFilter : 'all')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-teal-800 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-900 whitespace-nowrap"
            >
              <Wallet className="h-3.5 w-3.5" />
              <span>Bayar / Nota Vendor</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}

          {detailType === 'profit' && onGoToProfitCair && (
            <button
              type="button"
              onClick={onGoToProfitCair}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700/80 bg-emerald-50 dark:bg-emerald-950/45 px-3.5 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 whitespace-nowrap"
            >
              <TrendingUp className="h-3.5 w-3.5" />
              <span>Lihat Profit Sudah Cair</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}

          {detailType === 'sj-belum' && (
            <button
              type="button"
              onClick={onGoToUnreturnedSj}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-teal-800 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-900 whitespace-nowrap"
            >
              <FileWarning className="h-3.5 w-3.5" />
              <span>Kelola di Ritase Berjalan</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* KPI Summary Strip */}
      {detailType === 'piutang' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-teal-200 bg-white dark:bg-zinc-900 p-4">
            <div className="text-xs font-medium text-stone-500 dark:text-zinc-400">
              Siap Tagih (SJ Lengkap)
            </div>
            <div className="mt-1.5 font-mono text-lg font-bold text-stone-900 dark:text-zinc-100 tabular-nums">
              {formatRp(piutangReadySum)}
            </div>
            <div className="mt-0.5 text-[11px] text-teal-700">
              {data.piutangReady.length} ritase siap ditagihkan
            </div>
          </div>
          <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-white dark:bg-zinc-900 p-4">
            <div className="text-xs font-medium text-stone-500 dark:text-zinc-400">
              Tertahan SJ Belum Balik
            </div>
            <div className="mt-1.5 font-mono text-lg font-bold text-amber-700 dark:text-amber-400 tabular-nums">
              {formatRp(piutangHeldSum)}
            </div>
            <div className="mt-0.5 text-[11px] text-stone-500 dark:text-zinc-400">
              {data.piutangHeld.length} ritase menunggu dokumen
            </div>
          </div>
          <div className="rounded-xl border border-rose-200 dark:border-rose-800/70 bg-white dark:bg-zinc-900 p-4">
            <div className="text-xs font-medium text-stone-500 dark:text-zinc-400">
              Piutang Telat (&ge; 14 Hari)
            </div>
            <div className="mt-1.5 font-mono text-lg font-bold text-rose-700 dark:text-rose-400 tabular-nums">
              {formatRp(piutangMacetSum)}
            </div>
            <div className="mt-0.5 text-[11px] text-stone-500 dark:text-zinc-400">
              {data.piutangMacet.length} ritase perlu segera ditagih
            </div>
          </div>
        </div>
      )}

      {detailType === 'kewajiban' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-white dark:bg-zinc-900 p-4">
              <div className="text-xs font-medium text-stone-500 dark:text-zinc-400">
                Siap Bayar (SJ Lengkap)
              </div>
              <div className="mt-1.5 font-mono text-lg font-bold text-amber-700 dark:text-amber-400 tabular-nums">
                {formatRp(kewajibanReadySum)}
              </div>
              <div className="mt-0.5 text-[11px] text-stone-500 dark:text-zinc-400">
                {data.kewajibanReady.length} ritase siap dilunasi
              </div>
            </div>
            <div className="rounded-xl border border-rose-200 dark:border-rose-800/70 bg-white dark:bg-zinc-900 p-4">
              <div className="text-xs font-medium text-stone-500 dark:text-zinc-400">
                Tertahan SJ Belum Balik
              </div>
              <div className="mt-1.5 font-mono text-lg font-bold text-rose-700 dark:text-rose-400 tabular-nums">
                {formatRp(kewajibanHeldSum)}
              </div>
              <div className="mt-0.5 text-[11px] text-stone-500 dark:text-zinc-400">
                {data.kewajibanHeld.length} ritase belum masuk nota
              </div>
            </div>
            <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4">
              <div className="text-xs font-medium text-stone-500 dark:text-zinc-400">
                Vendor Belum Lunas
              </div>
              <div className="mt-1.5 font-mono text-lg font-bold text-stone-900 dark:text-zinc-100 tabular-nums">
                {vendorDebtRecap.filter((v) => v.readyCount > 0).length}{' '}
                <span className="text-xs font-normal text-stone-500 dark:text-zinc-400">
                  vendor siap bayar
                </span>
              </div>
              <div className="mt-0.5 text-[11px] text-stone-500 dark:text-zinc-400">
                Total {vendorDebtRecap.length} vendor ada tagihan berjalan
              </div>
            </div>
          </div>

          {vendorDebtRecap.length > 0 && (
            <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-800 dark:text-zinc-200">
                <Building2 className="h-3.5 w-3.5 text-teal-700" />
                <span>Rekap Kewajiban Per Vendor</span>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {vendorDebtRecap.map((v) => (
                  <div
                    key={v.vendorId}
                    className="flex items-center justify-between gap-2 rounded-lg border border-stone-200 dark:border-zinc-800 bg-stone-50/70 dark:bg-zinc-950/60 px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-stone-900 dark:text-zinc-100">
                        {v.vendorName}
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-amber-700 dark:text-amber-400 tabular-nums">
                        {formatRp(v.readyAmount)}{' '}
                        <span className="text-stone-500 dark:text-zinc-400">
                          ({v.readyCount} rit)
                        </span>
                      </div>
                      {v.heldCount > 0 && (
                        <div className="text-[10px] text-rose-700 dark:text-rose-400">
                          +{v.heldCount} rit tertahan SJ
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onGoToVendorNota(v.vendorId)}
                      className="inline-flex min-h-[30px] shrink-0 items-center rounded-md border border-teal-300 bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-800 hover:bg-teal-100 whitespace-nowrap"
                    >
                      Bayar →
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {detailType === 'profit' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border border-teal-200 bg-white dark:bg-zinc-900 p-4">
              <div className="text-xs font-medium text-teal-800">Profit Berjalan</div>
              <div
                className={`mt-1.5 font-mono text-lg font-bold tabular-nums ${
                  profitSum >= 0 ? 'text-teal-800' : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {formatRp(profitSum)}
              </div>
              <div className="mt-0.5 text-[11px] text-stone-500 dark:text-zinc-400">
                {data.profitAll.length} ritase SJ lengkap
              </div>
            </div>
            <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4">
              <div className="text-xs font-medium text-stone-500 dark:text-zinc-400">
                Margin Rata-rata
              </div>
              <div className="mt-1.5 font-mono text-lg font-bold text-stone-900 dark:text-zinc-100 tabular-nums">
                {profitMarginPct}%
              </div>
              <div className="mt-0.5 text-[11px] text-stone-500 dark:text-zinc-400">
                Dari nilai bruto klien
              </div>
            </div>
            <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4">
              <div className="text-xs font-medium text-stone-500 dark:text-zinc-400">
                Tagihan Klien (Bruto)
              </div>
              <div className="mt-1.5 font-mono text-lg font-bold text-stone-900 dark:text-zinc-100 tabular-nums">
                {formatRp(profitBrutoSum)}
              </div>
              <div className="mt-0.5 text-[11px] text-stone-500 dark:text-zinc-400">
                Sebelum UJ Pusat
              </div>
            </div>
            <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4">
              <div className="text-xs font-medium text-stone-500 dark:text-zinc-400">
                Total Ongkos Vendor
              </div>
              <div className="mt-1.5 font-mono text-lg font-bold text-stone-900 dark:text-zinc-100 tabular-nums">
                {formatRp(profitVendorSum)}
              </div>
              <div className="mt-0.5 text-[11px] text-stone-500 dark:text-zinc-400">
                Biaya angkut ke vendor
              </div>
            </div>
          </div>

          {profitVendorRecap.length > 0 && (
            <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-800 dark:text-zinc-200">
                <Building2 className="h-3.5 w-3.5 text-teal-700" />
                <span>Kontribusi Profit Per Vendor</span>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {profitVendorRecap.map((v) => {
                  const pct =
                    v.bruto > 0 ? ((v.profit / v.bruto) * 100).toFixed(1).replace('.', ',') : '0,0';
                  return (
                    <button
                      key={v.vendorId}
                      type="button"
                      onClick={() =>
                        setVendorFilter((prev) => (prev === v.vendorId ? 'all' : v.vendorId))
                      }
                      className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                        vendorFilter === v.vendorId
                          ? 'border-teal-700 bg-teal-50'
                          : 'border-stone-200 dark:border-zinc-800 bg-stone-50/70 dark:bg-zinc-950/60 hover:border-stone-300 dark:hover:border-zinc-600'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-stone-900 dark:text-zinc-100">
                          {v.vendorName}
                        </span>
                        <span className="font-mono text-[11px] font-semibold text-teal-700 shrink-0">
                          {pct}%
                        </span>
                      </div>
                      <div className="mt-0.5 font-mono text-xs font-bold text-stone-900 dark:text-zinc-100 tabular-nums">
                        {formatRp(v.profit)}{' '}
                        <span className="text-[11px] font-normal text-stone-500 dark:text-zinc-400">
                          ({v.count} rit)
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {detailType === 'sj-belum' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-white dark:bg-zinc-900 p-4">
            <div className="text-xs font-medium text-stone-500 dark:text-zinc-400">
              Total SJ Belum Balik
            </div>
            <div className="mt-1.5 font-mono text-lg font-bold text-amber-700 dark:text-amber-400 tabular-nums">
              {data.sjBelumAll.length}{' '}
              <span className="text-xs font-normal text-stone-500 dark:text-zinc-400">ritase</span>
            </div>
            <div className="mt-0.5 text-[11px] text-stone-500 dark:text-zinc-400">
              Menunggu dokumen fisik / foto lengkap
            </div>
          </div>
          <div className="rounded-xl border border-rose-200 dark:border-rose-800/70 bg-white dark:bg-zinc-900 p-4">
            <div className="text-xs font-medium text-stone-500 dark:text-zinc-400">
              Telat (&ge; 7 Hari)
            </div>
            <div className="mt-1.5 font-mono text-lg font-bold text-rose-700 dark:text-rose-400 tabular-nums">
              {data.sjBelumLate.length}{' '}
              <span className="text-xs font-normal text-stone-500 dark:text-zinc-400">ritase</span>
            </div>
            <div className="mt-0.5 text-[11px] text-stone-500 dark:text-zinc-400">
              Perlu segera ditindaklanjuti ke sopir/vendor
            </div>
          </div>
          <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4">
            <div className="text-xs font-medium text-stone-500 dark:text-zinc-400">
              Nominal Tertahan
            </div>
            <div className="mt-1.5 font-mono text-sm font-bold text-stone-900 dark:text-zinc-100 tabular-nums">
              Piutang: {formatRp(sjHeldPiutang)}
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-rose-700 dark:text-rose-400 tabular-nums">
              Vendor: {formatRp(sjHeldVendor)}
            </div>
          </div>
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {(detailType === 'piutang' || detailType === 'kewajiban') && (
            <div className="inline-flex rounded-lg bg-stone-100 dark:bg-zinc-800 p-1">
              <button
                type="button"
                onClick={() => setSjScope('ready')}
                className={`min-h-[30px] rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                  sjScope === 'ready'
                    ? 'bg-white dark:bg-zinc-900 text-stone-900 dark:text-zinc-100 shadow-xs'
                    : 'text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-100'
                }`}
              >
                {detailType === 'piutang'
                  ? `Siap Tagih (${data.piutangReady.length})`
                  : `Siap Bayar (${data.kewajibanReady.length})`}
              </button>
              <button
                type="button"
                onClick={() => setSjScope('held')}
                className={`min-h-[30px] rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                  sjScope === 'held'
                    ? 'bg-white dark:bg-zinc-900 text-stone-900 dark:text-zinc-100 shadow-xs'
                    : 'text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-100'
                }`}
              >
                {detailType === 'piutang'
                  ? `Tertahan SJ (${data.piutangHeld.length})`
                  : `Tertahan SJ (${data.kewajibanHeld.length})`}
              </button>
              <button
                type="button"
                onClick={() => setSjScope('all')}
                className={`min-h-[30px] rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                  sjScope === 'all'
                    ? 'bg-white dark:bg-zinc-900 text-stone-900 dark:text-zinc-100 shadow-xs'
                    : 'text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-100'
                }`}
              >
                Semua (
                {detailType === 'piutang' ? data.piutangAll.length : data.kewajibanAll.length})
              </button>
            </div>
          )}

          {detailType === 'sj-belum' && (
            <div className="inline-flex rounded-lg bg-stone-100 dark:bg-zinc-800 p-1">
              <button
                type="button"
                onClick={() => setAgingScope('all')}
                className={`min-h-[30px] rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                  agingScope === 'all'
                    ? 'bg-white dark:bg-zinc-900 text-stone-900 dark:text-zinc-100 shadow-xs'
                    : 'text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-100'
                }`}
              >
                Semua ({data.sjBelumAll.length})
              </button>
              <button
                type="button"
                onClick={() => setAgingScope('late')}
                className={`min-h-[30px] rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                  agingScope === 'late'
                    ? 'bg-white dark:bg-zinc-900 text-rose-700 dark:text-rose-300 shadow-xs'
                    : 'text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-100'
                }`}
              >
                Telat &ge; 7 Hr ({data.sjBelumLate.length})
              </button>
              <button
                type="button"
                onClick={() => setAgingScope('normal')}
                className={`min-h-[30px] rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                  agingScope === 'normal'
                    ? 'bg-white dark:bg-zinc-900 text-stone-900 dark:text-zinc-100 shadow-xs'
                    : 'text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-100'
                }`}
              >
                Normal ({data.sjBelumNormal.length})
              </button>
            </div>
          )}

          {detailType === 'profit' && (
            <select
              aria-label="Urutkan profit"
              value={profitSort}
              onChange={(e) => setProfitSort(e.target.value as typeof profitSort)}
              className="min-h-[36px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-1.5 text-xs font-medium text-stone-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
            >
              <option value="profit-desc">Urut: Profit Terbesar</option>
              <option value="profit-asc">Urut: Profit Terkecil</option>
              <option value="newest">Urut: Tanggal Terbaru</option>
              <option value="oldest">Urut: Tanggal Terlama</option>
            </select>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400 dark:text-zinc-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nopol, sopir, muatan, rute..."
              className="w-full min-h-[38px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 pl-8 pr-3 py-1.5 text-xs text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
            />
          </div>

          <select
            aria-label="Filter vendor"
            value={vendorFilter}
            onChange={(e) => setVendorFilter(e.target.value)}
            className="min-h-[38px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-1.5 text-xs text-stone-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
          >
            <option value="all">Semua Vendor</option>
            {vendors.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>

          {clients.length > 0 && (
            <select
              aria-label="Filter klien"
              value={clientFilter}
              onChange={(e) => setClientFilter(e.target.value)}
              className="min-h-[38px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-1.5 text-xs text-stone-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
            >
              <option value="all">Semua Klien</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Data Table */}
      <div className="overflow-hidden rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
        {activeRows.length === 0 ? (
          <div className="p-10 text-center">
            <CheckCircle2 className="mx-auto h-7 w-7 text-emerald-600 dark:text-emerald-400" />
            <p className="mt-2 text-sm font-semibold text-stone-900 dark:text-zinc-100">
              Tidak ada data yang cocok
            </p>
            <p className="mt-1 text-xs text-stone-500 dark:text-zinc-400">
              Coba ubah filter pencarian atau periode bulan di atas.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead className="border-b border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-zinc-950/70 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-zinc-400">
                <tr>
                  <th className="px-3.5 py-2.5">Tanggal / Umur</th>
                  <th className="px-3.5 py-2.5">Vendor / Klien</th>
                  <th className="px-3.5 py-2.5">Armada / Muatan</th>
                  <th className="px-3.5 py-2.5">Rute</th>
                  <th className="px-3.5 py-2.5 text-right">Tonase</th>
                  {detailType === 'piutang' && (
                    <>
                      <th className="px-3.5 py-2.5 text-right">Harga/Kg</th>
                      <th className="px-3.5 py-2.5 text-right">Tagihan Klien</th>
                      <th className="px-3.5 py-2.5">Status SJ</th>
                      <th className="px-3.5 py-2.5 text-right">Aksi</th>
                    </>
                  )}
                  {detailType === 'kewajiban' && (
                    <>
                      <th className="px-3.5 py-2.5 text-right">Ongkos</th>
                      <th className="px-3.5 py-2.5 text-right">UJ / GTO</th>
                      <th className="px-3.5 py-2.5 text-right">Sisa Bayar</th>
                      <th className="px-3.5 py-2.5">Status SJ</th>
                      <th className="px-3.5 py-2.5 text-right">Aksi</th>
                    </>
                  )}
                  {detailType === 'profit' && (
                    <>
                      <th className="px-3.5 py-2.5 text-right">Bruto Klien</th>
                      <th className="px-3.5 py-2.5 text-right">Ongkos Vendor</th>
                      <th className="px-3.5 py-2.5 text-right">Profit</th>
                      <th className="px-3.5 py-2.5 text-right">Margin</th>
                      <th className="px-3.5 py-2.5">Status</th>
                    </>
                  )}
                  {detailType === 'sj-belum' && (
                    <>
                      <th className="px-3.5 py-2.5">Bongkar</th>
                      <th className="px-3.5 py-2.5 text-right">Piutang Tertahan</th>
                      <th className="px-3.5 py-2.5 text-right">Vendor Tertahan</th>
                      <th className="px-3.5 py-2.5 text-center">Foto</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200 dark:divide-zinc-800">
                {activeRows.map(({ r, m, isSjLengkap, ageDays }) => {
                  const vendorName = vendorMap.get(r.vendorId)?.name || 'Vendor Lainnya';
                  const clientName = r.clientId ? clientMap.get(r.clientId)?.name || '-' : '-';
                  const isLate =
                    (detailType === 'piutang' && isSjLengkap && ageDays >= 14) ||
                    (detailType === 'sj-belum' && ageDays >= 7);
                  const marginPct =
                    m.tagihanBrutoPusat > 0
                      ? ((m.keuntungan / m.tagihanBrutoPusat) * 100).toFixed(1).replace('.', ',')
                      : '0,0';

                  return (
                    <tr
                      key={r.id}
                      className="align-top transition-colors hover:bg-stone-50 dark:hover:bg-zinc-800/60"
                    >
                      <td className="px-3.5 py-3 whitespace-nowrap">
                        <div className="font-mono text-stone-900 dark:text-zinc-100">
                          {formatTanggalPendek(r.tanggalMuat)}
                        </div>
                        <div
                          className={`mt-0.5 inline-flex items-center gap-1 font-mono text-[10px] font-semibold ${
                            isLate
                              ? 'text-rose-700 dark:text-rose-400'
                              : ageDays >= 5 && !isSjLengkap
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-stone-500 dark:text-zinc-400'
                          }`}
                        >
                          {isLate && <AlertTriangle className="h-3 w-3" />}
                          {ageDays} hr lalu
                        </div>
                      </td>
                      <td className="px-3.5 py-3">
                        <div className="font-semibold text-stone-900 dark:text-zinc-100">
                          {vendorName}
                        </div>
                        {clientName !== '-' && (
                          <div className="mt-0.5 text-[11px] text-stone-500 dark:text-zinc-400">
                            Klien: {clientName}
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-3">
                        <div className="font-mono font-semibold text-stone-900 dark:text-zinc-100">
                          {r.nopol}
                        </div>
                        <div className="mt-0.5 text-[11px] text-stone-500 dark:text-zinc-400">
                          {r.namaSopir} · {r.jenisMuatan || '-'}
                        </div>
                      </td>
                      <td className="px-3.5 py-3 text-stone-700 dark:text-zinc-300">
                        {r.lokasiMuat} → {r.lokasiBongkar}
                      </td>
                      <td className="px-3.5 py-3 text-right font-mono tabular-nums text-stone-900 dark:text-zinc-100 whitespace-nowrap">
                        {r.beratBongkarKg > 0 ? `${formatRibuan(r.beratBongkarKg)} kg` : '-'}
                      </td>

                      {detailType === 'piutang' && (
                        <>
                          <td className="px-3.5 py-3 text-right font-mono tabular-nums text-stone-700 dark:text-zinc-300 whitespace-nowrap">
                            {formatRp(r.hargaPusatPerKg)}
                          </td>
                          <td className="px-3.5 py-3 text-right font-mono font-bold tabular-nums text-stone-900 dark:text-zinc-100 whitespace-nowrap">
                            {formatRp(m.tagihanPusat)}
                          </td>
                          <td className="px-3.5 py-3 whitespace-nowrap">
                            <span
                              className={`text-[11px] font-semibold ${
                                isSjLengkap
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-amber-700 dark:text-amber-400'
                              }`}
                            >
                              {isSjLengkap ? 'SJ Lengkap' : 'Belum Balik'}
                            </span>
                          </td>
                          <td className="px-3.5 py-3 text-right whitespace-nowrap">
                            {isSjLengkap ? (
                              <button
                                type="button"
                                onClick={() => onGoToTagihanKlien(r.clientId || undefined)}
                                className="inline-flex min-h-[28px] items-center rounded-md border border-teal-300 bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-800 hover:bg-teal-100"
                              >
                                Tagih →
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={onGoToUnreturnedSj}
                                className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 hover:underline"
                              >
                                Cek SJ
                              </button>
                            )}
                          </td>
                        </>
                      )}

                      {detailType === 'kewajiban' && (
                        <>
                          <td className="px-3.5 py-3 text-right font-mono tabular-nums text-stone-700 dark:text-zinc-300 whitespace-nowrap">
                            {formatRp(m.jumlahOngkosVendor)}
                          </td>
                          <td className="px-3.5 py-3 text-right font-mono tabular-nums text-stone-500 dark:text-zinc-400 whitespace-nowrap">
                            {formatRp(m.uangJalanVendor + m.biayaKartuGto)}
                          </td>
                          <td className="px-3.5 py-3 text-right font-mono font-bold tabular-nums text-amber-700 dark:text-amber-400 whitespace-nowrap">
                            {formatRp(m.sisaKewajibanVendor)}
                          </td>
                          <td className="px-3.5 py-3 whitespace-nowrap">
                            <span
                              className={`text-[11px] font-semibold ${
                                isSjLengkap
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-rose-700 dark:text-rose-400'
                              }`}
                            >
                              {isSjLengkap ? 'SJ Lengkap' : 'Belum Balik'}
                            </span>
                          </td>
                          <td className="px-3.5 py-3 text-right whitespace-nowrap">
                            {isSjLengkap ? (
                              <button
                                type="button"
                                onClick={() => onGoToVendorNota(r.vendorId)}
                                className="inline-flex min-h-[28px] items-center rounded-md border border-teal-300 bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-800 hover:bg-teal-100"
                              >
                                Bayar →
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={onGoToUnreturnedSj}
                                className="text-[11px] font-semibold text-rose-700 dark:text-rose-400 hover:underline"
                              >
                                Cek SJ
                              </button>
                            )}
                          </td>
                        </>
                      )}

                      {detailType === 'profit' && (
                        <>
                          <td className="px-3.5 py-3 text-right font-mono tabular-nums text-stone-700 dark:text-zinc-300 whitespace-nowrap">
                            {formatRp(m.tagihanBrutoPusat)}
                          </td>
                          <td className="px-3.5 py-3 text-right font-mono tabular-nums text-stone-700 dark:text-zinc-300 whitespace-nowrap">
                            {formatRp(m.jumlahOngkosVendor)}
                          </td>
                          <td
                            className={`px-3.5 py-3 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                              m.keuntungan >= 0
                                ? 'text-teal-800'
                                : 'text-rose-700 dark:text-rose-400'
                            }`}
                          >
                            {formatRp(m.keuntungan)}
                          </td>
                          <td className="px-3.5 py-3 text-right font-mono tabular-nums text-stone-500 dark:text-zinc-400 whitespace-nowrap">
                            {marginPct}%
                          </td>
                          <td className="px-3.5 py-3 whitespace-nowrap text-[11px]">
                            <div
                              className={
                                r.pusatPaymentStatus === 'Sudah Dibayar Pusat'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-amber-700 dark:text-amber-400'
                              }
                            >
                              Klien:{' '}
                              {r.pusatPaymentStatus === 'Sudah Dibayar Pusat' ? 'Cair' : 'Belum'}
                            </div>
                            <div
                              className={
                                r.vendorPaymentStatus === 'Lunas'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-stone-500 dark:text-zinc-400'
                              }
                            >
                              Vendor: {r.vendorPaymentStatus === 'Lunas' ? 'Lunas' : 'Belum'}
                            </div>
                          </td>
                        </>
                      )}

                      {detailType === 'sj-belum' && (
                        <>
                          <td className="px-3.5 py-3 whitespace-nowrap text-[11px]">
                            <span
                              className={
                                m.isSelesaiBongkar
                                  ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                                  : 'text-stone-500 dark:text-zinc-400'
                              }
                            >
                              {m.isSelesaiBongkar ? 'Sudah Bongkar' : m.timbanganStatus}
                            </span>
                          </td>
                          <td className="px-3.5 py-3 text-right font-mono tabular-nums text-stone-900 dark:text-zinc-100 whitespace-nowrap">
                            {m.isSelesaiBongkar && r.pusatPaymentStatus === 'Belum Dibayar Pusat'
                              ? formatRp(m.tagihanPusat)
                              : '-'}
                          </td>
                          <td className="px-3.5 py-3 text-right font-mono tabular-nums text-rose-700 dark:text-rose-400 whitespace-nowrap">
                            {m.isSelesaiBongkar && r.vendorPaymentStatus === 'Belum Lunas'
                              ? formatRp(m.sisaKewajibanVendor)
                              : '-'}
                          </td>
                          <td className="px-3.5 py-3 text-center whitespace-nowrap">
                            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-stone-500 dark:text-zinc-400">
                              <Camera className="h-3 w-3" />
                              {r.sjPhotoCount || 0}
                            </span>
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="border-t-2 border-stone-200 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/70 text-xs font-bold">
                <tr>
                  <td colSpan={4} className="px-3.5 py-3 text-stone-900 dark:text-zinc-100">
                    Total Ditampilkan ({activeRows.length} ritase)
                  </td>
                  <td className="px-3.5 py-3 text-right font-mono tabular-nums text-stone-900 dark:text-zinc-100 whitespace-nowrap">
                    {formatRibuan(activeTonaseTotal)} kg
                  </td>
                  {detailType === 'piutang' && (
                    <>
                      <td className="px-3.5 py-3" />
                      <td className="px-3.5 py-3 text-right font-mono tabular-nums text-stone-900 dark:text-zinc-100 whitespace-nowrap">
                        {formatRp(activeNominalTotal)}
                      </td>
                      <td colSpan={2} className="px-3.5 py-3" />
                    </>
                  )}
                  {detailType === 'kewajiban' && (
                    <>
                      <td colSpan={2} className="px-3.5 py-3" />
                      <td className="px-3.5 py-3 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400 whitespace-nowrap">
                        {formatRp(activeNominalTotal)}
                      </td>
                      <td colSpan={2} className="px-3.5 py-3" />
                    </>
                  )}
                  {detailType === 'profit' && (
                    <>
                      <td colSpan={2} className="px-3.5 py-3" />
                      <td className="px-3.5 py-3 text-right font-mono tabular-nums text-teal-800 whitespace-nowrap">
                        {formatRp(activeNominalTotal)}
                      </td>
                      <td colSpan={2} className="px-3.5 py-3" />
                    </>
                  )}
                  {detailType === 'sj-belum' && (
                    <>
                      <td className="px-3.5 py-3" />
                      <td className="px-3.5 py-3 text-right font-mono tabular-nums text-stone-900 dark:text-zinc-100 whitespace-nowrap">
                        {formatRp(activeNominalTotal)}
                      </td>
                      <td className="px-3.5 py-3 text-right font-mono tabular-nums text-rose-700 dark:text-rose-400 whitespace-nowrap">
                        {formatRp(activeVendorHeldTotal)}
                      </td>
                      <td className="px-3.5 py-3" />
                    </>
                  )}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
