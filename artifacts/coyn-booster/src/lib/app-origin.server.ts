export function appOrigin(developmentOrigin?: string): string {
  const configured = process.env.APP_URL || process.env.VITE_PUBLIC_APP_URL;
  if (!configured && process.env.NODE_ENV === "production") throw new Error("APP_URL must be configured before production callbacks can be used.");
  const url = new URL(configured || developmentOrigin || "http://localhost:5173");
  if (url.username || url.password || url.search || url.hash || url.pathname !== "/" ||
      (process.env.NODE_ENV === "production" && url.protocol !== "https:")) throw new Error("APP_URL must be a canonical HTTPS origin, without a path or credentials.");
  return url.origin;
}
