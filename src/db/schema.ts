import { sql } from 'drizzle-orm';
import type { TrendItem } from '../lib/trend-types';
import { type AnyPgColumn, bigint, bigserial, boolean, check, date, doublePrecision, index, integer, jsonb, pgTable, primaryKey, serial, smallint, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

export const roles = pgTable('roles', {
  id: smallint('id').primaryKey(),
  name: text('name').notNull().unique(),
});

/** Cities where artists, products and workshops are located. Rows come from OpenStreetMap (osm_*) or the launch seed. */
export const cities = pgTable('cities', {
  id: serial('id').primaryKey(),
  osmType: text('osm_type'),
  osmId: bigint('osm_id', { mode: 'number' }),
  name: text('name').notNull(),
  state: text('state'),
  slug: text('slug').notNull().unique(),
  lat: doublePrecision('lat'),
  lng: doublePrecision('lng'),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
}, t => [uniqueIndex('cities_osm_idx').on(t.osmType, t.osmId)]);
export type CityRow = typeof cities.$inferSelect;

/**
 * A seller adding a place to the City field when they could not find their city. It is live at once (added to the extra areas list) and kept here
 * for an admin to review: status 'live' (not reviewed yet), 'approved' (kept) or 'removed' (taken out of the City field).
 */
export const cityRequests = pgTable('city_requests', {
  id: uuid('id').primaryKey().defaultRandom(),
  requestedBy: text('requested_by').notNull(),
  requestedByName: text('requested_by_name'),
  name: text('name').notNull(),
  placeLabel: text('place_label').notNull(),
  state: text('state'),
  osmType: text('osm_type').notNull(),
  osmId: bigint('osm_id', { mode: 'number' }).notNull(),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  note: text('note'),
  status: text('status').notNull().default('live'),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  decidedAt: timestamp('decided_at', { withTimezone: true, mode: 'date' }),
  decidedBy: text('decided_by'),
}, t => [
  check('city_requests_status_valid', sql`${t.status} in ('live', 'approved', 'removed')`),
  index('city_requests_status_idx').on(t.status),
  index('city_requests_created_idx').on(t.createdAt),
]);
export type CityRequestRow = typeof cityRequests.$inferSelect;

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull(),
  googleSub: text('google_sub').unique(),
  name: text('name').notNull(),
  phone: text('phone'),
  cityId: integer('city_id').references(() => cities.id, { onDelete: 'set null' }),
  active: boolean('active').notNull().default(true),
  /** Set when an admin deletes the account (soft delete). A deleted user is invisible to every lookup. */
  deletedAt: timestamp('deleted_at', { withTimezone: true, mode: 'date' }),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
}, t => [uniqueIndex('users_email_lower_idx').on(sql`lower(${t.email})`), index('users_city_idx').on(t.cityId)]);

/** Backup of an account taken before an admin deactivates, deletes or re-emails it. No foreign key on purpose: it outlives the user. */
export const userArchive = pgTable('user_archive', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull(),
  email: text('email').notNull(),
  googleSub: text('google_sub'),
  reason: text('reason').notNull(),
  snapshot: jsonb('snapshot').notNull(),
  archivedBy: uuid('archived_by'),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
}, t => [
  check('user_archive_reason_valid', sql`${t.reason} in ('deactivated', 'deleted', 'email_changed')`),
  index('user_archive_user_idx').on(t.userId),
]);
export type UserArchiveRow = typeof userArchive.$inferSelect;

export const userRoles = pgTable('user_roles', {
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  roleId: smallint('role_id').notNull().references(() => roles.id, { onDelete: 'restrict' }),
  assignedBy: uuid('assigned_by').references(() => users.id, { onDelete: 'set null' }),
  assignedAt: timestamp('assigned_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
}, t => [primaryKey({ columns: [t.userId, t.roleId] }), index('user_roles_role_idx').on(t.roleId)]);

export const sellerProfiles = pgTable('seller_profiles', {
  userId: uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  displayName: text('display_name').notNull(),
  publicPhone: text('public_phone'),
  publicEmail: text('public_email'),
  /** An address only Craftofy sees, for contacting the seller. Never mapped into a public type. */
  privateEmail: text('private_email'),
  instagram: text('instagram'),
  youtube: text('youtube'),
  bio: text('bio'),
  cityId: integer('city_id').references(() => cities.id, { onDelete: 'set null' }),
  website: text('website'),
  category: text('category'),
  logoUrl: text('logo_url'),
  whatsapp: text('whatsapp'),
  contactMethods: text('contact_methods').array().notNull().default(sql`'{}'::text[]`),
  onboardedAt: timestamp('onboarded_at', { withTimezone: true, mode: 'date' }),
}, t => [index('seller_profiles_city_idx').on(t.cityId)]);

/**
 * A seller's pending change of public or private email: the new address and the hash of the 6-digit code mailed to it.
 * One row per (user, kind); asking again replaces the address and code. The row is deleted when the code is confirmed.
 */
export const emailChangeRequests = pgTable('email_change_requests', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(),
  newEmail: text('new_email').notNull(),
  codeHash: text('code_hash').notNull(),
  codeExpiresAt: timestamp('code_expires_at', { withTimezone: true, mode: 'date' }).notNull(),
  codeAttempts: integer('code_attempts').notNull().default(0),
  codeSends: integer('code_sends').notNull().default(1),
  codeSentAt: timestamp('code_sent_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
}, t => [
  uniqueIndex('email_change_requests_user_kind_idx').on(t.userId, t.kind),
  check('email_change_requests_kind_valid', sql`${t.kind} in ('public', 'private')`),
]);

/** Product categories. Anyone who can create products may add one; names are unique ignoring case. */
export const categories = pgTable('categories', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  /** Stable address of the category page. Made by the database (trigger `categories_set_slug`, function `category_slug_unique`), never in code. */
  slug: text('slug').notNull().default(''),
  /** Two or three sentences about the category, shown above its product list and used as its meta description. Empty = the page uses a generic intro. Set by an admin. */
  description: text('description').notNull().default(''),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
}, t => [uniqueIndex('categories_name_lower_idx').on(sql`lower(${t.name})`), uniqueIndex('categories_slug_idx').on(t.slug).where(sql`${t.slug} <> ''`)]);

/**
 * Admin-managed ways a product came to be listed (Handmade, Curated, Resold, ...). `countsAsHandmade` is the only thing that lets the
 * site call a product "handmade"; `showBadge` decides whether its cards carry a label. Types in use are deactivated, never deleted.
 */
export const sourcingTypes = pgTable('sourcing_types', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  countsAsHandmade: boolean('counts_as_handmade').notNull().default(false),
  showBadge: boolean('show_badge').notNull().default(true),
  position: integer('position').notNull(),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
}, t => [uniqueIndex('sourcing_types_name_lower_idx').on(sql`lower(${t.name})`)]);

export const products = pgTable('products', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  category: text('category').notNull().references(() => categories.name, { onUpdate: 'cascade', onDelete: 'restrict' }),
  cityId: integer('city_id').notNull().references(() => cities.id, { onDelete: 'restrict' }),
  // Null = not classified yet (every product that existed before sourcing types). New products always get an explicit type.
  sourcingTypeId: integer('sourcing_type_id').references(() => sourcingTypes.id, { onDelete: 'restrict' }),
  pricePaise: integer('price_paise'),
  description: text('description').notNull(),
  stock: integer('stock').notNull(),
  status: text('status').notNull().default('APPROVED'),
  imageUrl: text('image_url'),
  sellerId: uuid('seller_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  workshopId: text('workshop_id').references((): AnyPgColumn => workshops.id, { onDelete: 'set null' }),
  pickupLocation: text('pickup_location'),
  publishedBy: uuid('published_by').references(() => users.id, { onDelete: 'set null' }),
  publishedAt: timestamp('published_at', { withTimezone: true, mode: 'date' }),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
}, t => [
  check('products_stock_nonneg', sql`${t.stock} >= 0`),
  check('products_price_nonneg', sql`${t.pricePaise} is null or ${t.pricePaise} >= 0`),
  check('products_status_valid', sql`${t.status} in ('APPROVED', 'DRAFT', 'ARCHIVED')`),
  index('products_status_idx').on(t.status),
  index('products_seller_idx').on(t.sellerId),
  index('products_workshop_idx').on(t.workshopId),
  index('products_city_idx').on(t.cityId),
  index('products_sourcing_idx').on(t.sourcingTypeId),
]);

/** What a workshop or class is about (Yoga, Crochet, ...). `parent_id` lets a topic sit under another one (Prenatal Yoga under Yoga). */
export const workshopTopics = pgTable('workshop_topics', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  parentId: integer('parent_id').references((): AnyPgColumn => workshopTopics.id, { onDelete: 'restrict' }),
  position: integer('position').notNull().default(0),
  active: boolean('active').notNull().default(true),
}, t => [uniqueIndex('workshop_topics_name_lower_idx').on(sql`lower(${t.name})`)]);

export const workshops = pgTable('workshops', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  type: text('type').notNull(), // FREE or PAID; a cache of the price rows (see workshop_prices)
  pricePaise: integer('price_paise').notNull(), // the lowest paid price row, 0 when free
  kind: text('kind').notNull().default('workshop'),
  mode: text('mode').notNull().default('in_person'),
  topicId: integer('topic_id').references(() => workshopTopics.id, { onDelete: 'set null' }),
  cityId: integer('city_id').references(() => cities.id, { onDelete: 'restrict' }), // null only for online listings
  venue: text('venue'),
  seats: integer('seats'), // null for classes (no seat counter)
  booked: integer('booked').notNull().default(0),
  description: text('description').notNull(),
  status: text('status').notNull().default('APPROVED'),
  hostId: uuid('host_id').references(() => users.id, { onDelete: 'restrict' }),
  hostName: text('host_name').notNull(),
  startsAt: timestamp('starts_at', { withTimezone: true, mode: 'date' }).notNull(),
  endsOn: date('ends_on', { mode: 'string' }), // last day of a multi-day event or a class with an end date; null = open-ended class or one-day event
  platform: text('platform'),
  schedule: jsonb('schedule').$type<{ repeat?: string; days: string[]; weeks?: (number | string)[]; time: string; durationMin: number }>(),
  languages: text('languages').array().notNull().default(sql`'{}'::text[]`),
  level: text('level'),
  experience: text('experience'),
  certifications: text('certifications'),
  freeTrial: boolean('free_trial').notNull().default(false),
  freeTrialDays: integer('free_trial_days'),
  // Craft and art workshops: what people make, what is included, what to bring, the minimum age. All optional.
  makes: jsonb('makes').$type<{ title: string; text: string }[]>().notNull().default(sql`'[]'::jsonb`),
  included: text('included').array().notNull().default(sql`'{}'::text[]`),
  bring: text('bring').array().notNull().default(sql`'{}'::text[]`),
  minAge: integer('min_age'),
  whatsapp: text('whatsapp'),
  instagram: text('instagram'),
  website: text('website'),
  images: jsonb('images').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  // Admin-only: how staff reach the host, who added the listing, and the request it came from. Never sent to the public.
  joinLink: text('join_link'), // the instructor's meeting link: staff only, never published
  contactName: text('contact_name'),
  contactPhone: text('contact_phone'),
  /** The host chose to show this number to the audience (a Call button). Off unless ticked; the number is never public otherwise. */
  phonePublic: boolean('phone_public').notNull().default(false),
  contactEmail: text('contact_email'),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  sourceRequestId: uuid('source_request_id'),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
}, t => [
  check('workshops_type_valid', sql`${t.type} in ('FREE', 'PAID')`),
  check('workshops_price_nonneg', sql`${t.pricePaise} >= 0`),
  check('workshops_kind_valid', sql`${t.kind} in ('workshop', 'meetup', 'popup', 'market', 'class')`),
  check('workshops_mode_valid', sql`${t.mode} in ('in_person', 'online', 'hybrid')`),
  check('workshops_min_age_valid', sql`${t.minAge} is null or (${t.minAge} >= 1 and ${t.minAge} <= 99)`),
  check('workshops_trial_days_valid', sql`${t.freeTrialDays} is null or (${t.freeTrialDays} >= 1 and ${t.freeTrialDays} <= 365)`),
  check('workshops_level_valid', sql`${t.level} is null or ${t.level} in ('beginner', 'intermediate', 'advanced', 'all')`),
  check('workshops_place_by_mode', sql`${t.mode} = 'online' or (${t.cityId} is not null and ${t.venue} is not null)`),
  check('workshops_seats_positive', sql`${t.seats} is null or ${t.seats} >= 1`),
  check('workshops_booked_range', sql`${t.booked} >= 0 and (${t.seats} is null or ${t.booked} <= ${t.seats})`),
  check('workshops_status_valid', sql`${t.status} in ('APPROVED', 'DRAFT', 'ARCHIVED')`),
  index('workshops_status_idx').on(t.status),
  index('workshops_host_idx').on(t.hostId),
  index('workshops_starts_idx').on(t.startsAt),
  index('workshops_city_idx').on(t.cityId),
  index('workshops_topic_idx').on(t.topicId),
]);

/** The price plans of a listing (Per session, Monthly, Quarterly, ...). workshops.price_paise / type are derived from these. */
export const workshopPrices = pgTable('workshop_prices', {
  id: serial('id').primaryKey(),
  workshopId: text('workshop_id').notNull().references(() => workshops.id, { onDelete: 'cascade' }),
  label: text('label').notNull(),
  amountPaise: integer('amount_paise').notNull(),
  sessions: integer('sessions'),
  position: integer('position').notNull().default(0),
}, t => [
  check('workshop_prices_amount_nonneg', sql`${t.amountPaise} >= 0`),
  index('workshop_prices_workshop_idx').on(t.workshopId),
]);

export const orders = pgTable('orders', {
  id: text('id').primaryKey(),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  customerName: text('customer_name').notNull(),
  email: text('email').notNull(),
  totalPaise: bigint('total_paise', { mode: 'number' }).notNull(),
  status: text('status').notNull(),
  note: text('note').notNull(),
});

// product_id is intentionally NOT a foreign key: order history must survive deleting a product.
export const orderItems = pgTable('order_items', {
  id: serial('id').primaryKey(),
  orderId: text('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  productId: text('product_id').notNull(),
  name: text('name').notNull(),
  seller: text('seller').notNull(),
  quantity: integer('quantity').notNull(),
  unitPricePaise: integer('unit_price_paise').notNull(),
  lineTotalPaise: bigint('line_total_paise', { mode: 'number' }).notNull(),
}, t => [
  check('order_items_quantity_positive', sql`${t.quantity} >= 1`),
  index('order_items_order_idx').on(t.orderId),
]);

// workshop_id is intentionally NOT a foreign key (same reason).
export const bookings = pgTable('bookings', {
  id: text('id').primaryKey(),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  workshopId: text('workshop_id').notNull(),
  title: text('title').notNull(),
  attendeeName: text('attendee_name').notNull(),
  email: text('email').notNull(),
  quantity: integer('quantity').notNull(),
  totalPaise: bigint('total_paise', { mode: 'number' }).notNull(),
  status: text('status').notNull(),
  note: text('note').notNull(),
}, t => [check('bookings_quantity_positive', sql`${t.quantity} >= 1`)]);

// Persisted id counters so a deleted highest id is never handed out again.
export const idCounters = pgTable('id_counters', {
  prefix: text('prefix').primaryKey(),
  value: integer('value').notNull(),
});

export const productLikes = pgTable('product_likes', {
  productId: text('product_id').notNull().references(() => products.id, { onDelete: 'cascade' }),
  actor: text('actor').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
}, t => [primaryKey({ columns: [t.productId, t.actor] }), index('product_likes_created_idx').on(t.createdAt)]);

export const productEvents = pgTable('product_events', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  productId: text('product_id').notNull().references(() => products.id, { onDelete: 'cascade' }),
  type: text('type').notNull(),
  actor: text('actor').notNull(),
  day: date('day', { mode: 'string' }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
}, t => [
  check('product_events_type_valid', sql`${t.type} in ('view', 'contact', 'artist', 'contact_call', 'contact_email', 'contact_instagram', 'contact_youtube', 'contact_copy')`),
  uniqueIndex('product_events_unique_idx').on(t.productId, t.type, t.actor, t.day),
  index('product_events_day_idx').on(t.day),
]);

/**
 * Time on a product, one row per visitor, product, page and day (the visitor id rotates daily, like product_events).
 * `page` is where the time was spent; only the product page reports today, and a new page needs a new value here.
 * `seconds` is visible time added up across the day's visits and `visits` counts them. Admin-only analytics: logged-in admins and bots are never recorded.
 */
export const productDwell = pgTable('product_dwell', {
  productId: text('product_id').notNull().references(() => products.id, { onDelete: 'cascade' }),
  page: text('page').notNull(),
  actor: text('actor').notNull(),
  day: date('day', { mode: 'string' }).notNull(),
  seconds: integer('seconds').notNull(),
  visits: integer('visits').notNull().default(1),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
}, t => [
  primaryKey({ columns: [t.productId, t.page, t.actor, t.day] }),
  check('product_dwell_page_valid', sql`${t.page} in ('product')`),
  check('product_dwell_seconds_positive', sql`${t.seconds} > 0 and ${t.visits} > 0`),
  index('product_dwell_day_idx').on(t.day),
]);

/** Who has a product page open and visible right now: one row per visitor and product, refreshed by a heartbeat. Rows older than the viewing window are not counted and are swept on the next beat. */
export const productViewers = pgTable('product_viewers', {
  productId: text('product_id').notNull().references(() => products.id, { onDelete: 'cascade' }),
  actor: text('actor').notNull(),
  seenAt: timestamp('seen_at', { withTimezone: true, mode: 'date' }).notNull(),
}, t => [primaryKey({ columns: [t.productId, t.actor] })]);

/** What visitors do on a workshop page, one row per visitor, type and day (the same shape as product_events). Feeds the Trending workshops row. */
export const workshopEvents = pgTable('workshop_events', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  workshopId: text('workshop_id').notNull().references(() => workshops.id, { onDelete: 'cascade' }),
  type: text('type').notNull(),
  actor: text('actor').notNull(),
  day: date('day', { mode: 'string' }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
}, t => [
  check('workshop_events_type_valid', sql`${t.type} in ('view', 'contact', 'contact_whatsapp', 'contact_call', 'contact_instagram', 'contact_website')`),
  uniqueIndex('workshop_events_unique_idx').on(t.workshopId, t.type, t.actor, t.day),
  index('workshop_events_day_idx').on(t.day),
]);

/**
 * One market-trends research run, kept as a draft until an admin publishes it. status 'ok' (items found), 'empty' (nothing usable) or 'failed' (error holds why).
 * Only one row may have published_at set: publishing replaces the previous digest. createdBy and publishedBy are admin ids kept as text, so a removed admin never blocks history.
 */
export const trendDigests = pgTable('trend_digests', {
  id: uuid('id').primaryKey().defaultRandom(),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  createdBy: text('created_by').notNull(),
  model: text('model').notNull(),
  status: text('status').notNull(),
  error: text('error'),
  items: jsonb('items').$type<TrendItem[]>().notNull().default(sql`'[]'::jsonb`),
  publishedAt: timestamp('published_at', { withTimezone: true, mode: 'date' }),
  publishedBy: text('published_by'),
}, t => [
  check('trend_digests_status_valid', sql`${t.status} in ('ok', 'empty', 'failed')`),
  uniqueIndex('trend_digests_one_published_idx').on(sql`(true)`).where(sql`${t.publishedAt} is not null`),
  index('trend_digests_created_idx').on(t.createdAt),
]);
export type TrendDigestRow = typeof trendDigests.$inferSelect;

/** People who want to sell on the marketplace (public form). Phone is format-checked, not verified: an admin calls, then confirms. */
export const listingRequests = pgTable('listing_requests', {
  id: uuid('id').primaryKey().defaultRandom(),
  ownerName: text('owner_name').notNull(),
  phone: text('phone').notNull(),
  email: text('email').notNull(),
  instagram: text('instagram'),
  website: text('website'),
  businessName: text('business_name').notNull(),
  size: text('size').notNull(),
  status: text('status').notNull().default('received'),
  confirmedAt: timestamp('confirmed_at', { withTimezone: true, mode: 'date' }),
  confirmedBy: uuid('confirmed_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
}, t => [
  check('listing_requests_size_valid', sql`${t.size} in ('small', 'medium', 'large')`),
  check('listing_requests_status_valid', sql`${t.status} in ('received', 'confirmed')`),
  index('listing_requests_created_idx').on(t.createdAt),
  index('listing_requests_status_idx').on(t.status),
]);

/** "Host a workshop" submissions from the public form. An admin reads them and, if it fits, creates the workshop. */
export const workshopRequests = pgTable('workshop_requests', {
  id: uuid('id').primaryKey().defaultRandom(),
  hostName: text('host_name').notNull(),
  contactName: text('contact_name').notNull(),
  phone: text('phone').notNull(),
  phonePublic: boolean('phone_public').notNull().default(false), // the host chose to show this number to the audience
  email: text('email').notNull(),
  city: text('city'), // null for an online class
  venue: text('venue'),
  title: text('title').notNull(),
  kind: text('kind').notNull(),
  mode: text('mode').notNull().default('in_person'),
  topicId: integer('topic_id').references(() => workshopTopics.id, { onDelete: 'set null' }),
  description: text('description').notNull(),
  startDate: date('start_date', { mode: 'string' }).notNull(),
  endDate: date('end_date', { mode: 'string' }).notNull(), // the form leaves it blank for a one-day event; the server then stores the start date
  startTime: text('start_time'), // 'HH:MM', optional
  endTime: text('end_time'),
  seats: integer('seats'),
  priceType: text('price_type').notNull(),
  pricePaise: integer('price_paise'),
  instagram: text('instagram'),
  website: text('website'),
  notes: text('notes'),
  images: jsonb('images').$type<string[]>().notNull().default(sql`'[]'::jsonb`), // up to 3 public photo urls, first is the cover
  endsOn: date('ends_on', { mode: 'string' }),
  platform: text('platform'),
  schedule: jsonb('schedule').$type<{ repeat?: string; days: string[]; weeks?: (number | string)[]; time: string; durationMin: number }>(),
  languages: text('languages').array().notNull().default(sql`'{}'::text[]`),
  level: text('level'),
  experience: text('experience'),
  certifications: text('certifications'),
  freeTrial: boolean('free_trial').notNull().default(false),
  freeTrialDays: integer('free_trial_days'),
  // Craft and art workshops: what people make, what is included, what to bring, the minimum age. All optional.
  makes: jsonb('makes').$type<{ title: string; text: string }[]>().notNull().default(sql`'[]'::jsonb`),
  included: text('included').array().notNull().default(sql`'{}'::text[]`),
  bring: text('bring').array().notNull().default(sql`'{}'::text[]`),
  minAge: integer('min_age'),
  joinLink: text('join_link'),
  whatsapp: text('whatsapp'),
  prices: jsonb('prices').$type<{ label: string; amountPaise: number; sessions: number | null }[]>().notNull().default(sql`'[]'::jsonb`),
  listedWorkshopId: text('listed_workshop_id').references(() => workshops.id, { onDelete: 'set null' }),
  status: text('status').notNull().default('unverified'), // 'received' once the emailed code is confirmed, 'listed' once an admin made a listing from it
  codeHash: text('code_hash'),
  codeExpiresAt: timestamp('code_expires_at', { withTimezone: true, mode: 'date' }),
  codeAttempts: integer('code_attempts').notNull().default(0),
  codeSends: integer('code_sends').notNull().default(0),
  codeSentAt: timestamp('code_sent_at', { withTimezone: true, mode: 'date' }),
  verifiedAt: timestamp('verified_at', { withTimezone: true, mode: 'date' }),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
}, t => [
  check('workshop_requests_kind_valid', sql`${t.kind} in ('workshop', 'meetup', 'popup', 'market', 'class')`),
  check('workshop_requests_min_age_valid', sql`${t.minAge} is null or (${t.minAge} >= 1 and ${t.minAge} <= 99)`),
  check('workshop_requests_trial_days_valid', sql`${t.freeTrialDays} is null or (${t.freeTrialDays} >= 1 and ${t.freeTrialDays} <= 365)`),
  check('workshop_requests_mode_valid', sql`${t.mode} in ('in_person', 'online')`),
  check('workshop_requests_place_by_mode', sql`${t.mode} = 'online' or (${t.city} is not null and ${t.venue} is not null)`),
  check('workshop_requests_price_type_valid', sql`${t.priceType} in ('FREE', 'PAID')`),
  check('workshop_requests_dates_ordered', sql`${t.endDate} >= ${t.startDate}`),
  check('workshop_requests_seats_positive', sql`${t.seats} is null or ${t.seats} >= 1`),
  check('workshop_requests_price_nonneg', sql`${t.pricePaise} is null or ${t.pricePaise} >= 0`),
  check('workshop_requests_status_valid', sql`${t.status} in ('unverified', 'received', 'listed', 'on_hold', 'archived')`),
  index('workshop_requests_status_idx').on(t.status),
  index('workshop_requests_created_idx').on(t.createdAt),
]);

/**
 * "Pre-book the next one": a visitor asks the host of an ended workshop to run it again, or when the next one is. The row is saved unverified and
 * only becomes a request (verified_at set) once the emailed code is confirmed. `phone` is for admins only and is never mailed or shown to a host.
 */
export const workshopRepeatRequests = pgTable('workshop_repeat_requests', {
  id: uuid('id').primaryKey().defaultRandom(),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  workshopId: text('workshop_id').notNull(), // the public id (w12); no foreign key, like bookings
  workshopTitle: text('workshop_title').notNull(), // copied, so a renamed or removed listing still reads right
  kind: text('kind').notNull(), // 'again' | 'next'
  name: text('name').notNull(),
  email: text('email').notNull(),
  phone: text('phone'),
  message: text('message'),
  verifiedAt: timestamp('verified_at', { withTimezone: true, mode: 'date' }),
  codeHash: text('code_hash'),
  codeExpiresAt: timestamp('code_expires_at', { withTimezone: true, mode: 'date' }),
  codeAttempts: integer('code_attempts').notNull().default(0),
  codeSentAt: timestamp('code_sent_at', { withTimezone: true, mode: 'date' }),
  codeSends: integer('code_sends').notNull().default(0),
  mailState: text('mail_state').notNull().default('not_sent'), // 'sent' (host) | 'sent_to_team' | 'not_sent'
  closedAt: timestamp('closed_at', { withTimezone: true, mode: 'date' }),
}, t => [
  check('workshop_repeat_requests_kind_valid', sql`${t.kind} in ('again', 'next')`),
  check('workshop_repeat_requests_mail_state_valid', sql`${t.mailState} in ('sent', 'sent_to_team', 'not_sent')`),
  index('workshop_repeat_requests_workshop_idx').on(t.workshopId, t.createdAt),
  index('workshop_repeat_requests_email_idx').on(t.email, t.createdAt),
]);

/** Ordered photos of a product; position 0 is the cover. `s3Key` is null for legacy links that live on other hosts. */
export const productImages = pgTable('product_images', {
  id: uuid('id').primaryKey().defaultRandom(),
  productId: text('product_id').notNull().references(() => products.id, { onDelete: 'cascade' }),
  url: text('url').notNull(),
  s3Key: text('s3_key'),
  position: smallint('position').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
}, t => [uniqueIndex('product_images_product_position_idx').on(t.productId, t.position)]);

/** Admin-editable settings, one row per area (key 'email' today). Secrets inside `value` are encrypted by the settings library, never stored in plain text. */
export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedBy: text('updated_by'),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
});

/** Admin-scheduled festive themes. At most one row has status 'base' (the editable Everyday wording). */
export const siteThemes = pgTable('site_themes', {
  id: serial('id').primaryKey(),
  preset: text('preset').notNull(),
  status: text('status').notNull().default('draft'),
  startsAt: timestamp('starts_at', { withTimezone: true, mode: 'date' }),
  endsAt: timestamp('ends_at', { withTimezone: true, mode: 'date' }),
  config: jsonb('config').notNull(),
  updatedBy: text('updated_by'),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
}, t => [
  check('site_themes_status_valid', sql`${t.status} in ('draft', 'scheduled', 'base')`),
  check('site_themes_window_order', sql`${t.endsAt} is null or ${t.startsAt} is null or ${t.endsAt} > ${t.startsAt}`),
  check('site_themes_scheduled_dates', sql`${t.status} <> 'scheduled' or (${t.startsAt} is not null and ${t.endsAt} is not null)`),
  uniqueIndex('site_themes_one_base_idx').on(t.status).where(sql`${t.status} = 'base'`),
  index('site_themes_window_idx').on(t.startsAt),
]);
export type SiteThemeRow = typeof siteThemes.$inferSelect;

/**
 * Who is walking around the exhibition (/fair) right now. One row per visitor code, refreshed by a heartbeat every few seconds and
 * deleted when stale. Holds no personal data: a random code, a position on the fair floor and the last emote.
 */
export const fairVisitors = pgTable('fair_visitors', {
  code: text('code').primaryKey(),
  x: doublePrecision('x').notNull(),
  y: doublePrecision('y').notNull(),
  facing: text('facing').notNull().default('down'),
  /** One of the ten looks (f1 to m5); null means the look the code starts with. */
  look: text('look'),
  emote: text('emote'),
  emoteSeq: integer('emote_seq').notNull().default(0),
  seenAt: timestamp('seen_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
}, t => [
  check('fair_visitors_facing_valid', sql`${t.facing} in ('up', 'down', 'left', 'right')`),
  index('fair_visitors_seen_idx').on(t.seenAt),
]);

/**
 * Who owns which exhibition code. The first visitor to use a code owns it; only the browser that holds the matching secret can keep using it.
 * Only a hash of the secret is stored. A code that has not been used for 30 days is released.
 */
export const fairCodes = pgTable('fair_codes', {
  code: text('code').primaryKey(),
  tokenHash: text('token_hash').notNull(),
  claimedAt: timestamp('claimed_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  seenAt: timestamp('seen_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
}, t => [index('fair_codes_seen_idx').on(t.seenAt)]);

/** Feedback notes left at the exhibition's mirror, for admins to read. `code` is the visitor's random code, not a person; `source` says whether the fair showed real or sample makers at the time. */
export const fairNotes = pgTable('fair_notes', {
  id: serial('id').primaryKey(),
  code: text('code').notNull(),
  stall: text('stall').notNull(),
  text: text('text').notNull(),
  rating: smallint('rating').notNull().default(0),
  source: text('source').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
}, t => [
  check('fair_notes_rating_valid', sql`${t.rating} between 0 and 5`),
  check('fair_notes_text_length', sql`char_length(${t.text}) between 1 and 280`),
  check('fair_notes_source_valid', sql`${t.source} in ('real', 'sample')`),
  index('fair_notes_created_idx').on(t.createdAt),
]);

/**
 * A visitor code's quests for one day, so progress survives clearing the browser and can be looked back on any day.
 * `quests` is a snapshot of the three quests offered that day (their wording can change later); `progress` holds what was done for each.
 */
export const fairQuestDays = pgTable('fair_quest_days', {
  code: text('code').notNull(),
  day: text('day').notNull(),
  quests: jsonb('quests').notNull(),
  progress: jsonb('progress').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
}, t => [primaryKey({ columns: [t.code, t.day] })]);

/**
 * What a fair player did at the exhibition, one row per action, for the admin "Fair players" page. Holds no personal data: a random player code,
 * the kind of action and a short public detail (a maker id, an item key, an activity or a quest id). Rows older than 90 days are deleted.
 */
export const fairEvents = pgTable('fair_events', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  code: text('code').notNull(),
  kind: text('kind').notNull(),
  detail: text('detail').notNull(),
  at: timestamp('at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
}, t => [
  check('fair_events_kind_valid', sql`${t.kind} in ('stall', 'shortlist', 'activity', 'quest')`),
  index('fair_events_code_idx').on(t.code, t.at),
  index('fair_events_at_idx').on(t.at),
]);

/** Seconds a player code spent in the exhibition on one IST day, counted from the heartbeat. Holds no personal data. Rows older than 90 days are deleted. */
export const fairPlayDays = pgTable('fair_play_days', {
  code: text('code').notNull(),
  day: text('day').notNull(),
  seconds: integer('seconds').notNull().default(0),
  firstAt: timestamp('first_at', { withTimezone: true, mode: 'date' }).notNull(),
  lastAt: timestamp('last_at', { withTimezone: true, mode: 'date' }).notNull(),
}, t => [
  primaryKey({ columns: [t.code, t.day] }),
  index('fair_play_days_day_idx').on(t.day),
]);

/**
 * Admin-editable email templates for seller sends. The body uses a small markup: a blank line separates paragraphs,
 * a line starting `## ` is a heading, lines starting `- ` are bullets, and `{{seller_name}}` is the only placeholder.
 * Three templates are seeded by migration 0045.
 */
export const emailTemplates = pgTable('email_templates', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  subject: text('subject').notNull(),
  bannerUrl: text('banner_url'),
  body: text('body').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  updatedBy: text('updated_by'),
});

/** One row per Send click. Template name, subject, body and banner are snapshots, so later template edits or deletes never change what was sent. */
export const emailSends = pgTable('email_sends', {
  id: uuid('id').primaryKey().defaultRandom(),
  templateId: uuid('template_id').references(() => emailTemplates.id, { onDelete: 'set null' }),
  templateName: text('template_name').notNull(),
  subject: text('subject').notNull(),
  body: text('body').notNull(),
  bannerUrl: text('banner_url'),
  audience: text('audience').notNull(),
  service: text('service').notNull(),
  total: integer('total').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  createdBy: text('created_by'),
}, t => [
  check('email_sends_service_valid', sql`${t.service} in ('resend', 'smtp')`),
  index('email_sends_created_idx').on(t.createdAt),
]);

/** One row per seller in a send. email and name are snapshots. `error` never holds a key or password. */
export const emailSendRecipients = pgTable('email_send_recipients', {
  id: uuid('id').primaryKey().defaultRandom(),
  sendId: uuid('send_id').notNull().references(() => emailSends.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  email: text('email').notNull(),
  name: text('name').notNull(),
  status: text('status').notNull().default('pending'),
  error: text('error'),
  attempts: integer('attempts').notNull().default(0),
  lastAttemptAt: timestamp('last_attempt_at', { withTimezone: true, mode: 'date' }),
  sentAt: timestamp('sent_at', { withTimezone: true, mode: 'date' }),
}, t => [
  check('email_send_recipients_status_valid', sql`${t.status} in ('pending', 'sent', 'failed')`),
  uniqueIndex('email_send_recipients_send_user_idx').on(t.sendId, t.userId),
  index('email_send_recipients_send_status_idx').on(t.sendId, t.status),
  index('email_send_recipients_sent_at_idx').on(t.sentAt),
]);

/** Sellers who opted out of admin emails. The token is the public /unsubscribe/[token] link. */
export const emailUnsubscribes = pgTable('email_unsubscribes', {
  userId: uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  token: text('token').notNull().unique(),
  unsubscribedAt: timestamp('unsubscribed_at', { withTimezone: true, mode: 'date' }),
});
