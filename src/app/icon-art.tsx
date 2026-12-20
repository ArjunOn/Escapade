const rings = [["#64204f", 1.34], ["#a52864", 1.04], ["#f4577f", 0.76], ["#ff9a3d", 0.5], ["#ffd23f", 0.28]] as const;

/** The sunset mark, drawn with plain circles because the icon renderer has no hard-stop gradients. */
export function IconArt({ size, radius = 0 }: { size: number; radius?: number }) {
  return (
    <div style={{ width: size, height: size, borderRadius: radius, background: "#3d1437", display: "flex", position: "relative", overflow: "hidden" }}>
      {rings.map(([color, scale]) => (
        <div key={color} style={{
          position: "absolute", width: size * scale, height: size * scale, borderRadius: size,
          left: (size - size * scale) / 2, top: size - (size * scale) / 2, background: color,
        }} />
      ))}
    </div>
  );
}
