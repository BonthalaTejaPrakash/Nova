import { useState, useEffect, useCallback } from "react";
import { Clock, Trash2, Pause, Play, Loader2 } from "lucide-react";
import { toast } from "sonner";
import api from "@/lib/api";

const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const toUtcHHMM = (local) => {
  const [h, m] = local.split(":").map(Number);
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
};

const selectCls =
  "bg-[#111111] border border-white/15 rounded-sm px-3 py-3 text-sm text-white/70 focus:outline-none focus:ring-2 focus:ring-white/60";

export const AutomationsPanel = () => {
  const [autos, setAutos] = useState([]);
  const [prompt, setPrompt] = useState("");
  const [scheduleType, setScheduleType] = useState("daily");
  const [time, setTime] = useState("08:00");
  const [weekday, setWeekday] = useState(0);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get("/automations");
      setAutos(data);
    } catch (e) {
      // ignore
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const create = async (e) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    setBusy(true);
    try {
      const body = { prompt: prompt.trim(), schedule_type: scheduleType };
      if (scheduleType !== "hourly") body.run_at_utc = toUtcHHMM(time);
      if (scheduleType === "weekly") body.weekday = Number(weekday);
      await api.post("/automations", body);
      setPrompt("");
      toast.success("Automation scheduled. It runs on the server even while you're offline.");
      load();
    } catch {
      toast.error("Failed to create automation.");
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (id) => {
    try {
      await api.post(`/automations/${id}/toggle`);
      load();
    } catch {
      toast.error("Failed to update automation.");
    }
  };

  const remove = async (id) => {
    try {
      await api.delete(`/automations/${id}`);
      setAutos((old) => old.filter((a) => a.automation_id !== id));
    } catch {
      toast.error("Failed to delete automation.");
    }
  };

  const describe = (a) => {
    if (a.schedule_type === "hourly") return "Every hour";
    const local = a.run_at_utc
      ? new Date(`${new Date().toISOString().slice(0, 10)}T${a.run_at_utc}:00Z`).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      : "";
    if (a.schedule_type === "daily") return `Daily at ${local}`;
    return `Weekly on ${weekdays[a.weekday ?? 0]} at ${local}`;
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-8" data-testid="automations-panel">
      <h2 className="font-heading text-xl font-medium mb-2">Automations</h2>
      <p className="text-sm text-white/50 mb-6 max-w-2xl">
        Schedule NOVA to run tasks automatically — like "every morning at 8, research AI news and summarize it".
        Results appear in Tasks and in your "While You Were Away" panel.
      </p>

      <form onSubmit={create} className="flex flex-col gap-3 mb-8 max-w-3xl" data-testid="automation-form">
        <input
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder='e.g. "Check the latest AI job postings and summarize the important ones"'
          data-testid="automation-prompt-input"
          className="bg-transparent border border-white/15 rounded-sm px-4 py-3 text-sm placeholder:text-white/30 focus:outline-none focus:ring-2 focus:ring-white/60 focus:border-transparent transition-shadow"
        />
        <div className="flex flex-wrap gap-3">
          <select value={scheduleType} onChange={(e) => setScheduleType(e.target.value)} data-testid="automation-schedule-select" className={selectCls}>
            <option value="hourly">Every hour</option>
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
          </select>
          {scheduleType === "weekly" && (
            <select value={weekday} onChange={(e) => setWeekday(e.target.value)} data-testid="automation-weekday-select" className={selectCls}>
              {weekdays.map((d, i) => (
                <option key={d} value={i}>{d}</option>
              ))}
            </select>
          )}
          {scheduleType !== "hourly" && (
            <input
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              data-testid="automation-time-input"
              className={selectCls}
            />
          )}
          <button
            type="submit"
            disabled={busy || !prompt.trim()}
            data-testid="automation-create-button"
            className="inline-flex items-center justify-center gap-2 bg-white text-black text-sm font-medium px-6 py-3 rounded-sm hover:bg-white/85 disabled:opacity-40 transition-colors"
          >
            {busy ? <Loader2 size={14} className="animate-spin" /> : "Schedule"}
          </button>
        </div>
      </form>

      {autos.length === 0 && (
        <div className="border border-white/10 rounded-sm bg-[#0A0A0A] p-10 flex flex-col items-center gap-3 max-w-3xl" data-testid="automations-empty-state">
          <Clock size={22} className="text-white/30" />
          <p className="text-sm text-white/50">No automations yet.</p>
        </div>
      )}

      <div className="space-y-2 max-w-3xl">
        {autos.map((a) => (
          <div key={a.automation_id} data-testid="automation-item" className="border border-white/10 rounded-sm bg-[#111111] px-4 py-3 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm text-white/85 truncate">{a.prompt}</p>
              <p className="font-mono-tech text-[11px] text-white/35 mt-1">
                {describe(a)} · next run {a.next_run_at ? new Date(a.next_run_at).toLocaleString() : "-"}
                {a.last_run_at ? ` · last run ${new Date(a.last_run_at).toLocaleString()}` : ""}
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <span className={`font-mono-tech text-[10px] px-2 py-1 border rounded-sm ${a.status === "active" ? "text-emerald-400 border-emerald-400/30" : "text-white/40 border-white/20"}`}>
                {a.status.toUpperCase()}
              </span>
              <button onClick={() => toggle(a.automation_id)} data-testid="automation-toggle-button" className="text-white/40 hover:text-white transition-colors" aria-label="Toggle automation">
                {a.status === "active" ? <Pause size={15} /> : <Play size={15} />}
              </button>
              <button onClick={() => remove(a.automation_id)} data-testid="automation-delete-button" className="text-white/40 hover:text-red-400 transition-colors" aria-label="Delete automation">
                <Trash2 size={15} />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
