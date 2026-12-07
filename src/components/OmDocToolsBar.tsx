'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  type SectionTextEntry,
  type SectionSearchHit,
  searchSectionText,
  tokenizeForSpell,
  clearSearchHighlight,
  applySearchHighlight,
} from '@/lib/om-section-text';
import { OM_CMD_BTN } from '@/lib/om-command-btn';
import { OmPopupClose } from './OmPopupClose';
import { useNavPaneFlag } from '@/lib/om-nav-pane-state';

type Props = {
  entries: SectionTextEntry[];
  onJump: (key: string, major: number) => void;
  onJumpHit?: (hit: SectionSearchHit) => void;
  onExpandAll: () => void;
};

type Panel = 'search' | 'spell' | null;

const OPEN_EVENT = 'om-open-doc-tool';

const CLOSE_X =
  'inline-flex items-center justify-center w-7 h-7 rounded text-gray-500 hover:text-mci-charcoal hover:bg-gray-100 text-lg leading-none font-semibold';

/** Fired with the open panel ('search' | 'spell' | null) whenever it changes, so the File menu can show Spell check's state. */
export const OM_DOC_PANEL_EVENT = 'om-doc-tool-panel';

/** Spell check toggles, as the bottom-bar button did on main: opens it, or closes it when it is open. */
export function toggleOmSpellCheck() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: 'spell-toggle' }));
}

export function openOmDocTool(panel: 'search' | 'spell') {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: panel }));
}

/**
 * Document search and spell check (interim, until the navigation pane): a magnifier button in the
 * document strip opens the search field and results in a popover under the strip; the spell panel opens
 * there too (File > Spell check, or openOmDocTool). Ctrl/Cmd+F and Esc work as before. Render it inside
 * the strip, which must be `relative`.
 */
export function OmDocToolsBar({ entries, onJump, onJumpHit, onExpandAll }: Props) {
  const [panel, setPanel] = useState<Panel>(null);
  // With the navigation pane on, search lives in the pane: the strip hides its magnifier and search popover
  // and leaves Ctrl/Cmd+F and openOmDocTool('search') to the pane; spell check stays here.
  const navPane = useNavPaneFlag();
  const navPaneRef = useRef(navPane);
  navPaneRef.current = navPane;
  useEffect(() => {
    window.dispatchEvent(new CustomEvent(OM_DOC_PANEL_EVENT, { detail: panel }));
  }, [panel]);
  const [query, setQuery] = useState('');
  const [activeHit, setActiveHit] = useState(0);

  const hits = useMemo(() => searchSectionText(entries, query), [entries, query]);

  useEffect(() => {
    setActiveHit(0);
  }, [query]);

  useEffect(() => {
    if (panel !== 'search' || !query.trim() || !hits.length) return;
    const hit = hits[activeHit] || hits[0];
    const t = window.setTimeout(() => applySearchHighlight(hit), 60);
    return () => window.clearTimeout(t);
  }, [panel, query, hits, activeHit]);

  useEffect(() => {
    // With the pane on, the highlight belongs to the pane's search; the strip leaves it alone.
    if (navPane) return;
    if (panel !== 'search' || !query.trim()) {
      clearSearchHighlight();
    }
  }, [panel, query, navPane]);

  useEffect(() => {
    let focusTimer = 0;
    const focusSearch = () => {
      window.clearTimeout(focusTimer);
      focusTimer = window.setTimeout(() => {
        document.getElementById('om-document-search')?.focus();
      }, 50);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (navPaneRef.current) setPanel(null);
        else closePanels();
        return;
      }
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key.toLowerCase() === 'f' && !navPaneRef.current) {
        e.preventDefault();
        setPanel('search');
        focusSearch();
      }
    };
    const onOpen = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail === 'spell-toggle') {
        setPanel((p) => (p === 'spell' ? null : 'spell'));
        return;
      }
      if (detail === 'search' && navPaneRef.current) return;
      if (detail === 'search' || detail === 'spell') {
        setPanel(detail);
        if (detail === 'search') focusSearch();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener(OPEN_EVENT, onOpen as EventListener);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener(OPEN_EVENT, onOpen as EventListener);
    };
  }, []);

  const closePanels = () => {
    setQuery('');
    setPanel(null);
    setActiveHit(0);
    if (!navPaneRef.current) clearSearchHighlight();
  };

  const jumpHit = (hit: SectionSearchHit, index: number) => {
    setActiveHit(index);
    setPanel('search');
    if (onJumpHit) onJumpHit(hit);
    else onJump(hit.key, hit.major);
  };

  const goNext = () => {
    if (!hits.length) return;
    jumpHit(hits[(activeHit + 1) % hits.length], (activeHit + 1) % hits.length);
  };

  const goPrev = () => {
    if (!hits.length) return;
    const prev = (activeHit - 1 + hits.length) % hits.length;
    jumpHit(hits[prev], prev);
  };

  const spellRows = useMemo(() => {
    return entries
      .map((e) => {
        const words = tokenizeForSpell(`${e.title} ${e.body}`);
        return { ...e, wordCount: words.length };
      })
      .filter((e) => e.wordCount > 0 || (e.title || '').trim());
  }, [entries]);

  const navBtn =
    'inline-flex items-center justify-center w-8 h-9 rounded border-[1.5px] border-gray-300 bg-white text-mci-charcoal text-sm font-bold hover:border-mci-red hover:text-mci-red disabled:opacity-35 cursor-pointer disabled:cursor-default';

  return (
    <>
      <style>{`
        .om-search-hit,
        .om-xref-hit {
          outline: 2px solid #f59e0b !important;
          outline-offset: 3px;
          border-radius: 6px;
        }
        ::highlight(om-search-word) {
          background-color: #facc15;
          color: #111;
        }
      `}</style>
      {navPane ? null : (
      <button
        type="button"
        aria-label="Search document"
        title="Search document (Ctrl+F)"
        aria-expanded={panel === 'search'}
        onClick={() => {
          if (panel === 'search') closePanels();
          else {
            setPanel('search');
            window.setTimeout(() => document.getElementById('om-document-search')?.focus(), 50);
          }
        }}
        className="inline-flex items-center justify-center w-11 h-11 md:w-8 md:h-8 shrink-0 rounded text-[#4A4A4A] hover:bg-[#EEF4FA] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1565A3]"
      >
        <svg aria-hidden width="16" height="16" viewBox="0 0 16 16" fill="none">
          <circle cx="7" cy="7" r="4.5" stroke="currentColor" strokeWidth="1.6" />
          <path d="M10.5 10.5 14 14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </button>
      )}

      {panel === 'search' && !navPane ? (
        <div className="absolute left-2 right-2 top-full mt-1 z-[70] md:left-auto md:right-3 md:w-[440px] rounded-md border border-gray-200 bg-white shadow-lg flex flex-col max-h-72">
          <div className="flex items-center gap-1 p-2 border-b border-gray-100">
            <input
              id="om-document-search"
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPanel('search');
              }}
              onFocus={() => setPanel('search')}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (e.shiftKey) goPrev();
                  else goNext();
                }
                if (e.key === 'Escape') {
                  closePanels();
                }
              }}
              placeholder="Document Search"
              className="w-full text-sm px-2.5 py-2 h-9 border-[1.5px] border-gray-300 rounded focus:outline-none focus:border-mci-red bg-white"
            />
            <button type="button" title="Previous match" onClick={goPrev} disabled={!hits.length} className={navBtn}>↑</button>
            <button type="button" title="Next match" onClick={goNext} disabled={!hits.length} className={navBtn}>↓</button>
            <OmPopupClose onClick={closePanels} label="Close search" className={CLOSE_X} />
          </div>
          {query.trim() ? (
            <div className="min-h-0 overflow-y-auto">
              {hits.length === 0 ? (
                <p className="text-[12px] text-gray-500 px-3 py-2">No matches in this document.</p>
              ) : (
                <ul className="divide-y divide-gray-100 text-[12px]">
                  {hits.map((h, i) => (
                    <li key={`${h.key}-${h.where}-${h.matchStart}-${i}`}>
                      <button type="button" onClick={() => jumpHit(h, i)} className={`w-full text-left px-3 py-1.5 hover:bg-gray-50 ${i === activeHit ? 'bg-amber-50' : ''}`}>
                        <span className="font-mono text-[11px] font-semibold">{h.sectionNum}</span> {h.title}
                        <div className="text-[11px] text-gray-500 truncate">{h.snippet}</div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}
        </div>
      ) : null}

      {panel === 'spell' ? (
        <div className="absolute left-2 right-2 top-full mt-1 z-[70] md:left-auto md:right-3 md:w-[440px] rounded-md border border-gray-200 bg-white shadow-lg flex max-h-72 overflow-hidden">
            <div className="flex-1 min-w-0 overflow-y-auto p-3">
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <p className="text-[12px] text-gray-700 flex-1">Titles and body across the whole book. Expand, then use browser spell underlines.</p>
                <button type="button" onClick={onExpandAll} className={OM_CMD_BTN}>Expand all</button>
              </div>
              <ul className="divide-y divide-gray-100 text-[12px]">
                {spellRows.map((e) => (
                  <li key={e.key}>
                    <button type="button" onClick={() => onJump(e.key, e.major)} className="w-full text-left px-2 py-1.5 hover:bg-gray-50 flex items-center gap-2">
                      <span className="font-mono text-[11px] font-semibold shrink-0">{e.sectionNum}</span>
                      <span className="truncate flex-1">{e.title || 'Untitled'}</span>
                      <span className="text-[10px] text-gray-600">{e.wordCount} words</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          <div className="shrink-0 w-9 border-l border-gray-100 bg-white flex items-start justify-center pt-1.5">
            <OmPopupClose onClick={closePanels} label="Close spell check" className={CLOSE_X} />
          </div>
        </div>
      ) : null}
    </>
  );
}
