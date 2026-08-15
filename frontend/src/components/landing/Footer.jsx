export const Footer = () => {
  return (
    <footer className="border-t border-white/10 py-16" data-testid="site-footer">
      <div className="max-w-7xl mx-auto px-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-10">
          <div>
            <div className="flex items-center gap-2.5 mb-4">
              <span className="w-2.5 h-2.5 rounded-full bg-white status-dot" />
              <span className="font-heading font-semibold tracking-[0.25em] text-sm">NOVA AI OS</span>
            </div>
            <p className="text-sm text-white/45 max-w-sm leading-relaxed">
              An always-on personal AI operating environment. The browser is the window —
              the cloud is the machine.
            </p>
          </div>
          <div className="flex flex-wrap gap-x-10 gap-y-3 font-mono-tech text-xs text-white/40">
            <a href="#showcase" className="hover:text-white transition-colors">Product</a>
            <a href="#features" className="hover:text-white transition-colors">Features</a>
            <a href="#architecture" className="hover:text-white transition-colors">Architecture</a>
            <a href="#pricing" className="hover:text-white transition-colors">Pricing</a>
            <a href="#waitlist" className="hover:text-white transition-colors" data-testid="footer-waitlist-link">Join Waitlist</a>
          </div>
        </div>
        <div className="mt-12 pt-6 border-t border-white/10 flex flex-col sm:flex-row justify-between gap-3 font-mono-tech text-[11px] text-white/30">
          <span>© {new Date().getFullYear()} NOVA AI OS. All rights reserved.</span>
          <span>SYSTEM STATUS: <span className="text-emerald-400">● ONLINE</span></span>
        </div>
      </div>
    </footer>
  );
};
