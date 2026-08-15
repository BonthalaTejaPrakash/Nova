import { useState, useEffect } from "react";
import { X, Check, AlertTriangle, Bell } from "lucide-react";
import api from "@/lib/api";

export const AwayPanel = () => {
  const [data, setData] = useState(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    api.get("/dashboard/away").then((r) => setData(r.data)).catch(() => {});
  }, []);

  if (dismissed || !data || (!data.tasks?.length && !data.notifications?.length)) return null;

  return (
    <div className="border-b border-white/10 bg-[#0A0A0A] px-4 sm:px-8 py-4 shrink-0" data-testid="away-panel">
      <div className="flex items-center justify-between mb-3">
        <p className="font-mono-tech text-xs tracking-[0.2em] text-white/60">WHILE YOU WERE AWAY</p>
        <button onClick={() => setDismissed(true)} data-testid="away-dismiss-button" className="text-white/40 hover:text-white transition-colors" aria-label="Dismiss">
          <X size={15} />
        </button>
      </div>
      <div className="space-y-1.5 max-h-36 overflow-y-auto">
        {data.tasks.map((t) => (
          <div key={t.task_id} className="flex items-center gap-2 text-xs text-white/60" data-testid="away-task-item">
            {t.status === "COMPLETED" ? <Check size={12} className="text-emerald-400 shrink-0" /> : <AlertTriangle size={12} className="text-red-400 shrink-0" />}
            <span className="truncate">{t.status === "COMPLETED" ? "Completed" : "Failed"}: {t.title}</span>
          </div>
        ))}
        {data.notifications.map((n) => (
          <div key={n.notification_id} className="flex items-center gap-2 text-xs text-white/45" data-testid="away-notification-item">
            <Bell size={12} className="shrink-0" />
            <span className="truncate">{n.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
};
