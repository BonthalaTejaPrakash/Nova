import { useState, useEffect, useCallback, useRef } from "react";
import { RefreshCw, ListTodo, Loader2, ChevronDown, ChevronUp, Search } from "lucide-react";
import { toast } from "sonner";
import api from "@/lib/api";

const statusCls = {
  COMPLETED: "text-emerald-400 border-emerald-400/30",
  FAILED: "text-red-400 border-red-400/30",
  RUNNING: "text-white border-white/40",
  QUEUED: "text-amber-400 border-amber-400/30",
};

export const TasksPanel = () => {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [prompt, setPrompt] = useState("");
  const [starting, setStarting] = useState(false);
  const [expanded, setExpanded] = useState(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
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
    const poll = setInterval(() => load(true), 5000);
    return () => clearInterval(poll);
  }, [load]);

  const startResearch = async (e) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    setStarting(true);
    try {
      await api.post("/tasks/research", { prompt: prompt.trim() });
      setPrompt("");
      toast.success("Research task started. It keeps running on the server even if you close the browser.");
      load(true);
    } catch {
      toast.error("Failed to start research task.");
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-8" data-testid="tasks-panel">
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-heading text-xl font-medium">Tasks</h2>
        <button
          onClick={() => load()}
          data-testid="tasks-refresh-button"
          className="flex items-center gap-2 text-xs font-mono-tech text-white/50 hover:text-white transition-colors"
        >
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> REFRESH
        </button>
      </div>

      <form onSubmit={startResearch} className="flex flex-col sm:flex-row gap-3 mb-8" data-testid="research-form">
        <input
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder='Start a background research task, e.g. "Research the latest open-source LLM releases"'
          data-testid="research-prompt-input"
          className="flex-1 bg-transparent border border-white/15 rounded-sm px-4 py-3 text-sm placeholder:text-white/30 focus:outline-none focus:ring-2 focus:ring-white/60 focus:border-transparent transition-shadow"
        />
        <button
          type="submit"
          disabled={starting || !prompt.trim()}
          data-testid="research-start-button"
          className="inline-flex items-center justify-center gap-2 bg-white text-black text-sm font-medium px-6 py-3 rounded-sm hover:bg-white/85 disabled:opacity-40 transition-colors"
        >
          {starting ? <Loader2 size={14} className="animate-spin" /> : <><Search size={14} /> Research</>}
        </button>
      </form>

      {!loading && tasks.length === 0 && (
        <div className="border border-white/10 rounded-sm bg-[#0A0A0A] p-10 flex flex-col items-center gap-3" data-testid="tasks-empty-state">
          <ListTodo size={22} className="text-white/30" />
          <p className="text-sm text-white/50">No tasks yet. Start a research task above or chat with NOVA.</p>
        </div>
      )}

      <div className="space-y-2">
        {tasks.map((t) => (
          <div key={t.task_id} data-testid="task-item" className="border border-white/10 rounded-sm bg-[#111111]">
            <button
              onClick={() => setExpanded(expanded === t.task_id ? null : t.task_id)}
              data-testid="task-item-toggle"
              className="w-full px-4 py-3 flex items-center justify-between gap-4 text-left"
            >
              <div className="min-w-0">
                <p className="text-sm text-white/85 truncate">{t.title}</p>
                <p className="font-mono-tech text-[11px] text-white/35 mt-1">
                  {t.task_id} · {t.type} · {new Date(t.created_at).toLocaleString()}
                  {t.error ? ` · ${t.error}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span className={`font-mono-tech text-[10px] px-2 py-1 border rounded-sm ${statusCls[t.status] || "text-white/50 border-white/20"}`}>
                  {t.status}
                </span>
                {expanded === t.task_id ? <ChevronUp size={14} className="text-white/40" /> : <ChevronDown size={14} className="text-white/40" />}
              </div>
            </button>

            {expanded === t.task_id && (
              <div className="border-t border-white/10 px-4 py-4 space-y-4" data-testid="task-detail">
                {t.events?.length > 0 && (
                  <div>
                    <p className="font-mono-tech text-[10px] tracking-[0.2em] text-white/40 mb-2">PROGRESS</p>
                    <div className="space-y-1.5 font-mono-tech text-xs text-white/60">
                      {t.events.map((ev, i) => (
                        <p key={i}>→ {ev.text}</p>
                      ))}
                    </div>
                  </div>
                )}
                {t.result && (
                  <div>
                    <p className="font-mono-tech text-[10px] tracking-[0.2em] text-white/40 mb-2">
                      REPORT{t.model_used ? ` · ${t.model_used}` : ""}
                    </p>
                    <div className="text-sm text-white/75 leading-relaxed whitespace-pre-wrap border border-white/10 rounded-sm bg-[#0A0A0A] p-4 max-h-96 overflow-y-auto" data-testid="task-result">
                      {t.result}
                    </div>
                  </div>
                )}
                {t.sources?.length > 0 && (
                  <div>
                    <p className="font-mono-tech text-[10px] tracking-[0.2em] text-white/40 mb-2">SOURCES</p>
                    <div className="space-y-1">
                      {t.sources.map((s, i) => (
                        <a key={i} href={s.url} target="_blank" rel="noopener noreferrer" className="block text-xs text-white/50 hover:text-white truncate transition-colors">
                          [{i + 1}] {s.title || s.url}
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
