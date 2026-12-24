import React, { useMemo, useState } from 'react';
import { Archive, Eye, Search, Trash2, X } from 'lucide-react';
import { NotaArchiveRecord } from '../types/transport';
import { formatRibuan, formatRp, formatTanggalPendek } from '../utils/formatters';

interface ArsipNotaTabProps {
  archives: NotaArchiveRecord[];
  onDeleteArchive: (id: string) => void;
  onNotify: (message: string) => void;
}

export function ArsipNotaTab({
  archives,
  onDeleteArchive,
  onNotify,
}: ArsipNotaTabProps) {
  const [typeFilter, setTypeFilter] = useState<'all' | 'vendor' | 'klien'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeRecord, setActiveRecord] = useState<NotaArchiveRecord | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return archives
      .filter((a) => {
        if (typeFilter !== 'all' && a.type !== typeFilter) return false;
        if (q) {
          const hay = [
            a.nomorNota,
            a.partyName,
            a.periodeLabel,
            a.statusLabel,
            ...a.items.map((it) => `${it.nopol} ${it.namaSopir} ${it.jenisMuatan}`),
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [archives, typeFilter, searchQuery]);

  const recordToDelete = confirmDeleteId
    ? archives.find((a) => a.id === confirmDeleteId) || null
    : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-stone-900 dark:text-zinc-100 sm:text-2xl">
          Riwayat / Arsip Nota
        </h1>
        <p className="mt-1 text-sm text-stone-500 dark:text-zinc-400">
          Rekaman permanen nota Vendor &amp; Tagihan Klien yang sudah pernah disimpan, dicetak, atau dilunasi. Angkanya terkunci sesuai saat diterbitkan.
        </p>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-500 dark:text-zinc-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nomor nota, nama vendor/klien, nopol..."
            className="w-full min-h-[40px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 pl-9 pr-3 py-2 text-sm text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500"
          />
        </div>

        <div className="flex gap-1.5">
          {(['all', 'vendor', 'klien'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`min-h-[40px] rounded-lg border px-3.5 text-xs font-semibold transition-colors ${
                typeFilter === t
                  ? 'border-teal-700 bg-teal-800 text-white'
                  : 'border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 text-stone-700 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800'
              }`}
            >
              {t === 'all' ? 'Semua' : t === 'vendor' ? 'Nota Vendor' : 'Tagihan Klien'}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
            <Archive className="h-9 w-9 text-slate-600" />
            <p className="mt-3 text-sm font-medium text-stone-700 dark:text-zinc-300">Belum ada arsip nota tersimpan</p>
            <p className="mt-1 max-w-md text-xs text-stone-500 dark:text-zinc-400">
              Arsip otomatis dibuat saat Anda menandai lunas di Cetak Nota Vendor, menandai sudah dibayar di Tagihan Klien, atau menekan tombol Simpan Arsip.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-stone-200 dark:divide-zinc-800">
            {filtered.map((rec) => {
              const createdDate = rec.createdAt.slice(0, 10);
              return (
                <div
                  key={rec.id}
                  className="flex flex-col gap-3 p-4 hover:bg-stone-50 dark:hover:bg-zinc-800/60 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-stone-900 dark:text-zinc-100">
                        {rec.nomorNota}
                      </span>
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                          rec.type === 'vendor'
                            ? 'border-amber-300 dark:border-amber-700/80 bg-amber-50 dark:bg-amber-950/45 text-amber-800 dark:text-amber-300'
                            : 'border-emerald-300 dark:border-emerald-700/80 bg-emerald-50 dark:bg-emerald-950/45 text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {rec.type === 'vendor' ? 'Nota Vendor' : 'Tagihan Klien'}
                      </span>
                      <span className="text-[11px] font-mono text-stone-500 dark:text-zinc-400">
                        {formatTanggalPendek(createdDate)}
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-stone-800 dark:text-zinc-200">{rec.partyName}</div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-500 dark:text-zinc-400 tabular-nums">
                      <span>{rec.totalRitase} ritase</span>
                      <span>·</span>
                      <span>{formatRibuan(rec.totalTonaseKg)} Kg</span>
                      <span>·</span>
                      <span>Periode: {rec.periodeLabel}</span>
                      <span>·</span>
                      <span className="text-stone-700 dark:text-zinc-300">{rec.statusLabel}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 sm:justify-end">
                    <div className="text-right">
                      <div className="text-[10px] text-stone-500 dark:text-zinc-400">
                        {rec.type === 'vendor' ? 'Total Transfer' : 'Total Tagihan'}
                      </div>
                      <div className="font-mono text-base font-bold text-stone-900 dark:text-zinc-100 tabular-nums">
                        {formatRp(rec.totalBersih)}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setActiveRecord(rec)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-teal-300 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-900 hover:bg-teal-100"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Lihat
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(rec.id)}
                        className="inline-flex h-[38px] w-[38px] items-center justify-center rounded-lg border border-rose-200 dark:border-rose-800/70 bg-stone-50 dark:bg-zinc-950/80 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                        aria-label="Hapus arsip nota"
                        title="Hapus arsip nota"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal Detail Arsip */}
      {activeRecord && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-stone-200 dark:border-zinc-800 px-5 py-4">
              <div>
                <h3 className="font-mono text-base font-bold text-stone-900 dark:text-zinc-100">
                  {activeRecord.nomorNota} ·{' '}
                  {activeRecord.type === 'vendor' ? 'Nota Vendor' : 'Tagihan Klien'}
                </h3>
                <p className="text-xs text-stone-500 dark:text-zinc-400">
                  {activeRecord.partyName} · Disimpan {formatTanggalPendek(activeRecord.createdAt.slice(0, 10))}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveRecord(null)}
                className="rounded-lg p-2 text-stone-500 dark:text-zinc-400 hover:bg-stone-100 dark:hover:bg-zinc-800 hover:text-stone-900 dark:hover:text-zinc-100"
                aria-label="Tutup"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto bg-white p-5 text-black space-y-4">
              <div className="text-center">
                <div className="text-lg font-bold">
                  {activeRecord.type === 'vendor'
                    ? 'RINCIAN ONGKOS PEMBAYARAN'
                    : 'RINCIAN TAGIHAN ANGKUTAN'}
                </div>
                <div className="font-mono text-xs text-slate-600">{activeRecord.nomorNota}</div>
              </div>

              <div className="grid grid-cols-1 gap-1 text-xs sm:grid-cols-2">
                <div>
                  <strong>{activeRecord.type === 'vendor' ? 'Vendor:' : 'Kepada Yth.:'}</strong>{' '}
                  {activeRecord.partyName}
                </div>
                <div>
                  <strong>Periode:</strong> {activeRecord.periodeLabel}
                </div>
                <div>
                  <strong>Rekening:</strong> {activeRecord.partyPaymentInfo || '-'}
                </div>
                <div>
                  <strong>Status Saat Arsip:</strong> {activeRecord.statusLabel}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse border border-slate-900 text-xs text-black">
                  <thead>
                    <tr className="bg-slate-200 font-bold">
                      <th className="border border-slate-900 px-2 py-1.5 text-center">No</th>
                      <th className="border border-slate-900 px-2 py-1.5 text-center">Tanggal</th>
                      <th className="border border-slate-900 px-2 py-1.5 text-center">Nopol</th>
                      <th className="border border-slate-900 px-2 py-1.5 text-left">Muatan</th>
                      <th className="border border-slate-900 px-2 py-1.5 text-left">Rute</th>
                      <th className="border border-slate-900 px-2 py-1.5 text-right">Kg</th>
                      <th className="border border-slate-900 px-2 py-1.5 text-right">Tarif/Kg</th>
                      <th className="border border-slate-900 px-2 py-1.5 text-right">Jumlah</th>
                      <th className="border border-slate-900 px-2 py-1.5 text-right">UJ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeRecord.items.map((it, idx) => (
                      <tr key={`${it.ritaseId}-${idx}`}>
                        <td className="border border-slate-900 px-2 py-1 text-center">{idx + 1}</td>
                        <td className="border border-slate-900 px-2 py-1 text-center font-mono">
                          {formatTanggalPendek(it.tanggalMuat)}
                        </td>
                        <td className="border border-slate-900 px-2 py-1 text-center font-mono font-semibold">
                          {it.nopol}
                        </td>
                        <td className="border border-slate-900 px-2 py-1">{it.jenisMuatan}</td>
                        <td className="border border-slate-900 px-2 py-1">
                          {it.lokasiMuat} → {it.lokasiBongkar}
                        </td>
                        <td className="border border-slate-900 px-2 py-1 text-right font-mono">
                          {formatRibuan(it.beratBongkarKg)}
                        </td>
                        <td className="border border-slate-900 px-2 py-1 text-right font-mono">
                          {formatRp(it.tarifPerKg)}
                        </td>
                        <td className="border border-slate-900 px-2 py-1 text-right font-mono">
                          {formatRp(it.ongkosBruto)}
                        </td>
                        <td className="border border-slate-900 px-2 py-1 text-right font-mono">
                          {it.uangJalan > 0 ? formatRp(it.uangJalan) : '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="ml-auto max-w-sm space-y-1 text-xs font-mono">
                <div className="flex justify-between">
                  <span>Total Tonase</span>
                  <span>{formatRibuan(activeRecord.totalTonaseKg)} Kg</span>
                </div>
                <div className="flex justify-between">
                  <span>Total Bruto</span>
                  <span>{formatRp(activeRecord.totalBruto)}</span>
                </div>
                {activeRecord.totalGto > 0 && (
                  <div className="flex justify-between">
                    <span>Potongan GTO</span>
                    <span>-{formatRp(activeRecord.totalGto)}</span>
                  </div>
                )}
                {activeRecord.totalClaim > 0 && (
                  <div className="flex justify-between">
                    <span>Potongan Claim Susut</span>
                    <span>-{formatRp(activeRecord.totalClaim)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>DP / Uang Jalan</span>
                  <span>-{formatRp(activeRecord.totalUangJalan)}</span>
                </div>
                <div className="flex justify-between border-t border-slate-900 pt-1.5 text-sm font-bold">
                  <span>
                    {activeRecord.type === 'vendor' ? 'Total Transfer' : 'Total Tagihan'}
                  </span>
                  <span>{formatRp(activeRecord.totalBersih)}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {recordToDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[1px]"
          role="alertdialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 shadow-2xl">
            <h3 className="text-base font-semibold text-stone-900 dark:text-zinc-100">
              Hapus Arsip {recordToDelete.nomorNota}?
            </h3>
            <p className="mt-2 text-sm text-stone-500 dark:text-zinc-400">
              Hanya rekaman arsip nota yang dihapus. Data ritase asli tetap aman.
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="min-h-[40px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-4 py-2 text-sm font-medium text-stone-800 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteArchive(recordToDelete.id);
                  setConfirmDeleteId(null);
                  onNotify(`Arsip ${recordToDelete.nomorNota} dihapus.`);
                }}
                className="min-h-[40px] rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-500"
              >
                Ya, Hapus
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
