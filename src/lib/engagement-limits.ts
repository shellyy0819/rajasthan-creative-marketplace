import { createLimiter } from './rate-limit';
export let likeLimiter = createLimiter(30, 60_000);
/** Per network address, across all visitor ids: a client that drops the cookie cannot mint unlimited actors. */
export let ipLikeLimiter = createLimiter(120, 60_000);
export let eventLimiter = createLimiter(120, 60_000);
/** Marketing-link beacon: 30 per minute per network address. */
export let leadLimiter = createLimiter(30, 60_000);
/** Marketing leads actually stored: 50 per hour per network address, and 1000 per hour across the whole site (a backstop against a client with many addresses). Only stored leads are counted, so one address cannot use up the site's share. */
export let leadIpStoredLimiter = createLimiter(50, 3_600_000);
export let leadSiteLimiter = createLimiter(1000, 3_600_000);
/** Time-on-product reports, per address our own proxy saw (never the caller's X-Forwarded-For words): one report per page leave, so far fewer than events. */
export let dwellLimiter = createLimiter(30, 60_000);
/** "Viewing now" heartbeats, per address our proxy saw: one every 15 seconds per open product tab. */
export let viewingLimiter = createLimiter(60, 60_000);
/** Cards asking how many people are viewing: one request every 20 seconds per open page. */
export let viewersReadLimiter = createLimiter(30, 60_000);
/** Public listing-request form: 5 per hour per network address. */
export let listingLimiter = createLimiter(5, 3_600_000);
/** Public host-a-workshop form: 5 per hour per network address. */
export let workshopRequestLimiter = createLimiter(5, 3_600_000);
/** Confirming or re-sending a host-a-workshop email code: 30 per hour per network address. */
export let workshopVerifyLimiter = createLimiter(30, 3_600_000);
/** Photo upload permissions for the public host-a-workshop form: 12 per hour per network address (3 photos, a few tries). */
export let requestUploadLimiter = createLimiter(12, 3_600_000);
/** Product photo upload permissions: 60 per hour per signed-in user. */
export let uploadLimiter = createLimiter(60, 3_600_000);
/** Seller logo upload permissions: 20 per hour per signed-in user. */
export let logoLimiter = createLimiter(20, 3_600_000);
/** Seller onboarding submissions: 10 per hour per account, 30 per hour per network address. */
export let onboardingLimiter = createLimiter(10, 3_600_000);
export let ipOnboardingLimiter = createLimiter(30, 3_600_000);
/** A signed-in seller asking for or confirming an email-change code: 20 per hour per account. */
export let emailChangeLimiter = createLimiter(20, 3_600_000);
/** Emails to makers: 5 per hour per network address, and 2 per day for one buyer address and one product. */
export let enquiryLimiter = createLimiter(5, 3_600_000);
export let enquiryPairLimiter = createLimiter(2, 86_400_000);
/** Anonymous emails actually sent, per product: 10 per day. Keyed on the product, because the client address and the typed email can be faked. */
export let enquiryProductLimiter = createLimiter(10, 86_400_000);
/** Anonymous emails actually sent, across the whole site: 100 per hour. A backstop for the mail provider's quota and sender reputation; signed-in buyers are not counted. */
export let enquiryAnonLimiter = createLimiter(100, 3_600_000);
/** Public "Pre-book the next one" form: 5 per hour per network address; 100 per hour across the whole site (a backstop for the mail provider's quota); 30 code checks or re-sends per hour per address. */
export let repeatRequestLimiter = createLimiter(5, 3_600_000);
export let repeatAnonLimiter = createLimiter(100, 3_600_000);
export let repeatVerifyLimiter = createLimiter(30, 3_600_000);
export const resetListingLimiterForTests = () => { listingLimiter = createLimiter(5, 3_600_000); };
export const resetLimitersForTests = () => { emailChangeLimiter = createLimiter(20, 3_600_000); logoLimiter = createLimiter(20, 3_600_000); onboardingLimiter = createLimiter(10, 3_600_000); ipOnboardingLimiter = createLimiter(30, 3_600_000); uploadLimiter = createLimiter(60, 3_600_000); listingLimiter = createLimiter(5, 3_600_000); workshopRequestLimiter = createLimiter(5, 3_600_000); requestUploadLimiter = createLimiter(12, 3_600_000); workshopVerifyLimiter = createLimiter(30, 3_600_000); likeLimiter = createLimiter(30, 60_000); ipLikeLimiter = createLimiter(120, 60_000); eventLimiter = createLimiter(120, 60_000); leadLimiter = createLimiter(30, 60_000); leadSiteLimiter = createLimiter(1000, 3_600_000); leadIpStoredLimiter = createLimiter(50, 3_600_000); dwellLimiter = createLimiter(30, 60_000); viewingLimiter = createLimiter(60, 60_000); viewersReadLimiter = createLimiter(30, 60_000); enquiryLimiter = createLimiter(5, 3_600_000); enquiryPairLimiter = createLimiter(2, 86_400_000); enquiryProductLimiter = createLimiter(10, 86_400_000); enquiryAnonLimiter = createLimiter(100, 3_600_000); repeatRequestLimiter = createLimiter(5, 3_600_000); repeatAnonLimiter = createLimiter(100, 3_600_000); repeatVerifyLimiter = createLimiter(30, 3_600_000); };
