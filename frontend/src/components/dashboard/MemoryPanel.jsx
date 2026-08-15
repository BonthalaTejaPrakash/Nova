import { useState, useEffect, useCallback } from "react";
import { Trash2, Brain, Loader2 } from "lucide-react";
import { toast } from "sonner";
import api from "@/lib/api";

const categories = ["fact", "preference", "project", "procedure"];

export const MemoryPanel = () => {
  const [memories, setMemories] = useState([]);
  const [content, setContent] = useState("");
  const [category, setCategory] = useState("fact");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get("/memory");
      setMemories(data);
    } catch (e) {
      // ignore
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const add = async (e) => {
    e.preventDefault();
    if (!content.trim()) return;
    setBusy(true);
    try {
      await api.post("/memory", { content: content.trim(), category });
      setContent("");
      toast.success("Memory saved. NOVA will use it in conversations.");
      load();
    } catch {
      toast.error("Failed to save memory.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id) => {
    try {
      await api.delete(`/memory/${id}`);
      setMemories((old) => old.filter((m) => m.memory_id !== id));
    } catch {
      toast.error("Failed to delete memory.");
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-8" data-testid="memory-panel">
      <h2 className="font-heading text-xl font-medium mb-2">Memory</h2>
      <p className="text-sm text-white/50 mb-6 max-w-xl">
        Facts you store here are injected into NOVA's context, so it remembers them across every conversation.
      </p>

      <form onSubmit={add} className="flex flex-col sm:flex-row gap-3 mb-8 max-w-2xl" data-testid="memory-form">
        <input
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder='e.g. "I prefer concise answers" or "My project is called Atlas"'
          data-testid="memory-content-input"
          className="flex-1 bg-transparent border border-white/15 rounded-sm px-4 py-3 text-sm placeholder:text-white/30 focus:outline-none focus:ring-2 focus:ring-white/60 focus:border-transparent transition-shadow"
        />
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          data-testid="memory-category-select"
          className="bg-[#111111] border border-white/15 rounded-sm px-3 py-3 text-sm text-white/70 focus:outline-none focus:ring-2 focus:ring-white/60"
        >
          {categories.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <button
          type="submit"
          disabled={busy || !content.trim()}
          data-testid="memory-add-button"
          className="inline-flex items-center justify-center gap-2 bg-white text-black text-sm font-medium px-6 py-3 rounded-sm hover:bg-white/85 disabled:opacity-40 transition-colors"
        >
          {busy ? <Loader2 size={14} className="animate-spin" /> : "Remember"}
        </button>
      </form>

      {memories.length === 0 && (
        <div className="border border-white/10 rounded-sm bg-[#0A0A0A] p-10 flex flex-col items-center gap-3" data-testid="memory-empty-state">
          <Brain size={22} className="text-white/30" />
          <p className="text-sm text-white/50">No memories stored yet.</p>
        </div>
      )}

      <div className="space-y-2 max-w-2xl">
        {memories.map((m) => (
          <div key={m.memory_id} data-testid="memory-item" className="border border-white/10 rounded-sm bg-[#111111] px-4 py-3 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm text-white/85">{m.content}</p>
              <p className="font-mono-tech text-[11px] text-white/35 mt-1">[{m.category}] · {new Date(m.created_at).toLocaleString()}</p>
            </div>
            <button
              onClick={() => remove(m.memory_id)}
              data-testid="memory-delete-button"
              className="text-white/40 hover:text-red-400 transition-colors shrink-0"
              aria-label="Delete memory"
            >
              <Trash2 size={15} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
