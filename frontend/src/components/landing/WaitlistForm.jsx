import { useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { ArrowRight, Check, Loader2 } from "lucide-react";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

export const WaitlistForm = () => {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!email) return;
    setLoading(true);
    try {
      await axios.post(`${API}/waitlist`, { email });
      setDone(true);
      toast.success("You're on the waitlist. We'll be in touch.");
    } catch (err) {
      if (err.response?.status === 409) {
        toast.info("This email is already on the waitlist.");
      } else if (err.response?.status === 422) {
        toast.error("Please enter a valid email address.");
      } else {
        toast.error("Something went wrong. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  };

  if (done) {
    return (
      <div
        className="flex items-center gap-3 border border-white/15 bg-white/5 rounded-sm px-5 py-3.5 max-w-md"
        data-testid="waitlist-success-message"
      >
        <Check size={16} className="text-emerald-400" />
        <span className="text-sm text-white/80 font-mono-tech">ACCESS REQUEST RECEIVED</span>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col sm:flex-row gap-3 max-w-md" data-testid="waitlist-form">
      <input
        type="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="you@domain.com"
        data-testid="waitlist-email-input"
        className="flex-1 bg-transparent border border-white/15 rounded-sm px-4 py-3 text-sm placeholder:text-white/30 focus:outline-none focus:ring-2 focus:ring-white/60 focus:border-transparent transition-shadow"
      />
      <button
        type="submit"
        disabled={loading}
        data-testid="waitlist-submit-button"
        className="inline-flex items-center justify-center gap-2 bg-white text-black text-sm font-medium px-6 py-3 rounded-sm hover:bg-white/85 disabled:opacity-60 transition-colors"
      >
        {loading ? <Loader2 size={15} className="animate-spin" /> : <>Request Access <ArrowRight size={15} /></>}
      </button>
    </form>
  );
};
