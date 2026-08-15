import { useState, useEffect } from "react";
import { useNavigate, Link } from "react-router-dom";
import { FaGoogle } from "react-icons/fa6";
import { Loader2 } from "lucide-react";
import api from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

function formatApiErrorDetail(detail) {
  if (detail == null) return "Something went wrong. Please try again.";
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail))
    return detail.map((e) => (e && typeof e.msg === "string" ? e.msg : JSON.stringify(e))).filter(Boolean).join(" ");
  if (detail && typeof detail.msg === "string") return detail.msg;
  return String(detail);
}

const inputCls =
  "w-full bg-transparent border border-white/15 rounded-sm px-4 py-3 text-sm placeholder:text-white/30 focus:outline-none focus:ring-2 focus:ring-white/60 focus:border-transparent transition-shadow";

export default function AuthPage() {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (user && user !== false) navigate("/dashboard", { replace: true });
  }, [user, navigate]);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const url = mode === "login" ? "/auth/login" : "/auth/register";
      const payload = mode === "login" ? { email: form.email, password: form.password } : form;
      const { data } = await api.post(url, payload);
      setUser(data);
      navigate("/dashboard");
    } catch (err) {
      setError(formatApiErrorDetail(err.response?.data?.detail) || "Request failed");
    } finally {
      setBusy(false);
    }
  };

  const loginWithGoogle = () => {
    // REMINDER: DO NOT HARDCODE THE URL, OR ADD ANY FALLBACKS OR REDIRECT URLS, THIS BREAKS THE AUTH
    const redirectUrl = window.location.origin + "/dashboard";
    window.location.href = `https://auth.emergentagent.com/?redirect=${encodeURIComponent(redirectUrl)}`;
  };

  return (
    <div className="min-h-screen bg-[#050505] text-white grid-bg flex items-center justify-center px-6" data-testid="auth-page">
      <div className="w-full max-w-md">
        <Link to="/" className="flex items-center gap-2.5 justify-center mb-10" data-testid="auth-logo">
          <span className="w-2.5 h-2.5 rounded-full bg-white status-dot" />
          <span className="font-heading font-semibold tracking-[0.25em] text-sm">NOVA AI OS</span>
        </Link>

        <div className="border border-white/10 bg-[#0A0A0A] rounded-sm p-8">
          <div className="flex border border-white/10 rounded-sm mb-8 font-mono-tech text-xs">
            <button
              onClick={() => { setMode("login"); setError(""); }}
              data-testid="auth-tab-login"
              className={`flex-1 py-2.5 transition-colors ${mode === "login" ? "bg-white text-black" : "text-white/50 hover:text-white"}`}
            >
              SIGN IN
            </button>
            <button
              onClick={() => { setMode("register"); setError(""); }}
              data-testid="auth-tab-register"
              className={`flex-1 py-2.5 transition-colors ${mode === "register" ? "bg-white text-black" : "text-white/50 hover:text-white"}`}
            >
              CREATE ACCOUNT
            </button>
          </div>

          <form onSubmit={submit} className="space-y-4" data-testid="auth-form">
            {mode === "register" && (
              <input type="text" required placeholder="Your name" value={form.name} onChange={set("name")} className={inputCls} data-testid="auth-name-input" />
            )}
            <input type="email" required placeholder="you@domain.com" value={form.email} onChange={set("email")} className={inputCls} data-testid="auth-email-input" />
            <input type="password" required minLength={6} placeholder="Password (min 6 characters)" value={form.password} onChange={set("password")} className={inputCls} data-testid="auth-password-input" />
            {error && (
              <p className="text-sm text-red-400" data-testid="auth-error">{error}</p>
            )}
            <button
              type="submit"
              disabled={busy}
              data-testid="auth-submit-button"
              className="w-full inline-flex items-center justify-center gap-2 bg-white text-black text-sm font-medium px-6 py-3 rounded-sm hover:bg-white/85 disabled:opacity-60 transition-colors"
            >
              {busy ? <Loader2 size={15} className="animate-spin" /> : mode === "login" ? "Sign In" : "Create Account"}
            </button>
          </form>

          <div className="flex items-center gap-3 my-6">
            <span className="flex-1 h-px bg-white/10" />
            <span className="font-mono-tech text-[10px] text-white/35">OR</span>
            <span className="flex-1 h-px bg-white/10" />
          </div>

          <button
            onClick={loginWithGoogle}
            data-testid="google-login-button"
            className="w-full inline-flex items-center justify-center gap-3 border border-white/20 text-sm text-white px-6 py-3 rounded-sm hover:bg-white/10 transition-colors"
          >
            <FaGoogle size={14} /> Continue with Google
          </button>
        </div>

        <p className="mt-6 text-center font-mono-tech text-[11px] text-white/35">
          Your workspace lives in the cloud. Log in from any device.
        </p>
      </div>
    </div>
  );
}
