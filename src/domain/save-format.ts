export const SAVE_FORMAT = 100;
export type SaveFormatStatus = 'ok' | 'future' | 'obsolete' | 'unknown';

export function saveFormatStatus(format: unknown): SaveFormatStatus {
  if (typeof format !== 'number' || !Number.isSafeInteger(format)) return 'unknown';
  if (format === SAVE_FORMAT) return 'ok';
  return format > SAVE_FORMAT ? 'future' : 'obsolete';
}
