import { Check } from "lucide-react";

const plans = [
  {
    name: "FREE",
    price: "$0",
    period: "/mo",
    tagline: "Try the agent core",
    features: ["1 workspace", "Bring your own API keys", "50 tasks / month", "Basic memory", "Web chat only"],
    cta: "Join Waitlist",
    featured: false,
  },
  {
    name: "STARTER",
    price: "$12",
    period: "/mo",
    tagline: "For daily personal use",
    features: ["Everything in Free", "500 tasks / month", "5 automations", "Telegram + email channels", "Skills library"],
    cta: "Join Waitlist",
    featured: false,
  },
  {
    name: "PRO",
    price: "$39",
    period: "/mo",
    tagline: "For power users & builders",
    features: ["Everything in Starter", "Unlimited tasks", "Unlimited automations", "Subagents & parallel workers", "Device agents", "All channels + MCP"],
    cta: "Join Waitlist",
    featured: true,
  },
  {
    name: "BUSINESS",
    price: "Custom",
    period: "",
    tagline: "Teams & organizations",
    features: ["Everything in Pro", "Organizations & roles", "Audit logs & SSO", "Business integrations", "Priority support"],
    cta: "Contact Us",
    featured: false,
  },
];

export const Pricing = () => {
  return (
    <section id="pricing" className="py-24 lg:py-32 border-t border-white/10 scroll-mt-16" data-testid="pricing-section">
      <div className="max-w-7xl mx-auto px-6">
        <p className="font-mono-tech text-xs tracking-[0.2em] uppercase text-white/50 mb-4">05 / PLANS</p>
        <h2 className="font-heading text-2xl sm:text-3xl lg:text-4xl tracking-tight font-medium">
          Simple plans. <span className="text-white/40">Launch pricing.</span>
        </h2>

        <div className="mt-14 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {plans.map((p) => (
            <div
              key={p.name}
              data-testid={`pricing-card-${p.name.toLowerCase()}`}
              className={`card-hover rounded-sm p-6 flex flex-col border ${
                p.featured
                  ? "bg-white text-black border-white"
                  : "bg-[#111111] border-white/10 text-white"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono-tech text-xs tracking-[0.2em]">{p.name}</span>
                {p.featured && (
                  <span className="font-mono-tech text-[10px] px-2 py-0.5 bg-black text-white rounded-sm">POPULAR</span>
                )}
              </div>
              <div className="mt-5 flex items-baseline gap-1">
                <span className="font-heading text-3xl font-medium">{p.price}</span>
                <span className={`text-sm ${p.featured ? "text-black/50" : "text-white/40"}`}>{p.period}</span>
              </div>
              <p className={`mt-1 text-sm ${p.featured ? "text-black/60" : "text-white/50"}`}>{p.tagline}</p>
              <ul className="mt-6 space-y-2.5 flex-1">
                {p.features.map((f) => (
                  <li key={f} className="flex items-start gap-2 text-sm">
                    <Check size={14} className={`mt-0.5 shrink-0 ${p.featured ? "text-black" : "text-emerald-400"}`} />
                    <span className={p.featured ? "text-black/75" : "text-white/65"}>{f}</span>
                  </li>
                ))}
              </ul>
              <a
                href="#waitlist"
                data-testid={`pricing-cta-${p.name.toLowerCase()}`}
                className={`mt-8 inline-flex justify-center text-sm font-medium px-5 py-2.5 rounded-sm transition-colors ${
                  p.featured
                    ? "bg-black text-white hover:bg-black/80"
                    : "border border-white/20 text-white hover:bg-white/10"
                }`}
              >
                {p.cta}
              </a>
            </div>
          ))}
        </div>
        <p className="mt-6 font-mono-tech text-[11px] text-white/35">
          Pricing shown is indicative pre-launch pricing and may change at general availability.
        </p>
      </div>
    </section>
  );
};
