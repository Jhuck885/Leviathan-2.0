/**
 * The section skeleton follows the document number. A stored PS template id does not
 * override that, except on an exact copy (sourceOutline). A new book's first save
 * drops a leaked PS template id when the number is not PS or FB.
 */
import { describe, expect, it } from 'vitest';
import { lockSession } from '@/lib/om-division-lock';
import { withOwnDivision } from '@/lib/om-book-identity';

const TRT = 'MCI-TRT-9999997-SKEL-OMM-REV0';
const CP = 'MCI-CP-9999997-SKEL-OMM-REV0';
const ENG = 'MCI-ENG-9999997-SKEL-OMM-REV0';
const MNT = 'MCI-TRT-9999997-MNT-REV0';

describe('the number owns the skeleton unless the book is an exact copy', () => {
  it('a plain open with a stale PS id keeps the number skeleton', () => {
    expect(lockSession({ documentNumber: TRT, projectType: 'TRT', psTemplateId: 'ps-go-by', docType: 'OMM' })).toMatchObject({
      division: 'TRT',
      wetTemplateId: 'plh-goby',
    });
    expect(lockSession({ documentNumber: MNT, projectType: 'TRT', psTemplateId: 'ps-go-by', docType: 'MNT' })).toMatchObject({
      division: 'TRT',
      kind: 'MNT',
      wetTemplateId: 'mmf-filter-maint',
    });
    expect(lockSession({ documentNumber: CP, projectType: 'CP', psTemplateId: 'ps-go-by', docType: 'OMM' })).toMatchObject({
      division: 'CP',
      psTemplateId: 'cp-vms-omm',
    });
    expect(lockSession({ documentNumber: ENG, projectType: 'ENG', psTemplateId: 'ps-go-by', docType: 'OMM' })).toMatchObject({
      division: 'ENG',
      psTemplateId: 'blank',
      blank: true,
    });
  });

  it('a new numbered book drops a stale PS id and keeps the number skeleton', () => {
    const leaked = { projectType: 'PS', psTemplateId: 'ps-go-by', docType: 'OMM' };
    const cases: { doc: string; docType?: string; division: string; locked: Record<string, unknown> }[] = [
      { doc: TRT, division: 'TRT', locked: { division: 'TRT', wetTemplateId: 'plh-goby' } },
      { doc: CP, division: 'CP', locked: { division: 'CP', psTemplateId: 'cp-vms-omm' } },
      { doc: ENG, division: 'ENG', locked: { division: 'ENG', psTemplateId: 'blank', blank: true } },
      { doc: MNT, docType: 'MNT', division: 'TRT', locked: { division: 'TRT', kind: 'MNT', wetTemplateId: 'mmf-filter-maint' } },
    ];
    for (const c of cases) {
      const ctx = withOwnDivision({ ...leaked, ...(c.docType ? { docType: c.docType } : {}) }, c.doc);
      expect(ctx.projectType, c.doc).toBe(c.division);
      expect(ctx.psTemplateId, c.doc).toBeUndefined();
      expect(lockSession({ ...ctx, documentNumber: c.doc, docType: c.docType || 'OMM' }), c.doc).toMatchObject(c.locked);
    }
  });

  it('an exact copy keeps the source PS skeleton on a TRT number', () => {
    expect(
      lockSession({
        documentNumber: TRT,
        projectType: 'PS',
        psTemplateId: 'ps-go-by',
        docType: 'OMM',
        sourceOutline: true,
      })
    ).toMatchObject({ division: 'PS', psTemplateId: 'ps-go-by' });
  });
});
