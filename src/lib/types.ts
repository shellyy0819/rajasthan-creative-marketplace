import type { Kind, Level, Mode, PriceRow, Schedule } from './workshop-listing';
/** How a product came to be listed. Managed by admins; see lib/sourcing-types.ts. */
export type SourcingType = { id: number; name: string; countsAsHandmade: boolean; showBadge: boolean; position: number; active: boolean };
export type AdminSourcingType = SourcingType & { productCount: number };
export type Product = {
  id: string; name: string; category: string; city: string; cityId: number; citySlug: string; cityState?: string; pricePaise: number | null;
  seller: string; description: string; stock: number; status: string;
  instagram?: string; youtube?: string; phone?: string; whatsapp?: string; email?: string; imageUrl?: string; workshopId?: string;
  sourcing?: Pick<SourcingType, 'id' | 'name' | 'countsAsHandmade' | 'showBadge'>;
  images?: string[]; likeCount?: number; sellerSlug?: string; sellerLogo?: string; artistBio?: string; artistCity?: string;
};
/** What admins and sellers see: the public product plus ownership and publishing details. */
export type AdminProduct = Product & {
  sellerId: string; sellerEmail: string; pickupLocation?: string; publishedBy?: string; publishedAt?: string;
  publishedByEmail?: string; workshopTitle?: string; createdAt?: string; updatedAt?: string;
  /** Admin only, never set for a seller: time visitors other than admins spent on the product page, all time. Absent when nobody has yet. */
  timeOnPage?: { visitors: number; visits: number; totalSeconds: number; avgSeconds: number };
};
export type Workshop = {
  id: string; title: string; type: 'FREE' | 'PAID'; pricePaise: number;
  kind: Kind; mode: Mode; topicId: number | null; topic?: { id: number; name: string; slug: string };
  city: string | null; cityId: number | null; citySlug: string | null; cityState?: string;
  venue: string | null; date: string; time: string; endsOn: string | null; seats: number | null; booked: number;
  host: string; description: string; status: string; hostId?: string;
  /** The host's public profile page, /artists/<hostSlug>. Only for a published listing whose host has an account. */
  hostSlug?: string;
  /** When the listing was added (ISO). Public, unlike the admin-only createdAt; the offer markup states it as validFrom. */
  listedAt?: string;
  /** The host's profile photo (https), only for a published listing whose host has uploaded one. */
  hostLogo?: string;
  platform: string | null; schedule: Schedule | null; languages: string[]; level: Level | null;
  experience: string | null; certifications: string | null; freeTrial: boolean; freeTrialDays: number | null;
  makes: { title: string; text: string }[]; included: string[]; bring: string[]; minAge: number | null;
  whatsapp: string | null; instagram: string | null; website: string | null; images: string[]; prices: PriceRow[];
  /** The host's special price (paise, below the normal price) and when it ends (ISO; absent: until changed). Public. Use activeDiscount() to see whether it applies now. */
  discountPricePaise?: number; discountUntil?: string; discountCondition?: string;
  /** Public: the host's phone number, only when the host chose to show it. */
  publicPhone?: string;
  /** Admin-only: how staff reach the host, who added the listing and which request it came from. The public mapper never sets these. */
  phonePublic?: boolean; contactName?: string; contactPhone?: string; contactEmail?: string; createdBy?: string; sourceRequestId?: string; joinLink?: string; createdAt?: string;
};
export type OrderItem = {
  productId: string; name: string; seller: string; quantity: number;
  unitPricePaise: number; lineTotalPaise: number;
};
export type Order = {
  id: string; createdAt: string; userEmail: string; customerName: string; email: string;
  items: OrderItem[]; totalPaise: number; status: string; note: string;
};
export type Booking = {
  id: string; createdAt: string; userEmail: string; workshopId: string; title: string; attendeeName: string;
  email: string; quantity: number; totalPaise: number; status: string; note: string;
};
export type ContactMethod = 'whatsapp' | 'instagram' | 'website' | 'phone';
export type SellerProfile = {
  userId: string; displayName: string; publicPhone?: string; publicEmail?: string; /** Seen by the seller and Craftofy only; never put it in a public type. */ privateEmail?: string; instagram?: string; youtube?: string; bio?: string; city?: string; cityId?: number;
  website?: string; category?: string; logoUrl?: string; whatsapp?: string; contactMethods?: ContactMethod[]; onboardedAt?: string;
};
export type AdminUser = {
  id: string; email: string; name: string; active: boolean; roles: ('seller' | 'admin')[]; createdAt: string;
  products: number; workshops: number; orders: number; bookings: number;
  /** The admin's switch for the seller Analytics tab (false for anyone without a seller profile). */
  analyticsAccess: boolean;
};
/** What deactivating or deleting an account would change; shown to an admin before they confirm. */
export type UserImpact = {
  email: string; roles: ('seller' | 'admin')[];
  liveProducts: number; draftProducts: number; liveWorkshops: number; bookingsOnLiveWorkshops: number; ordersPlaced: number; bookingsMade: number;
  protectedReason?: 'yourself' | 'bootstrap admin' | 'last active admin';
};
/** Shape of data/db.json (the old JSON-file store); still the seed format. */
export type LegacyProduct = Product & { artistName?: string };
export type Db = { products: LegacyProduct[]; workshops: Workshop[]; orders: Order[]; bookings: Booking[]; counters?: { p?: number; w?: number } };
