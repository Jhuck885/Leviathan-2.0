import { FTX_STANDARD_VERBIAGE } from '@/lib/om-presets/ftx-standard-verbiage';
import { WET_STANDARD_VERBIAGE } from '@/lib/om-presets/wet-standard-verbiage';
import { WET_0544_LIVE } from '@/lib/om-presets/wet-0544-live';
import { MNT_FILTER_FIELDS } from '@/lib/om-template-mnt-filter';
import { isMntFilterTemplateId } from '@/lib/om-wet-templates';

export function stockBodyForField(
  id: string,
  projectType: string,
  wetTemplateId?: string | null
): string {
  const type = (projectType || '').toUpperCase();
  if (type === 'PS') return (FTX_STANDARD_VERBIAGE[id] || '').trim();
  if (type === 'TRT' && isMntFilterTemplateId(wetTemplateId)) {
    return (MNT_FILTER_FIELDS[id] || '').trim();
  }
  if (type === 'TRT') return (WET_0544_LIVE[id] || WET_STANDARD_VERBIAGE[id] || '').trim();
  return '';
}
