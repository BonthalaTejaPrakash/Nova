import { useState, useEffect } from "react";
import { Laptop, TerminalSquare, FolderOpen, Camera, Bell } from "lucide-react";
import api from "@/lib/api";

const planned = [
  { icon: TerminalSquare, label: "Local terminal" },
  { icon: FolderOpen, label: "Local files" },
  { icon: Camera, label: "Screenshots" },
  { icon: Bell, label: "Notifications" },
];

export const DevicesPanel = () => {
  const [devices, setDevices] = useState([]);

  useEffect(() => {
    api.get("/devices").then((r) => setDevices(r.data.devices)).catch(() => {});
  }, []);

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-8" data-testid="devices-panel">
      <h2 className="font-heading text-xl font-medium mb-2">My Devices</h2>
      <p className="text-sm text-white/50 mb-6 max-w-xl">
        Device agents let NOVA act on your computers when they're online — with your permission, and honest
        WAITING_FOR_DEVICE queuing when they're not.
      </p>

      {devices.length === 0 && (
        <div className="border border-white/10 rounded-sm bg-[#0A0A0A] p-10 flex flex-col items-center gap-3 max-w-2xl" data-testid="devices-empty-state">
          <Laptop size={22} className="text-white/30" />
          <p className="text-sm text-white/50">No devices connected.</p>
          <span className="font-mono-tech text-[10px] px-2 py-1 border border-white/20 rounded-sm text-white/60">
            NOVA DEVICE AGENT — COMING SOON
          </span>
        </div>
      )}

      <div className="mt-8 max-w-2xl">
        <p className="font-mono-tech text-xs tracking-[0.2em] uppercase text-white/40 mb-4">Planned capabilities</p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {planned.map((p) => (
            <div key={p.label} className="border border-white/10 rounded-sm bg-[#111111] p-4 flex flex-col gap-2">
              <p.icon size={16} className="text-white/50" />
              <span className="text-xs text-white/60">{p.label}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
