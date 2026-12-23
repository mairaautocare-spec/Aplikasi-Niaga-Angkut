import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { jsPDF } from 'jspdf';
import autoTable, { type RowInput } from 'jspdf-autotable';
import { Ritase, Vendor } from '../types/transport';
import {
  computeRitaseMetrics,
  formatRibuan,
  formatRp,
  formatTanggalPendek,
  formatUangJalanCell,
  getTodayIso,
} from './formatters';

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function savePdfDocument(doc: jsPDF, fileName: string): Promise<{
  fileName: string;
  savedDocumentsPath?: string;
  sharedOnNative?: boolean;
}> {
  if (Capacitor.isNativePlatform()) {
    const buffer = doc.output('arraybuffer');
    const base64 = arrayBufferToBase64(buffer);
    let savedDocumentsPath: string | undefined;

    try {
      await Filesystem.writeFile({
        path: `SmartTransportir/${fileName}`,
        data: base64,
        directory: Directory.Documents,
        recursive: true,
      });
      savedDocumentsPath = `Documents/SmartTransportir/${fileName}`;
    } catch {
      // Ignore Documents folder error on scoped storage; share sheet handles saving
    }

    try {
      const cacheRes = await Filesystem.writeFile({
        path: fileName,
        data: base64,
        directory: Directory.Cache,
      });
      const uri =
        cacheRes.uri ||
        (await Filesystem.getUri({ directory: Directory.Cache, path: fileName })).uri;
      await Share.share({
        title: fileName,
        files: [uri],
        dialogTitle: 'Simpan / Bagikan / Cetak PDF',
      });
      return { fileName, savedDocumentsPath, sharedOnNative: true };
    } catch {
      return { fileName, savedDocumentsPath, sharedOnNative: false };
    }
  }

  doc.save(fileName);
  return { fileName };
}

function formatKgDesimal(val: number): string {
  return val.toLocaleString('id-ID', {
    minimumFractionDigits: val % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

function formatPersenLabel(val: number): string {
  return String(Number(val.toFixed(2))).replace('.', ',');
}

export interface NotaClaimPdfItem {
  r: Ritase;
  beratMuatKg: number;
  beratBongkarKg: number;
  susutAktualKg: number;
  susutPersen: number;
  toleransiPersen: number;
  toleransiKg: number;
  susutKenaClaimKg: number;
  hargaClaimPerKg: number;
  claimSusutRp: number;
}

export interface ExportNotaVendorPdfParams {
  vendorName: string;
  paymentInfo: string;
  periodeLabel: string;
  statusLabel: string;
  isAllVendors: boolean;
  vendorMap: Map<string, Vendor>;
  items: Ritase[];
  claimItems: NotaClaimPdfItem[];
  totalTonase: number;
  totalJumlahOngkos: number;
  totalUangJalan: number;
  gtoVal: number;
  gtoItems: { nopol: string; tanggalMuat: string; biayaKartuGto: number }[];
  adaClaim: boolean;
  claimCount: number;
  totalClaimSusutRp: number;
  kekuranganPembayaran: number;
}

export async function exportNotaVendorPdf(params: ExportNotaVendorPdfParams): Promise<{
  fileName: string;
  savedDocumentsPath?: string;
  sharedOnNative?: boolean;
}> {
  const {
    vendorName,
    paymentInfo,
    periodeLabel,
    statusLabel,
    isAllVendors,
    vendorMap,
    items,
    claimItems,
    totalTonase,
    totalJumlahOngkos,
    totalUangJalan,
    gtoVal,
    gtoItems,
    adaClaim,
    claimCount,
    totalClaimSusutRp,
    kekuranganPembayaran,
  } = params;

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 12;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text('RINCIAN ONGKOS PEMBAYARAN', pageWidth / 2, 15, { align: 'center' });

  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text('Vendor', margin, 24);
  doc.text(':', margin + 24, 24);
  doc.setFont('helvetica', 'normal');
  doc.text(vendorName || '-', margin + 28, 24);

  doc.setFont('helvetica', 'bold');
  doc.text('Pembayaran', margin, 29);
  doc.text(':', margin + 24, 29);
  doc.setFont('helvetica', 'normal');
  const payLines = doc.splitTextToSize(paymentInfo || '-', 135) as string[];
  doc.text(payLines, margin + 28, 29);

  doc.setFont('helvetica', 'bold');
  doc.text('Periode', pageWidth - 78, 24);
  doc.text(':', pageWidth - 58, 24);
  doc.setFont('helvetica', 'normal');
  doc.text(periodeLabel, pageWidth - 54, 24);

  doc.setFont('helvetica', 'bold');
  doc.text('Status Data', pageWidth - 78, 29);
  doc.text(':', pageWidth - 58, 29);
  doc.setFont('helvetica', 'normal');
  doc.text(statusLabel, pageWidth - 54, 29);

  const infoBottomY = Math.max(34, 29 + (payLines.length - 1) * 4 + 5);

  const headRow: string[] = ['No', 'Tanggal'];
  if (isAllVendors) headRow.push('Vendor');
  headRow.push(
    'Nopol',
    'Sopir',
    'Jenis Muatan',
    'Muat',
    'Bongkar',
    'Tonase (Kg)',
    'OA/Kg (Rp)',
    'Jumlah Ongkos (Rp)',
    'Uang Jalan (Rp)'
  );

  const labelColSpan = isAllVendors ? 8 : 7;

  const bodyRows: RowInput[] = items.map((r, idx) => {
    const m = computeRitaseMetrics(r);
    const row: (string | number)[] = [idx + 1, formatTanggalPendek(r.tanggalMuat)];
    if (isAllVendors) {
      row.push(vendorMap.get(r.vendorId)?.name || '-');
    }
    row.push(
      r.nopol,
      r.namaSopir,
      r.jenisMuatan,
      r.lokasiMuat,
      r.lokasiBongkar,
      formatRibuan(r.beratBongkarKg),
      formatRp(r.hargaJualVendorPerKg),
      formatRp(m.jumlahOngkosVendor),
      formatUangJalanCell(m.uangJalanVendor)
    );
    return row;
  });

  // Total Ongkos Angkutan
  bodyRows.push([
    {
      content: 'Total Ongkos Angkutan',
      colSpan: labelColSpan,
      styles: { halign: 'right', fontStyle: 'bold' },
    },
    {
      content: formatRibuan(totalTonase),
      styles: { halign: 'right', fontStyle: 'bold' },
    },
    { content: '', styles: { fontStyle: 'bold' } },
    {
      content: formatRp(totalJumlahOngkos),
      styles: { halign: 'right', fontStyle: 'bold' },
    },
    {
      content: formatUangJalanCell(totalUangJalan),
      styles: { halign: 'right', fontStyle: 'bold' },
    },
  ]);

  if (gtoVal > 0) {
    const gtoDetail = gtoItems
      .map((g) =>
        gtoItems.length > 1
          ? `${g.nopol} (${formatTanggalPendek(g.tanggalMuat)}: ${formatRp(g.biayaKartuGto)})`
          : `${g.nopol} · ${formatTanggalPendek(g.tanggalMuat)}`
      )
      .join(' | ');
    bodyRows.push([
      {
        content: `Biaya Kartu GTO (${gtoDetail})`,
        colSpan: labelColSpan,
        styles: { halign: 'right', fontStyle: 'bold' },
      },
      '',
      '',
      {
        content: formatRp(gtoVal),
        styles: { halign: 'right', fontStyle: 'bold' },
      },
      '',
    ]);
  }

  if (adaClaim) {
    const claimLabel =
      claimCount === 1 && claimItems[0]
        ? `Claim Susut Timbangan (${claimItems[0].r.nopol} · ${formatKgDesimal(
            claimItems[0].susutKenaClaimKg
          )} Kg × ${formatRp(claimItems[0].hargaClaimPerKg)})`
        : `Total Claim Susut Timbangan (${claimCount} Ritase Melebihi Toleransi)`;
    bodyRows.push([
      {
        content: claimLabel,
        colSpan: labelColSpan,
        styles: { halign: 'right', fontStyle: 'bold' },
      },
      '',
      '',
      {
        content: formatRp(totalClaimSusutRp),
        styles: { halign: 'right', fontStyle: 'bold' },
      },
      '',
    ]);
  }

  bodyRows.push([
    {
      content: 'DP / Uang Jalan',
      colSpan: labelColSpan,
      styles: { halign: 'right', fontStyle: 'bold' },
    },
    '',
    '',
    {
      content: formatRp(totalUangJalan),
      styles: { halign: 'right', fontStyle: 'bold' },
    },
    '',
  ]);

  bodyRows.push([
    {
      content: 'Kekurangan Pembayaran',
      colSpan: labelColSpan,
      styles: { halign: 'right', fontStyle: 'bold', fillColor: [226, 232, 240] },
    },
    { content: '', styles: { fillColor: [226, 232, 240] } },
    { content: '', styles: { fillColor: [226, 232, 240] } },
    {
      content: formatRp(kekuranganPembayaran),
      styles: { halign: 'right', fontStyle: 'bold', fillColor: [226, 232, 240] },
    },
    { content: '', styles: { fillColor: [226, 232, 240] } },
  ]);

  const colOffset = isAllVendors ? 1 : 0;
  autoTable(doc, {
    startY: infoBottomY,
    margin: { left: margin, right: margin },
    head: [headRow],
    body: bodyRows,
    theme: 'grid',
    styles: {
      fontSize: 7.5,
      cellPadding: 1.8,
      textColor: [15, 23, 42],
      lineColor: [30, 41, 59],
      lineWidth: 0.2,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [226, 232, 240],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      halign: 'center',
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 9 },
      1: { halign: 'center', cellWidth: 20 },
      [2 + colOffset]: { halign: 'center', fontStyle: 'bold', cellWidth: 22 },
      [7 + colOffset]: { halign: 'right' },
      [8 + colOffset]: { halign: 'right' },
      [9 + colOffset]: { halign: 'right' },
      [10 + colOffset]: { halign: 'right' },
    },
  });

  if (adaClaim && claimItems.length > 0) {
    const lastY =
      (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ??
      infoBottomY + 20;
    let nextY = lastY + 8;
    if (nextY > doc.internal.pageSize.getHeight() - 35) {
      doc.addPage();
      nextY = 16;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(
      'RINCIAN MUATAN & PERHITUNGAN CLAIM SUSUT (KHUSUS RITASE MELEBIHI TOLERANSI)',
      margin,
      nextY
    );

    const claimBody: RowInput[] = claimItems.map((item, idx) => [
      idx + 1,
      formatTanggalPendek(item.r.tanggalMuat),
      item.r.nopol,
      item.r.jenisMuatan,
      formatRibuan(item.beratMuatKg),
      formatRibuan(item.beratBongkarKg),
      `${formatRibuan(item.susutAktualKg)} Kg (${item.susutPersen.toFixed(2)}%)`,
      `${formatKgDesimal(item.toleransiKg)} Kg (${formatPersenLabel(item.toleransiPersen)}%)`,
      `${formatKgDesimal(item.susutKenaClaimKg)} Kg`,
      `${formatKgDesimal(item.susutKenaClaimKg)} × ${formatRp(item.hargaClaimPerKg)} = ${formatRp(
        item.claimSusutRp
      )}`,
    ]);

    claimBody.push([
      {
        content: 'Total Claim Susut Timbangan',
        colSpan: 9,
        styles: { halign: 'right', fontStyle: 'bold', fillColor: [241, 245, 249] },
      },
      {
        content: formatRp(totalClaimSusutRp),
        styles: { halign: 'right', fontStyle: 'bold', fillColor: [241, 245, 249] },
      },
    ]);

    autoTable(doc, {
      startY: nextY + 3,
      margin: { left: margin, right: margin },
      head: [
        [
          'No',
          'Tanggal Muat',
          'Nopol',
          'Jenis Muatan',
          'Muat Awal (Kg)',
          'Bongkar (Kg)',
          'Susut (Kg / %)',
          'Batas Toleransi',
          'Kena Claim (Kg)',
          'Perhitungan Claim (Rp)',
        ],
      ],
      body: claimBody,
      theme: 'grid',
      styles: {
        fontSize: 7.2,
        cellPadding: 1.6,
        textColor: [15, 23, 42],
        lineColor: [30, 41, 59],
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: [226, 232, 240],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
        halign: 'center',
      },
      columnStyles: {
        0: { halign: 'center', cellWidth: 9 },
        1: { halign: 'center' },
        2: { halign: 'center', fontStyle: 'bold' },
        4: { halign: 'right' },
        5: { halign: 'right' },
        6: { halign: 'right' },
        7: { halign: 'right' },
        8: { halign: 'right', fontStyle: 'bold' },
        9: { halign: 'right' },
      },
    });
  }

  const cleanVendorSlug = (vendorName || 'Semua')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  const fileName = `Nota-Vendor-${cleanVendorSlug || 'Semua'}-${getTodayIso()}.pdf`;

  return savePdfDocument(doc, fileName);
}

export interface ExportTagihanKlienPdfParams {
  clientName: string;
  companyName: string;
  paymentInfo?: string;
  armadaLabel?: string;
  periodeLabel: string;
  showVendorColumn: boolean;
  vendorMap: Map<string, Vendor>;
  items: Ritase[];
  totalTonase: number;
  totalTagihanBrutoPusat: number;
  totalPotonganUjPusat: number;
  totalTagihanPusat: number;
}

export async function exportTagihanKlienPdf(params: ExportTagihanKlienPdfParams): Promise<{
  fileName: string;
  savedDocumentsPath?: string;
  sharedOnNative?: boolean;
}> {
  const {
    clientName,
    companyName,
    paymentInfo,
    armadaLabel,
    periodeLabel,
    showVendorColumn,
    vendorMap,
    items,
    totalTonase,
    totalTagihanBrutoPusat,
    totalPotonganUjPusat,
    totalTagihanPusat,
  } = params;

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 12;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text('RINCIAN TAGIHAN ANGKUTAN', pageWidth / 2, 15, { align: 'center' });

  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text('Kepada Yth.', margin, 24);
  doc.text(':', margin + 25, 24);
  doc.text(clientName.trim() || 'Pimpinan / Bagian Keuangan', margin + 29, 24);

  doc.text('Dari', margin, 29);
  doc.text(':', margin + 25, 29);
  doc.setFont('helvetica', 'normal');
  doc.text(companyName.trim() || 'Smart Transportir', margin + 29, 29);

  let leftBottom = 34;
  if (showVendorColumn && armadaLabel) {
    doc.setFont('helvetica', 'bold');
    doc.text('Armada', margin, 34);
    doc.text(':', margin + 25, 34);
    doc.setFont('helvetica', 'normal');
    doc.text(armadaLabel, margin + 29, 34);
    leftBottom = 39;
  }

  doc.setFont('helvetica', 'bold');
  doc.text('Periode', pageWidth - 82, 24);
  doc.text(':', pageWidth - 56, 24);
  doc.setFont('helvetica', 'normal');
  doc.text(periodeLabel, pageWidth - 52, 24);

  doc.setFont('helvetica', 'bold');
  doc.text('Tanggal Cetak', pageWidth - 82, 29);
  doc.text(':', pageWidth - 56, 29);
  doc.setFont('helvetica', 'normal');
  doc.text(formatTanggalPendek(getTodayIso()), pageWidth - 52, 29);

  const hasUjPotongan = totalPotonganUjPusat > 0;
  const headRow: string[] = ['No', 'Tanggal'];
  if (showVendorColumn) headRow.push('Armada / Vendor');
  headRow.push(
    'Nopol',
    'Sopir',
    'Jenis Muatan',
    'Muat',
    'Bongkar',
    'Tonase (Kg)',
    'Harga/Kg'
  );
  if (hasUjPotongan) {
    headRow.push('Jumlah Tagihan', 'Pot. Uang Jalan', 'Sisa Tagihan');
  } else {
    headRow.push('Total Tagihan');
  }

  const bodyRows: RowInput[] = items.map((r, idx) => {
    const m = computeRitaseMetrics(r);
    const row: (string | number)[] = [idx + 1, formatTanggalPendek(r.tanggalMuat)];
    if (showVendorColumn) {
      row.push(vendorMap.get(r.vendorId)?.name || '-');
    }
    row.push(
      r.nopol,
      r.namaSopir,
      r.jenisMuatan,
      r.lokasiMuat,
      r.lokasiBongkar,
      formatRibuan(r.beratBongkarKg),
      formatRp(r.hargaPusatPerKg)
    );
    if (hasUjPotongan) {
      row.push(
        formatRp(m.tagihanBrutoPusat),
        m.uangJalanPusat > 0 ? formatRp(m.uangJalanPusat) : '-',
        formatRp(m.tagihanPusat)
      );
    } else {
      row.push(formatRp(m.tagihanPusat));
    }
    return row;
  });

  const labelColSpan = 7 + (showVendorColumn ? 1 : 0);
  const totalRow: RowInput = [
    {
      content: hasUjPotongan ? 'Total Sisa Tagihan Angkutan' : 'Total Tagihan Angkutan',
      colSpan: labelColSpan,
      styles: { halign: 'right', fontStyle: 'bold', fillColor: [226, 232, 240] },
    },
    {
      content: formatRibuan(totalTonase),
      styles: { halign: 'right', fontStyle: 'bold', fillColor: [226, 232, 240] },
    },
    { content: '', styles: { fillColor: [226, 232, 240] } },
  ];

  if (hasUjPotongan) {
    totalRow.push(
      {
        content: formatRp(totalTagihanBrutoPusat),
        styles: { halign: 'right', fontStyle: 'bold', fillColor: [226, 232, 240] },
      },
      {
        content: formatRp(totalPotonganUjPusat),
        styles: { halign: 'right', fontStyle: 'bold', fillColor: [226, 232, 240] },
      },
      {
        content: formatRp(totalTagihanPusat),
        styles: { halign: 'right', fontStyle: 'bold', fillColor: [226, 232, 240] },
      }
    );
  } else {
    totalRow.push({
      content: formatRp(totalTagihanPusat),
      styles: { halign: 'right', fontStyle: 'bold', fillColor: [226, 232, 240] },
    });
  }
  bodyRows.push(totalRow);

  const colOffset = showVendorColumn ? 1 : 0;
  const columnStyles: Record<number, { halign?: 'left' | 'center' | 'right'; cellWidth?: number; fontStyle?: 'normal' | 'bold' }> = {
    0: { halign: 'center', cellWidth: 9 },
    1: { halign: 'center', cellWidth: 20 },
    [2 + colOffset]: { halign: 'center', fontStyle: 'bold', cellWidth: 22 },
    [7 + colOffset]: { halign: 'right' },
    [8 + colOffset]: { halign: 'right' },
    [9 + colOffset]: { halign: 'right', fontStyle: hasUjPotongan ? 'normal' : 'bold' },
  };
  if (hasUjPotongan) {
    columnStyles[10 + colOffset] = { halign: 'right' };
    columnStyles[11 + colOffset] = { halign: 'right', fontStyle: 'bold' };
  }

  autoTable(doc, {
    startY: leftBottom + 2,
    margin: { left: margin, right: margin },
    head: [headRow],
    body: bodyRows,
    theme: 'grid',
    styles: {
      fontSize: 7.5,
      cellPadding: 1.8,
      textColor: [15, 23, 42],
      lineColor: [30, 41, 59],
      lineWidth: 0.2,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [226, 232, 240],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      halign: 'center',
    },
    columnStyles,
  });

  if (paymentInfo && paymentInfo.trim()) {
    const afterTableY =
      ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ||
        leftBottom + 20) + 8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('Pembayaran dapat ditransfer ke rekening berikut:', margin, afterTableY);
    doc.setFont('helvetica', 'normal');
    doc.text(paymentInfo.trim(), margin, afterTableY + 4.5);
  }

  const fileName = `Tagihan-Angkutan-${getTodayIso()}.pdf`;
  return savePdfDocument(doc, fileName);
}
