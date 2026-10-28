// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

vi.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: { email: 'writer@motorcontrols.com' } } }) }));

import { OmTemplateSelects } from '@/components/OmTemplateSelects';
import { PS_OM_TEMPLATES } from '@/lib/om-ps-templates';
import { CP_OM_TEMPLATES } from '@/lib/om-cp-templates';
import {
  DEFAULT_WET_TEMPLATE_ID,
  NEW_BOOK_WET_TEMPLATE_ID,
  RO_TEMPLATE_ID,
  WET_OM_TEMPLATES,
  WET_PICKER_OPTIONS,
  getWetTemplateMeta,
  isBlankTemplateId,
  isMntFilterTemplateId,
  isWetTemplateId,
} from '@/lib/om-wet-templates';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

function render(projectType: string, wetTemplateId = '', psTemplateId = '') {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() =>
    root!.render(
      createElement(OmTemplateSelects, {
        projectType,
        wetTemplateId: wetTemplateId as never,
        onWetChange: () => {},
        psTemplateId,
        onPsChange: () => {},
      })
    )
  );
  const options = [...host.querySelectorAll('select option')] as HTMLOptionElement[];
  return options.filter((o) => o.value !== '').map((o) => ({ value: o.value, label: o.textContent }));
}

describe('WET system O&M template picker', () => {
  it('offers exactly one template, the official RO Template', () => {
    const opts = render('TRT');
    expect(opts).toHaveLength(1);
    expect(opts[0].value).toBe(RO_TEMPLATE_ID);
    expect(NEW_BOOK_WET_TEMPLATE_ID).toBe(RO_TEMPLATE_ID);
  });

  it('labels that option exactly "RO Template"', () => {
    const [only] = render('TRT');
    expect(only.label).toBe('RO Template');
    expect(WET_PICKER_OPTIONS.map((t) => t.label)).toEqual(['RO Template']);
  });

  it('no longer lists the MNT or Blank WET templates', () => {
    const values = render('TRT').map((o) => o.value);
    expect(values).not.toContain('mmf-filter-maint');
    expect(values).not.toContain('blank');
  });

  it('keeps the stored template name of the master template', () => {
    expect(getWetTemplateMeta(DEFAULT_WET_TEMPLATE_ID)?.label).toBe('TRT · WET · O&M · MMF+RO+PX+CIP');
  });
});

describe('hidden WET templates still resolve for existing books', () => {
  it('keeps MNT and Blank in the template registry', () => {
    expect(WET_OM_TEMPLATES.map((t) => t.id)).toEqual(['ro-template', 'plh-goby', 'mmf-filter-maint', 'blank']);
    for (const id of ['plh-goby', 'mmf-filter-maint', 'blank']) {
      expect(isWetTemplateId(id)).toBe(true);
      expect(getWetTemplateMeta(id)?.id).toBe(id);
    }
    expect(isMntFilterTemplateId('mmf-filter-maint')).toBe(true);
    expect(isBlankTemplateId('blank')).toBe(true);
    expect(getWetTemplateMeta('mmf-filter-maint')?.label).toBe('TRT · WET · MNT · MMF Filter Tank Load');
  });

  it('shows a hidden template as the selected value when one is already set', () => {
    const opts = render('TRT', 'mmf-filter-maint');
    expect(opts.map((o) => o.value)).toEqual([RO_TEMPLATE_ID, 'mmf-filter-maint']);
    expect((host!.querySelector('select') as HTMLSelectElement).value).toBe('mmf-filter-maint');
  });

  it('an existing book on the old WET go-by keeps it selected', () => {
    const opts = render('TRT', DEFAULT_WET_TEMPLATE_ID);
    expect(opts.map((o) => o.value)).toEqual([RO_TEMPLATE_ID, DEFAULT_WET_TEMPLATE_ID]);
    expect((host!.querySelector('select') as HTMLSelectElement).value).toBe(DEFAULT_WET_TEMPLATE_ID);
  });
});

describe('other O&M pickers are unchanged', () => {
  it('FTX (PS) picker lists every PS template', () => {
    expect(render('PS')).toEqual(PS_OM_TEMPLATES.map((t) => ({ value: t.id, label: t.label })));
  });

  it('MCI (CP) picker lists every CP template', () => {
    expect(render('CP', '', 'cp-vms-omm')).toEqual(CP_OM_TEMPLATES.map((t) => ({ value: t.id, label: t.label })));
  });

  it('ENG O&M picker offers Blank (Masters optgroup needs onFromMasterChange)', () => {
    expect(render('ENG')).toEqual([{ value: 'blank', label: 'ENG · Blank' }]);
  });

  it('FB O&M picker lists the PS built-ins (FloBoy default bake)', () => {
    expect(render('FB').map((o) => o.value)).toEqual(PS_OM_TEMPLATES.map((t) => t.id));
  });
});
