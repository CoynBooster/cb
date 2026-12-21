import { Router } from "express";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { z } from "zod";
import { cbSupportTicketsTable, db } from "@workspace/db";
import { getSignedInUserId, isCBAdmin } from "../lib/cb-auth";

const router = Router();
const inputSchema = z.object({ subject: z.string().trim().min(5).max(120), message: z.string().trim().min(15).max(4000) }).strict();
router.get("/cb/support/tickets", async (req, res) => {
  const userId = getSignedInUserId(req);
  if (!userId) return res.status(401).json({ error: "Sign in to view support tickets." });
  const tickets = await db.select({ id: cbSupportTicketsTable.id, subject: cbSupportTicketsTable.subject, status: cbSupportTicketsTable.status, createdAt: cbSupportTicketsTable.createdAt })
    .from(cbSupportTicketsTable).where(eq(cbSupportTicketsTable.userId, userId)).orderBy(desc(cbSupportTicketsTable.createdAt)).limit(50);
  return res.json({ tickets });
});
router.post("/cb/support/tickets", async (req, res) => {
  const userId = getSignedInUserId(req);
  if (!userId) return res.status(401).json({ error: "Sign in to submit a support ticket." });
  const parsed = inputSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Enter a subject of 5–120 characters and a description of 15–4,000 characters. Never include passwords or API keys." });
  const result = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`cb-support:${userId}`}, 0))`);
    const recent = await tx.select({ id: cbSupportTicketsTable.id }).from(cbSupportTicketsTable)
      .where(and(eq(cbSupportTicketsTable.userId, userId), gte(cbSupportTicketsTable.createdAt, new Date(Date.now() - 3600000)))).limit(5);
    if (recent.length >= 5) return null;
    const [ticket] = await tx.insert(cbSupportTicketsTable).values({ userId, ...parsed.data }).returning({ id: cbSupportTicketsTable.id, subject: cbSupportTicketsTable.subject, status: cbSupportTicketsTable.status, createdAt: cbSupportTicketsTable.createdAt });
    return ticket;
  });
  if (!result) return res.status(429).json({ error: "You can submit up to five support tickets per hour." });
  return res.status(201).json({ ticket: result });
});
router.get("/cb/support/admin/tickets", async (req, res) => {
  const userId = getSignedInUserId(req);
  if (!userId || !(await isCBAdmin(userId))) return res.status(403).json({ error: "Administrator access required." });
  const tickets = await db.select().from(cbSupportTicketsTable).orderBy(desc(cbSupportTicketsTable.createdAt)).limit(100);
  return res.json({ tickets });
});
router.patch("/cb/support/admin/tickets/:id", async (req, res) => {
  const userId = getSignedInUserId(req);
  if (!userId || !(await isCBAdmin(userId))) return res.status(403).json({ error: "Administrator access required." });
  const input = z.object({ status: z.enum(["open", "in_progress", "resolved"]) }).strict().safeParse(req.body);
  const id = z.string().uuid().safeParse(req.params.id);
  if (!input.success || !id.success) return res.status(400).json({ error: "Invalid ticket status or identifier." });
  const [ticket] = await db.update(cbSupportTicketsTable).set({ status: input.data.status, updatedAt: new Date() }).where(eq(cbSupportTicketsTable.id, id.data)).returning({ id: cbSupportTicketsTable.id, status: cbSupportTicketsTable.status });
  return ticket ? res.json({ ticket }) : res.status(404).json({ error: "Ticket not found." });
});
export default router;
