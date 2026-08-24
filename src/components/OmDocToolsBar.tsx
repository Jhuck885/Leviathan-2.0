'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  type SectionTextEntry,
  type SectionSearchHit,
  searchSectionText,
  tokenizeForSpell,
} from '@/lib/om-section-text';

type Props = {
  entries: SectionTextEntry[];
  onJump: (key: string, major: number) => void;
  /** Full hit with offsets — selects and highlights the matched word */
  onJumpHit?: (hit: SectionSearchHit) => void;
  onExpandAll: () => void;
  children?: ReactNode;
};

type Panel = 'search' | 'spell' | null;

const OPEN_EVENT = 'om-open-doc-tool';

export function openOmDocTool(panel: 'search' | 'spell') {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: panel }));
}

export function OmDocToolsBar({ entries, onJump, onJumpHit, onExpandAll, children }: Props) {
  const [panel, setPanel] = useState<Panel>(null);
  const [query, setQuery] = useState('');
  const [activeHit, setActiveHit] = useState(0);

  const hits = useMemo(() => searchSectionText(entries, query), [entries, query]);

  useEffect(() => {
    setActiveHit(0);
  }, [query]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setPanel('search');
        window.setTimeout(() => {
          document.getElementById('om-document-search')?.focus();
        }, 50);
      }
    };
    const onOpen = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail === 'search' || detail === 'spell') {
        setPanel(detail);
        if (detail === 'search') {
          window.setTimeout(() => {
            document.getElementById('om-document-search')?.focus();
          }, 50);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener(OPEN_EVENT, onOpen as EventListener);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener(OPEN_EVENT, onOpen as EventListener);
    };
  }, []);

  const jumpHit = (hit: SectionSearchHit, index: number) => {
    setActiveHit(index);
    setPanel('search');
    if (onJumpHit) onJumpHit(hit);
    else onJump(hit.key, hit.major);
  };

  const goNext = () => {
    if (!hits.length) return;
    const next = (activeHit + 1) % hits.length;
    jumpHit(hits[next], next);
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

  const openSpell = () => {
    setPanel((cur) => (cur === 'spell' ? null : 'spell'));
  };

  const navBtn =
    'inline-flex items-center justify-center w-9 h-9 rounded border-[1.5px] border-gray-300 bg-white text-mci-charcoal text-sm font-bold hover:border-mci-red hover:text-mci-red disabled:opacity-35 disabled:hover:border-gray-300 disabled:hover:text-mci-charcoal cursor-pointer disabled:cursor-default';

  return (
    <div className="fixed bottom-0 left-0 right-0 z-[60]">
      {/* Global highlight style for active search match */}
      <style>{`
        .om-search-hit {
          outline: 2px solid #f59e0b !important;
          outline-offset: 3px;
          background-color: rgba(254, 243, 199, 0.55) !important;
          border-radius: 6px;
          transition: outline 0.15s ease, background-color 0.15s ease;
        }
        .om-search-hit textarea::selection {
          background: #fbbf24;
          color: #1c1c1c;
        }
      `}</style>

      {panel === 'search' && query.trim() ? (
        <div className="max-w-[960px] mx-auto px-3.5">
          <div className="mb-1 rounded-t-md border border-b-0 border-gray-200 bg-white shadow-lg max-h-52 overflow-y-auto">
            {hits.length === 0 ? (
              <p className="text-[12px] text-gray-500 px-3 py-2">No matches in Level 1–3 sections.</p>
            ) : (
              <ul className="divide-y divide-gray-100 text-[12px]">
                {hits.map((h, i) => (
                  <li key={`${h.key}-${h.where}-${h.matchStart}-${i}`}>
                    <button
                      type="button"
                      onClick={() => jumpHit(h, i)}
                      className={`w-full text-left px-3 py-1.5 hover:bg-gray-50 ${i === activeHit ? 'bg-amber-50' : ''}`}
                    >
                      <span className="font-mono text-[11px] font-semibold text-mci-charcoal">{h.sectionNum}</span>{' '}
                      <span className="text-gray-700">{h.title}</span>{' '}
                      <span className="text-[10px] uppercase text-gray-400">{h.where}</span>
                      <div className="text-[11px] text-gray-500 truncate">{h.snippet}</div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : null}

      {panel === 'spell' ? (
        <div className="max-w-[960px] mx-auto px-3.5">
          <div className="mb-1 rounded-t-md border border-b-0 border-gray-200 bg-white shadow-lg p-3 max-h-56 overflow-y-auto">
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <p className="text-[12px] text-gray-700 flex-1 min-w-[180px]">
                Level 1–3 titles & body. Expand, then use browser underlines (right-click for suggestions).
              </p>
              <button
                type="button"
                onClick={onExpandAll}
                className="text-[11px] font-semibold px-3 py-1.5 rounded border border-mci-charcoal bg-mci-charcoal text-white"
              >
                Expand all sections
              </button>
              <button type="button" onClick={() => setPanel(null)} className="text-[11px] text-gray-500 hover:text-mci-red">
                Close
              </button>
            </div>
            <ul className="divide-y divide-gray-100 text-[12px]">
              {spellRows.map((e) => (
                <li key={e.key}>
                  <button
                    type="button"
                    onClick={() => onJump(e.key, e.major)}
                    className="w-full text-left px-2 py-1.5 hover:bg-gray-50 flex items-center gap-2"
                  >
                    <span className="font-mono text-[11px] font-semibold shrink-0">{e.sectionNum}</span>
                    <span className="truncate flex-1">{e.title || 'Untitled'}</span>
                    <span className="text-[10px] text-gray-400 shrink-0">L{e.level}</span>
                    <span className="text-[10px] text-gray-400 shrink-0 tabular-nums">{e.wordCount} words</span>
                  </button>
                </li>
              ))}
            </ul>
            {!spellRows.length ? (
              <p className="text-[12px] text-gray-500">No section text to review yet.</p>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="border-t border-gray-200 bg-white/95 backdrop-blur-sm shadow-[0_-4px_12px_rgba(0,0,0,0.08)]">
        <div className="max-w-[960px] mx-auto px-3.5 py-2.5 flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 flex-1 min-w-[220px] max-w-lg">
            <label htmlFor="om-document-search" className="sr-only">
              Document Search
            </label>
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
                if (e.key === 'ArrowDown' && hits.length) {
                  e.preventDefault();
                  goNext();
                }
                if (e.key === 'ArrowUp' && hits.length) {
                  e.preventDefault();
                  goPrev();
                }
                if (e.key === 'Escape') {
                  setQuery('');
                  setPanel(null);
                  document.querySelectorAll('.om-search-hit').forEach((el) => el.classList.remove('om-search-hit'));
                }
              }}
              placeholder="Document Search"
              className="w-full text-sm px-3 py-2 h-9 border-[1.5px] border-gray-300 rounded focus:outline-none focus:border-mci-red bg-white"
            />
            {/* Up / Down through matches */}
            <button
              type="button"
              title="Previous match (Shift+Enter)"
              onClick={goPrev}
              disabled={!hits.length}
              className={navBtn}
              aria-label="Previous match"
            >
              ↑
            </button>
            <button
              type="button"
              title="Next match (Enter)"
              onClick={goNext}
              disabled={!hits.length}
              className={navBtn}
              aria-label="Next match"
            >
              ↓
            </button>
            {query.trim() ? (
              <span className="text-[11px] text-gray-500 tabular-nums shrink-0 min-w-[2.5rem]">
                {hits.length ? `${activeHit + 1}/${hits.length}` : '0'}
              </span>
            ) : null}
          </div>

          <button
            type="button"
            onClick={openSpell}
            className={`inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2 rounded border-[1.5px] uppercase tracking-wide h-9 cursor-pointer ${
              panel === 'spell'
                ? 'bg-teal-800 text-white border-teal-800'
                : 'bg-teal-700 text-white border-teal-700 hover:bg-teal-800'
            }`}
          >
            Spell Check
          </button>

          <span className="hidden sm:inline w-px h-6 bg-gray-200 mx-0.5" aria-hidden />

          {children}
        </div>
      </div>
    </div>
  );
}
