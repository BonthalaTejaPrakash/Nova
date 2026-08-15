import { useState, useEffect, useCallback } from "react";
import { RefreshCw, ListTodo } from "lucide-react";
import api from "@/lib/api";

const statusCls = {
  COMPLETED: "text-emerald-400 border-emerald-400/30",
  FAILED: "text-red-400 border-red-400/30",
  RUNNING: "text-white border-white/40",
};

export const TasksPanel = () => {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/tasks");
      setTasks(data);
    } catch (e) {
      // ignore
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-8" data-testid="tasks-panel">
      <div className="flex items-center justify-between mb-6">
        <h2 className="font-heading text-xl font-medium">Tasks</h2>
        <button
          onClick={load}
          data-testid="tasks-refresh-button"
          className="flex items-center gap-2 text-xs font-mono-tech text-white/50 hover:text-white transition-colors"
        >
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> REFRESH
        </button>
      </div>

      {!loading && tasks.length === 0 && (
        <div className="border border-white/10 rounded-sm bg-[#0A0A0A] p-10 flex flex-col items-center gap-3" data-testid="tasks-empty-state">
          <ListTodo size={22} className="text-white/30" />
          <p className="text-sm text-white/50">No tasks yet. Start a chat with NOVA to create your first task.</p>
        </div>
      )}

      <div className="space-y-2">
        {tasks.map((t) => (
          <div
            key={t.task_id}
            data-testid="task-item"
            className="border border-white/10 rounded-sm bg-[#111111] px-4 py-3 flex items-center justify-between gap-4"
          >
            <div className="min-w-0">
              <p className="text-sm text-white/85 truncate">{t.title}</p>
              <p className="font-mono-tech text-[11px] text-white/35 mt-1">
                {t.task_id} · {t.type} · {new Date(t.created_at).toLocaleString()}
                {t.error ? ` · ${t.error}` : ""}
              </p>
            </div>
            <span className={`font-mono-tech text-[10px] px-2 py-1 border rounded-sm shrink-0 ${statusCls[t.status] || "text-white/50 border-white/20"}`}>
              {t.status}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};
