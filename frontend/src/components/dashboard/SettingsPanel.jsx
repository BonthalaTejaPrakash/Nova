import { useState, useEffect } from "react";
import { Loader2, Check } from "lucide-react";
import { toast } from "sonner";
import api from "@/lib/api";

const selectCls =
  "w-full bg-[#111111] border border-white/15 rounded-sm px-3 py-3 text-sm text-white/80 focus:outline-none focus:ring-2 focus:ring-white/60";

const ModelPicker = ({ label, value, onChange, available, testPrefix }) => (
  <div className="border border-white/10 rounded-sm bg-[#0A0A0A] p-5 space-y-3">
    <p className="font-mono-tech text-[10px] tracking-[0.2em] text-white/40">{label}</p>
    <select
      value={value.provider}
      onChange={(e) => {
        const provider = e.target.value;
        onChange({ provider, model: available[provider][0] });
      }}
      data-testid={`${testPrefix}-provider-select`}
      className={selectCls}
    >
      <option value="openrouter">OpenRouter (free models)</option>
      <option value="nvidia">NVIDIA NIM</option>
    </select>
    <select
      value={value.model}
      onChange={(e) => onChange({ ...value, model: e.target.value })}
      data-testid={`${testPrefix}-model-select`}
      className={selectCls}
    >
      {(available[value.provider] || []).map((m) => (
        <option key={m} value={m}>{m}</option>
      ))}
    </select>
  </div>
);

export const SettingsPanel = () => {
  const [available, setAvailable] = useState(null);
  const [configured, setConfigured] = useState({});
  const [primary, setPrimary] = useState(null);
  const [fallback, setFallback] = useState(null);
  const [useFallback, setUseFallback] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api
      .get("/settings/models")
      .then(({ data }) => {
        setAvailable(data.available);
        setConfigured(data.providers_configured);
        setPrimary(data.settings.primary);
        if (data.settings.fallback) {
          setFallback(data.settings.fallback);
          setUseFallback(true);
        } else {
          setFallback({ provider: "nvidia", model: data.available.nvidia[0] });
          setUseFallback(false);
        }
      })
      .catch(() => toast.error("Failed to load model settings."));
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      await api.put("/settings/models", { primary, fallback: useFallback ? fallback : null });
      toast.success("Model settings saved. NOVA will use them for all chats and tasks.");
    } catch {
      toast.error("Failed to save settings.");
    } finally {
      setSaving(false);
    }
  };

  if (!available || !primary) {
    return (
      <div className="flex-1 flex items-center justify-center" data-testid="settings-loading">
        <Loader2 className="animate-spin text-white/40" size={22} />
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-8" data-testid="settings-panel">
      <h2 className="font-heading text-xl font-medium mb-2">Model Settings</h2>
      <p className="text-sm text-white/50 mb-4 max-w-2xl">
        Pick the model NOVA uses for chats, research tasks and automations. If the primary model fails
        or is rate-limited, NOVA automatically retries with the fallback.
      </p>

      <div className="flex gap-4 mb-6 font-mono-tech text-[11px]">
        <span className={configured.openrouter ? "text-emerald-400" : "text-white/35"} data-testid="openrouter-status">
          ● OPENROUTER {configured.openrouter ? "CONFIGURED" : "NOT CONFIGURED"}
        </span>
        <span className={configured.nvidia ? "text-emerald-400" : "text-white/35"} data-testid="nvidia-status">
          ● NVIDIA {configured.nvidia ? "CONFIGURED" : "NOT CONFIGURED"}
        </span>
      </div>

      <div className="grid sm:grid-cols-2 gap-4 max-w-3xl">
        <ModelPicker label="PRIMARY MODEL" value={primary} onChange={setPrimary} available={available} testPrefix="primary" />
        <div className="space-y-3">
          <label className="flex items-center gap-2 text-sm text-white/60 cursor-pointer">
            <input
              type="checkbox"
              checked={useFallback}
              onChange={(e) => setUseFallback(e.target.checked)}
              data-testid="fallback-enabled-checkbox"
              className="accent-white"
            />
            Enable fallback model
          </label>
          {useFallback && (
            <ModelPicker label="FALLBACK MODEL" value={fallback} onChange={setFallback} available={available} testPrefix="fallback" />
          )}
        </div>
      </div>

      <button
        onClick={save}
        disabled={saving}
        data-testid="settings-save-button"
        className="mt-6 inline-flex items-center justify-center gap-2 bg-white text-black text-sm font-medium px-6 py-3 rounded-sm hover:bg-white/85 disabled:opacity-50 transition-colors"
      >
        {saving ? <Loader2 size={14} className="animate-spin" /> : <><Check size={14} /> Save Settings</>}
      </button>
    </div>
  );
};
