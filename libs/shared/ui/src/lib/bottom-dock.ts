'use client';

import { useCallback } from 'react';

// Fixed elements at the bottom of the viewport stack in this order, from the bottom edge up:
// the compare tray, then toasts, then the scroll-to-top button. Each lower layer publishes its
// height as a CSS variable, and every layer above it adds those heights to its own bottom offset.
export type BottomDockLayer = 'tray' | 'toasts';

const DOCK_GAP_PX = 12;

export const bottomDockVariable = (layer: BottomDockLayer) => `--bottom-dock-${layer}`;

function publishHeight(layer: BottomDockLayer, element: HTMLElement) {
  const { height } = element.getBoundingClientRect();
  const style = document.documentElement.style;
  if (height > 0) style.setProperty(bottomDockVariable(layer), `${Math.ceil(height) + DOCK_GAP_PX}px`);
  else style.removeProperty(bottomDockVariable(layer));
}

/** Returns a ref for the element that occupies `layer`, keeping the layers above it clear of it. */
export function useBottomDockLayer<T extends HTMLElement>(layer: BottomDockLayer) {
  return useCallback(
    (element: T | null) => {
      if (!element) return;
      publishHeight(layer, element);
      const observer =
        typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => publishHeight(layer, element));
      observer?.observe(element);
      return () => {
        observer?.disconnect();
        document.documentElement.style.removeProperty(bottomDockVariable(layer));
      };
    },
    [layer]
  );
}
