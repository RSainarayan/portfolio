import { ImageResponse } from "next/og";
import { profile } from "@/data/profile";

export const dynamic = "force-static";
export const alt = `${profile.name} — ${profile.headline}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: 80,
          background: "#0b0f14",
          color: "#e6edf3",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ fontSize: 76, fontWeight: 700, display: "flex" }}>{profile.name}</div>
        <div style={{ fontSize: 40, marginTop: 24, color: "#9fb0c0", display: "flex" }}>{profile.headline}</div>
        <div style={{ fontSize: 34, marginTop: 56, color: "#4ade80", display: "flex" }}>{profile.availability}</div>
      </div>
    ),
    size,
  );
}
