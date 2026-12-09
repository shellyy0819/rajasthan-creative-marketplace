CREATE TABLE "product_viewers" (
	"product_id" text NOT NULL,
	"actor" text NOT NULL,
	"seen_at" timestamp with time zone NOT NULL,
	CONSTRAINT "product_viewers_product_id_actor_pk" PRIMARY KEY("product_id","actor")
);
--> statement-breakpoint
ALTER TABLE "product_viewers" ADD CONSTRAINT "product_viewers_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;