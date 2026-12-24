export type MainMenuId =
  | 'dashboard'
  | 'profit-cair'
  | 'tambah-ritase'
  | 'daftar-ritase'
  | 'ritase-selesai'
  | 'nota'
  | 'arsip-nota'
  | 'vendor'
  | 'klien';

export type DashboardSubMenu = 'ringkasan' | 'analitik' | 'per-vendor' | 'tagihan-pusat';

export interface DaftarRitaseFilters {
  searchQuery: string;
  vendorFilter: string;
  timbanganFilter: 'all' | 'pending' | 'done';
  sjFilter: 'all' | 'belum' | 'lengkap';
  statusFilter: 'all' | 'unpaid' | 'paid';
  pusatFilter: 'all' | 'unpaid' | 'paid';
}

export interface NotaVendorFilters {
  vendorId: string;
  dateFrom: string;
  dateTo: string;
  statusFilter: 'unpaid' | 'paid' | 'all';
  excludedByVendor: Record<string, string[]>;
}

export interface DashboardFilters {
  selectedMonth: string;
  selectedVendorId: string;
  pusatVendorFilter: string;
  pusatClientFilter: string;
  pusatPayFilter: 'unpaid' | 'paid' | 'all';
  pusatDateFrom: string;
  pusatDateTo: string;
  excludedPusatByKey: Record<string, string[]>;
}

export interface AnalitikFilters {
  granularity: 'weekly' | 'monthly' | 'yearly';
  sortMetric:
    | 'time-asc'
    | 'time-desc'
    | 'profit-desc'
    | 'ritase-desc'
    | 'tonase-desc'
    | 'claim-desc';
  vendorFilter: string;
  commodityFilter: string;
  statusScope: 'all' | 'selesai';
  dateFrom: string;
  dateTo: string;
}

export interface ProfitCairFilters {
  selectedMonth: string;
  vendorFilter: string;
  dateFrom: string;
  dateTo: string;
}

export type DocStatus = 'SJ & Tiket Timbang Belum Balik' | 'SJ & Tiket Timbang Lengkap';

export type VendorPaymentStatus = 'Belum Lunas' | 'Lunas';

export type PusatPaymentStatus = 'Belum Dibayar Pusat' | 'Sudah Dibayar Pusat';

export type SumberUangJalan = 'Broker' | 'Pusat';

export type UjPusatMode = 'Transfer ke Vendor' | 'Di Hold Broker';

export type TimbanganStatus = 'Menunggu Muat' | 'Dalam Perjalanan' | 'Selesai Bongkar';

export interface Vendor {
  id: string;
  name: string;
  paymentInfo: string;
  contactPerson?: string;
  notes?: string;
  createdAt: string;
}

export interface Client {
  id: string;
  name: string;
  paymentInfo?: string;
  contactPerson?: string;
  notes?: string;
  createdAt: string;
}

export type NotaArchiveType = 'vendor' | 'klien';

export interface NotaArchiveItem {
  ritaseId: string;
  tanggalMuat: string;
  nopol: string;
  namaSopir: string;
  vendorName?: string;
  jenisMuatan: string;
  lokasiMuat: string;
  lokasiBongkar: string;
  beratBongkarKg: number;
  tarifPerKg: number;
  ongkosBruto: number;
  uangJalan: number;
  biayaKartuGto?: number;
  claimSusutRp?: number;
}

export interface NotaArchiveRecord {
  id: string;
  nomorNota: string;
  type: NotaArchiveType;
  partyId: string;
  partyName: string;
  partyPaymentInfo: string;
  periodeLabel: string;
  statusLabel: string;
  createdAt: string;
  totalRitase: number;
  totalTonaseKg: number;
  totalBruto: number;
  totalUangJalan: number;
  totalGto: number;
  totalClaim: number;
  totalBersih: number;
  items: NotaArchiveItem[];
}

export type SjPhotoCategory = 'muat' | 'bongkar';

export interface Ritase {
  id: string;
  tanggalMuat: string; // YYYY-MM-DD
  vendorId: string;
  clientId?: string;
  nopol: string;
  namaSopir: string;
  jenisMuatan: string;
  lokasiMuat: string;
  lokasiBongkar: string;
  beratMuatKg: number; // 0 jika belum timbang muat
  beratBongkarKg: number; // 0 jika belum timbang bongkar
  hargaPusatPerKg: number; // Harga dari Klien/Pusat (lebih tinggi)
  hargaJualVendorPerKg: number; // Harga jual ke vendor / OA vendor (lebih murah)
  uangJalan: number; // Uang Jalan / DP awal (Rp)
  sumberUangJalan?: SumberUangJalan; // 'Broker' (default) atau 'Pusat'
  ujPusatMode?: UjPusatMode; // Jika UJ dari Pusat: 'Transfer ke Vendor' (default) atau 'Di Hold Broker'
  uangJalanHoldBroker?: number; // Nominal UJ dari Pusat yang ditahan Broker (Rp, 0..uangJalan)
  biayaKartuGto?: number; // Potongan registrasi / isi kartu GTO yang ditagihkan ke vendor (Rp)
  toleransiSusutPersen?: number; // Batas toleransi susut pabrik (%) - default 0.3
  hargaClaimSusutPerKg?: number; // Harga barang per Kg untuk claim susut bila melebihi toleransi (Rp)
  sjPhotoCount?: number; // Jumlah total foto Surat Jalan terlampir
  sjMuatPhotoCount?: number; // Jumlah foto SJ Muat terlampir
  sjBongkarPhotoCount?: number; // Jumlah foto SJ Bongkar terlampir
  docStatus: DocStatus;
  vendorPaymentStatus: VendorPaymentStatus;
  pusatPaymentStatus: PusatPaymentStatus;
  paidAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RitasePhoto {
  id: string;
  ritaseId: string;
  category?: SjPhotoCategory; // 'muat' | 'bongkar' (opsional)
  dataUrl: string;
  fileName: string;
  caption?: string;
  createdAt: string;
}

export type ThemeMode = 'light' | 'dark';

export type ThemeAccentId =
  | 'teal'
  | 'navy'
  | 'charcoal'
  | 'burgundy'
  | 'indigo'
  | 'bronze'
  | 'sage'
  | 'sapphire'
  | 'plum'
  | 'terracotta'
  | 'rose'
  | 'steel';

export type ThemeBgCategory = 'solid' | 'gradient' | 'pattern';

export type ThemeBgId =
  // Solid Light (4)
  | 'alabaster'
  | 'paper'
  | 'sand'
  | 'mist'
  // Solid Dark (4)
  | 'obsidian'
  | 'carbon'
  | 'espresso'
  | 'pine'
  // Gradient Light (4)
  | 'dawn-teal'
  | 'morning-sky'
  | 'warm-champagne'
  | 'pearl-lavender'
  // Gradient Dark (4)
  | 'aurora-emerald'
  | 'midnight-graphite'
  | 'velvet-burgundy'
  | 'nebula-indigo'
  // Pattern Light (4)
  | 'dots'
  | 'grid'
  | 'diagonal'
  | 'topo'
  // Pattern Dark (4)
  | 'dots-dark'
  | 'grid-dark'
  | 'diagonal-dark'
  | 'topo-dark';

export interface AppSettings {
  companyName?: string;
  defaultClientName?: string;
  defaultClientPaymentInfo?: string;
  preferredPrinter?: string;
  lastBackupAt?: string;
  lastDataChangedAt?: string;
  themeMode?: ThemeMode;
  themeAccent?: ThemeAccentId;
  themeBg?: ThemeBgId;
}

export interface NotaAdjustment {
  biayaKartuGto?: string;
  tarifClaimPerKg?: string;
  tarifClaimPerRitase?: Record<string, string>;
}

export interface BrokerDatabase {
  vendors: Vendor[];
  clients?: Client[];
  ritase: Ritase[];
  notaAdjustments?: Record<string, NotaAdjustment>;
  notaArchives?: NotaArchiveRecord[];
}

export interface RitaseMetrics {
  timbanganStatus: TimbanganStatus;
  isSelesaiBongkar: boolean;
  sumberUangJalan: SumberUangJalan;
  ujPusatMode: UjPusatMode;
  biayaKartuGto: number;
  toleransiSusutPersen: number;
  susutKg: number;
  susutPersen: number;
  jumlahOngkosVendor: number; // Berat Bongkar x Harga Jual ke Vendor (0 jika belum bongkar)
  tagihanBrutoPusat: number; // Berat Bongkar x Harga Pusat (0 jika belum bongkar)
  tagihanPusat: number; // Sisa tagihan (Bruto - UJ Pusat jika sumberUangJalan === 'Pusat')
  uangJalan: number;
  uangJalanBroker: number;
  uangJalanPusat: number;
  uangJalanVendor: number; // UJ yang benar-benar memotong tagihan/nota Vendor (0 jika UJ Pusat Di Hold Broker)
  uangJalanHoldBroker: number; // UJ dari Pusat yang ditahan Broker (tidak memotong Vendor)
  keuntungan: number; // Tagihan Bruto Pusat - Ongkos Vendor (0 jika belum bongkar)
  sisaKewajibanVendor: number; // Ongkos Vendor - Uang Jalan Vendor - Biaya GTO (0 jika Lunas atau belum bongkar)
}
