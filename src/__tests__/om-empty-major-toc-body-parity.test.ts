/**
 * Permanent: every existing major in the TOC prints its heading in the body.
 * One path for every builder (no projectType / template-id gates).
 *
 * @vitest-environment node
 */
import { describe, expect, it } from 'vitest';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { getOmTemplate } from '@/lib/om-template';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { initialOmFields, initialOmMedia } from '@/lib/om-defaults';

type Builder = { name: string; ctx: Record<string, unknown> };

const BUILDERS: Builder[] = [
  {
    name: 'PS',
    ctx: {
      documentNumber: 'MCI-PS-9999997-OMM-REV0',
      projectType: 'PS',
      projectNumber: '9999997',
      client: 'T',
      description: 'T',
      docType: 'OMM',
      psTemplateId: 'ps-go-by',
      revision: '0',
      revisionLabel: 'REV0',
    },
  },
  {
    name: 'FB',
    ctx: {
      documentNumber: 'MCI-FB-9999997-OMM-REV0',
      projectType: 'FB',
      projectNumber: '9999997',
      client: 'T',
      description: 'T',
      docType: 'OMM',
      revision: '0',
      revisionLabel: 'REV0',
    },
  },
  {
    name: 'WET/TRT',
    ctx: {
      documentNumber: 'MCI-TRT-9999997-OMM-REV0',
      projectType: 'TRT',
      projectNumber: '9999997',
      client: 'T',
      description: 'T',
      docType: 'OMM',
      wetTemplateId: 'plh-goby',
      revision: '0',
      revisionLabel: 'REV0',
    },
  },
  {
    name: 'CP',
    ctx: {
      documentNumber: 'MCI-CP-9999997-OMM-REV0',
      projectType: 'CP',
      projectNumber: '9999997',
      client: 'T',
      description: 'T',
      docType: 'OMM',
      psTemplateId: 'cp-vms-omm',
      revision: '0',
      revisionLabel: 'REV0',
    },
  },
];

function printSurfaces(ctx: Record<string, unknown>, clearMajor?: number) {
  const tpl = getOmTemplate(String(ctx.projectType || ''), {
    wetTemplateId: ctx.wetTemplateId as string | undefined,
    psTemplateId: ctx.psTemplateId as string | undefined,
    documentNumber: ctx.documentNumber as string | undefined,
    docType: ctx.docType as string | undefined,
    blankDocument: ctx.blankDocument as boolean | undefined,
  } as never);
  const fields = initialOmFields(ctx as never);
  const mediaMap = initialOmMedia(
    String(ctx.projectType || ''),
    null,
    false,
    ctx.psTemplateId as string | undefined,
    ctx.wetTemplateId as string | undefined,
    ctx.docType as string | undefined,
    ctx.documentNumber as string | undefined,
  );
  if (clearMajor != null) {
    for (const [id, , num] of tpl.fixed as [string, number, string, string][]) {
      if (String(num) === String(clearMajor) || String(num).startsWith(clearMajor + '.')) {
        fields[id] = '';
        delete mediaMap[id];
      }
    }
  }
  const html = buildOmDocumentHtml({
    ctx: ctx as never,
    cover: emptyCover(),
    revisionRows: defaultRevisionRows(ctx as never),
    fields,
    mediaMap,
    customSections: {},
    sectionOverrides: emptySectionOverrides(),
    fixed: tpl.fixed,
  });
  const toc = [...html.matchAll(/data-toc-sec="([^"]+)"/g)].map((m) => m[1]);
  const body = [...html.matchAll(/data-sec="([^"]+)"/g)].map((m) => m[1]);
  const tocMajors = toc.filter((s) => !s.includes('.')).sort();
  const bodyMajors = body.filter((s) => !s.includes('.')).sort();
  return { toc, body, tocMajors, bodyMajors, html };
}

describe('empty existing majors: TOC majors == printed body majors', () => {
  for (const b of BUILDERS) {
    it(`${b.name}: stock book TOC majors match body majors`, () => {
      const { tocMajors, bodyMajors } = printSurfaces(b.ctx);
      expect(bodyMajors, `${b.name} body majors`).toEqual(tocMajors);
    });
  }

  it('CP blank: Section 1 stays in TOC and body', () => {
    const { toc, body, tocMajors, bodyMajors } = printSurfaces({
      documentNumber: 'MCI-CP-9999997-OMM-REV0',
      projectType: 'CP',
      projectNumber: '9999997',
      client: 'T',
      description: 'T',
      docType: 'OMM',
      psTemplateId: 'blank',
      blankDocument: true,
      revision: '0',
      revisionLabel: 'REV0',
    });
    expect(toc).toContain('1');
    expect(body).toContain('1');
    expect(bodyMajors).toEqual(tocMajors);
  });

  it('CP VMS: empty Section 4 COMPONENTS is in TOC and body', () => {
    const { toc, body } = printSurfaces(BUILDERS.find((x) => x.name === 'CP')!.ctx);
    expect(toc).toContain('4');
    expect(body).toContain('4');
  });

  it('PS: clearing Section 2 content keeps 2 in TOC and body', () => {
    const { toc, body, tocMajors, bodyMajors } = printSurfaces(
      BUILDERS.find((x) => x.name === 'PS')!.ctx,
      2
    );
    expect(toc).toContain('2');
    expect(body).toContain('2');
    expect(bodyMajors).toEqual(tocMajors);
  });

  it('FB: clearing Section 2 content keeps 2 in TOC and body', () => {
    const { toc, body, tocMajors, bodyMajors } = printSurfaces(
      BUILDERS.find((x) => x.name === 'FB')!.ctx,
      2
    );
    expect(toc).toContain('2');
    expect(body).toContain('2');
    expect(bodyMajors).toEqual(tocMajors);
  });
});
