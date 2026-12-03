import { useState } from "react";
import { supabase } from "../lib/supabase";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState({ text: "", type: "" });
  const [loading, setLoading] = useState(false);

  async function handleLogin(e) {
    e.preventDefault();
    if (!email.trim() || !password) {
      setStatus({ text: "Please enter your email and password.", type: "err" });
      return;
    }
    setLoading(true);
    setStatus({ text: "Signing in...", type: "" });
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    setLoading(false);
    if (error) {
      setStatus({ text: error.message, type: "err" });
    }
  }

  async function handleSignUp() {
    if (!email.trim() || password.length < 6) {
      setStatus({ text: "Please enter an email and a password of at least 6 characters.", type: "err" });
      return;
    }
    setLoading(true);
    setStatus({ text: "Creating account...", type: "" });
    const { error } = await supabase.auth.signUp({
      email: email.trim().toLowerCase(),
      password,
    });
    setLoading(false);
    if (error) {
      setStatus({ text: error.message, type: "err" });
    } else {
      setStatus({ text: "Account created! Check your email to confirm.", type: "ok" });
    }
  }

  return (
    <div className="login-wrap">
      <form className="card-panel login-box" onSubmit={handleLogin}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span className="brand-dot" />
          <h2 style={{ fontSize: "1.4rem" }}>ManaStat</h2>
        </div>
        <p style={{ color: "var(--muted)", fontSize: "0.9rem" }}>
          Sign in with your ManaStat account to manage your decks, collection, and stats.
        </p>

        <input
          className="input"
          type="email"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
        />
        <input
          className="input"
          type="password"
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
        />

        <button className="btn primary" type="submit" disabled={loading}>
          {loading ? "Please wait..." : "Sign In"}
        </button>
        <button className="btn" type="button" onClick={handleSignUp} disabled={loading}>
          Sign Up
        </button>

        {status.text && <p className={`status-msg ${status.type}`}>{status.text}</p>}
      </form>
    </div>
  );
}