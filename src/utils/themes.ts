import { ThemeAccentId, ThemeBgCategory, ThemeBgId, ThemeMode } from '../types/transport';

export interface ThemeAccentPreset {
  id: ThemeAccentId;
  label: string;
  swatch: string;
  soft: string;
  hexLine: string;
}

export interface ThemeBgPreset {
  id: ThemeBgId;
  mode: ThemeMode;
  category: ThemeBgCategory;
  label: string;
  previewStyle: {
    backgroundColor: string;
    backgroundImage?: string;
    backgroundSize?: string;
  };
}

export const THEME_ACCENT_PRESETS: ThemeAccentPreset[] = [
  { id: 'teal', label: 'Emerald Teal', swatch: '#115e59', soft: '#f0fdfa', hexLine: '#0f766e' },
  { id: 'navy', label: 'Royal Navy', swatch: '#1e3a5f', soft: '#f0f5fa', hexLine: '#1d4ed8' },
  { id: 'sage', label: 'Forest Sage', swatch: '#166534', soft: '#f0fdf4', hexLine: '#15803d' },
  { id: 'sapphire', label: 'Sapphire', swatch: '#0369a1', soft: '#f0f9ff', hexLine: '#0284c7' },
  { id: 'indigo', label: 'Indigo Slate', swatch: '#3730a3', soft: '#eef2ff', hexLine: '#4338ca' },
  { id: 'plum', label: 'Plum Velvet', swatch: '#6b21a8', soft: '#faf5ff', hexLine: '#7e22ce' },
  { id: 'burgundy', label: 'Burgundy', swatch: '#6b2737', soft: '#fdf2f4', hexLine: '#881337' },
  { id: 'rose', label: 'Rose Quartz', swatch: '#9f1239', soft: '#fff1f2', hexLine: '#be123c' },
  { id: 'terracotta', label: 'Terracotta', swatch: '#9a3412', soft: '#fff7ed', hexLine: '#c2410c' },
  { id: 'bronze', label: 'Warm Bronze', swatch: '#6d4c2f', soft: '#faf6f0', hexLine: '#854d0e' },
  { id: 'steel', label: 'Slate Steel', swatch: '#334155', soft: '#f1f5f9', hexLine: '#475569' },
  { id: 'charcoal', label: 'Graphite', swatch: '#27272a', soft: '#f4f4f5', hexLine: '#3f3f46' },
];

const TOPO_SVG_LIGHT =
  "url(\"data:image/svg+xml,%3Csvg width='180' height='180' viewBox='0 0 180 180' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' stroke='%23000000' stroke-opacity='0.05' stroke-width='1'%3E%3Cpath d='M0 90 Q45 60 90 90 T180 90'/%3E%3Cpath d='M0 45 Q45 15 90 45 T180 45'/%3E%3Cpath d='M0 135 Q45 105 90 135 T180 135'/%3E%3Cpath d='M0 180 Q45 150 90 180 T180 180'/%3E%3Cpath d='M0 0 Q45 -30 90 0 T180 0'/%3E%3C/g%3E%3C/svg%3E\")";

const TOPO_SVG_DARK =
  "url(\"data:image/svg+xml,%3Csvg width='180' height='180' viewBox='0 0 180 180' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' stroke='%23ffffff' stroke-opacity='0.06' stroke-width='1'%3E%3Cpath d='M0 90 Q45 60 90 90 T180 90'/%3E%3Cpath d='M0 45 Q45 15 90 45 T180 45'/%3E%3Cpath d='M0 135 Q45 105 90 135 T180 135'/%3E%3Cpath d='M0 180 Q45 150 90 180 T180 180'/%3E%3Cpath d='M0 0 Q45 -30 90 0 T180 0'/%3E%3C/g%3E%3C/svg%3E\")";

export const THEME_BG_PRESETS: ThemeBgPreset[] = [
  // SOLID — TERANG
  {
    id: 'alabaster',
    mode: 'light',
    category: 'solid',
    label: 'Alabaster',
    previewStyle: { backgroundColor: '#f4f5f2' },
  },
  {
    id: 'paper',
    mode: 'light',
    category: 'solid',
    label: 'Putih Kertas',
    previewStyle: { backgroundColor: '#f9fafb' },
  },
  {
    id: 'sand',
    mode: 'light',
    category: 'solid',
    label: 'Krem Pasir',
    previewStyle: { backgroundColor: '#f5f0e8' },
  },
  {
    id: 'mist',
    mode: 'light',
    category: 'solid',
    label: 'Biru Kabut',
    previewStyle: { backgroundColor: '#eef3f8' },
  },

  // SOLID — GELAP
  {
    id: 'obsidian',
    mode: 'dark',
    category: 'solid',
    label: 'Obsidian',
    previewStyle: { backgroundColor: '#111214' },
  },
  {
    id: 'carbon',
    mode: 'dark',
    category: 'solid',
    label: 'Carbon Slate',
    previewStyle: { backgroundColor: '#14171c' },
  },
  {
    id: 'espresso',
    mode: 'dark',
    category: 'solid',
    label: 'Espresso Night',
    previewStyle: { backgroundColor: '#181311' },
  },
  {
    id: 'pine',
    mode: 'dark',
    category: 'solid',
    label: 'Deep Pine',
    previewStyle: { backgroundColor: '#101815' },
  },

  // GRADASI — TERANG
  {
    id: 'dawn-teal',
    mode: 'light',
    category: 'gradient',
    label: 'Fajar Emerald',
    previewStyle: {
      backgroundColor: '#f4f7f6',
      backgroundImage:
        'radial-gradient(at 0% 0%, #ddf1ec 0px, transparent 54%), radial-gradient(at 100% 100%, #e5eff3 0px, transparent 54%)',
    },
  },
  {
    id: 'morning-sky',
    mode: 'light',
    category: 'gradient',
    label: 'Langit Pagi',
    previewStyle: {
      backgroundColor: '#f2f6fb',
      backgroundImage: 'linear-gradient(135deg, #f8fafc 0%, #e3eef9 50%, #eef2f6 100%)',
    },
  },
  {
    id: 'warm-champagne',
    mode: 'light',
    category: 'gradient',
    label: 'Champagne',
    previewStyle: {
      backgroundColor: '#f7f3ed',
      backgroundImage: 'linear-gradient(145deg, #fbf9f6 0%, #efe4d5 55%, #f6f3ee 100%)',
    },
  },
  {
    id: 'pearl-lavender',
    mode: 'light',
    category: 'gradient',
    label: 'Pearl Indigo',
    previewStyle: {
      backgroundColor: '#f4f4fa',
      backgroundImage:
        'radial-gradient(at 10% 10%, #e3e5fb 0px, transparent 52%), radial-gradient(at 90% 90%, #eee7f8 0px, transparent 52%)',
    },
  },

  // GRADASI — GELAP
  {
    id: 'aurora-emerald',
    mode: 'dark',
    category: 'gradient',
    label: 'Aurora Emerald',
    previewStyle: {
      backgroundColor: '#0e1413',
      backgroundImage:
        'radial-gradient(at 0% 0%, rgba(16, 100, 88, 0.36) 0px, transparent 55%), radial-gradient(at 100% 100%, rgba(15, 76, 92, 0.28) 0px, transparent 55%)',
    },
  },
  {
    id: 'midnight-graphite',
    mode: 'dark',
    category: 'gradient',
    label: 'Midnight Smoke',
    previewStyle: {
      backgroundColor: '#111214',
      backgroundImage: 'linear-gradient(145deg, #1b1d21 0%, #101113 55%, #17191d 100%)',
    },
  },
  {
    id: 'velvet-burgundy',
    mode: 'dark',
    category: 'gradient',
    label: 'Velvet Wine',
    previewStyle: {
      backgroundColor: '#161013',
      backgroundImage:
        'radial-gradient(at 10% 0%, rgba(120, 38, 60, 0.34) 0px, transparent 55%), radial-gradient(at 90% 100%, rgba(76, 36, 52, 0.28) 0px, transparent 55%)',
    },
  },
  {
    id: 'nebula-indigo',
    mode: 'dark',
    category: 'gradient',
    label: 'Nebula Indigo',
    previewStyle: {
      backgroundColor: '#10111a',
      backgroundImage:
        'radial-gradient(at 0% 100%, rgba(67, 56, 202, 0.26) 0px, transparent 55%), radial-gradient(at 100% 0%, rgba(30, 58, 138, 0.28) 0px, transparent 55%)',
    },
  },

  // PATTERN — TERANG
  {
    id: 'dots',
    mode: 'light',
    category: 'pattern',
    label: 'Titik Halus',
    previewStyle: {
      backgroundColor: '#f6f7f5',
      backgroundImage: 'radial-gradient(rgba(28, 25, 23, 0.12) 1px, transparent 1px)',
      backgroundSize: '18px 18px',
    },
  },
  {
    id: 'grid',
    mode: 'light',
    category: 'pattern',
    label: 'Garis Arsitek',
    previewStyle: {
      backgroundColor: '#f7f8f6',
      backgroundImage:
        'linear-gradient(to right, rgba(28, 25, 23, 0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(28, 25, 23, 0.05) 1px, transparent 1px)',
      backgroundSize: '26px 26px',
    },
  },
  {
    id: 'diagonal',
    mode: 'light',
    category: 'pattern',
    label: 'Linen Diagonal',
    previewStyle: {
      backgroundColor: '#f5f4f1',
      backgroundImage:
        'repeating-linear-gradient(-45deg, rgba(28, 25, 23, 0.035) 0px, rgba(28, 25, 23, 0.035) 1px, transparent 1px, transparent 12px)',
    },
  },
  {
    id: 'topo',
    mode: 'light',
    category: 'pattern',
    label: 'Gelombang Halus',
    previewStyle: {
      backgroundColor: '#f4f6f4',
      backgroundImage: TOPO_SVG_LIGHT,
      backgroundSize: '180px 180px',
    },
  },

  // PATTERN — GELAP
  {
    id: 'dots-dark',
    mode: 'dark',
    category: 'pattern',
    label: 'Titik Obsidian',
    previewStyle: {
      backgroundColor: '#121316',
      backgroundImage: 'radial-gradient(rgba(255, 255, 255, 0.085) 1px, transparent 1px)',
      backgroundSize: '18px 18px',
    },
  },
  {
    id: 'grid-dark',
    mode: 'dark',
    category: 'pattern',
    label: 'Grid Blueprint',
    previewStyle: {
      backgroundColor: '#111419',
      backgroundImage:
        'linear-gradient(to right, rgba(255, 255, 255, 0.045) 1px, transparent 1px), linear-gradient(to bottom, rgba(255, 255, 255, 0.045) 1px, transparent 1px)',
      backgroundSize: '26px 26px',
    },
  },
  {
    id: 'diagonal-dark',
    mode: 'dark',
    category: 'pattern',
    label: 'Diagonal Karbon',
    previewStyle: {
      backgroundColor: '#131315',
      backgroundImage:
        'repeating-linear-gradient(-45deg, rgba(255, 255, 255, 0.032) 0px, rgba(255, 255, 255, 0.032) 1px, transparent 1px, transparent 12px)',
    },
  },
  {
    id: 'topo-dark',
    mode: 'dark',
    category: 'pattern',
    label: 'Topografi Malam',
    previewStyle: {
      backgroundColor: '#111514',
      backgroundImage: TOPO_SVG_DARK,
      backgroundSize: '180px 180px',
    },
  },
];

export function getBgPreset(id?: ThemeBgId): ThemeBgPreset {
  return THEME_BG_PRESETS.find((b) => b.id === id) || THEME_BG_PRESETS[0];
}

export function getAccentHex(accentId?: ThemeAccentId): string {
  return THEME_ACCENT_PRESETS.find((p) => p.id === accentId)?.hexLine || '#0f766e';
}
