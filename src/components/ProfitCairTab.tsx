import React, { useMemo, useState } from 'react';
import { Calendar, CheckCircle2, FileSpreadsheet, TrendingUp } from 'lucide-react';
import { Client, Ritase, Vendor } from '../types/transport';
import {
  computeRitaseMetrics,
  formatBulanLabel,
  formatRibuan,
  formatRp,
  formatTanggalPendek,
  isRitaseSelesaiPenuh,
} from '../utils/formatters';
import { exportDaftarRitaseExcel } from '../utils/excelExport';

interface ProfitCairTabProps {
  vendors: Vendor[];
  clients?: Client[];
  ritase: Ritase[];
  onNotify: (message: string) => void;
}

export function ProfitCairTab({
  vendors,
  clients = [],
  ritase,
  onNotify,
}: ProfitCairTabProps) {
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [vendorFilter, setVendorFilter] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [exporting, setExporting] = useState(false);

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

  // Hanya ritase yang benar-benar cair penuh: sudah bongkar + SJ lengkap + vendor lunas + klien sudah bayar
  const realizedAll = useMemo(
    () => ritase.filter((r) => isRitaseSelesaiPenuh(r)),
    [ritase]
  );

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    for (const r of realizedAll) {
      if (r.tanggalMuat && r.tanggalMuat.length >= 7) {
        set.add(r.tanggalMuat.slice(0, 7));
      }
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [realizedAll]);

  const filteredItems = useMemo(() => {
    return realizedAll
      .filter((r) => {
        if (selectedMonth !== 'all' && !r.tanggalMuat.startsWith(selectedMonth)) return false;
        if (vendorFilter !== 'all' && r.vendorId !== vendorFilter) return false;
        if (dateFrom && r.tanggalMuat < dateFrom) return false;
        if (dateTo && r.tanggalMuat > dateTo) return false;
        return true;
      })
      .sort((a, b) => b.tanggalMuat.localeCompare(a.tanggalMuat));
  }, [realizedAll, selectedMonth, vendorFilter, dateFrom, dateTo]);

  const totals = useMemo(() => {
    let totalTonase = 0;
    let totalOmset = 0;
    let totalModalVendor = 0;
    let totalProfit = 0;
    for (const r of filteredItems) {
      const m = computeRitaseMetrics(r);
      totalTonase += r.beratBongkarKg || 0;
      totalOmset += m.tagihanBrutoPusat;
      totalModalVendor += m.jumlahOngkosVendor;
      totalProfit += m.keuntungan;
    }
    const marginPersen = totalOmset > 0 ? ((totalProfit / totalOmset) * 100).toFixed(1) : '0.0';
    return { totalTonase, totalOmset, totalModalVendor, totalProfit, marginPersen };
  }, [filteredItems]);

  const handleExport = async () => {
    if (filteredItems.length === 0 || exporting) return;
    setExporting(true);
    try {
      const fileName = await exportDaftarRitaseExcel(filteredItems, vendorMap);
      onNotify(`Rekap profit cair diekspor ke ${fileName}.`);
    } catch {
      onNotify('Gagal mengekspor Excel profit cair.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-100 sm:text-2xl">
            Profit Sudah Cair
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Hanya menghitung ritase yang sudah selesai bongkar, SJ lengkap, vendor LUNAS, dan tagihan klien sudah dibayar.
          </p>
        </div>

        <button
          type="button"
          disabled={filteredItems.length === 0 || exporting}
          onClick={handleExport}
          className="inline-flex min-h-[40px] items-center justify-center gap-2 self-start rounded-lg border border-emerald-600 bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-600 disabled:opacity-45 whitespace-nowrap"
        >
          <FileSpreadsheet className="h-4 w-4" />
          {exporting ? 'Menyiapkan...' : 'Download Excel'}
        </button>
      </div>

      {/* Ringkasan KPI Realisasi */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-emerald-800/70 bg-slate-900 p-5">
          <div className="flex items-center justify-between text-xs font-medium text-emerald-300">
            <span>Total Profit Sudah Cair</span>
            <TrendingUp className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-3 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
            {formatRp(totals.totalProfit)}
          </div>
          <p className="mt-1.5 text-xs text-slate-400 tabular-nums">
            Margin {totals.marginPersen.replace('.', ',')}% dari omset cair
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Ritase Cair Penuh</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-3 font-mono text-2xl font-bold text-slate-100 tabular-nums">
            {filteredItems.length}
          </div>
          <p className="mt-1.5 text-xs text-slate-400 tabular-nums">
            Tonase {formatRibuan(totals.totalTonase)} Kg
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <div className="text-xs font-medium text-slate-400">Total Omset Klien (Bruto)</div>
          <div className="mt-3 font-mono text-xl font-bold text-slate-100 tabular-nums">
            {formatRp(totals.totalOmset)}
          </div>
          <p className="mt-1.5 text-xs text-slate-500">Pembayaran diterima penuh</p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <div className="text-xs font-medium text-slate-400">Total Ongkos Vendor</div>
          <div className="mt-3 font-mono text-xl font-bold text-slate-100 tabular-nums">
            {formatRp(totals.totalModalVendor)}
          </div>
          <p className="mt-1.5 text-xs text-slate-500">Seluruhnya sudah lunas</p>
        </div>
      </div>

      {/* Filter */}
      <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="profit-month" className="block text-xs font-semibold text-slate-300">
              Filter Bulan Muat
            </label>
            <select
              id="profit-month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="mt-1.5 w-full min-h-[40px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
            >
              <option value="all">Semua Bulan ({realizedAll.length} ritase)</option>
              {availableMonths.map((m) => (
                <option key={m} value={m}>
                  {formatBulanLabel(m)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="profit-vendor" className="block text-xs font-semibold text-slate-300">
              Filter Vendor
            </label>
            <select
              id="profit-vendor"
              value={vendorFilter}
              onChange={(e) => setVendorFilter(e.target.value)}
              className="mt-1.5 w-full min-h-[40px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
            >
              <option value="all">Semua Vendor</option>
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="profit-from" className="block text-xs font-semibold text-slate-300">
              Dari Tanggal
            </label>
            <input
              id="profit-from"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="mt-1.5 w-full min-h-[40px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-slate-100"
            />
          </div>

          <div>
            <label htmlFor="profit-to" className="block text-xs font-semibold text-slate-300">
              Sampai Tanggal
            </label>
            <div className="mt-1.5 flex gap-2">
              <input
                id="profit-to"
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-slate-100"
              />
              {(dateFrom || dateTo || selectedMonth !== 'all' || vendorFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setDateFrom('');
                    setDateTo('');
                    setSelectedMonth('all');
                    setVendorFilter('all');
                  }}
                  className="min-h-[40px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 text-xs font-medium text-slate-300 hover:bg-slate-800 whitespace-nowrap"
                >
                  Reset
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Tabel Rincian */}
      <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
        {filteredItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
            <Calendar className="h-9 w-9 text-slate-600" />
            <p className="mt-3 text-sm font-medium text-slate-300">
              Belum ada profit yang sudah cair pada filter ini
            </p>
            <p className="mt-1 max-w-md text-xs text-slate-500">
              Ritase otomatis masuk ke sini setelah Berat Bongkar diisi, SJ Lengkap, Vendor Lunas, dan Klien Sudah Bayar.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/70 font-semibold text-slate-400">
                  <th className="px-4 py-3">Tanggal</th>
                  <th className="px-3 py-3">Armada / Vendor</th>
                  <th className="px-3 py-3">Muatan &amp; Rute</th>
                  <th className="px-3 py-3 text-right">Bongkar (Kg)</th>
                  <th className="px-3 py-3 text-right">Omset Klien</th>
                  <th className="px-3 py-3 text-right">Ongkos Vendor</th>
                  <th className="px-4 py-3 text-right">Profit Cair</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {filteredItems.map((r) => {
                  const m = computeRitaseMetrics(r);
                  const vendorName = vendorMap.get(r.vendorId)?.name || '-';
                  const clientName = r.clientId ? clientMap.get(r.clientId)?.name : undefined;
                  return (
                    <tr key={r.id} className="hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-mono text-slate-200 whitespace-nowrap tabular-nums">
                        {formatTanggalPendek(r.tanggalMuat)}
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-mono font-semibold text-blue-400">{r.nopol}</div>
                        <div className="text-[11px] text-slate-400">
                          {r.namaSopir} · {vendorName}
                        </div>
                        {clientName && (
                          <div className="text-[11px] text-blue-300/90">Klien: {clientName}</div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-slate-300">
                        <div className="font-medium text-slate-100">{r.jenisMuatan}</div>
                        <div className="text-[11px] text-slate-400">
                          {r.lokasiMuat} → {r.lokasiBongkar}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-slate-200 tabular-nums whitespace-nowrap">
                        {formatRibuan(r.beratBongkarKg)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-slate-200 tabular-nums whitespace-nowrap">
                        {formatRp(m.tagihanBrutoPusat)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-slate-300 tabular-nums whitespace-nowrap">
                        {formatRp(m.jumlahOngkosVendor)}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                          m.keuntungan >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {formatRp(m.keuntungan)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t border-slate-700 bg-slate-950 font-bold text-slate-100">
                  <td colSpan={3} className="px-4 py-3 text-right">
                    Total Realisasi ({filteredItems.length} ritase)
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                    {formatRibuan(totals.totalTonase)}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                    {formatRp(totals.totalOmset)}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                    {formatRp(totals.totalModalVendor)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-emerald-400 tabular-nums whitespace-nowrap">
                    {formatRp(totals.totalProfit)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
