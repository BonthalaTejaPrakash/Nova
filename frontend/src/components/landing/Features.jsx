import { motion } from "framer-motion";
import {
  Infinity as InfinityIcon, Brain, GitBranch, TerminalSquare,
  Laptop, Mic, Clock, ShieldCheck, Route,
} from "lucide-react";

const features = [
  {
    icon: InfinityIcon,
    title: "Always-On Task Engine",
    desc: "Tasks live on the VPS with full lifecycle states — QUEUED, RUNNING, WAITING_APPROVAL, WAITING_FOR_DEVICE, COMPLETED. Browser disconnects never kill work.",
    span: "lg:col-span-8",
  },
  {
    icon: Brain,
    title: "Persistent Memory",
    desc: "Remembers preferences, facts, projects and decisions. Recall, search, update, forget — no context lost between sessions.",
    span: "lg:col-span-4",
  },
  {
    icon: GitBranch,
    title: "Subagents",
    desc: "Delegate to specialized research, coding and data agents. Run 10 workers in parallel, aggregate one report.",
    span: "lg:col-span-4",
  },
  {
    icon: TerminalSquare,
    title: "Sandboxed Tools",
    desc: "Terminal, files, browser and web tools execute in isolated containers with CPU, memory and network limits. Never raw on the host.",
    span: "lg:col-span-4",
  },
  {
    icon: Route,
    title: "Model Router",
    desc: "Bring any provider — OpenAI-compatible, Anthropic, Gemini, OpenRouter, local. Primary → fallback → second fallback, per task type.",
    span: "lg:col-span-4",
  },
  {
    icon: Laptop,
    title: "Device Network",
    desc: "Optional device agents let NOVA reach your laptop's terminal, files and apps — only when online, only with permission. Offline tasks queue honestly.",
    span: "lg:col-span-4",
  },
  {
    icon: Clock,
    title: "Automations",
    desc: "\"Every morning at 8, check AI jobs and send me the important ones.\" One-time, cron, or conditional monitoring.",
    span: "lg:col-span-4",
  },
  {
    icon: ShieldCheck,
    title: "Human Approval",
    desc: "Destructive commands, bulk messages and financial actions pause for your explicit approve / deny.",
    span: "lg:col-span-4",
  },
  {
    icon: Mic,
    title: "Jarvis Mode",
    desc: "Speak to NOVA from the browser. Push-to-talk or hands-free, with live agent states: LISTENING, THINKING, WORKING, SPEAKING.",
    span: "lg:col-span-12 lg:flex-row lg:items-center lg:gap-12",
  },
];

export const Features = () => {
  return (
    <section id="features" className="py-24 lg:py-32 border-t border-white/10 scroll-mt-16" data-testid="features-section">
      <div className="max-w-7xl mx-auto px-6">
        <p className="font-mono-tech text-xs tracking-[0.2em] uppercase text-white/50 mb-4">02 / CAPABILITIES</p>
        <h2 className="font-heading text-2xl sm:text-3xl lg:text-4xl tracking-tight font-medium max-w-2xl">
          Not a chatbot. <span className="text-white/40">An operating environment for autonomous work.</span>
        </h2>

        <div className="mt-14 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-4">
          {features.map((f, i) => (
            <motion.div
              key={f.title}
              className={`card-hover border border-white/10 bg-[#111111] rounded-sm p-6 flex flex-col gap-4 ${f.span}`}
              data-testid={`feature-card-${i}`}
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: (i % 3) * 0.08, duration: 0.45 }}
            >
              <f.icon size={20} className="text-white/70 shrink-0" />
              <div>
                <h3 className="font-heading text-lg font-medium">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-white/55">{f.desc}</p>
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
};
