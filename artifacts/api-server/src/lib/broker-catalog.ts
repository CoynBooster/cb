import { z } from "zod";

// Never ship guessed broker server names. Operators add exact names only after
// checking the broker's client portal or terminal, with a source and check date.
const serverSchema = z.object({
  broker: z.enum(["exness", "deriv", "weltrade"]),
  env: z.enum(["demo", "real"]),
  name: z.string().trim().min(2).max(128),
  source: z.string().url(),
  verifiedAt: z.string().datetime(),
});
const sourceDomains = { exness: "exness.com", deriv: "deriv.com", weltrade: "weltrade.com" };

export function readBrokerCatalog(raw = process.env.MT5_SERVER_CATALOG_JSON || "[]", now = Date.now()) {
  const servers = z.array(serverSchema).max(500).parse(JSON.parse(raw));
  return servers.filter((server) => {
    const source = new URL(server.source);
    const domain = sourceDomains[server.broker];
    const age = now - Date.parse(server.verifiedAt);
    return source.protocol === "https:" && !source.username && !source.password &&
      (source.hostname === domain || source.hostname.endsWith(`.${domain}`)) &&
      age >= 0 && age <= 90 * 24 * 60 * 60 * 1000;
  });
}
