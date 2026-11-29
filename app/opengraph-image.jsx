import { ImageResponse } from "next/og";
import { FORMAT_LABELS } from "@/lib/constants";

// The preview shown when a MindIndex link is shared. Generated at build time.
export const alt = "MindIndex: the answer is already in your docs. Ask questions, get answers with sources.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const BG = "#0b0b0a";
const FG = "#f2f1ec";
const MUTED = "#a8a79f";
const LINE = "#262623";
const ACCENT = "#d6f65a";

function Bar({ width, opacity = 1 }) {
  return <div style={{ width, height: 9, borderRadius: 5, background: BG, opacity }} />;
}

export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 80px",
          background: BG,
          backgroundImage: `linear-gradient(${LINE} 1px, transparent 1px), linear-gradient(90deg, ${LINE} 1px, transparent 1px)`,
          backgroundSize: "56px 56px",
          color: FG,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: 16,
              background: ACCENT,
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              gap: 9,
              padding: "0 16px",
            }}
          >
            <Bar width={32} />
            <Bar width={20} />
            <Bar width={26} opacity={0.45} />
          </div>
          <div style={{ fontSize: 36, fontWeight: 600, letterSpacing: -0.5 }}>MindIndex</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
          <div style={{ display: "flex", flexWrap: "wrap", fontSize: 76, lineHeight: 1.05, letterSpacing: -2, maxWidth: 980 }}>
            <span>The answer is already&nbsp;</span>
            <span style={{ color: BG, background: ACCENT, padding: "0 14px", borderRadius: 10 }}>in your docs.</span>
          </div>
          <div style={{ display: "flex", fontSize: 32, color: MUTED, maxWidth: 900, lineHeight: 1.35 }}>
            {"Ask your team's PDFs, Word files and slide decks anything. Every answer cites its sources."}
          </div>
        </div>

        <div style={{ display: "flex", gap: 14 }}>
          {FORMAT_LABELS.map((format) => (
            <div
              key={format}
              style={{
                fontSize: 22,
                color: MUTED,
                border: `1px solid ${LINE}`,
                borderRadius: 10,
                padding: "8px 16px",
                background: BG,
              }}
            >
              {`.${format.toLowerCase()}`}
            </div>
          ))}
        </div>
      </div>
    ),
    size
  );
}
