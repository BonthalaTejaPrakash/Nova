import {
  FaTelegram, FaSlack, FaDiscord, FaGithub, FaGoogle, FaGitlab,
  FaSalesforce, FaMicrosoft, FaWhatsapp, FaEnvelope, FaPlug, FaServer,
} from "react-icons/fa6";
import { FaEnvelopeOpenText } from "react-icons/fa";

const items = [
  { icon: FaTelegram, name: "Telegram" },
  { icon: FaSlack, name: "Slack" },
  { icon: FaDiscord, name: "Discord" },
  { icon: FaWhatsapp, name: "WhatsApp" },
  { icon: FaEnvelopeOpenText, name: "Email" },
  { icon: FaGithub, name: "GitHub" },
  { icon: FaGitlab, name: "GitLab" },
  { icon: FaGoogle, name: "Google" },
  { icon: FaMicrosoft, name: "Microsoft" },
  { icon: FaSalesforce, name: "Salesforce" },
  { icon: FaServer, name: "MCP Servers" },
  { icon: FaPlug, name: "Webhooks" },
];

export const Integrations = () => {
  const doubled = [...items, ...items];
  return (
    <section className="py-20 border-t border-white/10 overflow-hidden" data-testid="integrations-section">
      <div className="max-w-7xl mx-auto px-6 mb-10">
        <p className="font-mono-tech text-xs tracking-[0.2em] uppercase text-white/50 mb-3">04 / GATEWAY</p>
        <h2 className="font-heading text-2xl sm:text-3xl tracking-tight font-medium">
          One agent. Every channel.
        </h2>
        <p className="mt-4 text-sm text-white/50 max-w-xl">
          A normalized message gateway means NOVA doesn't care where the message came from —
          Telegram, Slack, Discord, email, web or MCP tool calls.
        </p>
      </div>
      <div className="relative">
        <div className="absolute inset-y-0 left-0 w-24 bg-gradient-to-r from-[#050505] to-transparent z-10 pointer-events-none" />
        <div className="absolute inset-y-0 right-0 w-24 bg-gradient-to-l from-[#050505] to-transparent z-10 pointer-events-none" />
        <div className="flex marquee-track w-max" data-testid="integrations-marquee">
          {doubled.map((it, i) => (
            <div
              key={`${it.name}-${i}`}
              className="flex items-center gap-3 border border-white/10 bg-[#0A0A0A] rounded-sm px-6 py-4 mx-2 shrink-0"
            >
              <it.icon size={18} className="text-white/60" />
              <span className="font-mono-tech text-xs text-white/60">{it.name}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
