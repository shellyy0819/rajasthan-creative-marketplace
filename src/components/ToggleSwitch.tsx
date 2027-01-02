import type { ReactNode } from 'react';

// On/off switch. The whole control is one button with role="switch", so the
// label (children) is its accessible name and the track is decoration only.
export function ToggleSwitch({ checked, onToggle, className = '', disabled, busy, ariaLabel, children }: {
  checked: boolean;
  onToggle: () => void;
  className?: string;
  disabled?: boolean;
  /** A request is pending: the switch is disabled and marked aria-busy. */
  busy?: boolean;
  /** Overrides the visible label as the accessible name (for when the label alone does not say what it is for). */
  ariaLabel?: string;
  children: ReactNode;
}) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={ariaLabel} aria-busy={busy || undefined} disabled={disabled || busy} className={`button toggle-switch ${className}`.trim()} onClick={onToggle}>
      {children}
      <span className="toggle-switch-track" aria-hidden="true"><span className="toggle-switch-knob" /></span>
    </button>
  );
}
