import { Check, RotateCcw } from 'lucide-react';
import type { ThemeId, ThemeSettings } from '../types';
import { ACCENT_SWATCHES, THEME_PRESETS } from '../utils/themes';

interface ThemesViewProps {
  settings: ThemeSettings;
  onChange: (next: ThemeSettings) => void;
}

export function ThemesView({ settings, onChange }: ThemesViewProps) {
  const selectPreset = (themeId: ThemeId) => {
    onChange({ ...settings, themeId });
  };

  return (
    <section className="p-5 sm:p-6 max-w-5xl mx-auto w-full">
      <div className="pb-4 border-b" style={{ borderColor: 'var(--border-hairline)' }}>
        <h1
          className="text-xl sm:text-2xl font-bold tracking-tight"
          style={{ color: 'var(--text-primary)', textWrap: 'balance' }}
        >
          Personalization & Themes
        </h1>
        <p className="mt-2 text-sm sm:text-base" style={{ color: 'var(--text-secondary)' }}>
          Select a surface palette and customize your primary accent color. Preferences are saved locally and applied immediately.
        </p>
      </div>

      {/* Surface Presets */}
      <div className="mt-8">
        <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
          Surface Presets
        </h2>
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {THEME_PRESETS.map((preset) => {
            const active = settings.themeId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => selectPreset(preset.id)}
                aria-pressed={active}
                className="text-left p-5 rounded-xl border cursor-pointer transition-transform duration-150 hover:-translate-y-0.5"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: active ? 'var(--accent)' : 'var(--border-hairline)',
                  boxShadow: active ? '0 0 0 1px var(--accent)' : 'none',
                }}
              >
                {/* Live Mini Surface Preview */}
                <div
                  className="h-20 rounded-lg border p-3 flex flex-col justify-between mb-4"
                  style={{
                    backgroundColor: preset.bgCanvas,
                    borderColor: preset.borderHairline,
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className="h-2.5 w-16 rounded"
                      style={{ backgroundColor: preset.textPrimary }}
                    />
                    <span
                      className="h-4 w-10 rounded"
                      style={{ backgroundColor: preset.defaultAccent }}
                    />
                  </div>
                  <div
                    className="h-7 rounded border px-2 flex items-center"
                    style={{
                      backgroundColor: preset.bgSurface,
                      borderColor: preset.borderHairline,
                    }}
                  >
                    <span
                      className="h-2 w-24 rounded"
                      style={{ backgroundColor: preset.textMuted }}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {preset.name}
                  </span>
                  {active && <Check className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} aria-hidden="true" />}
                </div>
                <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
                  {preset.description}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Custom Accent Color */}
      <div className="mt-10 pt-8 border-t" style={{ borderColor: 'var(--border-hairline)' }}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
              Accent Override
            </h2>
            <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
              Pick a quick swatch or choose any custom hex color for buttons and active tabs.
            </p>
          </div>
          {settings.customAccent && (
            <button
              type="button"
              onClick={() => onChange({ ...settings, customAccent: null })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap self-start cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset to Preset Accent</span>
            </button>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          {ACCENT_SWATCHES.map((swatch) => {
            const selected = settings.customAccent?.toLowerCase() === swatch.hex.toLowerCase();
            return (
              <button
                key={swatch.hex}
                type="button"
                onClick={() => onChange({ ...settings, customAccent: swatch.hex })}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: selected ? swatch.hex : 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                <span
                  className="w-3.5 h-3.5 rounded-full shrink-0"
                  style={{ backgroundColor: swatch.hex }}
                  aria-hidden="true"
                />
                <span>{swatch.name}</span>
              </button>
            );
          })}

          <label
            htmlFor="custom-accent-picker"
            className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          >
            <input
              id="custom-accent-picker"
              type="color"
              value={settings.customAccent || '#2563eb'}
              onChange={(e) => onChange({ ...settings, customAccent: e.target.value })}
              className="w-5 h-5 border-0 bg-transparent cursor-pointer p-0"
            />
            <span>Custom Hex</span>
          </label>
        </div>
      </div>
    </section>
  );
}
