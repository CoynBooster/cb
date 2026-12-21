import { jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

export const cbCertificatesTable = pgTable("cb_certificate_publications", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: text("user_id").notNull(),
  sessionId: text("session_id").notNull(),
  publicRecord: jsonb("public_record").$type<Record<string, unknown>>().notNull(),
  consentedAt: timestamp("consented_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex("cb_certificate_member_session").on(table.userId, table.sessionId)]);
