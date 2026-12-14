const JAKARTA_TZ = 'Asia/Jakarta';

/**
 * Returns YYYY-MM-DD in Asia/Jakarta timezone.
 */
export function getJakartaToday(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: JAKARTA_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/**
 * Returns YYYY-MM-DDTHH:mm in Asia/Jakarta timezone.
 */
export function getJakartaNowIso(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: JAKARTA_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  const hour = get('hour') === '24' ? '00' : get('hour');
  return `${get('year')}-${get('month')}-${get('day')}T${hour}:${get('minute')}`;
}

export function formatJakartaDate(dateStr: string | Date | null | undefined): string {
  if (!dateStr) return '-';
  const d =
    typeof dateStr === 'string'
      ? new Date(dateStr.length === 10 ? `${dateStr}T00:00:00+07:00` : dateStr)
      : dateStr;
  if (Number.isNaN(d.getTime())) return String(dateStr);
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: JAKARTA_TZ,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}
