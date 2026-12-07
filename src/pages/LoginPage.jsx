import { useState } from "react";
import { supabase } from "../lib/supabase";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [step, setStep] = useState("auth"); // "auth" | "verify"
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
      setStatus({
        text: "Please enter an email and a password of at least 6 characters.",
        type: "err",
      });
      return;
    }
    setLoading(true);
    setStatus({ text: "Creating account...", type: "" });
    const { data, error } = await supabase.auth.signUp({
      email: email.trim().toLowerCase(),
      password,
    });
    setLoading(false);
    if (error) {
      setStatus({ text: error.message, type: "err" });
      return;
    }
    if (data?.session) {
      setStatus({ text: "Account created!", type: "ok" });
      return;
    }
    setOtpCode("");
    setStep("verify");
    setStatus({
      text: "We sent a 6-digit code to your email (check Spam too).",
      type: "ok",
    });
  }

  async function handleVerifyOtp(e) {
    e.preventDefault();
    const token = otpCode.trim();
    if (token.length < 6) {
      setStatus({ text: "Please enter the 6-digit code.", type: "err" });
      return;
    }
    setLoading(true);
    setStatus({ text: "Verifying code...", type: "" });
    const { error } = await supabase.auth.verifyOtp({
      email: email.trim().toLowerCase(),
      token,
      type: "signup",
    });
    setLoading(false);
    if (error) {
      setStatus({ text: error.message, type: "err" });
    }
  }

  async function handleResendCode() {
    setLoading(true);
    setStatus({ text: "Sending a new code...", type: "" });
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: email.trim().toLowerCase(),
    });
    setLoading(false);
    if (error) {
      setStatus({ text: error.message, type: "err" });
    } else {
      setStatus({ text: "New 6-digit code sent! Check your email.", type: "ok" });
    }
  }

  async function handleGoogleLogin() {
    setLoading(true);
    setStatus({ text: "Redirecting to Google...", type: "" });
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin },
    });
    if (error) {
      setLoading(false);
      setStatus({ text: error.message, type: "err" });
    }
  }

  if (step === "verify") {
    return (
      <div className="login-wrap">
        <form className="card-panel login-box" onSubmit={handleVerifyOtp}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span className="brand-dot" />
            <h2 style={{ fontSize: "1.4rem" }}>Verify Email</h2>
          </div>
          <p style={{ color: "var(--muted)", fontSize: "0.9rem" }}>
            Enter the 6-digit code sent to <strong>{email.trim().toLowerCase()}</strong>.
          </p>

          <input
            className="input"
            type="text"
            inputMode="numeric"
            placeholder="6-digit code (e.g. 123456)"
            value={otpCode}
            onChange={(e) => setOtpCode(e.target.value)}
            autoComplete="one-time-code"
            autoFocus
          />

          <button className="btn primary" type="submit" disabled={loading}>
            {loading ? "Verifying..." : "Confirm Account"}
          </button>
          <button
            className="btn"
            type="button"
            onClick={handleResendCode}
            disabled={loading}
          >
            Resend Code
          </button>
          <button
            className="btn"
            type="button"
            onClick={() => {
              setStep("auth");
              setStatus({ text: "", type: "" });
            }}
            disabled={loading}
          >
            Back to Sign In
          </button>

          {status.text && <p className={`status-msg ${status.type}`}>{status.text}</p>}
        </form>
      </div>
    );
  }

  return (
    <div className="login-wrap">
      <form className="card-panel login-box" onSubmit={handleLogin}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span className="brand-dot" />
          <h2 style={{ fontSize: "1.4rem" }}>LotusStat</h2>
        </div>
        <p style={{ color: "var(--muted)", fontSize: "0.9rem" }}>
          Sign in with your LotusStat account to manage your decks, collection, and stats.
        </p>

        <button
          className="btn primary"
          type="button"
          onClick={handleGoogleLogin}
          disabled={loading}
        >
          Continue with Google
        </button>

        <div
          style={{
            textAlign: "center",
            color: "var(--muted)",
            fontSize: "0.8rem",
            margin: "2px 0",
          }}
        >
          or with email
        </div>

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

        <button className="btn" type="submit" disabled={loading}>
          {loading ? "Please wait..." : "Sign In"}
        </button>
        <button
          className="btn"
          type="button"
          onClick={handleSignUp}
          disabled={loading}
        >
          Sign Up
        </button>

        {status.text && <p className={`status-msg ${status.type}`}>{status.text}</p>}
      </form>
    </div>
  );
}