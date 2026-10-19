import { describe, expect, it } from 'vitest';
import { buildBaseKey, parseDocumentNumber } from '@/domain/document-number';
import type { ProjectTypeCode } from '@/domain/types';

// parseDocumentNumber exactly as on main (aadc9e4), kept here as the reference.
function mainParse(raw: string) {
  const PROJECT_TYPE_RE = 'PS|CP|TRT|FB|ENG';
  const s = (raw || '').trim();
  const revMatch = s.match(/REV([0-9A-Za-z.]+)$/i);
  if (!revMatch) return null;
  const revision = revMatch[1];
  const parts = s.split(/[\u2013\u2014]/);
  let projectType = '';
  let projectNumber = '';
  let docType = '';
  if (parts.length >= 4 && parts[0].toUpperCase() === 'MCI') {
    const typeProj = parts[1].match(new RegExp(`^(${PROJECT_TYPE_RE})-(.+)$`, 'i'));
    if (!typeProj) return null;
    projectType = typeProj[1].toUpperCase();
    projectNumber = typeProj[2].trim();
    const last = parts[parts.length - 1].trim();
    docType = (/^REV/i.test(last) ? parts[parts.length - 2] : last).trim().toUpperCase();
  } else {
    const flat = s.match(
      new RegExp(`^MCI-(${PROJECT_TYPE_RE})-([^-]+)-(.+)-([A-Za-z]{2,4})-REV[0-9A-Za-z.]+$`, 'i')
    );
    if (!flat) return null;
    projectType = flat[1].toUpperCase();
    projectNumber = flat[2].trim();
    docType = flat[4].toUpperCase();
  }
  if (!projectType || !projectNumber || !docType) return null;
  const baseKey = buildBaseKey(projectType as ProjectTypeCode, projectNumber, docType);
  if (!baseKey) return null;
  return { projectType, projectNumber, docType, revision, baseKey };
}

const SHORT_FORM = /^MCI-(PS|CP|TRT|FB|ENG)-[^-]+-(WSP|WS|PCN|OMM|MNT|SOP)-REV[0-9A-Za-z.]+$/i;

const FIXTURES = [
  'MCI\u2013CP-000001\u2013MOTOR CONTROLS, INC.\u2013VIBRATION MONITOR SYSTEM (VMS)\u2013OMM\u2013REV0.1',
  'MCI\u2013PS\u201312345\u2013CLIENT\u2013DESC\u2013OMM\u2013REV0.1',
  'MCI\u2013PS\u2013000001\u2013CLIENT\u2013DESC\u2013OMM\u2013REV0.1',
  'MCI-CP-1-OMM-REV0',
  'MCI-CP-1111111-OMM-REV0',
  'MCI-CP-9999997-E2E-OMM-REV0',
  'MCI-PS-1-OMM-REV0',
  'MCI-PS-123-ACME-PLANT-OMM-REV0.1',
  'MCI-PS-123-XYZ-REV0',
  'MCI-PS-9999996-E2E-OMM-REV0',
  'MCI-PS-9999997',
  'MCI-PS-9999997-E2E-OMM-REV0',
  'MCI-PS-9999997-OMM-REV0',
  'MCI-PS-9999997-OMM-REV0.1',
  'MCI-PS-9999997-OMM-REVA',
  'MCI-PS-9999997-XYZ-REV0',
  'MCI-PS-9999998-OMM-REV0',
  'MCI-PS-OMM-REV0',
  'MCI-TRT-0000502-ACME-PLANT-OMM-REV0.1',
  'MCI-TRT-1-OMM-REV0',
  'MCI-TRT-9999997-OMM-REV0',
  'MCI-TRT-9999998-OMM-REV0',
  'MCI-XX-123-OMM-REV0',
  'MCI-XX-9999997-OMM-REV0',
  'MCI\u2013PS-12345\u2013Acme\u2013Lift Station\u2013OMM\u2013REV0',
  'MCI\u2013PS-12345\u2013Acme\u2013Lift Station\u2013WS\u2013REV0',
  'MCI\u2013PS-12345\u2013CLIENT\u2013DESC\u2013OMM\u2013REV0.1',
  'MCI\u2013PS-123\u2013Acme\u2013Desc\u2013XYZ\u2013REV0',
  'MCI\u2013PS-9999997\u2013E2E\u2013OMM\u2013REV0',
  'MCI\u2013PS-9999997\u2013OMM\u2013REV0',
  'MCI\u2013PS-123\u2013A\u2013B\u2013IOM\u2013REV0',
  'PCN-77',
  'UNNUMBERED-abcdefghij0123456789',
  'TEMPLATE::user:x',
  '',
  'not a number',
];

function generated(): string[] {
  const out: string[] = [];
  const types = ['PS', 'CP', 'TRT', 'FB', 'ENG', 'ps', 'XX'];
  const nums = ['123', '0000502', '12.5', 'A1', '12_3', '12 3', '12/3', '12#3', ' 12 ', '12–3'];
  const middles = ['', 'ACME', 'ACME-PLANT', 'E2E', 'A B', 'X–Y'];
  const docTypes = ['OMM', 'WSP', 'WS', 'PCN', 'MNT', 'SOP', 'omm', 'IOM', 'XYZ', 'AB', 'ABCDE', 'A'];
  const revs = ['REV0', 'REV0.1', 'rev2', 'REVA', 'REV'];
  const seps: [string, string][] = [['-', '-'], ['\u2013', '-'], ['\u2014', '-'], ['\u2013', '\u2013']];
  for (const t of types)
    for (const n of nums)
      for (const m of middles)
        for (const d of docTypes)
          for (const r of revs)
            for (const [outer, inner] of seps) {
              const segs = ['MCI', `${t}${inner}${n}`, ...(m ? [m] : []), d, r];
              out.push(segs.join(outer));
            }
  return out;
}

function compareParsers(inputs: string[]) {
  let oldParsed = 0;
  let identical = 0;
  let newShort = 0;
  const changed: string[] = [];
  const unexpectedNew: string[] = [];
  for (const n of inputs) {
    const before = mainParse(n);
    const after = parseDocumentNumber(n);
    if (before) {
      oldParsed += 1;
      if (JSON.stringify(after) === JSON.stringify(before)) identical += 1;
      else changed.push(n);
    } else if (after) {
      if (SHORT_FORM.test(n.trim())) newShort += 1;
      else unexpectedNew.push(n);
    }
  }
  return { total: inputs.length, oldParsed, identical, changed, newShort, unexpectedNew };
}

describe('parseDocumentNumber against main (aadc9e4)', () => {
  it('every number main parsed parses identically; the only new parses are the short form', () => {
    const r = compareParsers([...FIXTURES, ...generated()]);
    if (process.env.PRINT_COMPAT) console.log(JSON.stringify({ ...r, changed: r.changed.length, unexpectedNew: r.unexpectedNew.length }));
    expect(r.changed).toEqual([]);
    expect(r.unexpectedNew).toEqual([]);
    expect(r.oldParsed).toBeGreaterThan(1000);
    expect(r.newShort).toBeGreaterThan(0);
  });

  it('the named cases read exactly as on main', () => {
    for (const n of [
      'MCI\u2013PS-123\u2013A\u2013B\u2013IOM\u2013REV0',
      'MCI-PS-12_3-ACME-OMM-REV0',
      'MCI-PS-12 3-ACME-OMM-REV0',
      'MCI-PS-12/3-ACME-OMM-REV0',
      'MCI-PS-12#3-ACME-OMM-REV0',
    ]) {
      expect(mainParse(n), n).not.toBeNull();
      expect(parseDocumentNumber(n), n).toEqual(mainParse(n));
    }
  });
});
