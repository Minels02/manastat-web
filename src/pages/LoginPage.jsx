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
      setStatus({ text: "Inserisci email e password.", type: "err" });
      return;
    }
    setLoading(true);
    setStatus({ text: "Accesso in corso...", type: "" });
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
      setStatus({ text: "Inserisci email e una password di almeno 6 caratteri.", type: "err" });
      return;
    }
    setLoading(true);
    setStatus({ text: "Creazione account...", type: "" });
    const { error } = await supabase.auth.signUp({
      email: email.trim().toLowerCase(),
      password,
    });
    setLoading(false);
    if (error) {
      setStatus({ text: error.message, type: "err" });
    } else {
      setStatus({ text: "Account creato! Controlla l'email per confermare.", type: "ok" });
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
          Accedi con il tuo account ManaStat per gestire mazzi, collezione e statistiche.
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
          {loading ? "Attendi..." : "Accedi"}
        </button>
        <button className="btn" type="button" onClick={handleSignUp} disabled={loading}>
          Registrati
        </button>

        {status.text && <p className={`status-msg ${status.type}`}>{status.text}</p>}
      </form>
    </div>
  );
}