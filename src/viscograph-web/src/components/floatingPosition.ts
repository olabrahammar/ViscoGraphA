import { useLayoutEffect, useState, type RefObject } from 'react';

export interface BoxSize {
  width: number;
  height: number;
}

export interface Point2D {
  x: number;
  y: number;
}

export function clampFloatingPosition(
  preferredLeft: number,
  preferredTop: number,
  menuSize: BoxSize,
  containerSize: BoxSize,
  margin = 12,
): { left: number; top: number } {
  const maxLeft = Math.max(margin, containerSize.width - menuSize.width - margin);
  const maxTop = Math.max(margin, containerSize.height - menuSize.height - margin);

  return {
    left: Math.round(Math.min(Math.max(margin, preferredLeft), maxLeft)),
    top: Math.round(Math.min(Math.max(margin, preferredTop), maxTop)),
  };
}

export function useMeasuredSize(
  ref: RefObject<HTMLElement | null>,
  fallback: BoxSize,
): BoxSize {
  const [size, setSize] = useState<BoxSize>(fallback);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) {
      return;
    }

    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize((prev) =>
          prev.width === Math.round(rect.width) &&
          prev.height === Math.round(rect.height)
            ? prev
            : { width: Math.round(rect.width), height: Math.round(rect.height) },
        );
      }
    };

    update();

    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver(update);
      observer.observe(el);
      return () => observer.disconnect();
    }

    return undefined;
  }, [ref]);

  return size;
}
