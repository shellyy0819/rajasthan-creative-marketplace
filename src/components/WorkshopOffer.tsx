import { activeDiscount, discountUntilLabel } from '@/lib/workshop-discount';
import { money } from '@/lib/money';
import type { Workshop } from '@/lib/types';

/**
 * The host's special price on a workshop or class page: "Special price ₹999 (₹1,199) · till 31 Dec, 6:00 pm". Nothing when there is none, it has ended
 * (decided from the clock on every read), or it is not lower than the normal price.
 */
export function WorkshopOffer({ w }: { w: Pick<Workshop, 'type' | 'pricePaise' | 'discountPricePaise' | 'discountUntil'> }) {
  const d = activeDiscount(w);
  if (!d) return null;
  return (
    <p className="ws-offer" data-testid="workshop-offer">
      <strong>Special price {money(d.paise)}</strong> <s>{money(w.pricePaise)}</s>
      {d.until && <span className="ws-offer-until"> · till {discountUntilLabel(d.until)}</span>}
    </p>
  );
}
