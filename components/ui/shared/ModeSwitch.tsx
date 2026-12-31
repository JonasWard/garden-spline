import Link from 'next/link';

import { BASE_PATH } from '@/lib/base-path';

import './mode-switch.css';

const MODES = { breed: 'Breed', configurator: 'Configure' } as const;
type Mode = keyof typeof MODES;

/** Leads home, and to the other way of working on the design at hand. */
export const ModeSwitch: React.FC<{
  mode: Mode;
  /** What the other page opens: a bred shell, a configurator design, or both if one was made from the other. */
  shell: string | null;
  state: string | null;
  onLeave?: () => void;
}> = ({ mode, shell, state, onLeave }) => {
  const query = new URLSearchParams();
  if (shell) query.set('shell', shell);
  if (state) query.set('state', state);
  return (
    <nav className="mode-switch" aria-label="Site">
      <Link href="/" className="mode-switch-home" aria-label="Garden Spline home" onClick={onLeave}>
        <img src={`${BASE_PATH}/logo.svg`} alt="" />
      </Link>
      {(Object.keys(MODES) as Mode[]).map((name) =>
        name === mode ? (
          <span key={name} aria-current="page">
            {MODES[name]}
          </span>
        ) : (
          <Link key={name} href={`/${name}?${query}`} prefetch={false} onClick={onLeave}>
            {MODES[name]}
          </Link>
        )
      )}
    </nav>
  );
};
