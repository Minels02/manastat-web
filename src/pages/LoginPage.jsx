import { useState } from "react";
import { supabase } from "../lib/supabase";

export default function LoginPage() {
  // Login state
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginStatus, setLoginStatus] = useState({ text: "", type: "" });

  // Sign Up state
  const [signupNickname, setSignupNickname] = useState("");
  const [signupEmail, setSignupEmail] = useState("");
  const [signupPassword, setSignupPassword] = useState("");
  const [signupStatus, setSignupStatus] = useState({ text: "", type: "" });

  // OTP verification state (dopo Sign Up)
  const [awaitingOtp, setAwaitingOtp] = useState(false);
  const [otpCode, setOtpCode] = useState("");

  // Google / global loading
  const [googleStatus, setGoogleStatus] = useState({ text: "", type: "" });
  const [loading, setLoading] = useState(false);

  async function handleLogin(e) {
    e.preventDefault();
    if (!loginEmail.trim() || !loginPassword) {
      setLoginStatus({ text: "Please enter your email and password.", type: "err" });
      return;
    }
    setLoading(true);
    setLoginStatus({ text: "Signing in...", type: "" });
    const { error } = await supabase.auth.signInWithPassword({
      email: loginEmail.trim().toLowerCase(),
      password: loginPassword,
    });
    setLoading(false);
    if (error) {
      setLoginStatus({ text: error.message, type: "err" });
    }
  }

  async function handleSignUp(e) {
    e.preventDefault();
    const nick = signupNickname.trim();
    const email = signupEmail.trim().toLowerCase();

    if (nick.length < 3) {
      setSignupStatus({ text: "Nickname must be at least 3 characters.", type: "err" });
      return;
    }
    if (!email || signupPassword.length < 6) {
      setSignupStatus({ text: "Enter a valid email and a password of at least 6 characters.", type: "err" });
      return;
    }

    setLoading(true);
    setSignupStatus({ text: "Creating account...", type: "" });
    const { data, error } = await supabase.auth.signUp({
      email,
      password: signupPassword,
      options: {
        emailRedirectTo: window.location.origin,
        data: { nickname: nick },
      },
    });
    setLoading(false);

    if (error) {
      setSignupStatus({ text: error.message, type: "err" });
      return;
    }

    // Se la conferma email è attiva, chiedi il codice a 6 cifre
    if (!data?.session) {
      setAwaitingOtp(true);
      setSignupStatus({
        text: "Account created! Enter the 6-digit code sent to your email.",
        type: "ok",
      });
    } else if (data?.user?.id) {
      // Fallback di sicurezza se la conferma email è disattivata
      await supabase
        .from("profiles")
        .upsert({ id: data.user.id, nickname: nick }, { onConflict: "id" });
    }
  }

  async function handleVerifyOtp(e) {
    e.preventDefault();
    const token = otpCode.trim();
    const email = signupEmail.trim().toLowerCase();
    const nick = signupNickname.trim();

    if (!token) {
      setSignupStatus({ text: "Please enter the 6-digit code.", type: "err" });
      return;
    }

    setLoading(true);
    setSignupStatus({ text: "Verifying code...", type: "" });
    const { data, error } = await supabase.auth.verifyOtp({
      email,
      token,
      type: "signup",
    });

    if (error) {
      setLoading(false);
      setSignupStatus({ text: error.message, type: "err" });
      return;
    }

    // Assicura che il nickname sia salvato in public.profiles
    if (data?.user?.id && nick) {
      await supabase
        .from("profiles")
        .upsert({ id: data.user.id, nickname: nick }, { onConflict: "id" });
    }
    setLoading(false);
  }

  async function handleResendOtp() {
    const email = signupEmail.trim().toLowerCase();
    if (!email) return;
    setLoading(true);
    const { error } = await supabase.auth.resend({ type: "signup", email });
    setLoading(false);
    if (error) {
      setSignupStatus({ text: error.message, type: "err" });
    } else {
      setSignupStatus({ text: "New verification code sent!", type: "ok" });
    }
  }

  async function handleGoogleLogin() {
    setLoading(true);
    setGoogleStatus({ text: "Redirecting to Google...", type: "" });
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin },
    });
    if (error) {
      setLoading(false);
      setGoogleStatus({ text: error.message, type: "err" });
    }
  }

  return (
    <div className="login-wrap" style={{ padding: "24px 16px" }}>
      <div
        className="card-panel"
        style={{
          width: "100%",
          maxWidth: 780,
          padding: "28px 28px 24px",
          display: "flex",
          flexDirection: "column",
          gap: 24,
        }}
      >
        {/* LOGO IN ALTO AL CENTRO */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 8,
            textAlign: "center",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <svg
              width="42"
              height="42"
              viewBox="0 0 64 64"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              <path
                d="M32 8C26 18 24 28 32 42C40 28 38 18 32 8Z"
                fill="#7C5CFF"
              />
              <path
                d="M32 42C22 36 14 26 12 18C20 20 28 28 32 42Z"
                fill="#5B8CFF"
                fillOpacity="0.9"
              />
              <path
                d="M32 42C42 36 50 26 52 18C44 20 36 28 32 42Z"
                fill="#5B8CFF"
                fillOpacity="0.9"
              />
              <path
                d="M32 46C20 46 10 40 6 32C14 34 24 38 32 46Z"
                fill="#A78BFA"
                fillOpacity="0.75"
              />
              <path
                d="M32 46C44 46 54 40 58 32C50 34 40 38 32 46Z"
                fill="#A78BFA"
                fillOpacity="0.75"
              />
              <ellipse cx="32" cy="52" rx="18" ry="3.5" fill="#7C5CFF" fillOpacity="0.35" />
            </svg>
            <h1 style={{ fontSize: "1.9rem", margin: 0, letterSpacing: "0.5px" }}>
              LotusStat
            </h1>
          </div>
          <p style={{ color: "var(--muted)", fontSize: "0.9rem", margin: 0 }}>
            Track your decks, matches, collection, and stats.
          </p>
        </div>

        {/* DUE COLONNE: LOGIN A SINISTRA, SIGN UP A DESTRA */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
            gap: 24,
            alignItems: "start",
          }}
        >
          {/* COLONNA SINISTRA: SIGN IN */}
          <form
            onSubmit={handleLogin}
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 12,
              padding: 18,
              borderRadius: 12,
              border: "1px solid var(--border, rgba(255,255,255,0.08))",
              background: "rgba(255,255,255,0.02)",
            }}
          >
            <h2 style={{ fontSize: "1.15rem", margin: "0 0 4px" }}>Sign In</h2>

            <input
              className="input"
              type="email"
              placeholder="Email"
              value={loginEmail}
              onChange={(e) => setLoginEmail(e.target.value)}
              autoComplete="email"
            />
            <input
              className="input"
              type="password"
              placeholder="Password"
              value={loginPassword}
              onChange={(e) => setLoginPassword(e.target.value)}
              autoComplete="current-password"
            />

            <button className="btn primary" type="submit" disabled={loading}>
              {loading ? "Please wait..." : "Sign In"}
            </button>

            {loginStatus.text && (
              <p className={`status-msg ${loginStatus.type}`} style={{ margin: 0 }}>
                {loginStatus.text}
              </p>
            )}
          </form>

          {/* COLONNA DESTRA: SIGN UP */}
          {!awaitingOtp ? (
            <form
              onSubmit={handleSignUp}
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 12,
                padding: 18,
                borderRadius: 12,
                border: "1px solid var(--border, rgba(255,255,255,0.08))",
                background: "rgba(255,255,255,0.02)",
              }}
            >
              <h2 style={{ fontSize: "1.15rem", margin: "0 0 4px" }}>Create Account</h2>

              <input
                className="input"
                type="text"
                placeholder="Nickname (visible to other players)"
                value={signupNickname}
                onChange={(e) => setSignupNickname(e.target.value)}
                autoComplete="username"
              />
              <input
                className="input"
                type="email"
                placeholder="Email"
                value={signupEmail}
                onChange={(e) => setSignupEmail(e.target.value)}
                autoComplete="email"
              />
              <input
                className="input"
                type="password"
                placeholder="Password (min. 6 characters)"
                value={signupPassword}
                onChange={(e) => setSignupPassword(e.target.value)}
                autoComplete="new-password"
              />

              <button className="btn" type="submit" disabled={loading}>
                {loading ? "Please wait..." : "Sign Up"}
              </button>

              {signupStatus.text && (
                <p className={`status-msg ${signupStatus.type}`} style={{ margin: 0 }}>
                  {signupStatus.text}
                </p>
              )}
            </form>
          ) : (
            <form
              onSubmit={handleVerifyOtp}
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 12,
                padding: 18,
                borderRadius: 12,
                border: "1px solid var(--border, rgba(255,255,255,0.08))",
                background: "rgba(255,255,255,0.02)",
              }}
            >
              <h2 style={{ fontSize: "1.15rem", margin: "0 0 4px" }}>Verify Email</h2>
              <p style={{ color: "var(--muted)", fontSize: "0.85rem", margin: 0 }}>
                Enter the 6-digit code sent to <strong>{signupEmail}</strong>.
              </p>

              <input
                className="input"
                type="text"
                inputMode="numeric"
                placeholder="6-digit code"
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value)}
                autoComplete="one-time-code"
              />

              <button className="btn primary" type="submit" disabled={loading}>
                {loading ? "Verifying..." : "Confirm Account"}
              </button>

              <div style={{ display: "flex", gap: 8 }}>
                <button
                  className="btn"
                  type="button"
                  onClick={handleResendOtp}
                  disabled={loading}
                  style={{ flex: 1 }}
                >
                  Resend Code
                </button>
                <button
                  className="btn"
                  type="button"
                  onClick={() => {
                    setAwaitingOtp(false);
                    setOtpCode("");
                    setSignupStatus({ text: "", type: "" });
                  }}
                  disabled={loading}
                  style={{ flex: 1 }}
                >
                  Back
                </button>
              </div>

              {signupStatus.text && (
                <p className={`status-msg ${signupStatus.type}`} style={{ margin: 0 }}>
                  {signupStatus.text}
                </p>
              )}
            </form>
          )}
        </div>

        {/* DIVISORE + GOOGLE IN BASSO AL CENTRO */}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
          <div
            style={{
              width: "100%",
              display: "flex",
              alignItems: "center",
              gap: 12,
              color: "var(--muted)",
              fontSize: "0.82rem",
            }}
          >
            <div style={{ flex: 1, height: 1, background: "rgba(255,255,255,0.1)" }} />
            <span>or</span>
            <div style={{ flex: 1, height: 1, background: "rgba(255,255,255,0.1)" }} />
          </div>

          <button
            className="btn"
            type="button"
            onClick={handleGoogleLogin}
            disabled={loading}
            style={{ minWidth: 260, maxWidth: 340, width: "100%" }}
          >
            Continue with Google
          </button>

          {googleStatus.text && (
            <p className={`status-msg ${googleStatus.type}`} style={{ margin: 0 }}>
              {googleStatus.text}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}