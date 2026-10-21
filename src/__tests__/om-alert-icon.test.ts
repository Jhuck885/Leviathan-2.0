import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { asMainLinkText } from './fixtures/main-link-text';
import { effectiveAlertText, followsLegendHintText, renderSafetyAlertHtml, renderSafetyAlertsHtml, safeAlertType } from '@/lib/om-safety';
import { SAFETY_ALERT_DEFS, SAFETY_ALERT_TYPES, type SectionSafetyAlert } from '@/lib/om-media';
import { SAFETY_ICON_DATA } from '@/lib/om-safety-icons';
import { renderHmiPlatesHtml } from '@/lib/om-presets/hmi-touchscreen';

const alert = (type: unknown, message = ''): SectionSafetyAlert => ({ id: 'x', type, message }) as unknown as SectionSafetyAlert;
const TYPED = 'Typed {b}bold{/b} <i>x</i> & https://example.com/a?b=1&c=2\n\u2022 one \u2022 two';
const alts = (html: string) => [...html.matchAll(/alt="([^"]*)"/g)].map((m) => m[1]);

describe('alert types', () => {
  it('valid types render byte-identically to main 639410a', () => {
    const parts: string[] = [];
    for (const t of SAFETY_ALERT_TYPES) {
      parts.push(renderSafetyAlertHtml(alert(t, SAFETY_ALERT_DEFS[t].definition)));
      parts.push(renderSafetyAlertHtml(alert(t, TYPED)));
      parts.push(renderSafetyAlertHtml(alert(t, '')));
    }
    expect(createHash('sha256').update(asMainLinkText(parts.join('\n'))).digest('hex')).toBe(
      // Alert label column is 96px (was 158px); with SAFETY_LABEL_COL_PX at 158 the earlier hashes return.
      'b59ed43ded5de9f21e85e3cd463465f673ac9a51a99ecd6afd20f06965ed66a6'
    );
  });

  it('keeps known types', () => {
    for (const t of SAFETY_ALERT_TYPES) expect(safeAlertType(t)).toBe(t);
  });

  it.each(['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'BOGUS', 'note', '', null, undefined, 42, {}, 'NOTE" onerror="x'])(
    'treats %s as NOTE everywhere',
    (t) => {
      expect(safeAlertType(t)).toBe('NOTE');
      const html = renderSafetyAlertHtml(alert(t));
      expect(html).toBe(renderSafetyAlertHtml(alert('NOTE')));
      expect(alts(html)).toEqual(['NOTE']);
      expect(html).toContain(`src="${SAFETY_ICON_DATA.NOTE}"`);
      expect(html).not.toMatch(/\[object|undefined|function|onerror/);
      const eff = effectiveAlertText(alert(t, SAFETY_ALERT_DEFS.NOTE.definition), { items: { NOTE: { label: 'INFO' } } });
      expect(eff.label).toBe('INFO');
    }
  );

  it('prototype keys do not pick up legend overrides of other types', () => {
    const legend = { items: { DANGER: { label: 'HAZARD', definition: 'Changed.' } } };
    const html = renderSafetyAlertHtml(alert('__proto__', SAFETY_ALERT_DEFS.DANGER.definition), '#00468B', legend);
    expect(html).not.toContain('HAZARD');
    expect(alts(html)).toEqual(['NOTE']);
  });

  it('every alt attribute in alert and HMI output is escaped', () => {
    const html =
      renderSafetyAlertsHtml([alert('__proto__'), alert('x"><script>'), alert('DANGER')]) +
      renderHmiPlatesHtml([{ id: 'p', title: 'A "quoted" <b>title</b> & co', description: '', dataUrl: 'data:image/png;base64,AAAA', alerts: [alert('constructor')] } as never]);
    expect(html).not.toContain('<script>');
    for (const a of alts(html)) expect(a).not.toMatch(/[<>"]|&(?!amp;|lt;|gt;|quot;)/);
    expect(alts(html)).toEqual(['NOTE', 'NOTE', 'DANGER', 'A &quot;quoted&quot; &lt;b&gt;title&lt;/b&gt; &amp; co', 'NOTE']);
  });
});

describe('legend hint', () => {
  it('names the label alone when only the label follows the legend', () => {
    expect(followsLegendHintText(false)).toBe('Follows the safety legend');
    expect(followsLegendHintText(true)).toBe('Label follows the safety legend');
  });

  it('a typed message with an inherited label is label-only', () => {
    const eff = effectiveAlertText(alert('DANGER', 'My own text.'), { items: { DANGER: { label: 'HAZARD', definition: 'Changed.' } } });
    expect(eff).toMatchObject({ labelFromLegend: true, definitionFromLegend: false, message: 'My own text.' });
  });
});
