'use client';

import { useContext, useEffect, useState, useCallback, useRef } from 'react';
import { flushSync } from 'react-dom';
import type {
  ProjectTypeCode,
  DocumentCategory,
  RevisionType,
  DocumentRegisterEntry,
} from '@/domain/types';
import { PROJECT_TYPES, getProjectType } from '@/domain/config/project-types';
import {
  DISCIPLINE_NAMES,
  engineeringTypesFor,
  isEngineeringOmm,
  isPcnDoc,
  PROCEDURE_TYPES,
  OM_DOC_TYPES,
  IFR_REVISIONS,
  IFA_REVISIONS,
} from '@/domain/config/taxonomies';
import {
  buildDocumentNumber,
  buildBaseKey,
  getRevisionLabel,
  formatRevisionTag,
} from '@/domain/document-number';
import {
  FLOBOY_PACKAGED_DOCS,
  floboyPackagedById,
  isFloboyPackagedDocumentNumber,
} from '@/domain/config/floboy-stations';
import {
  listRegister,
  addToRegister,
  deleteRegisterEntry,
  RegisterRequestError,
} from '@/lib/register-api';
import { registerCsvBlob } from '@/lib/register-csv';
import { REGISTER_REMOVE_FORBIDDEN_MESSAGE, isOwner } from '@/lib/owner';
import { SessionEmailContext } from '@/lib/session-email-context';
import { OmTemplateSelects } from './OmTemplateSelects';
import { WspTemplateSelect } from './WspTemplateSelect';
import { type WetTemplateId, isWetTemplateId, isRoTemplateId, DEFAULT_WET_TEMPLATE_ID, NEW_BOOK_WET_TEMPLATE_ID } from '@/lib/om-wet-templates';
import {
  isPsTemplateId,
  DEFAULT_PS_TEMPLATE_ID,
  normalizePsTemplateId,
} from '@/lib/om-ps-templates';
import {
  DEFAULT_CP_TEMPLATE_ID,
  isCpTemplateId,
  normalizeCpTemplateId,
} from '@/lib/om-cp-templates';
import {
  isWspOfficialId,
  defaultWspTemplateId,
} from '@/lib/om-wsp-templates';
import {
  getUserTemplate,
  isUserTemplateId,
  refreshUserTemplatesFromServer,
  seedDraftFromUserTemplate,
} from '@/lib/om-user-templates';
import { blankBookPayload } from '@/lib/om-start-blank';
import { isWspDocType } from '@/lib/om-template-wsp';
import { setBlankOmSession } from '@/lib/om-blank-flag';
import {
  LAUNCH_STORAGE_FULL_MESSAGE,
  fetchSavedBook,
  registerOmContext,
  seedFailedMessage,
  seedRegisterLaunch,
  storeRoTemplateBook,
  storesBookWithRow,
  storeBookWithRow,
  templateBookPayload,
  bookNotStoredMessage,
  registerRowOpensOm,
  writeLaunchContext,
} from '@/lib/om-register-launch';

const EM = '\u2013';

/** Same classes for the × and its spacer, so rows keep one width whether or not the × is shown. */
const DELETE_BUTTON_CLASS = 'text-[11px] px-2 py-0.5 rounded border border-gray-200 text-gray-600';

export function DocumentNumberGenerator() {
  const [projectType, setProjectType] = useState<ProjectTypeCode | null>(null);
  /** FloBoy packaged doc id (e.g. cortex). Required when projectType is FB. */
  const [floboyStationId, setFloboyStationId] = useState<string>('');
  const [projectNumber, setProjectNumber] = useState('');
  const [client, setClient] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<DocumentCategory | null>(null);
  const [discipline, setDiscipline] = useState('');
  const [docType, setDocType] = useState('');
  const [revision, setRevision] = useState<string | null>(null);
  const [revisionType, setRevisionType] = useState<RevisionType | null>(null);
  const [wetTemplateId, setWetTemplateId] = useState<WetTemplateId | ''>('');
  const [psTemplateId, setPsTemplateId] = useState<string>('');
  const [wspTemplateId, setWspTemplateId] = useState('');
  const [register, setRegister] = useState<DocumentRegisterEntry[]>([]);
  const [copyToast, setCopyToast] = useState(false);
  const [registerNote, setRegisterNote] = useState('');
  // Why the last launch did not open the builder, shown under the button that started it.
  const [launchError, setLaunchError] = useState<{ key: string; message: string } | null>(null);
  const [fromMaster, setFromMaster] = useState('');
  const [fromMasterLabel, setFromMasterLabel] = useState('');
  // Which launch button is opening the builder ('generator' or a register row id). While one is
  // pending every launch button is disabled, and the ref stops a second click before React re-renders.
  const [opening, setOpening] = useState<string | null>(null);
  const openingRef = useRef<string | null>(null);
  // Only the owner can delete register rows (the server enforces it too).
  const canRemoveRows = isOwner(useContext(SessionEmailContext));
  // Register rows ticked for Delete selected (owner only).
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [deletingSelected, setDeletingSelected] = useState(false);

  const loadRegister = useCallback(async () => {
    try {
      const list = await listRegister();
      setRegister(list);
      setRegisterNote('');
    } catch (err) {
      console.error(err);
      setRegister([]);
      setRegisterNote(err instanceof Error ? err.message : 'Could not load register');
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    try {
      const q = new URLSearchParams(window.location.search).get('fromMaster') || '';
      const key = q.trim();
      if (!key) return;
      setFromMaster(key);
      void fetch('/api/drafts/' + encodeURIComponent(key))
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (cancelled || !data?.draft) return;
          const draft = data.draft as {
            name?: string;
            division?: string;
            publishedOn?: string;
            ctx?: { projectType?: string; masterName?: string };
          };
          const div = String(draft.division || draft.ctx?.projectType || '').trim().toUpperCase();
          const named = String(draft.ctx?.masterName || '').trim();
          const display = String(draft.name || '').trim();
          // Prefer the owner-set name; never show the raw UNNUMBERED key or "(unnamed)".
          const label =
            named ||
            (display &&
            !/\(unnamed\)/i.test(display) &&
            display.toUpperCase() !== key.toUpperCase()
              ? display
              : '');
          // FB Cortex: Create-from-Master opens Current, or seeds the first FLOBOY-CORTEX-OMM-REV… (no new numbers).
          if (div === 'FB' || isFloboyPackagedDocumentNumber(key)) {
            const pkg = FLOBOY_PACKAGED_DOCS[0];
            void listRegister()
              .then(async (list) => {
                if (cancelled) return;
                setRegister(list);
                const current =
                  list.find((r) => r.baseKey === pkg.baseKey && r.status === 'Current') || null;
                if (current) {
                  setFromMaster('');
                  setFromMasterLabel('');
                  try {
                    const url = new URL(window.location.href);
                    url.searchParams.delete('fromMaster');
                    window.history.replaceState({}, '', url.pathname + url.search);
                  } catch {
                    /* ignore */
                  }
                  setRegisterNote(
                    `${current.documentNumber} is Current — opening it. Use Revise on that book to bump the REV.`
                  );
                  const saved = await fetchSavedBook(current.documentNumber);
                  if (cancelled) return;
                  const ctx = registerOmContext(current, saved);
                  const seed = await seedRegisterLaunch(
                    current.documentNumber,
                    ctx,
                    saved,
                    (draftPayload) => storeBookWithRow(draftPayload, { existingRow: true })
                  );
                  if (cancelled) return;
                  if (!seed.ok) {
                    setProjectType('FB');
                    setFloboyStationId(pkg.id);
                    setProjectNumber(pkg.projectNumber);
                    setClient('');
                    setDescription('');
                    setCategory('om');
                    setRegisterNote(
                      `${current.documentNumber} is Current. Open it from the register or use Revise — Create from Master does not mint a new number.`
                    );
                    return;
                  }
                  if (!writeLaunchContext(current.documentNumber, ctx, localStorage)) {
                    alert(LAUNCH_STORAGE_FULL_MESSAGE);
                    return;
                  }
                  window.location.href = '/om-builder';
                  return;
                }
                // No Current yet: keep fromMaster for content; force packaged first REV.
                setProjectType('FB');
                setFloboyStationId(pkg.id);
                setProjectNumber(pkg.projectNumber);
                setClient('');
                setDescription('');
                setCategory('om');
                setDocType('OMM');
                setRevisionType('review');
                setRevision('0.1');
                setPsTemplateId(DEFAULT_PS_TEMPLATE_ID);
                setFromMaster(key);
                setFromMasterLabel(label);
                setRegisterNote(
                  'FloBoy Cortex is one packaged doc. Register & Open issues FLOBOY-CORTEX-OMM-REV0.1 from this Master — only the REV changes later.'
                );
              })
              .catch(() => {
                if (cancelled) return;
                setRegisterNote('Could not load the register for FloBoy Cortex Create from Master.');
              });
            return;
          }
          if (div === 'PS' || div === 'TRT' || div === 'CP' || div === 'ENG') {
            setProjectType(div as ProjectTypeCode);
          }
          setCategory('om');
          setFromMasterLabel(label);
        })
        .catch(() => {});
    } catch {
      /* ignore */
    }
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    loadRegister();
  }, [loadRegister]);

  // Coming back to this page from the builder (browser Back) shows the buttons enabled again.
  useEffect(() => {
    const onShow = () => {
      openingRef.current = null;
      setOpening(null);
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);

  function releaseLaunch() {
    openingRef.current = null;
    flushSync(() => setOpening(null));
  }

  /** Runs one launch at a time; `open` returns true once it has sent the browser to the builder. */
  async function launchOnce(key: string, open: () => Promise<boolean>) {
    if (openingRef.current !== null) return;
    openingRef.current = key;
    setOpening(key);
    setLaunchError(null);
    let navigated = false;
    try {
      navigated = await open();
    } finally {
      if (!navigated && openingRef.current === key) releaseLaunch();
    }
  }

  const currentDocType =
    category === 'eng' ? docType : category === 'proc' ? docType : category === 'om' ? docType : '';

  const docTypeName = (() => {
    if (category === 'eng' && discipline) {
      const found = engineeringTypesFor(projectType, discipline).find(([c]) => c === docType);
      return found ? found[1] : docType;
    }
    if (category === 'proc') {
      const found = PROCEDURE_TYPES.find(([c]) => c === docType);
      return found ? found[1] : docType;
    }
    if (category === 'om') {
      const found = OM_DOC_TYPES.find(([c]) => c === docType);
      return found ? found[1] : docType;
    }
    return '';
  })();

  const isWsp = category === 'eng' && isWspDocType(currentDocType);
  const isEngOmm = isEngineeringOmm(category, currentDocType);
  const isPcn = isPcnDoc(category, currentDocType);

  const floboyPkg = projectType === 'FB' ? floboyPackagedById(floboyStationId) : undefined;
  const fbProjectNumber = floboyPkg?.projectNumber || projectNumber;
  const fullNumber =
    projectType &&
    currentDocType &&
    revision &&
    (projectType === 'FB' ? !!floboyPkg : !!projectNumber)
      ? buildDocumentNumber({
          projectType,
          projectNumber: projectType === 'FB' ? fbProjectNumber : projectNumber,
          client: projectType === 'FB' ? '' : client,
          description: projectType === 'FB' ? '' : description,
          category: category!,
          docType: currentDocType,
          revision,
          revisionType: revisionType!,
          floboyStationId: projectType === 'FB' ? floboyStationId : null,
        })
      : null;
  // One Current row per Cortex baseKey — steer to Open/Revise when it already exists.
  const fbCurrentRow =
    projectType === 'FB' && floboyPkg
      ? register.find((r) => r.baseKey === floboyPkg.baseKey && r.status === 'Current') || null
      : null;

  const needsWetTemplate = projectType === 'TRT' && category === 'om';
  const needsPsTemplate = projectType === 'PS' && category === 'om';
  const needsCpTemplate = projectType === 'CP' && category === 'om';
  const needsFbTemplate = projectType === 'FB' && category === 'om';
  const needsEngTemplate = projectType === 'ENG' && category === 'om';
  const needsWspTemplate = isWsp;
  const wetTemplateReady =
    !needsWetTemplate || isWetTemplateId(wetTemplateId) || isUserTemplateId(wetTemplateId);
  const psTemplateReady =
    !needsPsTemplate || isPsTemplateId(psTemplateId) || isUserTemplateId(psTemplateId);
  const cpTemplateReady =
    !needsCpTemplate || isCpTemplateId(psTemplateId) || isUserTemplateId(psTemplateId);
  const fbTemplateReady =
    !needsFbTemplate || isPsTemplateId(psTemplateId) || isUserTemplateId(psTemplateId);
  const engTemplateReady =
    !needsEngTemplate || psTemplateId === 'blank' || isPsTemplateId(psTemplateId) || isUserTemplateId(psTemplateId);
  const wspTemplateReady =
    !needsWspTemplate || isWspOfficialId(wspTemplateId) || isUserTemplateId(wspTemplateId);
  const canAdd = !!fullNumber;
  const canOpenOm =
    !!fullNumber &&
    category === 'om' &&
    !fbCurrentRow &&
    (!!fromMaster ||
      (wetTemplateReady && psTemplateReady && cpTemplateReady && fbTemplateReady && engTemplateReady));
  const canOpenWsp = !!fullNumber && isWsp && wspTemplateReady;
  const canOpenEngOmm = !!fullNumber && isEngOmm;
  const canOpenPcn = !!fullNumber && isPcn;
  // These documents have one button, Register & Open; the others only go on the register.
  const opensBuilder = category === 'om' || isEngOmm || isWsp || isPcn;

  function selectProject(code: ProjectTypeCode) {
    setProjectType(code);
    // FloBoy packaged doc: default the sole Cortex entry when FB is picked.
    const fbId = code === 'FB' && FLOBOY_PACKAGED_DOCS.length === 1 ? FLOBOY_PACKAGED_DOCS[0].id : code === 'FB' ? '' : '';
    setFloboyStationId(fbId);
    const pkg = floboyPackagedById(fbId);
    setProjectNumber(pkg ? pkg.projectNumber : '');
    setClient('');
    setDescription('');
    setCategory(null);
    setDiscipline('');
    setDocType('');
    setRevision(null);
    setRevisionType(null);
    setWetTemplateId('');
    setPsTemplateId('');
    setWspTemplateId('');
    // Switching division clears a Master pick that belonged to the previous one.
    setFromMaster('');
    setFromMasterLabel('');
  }

  function selectCategory(cat: DocumentCategory) {
    setCategory(cat);
    setDiscipline('');
    setDocType('');
    if (cat !== 'om') {
      setWetTemplateId('');
      setPsTemplateId('');
    } else if (projectType === 'PS') {
      setPsTemplateId(DEFAULT_PS_TEMPLATE_ID);
    } else if (projectType === 'CP') {
      setPsTemplateId(DEFAULT_CP_TEMPLATE_ID);
    } else if (projectType === 'TRT') {
      setWetTemplateId(NEW_BOOK_WET_TEMPLATE_ID);
    } else if (projectType === 'FB') {
      setPsTemplateId(DEFAULT_PS_TEMPLATE_ID);
    } else if (projectType === 'ENG') {
      setPsTemplateId('blank');
    }
    if (cat !== 'eng') setWspTemplateId('');
  }

  function selectRev(rev: string, type: RevisionType) {
    setRevision(rev);
    setRevisionType(type);
  }

  /** Adds the generated number to the register; the saved row, or null after telling the user why not. */
  async function registerNumber(): Promise<DocumentRegisterEntry | null> {
    if (!fullNumber || !projectType || !category || !revision || !revisionType) return null;
    const baseKey =
      projectType === 'FB' && floboyPkg
        ? floboyPkg.baseKey
        : buildBaseKey(projectType, projectNumber, currentDocType);
    if (!baseKey) return null;
    try {
      const row = await addToRegister({
        documentNumber: fullNumber,
        baseKey,
        projectType,
        projectTypeName: getProjectType(projectType).name,
        projectNumber: (projectType === 'FB' ? fbProjectNumber : projectNumber).trim(),
        client: projectType === 'FB' ? '' : client.trim(),
        description: projectType === 'FB' ? '' : description.trim(),
        category,
        docType: currentDocType,
        docTypeName,
        revision,
        revisionType,
        revisionLabel: getRevisionLabel(revision),
        status: 'Current',
        supersededBy: null,
      });
      await loadRegister();
      return row?.documentNumber === fullNumber ? row : null;
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to add');
      return null;
    }
  }

  async function handleAddToRegister() {
    await registerNumber();
  }

  /**
   * Register & Open: for a document the builder opens, the number's Current row and its book are
   * stored together before the builder opens, on every template; other documents are registered.
   */
  async function registerAndOpen(): Promise<boolean> {
    if (storesBookWithRow({ category, docType: currentDocType })) return openCartaBuilder();
    await registerNumber();
    return false;
  }

  async function openCartaBuilder(): Promise<boolean> {
    if (!fullNumber) return false;
    const openingWsp = isWspDocType(currentDocType);
    const openingEngOmm = isEngineeringOmm(category, currentDocType);
    const openingPcn = isPcnDoc(category, currentDocType);
    if (!openingWsp && !openingEngOmm && !openingPcn && category !== 'om') return false;
    const userWet = !fromMaster && !openingWsp && !openingEngOmm && projectType === 'TRT' && isUserTemplateId(wetTemplateId);
    const userPs = !fromMaster && !openingWsp && !openingEngOmm && projectType === 'PS' && isUserTemplateId(psTemplateId);
    const userCp = !fromMaster && !openingWsp && !openingEngOmm && projectType === 'CP' && isUserTemplateId(psTemplateId);
    const userFb = !fromMaster && !openingWsp && !openingEngOmm && projectType === 'FB' && isUserTemplateId(psTemplateId);
    const userEng = !fromMaster && !openingWsp && !openingEngOmm && projectType === 'ENG' && isUserTemplateId(psTemplateId);
    const userWsp = openingWsp && isUserTemplateId(wspTemplateId);
    if (!fromMaster && !openingWsp && !openingEngOmm && !openingPcn && projectType === 'TRT' && !isWetTemplateId(wetTemplateId) && !userWet) {
      alert('Select a WET System O&M Template before opening the builder.');
      return false;
    }
    if (!fromMaster && !openingWsp && !openingEngOmm && !openingPcn && projectType === 'PS' && !isPsTemplateId(psTemplateId) && !userPs) {
      alert('Select PS Go-By before opening the builder.');
      return false;
    }
    if (!fromMaster && !openingWsp && !openingEngOmm && !openingPcn && projectType === 'CP' && !isCpTemplateId(psTemplateId) && !userCp) {
      alert('Select a CP OMM template before opening the builder.');
      return false;
    }
    if (!fromMaster && !openingWsp && !openingEngOmm && !openingPcn && projectType === 'FB' && !isPsTemplateId(psTemplateId) && !userFb) {
      alert('Select a FloBoy O&M template before opening the builder.');
      return false;
    }
    if (!fromMaster && !openingWsp && !openingEngOmm && !openingPcn && projectType === 'ENG' && psTemplateId !== 'blank' && !isPsTemplateId(psTemplateId) && !userEng) {
      alert('Select an Engineering O&M template before opening the builder.');
      return false;
    }
    if (openingWsp && !wspTemplateReady) {
      alert('Select a Written Specs template before opening the builder.');
      return false;
    }
    const ctx: Record<string, string> = {
      documentNumber: fullNumber,
      projectType: projectType!,
      projectNumber: projectNumber.trim(),
      client: client.trim(),
      description: description.trim(),
      docType: currentDocType,
      docTypeName,
      revision: revision!,
      revisionLabel: getRevisionLabel(revision!),
    };
    if (!fromMaster && isWetTemplateId(wetTemplateId) && projectType === 'TRT' && !openingWsp && !userWet) {
      ctx.wetTemplateId = wetTemplateId;
    }
    if (!fromMaster && !openingWsp && !openingEngOmm && projectType === 'PS' && !userPs) {
      ctx.psTemplateId = normalizePsTemplateId(psTemplateId);
    }
    if (!fromMaster && !openingWsp && !openingEngOmm && projectType === 'CP' && !userCp) {
      ctx.psTemplateId = normalizeCpTemplateId(psTemplateId);
      if (ctx.psTemplateId === 'blank') ctx.blankDocument = '1';
    }
    if (!fromMaster && !openingWsp && !openingEngOmm && projectType === 'FB' && !userFb) {
      ctx.psTemplateId = normalizePsTemplateId(psTemplateId || DEFAULT_PS_TEMPLATE_ID);
      if (ctx.psTemplateId === 'blank') ctx.blankDocument = '1';
    }
    if (!fromMaster && !openingWsp && !openingEngOmm && projectType === 'ENG' && !userEng) {
      ctx.psTemplateId = psTemplateId === 'blank' ? 'blank' : normalizePsTemplateId(psTemplateId || 'blank');
      if (ctx.psTemplateId === 'blank') ctx.blankDocument = '1';
    }
    if (openingWsp && !userWsp) ctx.wspTemplateId = wspTemplateId || defaultWspTemplateId(projectType);
    if (openingEngOmm) ctx.blankDocument = '1';
    if (openingPcn) {
      ctx.docType = 'PCN';
      ctx.docTypeName = 'Project Change Notification';
    }

    const userId = userWsp
      ? wspTemplateId
      : userWet
        ? wetTemplateId
        : userPs || userCp || userFb || userEng
          ? psTemplateId
          : '';
    let userTpl = userId ? getUserTemplate(userId) : null;
    if (userId && !userTpl) {
      await refreshUserTemplatesFromServer();
      userTpl = getUserTemplate(userId);
    }
    if (userId && !userTpl) {
      alert('That template is not on this login. Pick an official template.');
      return false;
    }

    let hasBook = false;
    try {
      const existing = await fetch('/api/drafts/' + encodeURIComponent(fullNumber));
      if (existing.ok) {
        const data = await existing.json();
        hasBook = !!data.draft;
      }
    } catch {
      hasBook = false;
    }

    if (hasBook) {
      if (!(await registerNumber())) return false;
    } else {
      // The Current row and the book are stored together, so the number never has one without the other.
      let stored: { ok: boolean; error?: string };
      let failed = (why?: string) => why || 'The number was not registered.';
      if (userTpl) {
        const base = String(userTpl.baseTemplateId || '');
        if (userWsp) {
          ctx.wspTemplateId = isWspOfficialId(base) ? base : defaultWspTemplateId(projectType);
        } else if (userWet) {
          ctx.wetTemplateId = isWetTemplateId(base) ? base : DEFAULT_WET_TEMPLATE_ID;
          if (ctx.wetTemplateId === 'blank') ctx.blankDocument = '1';
        } else if (userCp) {
          ctx.psTemplateId = isCpTemplateId(base) ? base : DEFAULT_CP_TEMPLATE_ID;
          if (ctx.psTemplateId === 'blank') ctx.blankDocument = '1';
        } else if (userPs || userFb || userEng) {
          ctx.psTemplateId = isPsTemplateId(base) ? base : (userEng ? 'blank' : DEFAULT_PS_TEMPLATE_ID);
          if (ctx.psTemplateId === 'blank') ctx.blankDocument = '1';
        }
        stored = await storeBookWithRow(seedDraftFromUserTemplate(fullNumber, ctx, userTpl));
      } else if (fromMaster) {
        // Create document from Master: server loads Master content (PLAN §3).
        stored = await storeBookWithRow({
          documentNumber: fullNumber,
          ctx,
          fromMaster,
          status: 'draft',
        });
      } else if (openingEngOmm || ctx.blankDocument === '1' || ctx.psTemplateId === 'blank' || ctx.wetTemplateId === 'blank') {
        const draft = blankBookPayload(fullNumber, ctx);
        try {
          localStorage.setItem('mci_om_draft_' + fullNumber, JSON.stringify(draft));
        } catch {
          
        }
        stored = await storeBookWithRow(draft);
      } else if (!openingWsp && projectType === 'TRT' && isRoTemplateId(ctx.wetTemplateId)) {
        stored = await storeRoTemplateBook(fullNumber, ctx, (draft) => storeBookWithRow(draft));
        failed = (why) => seedFailedMessage(fullNumber, why);
      } else {
        stored = await storeBookWithRow(templateBookPayload(fullNumber, ctx));
      }
      await loadRegister();
      if (!stored.ok) {
        try {
          localStorage.removeItem('mci_om_draft_' + fullNumber);
        } catch {
          
        }
        setLaunchError({ key: 'generator', message: failed(stored.error) });
        return false;
      }
    }

    if (!writeLaunchContext(fullNumber, ctx, localStorage)) {
      releaseLaunch();
      alert(LAUNCH_STORAGE_FULL_MESSAGE);
      return false;
    }
    setBlankOmSession(openingEngOmm || ctx.blankDocument === '1' || ctx.psTemplateId === 'blank' || ctx.wetTemplateId === 'blank');
    window.location.href = '/om-builder';
    return true;
  }

  async function openOMFromRegister(entry: DocumentRegisterEntry): Promise<boolean> {
    if (!registerRowOpensOm(entry)) return false;
    const saved = await fetchSavedBook(entry.documentNumber);
    const ctx = registerOmContext(entry, saved);
    const seed = await seedRegisterLaunch(entry.documentNumber, ctx, saved, (draft) => storeBookWithRow(draft, { existingRow: true }));
    if (!seed.ok) {
      const message = seed.ro ? seedFailedMessage(entry.documentNumber, seed.error) : bookNotStoredMessage(entry.documentNumber, seed.error);
      setLaunchError({ key: entry.id, message });
      return false;
    }
    if (!writeLaunchContext(entry.documentNumber, ctx, localStorage)) {
      releaseLaunch();
      alert(LAUNCH_STORAGE_FULL_MESSAGE);
      return false;
    }
    setBlankOmSession(isEngineeringOmm(entry.category, entry.docType));
    window.location.href = '/om-builder';
    return true;
  }

  async function deleteEntry(id: string) {
    const entry = register.find((r) => r.id === id);
    if (!entry) return;
    if (!confirm(`Delete ${entry.documentNumber}?\nIts saved book is deleted too and the number can be used again. This cannot be undone.`)) return;
    try {
      await deleteRegisterEntry(id);
      await loadRegister();
    } catch (err) {
      if (err instanceof RegisterRequestError && err.status === 403) {
        setRegisterNote(REGISTER_REMOVE_FORBIDDEN_MESSAGE);
        return;
      }
      alert(err instanceof Error ? err.message : 'Failed to delete');
    }
  }

  function toggleSelected(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  /**
   * Deletes each ticked row the same way as its × button, one at a time. A failure on one row does
   * not stop the others; the rows that failed stay ticked and are listed under the register.
   */
  async function deleteSelected() {
    const rows = register.filter((r) => selected.has(r.id));
    if (!rows.length || deletingSelected) return;
    const n = rows.length;
    const ok = confirm(
      `Delete ${n} selected register ${n === 1 ? 'entry' : 'entries'}?\nEach one's saved book is deleted too and its number can be used again. This cannot be undone.`
    );
    if (!ok) return;
    setDeletingSelected(true);
    const failed: { id: string; documentNumber: string; message: string }[] = [];
    for (const r of rows) {
      try {
        await deleteRegisterEntry(r.id);
      } catch (err) {
        failed.push({ id: r.id, documentNumber: r.documentNumber, message: err instanceof Error ? err.message : 'Failed to delete' });
      }
    }
    await loadRegister();
    setSelected(new Set(failed.map((f) => f.id)));
    setDeletingSelected(false);
    if (failed.length) {
      setRegisterNote(
        `${n - failed.length} of ${n} deleted. Not deleted: ` + failed.map((f) => `${f.documentNumber} (${f.message})`).join('; ')
      );
    }
  }

  function copyNum() {
    if (!fullNumber) return;
    navigator.clipboard.writeText(fullNumber).then(() => {
      setCopyToast(true);
      setTimeout(() => setCopyToast(false), 1800);
    });
  }

  function resetForm() {
    setProjectType(null);
    setFloboyStationId('');
    setProjectNumber('');
    setClient('');
    setDescription('');
    setCategory(null);
    setDiscipline('');
    setDocType('');
    setRevision(null);
    setRevisionType(null);
    setWetTemplateId('');
    setPsTemplateId('');
    setWspTemplateId('');
  }

  function exportCSV() {
    if (!register.length) return;
    const blob = registerCsvBlob(register);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'MCI_Document_Register.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  const formatParts = isPcn
    ? [
        { label: 'PCN', value: 'PCN', filled: true },
        { label: 'NUMBER', value: projectNumber.replace(/^PCN[\s\-–—]*/i, '') || null, filled: !!projectNumber },
      ]
    : projectType === 'FB'
      ? [
          {
            label: 'DOC',
            value: floboyPkg ? floboyPkg.documentBase : null,
            filled: !!floboyPkg,
          },
          { label: 'REVISION', value: revision ? formatRevisionTag(revision) : null, filled: !!revision },
        ]
      : [
          { label: 'MCI', value: 'MCI', filled: true },
          { label: 'TYPE', value: projectType, filled: !!projectType },
          { label: 'PROJ NO.', value: projectNumber || null, filled: !!projectNumber },
          { label: 'CLIENT', value: client || null, filled: !!client },
          { label: 'DESCRIPTION', value: description || null, filled: !!description },
          { label: 'DOC TYPE', value: currentDocType || null, filled: !!currentDocType },
          { label: 'REVISION', value: revision ? formatRevisionTag(revision) : null, filled: !!revision },
        ];
  // FloBoy packaged numbers use hyphens (FLOBOY-CORTEX-OMM-REV…); MCI uses an en-dash after the brand.
  const formatSep = (i: number) => (projectType === 'FB' || isPcn ? '-' : i === 2 ? '-' : EM);

  return (
    <div className="bg-[#f5f5f5]">
      <header className="bg-mci-charcoal">
        <div className="flex items-center px-4 py-2.5 border-b-[3px] border-mci-red">
          <span className="text-white text-sm font-medium">Document Number Generator</span>
        </div>
        <div className="bg-mci-red flex items-stretch min-h-[34px]">
          <div className="text-[10px] font-bold text-white/90 tracking-widest uppercase px-3.5 flex items-center border-r border-white/20 shrink-0">
            Format
          </div>
          <div className="font-mono text-xs text-white font-semibold px-3.5 flex flex-wrap sm:flex-nowrap items-center flex-1 min-w-0 py-1.5 sm:py-0 overflow-hidden whitespace-nowrap">
            {formatParts.map((p, i) => (
              <span key={p.label}>
                {i > 0 && <span className="text-white/85 mx-0.5">{formatSep(i)}</span>}
                {p.filled ? (
                  <span className="text-white font-bold">{p.value}</span>
                ) : (
                  <span className="text-white/85 italic">[{p.label}]</span>
                )}
              </span>
            ))}
          </div>
        </div>
      </header>
      {fromMaster ? (
        <div
          data-testid="from-master-banner"
          className="mx-4 mt-3 rounded border border-[#1565A3]/40 bg-[#EEF3F8] px-3 py-2 text-[13px] text-[#1C1C1C]"
          style={{ borderLeft: '3px solid #1565A3' }}
        >
          Creating from Master
          {fromMasterLabel ? (
            <>
              {' '}
              <strong>{fromMasterLabel}</strong>
            </>
          ) : null}
          . Pick the job details below, then Register &amp; Open.
        </div>
      ) : null}

      <div className="max-w-[980px] mx-auto p-3.5 space-y-3">
        <div className="bg-white border border-mci-border rounded-md p-4 shadow-sm">
          <div className="flex items-center gap-2 mb-3.5 pb-2.5 border-b border-gray-100">
            <div className="w-[22px] h-[22px] rounded-full bg-mci-red text-white text-[11px] font-bold flex items-center justify-center shrink-0">1</div>
            <h2 className="text-xs font-bold text-mci-charcoal uppercase tracking-wider">Select Project Type</h2>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5">
            {PROJECT_TYPES.map((pt) => (
              <button
                key={pt.code}
                type="button"
                onClick={() => selectProject(pt.code)}
                className={`flex flex-col items-center justify-center py-3.5 px-2 rounded-md border-2 cursor-pointer transition-all ${
                  projectType === pt.code ? 'border-mci-red bg-mci-red-light' : 'border-mci-border bg-gray-50 hover:border-mci-red'
                }`}
              >
                <span className={`font-mono text-lg font-bold ${projectType === pt.code ? 'text-mci-red' : 'text-mci-charcoal'}`}>{pt.code}</span>
                <span className={`text-[11px] font-medium ${projectType === pt.code ? 'text-mci-red-dark' : 'text-gray-500'}`}>{pt.name}</span>
              </button>
            ))}
          </div>
          <p className="text-[11px] text-gray-500 mt-3">
            <strong>PS</strong> → Flowtronex (PS Go-By) · <strong>TRT</strong> → WET · <strong>FB</strong> → FloBoy · <strong>CP</strong> → MCI · <strong>ENG</strong> → Engineering. A PCN number is PCN- and the number you enter.
          </p>
          {projectType === 'FB' ? (
            <div className="mt-3 pt-3 border-t border-gray-100" data-testid="floboy-packaged-picker">
              <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider block mb-2">
                FloBoy document
              </label>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                {FLOBOY_PACKAGED_DOCS.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      setFloboyStationId(st.id);
                      setProjectNumber(st.projectNumber);
                      setClient('');
                      setDescription('');
                    }}
                    className={`flex flex-col items-center justify-center py-2.5 px-2 rounded-md border-2 cursor-pointer transition-all ${
                      floboyStationId === st.id ? 'border-mci-red bg-mci-red-light' : 'border-mci-border bg-gray-50 hover:border-mci-red'
                    }`}
                  >
                    <span className={`font-mono text-sm font-bold ${floboyStationId === st.id ? 'text-mci-red' : 'text-mci-charcoal'}`}>{st.label}</span>
                    <span className={`text-[10px] font-medium font-mono ${floboyStationId === st.id ? 'text-mci-red-dark' : 'text-gray-500'}`}>{st.documentBase}</span>
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-gray-500 mt-2">
                One packaged doc: <span className="font-mono">FLOBOY-CORTEX-OMM-REV&lt;XX&gt;</span>. Only the REV changes. No project #, client, or description.
              </p>
              {fbCurrentRow ? (
                <div className="text-[12px] mt-2 rounded border border-amber-300 bg-amber-50 px-2.5 py-2 text-amber-950" data-testid="floboy-current-steer">
                  <p className="m-0">
                    <strong>{fbCurrentRow.documentNumber}</strong> is already Current. Open that book or use Revise to bump the REV — do not register a second number.
                  </p>
                  <button
                    type="button"
                    disabled={opening !== null}
                    aria-busy={opening === fbCurrentRow.id}
                    onClick={() => launchOnce(fbCurrentRow.id, () => openOMFromRegister(fbCurrentRow))}
                    className="mt-2 text-[11px] font-semibold px-2.5 py-1 rounded bg-[#1565A3] text-white hover:bg-[#0F4F82] disabled:opacity-35"
                    data-testid="floboy-open-current"
                  >
                    {opening === fbCurrentRow.id ? 'Opening…' : 'Open Current'}
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        {projectType === 'FB' ? null : (
        <div className="bg-white border border-mci-border rounded-md p-4 shadow-sm">
          <div className="flex items-center gap-2 mb-3.5 pb-2.5 border-b border-gray-100">
            <div className="w-[22px] h-[22px] rounded-full bg-mci-red text-white text-[11px] font-bold flex items-center justify-center shrink-0">2</div>
            <h2 className="text-xs font-bold text-mci-charcoal uppercase tracking-wider">{isPcn ? 'PCN number' : 'Enter Project Number'}</h2>
          </div>
          <div className="max-w-xs">
            {isPcn ? (
              <>
                <label htmlFor="gen-pcn-number" className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider block mb-1">PCN number</label>
                <div className="flex">
                  <span className="inline-flex items-center px-2.5 rounded-l border border-r-0 border-mci-border bg-gray-50 font-mono text-sm font-bold text-mci-charcoal">
                    PCN-
                  </span>
                  <input
                    id="gen-pcn-number"
                    type="text"
                    value={projectNumber}
                    onChange={(e) => setProjectNumber(e.target.value.replace(/^PCN[\s\-–—]*/i, ''))}
                    placeholder="161"
                    maxLength={15}
                    disabled={!projectType}
                    className="w-full text-sm px-2.5 py-2 rounded-r border border-mci-border h-[38px] font-mono disabled:bg-gray-100 disabled:text-gray-400 focus:outline-none focus:border-mci-red"
                  />
                </div>
                <p className="text-[11px] text-gray-500 mt-1">You set this when you create the notice. The template stays PCN- until then.</p>
              </>
            ) : (
              <>
                <label htmlFor="gen-project-number" className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider block mb-1">Project Number</label>
                <input id="gen-project-number" type="text" value={projectNumber} onChange={(e) => setProjectNumber(e.target.value)} placeholder="e.g. 0000502" maxLength={15} disabled={!projectType} className="w-full text-sm px-2.5 py-2 rounded border border-mci-border h-[38px] disabled:bg-gray-100 disabled:text-gray-400 focus:outline-none focus:border-mci-red" />
              </>
            )}
          </div>
        </div>
        )}

        {projectType === 'FB' ? null : (
        <div className="bg-white border border-mci-border rounded-md p-4 shadow-sm">
          <div className="flex items-center gap-2 mb-3.5 pb-2.5 border-b border-gray-100">
            <div className="w-[22px] h-[22px] rounded-full bg-mci-red text-white text-[11px] font-bold flex items-center justify-center shrink-0">3</div>
            <h2 className="text-xs font-bold text-mci-charcoal uppercase tracking-wider">Client & Project Description</h2>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="gen-client" className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider block mb-1">Client Name</label>
              <input id="gen-client" type="text" value={client} onChange={(e) => setClient(e.target.value)} placeholder="e.g. Childress Hall GC" className="w-full text-sm px-2.5 py-2 rounded border border-mci-border h-[38px] focus:outline-none focus:border-mci-red" />
            </div>
            <div>
              <label htmlFor="gen-description" className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider block mb-1">Project Description</label>
              <input id="gen-description" type="text" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Irrigation Pump Station" className="w-full text-sm px-2.5 py-2 rounded border border-mci-border h-[38px] focus:outline-none focus:border-mci-red" />
            </div>
          </div>
        </div>
        )}

        <div className="bg-white border border-mci-border rounded-md p-4 shadow-sm">
          <div className="flex items-center gap-2 mb-3.5 pb-2.5 border-b border-gray-100">
            <div className="w-[22px] h-[22px] rounded-full bg-mci-red text-white text-[11px] font-bold flex items-center justify-center shrink-0">4</div>
            <h2 className="text-xs font-bold text-mci-charcoal uppercase tracking-wider">Select Document Category & Type</h2>
          </div>
          <div className="flex gap-1.5 mb-3.5 flex-wrap">
            {(['eng', 'proc', 'om'] as DocumentCategory[]).map((cat) => (
              <button key={cat} type="button" disabled={!projectType} onClick={() => selectCategory(cat)} className={`text-xs font-semibold px-4 py-1.5 rounded border-[1.5px] uppercase tracking-wide transition-all disabled:opacity-35 disabled:cursor-not-allowed ${
                category === cat ? 'bg-mci-red text-white border-mci-red' : 'bg-white text-gray-500 border-mci-border hover:border-mci-red hover:text-mci-red'
              }`}>
                {cat === 'eng' ? 'Engineering' : cat === 'proc' ? 'Procedure' : 'O&M'}
              </button>
            ))}
          </div>
          {category === 'eng' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="gen-discipline" className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider block mb-1">Discipline</label>
                <select id="gen-discipline" value={discipline} onChange={(e) => { setDiscipline(e.target.value); setDocType(''); }} className="w-full text-sm px-2.5 py-2 rounded border border-mci-border h-[38px] focus:outline-none focus:border-mci-red">
                  <option value="">Select discipline…</option>
                  {Object.entries(DISCIPLINE_NAMES).map(([k, v]) => (
                    <option key={k} value={k}>{k} – {v}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="gen-eng-doc-type" className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider block mb-1">Document Type</label>
                <select id="gen-eng-doc-type" value={docType} onChange={(e) => setDocType(e.target.value)} disabled={!discipline} className="w-full text-sm px-2.5 py-2 rounded border border-mci-border h-[38px] disabled:bg-gray-100 focus:outline-none focus:border-mci-red">
                  <option value="">{discipline ? 'Select type…' : 'Select discipline first…'}</option>
                  {engineeringTypesFor(projectType, discipline).map(([c, n]) => (
                    <option key={c} value={c}>{c} – {n}</option>
                  ))}
                </select>
              </div>
            </div>
          )}
          {isWsp ? (
            <WspTemplateSelect value={wspTemplateId} onChange={setWspTemplateId} required />
          ) : null}
          {category === 'proc' && (
            <div className="max-w-md">
              <label htmlFor="gen-procedure-type" className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider block mb-1">Procedure Type</label>
              <select id="gen-procedure-type" value={docType} onChange={(e) => setDocType(e.target.value)} className="w-full text-sm px-2.5 py-2 rounded border border-mci-border h-[38px] focus:outline-none focus:border-mci-red">
                <option value="">Select type…</option>
                {PROCEDURE_TYPES.map(([c, n]) => (
                  <option key={c} value={c}>{c} – {n}</option>
                ))}
              </select>
            </div>
          )}
          {category === 'om' && (
            <div className="max-w-lg">
              <label htmlFor="gen-om-doc-type" className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider block mb-1">O&M Document Type</label>
              <select id="gen-om-doc-type" value={docType} onChange={(e) => setDocType(e.target.value)} className="w-full text-sm px-2.5 py-2 rounded border border-mci-border h-[38px] focus:outline-none focus:border-mci-red">
                <option value="">Select type…</option>
                {OM_DOC_TYPES.map(([c, n]) => (
                  <option key={c} value={c}>{c} – {n}</option>
                ))}
              </select>
              <OmTemplateSelects
                projectType={projectType}
                wetTemplateId={wetTemplateId}
                onWetChange={setWetTemplateId}
                psTemplateId={psTemplateId}
                onPsChange={setPsTemplateId}
                fromMaster={fromMaster}
                onFromMasterChange={(key, label) => {
                  setFromMaster(key);
                  setFromMasterLabel(label || '');
                  if (key) {
                    setWetTemplateId('');
                    setPsTemplateId('');
                  }
                }}
              />
            </div>
          )}
        </div>

        <div className="bg-white border border-mci-border rounded-md p-4 shadow-sm">
          <div className="flex items-center gap-2 mb-3.5 pb-2.5 border-b border-gray-100">
            <div className="w-[22px] h-[22px] rounded-full bg-mci-red text-white text-[11px] font-bold flex items-center justify-center shrink-0">5</div>
            <h2 className="text-xs font-bold text-mci-charcoal uppercase tracking-wider">Select Revision</h2>
          </div>
          <div className="mb-2"><span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded bg-blue-50 text-blue-700">Issued for Review</span></div>
          <div className="flex flex-wrap gap-1.5 mb-3">
            {IFR_REVISIONS.map((r) => (
              <button key={r} type="button" disabled={!projectType} onClick={() => selectRev(r, 'review')} className={`font-mono text-sm font-bold px-4 py-1.5 rounded border-[1.5px] transition-all disabled:opacity-30 ${
                revision === r ? 'bg-blue-50 text-blue-700 border-blue-600 border-2' : 'bg-white text-gray-500 border-mci-border hover:border-mci-red'
              }`}>{formatRevisionTag(r)}</button>
            ))}
          </div>
          <div className="h-px bg-gray-100 my-2.5" />
          <div className="mb-2"><span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded bg-green-50 text-green-700">Issued for Approval / Construction</span></div>
          <div className="flex flex-wrap gap-1.5">
            {IFA_REVISIONS.map((r) => (
              <button key={r} type="button" disabled={!projectType} onClick={() => selectRev(r, 'approval')} className={`font-mono text-sm font-bold px-4 py-1.5 rounded border-[1.5px] transition-all disabled:opacity-30 ${
                revision === r ? 'bg-green-50 text-green-700 border-green-600 border-2' : 'bg-white text-gray-500 border-mci-border hover:border-mci-red'
              }`}>{formatRevisionTag(r)}</button>
            ))}
          </div>
        </div>

        <div className="bg-white border border-mci-border rounded-md p-4 shadow-sm">
          <div className="flex items-center gap-2 mb-3.5 pb-2.5 border-b border-gray-100">
            <div className="w-[22px] h-[22px] rounded-full bg-mci-red text-white text-[11px] font-bold flex items-center justify-center shrink-0">6</div>
            <h2 className="text-xs font-bold text-mci-charcoal uppercase tracking-wider">Generated Document Number</h2>
          </div>
          <div className="bg-mci-charcoal rounded-md px-5 py-4 mb-3 flex items-center justify-between relative overflow-hidden">
            <div className="absolute left-0 top-0 bottom-0 w-1 bg-mci-red" />
            <span className={`font-mono text-[15px] font-bold tracking-wide flex-1 pr-3 break-all ${fullNumber ? 'text-white' : 'text-gray-300 font-normal text-sm'}`}>
              {fullNumber || 'Complete all selections above'}
            </span>
            {fullNumber && (
              <button type="button" onClick={copyNum} className="text-xs font-semibold px-3 py-1.5 rounded border border-gray-500 bg-white text-gray-800">
                {copyToast ? 'Copied' : 'Copy'}
              </button>
            )}
          </div>
          <div className="flex gap-2 flex-wrap">
            {!opensBuilder && (
              <button type="button" disabled={!canAdd} onClick={handleAddToRegister} className="inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2 rounded border-[1.5px] bg-mci-red text-white border-mci-red uppercase tracking-wide h-9 disabled:opacity-35 hover:bg-mci-red-dark">+ Add to Register</button>
            )}
            {category === 'om' && fullNumber && (
              <button type="button" disabled={!canOpenOm || opening !== null} aria-busy={opening === 'generator'} onClick={() => launchOnce('generator', registerAndOpen)} className="inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2 rounded border-[1.5px] bg-[#1565A3] text-white border-[#1565A3] uppercase tracking-wide h-9 hover:bg-[#0F4F82] disabled:opacity-35">{opening === 'generator' ? 'Opening\u2026' : 'Register & Open'}</button>
            )}
            {isEngOmm && fullNumber && (
              <button type="button" disabled={!canOpenEngOmm || opening !== null} aria-busy={opening === 'generator'} onClick={() => launchOnce('generator', registerAndOpen)} className="inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2 rounded border-[1.5px] bg-[#1565A3] text-white border-[#1565A3] uppercase tracking-wide h-9 hover:bg-[#0F4F82] disabled:opacity-35">{opening === 'generator' ? 'Opening\u2026' : 'Register & Open'}</button>
            )}
            {isWsp && fullNumber && (
              <button type="button" disabled={!canOpenWsp || opening !== null} aria-busy={opening === 'generator'} onClick={() => launchOnce('generator', registerAndOpen)} className="inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2 rounded border-[1.5px] bg-[#1565A3] text-white border-[#1565A3] uppercase tracking-wide h-9 hover:bg-[#0F4F82] disabled:opacity-35">{opening === 'generator' ? 'Opening\u2026' : 'Register & Open'}</button>
            )}
            {isPcn && fullNumber && (
              <button type="button" disabled={!canOpenPcn || opening !== null} aria-busy={opening === 'generator'} onClick={() => launchOnce('generator', registerAndOpen)} className="inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2 rounded border-[1.5px] bg-[#1565A3] text-white border-[#1565A3] uppercase tracking-wide h-9 hover:bg-[#0F4F82] disabled:opacity-35">{opening === 'generator' ? 'Opening\u2026' : 'Register & Open'}</button>
            )}
            <button type="button" onClick={resetForm} className="inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2 rounded border-[1.5px] bg-transparent text-gray-500 border-gray-300 uppercase tracking-wide h-9 hover:bg-gray-50">Reset</button>
          </div>
          {launchError?.key === 'generator' ? (
            <p role="alert" className="text-[11px] text-mci-red mt-2">{launchError.message}</p>
          ) : null}
          {/* Hide once a template or Master is chosen — Master clears the built-in id. */}
          {!fromMaster && needsWetTemplate && !wetTemplateReady && fullNumber ? (
            <p className="text-[11px] text-amber-700 mt-2" data-testid="template-needed-hint">Select a <strong>WET System O&M Template</strong> before opening the builder.</p>
          ) : null}
          {!fromMaster && needsPsTemplate && !psTemplateReady && fullNumber ? (
            <p className="text-[11px] text-amber-700 mt-2" data-testid="template-needed-hint">Select <strong>PS Go-By</strong> before opening the builder.</p>
          ) : null}
          {!fromMaster && needsCpTemplate && !cpTemplateReady && fullNumber ? (
            <p className="text-[11px] text-amber-700 mt-2" data-testid="template-needed-hint">Select a <strong>CP OMM template</strong> before opening the builder.</p>
          ) : null}
          {!fromMaster && needsFbTemplate && !fbTemplateReady && fullNumber ? (
            <p className="text-[11px] text-amber-700 mt-2" data-testid="template-needed-hint">Select a <strong>FloBoy O&M template</strong> before opening the builder.</p>
          ) : null}
          {!fromMaster && needsEngTemplate && !engTemplateReady && fullNumber ? (
            <p className="text-[11px] text-amber-700 mt-2" data-testid="template-needed-hint">Select an <strong>Engineering O&M template</strong> before opening the builder.</p>
          ) : null}
          {!fromMaster && needsWspTemplate && !wspTemplateReady && fullNumber ? (
            <p className="text-[11px] text-amber-700 mt-2" data-testid="template-needed-hint">Select a <strong>Written Specs template</strong> before opening the builder.</p>
          ) : null}
        </div>

        <div className="bg-white border border-mci-border rounded-md p-4 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <span className="text-[13px] font-bold uppercase tracking-wider text-mci-charcoal">Document Register</span>
              <span className="text-xs text-gray-600 font-semibold bg-gray-100 px-2 py-0.5 rounded-full">{register.length}</span>
            </div>
            {register.length > 0 && (
              <div className="flex gap-1.5">
                <button type="button" onClick={exportCSV} className="text-xs font-semibold px-3 py-1.5 rounded border border-mci-border bg-white">Export CSV</button>
                {canRemoveRows && (
                  <button type="button" onClick={deleteSelected} disabled={selected.size === 0 || deletingSelected} className="text-xs font-semibold px-3 py-1.5 rounded border border-gray-300 text-gray-500 disabled:opacity-40">{deletingSelected ? 'Deleting\u2026' : `Delete selected (${selected.size})`}</button>
                )}
              </div>
            )}
          </div>
          {registerNote ? <p className="text-xs text-amber-700 mb-2">{registerNote}</p> : null}
          {launchError && launchError.key !== 'generator' ? (
            <p role="alert" className="text-xs text-mci-red mb-2">{launchError.message}</p>
          ) : null}
          {register.length === 0 ? (
            <div className="py-8 text-center text-gray-600 text-sm">No documents in the shared register yet.</div>
          ) : (
            <div className="overflow-x-auto nav-scroll">
              <table className="om-register-table w-full border-collapse text-left">
                <thead>
                  <tr className="border-b-2 border-gray-100">
                    {canRemoveRows && <th className="py-1.5 px-2 font-bold text-center" aria-label="Select" />}
                    {['#', 'Document Number', 'Status', 'Client', 'Description', 'Type', ''].map((h) => (
                      <th key={h} className="text-[10px] font-bold text-center text-mci-grey uppercase tracking-wider py-1.5 px-2 whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {register.map((r, idx) => (
                    <tr key={r.id} className={`border-b border-gray-50 ${r.status === 'Superseded' ? 'opacity-55' : ''}`}>
                      {canRemoveRows && (
                        <td className="px-2 py-2">
                          <input type="checkbox" checked={selected.has(r.id)} disabled={deletingSelected} onChange={() => toggleSelected(r.id)} aria-label={`Select ${r.documentNumber}`} />
                        </td>
                      )}
                      <td className="text-[11px] text-gray-600 px-2 py-2">{idx + 1}</td>
                      <td className="px-2 py-2 font-mono text-[11px] font-bold text-mci-red">{r.documentNumber}</td>
                      <td data-label="Status" className="px-2 py-2 text-[10px]">{r.status}</td>
                      <td data-label="Client" className="px-2 py-2 text-xs">{r.client || '\u2014'}</td>
                      <td data-label="Description" className="px-2 py-2 text-xs max-w-[140px] truncate">{r.description || '\u2014'}</td>
                      <td data-label="Type" className="px-2 py-2 text-[10px]">{r.projectType}</td>
                      <td className="px-2 py-2 whitespace-nowrap">
                        {(r.category === 'om' || isEngineeringOmm(r.category, r.docType)) && r.status === 'Current' && (
                          <button type="button" disabled={opening !== null} aria-busy={opening === r.id} onClick={() => launchOnce(r.id, () => openOMFromRegister(r))} className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#1565A3] text-white mr-1 hover:bg-[#0F4F82] disabled:opacity-35">{opening === r.id ? 'Opening\u2026' : 'O&M'}</button>
                        )}
                        {isPcnDoc(r.category, r.docType) && r.status === 'Current' && (
                          <button type="button" disabled={opening !== null} aria-busy={opening === r.id} onClick={() => launchOnce(r.id, () => openOMFromRegister(r))} className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#1565A3] text-white mr-1 hover:bg-[#0F4F82] disabled:opacity-35">{opening === r.id ? 'Opening\u2026' : 'PCN'}</button>
                        )}
                        {isWspDocType(r.docType) && r.status === 'Current' && (
                          <button type="button" disabled={opening !== null} aria-busy={opening === r.id} onClick={() => launchOnce(r.id, () => openOMFromRegister(r))} className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#1565A3] text-white mr-1 hover:bg-[#0F4F82] disabled:opacity-35">{opening === r.id ? 'Opening\u2026' : 'WSP'}</button>
                        )}
                        {canRemoveRows ? (
                          <button type="button" onClick={() => deleteEntry(r.id)} aria-label={`Delete ${r.documentNumber}`} title="Delete this entry and its saved book" className={DELETE_BUTTON_CLASS}>Delete</button>
                        ) : (
                          <span aria-hidden="true" data-delete-spacer="" className={`${DELETE_BUTTON_CLASS} inline-block invisible`}>Delete</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
