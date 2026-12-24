import React, { useMemo, useState } from 'react';
import { Briefcase, Pencil, Plus, Trash2 } from 'lucide-react';
import { Client, Ritase } from '../types/transport';
import { computeRitaseMetrics, formatRp } from '../utils/formatters';

interface ClientTabProps {
  clients: Client[];
  ritase: Ritase[];
  onAddClient: (payload: Omit<Client, 'id' | 'createdAt'>) => void;
  onUpdateClient: (id: string, payload: Omit<Client, 'id' | 'createdAt'>) => void;
  onDeleteClient: (id: string) => void;
  onNotify: (message: string) => void;
}

export function ClientTab({
  clients,
  ritase,
  onAddClient,
  onUpdateClient,
  onDeleteClient,
  onNotify,
}: ClientTabProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [paymentInfo, setPaymentInfo] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [notes, setNotes] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const clientStats = useMemo(() => {
    const map = new Map<
      string,
      {
        total: number;
        readyUnpaidCount: number;
        readyUnpaidAmount: number;
        heldSjCount: number;
        heldSjAmount: number;
      }
    >();
    for (const r of ritase) {
      if (!r.clientId) continue;
      const m = computeRitaseMetrics(r);
      const curr = map.get(r.clientId) || {
        total: 0,
        readyUnpaidCount: 0,
        readyUnpaidAmount: 0,
        heldSjCount: 0,
        heldSjAmount: 0,
      };
      curr.total += 1;
      if (m.isSelesaiBongkar && r.pusatPaymentStatus === 'Belum Dibayar Pusat') {
        if (r.docStatus === 'SJ & Tiket Timbang Lengkap') {
          curr.readyUnpaidCount += 1;
          curr.readyUnpaidAmount += m.tagihanPusat;
        } else {
          curr.heldSjCount += 1;
          curr.heldSjAmount += m.tagihanPusat;
        }
      }
      map.set(r.clientId, curr);
    }
    return map;
  }, [ritase]);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setPaymentInfo('');
    setContactPerson('');
    setNotes('');
  };

  const handleEdit = (c: Client) => {
    setEditingId(c.id);
    setName(c.name);
    setPaymentInfo(c.paymentInfo || '');
    setContactPerson(c.contactPerson || '');
    setNotes(c.notes || '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      onNotify('Nama perusahaan / klien wajib diisi.');
      return;
    }
    const payload = {
      name: name.trim(),
      paymentInfo: paymentInfo.trim(),
      contactPerson: contactPerson.trim(),
      notes: notes.trim(),
    };
    if (editingId) {
      onUpdateClient(editingId, payload);
      onNotify(`Data klien ${payload.name} berhasil diperbarui.`);
    } else {
      onAddClient(payload);
      onNotify(`Klien baru ${payload.name} berhasil ditambahkan.`);
    }
    resetForm();
  };

  const clientToDelete = confirmDeleteId
    ? clients.find((c) => c.id === confirmDeleteId) || null
    : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-stone-900 dark:text-zinc-100 sm:text-2xl">
          Master Data Klien
        </h1>
        <p className="mt-1 text-sm text-stone-500 dark:text-zinc-400">
          Kelola daftar perusahaan pemberi muatan beserta rekening tujuan transfer agar Tagihan Klien otomatis terpisah per perusahaan.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4 lg:col-span-5 self-start"
        >
          <h2 className="text-sm font-semibold text-stone-900 dark:text-zinc-100 border-b border-stone-200 dark:border-zinc-800 pb-2.5">
            {editingId ? 'Edit Data Klien' : 'Tambah Klien Baru'}
          </h2>

          <div>
            <label htmlFor="client-name" className="block text-xs font-semibold text-stone-700 dark:text-zinc-300">
              Nama Perusahaan / Klien <span className="text-rose-700 dark:text-rose-400">*</span>
            </label>
            <input
              id="client-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: PT Charoen Pokphand Indonesia"
              className="mt-1.5 w-full min-h-[40px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 text-sm text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500"
            />
          </div>

          <div>
            <label htmlFor="client-payinfo" className="block text-xs font-semibold text-stone-700 dark:text-zinc-300">
              Rekening Tujuan Transfer (Punya Kita)
            </label>
            <input
              id="client-payinfo"
              type="text"
              value={paymentInfo}
              onChange={(e) => setPaymentInfo(e.target.value)}
              placeholder="Contoh: BCA 1234567890 a/n ..."
              className="mt-1.5 w-full min-h-[40px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 font-mono text-sm text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500"
            />
            <p className="mt-1 text-[11px] text-stone-500 dark:text-zinc-400">
              Akan tampil di PDF/Cetak Tagihan Klien saat klien ini dipilih.
            </p>
          </div>

          <div>
            <label htmlFor="client-pic" className="block text-xs font-semibold text-stone-700 dark:text-zinc-300">
              UP / Kontak Bagian Keuangan
            </label>
            <input
              id="client-pic"
              type="text"
              value={contactPerson}
              onChange={(e) => setContactPerson(e.target.value)}
              placeholder="Contoh: Bu Ani (0812xxxx)"
              className="mt-1.5 w-full min-h-[40px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 text-sm text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500"
            />
          </div>

          <div>
            <label htmlFor="client-notes" className="block text-xs font-semibold text-stone-700 dark:text-zinc-300">
              Catatan
            </label>
            <textarea
              id="client-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Alamat pengiriman tagihan, TOP, atau catatan lain..."
              className="mt-1.5 w-full rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-2 text-sm text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500"
            />
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="submit"
              className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-lg bg-teal-800 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-900"
            >
              <Plus className="h-4 w-4" />
              {editingId ? 'Simpan Perubahan' : 'Tambah Klien'}
            </button>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="min-h-[40px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-4 py-2 text-sm font-medium text-stone-700 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800"
              >
                Batal
              </button>
            )}
          </div>
        </form>

        <div className="overflow-hidden rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 lg:col-span-7">
          <div className="border-b border-stone-200 dark:border-zinc-800 px-5 py-3.5 text-sm font-semibold text-stone-900 dark:text-zinc-100">
            Daftar Klien ({clients.length})
          </div>

          {clients.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
              <Briefcase className="h-9 w-9 text-slate-600" />
              <p className="mt-3 text-sm font-medium text-stone-700 dark:text-zinc-300">Belum ada data klien</p>
              <p className="mt-1 max-w-sm text-xs text-stone-500 dark:text-zinc-400">
                Tambahkan perusahaan pemberi muatan jika Anda melayani lebih dari satu klien.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-stone-200 dark:divide-zinc-800">
              {clients.map((c) => {
                const stat = clientStats.get(c.id) || {
                  total: 0,
                  readyUnpaidCount: 0,
                  readyUnpaidAmount: 0,
                  heldSjCount: 0,
                  heldSjAmount: 0,
                };
                return (
                  <div key={c.id} className="p-5 hover:bg-stone-50 dark:hover:bg-zinc-800/60">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 space-y-1">
                        <h3 className="text-base font-semibold text-stone-900 dark:text-zinc-100">{c.name}</h3>
                        {c.paymentInfo && (
                          <p className="font-mono text-xs text-stone-700 dark:text-zinc-300 break-words">
                            Rek: {c.paymentInfo}
                          </p>
                        )}
                        {(c.contactPerson || c.notes) && (
                          <div className="text-xs text-stone-500 dark:text-zinc-400">
                            {c.contactPerson && <span>UP: {c.contactPerson}</span>}
                            {c.contactPerson && c.notes && <span> · </span>}
                            {c.notes && <span>{c.notes}</span>}
                          </div>
                        )}
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1.5 text-xs tabular-nums">
                          <span className="text-stone-500 dark:text-zinc-400">
                            Ritase: <strong className="text-stone-900 dark:text-zinc-100">{stat.total}</strong>
                          </span>
                          <span className="text-stone-500 dark:text-zinc-400">
                            Siap Tagih:{' '}
                            <strong
                              className={
                                stat.readyUnpaidCount > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-stone-700 dark:text-zinc-300'
                              }
                            >
                              {stat.readyUnpaidCount} ({formatRp(stat.readyUnpaidAmount)})
                            </strong>
                          </span>
                          {stat.heldSjCount > 0 && (
                            <span className="text-amber-800 dark:text-amber-300">
                              Tertahan SJ: <strong>{stat.heldSjCount}</strong> (
                              {formatRp(stat.heldSjAmount)})
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleEdit(c)}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950/80 px-3 py-1.5 text-xs font-medium text-stone-800 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(c.id)}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-rose-200 dark:border-rose-800/70 bg-stone-50 dark:bg-zinc-950/80 px-3 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Hapus
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {clientToDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[1px]"
          role="alertdialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 shadow-2xl">
            <h3 className="text-base font-semibold text-stone-900 dark:text-zinc-100">
              Hapus Klien {clientToDelete.name}?
            </h3>
            <p className="mt-2 text-sm text-stone-500 dark:text-zinc-400">
              Data ritase lama tidak ikut terhapus, namun tidak lagi terhubung ke klien ini.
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
                  onDeleteClient(clientToDelete.id);
                  setConfirmDeleteId(null);
                  onNotify(`Klien ${clientToDelete.name} berhasil dihapus.`);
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
