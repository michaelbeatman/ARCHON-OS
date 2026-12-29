/** Kleine Bausteine der Handy-Ansicht. */
export function MobilAvatar({ src, name, size = 40 }: { src?: string; name: string; size?: number }) {
  const style = { width: size, height: size, borderRadius: "50%", flex: "none" as const };
  if (src) return <img src={src} alt="" style={{ ...style, objectFit: "cover" }} />;
  return (
    <span aria-hidden="true" style={{ ...style, display: "grid", placeItems: "center", background: "var(--mobil-soft)", fontWeight: 600 }}>
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}
