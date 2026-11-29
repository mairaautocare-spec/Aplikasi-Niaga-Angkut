import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Download,
  FileImage,
  ImagePlus,
  Loader2,
  PackageCheck,
  Trash2,
  Truck,
  X,
  ZoomIn,
} from 'lucide-react';
import { Ritase, RitasePhoto, SjPhotoCategory } from '../types/transport';
import { formatTanggalPendek } from '../utils/formatters';
import { downloadDataUrl } from '../utils/imageCompress';

interface SjPhotoModalProps {
  ritase: Ritase | null;
  vendorName: string;
  photos: RitasePhoto[];
  loading: boolean;
  onClose: () => void;
  onUploadFiles: (
    ritaseId: string,
    files: File[],
    category: SjPhotoCategory,
    caption?: string
  ) => Promise<void>;
  onDeletePhoto: (ritaseId: string, photoId: string) => Promise<void>;
  onMarkDocLengkap: (ritaseId: string) => void;
  onNotify: (message: string) => void;
}

export function SjPhotoModal({
  ritase,
  vendorName,
  photos,
  loading,
  onClose,
  onUploadFiles,
  onDeletePhoto,
  onMarkDocLengkap,
  onNotify,
}: SjPhotoModalProps) {
  const cameraMuatRef = useRef<HTMLInputElement>(null);
  const galleryMuatRef = useRef<HTMLInputElement>(null);
  const cameraBongkarRef = useRef<HTMLInputElement>(null);
  const galleryBongkarRef = useRef<HTMLInputElement>(null);

  const [caption, setCaption] = useState('');
  const [uploadingCategory, setUploadingCategory] = useState<SjPhotoCategory | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<RitasePhoto | null>(null);

  const { muatPhotos, bongkarPhotos, otherPhotos } = useMemo(() => {
    const muat: RitasePhoto[] = [];
    const bongkar: RitasePhoto[] = [];
    const other: RitasePhoto[] = [];
    for (const p of photos) {
      if (p.category === 'muat') muat.push(p);
      else if (p.category === 'bongkar') bongkar.push(p);
      else other.push(p);
    }
    return { muatPhotos: muat, bongkarPhotos: bongkar, otherPhotos: other };
  }, [photos]);

  if (!ritase) return null;

  const isSjLengkap = ritase.docStatus === 'SJ & Tiket Timbang Lengkap';

  const handleFilePick = async (
    e: React.ChangeEvent<HTMLInputElement>,
    category: SjPhotoCategory
  ) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0) return;

    setUploadingCategory(category);
    try {
      await onUploadFiles(ritase.id, files, category, caption.trim() || undefined);
      setCaption('');
      const label = category === 'muat' ? 'SJ Muat' : 'SJ Bongkar';
      onNotify(`${files.length} foto ${label} berhasil dilampirkan untuk ${ritase.nopol}.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memproses foto Surat Jalan.';
      onNotify(msg);
    } finally {
      setUploadingCategory(null);
    }
  };

  const handleDelete = async (photo: RitasePhoto) => {
    setDeletingId(photo.id);
    try {
      await onDeletePhoto(ritase.id, photo.id);
      if (lightboxPhoto?.id === photo.id) {
        setLightboxPhoto(null);
      }
      onNotify('Foto Surat Jalan dihapus.');
    } catch {
      onNotify('Gagal menghapus foto Surat Jalan.');
    } finally {
      setDeletingId(null);
    }
  };

  const renderPhotoCard = (photo: RitasePhoto, badgeLabel: string, badgeColorClass: string) => (
    <div
      key={photo.id}
      className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950 flex flex-col"
    >
      <button
        type="button"
        onClick={() => setLightboxPhoto(photo)}
        className="group relative h-40 w-full overflow-hidden bg-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
      >
        <img
          src={photo.dataUrl}
          alt={photo.caption || photo.fileName}
          className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
        />
        <span
          className={`absolute left-2 top-2 inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-bold ${badgeColorClass}`}
        >
          {badgeLabel}
        </span>
        <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-md bg-black/75 px-2 py-1 text-[11px] font-semibold text-white">
          <ZoomIn className="h-3.5 w-3.5" />
          Perbesar
        </span>
      </button>

      <div className="flex items-center justify-between gap-2 p-2.5 text-xs">
        <div className="min-w-0">
          <div className="truncate font-semibold text-slate-200">
            {photo.caption || photo.fileName}
          </div>
          <div className="font-mono text-[10px] text-slate-500">
            {formatTanggalPendek(photo.createdAt)}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => downloadDataUrl(photo.dataUrl, photo.fileName)}
            title="Simpan / Download gambar"
            aria-label="Download gambar"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={deletingId === photo.id}
            onClick={() => handleDelete(photo)}
            title="Hapus foto"
            aria-label="Hapus foto"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-800/70 bg-slate-900 text-rose-400 hover:bg-rose-950/60 disabled:opacity-45"
          >
            {deletingId === photo.id ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Trash2 className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
    >
      <input
        ref={cameraMuatRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => handleFilePick(e, 'muat')}
        className="hidden"
        aria-label="Ambil foto SJ Muat dari kamera"
      />
      <input
        ref={galleryMuatRef}
        type="file"
        accept="image/*"
        multiple
        onChange={(e) => handleFilePick(e, 'muat')}
        className="hidden"
        aria-label="Pilih foto SJ Muat dari galeri atau file"
      />
      <input
        ref={cameraBongkarRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => handleFilePick(e, 'bongkar')}
        className="hidden"
        aria-label="Ambil foto SJ Bongkar dari kamera"
      />
      <input
        ref={galleryBongkarRef}
        type="file"
        accept="image/*"
        multiple
        onChange={(e) => handleFilePick(e, 'bongkar')}
        className="hidden"
        aria-label="Pilih foto SJ Bongkar dari galeri atau file"
      />

      <div className="w-full max-w-3xl max-h-[92vh] flex flex-col rounded-xl border border-slate-800 bg-slate-900 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 px-5 py-4">
          <div className="min-w-0">
            <h3 className="flex items-center gap-2 text-base font-bold text-slate-100">
              <Camera className="h-4 w-4 text-blue-400 shrink-0" />
              <span>Foto Surat Jalan Muat &amp; Bongkar (Opsional)</span>
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              <span className="font-mono font-semibold text-blue-400">{ritase.nopol}</span> ·{' '}
              {ritase.namaSopir} · {vendorName} · {formatTanggalPendek(ritase.tanggalMuat)}
            </p>
            <p className="text-[11px] text-slate-500">
              {ritase.jenisMuatan} ({ritase.lokasiMuat} → {ritase.lokasiBongkar})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal foto SJ"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 text-slate-400 hover:bg-slate-800 hover:text-slate-100 shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Optional Caption */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 space-y-2">
            <label htmlFor="sj-photo-caption" className="block text-xs font-semibold text-slate-300">
              Keterangan Tambahan (Opsional)
            </label>
            <input
              id="sj-photo-caption"
              type="text"
              maxLength={180}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Contoh: No. SJ 0123 / Tiket Timbang Pabrik"
              className="w-full min-h-[38px] rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            />
            <p className="text-[11px] text-slate-400">
              Foto bersifat <strong className="text-slate-200">opsional</strong> (bisa diisi SJ Muat saja, SJ Bongkar saja, keduanya, atau dikosongkan). Otomatis dikompres agar ringan &amp; ikut tersimpan di Backup JSON.
            </p>
          </div>

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin text-blue-400" />
              <span>Memuat foto Surat Jalan...</span>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {/* Slot 1: Foto SJ Muat */}
              <div className="rounded-xl border border-blue-900/60 bg-slate-950/60 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Truck className="h-4 w-4 text-blue-400 shrink-0" />
                    <div>
                      <div className="text-xs font-bold text-slate-100">
                        1. Foto SJ Muat
                      </div>
                      <div className="text-[10px] text-slate-400">
                        Opsional · Surat jalan &amp; timbang muat
                      </div>
                    </div>
                  </div>
                  <span className="rounded-md border border-blue-800 bg-blue-950/70 px-2 py-0.5 font-mono text-[11px] font-semibold text-blue-300">
                    {muatPhotos.length} foto
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={uploadingCategory !== null}
                    onClick={() => cameraMuatRef.current?.click()}
                    className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
                  >
                    {uploadingCategory === 'muat' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Camera className="h-3.5 w-3.5" />
                    )}
                    <span>Kamera</span>
                  </button>
                  <button
                    type="button"
                    disabled={uploadingCategory !== null}
                    onClick={() => galleryMuatRef.current?.click()}
                    className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50"
                  >
                    <ImagePlus className="h-3.5 w-3.5 text-blue-400" />
                    <span>Galeri / File</span>
                  </button>
                </div>

                {muatPhotos.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-800 py-6 px-3 text-center">
                    <FileImage className="mx-auto h-7 w-7 text-slate-600" />
                    <p className="mt-1.5 text-xs text-slate-400">Belum ada foto SJ Muat</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3">
                    {muatPhotos.map((p) =>
                      renderPhotoCard(
                        p,
                        'SJ Muat',
                        'border-blue-600/80 bg-blue-950/90 text-blue-200'
                      )
                    )}
                  </div>
                )}
              </div>

              {/* Slot 2: Foto SJ Bongkar */}
              <div className="rounded-xl border border-emerald-900/60 bg-slate-950/60 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <PackageCheck className="h-4 w-4 text-emerald-400 shrink-0" />
                    <div>
                      <div className="text-xs font-bold text-slate-100">
                        2. Foto SJ Bongkar
                      </div>
                      <div className="text-[10px] text-slate-400">
                        Opsional · SJ balik &amp; tiket timbang bongkar
                      </div>
                    </div>
                  </div>
                  <span className="rounded-md border border-emerald-800 bg-emerald-950/70 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-300">
                    {bongkarPhotos.length} foto
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={uploadingCategory !== null}
                    onClick={() => cameraBongkarRef.current?.click()}
                    className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-600 disabled:opacity-50"
                  >
                    {uploadingCategory === 'bongkar' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Camera className="h-3.5 w-3.5" />
                    )}
                    <span>Kamera</span>
                  </button>
                  <button
                    type="button"
                    disabled={uploadingCategory !== null}
                    onClick={() => galleryBongkarRef.current?.click()}
                    className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50"
                  >
                    <ImagePlus className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Galeri / File</span>
                  </button>
                </div>

                {bongkarPhotos.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-800 py-6 px-3 text-center">
                    <FileImage className="mx-auto h-7 w-7 text-slate-600" />
                    <p className="mt-1.5 text-xs text-slate-400">Belum ada foto SJ Bongkar</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3">
                    {bongkarPhotos.map((p) =>
                      renderPhotoCard(
                        p,
                        'SJ Bongkar',
                        'border-emerald-600/80 bg-emerald-950/90 text-emerald-200'
                      )
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {otherPhotos.length > 0 && (
            <div className="space-y-2.5 border-t border-slate-800 pt-4">
              <div className="text-xs font-semibold text-slate-300">
                Foto Surat Jalan Lainnya ({otherPhotos.length} foto)
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {otherPhotos.map((p) =>
                  renderPhotoCard(
                    p,
                    'Foto SJ',
                    'border-slate-600 bg-slate-900/90 text-slate-200'
                  )
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 bg-slate-950/60 px-5 py-3.5">
          <div className="text-xs text-slate-400">
            Status SJ:{' '}
            <strong className={isSjLengkap ? 'text-emerald-400' : 'text-amber-400'}>
              {ritase.docStatus}
            </strong>
          </div>
          <div className="flex items-center gap-2">
            {!isSjLengkap && (
              <button
                type="button"
                onClick={() => {
                  onMarkDocLengkap(ritase.id);
                  onNotify(`Status SJ ${ritase.nopol} ditandai Lengkap.`);
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-emerald-700 bg-emerald-950/80 px-3.5 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-900/70"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Tandai SJ Lengkap
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-[38px] items-center justify-center rounded-lg border border-slate-700 bg-slate-900 px-4 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800"
            >
              Tutup
            </button>
          </div>
        </div>
      </div>

      {/* Lightbox Preview */}
      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-[60] flex flex-col items-center justify-center bg-black/90 p-4"
          onClick={() => setLightboxPhoto(null)}
        >
          <div
            className="mb-3 flex w-full max-w-4xl items-center justify-between gap-3 text-xs text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="truncate font-semibold">
              {lightboxPhoto.category === 'muat'
                ? '[SJ Muat] '
                : lightboxPhoto.category === 'bongkar'
                ? '[SJ Bongkar] '
                : ''}
              {lightboxPhoto.caption || lightboxPhoto.fileName}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => downloadDataUrl(lightboxPhoto.dataUrl, lightboxPhoto.fileName)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </button>
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
              >
                <X className="h-3.5 w-3.5" />
                Tutup
              </button>
            </div>
          </div>
          <img
            src={lightboxPhoto.dataUrl}
            alt={lightboxPhoto.caption || lightboxPhoto.fileName}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[82vh] max-w-full rounded-lg border border-slate-700 object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
