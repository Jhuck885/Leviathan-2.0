'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  type SectionTextEntry,
  type SectionSearchHit,
  searchSectionText,
  tokenizeForSpell,
} from '@/lib/om-section-text';

type Props = {
  entries: SectionTextEntry[];
  onJump: (key: string, major: number) => void;
  onExpandAll: () => void;
};

type Panel = 'search' | 'spell' | null;

const OPEN_EVENT = 'om-open-doc-tool';

/** Footer / external buttons can call: window.dispatchEvent(new CustomEvent('om-open-doc-tool', { detail: 'search' | 'spell' })) */
export function openOmDocTool(panel: 'search' | 'spell') {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: panel }));
}

export function OmDocToolsBar({ entries, onJump, onExpandAll }: Props) {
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
        document.getElementById('om-doc-tools')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    };
    const onOpen = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail === 'search' || detail === 'spell') {
        setPanel(detail);
        document.getElementById('om-doc-tools')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
    onJump(hit.key, hit.major);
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

  const toggle = (p: Panel) => {
    setPanel((cur) => (cur === p ? null : p));
  };

  return (
    <div id="om-doc-tools" className="mb-3 sticky top-0 z-40">
      <div className="flex flex-wrap items-center gap-2 bg-mci-charcoal border border-mci-charcoal rounded-md px-3 py-2 shadow-sm">
        <span className="text-[10px] font-bold uppercase tracking-wider text-white/60 mr-1">
          Document tools
        </span>
        <button
          type="button"
          onClick={() => toggle('search')}
          className={`text-[11px] font-semibold uppercase tracking-wide px-3 py-1.5 rounded border ${
            panel === 'search'
              ? 'bg-white text-mci-charcoal border-white'
              : 'bg-transparent text-white border-white/40 hover:border-white hover:bg-white/10'
          }`}
        >
          Search
        </button>
        <button
          type="button"
          onClick={() => toggle('spell')}
          className={`text-[11px] font-semibold uppercase tracking-wide px-3 py-1.5 rounded border ${
            panel === 'spell'
              ? 'bg-white text-mci-charcoal border-white'
              : 'bg-transparent text-white border-white/40 hover:border-white hover:bg-white/10'
          }`}
        >
          Spell Check
        </button>
        <span className="text-[10px] text-white/45 hidden sm:inline">
          Level 1–3 only · Ctrl/Cmd+F
        </span>
      </div>

      {panel === 'search' ? (
        <div className="mt-0 border border-t-0 border-mci-border rounded-b-md bg-white p-3 shadow-md">
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <input
              type="search"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (e.shiftKey) goPrev();
                  else goNext();
                }
                if (e.key === 'Escape') setPanel(null);
              }}
              placeholder="Find in section titles and body…"
              className="flex-1 min-w-[180px] text-sm px-2.5 py-1.5 border border-mci-border rounded focus:outline-none focus:border-mci-red"
            />
            <button type="button" onClick={goPrev} disabled={!hits.length} className="text-[11px] font-semibold px-2.5 py-1.5 rounded border border-gray-300 disabled:opacity-40">
              Prev
            </button>
            <button type="button" onClick={goNext} disabled={!hits.length} className="text-[11px] font-semibold px-2.5 py-1.5 rounded border border-gray-300 disabled:opacity-40">
              Next
            </button>
            <span className="text-[11px] text-gray-500 tabular-nums">
              {query.trim() ? (hits.length ? `${activeHit + 1} / ${hits.length}` : '0 matches') : ''}
            </span>
            <button type="button" onClick={() => setPanel(null)} className="text-[11px] text-gray-500 hover:text-mci-red ml-auto">
              Close
            </button>
          </div>
          {query.trim() && hits.length > 0 ? (
            <ul className="max-h-48 overflow-y-auto divide-y divide-gray-100 text-[12px]">
              {hits.map((h, i) => (
                <li key={`${h.key}-${h.where}-${i}`}>
                  <button
                    type="button"
                    onClick={() => jumpHit(h, i)}
                    className={`w-full text-left px-2 py-1.5 hover:bg-gray-50 ${i === activeHit ? 'bg-blue-50' : ''}`}
                  >
                    <span className="font-mono text-[11px] font-semibold text-mci-charcoal">{h.sectionNum}</span>{' '}
                    <span className="text-gray-700">{h.title}</span>{' '}
                    <span className="text-[10px] uppercase text-gray-400">{h.where}</span>
                    <div className="text-[11px] text-gray-500 truncate">{h.snippet}</div>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {query.trim() && !hits.length ? (
            <p className="text-[12px] text-gray-500">No matches in Level 1–3 sections.</p>
          ) : null}
        </div>
      ) : null}

      {panel === 'spell' ? (
        <div className="mt-0 border border-t-0 border-mci-border rounded-b-md bg-white p-3 shadow-md">
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <p className="text-[12px] text-gray-700 flex-1 min-w-[200px]">
              Spell Check covers <strong>Level 1–3</strong> titles and body. Expand sections, then use browser
              underlines — right-click a word for suggestions.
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
          <ul className="max-h-56 overflow-y-auto divide-y divide-gray-100 text-[12px]">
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
      ) : null}
    </div>
  );
}
