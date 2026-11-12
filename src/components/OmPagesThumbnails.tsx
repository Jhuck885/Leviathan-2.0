'use client';

// Navigation pane, Pages tab: a two-column grid of the book's printed pages, in print order.
// Each thumbnail is the real page: the print DOM laid out as it prints (om-page-layout), the
// part on that page drawn at thumbnail scale in a shadow root with the print CSS. Landscape pages
// show as landscape. Pictures are drawn only near the visible part of the list; the layout is
// redone, debounced, after edits while the tab is open. Print and PDF output do not use this.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { layoutPrintPages, type PageLayout } from '@/lib/om-page-layout';
import { currentPage, gridKey, pageGeometry, thumbLabel, thumbSize, type PageThumb } from '@/lib/om-page-thumbs';

export const PAGES_RELAYOUT_MS = 1200;
const ACTION_BLUE = '#1565A3';

type Props = {
  /** True while the Pages tab shows: layout only runs then. */
  active: boolean;
  /** The book as Generate PDF gets it (buildOmDocumentHtml). Called when a layout starts. */
  getHtml: () => string;
  /** Changes on every edit (any value): the pages are laid out again after PAGES_RELAYOUT_MS. */
  revision: unknown;
  filename: string;
  projectType?: string;
  brandType?: string;
  /** Section in view in the canvas (data-sec number): its page is the current page. */
  currentSec?: string | null;
  /** Go to the page's section (or front matter) in the canvas. */
  onJump: (page: PageThumb) => void;
  /** Thumbnail width of a portrait page, px. */
  thumbWidth?: number;
};

export default function OmPagesThumbnails({ active, getHtml, revision, filename, projectType, brandType, currentSec, onJump, thumbWidth = 110 }: Props) {
  const [layout, setLayout] = useState<PageLayout | null>(null);
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('idle');
  const [focusIdx, setFocusIdx] = useState(0);
  const listRef = useRef<HTMLDivElement | null>(null);
  const getHtmlRef = useRef(getHtml);
  getHtmlRef.current = getHtml;
  const laidOut = useRef<unknown>(Symbol('none'));
  const layoutRef = useRef<PageLayout | null>(null);

  useEffect(() => {
    if (!active || laidOut.current === revision) return;
    let cancelled = false;
    const first = !layoutRef.current;
    const t = window.setTimeout(async () => {
      setState('busy');
      try {
        const next = await layoutPrintPages(getHtmlRef.current(), { filename, projectType, brandType, isCancelled: () => cancelled });
        if (cancelled) {
          next?.dispose();
          return;
        }
        laidOut.current = revision;
        layoutRef.current?.dispose();
        layoutRef.current = next;
        setLayout(next);
        setState('idle');
      } catch (err) {
        console.warn('Page thumbnails: layout failed', err);
        if (!cancelled) setState('error');
      }
    }, first ? 0 : PAGES_RELAYOUT_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [active, revision, filename, projectType, brandType]);

  useEffect(() => () => layoutRef.current?.dispose(), []);

  const pages = useMemo(() => layout?.model.pages ?? [], [layout]);
  const current = currentPage(layout?.model ?? null, currentSec);
  const sheet = useMemo(() => (layout ? makeSheet(layout.css) : null), [layout]);

  useEffect(() => {
    if (focusIdx > pages.length - 1) setFocusIdx(Math.max(0, pages.length - 1));
  }, [pages.length, focusIdx]);

  // Keep the current page in view when it changes (the canvas scrolled to another section).
  useEffect(() => {
    if (!active || current == null) return;
    const el = listRef.current?.querySelector<HTMLElement>(`[data-page="${current}"]`);
    el?.scrollIntoView?.({ block: 'nearest' });
  }, [active, current]);

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const next = gridKey(e.key, focusIdx, pages.length, 2);
      if (next != null) {
        e.preventDefault();
        setFocusIdx(next);
        listRef.current?.querySelector<HTMLElement>(`[data-page="${pages[next].page}"]`)?.focus();
      }
    },
    [focusIdx, pages]
  );

  if (!layout) {
    return (
      <p className="px-3 py-4 text-[12px] text-mci-grey" role="status">
        {state === 'error' ? 'The page layout could not be made. Pages show again after the next edit.' : 'Laying out pages\u2026'}
      </p>
    );
  }

  if (!pages.length) return <p className="px-3 py-4 text-[12px] text-mci-grey">No pages to show.</p>;

  return (
    <div className="px-3 pb-4 pt-2">
      {!layout.model.settled && (
        <p className="mb-2 text-[12px] text-mci-grey">Some page breaks could not be worked out exactly; the TOC page numbers print blank.</p>
      )}
      <span className="sr-only" role="status" aria-live="polite">
        {state === 'busy' ? 'Updating pages' : `${pages.length} pages`}
      </span>
      <div
        ref={listRef}
        role="list"
        aria-label="Pages"
        onKeyDown={onKeyDown}
        className="grid grid-cols-2 items-end gap-x-3 gap-y-4"
        style={{ gridTemplateColumns: `repeat(2, minmax(0, ${thumbWidth}px))`, justifyContent: 'center' }}
      >
        {pages.map((p, i) => (
          <div role="listitem" key={p.page} className="flex flex-col items-center gap-1">
            <button
              type="button"
              data-page={p.page}
              tabIndex={i === focusIdx ? 0 : -1}
              aria-label={thumbLabel(p)}
              aria-current={p.page === current ? 'page' : undefined}
              title={thumbLabel(p)}
              onFocus={() => setFocusIdx(i)}
              onClick={() => {
                setFocusIdx(i);
                onJump(p);
              }}
              className="block rounded-[2px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1565A3] focus-visible:ring-offset-2"
              style={{
                padding: 0,
                lineHeight: 0,
                background: '#fff',
                border: p.page === current ? `2px solid ${ACTION_BLUE}` : '1px solid #E0E0E0',
                margin: p.page === current ? 0 : 1,
              }}
            >
              <PagePicture layout={layout} sheet={sheet} page={p} width={thumbWidth} />
            </button>
            <span
              className={`text-[12px] leading-4 ${p.page === current ? 'font-semibold' : 'text-mci-grey'}`}
              style={p.page === current ? { color: ACTION_BLUE } : undefined}
              aria-current={p.page === current ? 'page' : undefined}
              aria-hidden="true"
            >
              {p.page}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function makeSheet(css: string): CSSStyleSheet | null {
  try {
    const s = new CSSStyleSheet();
    s.replaceSync(css);
    return s;
  } catch {
    return null;
  }
}

function scrollParent(el: HTMLElement | null): HTMLElement | null {
  for (let e = el?.parentElement ?? null; e; e = e.parentElement) {
    const oy = getComputedStyle(e).overflowY;
    if (oy === 'auto' || oy === 'scroll') return e;
  }
  return null;
}

/** One page drawn at thumbnail scale; drawn only while it is near the visible part of the list. */
function PagePicture({ layout, sheet, page, width }: { layout: PageLayout; sheet: CSSStyleSheet | null; page: PageThumb; width: number }) {
  const box = thumbSize(page.landscape, width);
  const g = pageGeometry(page.landscape, page.page === 1);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || typeof IntersectionObserver === 'undefined') {
      setNear(true);
      return;
    }
    const io = new IntersectionObserver((entries) => setNear(entries.some((e) => e.isIntersecting)), {
      root: scrollParent(host),
      rootMargin: '600px 0px',
    });
    io.observe(host);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const g = pageGeometry(page.landscape, page.page === 1);
    const shadow = host.shadowRoot || host.attachShadow({ mode: 'open' });
    while (shadow.firstChild) shadow.removeChild(shadow.firstChild);
    if (!near) return;
    if (sheet) shadow.adoptedStyleSheets = [sheet];
    else {
      const style = document.createElement('style');
      style.textContent = layout.css;
      shadow.appendChild(style);
    }
    const pageEl = document.createElement('div');
    const [mt, mr, mb, ml] = g.margin;
    pageEl.style.cssText = `position:relative;box-sizing:border-box;width:${g.width}px;height:${g.height}px;padding:${mt}px ${mr}px ${mb}px ${ml}px;background:#fff;overflow:hidden;`;
    const root = document.createElement('div');
    root.id = 'om-root';
    root.style.cssText = `width:${g.contentWidth}px !important;max-width:none !important;height:${g.contentHeight}px;margin:0 !important;overflow:hidden;`;
    root.appendChild(layout.pageContent(page.page, document));
    pageEl.appendChild(root);
    if (layout.footRule && page.page > 1) {
      const foot = document.createElement('div');
      foot.style.cssText = `position:absolute;left:${ml}px;right:${mr}px;top:${g.height - mb}px;border-top:${layout.footRule};`;
      pageEl.appendChild(foot);
    }
    shadow.appendChild(pageEl);
  }, [near, layout, sheet, page.page, page.landscape]);

  return (
    <div aria-hidden="true" style={{ width: box.width, height: box.height, overflow: 'hidden', position: 'relative' }}>
      <div
        ref={hostRef}
        data-om-page-picture={page.page}
        style={{ width: g.width, height: g.height, transform: `scale(${box.scale})`, transformOrigin: '0 0', pointerEvents: 'none' }}
      />
    </div>
  );
}
