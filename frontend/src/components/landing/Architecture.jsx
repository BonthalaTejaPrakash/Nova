import { ArrowDown } from "lucide-react";

const layers = [
  { name: "USER", note: "any device, any browser" },
  { name: "WEB APPLICATION", note: "control interface only" },
  { name: "SECURE CONNECTION", note: "encrypted · authenticated" },
  { name: "VPS — ALWAYS ONLINE", note: "the permanent backend" },
  { name: "NOVA CORE", note: "sessions · routing · gateway" },
  { name: "AGENT ENGINE", note: "plan → tools → observe → act" },
];

const leaves = ["TOOLS", "MEMORY", "SKILLS", "AUTOMATIONS", "SUBAGENTS", "INTEGRATIONS"];

export const Architecture = () => {
  return (
    <section id="architecture" className="py-24 lg:py-32 border-t border-white/10 scroll-mt-16" data-testid="architecture-section">
      <div className="max-w-7xl mx-auto px-6 grid lg:grid-cols-12 gap-12">
        <div className="lg:col-span-5">
          <p className="font-mono-tech text-xs tracking-[0.2em] uppercase text-white/50 mb-4">03 / ARCHITECTURE</p>
          <h2 className="font-heading text-2xl sm:text-3xl lg:text-4xl tracking-tight font-medium">
            Your laptop is not the server.
          </h2>
          <p className="mt-6 text-base leading-relaxed text-white/60">
            The browser is just a window. All execution, memory and scheduling live on an
            always-on VPS. Turn off your machine, switch devices, travel — log back in and
            the same workspace, tasks and state are waiting.
          </p>
          <ul className="mt-8 space-y-3 font-mono-tech text-xs text-white/50">
            <li>→ Tasks survive browser restarts and device shutdowns</li>
            <li>→ Same state from every device you log in with</li>
            <li>→ Device-specific actions queue until the device returns</li>
            <li>→ Never fakes availability — honest task states, always</li>
          </ul>
        </div>

        <div className="lg:col-span-7">
          <div className="border border-white/10 rounded-sm bg-[#0A0A0A] p-6 sm:p-8" data-testid="architecture-diagram">
            <div className="flex flex-col items-stretch gap-1.5">
              {layers.map((l, i) => (
                <div key={l.name}>
                  <div className="border border-white/12 bg-[#111111] rounded-sm px-4 py-3 flex items-center justify-between card-hover">
                    <span className="font-mono-tech text-sm text-white/90">{l.name}</span>
                    <span className="font-mono-tech text-[10px] text-white/35 hidden sm:block">{l.note}</span>
                  </div>
                  {i < layers.length - 1 && (
                    <div className="flex justify-center py-1">
                      <ArrowDown size={12} className="text-white/25" />
                    </div>
                  )}
                </div>
              ))}
              <div className="flex justify-center py-1">
                <ArrowDown size={12} className="text-white/25" />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {leaves.map((leaf) => (
                  <div key={leaf} className="border border-white/12 bg-[#0d0d0d] rounded-sm px-3 py-2.5 text-center">
                    <span className="font-mono-tech text-[11px] text-white/60">{leaf}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
