export interface DesktopPrinter {
  name: string;
  displayName: string;
  isDefault?: boolean;
  status?: number;
}

export interface PrintPageOptions {
  deviceName?: string;
  silent?: boolean;
  onNotify?: (message: string) => void;
}

export interface NiagaDesktopBridge {
  isElectron?: boolean;
  getPrinters?: () => Promise<DesktopPrinter[]>;
  printPage?: (options?: {
    deviceName?: string;
    silent?: boolean;
  }) => Promise<{ success: boolean; reason?: string }>;
  savePdf?: (defaultFileName: string) => Promise<{ canceled: boolean; filePath?: string }>;
  saveFile?: (payload: {
    defaultFileName: string;
    content: string;
    filterName?: string;
    extensions?: string[];
  }) => Promise<{ canceled: boolean; filePath?: string }>;
}

function getDesktopBridge(): NiagaDesktopBridge | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { niagaDesktop?: NiagaDesktopBridge }).niagaDesktop;
}

export function isElectronDesktop(): boolean {
  const bridge = getDesktopBridge();
  if (bridge?.isElectron) return true;
  return typeof navigator !== 'undefined' && /Electron/i.test(navigator.userAgent);
}

export async function getDesktopPrinters(): Promise<DesktopPrinter[]> {
  const bridge = getDesktopBridge();
  if (!bridge?.getPrinters) return [];
  try {
    const list = await bridge.getPrinters();
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export async function saveTextFileDesktop(
  defaultFileName: string,
  content: string,
  filterName = 'File Backup JSON',
  extensions: string[] = ['json']
): Promise<{ handled: boolean; canceled?: boolean; filePath?: string }> {
  const bridge = getDesktopBridge();
  if (!bridge?.saveFile) {
    return { handled: false };
  }
  const res = await bridge.saveFile({
    defaultFileName,
    content,
    filterName,
    extensions,
  });
  return {
    handled: true,
    canceled: res.canceled,
    filePath: res.filePath,
  };
}

export async function printCurrentPage(options: PrintPageOptions = {}): Promise<void> {
  const { deviceName, silent, onNotify } = options;
  const bridge = getDesktopBridge();

  if (bridge?.printPage) {
    try {
      const res = await bridge.printPage({
        deviceName: deviceName || undefined,
        silent: Boolean(silent && deviceName),
      });
      if (res?.success) {
        if (silent && deviceName) {
          onNotify?.(`Dokumen dikirim langsung ke printer "${deviceName}".`);
        }
        return;
      }

      const reason = String(res?.reason || '').toLowerCase();
      if (reason.includes('cancel')) {
        return;
      }

      // Jika print silent gagal (misal driver menolak), coba buka dialog print Windows
      if (silent) {
        const retry = await bridge.printPage({ deviceName: deviceName || undefined, silent: false });
        if (retry?.success || String(retry?.reason || '').toLowerCase().includes('cancel')) {
          return;
        }
      }

      onNotify?.('Dialog print desktop gagal, beralih ke cetak standar...');
    } catch {
      onNotify?.('Gagal menghubungi layanan printer PC, membuka dialog cetak...');
    }
  }

  window.print();
}

export async function savePageAsPdf(
  defaultFileName: string,
  onNotify?: (message: string) => void
): Promise<void> {
  const bridge = getDesktopBridge();
  if (bridge?.savePdf) {
    try {
      const res = await bridge.savePdf(defaultFileName);
      if (!res.canceled && res.filePath) {
        onNotify?.(`PDF berhasil disimpan: ${res.filePath}`);
      }
      return;
    } catch {
      onNotify?.('Gagal menyimpan PDF otomatis, membuka dialog cetak...');
    }
  }
  window.print();
}
