'use client';

// Word-style Navigation pane for the O&M Builder (OM_NAV_PANE_ENABLED in om-nav-pane.ts, on).
// Docked left pane at 1024px and up, overlay at 768-1023px, drawer on phones. Search sits at the
// top; Headings is the section tree, Pages the printed pages (OmPagesThumbnails), Results the hits.
// It reuses the builder's search (searchSectionText / applySearchHighlight) and the
// cross-reference jump; nothing here prints (print:hidden).

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { goToSearchHit, useSectionSearchEntries } from '@/lib/om-section-search';
import { useXrefContext } from './om-xref-context';
import type { CustomSection } from './OmSectionInsert';
import type { FixedSection } from '@/lib/om-template';
import type { SectionOverrides } from '@/lib/om-section-overrides';
import type { MediaMap } from '@/lib/om-media';
import type { OmCoverData, RevisionRow } from '@/lib/om-front-matter';
import {
  applySearchHighlight,
  flashCanvasSection,
  clearSearchHighlight,
  searchSectionText,
  type SectionSearchHit,
} from '@/lib/om-section-text';
import { OM_CANVAS_MAX_PX } from './OmLandscapeBadge';
import OmPagesThumbnails from './OmPagesThumbnails';
import { printFilename } from '@/lib/om-page-layout';
import { frontMatterKeys, secForTarget, targetForSec, type PageThumb } from '@/lib/om-page-thumbs';
import {
  NAV_W_STEP,
  ancestorsOf,
  buildHeadingTree,
  canvasKeyFor,
  clampNavWidth,
  currentHeadingId,
  hitHeading,
  hitsInDocumentOrder,
  navPaneMode,
  parentIds,
  splitSnippet,
  stepResult,
  treeKey,
  visibleRows,
  type NavPaneMode,
} from '@/lib/om-nav-pane';
import {
  NAV_PANE_ID,
  NAV_TOGGLE_ID,
  initNavPaneState,
  readNavWidth,
  setNavPaneOpen,
  useNavPaneOpen,
  writeNavWidth,
} from '@/lib/om-nav-pane-state';

/** Same event as openOmDocTool() in OmDocToolsBar. */
const OPEN_EVENT = 'om-open-doc-tool';

/** Keys that scroll the page (when focus is not in a text field). */
const SCROLL_KEYS = new Set(['PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown', ' ', 'Spacebar']);
export const NAV_SEARCH_ID = 'om-nav-search';
export const CANVAS_ROOT_ID = 'om-canvas-root';

const INK = 'text-[#1C1C1C]';
const BLUE = '#1565A3';
const FOCUS =
  'focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#1565A3]';

type Tab = 'headings' | 'pages' | 'results';
const TABS: Tab[] = ['headings', 'pages', 'results'];

const cssEscape = (v: string) =>
  typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(v) : v.replace(/["\\]/g, '\\$&');

type Props = {
  fixed: FixedSection[];
  fields: Record<string, string>;
  customSections: Record<number, CustomSection[]>;
  sectionOverrides: SectionOverrides;
  sectionGroups: { major: number; subs: { key: string }[] }[];
  mediaMap?: MediaMap;
  cover?: OmCoverData | null;
  revisionRows?: RevisionRow[];
  documentNumber?: string;
  setOpenMajors: React.Dispatch<React.SetStateAction<Record<number, boolean>>>;
  setOpenSubs: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  /** The book as Generate PDF gets it, for the Pages tab (off when absent). */
  buildPreviewHTML?: () => string;
  projectType?: string;
  brandType?: string;
};

function useViewportMode(): NavPaneMode {
  const [mode, setMode] = useState<NavPaneMode>('docked');
  useEffect(() => {
    const on = () => setMode(navPaneMode(window.innerWidth));
    on();
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return mode;
}

/** Opens the pane and puts the caret in its search field (Ctrl/Cmd+F, openOmDocTool('search')). */
export function openNavPaneSearch() {
  if (typeof window === 'undefined') return;
  setNavPaneOpen(true, navPaneMode(window.innerWidth) === 'docked');
  window.setTimeout(() => {
    const el = document.getElementById(NAV_SEARCH_ID) as HTMLInputElement | null;
    el?.focus();
    el?.select();
  }, 30);
}

/** The pane's toggle, at the left of the document strip before File. */
export function OmNavPaneToggle({ className }: { className?: string }) {
  const open = useNavPaneOpen();
  return (
    <button
      type="button"
      id={NAV_TOGGLE_ID}
      aria-label="Navigation pane"
      title="Navigation pane (Ctrl+F to search)"
      aria-expanded={open}
      aria-controls={NAV_PANE_ID}
      onClick={() => setNavPaneOpen(!open, navPaneMode(window.innerWidth) === 'docked')}
      className={
        className ||
        // Closed: ghost, like the File trigger (no border, no fill). Open: the bordered action-soft look.
        `inline-flex items-center justify-center w-11 h-11 md:w-8 md:h-8 shrink-0 rounded border-[1.5px] ${
          open
            ? 'border-[#1565A3] text-[#1565A3] bg-[#EEF4FA]'
            : 'border-transparent text-[#4A4A4A] bg-transparent hover:bg-[#EEF4FA]'
        } ${FOCUS}`
      }
    >
      <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <rect x="2.5" y="3.5" width="15" height="13" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
        <path d="M7.5 3.5v13" stroke="currentColor" strokeWidth="1.5" />
        <path d="M4.5 7h1.5M4.5 9.5h1.5M4.5 12h1.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
      </svg>
    </button>
  );
}

/** Top under sticky chrome (app header, unsaved strip, Master RO bar, document strip). */
function useChromeOffsets(open: boolean): { top: number; bottom: number } {
  const [off, setOff] = useState({ top: 56, bottom: 0 });
  useLayoutEffect(() => {
    if (!open) return;
    const measure = () => {
      // Prefer the strip's bottom so bars stacked above it (RO bar, amber unsaved) are included.
      const strip = document.getElementById('om-doc-strip');
      const header = document.querySelector('header');
      const top = strip
        ? strip.getBoundingClientRect().bottom
        : header
          ? header.getBoundingClientRect().bottom
          : 56;
      setOff((p) => (p.top === top ? p : { top, bottom: 0 }));
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    const watch = () => {
      [
        document.querySelector('header'),
        document.getElementById('om-doc-strip'),
        document.querySelector('[data-testid="master-readonly-bar"]'),
        document.querySelector('[data-testid="om-unsaved-strip"]'),
        document.querySelector('[data-testid="om-superseded-readonly"]'),
      ].forEach((el) => {
        if (el && ro) ro.observe(el);
      });
      measure();
    };
    watch();
    const mo = typeof MutationObserver !== 'undefined' ? new MutationObserver(watch) : null;
    mo?.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('resize', measure);
    return () => {
      ro?.disconnect();
      mo?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [open]);
  return off;
}

export function OmNavPane({
  fixed,
  fields,
  customSections,
  sectionOverrides,
  sectionGroups,
  mediaMap,
  cover,
  revisionRows,
  documentNumber,
  setOpenMajors,
  setOpenSubs,
  buildPreviewHTML,
  projectType,
  brandType,
}: Props) {
  const xref = useXrefContext();
  const open = useNavPaneOpen();
  const mode = useViewportMode();
  const docked = mode === 'docked';
  const { top, bottom } = useChromeOffsets(open);
  const [width, setWidth] = useState(280);
  const [tab, setTab] = useState<Tab>('headings');
  const prevTab = useRef<Tab>('headings');
  const [query, setQuery] = useState('');
  const [activeHit, setActiveHit] = useState(0);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [current, setCurrent] = useState<string | null>(null);
  const [focusedRow, setFocusedRow] = useState<string | null>(null);
  const paneRef = useRef<HTMLElement | null>(null);
  const treeRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const spyPausedUntil = useRef(0);
  const pinned = useRef<string | null>(null);
  const opener = useRef<HTMLElement | null>(null);

  useEffect(() => {
    initNavPaneState();
    setWidth(readNavWidth());
  }, []);

  // ---- Search (the bar's search, moved up here) ----
  const entries = useSectionSearchEntries({
    fixed,
    fields,
    customSections,
    sectionOverrides,
    sectionGroups,
    mediaMap,
    cover,
    revisionRows,
    documentNumber,
  });

  const hits = useMemo(() => hitsInDocumentOrder(searchSectionText(entries, query)), [entries, query]);
  const searching = query.trim().length > 0;

  useEffect(() => setActiveHit(0), [query]);

  useEffect(() => {
    if (!searching || !hits.length) return;
    const hit = hits[activeHit] || hits[0];
    const t = window.setTimeout(() => applySearchHighlight(hit), 60);
    return () => window.clearTimeout(t);
  }, [searching, hits, activeHit]);

  useEffect(() => {
    if (!searching) clearSearchHighlight();
  }, [searching]);

  useEffect(() => () => clearSearchHighlight(), []);

  const closeTransient = useCallback(() => {
    if (!docked) setNavPaneOpen(false, false);
  }, [docked]);

  const goHit = useCallback(
    (hit: SectionSearchHit, index: number) => {
      setActiveHit(index);
      goToSearchHit(hit, sectionGroups, setOpenMajors, setOpenSubs);
    },
    [sectionGroups, setOpenMajors, setOpenSubs]
  );

  const step = useCallback(
    (dir: 1 | -1) => {
      if (!hits.length) return;
      const i = stepResult(activeHit, hits.length, dir);
      goHit(hits[i], i);
    },
    [hits, activeHit, goHit]
  );

  const onQuery = (v: string) => {
    const had = query.trim().length > 0;
    const has = v.trim().length > 0;
    if (!had && has) {
      prevTab.current = tab;
      setTab('results');
    }
    if (had && !has) setTab(prevTab.current);
    setQuery(v);
  };

  const focusCanvas = () => {
    const root = document.getElementById(CANVAS_ROOT_ID);
    if (!docked) setNavPaneOpen(false, false);
    if (!root) return;
    // Focusable only for this hand-off, so clicks in the canvas behave as before.
    if (!root.hasAttribute('tabindex')) {
      root.setAttribute('tabindex', '-1');
      root.addEventListener('blur', () => root.removeAttribute('tabindex'), { once: true });
    }
    root.focus({ preventScroll: true });
  };

  const onSearchKey = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === 'F3') {
      e.preventDefault();
      step(e.shiftKey ? -1 : 1);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (query) onQuery('');
      else focusCanvas();
    }
  };

  // Ctrl/Cmd+F and openOmDocTool('search') open the pane's search; F3 steps through results.
  const stepRef = useRef(step);
  stepRef.current = step;
  const searchingRef = useRef(searching);
  searchingRef.current = searching;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        opener.current = document.activeElement as HTMLElement | null;
        openNavPaneSearch();
      } else if (e.key === 'F3' && searchingRef.current) {
        // In the search box its own handler has already stepped.
        if (e.defaultPrevented || (e.target as Element | null)?.id === NAV_SEARCH_ID) return;
        e.preventDefault();
        stepRef.current(e.shiftKey ? -1 : 1);
      }
    };
    const onOpen = (e: Event) => {
      if ((e as CustomEvent).detail === 'search') {
        opener.current = document.activeElement as HTMLElement | null;
        openNavPaneSearch();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener(OPEN_EVENT, onOpen as EventListener);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener(OPEN_EVENT, onOpen as EventListener);
    };
  }, []);

  // ---- Headings ----
  const targets = useMemo(() => xref?.targets ?? [], [xref?.targets]);
  const tree = useMemo(() => buildHeadingTree(targets), [targets]);
  const rows = useMemo(() => visibleRows(tree, collapsed), [tree, collapsed]);
  const allParents = useMemo(() => parentIds(tree), [tree]);
  const anyExpanded = allParents.some((id) => !collapsed.has(id));

  // The row to mark: the section in view, or its nearest shown ancestor when it is folded away.
  const shownCurrent = useMemo(() => {
    if (!current) return null;
    if (rows.some((r) => r.node.id === current)) return current;
    return ancestorsOf(tree, current).find((id) => rows.some((r) => r.node.id === id)) || null;
  }, [current, rows, tree]);

  // Scroll spy: follows the canvas while the pane is open.
  useEffect(() => {
    if (!open) return;
    const ids = targets.map((t) => t.id);
    let raf = 0;
    const run = () => {
      raf = 0;
      if (Date.now() < spyPausedUntil.current) return;
      const topOf = (tid: string) => {
        const el = document.getElementById('om-sec-' + canvasKeyFor(tid));
        return el ? el.getBoundingClientRect().top : null;
      };
      const found = currentHeadingId(ids, topOf, top + 72);
      // A clicked heading stays marked until the user scrolls by hand when its canvas card starts
      // with its first subsection, or when it sits near the end of the document, on screen, and
      // the page cannot scroll any further to bring it up.
      const pin = pinned.current;
      const keep = (p: string) => {
        if (ancestorsOf(tree, found!).includes(p)) return true;
        // A top-level heading jump lands its card's "Section n" bar under the strip; while the bar
        // is still up there, the section is the one being read.
        const el = document.getElementById('om-sec-' + canvasKeyFor(p));
        const card = el?.closest('[data-om-major]');
        const bar = card && card.querySelector('[id^="om-sec-"]') === el ? card.querySelector(':scope > [data-om-major-bar]') : null;
        if (bar) {
          const barTop = bar.getBoundingClientRect().top;
          if (barTop >= top - 1 && barTop < top + 72) return true;
        }
        const root = document.documentElement;
        if (window.innerHeight + window.scrollY < root.scrollHeight - 2) return false;
        const pinTop = topOf(p);
        return pinTop !== null && pinTop >= top && pinTop < window.innerHeight;
      };
      const id = pin && found && found !== pin && keep(pin) ? pin : found;
      setCurrent(id);
    };
    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(run);
    };
    const unpin = () => {
      pinned.current = null;
    };
    // Scrolling by hand also means the keyboard (outside a text field) and the page scrollbar.
    const onKeyScroll = (e: KeyboardEvent) => {
      if (!SCROLL_KEYS.has(e.key) || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t instanceof Node && paneRef.current?.contains(t)) return;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(t.tagName) || t.closest?.('[role="menu"],[role="listbox"],[role="tree"],[role="dialog"]'))) return;
      unpin();
    };
    const onPointer = (e: PointerEvent | MouseEvent) => {
      const root = document.documentElement;
      if (e.target === root || e.clientX >= root.clientWidth || e.clientY >= root.clientHeight) unpin();
    };
    run();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('wheel', unpin, { passive: true });
    window.addEventListener('touchmove', unpin, { passive: true });
    window.addEventListener('keydown', onKeyScroll);
    window.addEventListener('mousedown', onPointer, true);
    return () => {
      window.removeEventListener('wheel', unpin);
      window.removeEventListener('touchmove', unpin);
      window.removeEventListener('keydown', onKeyScroll);
      window.removeEventListener('mousedown', onPointer, true);
      window.removeEventListener('scroll', onScroll);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [open, targets, top, tree]);

  // Keep the marked row in view inside the pane.
  useEffect(() => {
    if (!open || tab !== 'headings' || !shownCurrent || !treeRef.current) return;
    const row = treeRef.current.querySelector<HTMLElement>(`[data-nav-id="${cssEscape(shownCurrent)}"]`);
    row?.scrollIntoView?.({ block: 'nearest' });
  }, [open, tab, shownCurrent]);

  const goHeading = useCallback(
    (id: string, opts: { bar?: boolean } = {}) => {
      setCurrent(id);
      setFocusedRow(id);
      spyPausedUntil.current = Date.now() + 900;
      pinned.current = id;
      // Only search results get the amber outline; a heading or page click just scrolls there.
      xref?.jump?.(id, opts.bar ? { outline: false, bar: true } : { outline: false });
      closeTransient();
    },
    [xref, closeTransient]
  );
  // A top-level heading row (2.0, 3.0, ...) lands its section's dark "Section n" bar under the strip.
  const goRow = useCallback((id: string) => goHeading(id, { bar: tree.some((n) => n.id === id) }), [goHeading, tree]);

  // Pages tab: laid out again (debounced) whenever the book changes.
  const pagesRevision = useMemo(
    () => ({}),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fixed, fields, customSections, sectionOverrides, mediaMap, cover, revisionRows]
  );
  const goPage = useCallback(
    (p: PageThumb) => {
      const id = targetForSec(p.sec, targets);
      if (id) {
        goHeading(id);
        return;
      }
      const keys = frontMatterKeys(p.kind);
      if (keys.length && flashCanvasSection(keys, 3000, { outline: false })) closeTransient();
    },
    [targets, goHeading, closeTransient]
  );

  const toggleRow = (id: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const rovingRow = focusedRow && rows.some((r) => r.node.id === focusedRow) ? focusedRow : shownCurrent || rows[0]?.node.id || null;

  const onTreeKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!rovingRow) return;
    const r = treeKey(e.key, rows, rovingRow, collapsed);
    if (!r) return;
    e.preventDefault();
    if ('focus' in r) {
      setFocusedRow(r.focus);
      window.requestAnimationFrame(() =>
        treeRef.current?.querySelector<HTMLElement>(`[data-nav-id="${cssEscape(r.focus)}"]`)?.focus()
      );
    } else if ('expand' in r) toggleRow(r.expand);
    else if ('collapse' in r) toggleRow(r.collapse);
    else if ('go' in r) goRow(r.go);
  };

  // ---- Tabs ----
  const onTabKey = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const tabs = buildPreviewHTML ? TABS : TABS.filter((t) => t !== 'pages');
    const at = tabs.indexOf(tab);
    const next: Tab = tabs[(at + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
    setTab(next);
    tabRefs.current[next]?.focus();
  };

  // ---- Overlay / drawer: scrim, focus trap, swipe, focus return ----
  const close = useCallback(() => {
    const inside = paneRef.current?.contains(document.activeElement);
    setNavPaneOpen(false, docked);
    if (inside || !docked) {
      const from = opener.current;
      window.setTimeout(() => {
        // Back to where the pane was opened from; the toggle when that was the page itself, is gone, or cannot take focus.
        const back = !!from && from.isConnected && from !== document.body && from !== document.documentElement;
        if (back) from.focus();
        if (!back || document.activeElement !== from) document.getElementById(NAV_TOGGLE_ID)?.focus();
      }, 0);
    }
  }, [docked]);

  useEffect(() => {
    if (open && !docked && !paneRef.current?.contains(document.activeElement)) {
      if (!opener.current) opener.current = document.activeElement as HTMLElement | null;
      window.setTimeout(() => {
        if (!paneRef.current?.contains(document.activeElement)) paneRef.current?.querySelector<HTMLElement>('input,button')?.focus();
      }, 30);
    }
    if (!open) opener.current = null;
  }, [open, docked]);

  const onPaneKey = (e: ReactKeyboardEvent<HTMLElement>) => {
    if (docked) return;
    if (e.key === 'Escape' && !(e.target instanceof HTMLInputElement && query)) {
      e.preventDefault();
      close();
      return;
    }
    if (e.key !== 'Tab' || !paneRef.current) return;
    const items = Array.from(
      paneRef.current.querySelectorAll<HTMLElement>('input,button:not([disabled]),[tabindex="0"]')
    ).filter((el) => el.offsetParent !== null || el === document.activeElement);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const touchX = useRef<number | null>(null);

  // ---- Docked: the canvas narrows beside the pane ----
  useEffect(() => {
    const rootStyle = document.documentElement.style;
    if (open && docked) {
      rootStyle.setProperty('--om-nav-pad', `${width}px`);
      // The canvas column centres in the room beside the pane (its auto margin, plus the pane).
      rootStyle.setProperty('--om-nav-ml', `calc(${width}px + max(0px, (100% - ${width}px - ${OM_CANVAS_MAX_PX}px) / 2))`);
    } else {
      rootStyle.removeProperty('--om-nav-pad');
      rootStyle.removeProperty('--om-nav-ml');
    }
    return () => {
      rootStyle.removeProperty('--om-nav-pad');
      rootStyle.removeProperty('--om-nav-ml');
    };
  }, [open, docked, width]);

  // ---- Resize handle ----
  const drag = useRef<{ x: number; w: number } | null>(null);
  const onHandleDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    drag.current = { x: e.clientX, w: width };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onHandleMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    setWidth(clampNavWidth(drag.current.w + e.clientX - drag.current.x));
  };
  const onHandleUp = () => {
    if (!drag.current) return;
    drag.current = null;
    writeNavWidth(width);
  };
  const onHandleKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const w = clampNavWidth(width + (e.key === 'ArrowRight' ? NAV_W_STEP : -NAV_W_STEP));
    setWidth(w);
    writeNavWidth(w);
  };

  if (!open) return null;

  const paneWidth = mode === 'drawer' ? 'min(85vw, 360px)' : `${width}px`;
  const frame =
    mode === 'drawer'
      ? { top: 0, bottom: 0 }
      : { top, bottom };

  return (
    <>
      {!docked ? (
        <div
          aria-hidden="true"
          data-testid="om-nav-scrim"
          onClick={close}
          className={`print:hidden fixed inset-0 bg-black/20 ${mode === 'drawer' ? 'z-[70]' : 'z-[45]'}`}
        />
      ) : null}
      <nav
        id={NAV_PANE_ID}
        ref={paneRef}
        aria-label="Document navigation"
        aria-modal={mode === 'drawer' ? true : undefined}
        role={mode === 'drawer' ? 'dialog' : undefined}
        data-mode={mode}
        onKeyDown={onPaneKey}
        onTouchStart={(e) => (touchX.current = e.touches[0]?.clientX ?? null)}
        onTouchEnd={(e) => {
          const x0 = touchX.current;
          touchX.current = null;
          const x1 = e.changedTouches[0]?.clientX;
          if (!docked && x0 !== null && x1 !== undefined && x0 - x1 > 60) close();
        }}
        style={{ ...frame, width: paneWidth }}
        className={`print:hidden fixed left-0 flex flex-col bg-white border-r border-[#E0E0E0] ${
          mode === 'drawer' ? 'z-[71] shadow-xl' : mode === 'overlay' ? 'z-[46] shadow-[2px_0_8px_rgba(0,0,0,0.12)]' : 'z-[40]'
        }`}
      >
        {/* Title row */}
        <div className="h-10 shrink-0 flex items-center justify-between pl-3 pr-2">
          <h2 className={`text-[14px] font-semibold ${INK}`}>Navigation</h2>
          <button
            type="button"
            onClick={close}
            aria-label="Close navigation pane"
            title="Close"
            className={`inline-flex items-center justify-center w-6 h-6 rounded text-[#4A4A4A] hover:bg-gray-100 hover:text-[#1C1C1C] text-lg leading-none ${FOCUS}`}
          >
            ×
          </button>
        </div>

        {/* Search */}
        <div className="px-3 shrink-0">
          <div className="relative">
            <svg className="absolute left-2 top-1/2 -translate-y-1/2 text-[#4A4A4A]" width="14" height="14" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <circle cx="8.5" cy="8.5" r="5.5" stroke="currentColor" strokeWidth="1.8" />
              <path d="M13 13l4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
            <input
              id={NAV_SEARCH_ID}
              type="text"
              role="searchbox"
              aria-label="Search document"
              placeholder="Search document"
              value={query}
              onChange={(e) => onQuery(e.target.value)}
              onKeyDown={onSearchKey}
              autoComplete="off"
              spellCheck={false}
              className={`w-full h-8 pl-7 ${query ? 'pr-7' : 'pr-2'} text-[13px] ${INK} border border-[#C8C8C8] rounded bg-white placeholder:text-[#4A4A4A] focus:outline-none focus:border-[#1565A3] focus:ring-1 focus:ring-[#1565A3]`}
            />
            {query ? (
              <button
                type="button"
                aria-label="Clear search"
                title="Clear search"
                onClick={() => {
                  onQuery('');
                  document.getElementById(NAV_SEARCH_ID)?.focus();
                }}
                className={`absolute right-1 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-6 h-6 rounded text-[#4A4A4A] hover:text-[#1C1C1C] ${FOCUS}`}
              >
                ×
              </button>
            ) : null}
          </div>
          <div className="min-h-[28px] flex items-center justify-between">
            <span aria-live="polite" className="text-[12px] text-[#4A4A4A]">
              {searching ? (hits.length ? `Result ${activeHit + 1} of ${hits.length}` : 'No results') : ''}
            </span>
            {searching ? (
              <span className="flex items-center">
                <button type="button" aria-label="Previous result" title="Previous result (Shift+Enter)" disabled={!hits.length} onClick={() => step(-1)} className={`w-6 h-6 inline-flex items-center justify-center rounded text-[#4A4A4A] hover:bg-gray-100 disabled:opacity-35 ${FOCUS}`}>
                  ↑
                </button>
                <button type="button" aria-label="Next result" title="Next result (Enter)" disabled={!hits.length} onClick={() => step(1)} className={`w-6 h-6 inline-flex items-center justify-center rounded text-[#4A4A4A] hover:bg-gray-100 disabled:opacity-35 ${FOCUS}`}>
                  ↓
                </button>
              </span>
            ) : null}
          </div>
        </div>

        {/* Tabs */}
        <div role="tablist" aria-label="Navigation views" className="shrink-0 flex gap-4 px-3 border-b border-[#E0E0E0]">
          {(
            [
              ['headings', 'Headings'],
              ['pages', 'Pages'],
              ['results', 'Results'],
            ] as const
          ).map(([key, label]) => {
            if (key === 'pages' && !buildPreviewHTML) {
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={false}
                  aria-disabled="true"
                  tabIndex={-1}
                  title="Page thumbnails come in the next update"
                  className="h-8 text-[13px] font-medium text-[#A0A0A0] border-b-2 border-transparent cursor-default"
                >
                  {label}
                </button>
              );
            }
            const active = tab === key;
            return (
              <button
                key={key}
                ref={(el) => {
                  tabRefs.current[key] = el;
                }}
                type="button"
                role="tab"
                id={`om-nav-tab-${key}`}
                aria-selected={active}
                aria-controls={`om-nav-panel-${key}`}
                tabIndex={active ? 0 : -1}
                onClick={() => setTab(key)}
                onKeyDown={onTabKey}
                className={`h-8 text-[13px] font-medium border-b-2 -mb-px ${
                  active ? `${INK} border-[#1565A3]` : 'text-[#4A4A4A] border-transparent hover:text-[#1C1C1C]'
                } ${FOCUS}`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Headings */}
        {tab === 'headings' ? (
          <div id="om-nav-panel-headings" role="tabpanel" aria-labelledby="om-nav-tab-headings" className="flex-1 min-h-0 flex flex-col">
            {allParents.length ? (
              <div className="shrink-0 flex justify-end px-3 pt-1">
                <button
                  type="button"
                  onClick={() => setCollapsed(anyExpanded ? new Set(allParents) : new Set())}
                  className={`text-[12px] text-[#4A4A4A] hover:text-[#1C1C1C] hover:underline min-h-[24px] px-1 rounded ${FOCUS}`}
                >
                  {anyExpanded ? 'Collapse all' : 'Expand all'}
                </button>
              </div>
            ) : null}
            <div ref={treeRef} role="tree" aria-label="Headings" onKeyDown={onTreeKey} className="flex-1 min-h-0 overflow-y-auto py-1">
              {rows.length === 0 ? <p className="px-3 py-2 text-[13px] text-[#4A4A4A]">No headings yet.</p> : null}
              {rows.map(({ node, depth }) => {
                const isCurrent = node.id === shownCurrent;
                const hasKids = node.children.length > 0;
                const isOpen = hasKids && !collapsed.has(node.id);
                return (
                  <div
                    key={node.id}
                    role="treeitem"
                    data-nav-id={node.id}
                    aria-level={depth + 1}
                    aria-expanded={hasKids ? isOpen : undefined}
                    aria-selected={isCurrent}
                    aria-current={isCurrent ? 'location' : undefined}
                    tabIndex={node.id === rovingRow ? 0 : -1}
                    title={node.label}
                    onFocus={() => setFocusedRow(node.id)}
                    onClick={() => goRow(node.id)}
                    style={{ paddingLeft: 8 + depth * 16, ...(isCurrent ? { boxShadow: `inset 2px 0 0 ${BLUE}` } : null) }}
                    className={`h-7 flex items-center gap-1 pr-3 cursor-pointer text-[13px] ${INK} ${
                      depth === 0 ? 'font-medium' : 'font-normal'
                    } ${isCurrent ? 'bg-[#EEF4FA]' : 'hover:bg-[#F3F3F3]'} ${FOCUS}`}
                  >
                    <span
                      aria-hidden="true"
                      onClick={(e) => {
                        if (!hasKids) return;
                        e.stopPropagation();
                        toggleRow(node.id);
                      }}
                      className={`shrink-0 w-4 h-4 inline-flex items-center justify-center text-[10px] text-[#4A4A4A] ${hasKids ? 'hover:text-[#1C1C1C]' : ''}`}
                    >
                      {hasKids ? (isOpen ? '▾' : '▸') : ''}
                    </span>
                    <span className="truncate">{node.label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        {/* Pages */}
        {buildPreviewHTML ? (
          <div
            id="om-nav-panel-pages"
            role="tabpanel"
            aria-labelledby="om-nav-tab-pages"
            hidden={tab !== 'pages'}
            className={tab === 'pages' ? 'flex-1 min-h-0 overflow-y-auto' : 'hidden'}
          >
            <OmPagesThumbnails
              active={open && tab === 'pages'}
              getHtml={buildPreviewHTML}
              revision={pagesRevision}
              filename={printFilename(documentNumber)}
              projectType={projectType}
              brandType={brandType}
              currentSec={secForTarget(current, targets)}
              onJump={goPage}
            />
          </div>
        ) : null}

        {/* Results */}
        {tab === 'results' ? (
          <div id="om-nav-panel-results" role="tabpanel" aria-labelledby="om-nav-tab-results" className="flex-1 min-h-0 overflow-y-auto">
            {!searching ? (
              <p className="px-3 py-3 text-[13px] text-[#4A4A4A]">Search the document to see results here.</p>
            ) : hits.length === 0 ? (
              <p className="px-3 py-3 text-[13px] text-[#4A4A4A]">No results for &ldquo;{query.trim()}&rdquo;.</p>
            ) : (
              <ul className="divide-y divide-[#E0E0E0]">
                {hits.map((h, i) => {
                  const isCurrent = i === activeHit;
                  const parts = splitSnippet(h.snippet, h.matchText || query.trim());
                  return (
                    <li key={`${h.key}-${h.where}-${h.matchStart}-${i}`}>
                      <button
                        type="button"
                        aria-current={isCurrent ? 'true' : undefined}
                        onClick={() => {
                          goHit(h, i);
                          closeTransient();
                        }}
                        style={isCurrent ? { boxShadow: `inset 2px 0 0 ${BLUE}` } : undefined}
                        className={`w-full text-left px-3 py-2 ${isCurrent ? 'bg-[#EEF4FA]' : 'hover:bg-[#F3F3F3]'} ${FOCUS}`}
                      >
                        <span className="block text-[12px] text-[#4A4A4A] truncate">{hitHeading(h)}</span>
                        <span className={`block text-[13px] ${INK} line-clamp-2 break-words`}>
                          {parts.before}
                          {parts.match ? <strong className="font-semibold">{parts.match}</strong> : null}
                          {parts.after}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        ) : null}

        {docked ? (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize navigation pane"
            aria-valuemin={240}
            aria-valuemax={400}
            aria-valuenow={width}
            tabIndex={0}
            onPointerDown={onHandleDown}
            onPointerMove={onHandleMove}
            onPointerUp={onHandleUp}
            onKeyDown={onHandleKey}
            className={`absolute top-0 -right-[2px] h-full w-1 cursor-col-resize hover:bg-[#1565A3]/30 ${FOCUS}`}
          />
        ) : null}
      </nav>
    </>
  );
}
