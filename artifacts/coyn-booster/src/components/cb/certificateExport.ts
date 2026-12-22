import { memberFetch } from "./SiteAuth";
export interface CertificateData {
  sessionId: string;
  botName: string;
  holderName?: string;
  status: "active" | "completed";
  accountId: string;
  accountMode: "demo" | "real";
  symbol: string;
  strategyLabel: string;
  startedAt: string;
  endedAt: string | null;
  startBalance: number;
  endBalance: number;
  trades: number;
  wins: number;
  losses: number;
  netPnl: number;
  currency: string;
}

export function formatDuration(startedAt: string, endedAt: string | null, nowMs = Date.now()): string {
  const start = new Date(startedAt).getTime();
  const end = endedAt ? new Date(endedAt).getTime() : nowMs;
  const totalSec = Math.max(0, Math.floor((end - start) / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(hrs)}h ${pad(mins)}m ${pad(secs)}s`;
}

export function formatJohannesburgTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-ZA", {
      timeZone: "Africa/Johannesburg",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleTimeString();
  }
}

export function formatJohannesburgDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-ZA", {
      timeZone: "Africa/Johannesburg",
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleString();
  }
}

export function currencyFlag(currency?: string | null): string {
  switch ((currency || "USD").toUpperCase()) {
    case "USD":
      return "🇺🇸";
    case "GBP":
      return "🇬🇧";
    case "EUR":
      return "🇪🇺";
    case "ZAR":
      return "🇿🇦";
    case "AUD":
      return "🇦🇺";
    case "BTC":
      return "₿";
    case "ETH":
      return "Ξ";
    case "USDT":
    case "USDC":
      return "💵";
    default:
      return "🌐";
  }
}

function money(v: number, currency: string): string {
  const sign = v < 0 ? "-" : "";
  return `${sign}${Math.abs(v).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ${currency}`;
}

function maskedAccountId(accountId: string): string {
  return accountId.length > 4 ? `••••${accountId.slice(-4)}` : accountId;
}

async function renderCertificate(cert: CertificateData): Promise<HTMLCanvasElement> {
  const width = 1600;
  const height = 1040;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Your browser does not support certificate rendering.");

  // Deep obsidian prop-firm certificate background
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, "#07110C");
  bg.addColorStop(0.5, "#050706");
  bg.addColorStop(1, "#08100C");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Top radial emerald spotlight
  const glow = ctx.createRadialGradient(width / 2, 160, 40, width / 2, 160, 720);
  glow.addColorStop(0, "rgba(16,185,129,0.22)");
  glow.addColorStop(1, "rgba(16,185,129,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Ornate prop-firm double border + gold-emerald corner accents
  ctx.strokeStyle = "rgba(52,211,153,0.6)";
  ctx.lineWidth = 4;
  ctx.strokeRect(36, 36, width - 72, height - 72);

  ctx.strokeStyle = "rgba(255,255,255,0.14)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(56, 56, width - 112, height - 112);

  // Corner L-brackets
  const corners = [
    [72, 72, 1, 1],
    [width - 72, 72, -1, 1],
    [72, height - 72, 1, -1],
    [width - 72, height - 72, -1, -1],
  ] as const;
  ctx.strokeStyle = "#34D399";
  ctx.lineWidth = 3;
  for (const [x, y, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(x, y + dy * 34);
    ctx.lineTo(x, y);
    ctx.lineTo(x + dx * 34, y);
    ctx.stroke();
  }

  // Exactly one brand logo, shared with navigation and authentication.
  const cx = width / 2;
  const logo = new Image();
  logo.src = `${import.meta.env.BASE_URL}coyn-booster-mascot.png`;
  await logo.decode();
  ctx.drawImage(logo, cx - 58, 84, 116, 116);

  // Prop-firm centered title + DEMO / REAL badge + Custom Holder Name
  const holder = (cert.holderName || "CB Trader").trim() || "CB Trader";
  const isReal = cert.accountMode === "real";

  // Top-right DEMO / REAL ribbon badge
  ctx.save();
  ctx.fillStyle = isReal ? "rgba(239,68,68,0.18)" : "rgba(16,185,129,0.16)";
  ctx.strokeStyle = isReal ? "#F87171" : "#34D399";
  ctx.lineWidth = 2;
  ctx.fillRect(width - 280, 96, 180, 42);
  ctx.strokeRect(width - 280, 96, 180, 42);
  ctx.textAlign = "center";
  ctx.fillStyle = isReal ? "#FCA5A5" : "#6EE7B7";
  ctx.font = "800 17px system-ui, -apple-system, sans-serif";
  ctx.fillText(isReal ? "REAL ACCOUNT" : "DEMO ACCOUNT", width - 190, 123);
  ctx.restore();

  ctx.textAlign = "center";
  ctx.fillStyle = "#34D399";
  ctx.font = "800 17px system-ui, -apple-system, sans-serif";
  ctx.fillText("COYN BOOSTER  ·  SESSION RECORD", cx, 224);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = "800 42px system-ui, -apple-system, sans-serif";
  ctx.fillText("CERTIFICATE OF TRADING PERFORMANCE", cx, 276);

  ctx.fillStyle = "#A1A1AA";
  ctx.font = "600 16px system-ui, -apple-system, sans-serif";
  ctx.fillText("PROUDLY PRESENTED TO", cx, 314);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = "800 32px Georgia, serif";
  ctx.fillText(holder, cx, 352);

  ctx.fillStyle = "#71717A";
  ctx.font = "500 16px system-ui, -apple-system, sans-serif";
  ctx.fillText(
    `${cert.accountMode.toUpperCase()} account ${maskedAccountId(cert.accountId)} · ${cert.symbol}`,
    cx,
    384,
  );
  ctx.font = "500 13px system-ui, -apple-system, sans-serif";
  ctx.fillText("Generated from session records; not an independent audit or profit guarantee.", cx, 405);

  // Ornamental divider
  ctx.strokeStyle = "rgba(52,211,153,0.35)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(320, 424);
  ctx.lineTo(width - 320, 424);
  ctx.stroke();

  // Centered Net P/L Hero
  ctx.fillStyle = "#A1A1AA";
  ctx.font = "700 17px system-ui, -apple-system, sans-serif";
  ctx.fillText("TOTAL SESSION PROFIT / LOSS", cx, 444);

  const pnlPositive = cert.netPnl >= 0;
  ctx.fillStyle = pnlPositive ? "#34D399" : "#F87171";
  ctx.font = "800 88px ui-monospace, SFMono-Regular, monospace";
  ctx.fillText(`${pnlPositive ? "+" : ""}${money(cert.netPnl, cert.currency)}`, cx, 532);

  // Time Running badge
  const duration = formatDuration(cert.startedAt, cert.endedAt);
  ctx.fillStyle = "rgba(16,185,129,0.14)";
  ctx.strokeStyle = "rgba(52,211,153,0.45)";
  ctx.lineWidth = 2;
  ctx.fillRect(cx - 210, 560, 420, 54);
  ctx.strokeRect(cx - 210, 560, 420, 54);
  ctx.fillStyle = "#6EE7B7";
  ctx.font = "700 22px ui-monospace, SFMono-Regular, monospace";
  ctx.fillText(`TIME RUNNING:  ${duration}`, cx, 594);

  // 3 Clean Metric Columns
  const winRate = cert.trades > 0 ? `${Math.round((cert.wins / cert.trades) * 100)}%` : "0%";
  const cols = [
    {
      label: "SESSION TRADES",
      value: `${cert.wins} Wins · ${cert.losses} Losses (${winRate})`,
    },
    {
      label: "START BALANCE",
      value: money(cert.startBalance, cert.currency),
    },
    {
      label: "END BALANCE",
      value: money(cert.endBalance, cert.currency),
    },
  ];
  const colW = (width - 220) / 3;
  cols.forEach((col, i) => {
    const bx = 110 + i * colW;
    ctx.fillStyle = "rgba(255,255,255,0.03)";
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = 1.5;
    ctx.fillRect(bx + 10, 654, colW - 20, 120);
    ctx.strokeRect(bx + 10, 654, colW - 20, 120);

    ctx.textAlign = "center";
    ctx.fillStyle = "#71717A";
    ctx.font = "700 16px system-ui, -apple-system, sans-serif";
    ctx.fillText(col.label, bx + colW / 2, 694);

    ctx.fillStyle = "#FFFFFF";
    ctx.font = "700 24px ui-monospace, SFMono-Regular, monospace";
    ctx.fillText(col.value, bx + colW / 2, 740);
  });

  // Bot signature and session-record stamp
  ctx.textAlign = "left";
  ctx.strokeStyle = "rgba(255,255,255,0.22)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(120, 892);
  ctx.lineTo(440, 892);
  ctx.stroke();
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "italic 34px cursive";
  ctx.fillText("Karabo Maledu", 120, 876);
  ctx.fillStyle = "#71717A";
  ctx.font = "600 16px system-ui, -apple-system, sans-serif";
  ctx.fillText("CEO / Founder", 120, 922);

  // Session identifier stamp, not a second brand logo
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, 886, 60, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(16,185,129,0.12)";
  ctx.fill();
  ctx.strokeStyle = "#34D399";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, 886, 51, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(52,211,153,0.45)";
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "900 22px system-ui, -apple-system, sans-serif";
  ctx.fillText("RECORD", cx, 870);
  ctx.fillStyle = "#34D399";
  ctx.font = "800 12px system-ui, -apple-system, sans-serif";
  ctx.fillText("SESSION RECORD", cx, 892);
  ctx.fillStyle = "#D4D4D8";
  ctx.font = "700 11px ui-monospace, monospace";
  ctx.fillText(cert.sessionId, cx, 912);
  ctx.restore();

  // Right date & Johannesburg timestamp
  ctx.textAlign = "right";
  ctx.fillStyle = "#E4E4E7";
  ctx.font = "700 18px ui-monospace, SFMono-Regular, monospace";
  ctx.fillText(
    `${formatJohannesburgDateTime(cert.startedAt)} SAST`,
    width - 120,
    882,
  );
  ctx.fillStyle = "#71717A";
  ctx.font = "600 16px system-ui, -apple-system, sans-serif";
  ctx.fillText("JOHANNESBURG TIME (UTC+2)", width - 120, 916);

  return canvas;
}

async function loadVerifiedCertificate(input: CertificateData): Promise<CertificateData> {
  const base = import.meta.env.BASE_URL || "/";
  const response = await memberFetch(`${base.replace(/\/$/, "")}/api/cb/certificates/${encodeURIComponent(input.sessionId)}`, { credentials: "include", cache: "no-store" });
  if (!response.ok) throw new Error("A verified completed session is required. Reconnect and refresh your session records.");
  const record = await response.json();
  return { ...record, holderName: input.holderName?.slice(0, 48) || "CB Trader" };
}

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url; link.download = filename; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function downloadCertificatePng(input: CertificateData): Promise<void> {
  try {
    const cert = await loadVerifiedCertificate(input);
    const canvas = await renderCertificate(cert);
    canvas.toBlob((blob) => { if (blob) saveBlob(blob, `CB-Certificate-${cert.sessionId}.png`); }, "image/png");
  } catch (error) { window.alert(error instanceof Error ? error.message : "Certificate download failed."); }
}

// A real downloadable PDF containing the same high-resolution certificate as
// the PNG, rather than relying on a popup or the user's print dialog.
export function certificatePdf(jpeg: Uint8Array, width: number, height: number): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = []; const offsets = [0]; let size = 0;
  const append = (value: string | Uint8Array) => { const bytes = typeof value === "string" ? encoder.encode(value) : value; chunks.push(bytes); size += bytes.length; };
  append("%PDF-1.4\n");
  const object = (id: number, body: string) => { offsets[id] = size; append(`${id} 0 obj\n${body}\nendobj\n`); };
  object(1, "<< /Type /Catalog /Pages 2 0 R >>");
  object(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  object(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
  offsets[4] = size;
  append(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`);
  append(jpeg); append("\nendstream\nendobj\n");
  const commands = `q ${width} 0 0 ${height} 0 0 cm /Im0 Do Q\n`;
  object(5, `<< /Length ${encoder.encode(commands).length} >>\nstream\n${commands}endstream`);
  const xref = size;
  append(`xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const bytes = new Uint8Array(size); let cursor = 0;
  for (const chunk of chunks) { bytes.set(chunk, cursor); cursor += chunk.length; }
  return bytes;
}

export async function printCertificatePdf(input: CertificateData): Promise<void> {
  try {
    const cert = await loadVerifiedCertificate(input);
    const canvas = await renderCertificate(cert);
    const binary = atob(canvas.toDataURL("image/jpeg", 0.95).split(",")[1]);
    const jpeg = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    const bytes = certificatePdf(jpeg, canvas.width, canvas.height);
    saveBlob(new Blob([bytes as BlobPart], { type: "application/pdf" }), `CB-Certificate-${cert.sessionId}.pdf`);
  } catch (error) { window.alert(error instanceof Error ? error.message : "Certificate download failed."); }
}
