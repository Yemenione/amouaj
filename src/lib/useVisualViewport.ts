import { useEffect, useState } from 'react';

interface ViewportRect {
  height: number | null;
  offsetTop: number;
}

/**
 * Keeps full-screen room overlays strictly locked to the visible viewport when
 * mobile soft keyboards open or close, preventing the stage & chat from flying upward.
 */
export function useVisualViewportLock(enabled = true): ViewportRect {
  const [rect, setRect] = useState<ViewportRect>({ height: null, offsetTop: 0 });

  useEffect(() => {
    if (!enabled) {
      setRect({ height: null, offsetTop: 0 });
      return;
    }
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlOverflow = html.style.overflow;
    const prevBodyOverflow = body.style.overflow;
    const prevBodyOverscroll = body.style.overscrollBehavior;

    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
    body.style.overscrollBehavior = 'none';

    const vv = window.visualViewport;
    const update = () => {
      if (!vv) {
        setRect({ height: null, offsetTop: 0 });
        return;
      }
      // Only apply explicit height/offset when keyboard significantly shrinks viewport or offsets it
      const heightDiff = window.innerHeight - vv.height;
      if (heightDiff > 80 || vv.offsetTop > 0) {
        setRect({
          height: Math.round(vv.height),
          offsetTop: Math.max(0, Math.round(vv.offsetTop)),
        });
      } else {
        setRect({ height: null, offsetTop: 0 });
      }
    };

    update();
    vv?.addEventListener('resize', update);
    vv?.addEventListener('scroll', update);

    return () => {
      vv?.removeEventListener('resize', update);
      vv?.removeEventListener('scroll', update);
      html.style.overflow = prevHtmlOverflow;
      body.style.overflow = prevBodyOverflow;
      body.style.overscrollBehavior = prevBodyOverscroll;
    };
  }, [enabled]);

  return rect;
}
