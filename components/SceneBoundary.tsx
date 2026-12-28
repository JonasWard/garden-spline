'use client';

import { Component, type ReactNode } from 'react';

/** Checked up front: a missing WebGL surfaces outside React, where an error boundary cannot catch it. */
const hasWebGl = (): boolean => {
  if (typeof document === 'undefined') return true;
  const context = document.createElement('canvas').getContext('webgl2');
  context?.getExtension('WEBGL_lose_context')?.loseContext();
  return context !== null;
};

/** Keeps settings and the share link usable when the 3D view cannot start or stops with an error. */
export class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: !hasWebGl() };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: unknown) {
    console.error('3D view failed:', error);
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="max-w-sm">
          The 3D view could not be shown. Your browser may have WebGL turned off, or the device may be out of graphics
          memory. Your design is safe: use Copy URL to keep it.
        </p>
        <button
          type="button"
          className="min-h-11 rounded-lg bg-[#f3d5a3] px-4 font-medium text-[#1a1a1a]"
          onClick={() => this.setState({ failed: !hasWebGl() })}
        >
          Try again
        </button>
      </div>
    );
  }
}
