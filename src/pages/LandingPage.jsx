import React from "react";

const FEATURES = [
  {
    icon: "🃏",
    title: "Deckbuilder & Changelog",
    desc: "Build and edit lists with live Scryfall search, import from Moxfield or ManaBox, and export historical snapshots from any edit date.",
  },
  {
    icon: "📈",
    title: "Winrate & Match Analytics",
    desc: "Track wins, losses, and cumulative or daily winrate trends with automatic markers showing how every deck tweak impacted performance.",
  },
  {
    icon: "🏆",
    title: "Playgroups & Leaderboards",
    desc: "Create pods with your friends, log multiplayer matches in seconds, and climb both Player and Deck leaderboards.",
  },
  {
    icon: "🗂️",
    title: "Collection & Binders",
    desc: "Organize your cards by expansion or custom binders, track condition, language, and foil finishes, and monitor your total value in EUR.",
  },
  {
    icon: "🔗",
    title: "Instant Deck Sharing",
    desc: "Share any deck—public or private—with a clean lotusstat.com link. Anyone can inspect the list and export it with no account required.",
  },
  {
    icon: "📱",
    title: "Desktop & Mobile Sync",
    desc: "Every deck, match, and collection update syncs in real time across the web app and your mobile companion.",
  },
];

export default function LandingPage({ onOpenAuth }) {
  return (
    <div
      style={{
        minHeight: "100vh",
        width: "100%",
        background:
          "radial-gradient(circle at 50% -10%, rgba(46, 134, 222, 0.22), transparent 55%), var(--bg, #0d111a)",
        color: "var(--text, #f1f5f9)",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {/* Top Navbar */}
      <header
        style={{
          width: "100%",
          maxWidth: 1200,
          margin: "0 auto",
          padding: "20px 24px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 16,
          boxSizing: "border-box",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <img
            src="/logo-transparent.png"
            alt="LotusStat"
            style={{ height: 44, width: "auto", objectFit: "contain" }}
          />
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <button
            type="button"
            className="ms-btn-ghost"
            onClick={() => onOpenAuth("signin")}
          >
            Sign In
          </button>
          <button
            type="button"
            className="ms-btn-primary"
            onClick={() => onOpenAuth("signup")}
          >
            Get Started
          </button>
        </div>
      </header>

      {/* Hero Section */}
      <main
        style={{
          width: "100%",
          maxWidth: 1200,
          margin: "0 auto",
          padding: "48px 24px 64px",
          boxSizing: "border-box",
          flex: 1,
        }}
      >
        <section
          style={{
            textAlign: "center",
            maxWidth: 780,
            margin: "0 auto 56px",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 20,
          }}
        >
          <span
            style={{
              display: "inline-block",
              padding: "6px 14px",
              borderRadius: 999,
              fontSize: "0.8rem",
              fontWeight: 600,
              letterSpacing: 0.4,
              color: "#93c5fd",
              background: "rgba(46, 134, 222, 0.14)",
              border: "1px solid rgba(46, 134, 222, 0.35)",
            }}
          >
            MAGIC: THE GATHERING COMPANION
          </span>

          <h1
            style={{
              margin: 0,
              fontSize: "clamp(2.2rem, 5vw, 3.6rem)",
              lineHeight: 1.1,
              fontWeight: 800,
              letterSpacing: "-0.02em",
            }}
          >
            Build decks. Track winrates.{" "}
            <span style={{ color: "#3b82f6" }}>Master your meta.</span>
          </h1>

          <p
            className="ms-muted"
            style={{
              margin: 0,
              fontSize: "1.1rem",
              lineHeight: 1.6,
              maxWidth: 620,
            }}
          >
            LotusStat brings your MTG decks, match history, playgroup leaderboards,
            and personal collection into one fast, synced workspace.
          </p>

          <div
            style={{
              display: "flex",
              gap: 12,
              flexWrap: "wrap",
              justifyContent: "center",
              marginTop: 6,
            }}
          >
            <button
              type="button"
              className="ms-btn-primary"
              style={{ padding: "12px 26px", fontSize: "1rem" }}
              onClick={() => onOpenAuth("signup")}
            >
              Create Free Account
            </button>
            <button
              type="button"
              className="ms-btn-ghost"
              style={{ padding: "12px 24px", fontSize: "1rem" }}
              onClick={() => onOpenAuth("signin")}
            >
              I already have an account
            </button>
          </div>
        </section>

        {/* Highlight Strip */}
        <section
          className="ms-panel"
          style={{
            marginBottom: 56,
            padding: "24px 28px",
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
            gap: 20,
            textAlign: "center",
            border: "1px solid rgba(148, 163, 184, 0.16)",
          }}
        >
          <div>
            <div style={{ fontSize: "1.6rem", fontWeight: 800, color: "#2ecc71" }}>
              Live EUR Pricing
            </div>
            <div className="ms-muted" style={{ fontSize: "0.88rem", marginTop: 4 }}>
              Powered by Scryfall &amp; Cardmarket data
            </div>
          </div>
          <div>
            <div style={{ fontSize: "1.6rem", fontWeight: 800, color: "#3b82f6" }}>
              Deck Changelogs
            </div>
            <div className="ms-muted" style={{ fontSize: "0.88rem", marginTop: 4 }}>
              Reconstruct your list at any past date
            </div>
          </div>
          <div>
            <div style={{ fontSize: "1.6rem", fontWeight: 800, color: "#ffd166" }}>
              1-Click Sharing
            </div>
            <div className="ms-muted" style={{ fontSize: "0.88rem", marginTop: 4 }}>
              Clean links viewable without an account
            </div>
          </div>
        </section>

        {/* Features Grid */}
        <section style={{ marginBottom: 64 }}>
          <h2
            style={{
              textAlign: "center",
              fontSize: "1.75rem",
              margin: "0 0 28px",
              fontWeight: 700,
            }}
          >
            Everything you need at the table and beyond
          </h2>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))",
              gap: 18,
            }}
          >
            {FEATURES.map((f) => (
              <div
                key={f.title}
                className="ms-panel"
                style={{
                  padding: 22,
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                  border: "1px solid rgba(148, 163, 184, 0.14)",
                }}
              >
                <div style={{ fontSize: "1.6rem", lineHeight: 1 }}>{f.icon}</div>
                <h3 style={{ margin: 0, fontSize: "1.08rem" }}>{f.title}</h3>
                <p
                  className="ms-muted"
                  style={{ margin: 0, fontSize: "0.9rem", lineHeight: 1.55 }}
                >
                  {f.desc}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Bottom CTA */}
        <section
          className="ms-panel"
          style={{
            padding: "36px 24px",
            textAlign: "center",
            background:
              "linear-gradient(135deg, rgba(46, 134, 222, 0.16), rgba(46, 204, 113, 0.08))",
            border: "1px solid rgba(46, 134, 222, 0.3)",
          }}
        >
          <h2 style={{ margin: "0 0 10px", fontSize: "1.6rem" }}>
            Ready to track your next game night?
          </h2>
          <p
            className="ms-muted"
            style={{ margin: "0 auto 20px", maxWidth: 500, fontSize: "0.95rem" }}
          >
            Import your decks in seconds and start logging matches with your playgroup.
          </p>
          <button
            type="button"
            className="ms-btn-primary"
            style={{ padding: "12px 28px", fontSize: "1rem" }}
            onClick={() => onOpenAuth("signup")}
          >
            Launch LotusStat
          </button>
        </section>
      </main>

      {/* Footer */}
      <footer
        style={{
          borderTop: "1px solid rgba(148, 163, 184, 0.12)",
          padding: "20px 24px",
          textAlign: "center",
          fontSize: "0.8rem",
          color: "var(--muted, #94a3b8)",
        }}
      >
        <div>© {new Date().getFullYear()} LotusStat. All rights reserved.</div>
        <div style={{ marginTop: 4, opacity: 0.75 }}>
          LotusStat is unofficial Fan Content. Magic: The Gathering is a trademark of
          Wizards of the Coast LLC.
        </div>
      </footer>
    </div>
  );
}