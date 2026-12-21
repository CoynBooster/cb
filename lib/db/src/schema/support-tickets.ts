import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const cbSupportTicketsTable = pgTable("cb_support_tickets", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: text("user_id").notNull(),
  subject: text("subject").notNull(),
  message: text("message").notNull(),
  status: text("status").notNull().default("open"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [index("cb_support_member_created").on(table.userId, table.createdAt)]);
