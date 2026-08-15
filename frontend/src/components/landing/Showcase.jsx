import { motion } from "framer-motion";
import { Check, Loader2, Circle, WifiOff } from "lucide-react";

const steps = [
  { label: "Understanding request", state: "done" },
  { label: "Planning · 4 subtasks created", state: "done" },
  { label: "Searching web · 18 sources", state: "done" },
  { label: "Reading sources", state: "done" },
  { label: "Analyzing findings", state: "running" },
  { label: "Creating report", state: "pending" },
  { label: "Sending to Telegram @ 20:00", state: "pending" },
];

const StepIcon = ({ state }) => {
  if (state === "done") return <Check size={13} className="text-emerald-400" />;
  if (state === "running") return <Loader2 size={13} className="text-white animate-spin" />;
  return <Circle size={11} className="text-white/25" />;
};

export const Showcase = () => {
  return (
    <section id="showcase" className="py-24 lg:py-32 border-t border-white/10 scroll-mt-16" data-testid="showcase-section">
      <div className="max-w-7xl mx-auto px-6 grid lg:grid-cols-12 gap-12 items-start">
        <div className="lg:col-span-5">
          <p className="font-mono-tech text-xs tracking-[0.2em] uppercase text-white/50 mb-4">01 / ALWAYS-ON</p>
          <h2 className="font-heading text-2xl sm:text-3xl lg:text-4xl tracking-tight font-medium">
            Close the browser.
            <br />
            <span className="text-white/40">The task doesn't care.</span>
          </h2>
          <p className="mt-6 text-base leading-relaxed text-white/60">
            Every task runs on NOVA's cloud core, not in your tab. Queue a 30-minute research
            job, shut your laptop, and come back to a finished report — with the full plan,
            tool calls and sources logged.
          </p>
          <div className="mt-8 border border-white/10 rounded-sm p-5 bg-[#0A0A0A]" data-testid="offline-callout">
            <div className="flex items-center gap-2 font-mono-tech text-xs text-white/50 mb-3">
              <WifiOff size={13} />
              YOUR DEVICE: OFFLINE
            </div>
            <div className="font-mono-tech text-xs space-y-1.5">
              <p className="text-white/70">CLOUD TASK <span className="text-emerald-400">→ CONTINUE</span></p>
              <p className="text-white/70">DEVICE TASK <span className="text-amber-400">→ WAITING_FOR_DEVICE</span></p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7">
          <div className="border border-white/10 rounded-sm bg-[#0A0A0A] overflow-hidden" data-testid="task-terminal">
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-[#111111]">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-white/15" />
                <span className="w-2.5 h-2.5 rounded-full bg-white/15" />
                <span className="w-2.5 h-2.5 rounded-full bg-white/15" />
              </div>
              <span className="font-mono-tech text-xs text-white/50">nova://tasks/tsk_8f2a</span>
              <span className="font-mono-tech text-[10px] px-2 py-0.5 border border-white/20 rounded-sm text-white/70">RUNNING</span>
            </div>
            <div className="p-5 font-mono-tech text-sm">
              <p className="text-white/40 text-xs mb-4">
                &gt; "Research today's AI news, create a summary, save it to my workspace and send it to Telegram at 8 PM."
              </p>
              <div className="space-y-3">
                {steps.map((s, i) => (
                  <motion.div
                    key={s.label}
                    className="flex items-center gap-3"
                    initial={{ opacity: 0, x: -8 }}
                    whileInView={{ opacity: 1, x: 0 }}
                    viewport={{ once: true }}
                    transition={{ delay: i * 0.12, duration: 0.4 }}
                  >
                    <StepIcon state={s.state} />
                    <span className={s.state === "pending" ? "text-white/30" : s.state === "running" ? "text-white" : "text-white/70"}>
                      {s.label}
                    </span>
                  </motion.div>
                ))}
              </div>
              <div className="mt-6 pt-4 border-t border-white/10 flex items-center justify-between text-xs text-white/40">
                <span>elapsed 12m 41s</span>
                <span className="text-white/60">browser session: <span className="text-white/30 line-through">disconnected</span> · task unaffected</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
