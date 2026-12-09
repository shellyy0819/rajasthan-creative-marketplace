import { formatDuration } from '@/lib/duration';
import type { AdminProduct } from '@/lib/types';

const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** Admin only: how long visitors other than admins spent on a product's page. Never render it for a seller; the data is not sent to one either. */
export function TimeOnPage({ t }: { t?: AdminProduct['timeOnPage'] }) {
  if (!t) return <>Time on page: no visits yet</>;
  return <>Time on page: <b>{formatDuration(t.avgSeconds)} avg</b> · {n(t.visitors, 'visitor', 'visitors')} · {n(t.visits, 'visit', 'visits')} · {formatDuration(t.totalSeconds)} total</>;
}
