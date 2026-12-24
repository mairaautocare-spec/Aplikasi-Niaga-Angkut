import React, { useEffect, useState } from 'react';
import { Check, Moon, Palette, RotateCcw, Sun, X } from 'lucide-react';
import { ThemeAccentId, ThemeBgCategory, ThemeBgId, ThemeMode } from '../types/transport';
import { THEME_ACCENT_PRESETS, THEME_BG_PRESETS } from '../utils/themes';

interface ThemePickerModalProps {
  open: boolean;
  mode: ThemeMode;
  accentId: ThemeAccentId;
  bgId: ThemeBgId;
  onChangeMode: (mode: ThemeMode) => void;
  onChangeAccent: (id: ThemeAccentId) => void;
  onChangeBg: (id: ThemeBgId) => void;
  onReset: () => void;
  onClose: () => void;
}

const CATEGORY_TABS: Array<{ id: ThemeBgCategory; label: string }> = [
  { id: 'solid', label: 'Solid' },
  { id: 'gradient', label: 'Gradasi' },
  { id: 'pattern', label: 'Pattern Elegan' },
];

export function ThemePickerModal({
  open,
  mode,
  accentId,
  bgId,
  onChangeMode,
  onChangeAccent,
  onChangeBg,
  onReset,
  onClose,
}: ThemePickerModalProps) {
  const initialCategory: ThemeBgCategory =
    THEME_BG_PRESETS.find((b) => b.id === bgId)?.category || 'solid';
  const [activeCategory, setActiveCategory] = useState<ThemeBgCategory>(initialCategory);

  useEffect(() => {
    if (open) {
      const cat = THEME_BG_PRESETS.find((b) => b.id === bgId)?.category;
      if (cat) setActiveCategory(cat);
    }
  }, [open, bgId]);

  if (!open) return null;

  const categoryBgs = THEME_BG_PRESETS.filter((b) => b.category === activeCategory);
  const lightBgs = categoryBgs.filter((b) => b.mode === 'light');
  const darkBgs = categoryBgs.filter((b) => b.mode === 'dark');
  const isDefault = mode === 'light' && accentId === 'teal' && bgId === 'alabaster';

  const renderBgSwatch = (bg: (typeof THEME_BG_PRESETS)[number]) => {
    const selected = bgId === bg.id;
    const isDarkSwatch = bg.mode === 'dark';
    return (
      <button
        key={bg.id}
        type="button"
        onClick={() => onChangeBg(bg.id)}
        className={`group overflow-hidden rounded-lg border text-left transition-all ${
          selected
            ? 'border-teal-700 ring-2 ring-teal-600/30'
            : 'border-stone-200 dark:border-zinc-800 hover:border-stone-400 dark:hover:border-zinc-500'
        }`}
      >
        <div
          className={`relative h-14 w-full border-b ${
            isDarkSwatch ? 'border-white/10' : 'border-stone-200/80'
          }`}
          style={bg.previewStyle}
        >
          {/* Mini card preview inside swatch */}
          <div
            className={`absolute bottom-1.5 left-1.5 right-1.5 h-5 rounded border shadow-2xs ${
              isDarkSwatch
                ? 'border-zinc-700/80 bg-zinc-900/95'
                : 'border-black/10 bg-white/95'
            }`}
          />
          {selected && (
            <span className="absolute right-1.5 top-1.5 inline-flex h-5 w-5 items-center justify-center rounded-md bg-teal-800 text-white shadow-xs">
              <Check className="h-3 w-3" />
            </span>
          )}
        </div>
        <div className="bg-white dark:bg-zinc-900 px-2 py-1.5 text-[11px] font-semibold text-stone-800 dark:text-zinc-200 truncate">
          {bg.label}
        </div>
      </button>
    );
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-stone-900/45 dark:bg-black/70 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Pengaturan Tema & Warna"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 sm:p-6 shadow-xl space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-stone-900 dark:text-zinc-100">
              <Palette className="h-4 w-4 text-teal-700" />
              Tema &amp; Warna Tampilan
            </h3>
            <p className="mt-1 text-xs text-stone-500 dark:text-zinc-400">
              Pilih mode terang/gelap, 12 warna aksen, dan 24 latar belakang. Tersimpan otomatis di perangkat ini (hasil cetak/PDF tetap putih bersih).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan tema"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-stone-200 dark:border-zinc-800 text-stone-500 dark:text-zinc-400 hover:bg-stone-100 dark:hover:bg-zinc-800 hover:text-stone-900 dark:hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Toggle Mode Terang / Gelap */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-zinc-950/70 px-3.5 py-2.5">
          <div>
            <div className="text-xs font-semibold text-stone-800 dark:text-zinc-200">
              Mode Tampilan
            </div>
            <div className="text-[11px] text-stone-500 dark:text-zinc-400">
              Ganti seluruh aplikasi antara terang dan gelap
            </div>
          </div>
          <div className="inline-flex rounded-lg bg-stone-200/70 dark:bg-zinc-800 p-1">
            <button
              type="button"
              onClick={() => onChangeMode('light')}
              className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === 'light'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-100'
              }`}
            >
              <Sun className="h-3.5 w-3.5" />
              Terang
            </button>
            <button
              type="button"
              onClick={() => onChangeMode('dark')}
              className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === 'dark'
                  ? 'bg-zinc-900 text-zinc-100 shadow-xs'
                  : 'text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-100'
              }`}
            >
              <Moon className="h-3.5 w-3.5" />
              Gelap
            </button>
          </div>
        </div>

        {/* 1. Warna Aksen Utama (12 Pilihan) */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-stone-800 dark:text-zinc-200">
              1. Warna Aksen Utama ({THEME_ACCENT_PRESETS.length} pilihan)
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
            {THEME_ACCENT_PRESETS.map((preset) => {
              const selected = accentId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onChangeAccent(preset.id)}
                  className={`flex min-h-[42px] items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-all ${
                    selected
                      ? 'border-stone-900 dark:border-zinc-200 bg-stone-50 dark:bg-zinc-800 shadow-xs'
                      : 'border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-stone-300 dark:hover:border-zinc-600 hover:bg-stone-50/70 dark:hover:bg-zinc-800/60'
                  }`}
                >
                  <span
                    className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-black/15"
                    style={{ backgroundColor: preset.swatch }}
                  >
                    {selected && <Check className="h-3 w-3 text-white" />}
                  </span>
                  <span className="truncate text-[11px] font-semibold text-stone-800 dark:text-zinc-200">
                    {preset.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Latar Belakang Aplikasi (24 Pilihan: 12 Terang + 12 Gelap) */}
        <div className="space-y-3.5 border-t border-stone-200 dark:border-zinc-800 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-stone-800 dark:text-zinc-200">
              2. Latar Belakang Aplikasi ({THEME_BG_PRESETS.length} pilihan)
            </span>
            <div className="inline-flex rounded-lg bg-stone-100 dark:bg-zinc-800 p-1">
              {CATEGORY_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveCategory(tab.id)}
                  className={`min-h-[30px] rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                    activeCategory === tab.id
                      ? 'bg-white dark:bg-zinc-900 text-stone-900 dark:text-zinc-100 shadow-xs'
                      : 'text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            {/* Group Mode Terang */}
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-stone-500 dark:text-zinc-400">
                <Sun className="h-3 w-3" />
                <span>Mode Terang ({lightBgs.length})</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {lightBgs.map(renderBgSwatch)}
              </div>
            </div>

            {/* Group Mode Gelap */}
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-stone-500 dark:text-zinc-400">
                <Moon className="h-3 w-3" />
                <span>Mode Gelap ({darkBgs.length})</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {darkBgs.map(renderBgSwatch)}
              </div>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between gap-3 border-t border-stone-200 dark:border-zinc-800 pt-4">
          <button
            type="button"
            disabled={isDefault}
            onClick={() => {
              onReset();
              setActiveCategory('solid');
            }}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-stone-700 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Kembalikan Standar
          </button>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[38px] items-center justify-center rounded-lg bg-teal-800 px-5 py-1.5 text-xs font-semibold text-white hover:bg-teal-900 whitespace-nowrap"
          >
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
}
