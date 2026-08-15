import {
  Accordion, AccordionContent, AccordionItem, AccordionTrigger,
} from "@/components/ui/accordion";

const faqs = [
  {
    q: "Is this a desktop or mobile app?",
    a: "No. NOVA AI OS is a web application. It runs in any modern browser and connects to an always-on cloud backend. There is an optional lightweight device agent for laptops/desktops that lets NOVA safely act on your local machine — but the platform itself is fully web-based.",
  },
  {
    q: "What happens to my tasks when I close my laptop?",
    a: "Nothing bad. Tasks execute on the VPS, not in your browser. Cloud tasks continue running. Tasks that specifically need your device are marked WAITING_FOR_DEVICE and execute automatically when it reconnects. NOVA never fakes results for an offline device.",
  },
  {
    q: "Which AI models does it use?",
    a: "Whatever you configure. The model router supports OpenAI-compatible APIs, Anthropic, Google Gemini, OpenRouter, local models and custom endpoints — with automatic fallback chains and different models per task type (coding, research, cheap background work, vision).",
  },
  {
    q: "Can NOVA run dangerous commands?",
    a: "AI-generated shell commands run inside isolated sandboxes with CPU, memory, network and filesystem limits. Sensitive actions — deleting files, bulk messages, financial operations — pause and require your explicit approval before executing.",
  },
  {
    q: "How is this different from a chatbot?",
    a: "A chatbot answers and forgets. NOVA plans multi-step tasks, uses tools (terminal, browser, files, web search), keeps persistent memory, runs scheduled automations, delegates to subagents, and keeps working in the background across sessions and devices.",
  },
  {
    q: "When can I get access?",
    a: "We're rolling out access in waves from the waitlist. Join with your email and you'll get an invite as capacity on our infrastructure grows.",
  },
];

export const Faq = () => {
  return (
    <section id="faq" className="py-24 lg:py-32 border-t border-white/10 scroll-mt-16" data-testid="faq-section">
      <div className="max-w-4xl mx-auto px-6">
        <p className="font-mono-tech text-xs tracking-[0.2em] uppercase text-white/50 mb-4">06 / FAQ</p>
        <h2 className="font-heading text-2xl sm:text-3xl lg:text-4xl tracking-tight font-medium mb-12">
          Questions, answered.
        </h2>
        <Accordion type="single" collapsible className="w-full">
          {faqs.map((f, i) => (
            <AccordionItem key={i} value={`item-${i}`} className="border-white/10" data-testid={`faq-item-${i}`}>
              <AccordionTrigger className="text-left text-base font-medium hover:no-underline hover:text-white/80 py-5">
                {f.q}
              </AccordionTrigger>
              <AccordionContent className="text-sm leading-relaxed text-white/55 pb-5">
                {f.a}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </section>
  );
};
