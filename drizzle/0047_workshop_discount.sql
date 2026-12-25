ALTER TABLE "workshop_requests" ADD COLUMN "discount_price_paise" integer;--> statement-breakpoint
ALTER TABLE "workshop_requests" ADD COLUMN "discount_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "workshops" ADD COLUMN "discount_price_paise" integer;--> statement-breakpoint
ALTER TABLE "workshops" ADD COLUMN "discount_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "workshop_requests" ADD CONSTRAINT "workshop_requests_discount_valid" CHECK (("workshop_requests"."discount_price_paise" is null or "workshop_requests"."discount_price_paise" > 0) and ("workshop_requests"."discount_until" is null or "workshop_requests"."discount_price_paise" is not null));--> statement-breakpoint
ALTER TABLE "workshops" ADD CONSTRAINT "workshops_discount_valid" CHECK (("workshops"."discount_price_paise" is null or "workshops"."discount_price_paise" > 0) and ("workshops"."discount_until" is null or "workshops"."discount_price_paise" is not null));