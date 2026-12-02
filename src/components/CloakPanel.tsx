import { useState } from 'react';
import { ExternalLink, EyeOff, Shield } from 'lucide-react';
import type { CloakSettings } from '../types';
import { CLOAK_PRESETS } from '../utils/cloaker';

interface CloakPanelProps {
  settings: CloakSettings;
  onChange: (next: CloakSettings) => void;
  onTriggerPanic: () => void;
}

export function CloakPanel({ settings, onChange, onTriggerPanic }: CloakPanelProps) {
  const [blankNotice, setBlankNotice] = useState<string | null>(null);

  const launchAboutBlank = () => {
    setBlankNotice(null);
    const win = window.open('about:blank', '_blank');
    if (!win) {
      setBlankNotice('Popup blocked by browser. Allow popups for this site or use Tab Cloak & Panic Key below.');
      return;
    }
    const doc = win.document;
    doc.open();
    doc.write(`<!doctype html>
<html>
<head>
  <title>Home - Classroom</title>
  <style>html,body,iframe{margin:0;padding:0;width:100%;height:100%;border:0;overflow:hidden;}</style>
</head>
<body>
  <iframe src="${window.location.href}" allowfullscreen></iframe>
</body>
</html>`);
    doc.close();
  };

  return (
    <div className="p-6 max-w-2xl mx-auto w-full space-y-6">
      <div className="pb-4 border-b" style={{ borderColor: 'var(--border-hairline)' }}>
        <div className="flex items-center gap-2">
          <Shield className="w-5 h-5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
          <h1 className="text-xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Tab Cloaking & Privacy
          </h1>
        </div>
        <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
          Disguise your browser tab title and icon, configure a quick panic hotkey, or open this desktop inside an about:blank window.
        </p>
      </div>

      {/* Master Toggle */}
      <div
        className="p-4 rounded-xl border flex items-center justify-between gap-4"
        style={{
          backgroundColor: 'var(--bg-subtle)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        <div>
          <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            Enable Tab Cloak
          </p>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
            Replaces browser tab title and favicon immediately.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.enabled}
          onClick={() => onChange({ ...settings, enabled: !settings.enabled })}
          className="px-4 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
          style={{
            backgroundColor: settings.enabled ? 'var(--accent)' : 'var(--bg-surface)',
            color: settings.enabled ? 'var(--accent-contrast)' : 'var(--text-primary)',
            border: '1px solid var(--border-hairline)',
          }}
        >
          {settings.enabled ? 'On' : 'Off'}
        </button>
      </div>

      {/* Preset Grid */}
      <div>
        <h3 className="text-xs font-semibold mb-2.5" style={{ color: 'var(--text-secondary)' }}>
          Disguise Preset
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {CLOAK_PRESETS.map((preset) => {
            const selected = settings.presetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() =>
                  onChange({
                    ...settings,
                    enabled: true,
                    presetId: preset.id,
                  })
                }
                className="p-3 rounded-lg border text-left flex items-center gap-3 cursor-pointer"
                style={{
                  backgroundColor: selected ? 'var(--accent-soft)' : 'var(--bg-surface)',
                  borderColor: selected ? 'var(--accent)' : 'var(--border-hairline)',
                }}
              >
                <img src={preset.iconSvg} alt="" className="w-5 h-5 shrink-0" />
                <span className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                  {preset.name}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() =>
              onChange({
                ...settings,
                enabled: true,
                presetId: 'custom',
              })
            }
            className="p-3 rounded-lg border text-left flex items-center gap-2.5 cursor-pointer sm:col-span-2"
            style={{
              backgroundColor: settings.presetId === 'custom' ? 'var(--accent-soft)' : 'var(--bg-surface)',
              borderColor: settings.presetId === 'custom' ? 'var(--accent)' : 'var(--border-hairline)',
            }}
          >
            <span className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
              Custom Title & Icon
            </span>
          </button>
        </div>
      </div>

      {settings.presetId === 'custom' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t" style={{ borderColor: 'var(--border-hairline)' }}>
          <div>
            <label htmlFor="cloak-custom-title" className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-secondary)' }}>
              Custom Tab Title
            </label>
            <input
              id="cloak-custom-title"
              type="text"
              value={settings.customTitle}
              onChange={(e) => onChange({ ...settings, enabled: true, customTitle: e.target.value })}
              placeholder="e.g. Algebra II Study Guide"
              className="w-full px-3 py-2 text-sm rounded-lg border outline-none"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
          <div>
            <label htmlFor="cloak-custom-icon" className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-secondary)' }}>
              Custom Favicon URL (optional)
            </label>
            <input
              id="cloak-custom-icon"
              type="url"
              value={settings.customFavicon}
              onChange={(e) => onChange({ ...settings, enabled: true, customFavicon: e.target.value })}
              placeholder="https://example.com/favicon.ico"
              className="w-full px-3 py-2 text-sm rounded-lg border outline-none"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
        </div>
      )}

      {/* Panic Key & Decoy */}
      <div className="pt-4 border-t space-y-3" style={{ borderColor: 'var(--border-hairline)' }}>
        <div>
          <label htmlFor="panic-key-select" className="block text-xs font-semibold mb-1.5" style={{ color: 'var(--text-secondary)' }}>
            Quick Panic Key (Switches to Study Notes Screen)
          </label>
          <select
            id="panic-key-select"
            value={settings.panicKey}
            onChange={(e) => onChange({ ...settings, panicKey: e.target.value })}
            className="w-full px-3 py-2 text-sm rounded-lg border outline-none"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          >
            <option value="`">Backtick (`) key</option>
            <option value="F9">F9 key</option>
            <option value="~">Tilde (~) key</option>
            <option value="">Disabled</option>
          </select>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            onClick={onTriggerPanic}
            className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg cursor-pointer"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-contrast)',
            }}
          >
            <EyeOff className="w-4 h-4" aria-hidden="true" />
            <span>Activate Study Decoy Screen</span>
          </button>

          <button
            type="button"
            onClick={launchAboutBlank}
            className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg border cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          >
            <ExternalLink className="w-4 h-4" aria-hidden="true" />
            <span>Open in about:blank Tab</span>
          </button>
        </div>

        {blankNotice && (
          <p className="text-xs" style={{ color: '#d97706' }}>
            {blankNotice}
          </p>
        )}
      </div>
    </div>
  );
}
