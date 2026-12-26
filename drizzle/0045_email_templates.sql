CREATE TABLE "email_send_recipients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"send_id" uuid NOT NULL,
	"user_id" uuid,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"error" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_attempt_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	CONSTRAINT "email_send_recipients_status_valid" CHECK ("email_send_recipients"."status" in ('pending', 'sent', 'failed'))
);
--> statement-breakpoint
CREATE TABLE "email_sends" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"template_id" uuid,
	"template_name" text NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"banner_url" text,
	"audience" text NOT NULL,
	"service" text NOT NULL,
	"total" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	CONSTRAINT "email_sends_service_valid" CHECK ("email_sends"."service" in ('resend', 'smtp'))
);
--> statement-breakpoint
CREATE TABLE "email_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"subject" text NOT NULL,
	"banner_url" text,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text
);
--> statement-breakpoint
CREATE TABLE "email_unsubscribes" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"token" text NOT NULL,
	"unsubscribed_at" timestamp with time zone,
	CONSTRAINT "email_unsubscribes_token_unique" UNIQUE("token")
);
--> statement-breakpoint
ALTER TABLE "email_send_recipients" ADD CONSTRAINT "email_send_recipients_send_id_email_sends_id_fk" FOREIGN KEY ("send_id") REFERENCES "public"."email_sends"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_send_recipients" ADD CONSTRAINT "email_send_recipients_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_sends" ADD CONSTRAINT "email_sends_template_id_email_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."email_templates"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_unsubscribes" ADD CONSTRAINT "email_unsubscribes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "email_send_recipients_send_user_idx" ON "email_send_recipients" USING btree ("send_id","user_id");--> statement-breakpoint
CREATE INDEX "email_send_recipients_send_status_idx" ON "email_send_recipients" USING btree ("send_id","status");--> statement-breakpoint
CREATE INDEX "email_send_recipients_sent_at_idx" ON "email_send_recipients" USING btree ("sent_at");--> statement-breakpoint
CREATE INDEX "email_sends_created_idx" ON "email_sends" USING btree ("created_at");
--> statement-breakpoint
INSERT INTO "email_templates" ("name", "subject", "banner_url", "body") VALUES (
  'Christmas Vibe invite',
  'Craftofy Christmas Vibe: list your handmade gifts, zero commission',
  'https://craftofy.online/emails/christmas-vibe-banner.gif',
  $body$Dear {{seller_name}},

Christmas is about two weeks away, and buyers are already looking for gifts that are not mass-produced. Scented candles, crochet toys, pipe cleaner trees and hand-painted ornaments are the kind of thing they want.

We are putting together Craftofy Christmas Vibe, a Christmas collection on the marketplace, and we would like your work in it. You keep 100% of every sale. Craftofy takes no commission.

## What you can list

- Christmas products. Three to five pieces is plenty: ornaments, stockings, candles in festive scents, tree toppers, wreaths, cards.
- Stocking fillers under ₹299. Small, low-priced items are the easiest gifts to buy.
- Gift boxes. Pair up with another maker, for example a candle and a crochet piece in one box.
- Personalised orders. Names on stockings, custom scents, family ornament sets.
- A Christmas workshop. A one-hour session such as "make your own pipe cleaner tree" or "pour your own candle".

## Please list by 14 December

Buyers should order by 20 December so gifts arrive before Christmas. Only list items you can finish and ship by then.

If you have questions, or want help adding your products, reply to this email and we will help.

Warm regards,
Team Craftofy$body$
);
--> statement-breakpoint
INSERT INTO "email_templates" ("name", "subject", "banner_url", "body") VALUES (
  'Onboarding steps',
  'Onboarding on Craftofy: seller and workshop host',
  NULL,
  $body$Dear {{seller_name}},

Please find below the steps to onboard on Craftofy as a seller or as a workshop host.

## Onboarding as a seller

- Visit craftofy.online/sell and sign in with Google.
- Complete two short pages: your details and your craft.
- Add your first product with photos and a price.

## Onboarding as a workshop host

- Visit craftofy.online/workshops and select Host a workshop. No sign-in is required.
- Complete the three short steps and confirm your email with the code we send.
- Our team will contact you and publish your workshop.

Should you need any assistance, please reply to this email and we will be glad to help.

Kind regards,
Team Craftofy$body$
);
--> statement-breakpoint
INSERT INTO "email_templates" ("name", "subject", "banner_url", "body") VALUES (
  'Seller follow-up',
  'Your Craftofy shop is ready. Next, add your products',
  NULL,
  $body$Hi {{seller_name}},

Welcome again to Craftofy. Your seller profile is set up, so now buyers need something to see. Here are three quick steps.

## 1. Post your products and workshops

Add your products with clear photos, a short description and a price. If you run workshops, list those too. A shop with a full catalogue gets more enquiries than one with a few items.

## 2. Add your Craftofy profile to your Instagram bio

Once your products are live, put your Craftofy link in your Instagram bio. Customers who find you there can see that you run a real business on Craftofy. That builds trust, and it gives them one place to browse everything you make.

You can find your link on your dashboard: https://craftofy.online/dashboard

## 3. Tag @craftofy_official in your posts and stories

Whenever you post a product or a story, tag @craftofy_official and say where people can find your full catalogue. For example:

- See my full collection on Craftofy. Link in bio. @craftofy_official

We'll reshare the best ones where we can.

When your followers see your products on Craftofy, they can contact you directly, and you keep the relationship with your customer.

Add your first product here: https://craftofy.online/dashboard

Need help uploading your first product? Just reply to this email and we'll walk you through it.

Warm regards,
Team Craftofy
@craftofy_official$body$
);
