import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";
export const reports = sqliteTable("reports", { id:text("id").primaryKey(), title:text("title").notNull(), body:text("body").notNull(), location:text("location").notNull(), category:text("category").notNull(), imageKey:text("image_key"), author:text("author").notNull(), status:text("status").notNull(), ownerId:text("owner_id"), hidden:integer("hidden").notNull().default(0), created:integer("created").notNull(),
  // Reenvío por correo (envios/enviar.mjs). forwardStatus: "pendiente" | "enviado" | "fallido" | "sin_entidad" | "no" (avisos anteriores al reenvío).
  entity:text("entity"), forwardStatus:text("forward_status").notNull().default("no"), forwardAttempts:integer("forward_attempts").notNull().default(0), forwardedAt:integer("forwarded_at"), forwardError:text("forward_error") });
export const comments = sqliteTable("comments", {id:text("id").primaryKey(), reportId:text("report_id").notNull().references(()=>reports.id), body:text("body").notNull(), author:text("author").notNull(), ownerId:text("owner_id"), hidden:integer("hidden").notNull().default(0), created:integer("created").notNull()});

export const flags = sqliteTable("flags",{id:text("id").primaryKey(),targetId:text("target_id").notNull(),kind:text("kind").notNull(),reason:text("reason").notNull(),userId:text("user_id").notNull(),created:integer("created").notNull()});
export const writeLimits=sqliteTable("write_limits",{userId:text("user_id").primaryKey(),window:integer("window").notNull(),count:integer("count").notNull()});
/** Challenges ya usados: cada uno vale para un solo envío (antispam). */
export const usedChallenges=sqliteTable("used_challenges",{nonce:text("nonce").primaryKey(),expires:integer("expires").notNull()});

/** Solo hay autorización para avisos nuevos cuyo autor solicita el envío. */
export const forwardDeliveries=sqliteTable("forward_deliveries",{
  reportId:text("report_id").primaryKey().references(()=>reports.id),
  consentedAt:integer("consented_at").notNull(),
  state:text("state").notNull().default("solicitado"),
  dedupeKey:text("dedupe_key").unique(),
  recipient:text("recipient"),providerId:text("provider_id"),errorCode:text("error_code"),
});
