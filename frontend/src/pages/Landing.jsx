import { Header } from "@/components/landing/Header";
import { Hero } from "@/components/landing/Hero";
import { Showcase } from "@/components/landing/Showcase";
import { Features } from "@/components/landing/Features";
import { Architecture } from "@/components/landing/Architecture";
import { Integrations } from "@/components/landing/Integrations";
import { Pricing } from "@/components/landing/Pricing";
import { Faq } from "@/components/landing/Faq";
import { Footer } from "@/components/landing/Footer";

export default function Landing() {
  return (
    <div className="bg-[#050505] text-white min-h-screen" data-testid="landing-page">
      <Header />
      <main>
        <Hero />
        <Showcase />
        <Features />
        <Architecture />
        <Integrations />
        <Pricing />
        <Faq />
      </main>
      <Footer />
    </div>
  );
}
