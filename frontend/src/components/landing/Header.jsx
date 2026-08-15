import { useState } from "react";
import { Link } from "react-router-dom";
import { Menu, X } from "lucide-react";

const links = [
  { label: "Product", href: "#showcase" },
  { label: "Features", href: "#features" },
  { label: "Architecture", href: "#architecture" },
  { label: "Pricing", href: "#pricing" },
  { label: "FAQ", href: "#faq" },
];

export const Header = () => {
  const [open, setOpen] = useState(false);

  return (
    <header
      className="fixed top-0 left-0 right-0 z-50 backdrop-blur-xl bg-[#050505]/80 border-b border-white/10"
      data-testid="site-header"
    >
      <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
        <a href="#top" className="flex items-center gap-2.5" data-testid="header-logo">
          <span className="w-2.5 h-2.5 rounded-full bg-white status-dot" />
          <span className="font-heading font-semibold tracking-[0.25em] text-sm">NOVA AI OS</span>
        </a>

        <nav className="hidden md:flex items-center gap-8">
          {links.map((l) => (
            <a
              key={l.label}
              href={l.href}
              data-testid={`nav-link-${l.label.toLowerCase()}`}
              className="text-sm text-white/60 hover:text-white transition-colors"
            >
              {l.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-4">
          <Link
            to="/auth"
            data-testid="header-signin-link"
            className="hidden sm:inline text-sm text-white/60 hover:text-white transition-colors"
          >
            Sign In
          </Link>
          <a
            href="#waitlist"
            data-testid="header-waitlist-cta"
            className="hidden sm:inline-flex items-center bg-white text-black text-sm font-medium px-5 py-2 rounded-sm hover:bg-white/85 transition-colors"
          >
            Join Waitlist
          </a>
          <button
            className="md:hidden text-white/70"
            onClick={() => setOpen(!open)}
            data-testid="mobile-menu-toggle"
            aria-label="Toggle menu"
          >
            {open ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      {open && (
        <nav className="md:hidden border-t border-white/10 bg-[#050505] px-6 py-4 flex flex-col gap-4" data-testid="mobile-menu">
          {links.map((l) => (
            <a
              key={l.label}
              href={l.href}
              onClick={() => setOpen(false)}
              className="text-sm text-white/70 hover:text-white transition-colors"
            >
              {l.label}
            </a>
          ))}
          <a href="#waitlist" onClick={() => setOpen(false)} className="text-sm font-medium text-white">
            Join Waitlist →
          </a>
        </nav>
      )}
    </header>
  );
};
