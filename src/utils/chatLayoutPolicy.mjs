export const CHAT_INLINE_SIDE_MIN_WIDTH = 760;
export const CHAT_HEADER_STACK_MAX_WIDTH = 520;
export const CHAT_TOOLBAR_SCROLL_MAX_WIDTH = 380;
export const CHAT_SINGLE_COLUMN_MAX_WIDTH = 720;

const normalizedWidth = (value) => {
  const width = Number(value);
  return Number.isFinite(width) && width > 0 ? width : Number.POSITIVE_INFINITY;
};

export const resolveChatPaneLayout = (value) => {
  const width = normalizedWidth(value);
  return {
    sidePresentation: width >= CHAT_INLINE_SIDE_MIN_WIDTH ? 'inline' : 'drawer',
    headerPresentation: width <= CHAT_HEADER_STACK_MAX_WIDTH ? 'stacked' : 'inline',
    toolbarPresentation: width <= CHAT_TOOLBAR_SCROLL_MAX_WIDTH ? 'scroll' : 'full'
  };
};

export const resolveChatPageLayout = (value) => ({
  singleColumn: normalizedWidth(value) <= CHAT_SINGLE_COLUMN_MAX_WIDTH
});

export const clampResizableAsideWidth = (value, minWidth, maxWidth, fallbackWidth) => {
  const min = Number(minWidth);
  const max = Number(maxWidth);
  const fallback = Number(fallbackWidth);
  const parsed = Number.parseInt(value, 10);
  const safeMin = Number.isFinite(min) ? min : 0;
  const safeMax = Number.isFinite(max) ? Math.max(safeMin, max) : Number.POSITIVE_INFINITY;
  const safeFallback = Number.isFinite(fallback) ? fallback : safeMin;
  const width = Number.isFinite(parsed) ? parsed : safeFallback;
  return Math.max(safeMin, Math.min(safeMax, width));
};

export const createElementWidthObserver = (element, onWidth) => {
  const target = element && element.$el ? element.$el : element;
  if (!target || typeof target.getBoundingClientRect !== 'function' || typeof onWidth !== 'function') {
    return () => {};
  }

  const measure = () => {
    const rect = target.getBoundingClientRect();
    const width = Math.max(0, Math.round(rect.width));
    if (width > 0) {
      onWidth(width);
    }
  };

  measure();

  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver((entries) => {
      const entry = entries && entries[0];
      const width = entry && entry.contentRect ? entry.contentRect.width : null;
      if (Number.isFinite(width) && width > 0) {
        onWidth(Math.round(width));
      } else {
        measure();
      }
    });
    observer.observe(target);
    return () => observer.disconnect();
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }

  return () => {};
};
