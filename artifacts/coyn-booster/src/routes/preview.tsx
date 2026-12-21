import { useState } from "react";
import { ControlConsole } from "@/components/cb/ControlConsole";
import { createFileRoute } from "@tanstack/react-router";
import { MemberWorkspace, disconnectedWorkspaceState } from "@/components/cb/MemberWorkspace";

export const Route = createFileRoute("/preview")({ component: PreviewShowcase });

function PreviewShowcase() {
  const [control, setControl] = useState(false);
  return <><div style={{ background: "#050505", padding: 12, color: "#fff", borderBottom: "1px solid #27272a" }}><button style={{ padding: 8, border: "1px solid #3f3f46", borderRadius: 6 }} onClick={() => setControl((value) => !value)}>{control ? "View member layout" : "View admin layout"}</button><span style={{ marginLeft: 12, fontSize: 12 }}>Isolated layout review · no real admin session</span></div>{control ? <ControlConsole preview /> : <MemberWorkspace preview state={disconnectedWorkspaceState}
    user={{ id: "preview", displayName: "Preview member", email: "" }} />}</>;
}
