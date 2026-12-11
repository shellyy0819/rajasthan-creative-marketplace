CREATE TABLE "product_dwell" (
	"product_id" text NOT NULL,
	"page" text NOT NULL,
	"actor" text NOT NULL,
	"day" date NOT NULL,
	"seconds" integer NOT NULL,
	"visits" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_dwell_product_id_page_actor_day_pk" PRIMARY KEY("product_id","page","actor","day"),
	CONSTRAINT "product_dwell_page_valid" CHECK ("product_dwell"."page" in ('product')),
	CONSTRAINT "product_dwell_seconds_positive" CHECK ("product_dwell"."seconds" > 0 and "product_dwell"."visits" > 0)
);
--> statement-breakpoint
ALTER TABLE "product_dwell" ADD CONSTRAINT "product_dwell_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "product_dwell_day_idx" ON "product_dwell" USING btree ("day");