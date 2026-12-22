export const EXNESS_MT5_REFERENCE_SERVERS = [
  "Exness-MT5Real",
  "Exness-MT5Real2",
  "Exness-MT5Real3",
  "Exness-MT5Real4",
  "Exness-MT5Real5",
  "Exness-MT5Real6",
  "Exness-MT5Real7",
  "Exness-MT5Real8",
  "Exness-MT5Real9",
  "Exness-MT5Real10",
  "Exness-MT5Real11",
  "Exness-MT5Real12",
  "Exness-MT5Real13",
  "Exness-MT5Real14",
  "Exness-MT5Real15",
  "Exness-MT5Real17",
  "Exness-MT5Real18",
  "Exness-MT5Real19",
  "Exness-MT5Real20",
  "Exness-MT5Real21",
  "Exness-MT5Real22",
  "Exness-MT5Real23",
] as const;

export type ExnessReferenceServer = (typeof EXNESS_MT5_REFERENCE_SERVERS)[number];

export interface BrokerOption {
  id: "exness" | "icmarkets" | "deriv" | "xm";
  name: string;
  tagline: string;
  supported: boolean;
  platforms: string[];
}

export const BROKER_OPTIONS: BrokerOption[] = [
  {
    id: "exness",
    name: "Exness",
    tagline: "Primary supported MT5 broker · Demo verification first",
    supported: true,
    platforms: ["MT5"],
  },
  {
    id: "icmarkets",
    name: "IC Markets",
    tagline: "Coming Soon",
    supported: false,
    platforms: ["MT5"],
  },
  {
    id: "deriv",
    name: "Deriv",
    tagline: "Coming Soon",
    supported: false,
    platforms: ["MT5"],
  },
  {
    id: "xm",
    name: "XM Global",
    tagline: "Coming Soon",
    supported: false,
    platforms: ["MT5"],
  },
];

export function filterExnessServers(query: string): string[] {
  const clean = query.trim().toLowerCase();
  if (!clean) return [...EXNESS_MT5_REFERENCE_SERVERS];
  return EXNESS_MT5_REFERENCE_SERVERS.filter((server) =>
    server.toLowerCase().includes(clean),
  );
}
