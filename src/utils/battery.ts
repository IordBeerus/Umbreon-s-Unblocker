import { useEffect, useState } from 'react';

export interface BatteryStatus {
  /** False when the browser does not expose the Battery Status API (Firefox, Safari). */
  supported: boolean;
  /** Charge left as a fraction 0–1, or null while the browser has not reported it yet. */
  level: number | null;
  charging: boolean;
  /** Minutes of use left, or null when the browser cannot estimate it. */
  minutesLeft: number | null;
  /** Minutes until full while plugged in, or null when the browser cannot estimate it. */
  minutesToFull: number | null;
}

interface BatteryManagerLike extends EventTarget {
  charging: boolean;
  chargingTime: number;
  dischargingTime: number;
  level: number;
}

type NavigatorWithBattery = Navigator & {
  getBattery?: () => Promise<BatteryManagerLike>;
};

const UNAVAILABLE: BatteryStatus = {
  supported: false,
  level: null,
  charging: false,
  minutesLeft: null,
  minutesToFull: null,
};

const BATTERY_EVENTS = [
  'levelchange',
  'chargingchange',
  'chargingtimechange',
  'dischargingtimechange',
] as const;

function toMinutes(seconds: number): number | null {
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  return Math.round(seconds / 60);
}

function snapshot(battery: BatteryManagerLike): BatteryStatus {
  const rawLevel = Number.isFinite(battery.level) ? battery.level : null;
  const charging = Boolean(battery.charging);
  return {
    supported: true,
    level: rawLevel === null ? null : Math.min(1, Math.max(0, rawLevel)),
    charging,
    minutesLeft: charging ? null : toMinutes(battery.dischargingTime),
    minutesToFull: charging ? toMinutes(battery.chargingTime) : null,
  };
}

/**
 * Live battery state from the browser's Battery Status API. The reading is the machine's own level: the
 * manager fires `levelchange`/`chargingchange` as the device drains or charges, so the taskbar keeps up
 * without polling.
 */
export function useBatteryStatus(): BatteryStatus {
  const [status, setStatus] = useState<BatteryStatus>(UNAVAILABLE);

  useEffect(() => {
    const nav = navigator as NavigatorWithBattery;
    if (typeof nav.getBattery !== 'function') return;

    let battery: BatteryManagerLike | null = null;
    let disposed = false;
    const update = () => {
      if (battery && !disposed) setStatus(snapshot(battery));
    };

    nav
      .getBattery()
      .then((manager) => {
        if (disposed) return;
        battery = manager;
        update();
        for (const name of BATTERY_EVENTS) manager.addEventListener(name, update);
      })
      .catch(() => {
        if (!disposed) setStatus(UNAVAILABLE);
      });

    return () => {
      disposed = true;
      if (battery) {
        for (const name of BATTERY_EVENTS) battery.removeEventListener(name, update);
      }
    };
  }, []);

  return status;
}

export function formatBatteryMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours <= 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** One line for the tray tooltip, its accessible label and the quick-settings footer. */
export function describeBattery(status: BatteryStatus): string {
  if (!status.supported) return 'Battery status unavailable in this browser';
  if (status.level === null) return 'Battery level unknown';
  const percent = Math.round(status.level * 100);
  if (status.charging) {
    return status.minutesToFull === null
      ? `Battery ${percent}% — plugged in`
      : `Battery ${percent}% — plugged in, ${formatBatteryMinutes(status.minutesToFull)} until full`;
  }
  return status.minutesLeft === null
    ? `Battery ${percent}%`
    : `Battery ${percent}% — ${formatBatteryMinutes(status.minutesLeft)} left`;
}
