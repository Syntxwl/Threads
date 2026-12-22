import { useEffect, useState } from 'react';

export interface VisualViewportMetrics {
  height: number;
  offsetTop: number;
  keyboardHeight: number;
  isKeyboardOpen: boolean;
}

/**
 * Tracks the real mobile browser Visual Viewport (iOS Safari, Chrome Android, PWA)
 * so fullscreen composer toolbars, thread reply bars, and floating bottom navigation
 * smoothly adapt to the native system keyboard without jumps or overlap.
 */
export function useVisualViewport(): VisualViewportMetrics {
  const readMetrics = (): VisualViewportMetrics => {
    if (typeof window === 'undefined') {
      return { height: 0, offsetTop: 0, keyboardHeight: 0, isKeyboardOpen: false };
    }
    const vv = window.visualViewport;
    const layoutHeight = window.innerHeight;
    const height = vv ? Math.round(vv.height) : layoutHeight;
    const offsetTop = vv ? Math.round(vv.offsetTop) : 0;
    const keyboardHeight = Math.max(0, Math.round(layoutHeight - height - offsetTop));
    const isKeyboardOpen = keyboardHeight > 110;
    return { height, offsetTop, keyboardHeight, isKeyboardOpen };
  };

  const [metrics, setMetrics] = useState<VisualViewportMetrics>(readMetrics);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const vv = window.visualViewport;

    let rafId = 0;
    const handleUpdate = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        setMetrics(readMetrics());
      });
    };

    handleUpdate();
    window.addEventListener('resize', handleUpdate, { passive: true });
    window.addEventListener('orientationchange', handleUpdate, { passive: true });
    vv?.addEventListener('resize', handleUpdate, { passive: true });
    vv?.addEventListener('scroll', handleUpdate, { passive: true });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleUpdate);
      window.removeEventListener('orientationchange', handleUpdate);
      vv?.removeEventListener('resize', handleUpdate);
      vv?.removeEventListener('scroll', handleUpdate);
    };
  }, []);

  return metrics;
}
