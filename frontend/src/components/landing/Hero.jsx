import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import axios from "axios";
import { WaitlistForm } from "@/components/landing/WaitlistForm";

export const Hero = () => {
  const [count, setCount] = useState(null);

  useEffect(() => {
    axios
      .get(`${process.env.REACT_APP_BACKEND_URL}/api/waitlist/count`)
      .then((r) => setCount(r.data.count))
      .catch(() => {});
  }, []);

  return (
    <section id="top" className="relative overflow-hidden grid-bg" data-testid="hero-section">
      <div className="absolute inset-0 hero-glow pointer-events-none" />
      <img
        src="https://images.unsplash.com/photo-1709625862266-014ef072fd93?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjY2NzV8MHwxfHNlYXJjaHwyfHxhYnN0cmFjdCUyMGRhcmslMjB0ZWNofGVufDB8fHx8MTc4Njc4MzY1M3ww&ixlib=rb-4.1.0&q=85"
        alt=""
        className="absolute inset-0 w-full h-full object-cover opacity-10 mix-blend-screen pointer-events-none"
      />

      <div className="relative max-w-7xl mx-auto px-6 pt-36 pb-24 lg:pt-44 lg:pb-32 grid lg:grid-cols-12 gap-16 items-center">
        <motion.div
          className="lg:col-span-7"
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: "easeOut" }}
        >
          <p className="font-mono-tech text-xs tracking-[0.2em] uppercase text-white/50 mb-6 flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 status-dot" />
            ALWAYS-ON AUTONOMOUS AGENT PLATFORM
          </p>
          <h1 className="font-heading font-light text-4xl sm:text-5xl lg:text-6xl tracking-tighter leading-[1.05]">
            Your personal AI
            <br />
            operating system.
            <br />
            <span className="text-white/40">Running even when you're not.</span>
          </h1>
          <p className="mt-8 text-base leading-relaxed text-white/60 max-w-xl">
            NOVA plans, researches, executes and automates on an always-on cloud backend.
            Close your laptop — tasks keep running. Log back in from any device and pick
            up exactly where the agent left off.
          </p>

          <div id="waitlist" className="mt-10 scroll-mt-28">
            <WaitlistForm />
            {count !== null && count > 0 && (
              <p className="mt-4 font-mono-tech text-xs text-white/50 flex items-center gap-2" data-testid="waitlist-counter">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 status-dot" />
                {count} builder{count === 1 ? "" : "s"} already waiting
              </p>
            )}
          </div>

          <div className="mt-12 flex flex-wrap gap-x-10 gap-y-4 font-mono-tech text-xs text-white/40">
            <span>● VPS-NATIVE EXECUTION</span>
            <span>● BACKGROUND TASK ENGINE</span>
            <span>● MULTI-CHANNEL GATEWAY</span>
          </div>
        </motion.div>

        <motion.div
          className="lg:col-span-5 hidden lg:flex items-center justify-center"
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.9, delay: 0.2, ease: "easeOut" }}
        >
          <div className="relative flex items-center justify-center" data-testid="jarvis-orb">
            <div className="orb-ring w-[340px] h-[340px]" />
            <div className="orb-ring w-[420px] h-[420px]" style={{ animationDelay: "1.5s" }} />
            <div className="nova-orb" />
            <span className="absolute -bottom-10 font-mono-tech text-xs tracking-[0.3em] text-white/40">
              STATE: IDLE
            </span>
          </div>
        </motion.div>
      </div>
    </section>
  );
};
