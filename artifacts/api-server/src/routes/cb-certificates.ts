import { Router } from "express";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { cbCertificatesTable, cbMt5BridgesTable, db } from "@workspace/db";
import { getSignedInUserId } from "../lib/cb-auth";
import { verifiedCertificate } from "../lib/certificate-record";

const router = Router();
router.get("/cb/certificates/public", async (_req, res) => {
  const rows = await db.select({ id: cbCertificatesTable.id, record: cbCertificatesTable.publicRecord })
    .from(cbCertificatesTable).orderBy(desc(cbCertificatesTable.consentedAt)).limit(200);
  return res.json({ certificates: rows.map((row) => ({ ...row.record, publicationId: row.id })) });
});
router.get("/cb/certificates/:sessionId", async (req, res) => {
  const userId = getSignedInUserId(req);
  if (!userId) return res.status(401).json({ error: "Sign in to download a certificate." });
  const [row] = await db.select().from(cbMt5BridgesTable).where(eq(cbMt5BridgesTable.userId, userId)).limit(1);
  const session = [row?.activeSessionJson, ...(row?.sessionHistoryJson ?? [])].find((s) => s?.sessionId === req.params.sessionId);
  if (!session) return res.status(404).json({ error: "No owned session with that ID exists." });
  try { return res.json(verifiedCertificate(session, session.currency ?? null)); }
  catch { return res.status(409).json({ error: "This session has no complete verified ledger. A certificate cannot be issued." }); }
});
router.post("/cb/certificates/:sessionId/publish", async (req, res) => {
  const userId = getSignedInUserId(req);
  if (!userId) return res.status(401).json({ error: "Sign in to share a certificate." });
  const input = z.object({ consent: z.literal(true), holderName: z.string().trim().min(1).max(48) }).safeParse(req.body);
  if (!input.success) return res.status(400).json({ error: "Explicit permission and a public display name are required." });
  const [row] = await db.select().from(cbMt5BridgesTable).where(eq(cbMt5BridgesTable.userId, userId)).limit(1);
  const session = [row?.activeSessionJson, ...(row?.sessionHistoryJson ?? [])].find((s) => s?.sessionId === req.params.sessionId);
  if (!session) return res.status(404).json({ error: "Session not found." });
  try {
    const record = verifiedCertificate(session, session.currency ?? null);
    // Never publish the login number, email, user ID, broker credentials, or individual trade IDs.
    const publicRecord = { ...record, accountId: "Private", holderName: input.data.holderName };
    await db.insert(cbCertificatesTable).values({ userId, sessionId: record.sessionId, publicRecord })
      .onConflictDoUpdate({ target: [cbCertificatesTable.userId, cbCertificatesTable.sessionId], set: { publicRecord, consentedAt: new Date() } });
    return res.json({ published: true });
  } catch { return res.status(409).json({ error: "A verified completed ledger is required before sharing." }); }
});
router.delete("/cb/certificates/:sessionId/publish", async (req, res) => {
  const userId = getSignedInUserId(req);
  if (!userId) return res.status(401).json({ error: "Sign in to withdraw permission." });
  await db.delete(cbCertificatesTable).where(and(eq(cbCertificatesTable.userId, userId), eq(cbCertificatesTable.sessionId, String(req.params.sessionId))));
  return res.json({ published: false });
});
export default router;
