import type { ReactNode } from 'react';
import { PreBookButton } from '../PreBookButton';
import type { Workshop } from '@/lib/types';
import './EndedActions.css';

/**
 * The controls of an ended workshop or class page: "Pre-book the next one" and, when this viewer may see it, Share.
 * One set of markup: in the hero on wide screens, a bar fixed to the bottom of the screen on phones (EndedActions.css).
 */
export function EndedActions({ w, share }: { w: Pick<Workshop, 'id'>; share?: ReactNode }) {
  return (
    <div className="ended-actions">
      <PreBookButton workshopId={w.id} />
      {share && <div className="share-slot">{share}</div>}
    </div>
  );
}
