import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  PieChart as PieChartIcon,
  RotateCcw,
  Scale,
  TrendingUp,
  Truck,
  Wallet,
} from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { AnalitikFilters, NotaAdjustment, Ritase, Vendor } from '../types/transport';
import {
  computeRitaseClaimInfo,
  computeRitaseMetrics,
  formatRibuan,
  formatRp,
  formatTanggalPendek,
  isRitaseTakeProfit,
} from '../utils/formatters';

interface DashboardAnalitikViewProps {
  vendors: Vendor[];
  ritase: Ritase[];
  notaAdjustments: Record<string, NotaAdjustment>;
  filters?: AnalitikFilters;
  onFiltersChange?: (next: AnalitikFilters) => void;
  onGoToTambahRitase?: () => void;
}

type Granularity = 'weekly' | 'monthly' | 'yearly';
type SortMetric =
  | 'time-asc'
  | 'time-desc'
  | 'profit-desc'
  | 'ritase-desc'
  | 'tonase-desc'
  | 'claim-desc';
type StatusScope = 'selesai' | 'all';
type ProfitDonutMode = 'status' | 'vendor' | 'margin';
type VolumeDonutMode = 'vendor' | 'commodity';
type ClaimDonutMode = 'ratio' | 'vendor';
type VendorRankSort = 'profit' | 'tonase' | 'claim';

interface DonutSlice {
  name: string;
  value: number;
  color: string;
  extra?: string;
}

interface PeriodBucket {
  key: string;
  label: string;
  fullLabel: string;
  totalRitase: number;
  selesaiRitase: number;
  belumSelesaiRitase: number;
  sjBelumBalik: number;
  totalTonaseKg: number;
  totalTonaseTon: number;
  tagihanBrutoPusat: number;
  tagihanNetPusat: number;
  ongkosVendor: number;
  profit: number;
  takeProfit: number;
  profitOnTheGo: number;
  susutAktualKg: number;
  susutDalamToleransiKg: number;
  susutKenaClaimKg: number;
  claimSusutRp: number;
  ritaseKenaClaim: number;
  ujBroker: number;
  ujPusatTransfer: number;
  ujHoldBroker: number;
  belumBayarPusatRp: number;
  belumLunasVendorRp: number;
}

const CHART_PALETTE = [
  '#10b981', // emerald
  '#3b82f6', // blue
  '#0ea5e9', // sky
  '#f59e0b', // amber
  '#8b5cf6', // violet
  '#ec4899', // pink
  '#14b8a6', // teal
  '#f97316', // orange
];

function parseIsoParts(iso: string): { y: number; m: number; d: number } | null {
  const parts = iso.split('-');
  if (parts.length !== 3) return null;
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  if (!y || !m || !d) return null;
  return { y, m, d };
}

function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const LONG_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

function getBucketMeta(isoDate: string, granularity: Granularity): {
  key: string;
  label: string;
  fullLabel: string;
} {
  const parsed = parseIsoParts(isoDate);
  if (!parsed) {
    return { key: 'unknown', label: 'Tanpa Tgl', fullLabel: 'Tanpa Tanggal' };
  }

  if (granularity === 'yearly') {
    const key = String(parsed.y);
    return { key, label: key, fullLabel: `Tahun ${key}` };
  }

  if (granularity === 'monthly') {
    const key = `${parsed.y}-${String(parsed.m).padStart(2, '0')}`;
    const shortM = SHORT_MONTHS[parsed.m - 1] || String(parsed.m);
    const longM = LONG_MONTHS[parsed.m - 1] || String(parsed.m);
    const shortY = String(parsed.y).slice(-2);
    return {
      key,
      label: `${shortM} '${shortY}`,
      fullLabel: `${longM} ${parsed.y}`,
    };
  }

  // Weekly (Senin - Minggu)
  const dateObj = new Date(parsed.y, parsed.m - 1, parsed.d);
  const dayFromMonday = (dateObj.getDay() + 6) % 7;
  const monday = new Date(parsed.y, parsed.m - 1, parsed.d - dayFromMonday);
  const sunday = new Date(
    monday.getFullYear(),
    monday.getMonth(),
    monday.getDate() + 6
  );

  const key = toIsoDate(monday);
  const mDay = monday.getDate();
  const mMon = SHORT_MONTHS[monday.getMonth()] || '';
  const sDay = sunday.getDate();
  const sMon = SHORT_MONTHS[sunday.getMonth()] || '';
  const sYearShort = String(sunday.getFullYear()).slice(-2);

  const shortRange =
    monday.getMonth() === sunday.getMonth()
      ? `${mDay}–${sDay} ${sMon} '${sYearShort}`
      : `${mDay} ${mMon}–${sDay} ${sMon} '${sYearShort}`;

  return {
    key,
    label: shortRange,
    fullLabel: `Minggu ${formatTanggalPendek(toIsoDate(monday))} s/d ${formatTanggalPendek(
      toIsoDate(sunday)
    )}`,
  };
}

function formatCompactRp(val: number): string {
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1_000_000_000) {
    return `${sign}${(abs / 1_000_000_000).toFixed(1).replace('.0', '')} M`;
  }
  if (abs >= 1_000_000) {
    return `${sign}${(abs / 1_000_000).toFixed(1).replace('.0', '')} jt`;
  }
  if (abs >= 1_000) {
    return `${sign}${Math.round(abs / 1_000)} rb`;
  }
  return `${sign}${Math.round(abs)}`;
}

function formatTon(kg: number): string {
  const ton = kg / 1000;
  return ton.toLocaleString('id-ID', {
    minimumFractionDigits: ton % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

function groupTopSlices(
  raw: Array<{ name: string; value: number; extra?: string }>,
  maxSlices = 6
): DonutSlice[] {
  const positive = raw.filter((item) => item.value > 0).sort((a, b) => b.value - a.value);
  if (positive.length <= maxSlices) {
    return positive.map((item, idx) => ({
      ...item,
      color: CHART_PALETTE[idx % CHART_PALETTE.length],
    }));
  }

  const head = positive.slice(0, maxSlices - 1);
  const tail = positive.slice(maxSlices - 1);
  const otherSum = tail.reduce((acc, item) => acc + item.value, 0);

  const slices: DonutSlice[] = head.map((item, idx) => ({
    ...item,
    color: CHART_PALETTE[idx % CHART_PALETTE.length],
  }));

  if (otherSum > 0) {
    slices.push({
      name: `Lainnya (${tail.length})`,
      value: otherSum,
      color: '#64748b',
    });
  }
  return slices;
}

interface PieTooltipPayloadItem {
  name?: string;
  value?: number;
  payload?: DonutSlice;
}

function DonutTooltipCard({
  active,
  payload,
  total,
  valueFormatter,
}: {
  active?: boolean;
  payload?: PieTooltipPayloadItem[];
  total: number;
  valueFormatter: (value: number) => string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0];
  const val = Number(item?.value || 0);
  const pct = total > 0 ? ((val / total) * 100).toFixed(1).replace('.', ',') : '0,0';

  return (
    <div className="rounded-lg border border-stone-300 dark:border-zinc-700 bg-white/95 dark:bg-zinc-900/95 px-3 py-2 text-xs shadow-xl">
      <div className="flex items-center gap-2 font-semibold text-stone-900 dark:text-zinc-100">
        <span
          className="inline-block h-2.5 w-2.5 rounded-full shrink-0"
          style={{ backgroundColor: item.payload?.color || '#3b82f6' }}
        />
        <span>{item.name}</span>
      </div>
      <div className="mt-1 font-mono font-bold text-stone-900 dark:text-zinc-100 tabular-nums">
        {valueFormatter(val)}{' '}
        <span className="font-normal text-stone-500 dark:text-zinc-400">({pct}%)</span>
      </div>
      {item.payload?.extra && (
        <div className="mt-0.5 text-[11px] text-stone-500 dark:text-zinc-400">{item.payload.extra}</div>
      )}
    </div>
  );
}

function DonutChartPanel({
  slices,
  centerTitle,
  centerValue,
  valueFormatter,
  emptyTitle,
  emptySubtitle,
  emptyPositive,
}: {
  slices: DonutSlice[];
  centerTitle: string;
  centerValue: string;
  valueFormatter: (value: number) => string;
  emptyTitle: string;
  emptySubtitle: string;
  emptyPositive?: boolean;
}) {
  const positiveSlices = slices.filter((s) => s.value > 0);
  const total = positiveSlices.reduce((sum, s) => sum + s.value, 0);

  if (positiveSlices.length === 0 || total <= 0) {
    return (
      <div
        className={`mt-4 flex min-h-[240px] flex-col items-center justify-center rounded-xl border px-4 py-8 text-center ${
          emptyPositive
            ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/45'
            : 'border-dashed border-stone-200 dark:border-zinc-800 bg-stone-50/70 dark:bg-zinc-950/60'
        }`}
      >
        {emptyPositive ? (
          <CheckCircle2 className="h-9 w-9 text-emerald-700 dark:text-emerald-400" />
        ) : (
          <PieChartIcon className="h-9 w-9 text-slate-600" />
        )}
        <div
          className={`mt-2.5 text-sm font-semibold ${
            emptyPositive ? 'text-emerald-700 dark:text-emerald-400' : 'text-stone-800 dark:text-zinc-200'
          }`}
        >
          {emptyTitle}
        </div>
        <p className="mt-1 max-w-sm text-xs text-stone-500 dark:text-zinc-400">{emptySubtitle}</p>
      </div>
    );
  }

  return (
    <div className="mt-4 grid grid-cols-1 items-center gap-4 sm:grid-cols-[220px_1fr]">
      <div className="relative h-[220px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={positiveSlices}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius={60}
              outerRadius={92}
              paddingAngle={positiveSlices.length > 1 ? 3 : 0}
              stroke="#ffffff"
              strokeWidth={2}
            >
              {positiveSlices.map((entry) => (
                <Cell key={entry.name} fill={entry.color} />
              ))}
            </Pie>
            <Tooltip
              content={
                <DonutTooltipCard total={total} valueFormatter={valueFormatter} />
              }
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-4">
          <span className="text-[10px] font-medium uppercase tracking-wide text-stone-500 dark:text-zinc-400">
            {centerTitle}
          </span>
          <span className="mt-0.5 font-mono text-sm font-bold text-stone-900 dark:text-zinc-100 tabular-nums">
            {centerValue}
          </span>
        </div>
      </div>

      <div className="space-y-2">
        {positiveSlices.map((slice) => {
          const pct = total > 0 ? (slice.value / total) * 100 : 0;
          return (
            <div
              key={slice.name}
              className="flex items-center justify-between gap-3 rounded-lg border border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 text-xs"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="h-2.5 w-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: slice.color }}
                />
                <div className="min-w-0">
                  <div className="truncate font-medium text-stone-800 dark:text-zinc-200">{slice.name}</div>
                  {slice.extra && (
                    <div className="truncate text-[10px] text-stone-500 dark:text-zinc-400">{slice.extra}</div>
                  )}
                </div>
              </div>
              <div className="text-right font-mono tabular-nums shrink-0">
                <div className="font-semibold text-stone-900 dark:text-zinc-100">
                  {valueFormatter(slice.value)}
                </div>
                <div className="text-[10px] text-stone-500 dark:text-zinc-400">
                  {pct.toFixed(1).replace('.', ',')}%
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function DashboardAnalitikView({
  vendors,
  ritase,
  notaAdjustments,
  filters: externalFilters,
  onFiltersChange,
  onGoToTambahRitase,
}: DashboardAnalitikViewProps) {
  const [localFilters, setLocalFilters] = useState<AnalitikFilters>({
    granularity: 'monthly',
    sortMetric: 'time-asc',
    vendorFilter: 'all',
    commodityFilter: 'all',
    statusScope: 'selesai',
    dateFrom: '',
    dateTo: '',
  });
  const activeFilters = externalFilters ?? localFilters;
  const { granularity, sortMetric, vendorFilter, commodityFilter, statusScope, dateFrom, dateTo } =
    activeFilters;
  const updateFilters = (patch: Partial<AnalitikFilters>) => {
    const next = { ...activeFilters, ...patch };
    if (onFiltersChange) onFiltersChange(next);
    else setLocalFilters(next);
  };
  const setGranularity = (v: Granularity) => updateFilters({ granularity: v });
  const setSortMetric = (v: SortMetric) => updateFilters({ sortMetric: v });
  const setVendorFilter = (v: string) => updateFilters({ vendorFilter: v });
  const setCommodityFilter = (v: string) => updateFilters({ commodityFilter: v });
  const setStatusScope = (v: StatusScope) => updateFilters({ statusScope: v });
  const setDateFrom = (v: string) => updateFilters({ dateFrom: v });
  const setDateTo = (v: string) => updateFilters({ dateTo: v });
  const [profitMode, setProfitMode] = useState<ProfitDonutMode>('status');
  const [volumeMode, setVolumeMode] = useState<VolumeDonutMode>('vendor');
  const [claimMode, setClaimMode] = useState<ClaimDonutMode>('ratio');
  const [vendorRankSort, setVendorRankSort] = useState<VendorRankSort>('profit');

  const vendorMap = useMemo(() => {
    const map = new Map<string, Vendor>();
    for (const v of vendors) map.set(v.id, v);
    return map;
  }, [vendors]);

  const commodities = useMemo(() => {
    const set = new Set<string>();
    for (const r of ritase) {
      if (r.jenisMuatan.trim()) set.add(r.jenisMuatan.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [ritase]);

  const filteredRitase = useMemo(() => {
    return ritase.filter((r) => {
      if (vendorFilter !== 'all' && r.vendorId !== vendorFilter) return false;
      if (commodityFilter !== 'all' && r.jenisMuatan.trim() !== commodityFilter) return false;
      if (dateFrom && r.tanggalMuat < dateFrom) return false;
      if (dateTo && r.tanggalMuat > dateTo) return false;
      if (statusScope === 'selesai' && !computeRitaseMetrics(r).isSelesaiBongkar) {
        return false;
      }
      return true;
    });
  }, [ritase, vendorFilter, commodityFilter, dateFrom, dateTo, statusScope]);

  const { buckets, totals, vendorStats, commodityStats, routeStats } = useMemo(() => {
    const bucketMap = new Map<string, PeriodBucket>();
    const vMap = new Map<
      string,
      {
        vendorId: string;
        vendorName: string;
        ritaseCount: number;
        tonaseKg: number;
        profit: number;
        takeProfit: number;
        profitOnTheGo: number;
        susutKenaClaimKg: number;
        claimSusutRp: number;
        unpaidVendorRp: number;
      }
    >();
    const cMap = new Map<
      string,
      { name: string; ritaseCount: number; tonaseKg: number; profit: number }
    >();
    const rMap = new Map<
      string,
      { route: string; ritaseCount: number; tonaseKg: number; profit: number }
    >();

    let totalRitase = 0;
    let selesaiRitase = 0;
    let belumSelesaiRitase = 0;
    let sjBelumBalik = 0;
    let totalTonaseKg = 0;
    let tagihanBrutoPusat = 0;
    let tagihanNetPusat = 0;
    let ongkosVendor = 0;
    let profit = 0;
    let takeProfit = 0;
    let takeProfitCount = 0;
    let profitOnTheGo = 0;
    let profitOnTheGoCount = 0;
    let susutAktualKg = 0;
    let susutDalamToleransiKg = 0;
    let susutKenaClaimKg = 0;
    let claimSusutRp = 0;
    let ritaseKenaClaim = 0;
    let ujBroker = 0;
    let ujPusatTransfer = 0;
    let ujHoldBroker = 0;
    let belumBayarPusatRp = 0;
    let belumLunasVendorRp = 0;

    for (const r of filteredRitase) {
      const m = computeRitaseMetrics(r);
      const claim = computeRitaseClaimInfo(r, notaAdjustments);
      const meta = getBucketMeta(r.tanggalMuat, granularity);

      let b = bucketMap.get(meta.key);
      if (!b) {
        b = {
          key: meta.key,
          label: meta.label,
          fullLabel: meta.fullLabel,
          totalRitase: 0,
          selesaiRitase: 0,
          belumSelesaiRitase: 0,
          sjBelumBalik: 0,
          totalTonaseKg: 0,
          totalTonaseTon: 0,
          tagihanBrutoPusat: 0,
          tagihanNetPusat: 0,
          ongkosVendor: 0,
          profit: 0,
          takeProfit: 0,
          profitOnTheGo: 0,
          susutAktualKg: 0,
          susutDalamToleransiKg: 0,
          susutKenaClaimKg: 0,
          claimSusutRp: 0,
          ritaseKenaClaim: 0,
          ujBroker: 0,
          ujPusatTransfer: 0,
          ujHoldBroker: 0,
          belumBayarPusatRp: 0,
          belumLunasVendorRp: 0,
        };
        bucketMap.set(meta.key, b);
      }

      const bKg = r.beratBongkarKg || 0;
      const inToleranceKg = Math.max(0, claim.susutAktualKg - claim.susutKenaClaimKg);
      const pusatTf = m.sumberUangJalan === 'Pusat' ? m.uangJalanVendor : 0;

      // Claim susut aktif hanya dihitung selama vendor BELUM LUNAS.
      // Jika sudah Lunas, claim otomatis hilang dari dashboard.
      const isActiveClaim = r.vendorPaymentStatus === 'Belum Lunas';
      const activeClaimKg = isActiveClaim ? claim.susutKenaClaimKg : 0;
      const activeClaimRp = isActiveClaim ? claim.claimSusutRp : 0;
      const isTakeProfit = isRitaseTakeProfit(r);
      const ritaseTakeProfit = isTakeProfit ? m.keuntungan : 0;
      const ritaseOnTheGo = m.isSelesaiBongkar && !isTakeProfit ? m.keuntungan : 0;

      b.totalRitase += 1;
      if (m.isSelesaiBongkar) b.selesaiRitase += 1;
      else b.belumSelesaiRitase += 1;
      if (r.docStatus === 'SJ & Tiket Timbang Belum Balik') b.sjBelumBalik += 1;

      b.totalTonaseKg += bKg;
      b.totalTonaseTon = Number((b.totalTonaseKg / 1000).toFixed(2));
      b.tagihanBrutoPusat += m.tagihanBrutoPusat;
      b.tagihanNetPusat += m.tagihanPusat;
      b.ongkosVendor += m.jumlahOngkosVendor;
      b.profit += m.keuntungan;
      b.takeProfit += ritaseTakeProfit;
      b.profitOnTheGo += ritaseOnTheGo;

      b.susutAktualKg += claim.susutAktualKg;
      b.susutDalamToleransiKg += Math.round(inToleranceKg);
      b.susutKenaClaimKg += Math.round(activeClaimKg * 10) / 10;
      b.claimSusutRp += activeClaimRp;
      if (isActiveClaim && claim.kenaClaim) b.ritaseKenaClaim += 1;

      b.ujBroker += m.uangJalanBroker;
      b.ujPusatTransfer += pusatTf;
      b.ujHoldBroker += m.uangJalanHoldBroker;

      if (m.isSelesaiBongkar && r.pusatPaymentStatus === 'Belum Dibayar Pusat') {
        b.belumBayarPusatRp += m.tagihanPusat;
        belumBayarPusatRp += m.tagihanPusat;
      }
      if (m.isSelesaiBongkar && r.vendorPaymentStatus === 'Belum Lunas') {
        b.belumLunasVendorRp += m.sisaKewajibanVendor;
        belumLunasVendorRp += m.sisaKewajibanVendor;
      }

      totalRitase += 1;
      if (m.isSelesaiBongkar) {
        selesaiRitase += 1;
        if (isTakeProfit) {
          takeProfit += m.keuntungan;
          takeProfitCount += 1;
        } else {
          profitOnTheGo += m.keuntungan;
          profitOnTheGoCount += 1;
        }
      } else {
        belumSelesaiRitase += 1;
      }
      if (r.docStatus === 'SJ & Tiket Timbang Belum Balik') sjBelumBalik += 1;
      totalTonaseKg += bKg;
      tagihanBrutoPusat += m.tagihanBrutoPusat;
      tagihanNetPusat += m.tagihanPusat;
      ongkosVendor += m.jumlahOngkosVendor;
      profit += m.keuntungan;
      susutAktualKg += claim.susutAktualKg;
      susutDalamToleransiKg += Math.round(inToleranceKg);
      susutKenaClaimKg += activeClaimKg;
      claimSusutRp += activeClaimRp;
      if (isActiveClaim && claim.kenaClaim) ritaseKenaClaim += 1;
      ujBroker += m.uangJalanBroker;
      ujPusatTransfer += pusatTf;
      ujHoldBroker += m.uangJalanHoldBroker;

      // Vendor aggregation
      const vName = vendorMap.get(r.vendorId)?.name || 'Vendor Lainnya';
      const vRow = vMap.get(r.vendorId) || {
        vendorId: r.vendorId,
        vendorName: vName,
        ritaseCount: 0,
        tonaseKg: 0,
        profit: 0,
        takeProfit: 0,
        profitOnTheGo: 0,
        susutKenaClaimKg: 0,
        claimSusutRp: 0,
        unpaidVendorRp: 0,
      };
      vRow.ritaseCount += 1;
      vRow.tonaseKg += bKg;
      vRow.profit += m.keuntungan;
      vRow.takeProfit += ritaseTakeProfit;
      vRow.profitOnTheGo += ritaseOnTheGo;
      vRow.susutKenaClaimKg += activeClaimKg;
      vRow.claimSusutRp += activeClaimRp;
      if (m.isSelesaiBongkar && r.vendorPaymentStatus === 'Belum Lunas') {
        vRow.unpaidVendorRp += m.sisaKewajibanVendor;
      }
      vMap.set(r.vendorId, vRow);

      // Commodity aggregation
      const cName = r.jenisMuatan.trim() || 'Lainnya';
      const cRow = cMap.get(cName) || {
        name: cName,
        ritaseCount: 0,
        tonaseKg: 0,
        profit: 0,
      };
      cRow.ritaseCount += 1;
      cRow.tonaseKg += bKg;
      cRow.profit += m.keuntungan;
      cMap.set(cName, cRow);

      // Route aggregation
      const routeName = `${r.lokasiMuat.trim() || '-'} → ${r.lokasiBongkar.trim() || '-'}`;
      const rRow = rMap.get(routeName) || {
        route: routeName,
        ritaseCount: 0,
        tonaseKg: 0,
        profit: 0,
      };
      rRow.ritaseCount += 1;
      rRow.tonaseKg += bKg;
      rRow.profit += m.keuntungan;
      rMap.set(routeName, rRow);
    }

    const sortedBuckets = Array.from(bucketMap.values()).sort((a, b) => {
      switch (sortMetric) {
        case 'time-desc':
          return b.key.localeCompare(a.key);
        case 'profit-desc':
          return b.profit - a.profit || b.key.localeCompare(a.key);
        case 'ritase-desc':
          return b.totalRitase - a.totalRitase || b.key.localeCompare(a.key);
        case 'tonase-desc':
          return b.totalTonaseKg - a.totalTonaseKg || b.key.localeCompare(a.key);
        case 'claim-desc':
          return (
            b.claimSusutRp - a.claimSusutRp ||
            b.susutKenaClaimKg - a.susutKenaClaimKg ||
            b.key.localeCompare(a.key)
          );
        case 'time-asc':
        default:
          return a.key.localeCompare(b.key);
      }
    });

    const sortedVendors = Array.from(vMap.values()).sort((a, b) => {
      if (vendorRankSort === 'tonase') return b.tonaseKg - a.tonaseKg;
      if (vendorRankSort === 'claim') {
        return b.claimSusutRp - a.claimSusutRp || b.susutKenaClaimKg - a.susutKenaClaimKg;
      }
      return b.profit - a.profit;
    });

    const sortedCommodities = Array.from(cMap.values()).sort(
      (a, b) => b.tonaseKg - a.tonaseKg || b.ritaseCount - a.ritaseCount
    );
    const sortedRoutes = Array.from(rMap.values())
      .sort((a, b) => b.ritaseCount - a.ritaseCount || b.tonaseKg - a.tonaseKg)
      .slice(0, 6);

    const marginPersen =
      tagihanBrutoPusat > 0 ? (profit / tagihanBrutoPusat) * 100 : 0;
    const avgProfitPerRitase = selesaiRitase > 0 ? profit / selesaiRitase : 0;
    const avgTonasePerRitase = selesaiRitase > 0 ? totalTonaseKg / selesaiRitase : 0;

    return {
      buckets: sortedBuckets,
      totals: {
        totalRitase,
        selesaiRitase,
        belumSelesaiRitase,
        sjBelumBalik,
        totalTonaseKg,
        tagihanBrutoPusat,
        tagihanNetPusat,
        ongkosVendor,
        profit,
        takeProfit,
        takeProfitCount,
        profitOnTheGo,
        profitOnTheGoCount,
        marginPersen,
        avgProfitPerRitase,
        avgTonasePerRitase,
        susutAktualKg,
        susutDalamToleransiKg,
        susutKenaClaimKg,
        claimSusutRp,
        ritaseKenaClaim,
        ujBroker,
        ujPusatTransfer,
        ujHoldBroker,
        totalUj: ujBroker + ujPusatTransfer + ujHoldBroker,
        belumBayarPusatRp,
        belumLunasVendorRp,
      },
      vendorStats: sortedVendors,
      commodityStats: sortedCommodities,
      routeStats: sortedRoutes,
    };
  }, [filteredRitase, notaAdjustments, granularity, sortMetric, vendorMap, vendorRankSort]);

  // Donut Chart 1: Profit
  const profitDonutSlices: DonutSlice[] = useMemo(() => {
    if (profitMode === 'status') {
      return [
        {
          name: 'Take Profit (Sudah Cair)',
          value: Math.max(0, totals.takeProfit),
          color: '#10b981',
          extra: `${totals.takeProfitCount} ritase lunas & terbayar`,
        },
        {
          name: 'Profit On The Go (Berjalan)',
          value: Math.max(0, totals.profitOnTheGo),
          color: '#0ea5e9',
          extra: `${totals.profitOnTheGoCount} ritase masih berjalan`,
        },
      ];
    }
    if (profitMode === 'margin') {
      return [
        {
          name: 'Profit Bersih Broker',
          value: Math.max(0, totals.profit),
          color: '#10b981',
          extra: `Margin ${totals.marginPersen.toFixed(1).replace('.', ',')}%`,
        },
        {
          name: 'Ongkos Vendor',
          value: Math.max(0, totals.ongkosVendor),
          color: '#f59e0b',
          extra: `${totals.selesaiRitase} ritase bongkar`,
        },
      ];
    }
    return groupTopSlices(
      vendorStats.map((v) => ({
        name: v.vendorName,
        value: Math.max(0, v.profit),
        extra: `${v.ritaseCount} ritase · ${formatTon(v.tonaseKg)} T`,
      }))
    );
  }, [profitMode, totals, vendorStats]);

  // Donut Chart 2: Tonase & Ritase
  const volumeDonutSlices: DonutSlice[] = useMemo(() => {
    if (volumeMode === 'commodity') {
      return groupTopSlices(
        commodityStats.map((c) => ({
          name: c.name,
          value: Math.max(0, c.tonaseKg),
          extra: `${c.ritaseCount} ritase`,
        }))
      );
    }
    return groupTopSlices(
      vendorStats.map((v) => ({
        name: v.vendorName,
        value: Math.max(0, v.tonaseKg),
        extra: `${v.ritaseCount} ritase`,
      }))
    );
  }, [volumeMode, commodityStats, vendorStats]);

  // Donut Chart 3: Susut & Claim Aktif (hanya Belum Lunas)
  const claimDonutSlices: DonutSlice[] = useMemo(() => {
    if (claimMode === 'vendor') {
      return groupTopSlices(
        vendorStats
          .filter((v) => v.claimSusutRp > 0 || v.susutKenaClaimKg > 0)
          .map((v) => ({
            name: v.vendorName,
            value: v.claimSusutRp > 0 ? v.claimSusutRp : Math.round(v.susutKenaClaimKg),
            extra: `${formatRibuan(v.susutKenaClaimKg)} Kg kena claim`,
          }))
      );
    }

    if (totals.susutKenaClaimKg <= 0 && totals.claimSusutRp <= 0) {
      return [];
    }

    return [
      {
        name: 'Susut Aman (Dalam Toleransi)',
        value: Math.max(0, totals.susutDalamToleransiKg),
        color: '#475569',
        extra: 'Tidak kena potong nota',
      },
      {
        name: 'Susut Kena Claim Aktif',
        value: Math.max(0, Math.round(totals.susutKenaClaimKg * 10) / 10),
        color: '#f43f5e',
        extra: `${totals.ritaseKenaClaim} ritase belum lunas (${formatRp(totals.claimSusutRp)})`,
      },
    ];
  }, [claimMode, vendorStats, totals]);

  // Donut Chart 4: Arus Uang Jalan
  const ujDonutSlices: DonutSlice[] = useMemo(() => {
    return [
      {
        name: 'Talangan Broker',
        value: Math.max(0, totals.ujBroker),
        color: '#3b82f6',
        extra: 'Keluar dari modal broker',
      },
      {
        name: 'Tf Langsung ke Vendor',
        value: Math.max(0, totals.ujPusatTransfer),
        color: '#10b981',
        extra: 'Dipotong dari tagihan & nota',
      },
      {
        name: 'Di-Hold Broker',
        value: Math.max(0, totals.ujHoldBroker),
        color: '#f59e0b',
        extra: 'Ditahan di broker (tidak potong vendor)',
      },
    ];
  }, [totals]);

  const hasActiveFilter =
    vendorFilter !== 'all' ||
    commodityFilter !== 'all' ||
    statusScope !== 'selesai' ||
    dateFrom !== '' ||
    dateTo !== '' ||
    sortMetric !== 'time-asc';

  const resetFilters = () => {
    updateFilters({
      vendorFilter: 'all',
      commodityFilter: 'all',
      statusScope: 'selesai',
      dateFrom: '',
      dateTo: '',
      sortMetric: 'time-asc',
    });
  };

  return (
    <div className="space-y-6">
      {/* Control Toolbar: Granularitas Mingguan / Bulanan / Tahunan + Sortir + Filter */}
      <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="text-sm font-semibold text-stone-900 dark:text-zinc-100">
              Filter Periode &amp; Pengelompokan Analitik
            </div>
            <p className="mt-0.5 text-xs text-stone-500 dark:text-zinc-400">
              Seluruh grafik lingkaran menampilkan proporsi secara jelas; tabel di bawah merinci angka per minggu, bulan, atau tahun.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Rentang pengelompokan tabel"
              className="inline-flex rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 p-1"
            >
              {(
                [
                  { id: 'weekly', label: 'Mingguan' },
                  { id: 'monthly', label: 'Bulanan' },
                  { id: 'yearly', label: 'Tahunan' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setGranularity(item.id)}
                  className={`min-h-[34px] rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    granularity === item.id
                      ? 'bg-teal-800 text-white'
                      : 'text-stone-500 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-100'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {hasActiveFilter && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-1.5 text-xs font-semibold text-stone-700 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800 whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Filter
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 border-t border-stone-200 dark:border-zinc-800 pt-4 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label htmlFor="an-sort" className="block text-[11px] font-semibold text-stone-500 dark:text-zinc-400">
              Urutkan Tabel Rekap (Sortir)
            </label>
            <select
              id="an-sort"
              value={sortMetric}
              onChange={(e) => setSortMetric(e.target.value as SortMetric)}
              className="mt-1 w-full min-h-[38px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-2.5 py-1.5 text-xs font-medium text-stone-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
            >
              <option value="time-asc">Kronologis (Terlama → Terbaru)</option>
              <option value="time-desc">Terbaru → Terlama</option>
              <option value="profit-desc">Profit Tertinggi</option>
              <option value="ritase-desc">Total Ritase Terbanyak</option>
              <option value="tonase-desc">Total Tonase Terbesar</option>
              <option value="claim-desc">Claim Susut Aktif Tertinggi</option>
            </select>
          </div>

          <div>
            <label htmlFor="an-vendor" className="block text-[11px] font-semibold text-stone-500 dark:text-zinc-400">
              Vendor Armada
            </label>
            <select
              id="an-vendor"
              value={vendorFilter}
              onChange={(e) => setVendorFilter(e.target.value)}
              className="mt-1 w-full min-h-[38px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-2.5 py-1.5 text-xs font-medium text-stone-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
            >
              <option value="all">Semua Vendor ({vendors.length})</option>
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="an-muatan" className="block text-[11px] font-semibold text-stone-500 dark:text-zinc-400">
              Jenis Muatan
            </label>
            <select
              id="an-muatan"
              value={commodityFilter}
              onChange={(e) => setCommodityFilter(e.target.value)}
              className="mt-1 w-full min-h-[38px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-2.5 py-1.5 text-xs font-medium text-stone-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
            >
              <option value="all">Semua Muatan</option>
              {commodities.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="an-status" className="block text-[11px] font-semibold text-stone-500 dark:text-zinc-400">
              Cakupan Status Ritase
            </label>
            <select
              id="an-status"
              value={statusScope}
              onChange={(e) => setStatusScope(e.target.value as StatusScope)}
              className="mt-1 w-full min-h-[38px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-2.5 py-1.5 text-xs font-medium text-stone-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
            >
              <option value="selesai">Selesai Bongkar Saja</option>
              <option value="all">Semua Status (Termasuk Jalan)</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="an-from" className="block text-[11px] font-semibold text-stone-500 dark:text-zinc-400">
                Dari Tgl
              </label>
              <input
                id="an-from"
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="mt-1 w-full min-h-[38px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-2 py-1.5 font-mono text-xs text-stone-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
              />
            </div>
            <div>
              <label htmlFor="an-to" className="block text-[11px] font-semibold text-stone-500 dark:text-zinc-400">
                Sampai Tgl
              </label>
              <input
                id="an-to"
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="mt-1 w-full min-h-[38px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-2 py-1.5 font-mono text-xs text-stone-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Empty State */}
      {buckets.length === 0 ? (
        <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-10 text-center">
          <PieChartIcon className="mx-auto h-10 w-10 text-slate-600" />
          <h3 className="mt-3 text-base font-semibold text-stone-800 dark:text-zinc-200">
            Belum Ada Data untuk Ditampilkan di Grafik
          </h3>
          <p className="mt-1 text-sm text-stone-500 dark:text-zinc-400">
            {ritase.length === 0
              ? 'Tambahkan data ritase terlebih dahulu agar grafik lingkaran otomatis terbentuk.'
              : 'Tidak ada ritase yang cocok dengan kombinasi filter saat ini.'}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            {hasActiveFilter && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-4 py-2 text-xs font-semibold text-stone-800 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Filter
              </button>
            )}
            {onGoToTambahRitase && (
              <button
                type="button"
                onClick={onGoToTambahRitase}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-teal-800 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-900"
              >
                Input Ritase Baru
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* 6 KPI Ringkas */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-xl border border-emerald-900/60 bg-white dark:bg-zinc-900 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  Take Profit (Sudah Cair)
                </span>
                <TrendingUp className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
              </div>
              <div
                className={`mt-2.5 font-mono text-xl font-bold tabular-nums ${
                  totals.takeProfit >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {formatRp(totals.takeProfit)}
              </div>
              <div className="mt-1.5 text-[11px] text-stone-500 dark:text-zinc-400 font-mono tabular-nums">
                {totals.takeProfitCount} ritase lunas &amp; dibayar
              </div>
            </div>

            <div className="rounded-xl border border-teal-200 bg-white dark:bg-zinc-900 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-teal-800">
                  Profit On The Go (Berjalan)
                </span>
                <Clock3 className="h-4 w-4 text-teal-700 shrink-0" />
              </div>
              <div
                className={`mt-2.5 font-mono text-xl font-bold tabular-nums ${
                  totals.profitOnTheGo >= 0 ? 'text-teal-800' : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {formatRp(totals.profitOnTheGo)}
              </div>
              <div className="mt-1.5 text-[11px] text-stone-500 dark:text-zinc-400 font-mono tabular-nums">
                {totals.profitOnTheGoCount} ritase proses · Total Profit{' '}
                {formatRp(totals.profit)}
              </div>
            </div>

            <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-stone-500 dark:text-zinc-400">Total Ritase</span>
                <Truck className="h-4 w-4 text-teal-700 shrink-0" />
              </div>
              <div className="mt-2.5 font-mono text-xl font-bold text-stone-900 dark:text-zinc-100 tabular-nums">
                {formatRibuan(totals.totalRitase)} ritase
              </div>
              <div className="mt-1.5 text-[11px] text-stone-500 dark:text-zinc-400 font-mono tabular-nums">
                {totals.selesaiRitase} bongkar
                {totals.belumSelesaiRitase > 0 ? ` · ${totals.belumSelesaiRitase} jalan` : ''} ·{' '}
                {totals.sjBelumBalik} SJ blm balik
              </div>
            </div>

            <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-stone-500 dark:text-zinc-400">Total Tonase Bongkar</span>
                <Scale className="h-4 w-4 text-teal-700 shrink-0" />
              </div>
              <div className="mt-2.5 font-mono text-xl font-bold text-stone-900 dark:text-zinc-100 tabular-nums">
                {formatTon(totals.totalTonaseKg)} Ton
              </div>
              <div className="mt-1.5 text-[11px] text-stone-500 dark:text-zinc-400 font-mono tabular-nums">
                {formatRibuan(totals.totalTonaseKg)} Kg · Rata {formatTon(totals.avgTonasePerRitase)} T/rit
              </div>
            </div>

            <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-stone-500 dark:text-zinc-400">
                  Claim Susut Aktif (Belum Lunas)
                </span>
                {totals.claimSusutRp > 0 || totals.susutKenaClaimKg > 0 ? (
                  <AlertTriangle className="h-4 w-4 text-rose-700 dark:text-rose-400 shrink-0" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                )}
              </div>
              <div
                className={`mt-2.5 font-mono text-xl font-bold tabular-nums ${
                  totals.claimSusutRp > 0 ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {formatRp(totals.claimSusutRp)}
              </div>
              <div className="mt-1.5 text-[11px] text-stone-500 dark:text-zinc-400 font-mono tabular-nums">
                {totals.ritaseKenaClaim > 0
                  ? `${formatRibuan(totals.susutKenaClaimKg)} Kg (${totals.ritaseKenaClaim} rit belum lunas)`
                  : 'Tidak ada claim susut aktif (Lunas semua / aman)'}
              </div>
            </div>

            <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-stone-500 dark:text-zinc-400">Arus Uang Jalan</span>
                <Wallet className="h-4 w-4 text-amber-700 dark:text-amber-400 shrink-0" />
              </div>
              <div className="mt-2.5 font-mono text-xl font-bold text-stone-900 dark:text-zinc-100 tabular-nums">
                {formatRp(totals.totalUj)}
              </div>
              <div className="mt-1.5 text-[11px] text-stone-500 dark:text-zinc-400 font-mono tabular-nums">
                Broker {formatCompactRp(totals.ujBroker)} · Tf {formatCompactRp(totals.ujPusatTransfer)} · Hold{' '}
                {formatCompactRp(totals.ujHoldBroker)}
              </div>
            </div>
          </div>

          {/* 4 Grafik Lingkaran (Donut Charts) */}
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            {/* Donut 1: Profit */}
            <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-sm font-bold text-stone-900 dark:text-zinc-100">
                    Grafik Lingkaran Profit
                  </h3>
                  <p className="mt-0.5 text-xs text-stone-500 dark:text-zinc-400">
                    Proporsi Take Profit vs Profit On The Go, per vendor, dan margin omzet.
                  </p>
                </div>
                <div className="inline-flex flex-wrap self-start rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 p-1 sm:self-auto">
                  {(
                    [
                      { id: 'status', label: 'Take vs On Go' },
                      { id: 'vendor', label: 'Per Vendor' },
                      { id: 'margin', label: 'Omzet vs Biaya' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setProfitMode(m.id)}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                        profitMode === m.id
                          ? 'bg-emerald-600 text-white'
                          : 'text-stone-500 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-100'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <DonutChartPanel
                slices={profitDonutSlices}
                centerTitle={
                  profitMode === 'margin' ? 'Total Bruto' : 'Total Profit'
                }
                centerValue={formatCompactRp(
                  profitMode === 'margin'
                    ? Math.max(0, totals.profit) + Math.max(0, totals.ongkosVendor)
                    : totals.profit
                )}
                valueFormatter={(v) => formatRp(v)}
                emptyTitle="Belum ada profit positif pada filter ini"
                emptySubtitle="Lengkapi berat bongkar dan tarif agar grafik lingkaran profit tampil."
              />
            </div>

            {/* Donut 2: Tonase & Ritase */}
            <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-sm font-bold text-stone-900 dark:text-zinc-100">
                    Grafik Lingkaran Tonase &amp; Ritase
                  </h3>
                  <p className="mt-0.5 text-xs text-stone-500 dark:text-zinc-400">
                    Distribusi muatan bongkar berdasarkan vendor armada atau jenis komoditas.
                  </p>
                </div>
                <div className="inline-flex self-start rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 p-1 sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setVolumeMode('vendor')}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                      volumeMode === 'vendor'
                        ? 'bg-teal-800 text-white'
                        : 'text-stone-500 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-100'
                    }`}
                  >
                    Per Vendor
                  </button>
                  <button
                    type="button"
                    onClick={() => setVolumeMode('commodity')}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                      volumeMode === 'commodity'
                        ? 'bg-teal-800 text-white'
                        : 'text-stone-500 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-100'
                    }`}
                  >
                    Per Muatan
                  </button>
                </div>
              </div>

              <DonutChartPanel
                slices={volumeDonutSlices}
                centerTitle="Total Tonase"
                centerValue={`${formatTon(totals.totalTonaseKg)} T`}
                valueFormatter={(v) => `${formatTon(v)} Ton (${formatRibuan(v)} Kg)`}
                emptyTitle="Belum ada tonase bongkar"
                emptySubtitle="Data tonase muncul setelah berat bongkar ritase diisi."
              />
            </div>

            {/* Donut 3: Susut & Claim Aktif */}
            <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-sm font-bold text-stone-900 dark:text-zinc-100">
                    Grafik Lingkaran Claim Susut Aktif
                  </h3>
                  <p className="mt-0.5 text-xs text-stone-500 dark:text-zinc-400">
                    Hanya menampilkan ritase kena claim yang pembayaran vendornya masih Belum Lunas.
                  </p>
                </div>
                <div className="inline-flex self-start rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 p-1 sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setClaimMode('ratio')}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                      claimMode === 'ratio'
                        ? 'bg-rose-600 text-white'
                        : 'text-stone-500 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-100'
                    }`}
                  >
                    Toleransi vs Claim
                  </button>
                  <button
                    type="button"
                    onClick={() => setClaimMode('vendor')}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                      claimMode === 'vendor'
                        ? 'bg-rose-600 text-white'
                        : 'text-stone-500 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-100'
                    }`}
                  >
                    Claim Per Vendor
                  </button>
                </div>
              </div>

              <DonutChartPanel
                slices={claimDonutSlices}
                centerTitle={claimMode === 'vendor' ? 'Claim Aktif' : 'Kena Claim'}
                centerValue={
                  claimMode === 'vendor'
                    ? formatCompactRp(totals.claimSusutRp)
                    : `${formatRibuan(totals.susutKenaClaimKg)} Kg`
                }
                valueFormatter={(v) =>
                  claimMode === 'vendor' && totals.claimSusutRp > 0
                    ? formatRp(v)
                    : `${formatRibuan(v)} Kg`
                }
                emptyTitle="Tidak ada claim susut aktif"
                emptySubtitle="Seluruh susut dalam batas toleransi atau tagihan vendor yang terkena claim sudah LUNAS."
                emptyPositive
              />
            </div>

            {/* Donut 4: Arus Uang Jalan */}
            <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5">
              <div>
                <h3 className="text-sm font-bold text-stone-900 dark:text-zinc-100">
                  Grafik Lingkaran Arus Uang Jalan
                </h3>
                <p className="mt-0.5 text-xs text-stone-500 dark:text-zinc-400">
                  Komposisi talangan Broker, UJ langsung transfer ke Vendor, dan UJ di-Hold Broker.
                </p>
              </div>

              <DonutChartPanel
                slices={ujDonutSlices}
                centerTitle="Total UJ"
                centerValue={formatCompactRp(totals.totalUj)}
                valueFormatter={(v) => formatRp(v)}
                emptyTitle="Belum ada catatan uang jalan"
                emptySubtitle="Catat nominal uang jalan pada ritase untuk melihat proporsi arus kas."
              />
            </div>
          </div>

          {/* Panel 5: Peringkat Vendor & Distribusi Muatan/Rute + Status Piutang */}
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
            <div className="xl:col-span-2 rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
              <div className="flex flex-col gap-3 border-b border-stone-200 dark:border-zinc-800 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-sm font-bold text-stone-900 dark:text-zinc-100">
                    Peringkat Performa &amp; Claim Aktif Per Vendor
                  </h3>
                  <p className="mt-0.5 text-xs text-stone-500 dark:text-zinc-400">
                    Claim susut pada tabel ini otomatis hilang jika ritase vendor sudah ditandai Lunas.
                  </p>
                </div>
                <div className="inline-flex self-start rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 p-1 sm:self-auto">
                  {(
                    [
                      { id: 'profit', label: 'Profit' },
                      { id: 'tonase', label: 'Tonase' },
                      { id: 'claim', label: 'Claim Aktif' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setVendorRankSort(item.id)}
                      className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                        vendorRankSort === item.id
                          ? 'bg-teal-800 text-white'
                          : 'text-stone-500 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-100'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-zinc-950/80 font-semibold text-stone-500 dark:text-zinc-400">
                      <th className="px-4 py-2.5">Vendor</th>
                      <th className="px-3 py-2.5 text-right">Ritase</th>
                      <th className="px-3 py-2.5 text-right">Tonase</th>
                      <th className="px-3 py-2.5 text-right">Take Profit</th>
                      <th className="px-3 py-2.5 text-right">On The Go</th>
                      <th className="px-3 py-2.5 text-right">Claim Aktif</th>
                      <th className="px-4 py-2.5 text-right">Belum Lunas</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200/80 dark:divide-zinc-800">
                    {vendorStats.map((v) => (
                      <tr key={v.vendorId} className="hover:bg-stone-50 dark:hover:bg-zinc-800/60">
                        <td className="px-4 py-2.5 font-semibold text-stone-900 dark:text-zinc-100">
                          {v.vendorName}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-stone-700 dark:text-zinc-300 tabular-nums">
                          {v.ritaseCount}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-stone-800 dark:text-zinc-200 tabular-nums whitespace-nowrap">
                          {formatTon(v.tonaseKg)} T
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                          {formatRp(v.takeProfit)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-semibold text-teal-800 tabular-nums whitespace-nowrap">
                          {formatRp(v.profitOnTheGo)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                          {v.susutKenaClaimKg > 0 ? (
                            <span className="text-rose-700 dark:text-rose-400">
                              {formatRibuan(v.susutKenaClaimKg)} Kg · {formatRp(v.claimSusutRp)}
                            </span>
                          ) : (
                            <span className="text-stone-500 dark:text-zinc-400">0</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-amber-800 dark:text-amber-300 tabular-nums whitespace-nowrap">
                          {v.unpaidVendorRp > 0 ? formatRp(v.unpaidVendorRp) : '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-5">
              <div>
                <h3 className="text-sm font-bold text-stone-900 dark:text-zinc-100">
                  Komoditas &amp; Rute Terbanyak
                </h3>
                <p className="mt-0.5 text-xs text-stone-500 dark:text-zinc-400">
                  Ringkasan jenis muatan dan jalur pengiriman paling aktif.
                </p>
              </div>

              <div className="space-y-2.5">
                {commodityStats.slice(0, 5).map((c) => {
                  const pct =
                    totals.totalTonaseKg > 0
                      ? Math.round((c.tonaseKg / totals.totalTonaseKg) * 100)
                      : 0;
                  return (
                    <div key={c.name} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-stone-800 dark:text-zinc-200 truncate">{c.name}</span>
                        <span className="font-mono text-stone-500 dark:text-zinc-400 tabular-nums whitespace-nowrap">
                          {c.ritaseCount} rit · {formatTon(c.tonaseKg)} T ({pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-100 dark:bg-zinc-800">
                        <div
                          className="h-full rounded-full bg-sky-500"
                          style={{ width: `${Math.max(4, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="border-t border-stone-200 dark:border-zinc-800 pt-4 space-y-2">
                <div className="text-xs font-semibold text-stone-700 dark:text-zinc-300">Rute Paling Aktif</div>
                {routeStats.map((rt) => (
                  <div
                    key={rt.route}
                    className="flex items-center justify-between gap-2 text-xs text-stone-500 dark:text-zinc-400"
                  >
                    <span className="truncate text-stone-700 dark:text-zinc-300">{rt.route}</span>
                    <span className="font-mono tabular-nums whitespace-nowrap">
                      {rt.ritaseCount} rit · {formatTon(rt.tonaseKg)} T
                    </span>
                  </div>
                ))}
              </div>

              <div className="border-t border-stone-200 dark:border-zinc-800 pt-4 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-stone-500 dark:text-zinc-400">Piutang Tagihan Klien</span>
                  <span className="font-mono font-semibold text-amber-800 dark:text-amber-300 tabular-nums">
                    {formatRp(totals.belumBayarPusatRp)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-stone-500 dark:text-zinc-400">Hutang Vendor Belum Lunas</span>
                  <span className="font-mono font-semibold text-stone-800 dark:text-zinc-200 tabular-nums">
                    {formatRp(totals.belumLunasVendorRp)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-stone-500 dark:text-zinc-400">SJ / Tiket Timbang Belum Balik</span>
                  <span className="font-mono font-semibold text-amber-700 dark:text-amber-400 tabular-nums">
                    {totals.sjBelumBalik} ritase
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Tabel Rekapitulasi Periode */}
          <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
            <div className="border-b border-stone-200 dark:border-zinc-800 px-5 py-4">
              <h3 className="text-sm font-bold text-stone-900 dark:text-zinc-100">
                Tabel Rekapitulasi{' '}
                {granularity === 'weekly'
                  ? 'Mingguan'
                  : granularity === 'monthly'
                  ? 'Bulanan'
                  : 'Tahunan'}
              </h3>
              <p className="mt-0.5 text-xs text-stone-500 dark:text-zinc-400">
                Rincian angka per periode sesuai pengurutan aktif.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-zinc-950/80 font-semibold text-stone-500 dark:text-zinc-400">
                    <th className="px-4 py-2.5 whitespace-nowrap">Periode</th>
                    <th className="px-3 py-2.5 text-right whitespace-nowrap">Ritase</th>
                    <th className="px-3 py-2.5 text-right whitespace-nowrap">Tonase (Kg)</th>
                    <th className="px-3 py-2.5 text-right whitespace-nowrap">Omzet Tagihan</th>
                    <th className="px-3 py-2.5 text-right whitespace-nowrap">Ongkos Vendor</th>
                    <th className="px-3 py-2.5 text-right whitespace-nowrap">Take Profit</th>
                    <th className="px-3 py-2.5 text-right whitespace-nowrap">On The Go</th>
                    <th className="px-3 py-2.5 text-right whitespace-nowrap">Claim Aktif</th>
                    <th className="px-3 py-2.5 text-right whitespace-nowrap">UJ Broker</th>
                    <th className="px-3 py-2.5 text-right whitespace-nowrap">UJ Tf Vendor</th>
                    <th className="px-4 py-2.5 text-right whitespace-nowrap">UJ Hold Broker</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200/80 dark:divide-zinc-800">
                  {buckets.map((b) => (
                    <tr key={b.key} className="hover:bg-stone-50 dark:hover:bg-zinc-800/60">
                      <td className="px-4 py-2.5 font-medium text-stone-900 dark:text-zinc-100 whitespace-nowrap">
                        {b.fullLabel}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-stone-800 dark:text-zinc-200 tabular-nums">
                        {b.totalRitase}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-stone-800 dark:text-zinc-200 tabular-nums whitespace-nowrap">
                        {formatRibuan(b.totalTonaseKg)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-stone-700 dark:text-zinc-300 tabular-nums whitespace-nowrap">
                        {formatRp(b.tagihanBrutoPusat)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-stone-700 dark:text-zinc-300 tabular-nums whitespace-nowrap">
                        {formatRp(b.ongkosVendor)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                        {formatRp(b.takeProfit)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold text-teal-800 tabular-nums whitespace-nowrap">
                        {formatRp(b.profitOnTheGo)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                        {b.susutKenaClaimKg > 0 ? (
                          <span className="text-rose-700 dark:text-rose-400">
                            {formatRibuan(b.susutKenaClaimKg)} Kg · {formatRp(b.claimSusutRp)}
                          </span>
                        ) : (
                          <span className="text-stone-500 dark:text-zinc-400">0</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-stone-700 dark:text-zinc-300 tabular-nums whitespace-nowrap">
                        {b.ujBroker > 0 ? formatRp(b.ujBroker) : '-'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-emerald-700 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                        {b.ujPusatTransfer > 0 ? formatRp(b.ujPusatTransfer) : '-'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-amber-800 dark:text-amber-300 tabular-nums whitespace-nowrap">
                        {b.ujHoldBroker > 0 ? formatRp(b.ujHoldBroker) : '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
