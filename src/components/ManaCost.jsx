export default function ManaCost({ cost }) {
  if (!cost) return null;
  const tokens = String(cost).match(/\{[^}]+\}/g);
  if (!tokens) return null;

  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 3, verticalAlign: "middle" }}>
      {tokens.map((tok, i) => {
        const sym = tok.slice(1, -1).replace(/\//g, "").toUpperCase();
        return (
          <img
            key={`${sym}-${i}`}
            src={`https://svgs.scryfall.io/card-symbols/${encodeURIComponent(sym)}.svg`}
            alt={tok}
            style={{ width: 15, height: 15, display: "inline-block" }}
            loading="lazy"
          />
        );
      })}
    </span>
  );
}