import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { MessageSquare, ListTodo, Brain, Laptop, LogOut, Clock, Settings } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { ChatPanel } from "@/components/dashboard/ChatPanel";
import { TasksPanel } from "@/components/dashboard/TasksPanel";
import { MemoryPanel } from "@/components/dashboard/MemoryPanel";
import { DevicesPanel } from "@/components/dashboard/DevicesPanel";
import { AwayPanel } from "@/components/dashboard/AwayPanel";
import { AutomationsPanel } from "@/components/dashboard/AutomationsPanel";
import { SettingsPanel } from "@/components/dashboard/SettingsPanel";

const tabs = [
  { id: "chat", label: "NOVA Chat", icon: MessageSquare },
  { id: "tasks", label: "Tasks", icon: ListTodo },
  { id: "automations", label: "Automations", icon: Clock },
  { id: "memory", label: "Memory", icon: Brain },
  { id: "devices", label: "Devices", icon: Laptop },
  { id: "settings", label: "Settings", icon: Settings },
];

export default function Dashboard() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState("chat");

  const handleLogout = async () => {
    await logout();
    navigate("/");
  };

  return (
    <div className="h-screen bg-[#050505] text-white flex flex-col" data-testid="dashboard-page">
      <header className="h-14 border-b border-white/10 flex items-center justify-between px-4 sm:px-6 shrink-0">
        <Link to="/" className="flex items-center gap-2.5" data-testid="dashboard-logo">
          <span className="w-2.5 h-2.5 rounded-full bg-white status-dot" />
          <span className="font-heading font-semibold tracking-[0.25em] text-sm">NOVA AI OS</span>
        </Link>
        <div className="flex items-center gap-4">
          <span className="font-mono-tech text-xs text-white/50 hidden sm:block" data-testid="dashboard-user-email">
            {user?.email}
          </span>
          <button
            onClick={handleLogout}
            data-testid="logout-button"
            className="flex items-center gap-2 text-sm text-white/60 hover:text-white transition-colors"
          >
            <LogOut size={15} />
            <span className="hidden sm:inline">Logout</span>
          </button>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">
        <aside className="w-14 lg:w-56 border-r border-white/10 flex flex-col py-4 shrink-0" data-testid="dashboard-sidebar">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              data-testid={`sidebar-tab-${t.id}`}
              className={`flex items-center gap-3 px-4 lg:px-5 py-3 text-sm transition-colors ${
                tab === t.id ? "text-white bg-white/5 border-r-2 border-white" : "text-white/50 hover:text-white"
              }`}
            >
              <t.icon size={17} className="shrink-0" />
              <span className="hidden lg:inline">{t.label}</span>
            </button>
          ))}
        </aside>

        <main className="flex-1 overflow-hidden flex flex-col">
          <AwayPanel />
          {tab === "chat" && <ChatPanel />}
          {tab === "tasks" && <TasksPanel />}
          {tab === "automations" && <AutomationsPanel />}
          {tab === "memory" && <MemoryPanel />}
          {tab === "devices" && <DevicesPanel />}
          {tab === "settings" && <SettingsPanel />}
        </main>
      </div>
    </div>
  );
}
