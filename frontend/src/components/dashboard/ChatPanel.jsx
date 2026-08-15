import { useState, useRef, useEffect, useCallback } from "react";
import { Send, Plus, Loader2, Mic, Volume2, VolumeX } from "lucide-react";
import api from "@/lib/api";

const BACKEND = process.env.REACT_APP_BACKEND_URL;
const SpeechRecognitionImpl = window.SpeechRecognition || window.webkitSpeechRecognition;

export const ChatPanel = () => {
  const [sessions, setSessions] = useState([]);
  const [sessionId, setSessionId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [speakEnabled, setSpeakEnabled] = useState(false);
  const bottomRef = useRef(null);
  const recognitionRef = useRef(null);
  const speakRef = useRef(false);
  speakRef.current = speakEnabled;

  const loadSessions = useCallback(async () => {
    try {
      const { data } = await api.get("/chat/sessions");
      setSessions(data);
    } catch (e) {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadSessions();
    return () => window.speechSynthesis?.cancel();
  }, [loadSessions]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const speak = (text) => {
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.rate = 1.05;
      window.speechSynthesis.speak(utter);
    } catch (e) {
      // ignore
    }
  };

  const toggleMic = () => {
    if (!SpeechRecognitionImpl) return;
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const rec = new SpeechRecognitionImpl();
    rec.lang = "en-US";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (event) => {
      const transcript = event.results[0][0].transcript;
      setListening(false);
      if (transcript) sendMessage(transcript);
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const openSession = async (sid) => {
    setSessionId(sid);
    try {
      const { data } = await api.get(`/chat/sessions/${sid}/messages`);
      setMessages(data.map((m) => ({ role: m.role, content: m.content })));
    } catch (e) {
      // ignore
    }
  };

  const newChat = () => {
    setSessionId(null);
    setMessages([]);
  };

  const appendToLast = (updater) =>
    setMessages((old) => {
      const copy = [...old];
      copy[copy.length - 1] = updater(copy[copy.length - 1]);
      return copy;
    });

  const send = async (e) => {
    e.preventDefault();
    sendMessage(input.trim());
  };

  const sendMessage = async (text) => {
    if (!text || busy) return;
    setInput("");
    setBusy(true);
    setMessages((old) => [...old, { role: "user", content: text }, { role: "assistant", content: "" }]);

    try {
      const res = await fetch(`${BACKEND}/api/chat/stream`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: sessionId, message: text }),
      });
      if (!res.ok || !res.body) throw new Error("Request failed");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let fullReply = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const blocks = buffer.split("\n\n");
        buffer = blocks.pop() ?? "";
        for (const block of blocks) {
          const lines = block.split("\n");
          const eventLine = lines.find((l) => l.startsWith("event: "));
          const dataLine = lines.find((l) => l.startsWith("data: "));
          if (!dataLine) continue;
          let payload;
          try {
            payload = JSON.parse(dataLine.slice(6));
          } catch {
            continue;
          }
          const eventName = eventLine ? eventLine.slice(7).trim() : "message";
          if (eventName === "error") {
            appendToLast(() => ({ role: "assistant", content: `Error: ${payload.message}`, error: true }));
          } else if (eventName === "done") {
            setSessionId(payload.session_id);
          } else if (payload.text) {
            fullReply += payload.text;
            appendToLast((last) => ({ role: "assistant", content: last.content + payload.text }));
          }
        }
      }
      if (speakRef.current && fullReply) speak(fullReply);
      loadSessions();
    } catch {
      appendToLast(() => ({ role: "assistant", content: "Error: connection failed. Please try again.", error: true }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-1 overflow-hidden" data-testid="chat-panel">
      <aside className="hidden md:flex w-56 border-r border-white/10 flex-col shrink-0">
        <button
          onClick={newChat}
          data-testid="new-chat-button"
          className="flex items-center gap-2 mx-3 mt-3 mb-2 px-3 py-2 border border-white/15 rounded-sm text-sm text-white/70 hover:text-white hover:border-white/30 transition-colors"
        >
          <Plus size={14} /> New chat
        </button>
        <div className="flex-1 overflow-y-auto px-3 pb-3 space-y-1">
          {sessions.map((s) => (
            <button
              key={s.session_id}
              onClick={() => openSession(s.session_id)}
              data-testid="chat-session-item"
              className={`w-full text-left px-3 py-2 rounded-sm text-xs truncate transition-colors ${
                s.session_id === sessionId ? "bg-white/10 text-white" : "text-white/50 hover:text-white hover:bg-white/5"
              }`}
            >
              {s.title}
            </button>
          ))}
        </div>
      </aside>

      <div className="flex-1 flex flex-col overflow-hidden">
        <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6 space-y-5" data-testid="chat-messages">
          {messages.length === 0 && (
            <div className="h-full flex flex-col items-center justify-center gap-4" data-testid="chat-empty-state">
              <div className="nova-orb" style={{ width: 120, height: 120 }} />
              <p className="font-mono-tech text-xs tracking-[0.2em] text-white/40">
                {listening ? "LISTENING..." : "ASK NOVA ANYTHING"}
              </p>
            </div>
          )}
          {messages.map((m, i) => (
            <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
              <div
                data-testid={`chat-message-${m.role}`}
                className={`max-w-[85%] sm:max-w-[70%] px-4 py-3 rounded-sm text-sm leading-relaxed whitespace-pre-wrap ${
                  m.role === "user"
                    ? "bg-white text-black"
                    : m.error
                    ? "border border-red-400/30 text-red-300 bg-[#0A0A0A]"
                    : "border border-white/10 bg-[#111111] text-white/85"
                }`}
              >
                {m.content || (busy && i === messages.length - 1 ? <Loader2 size={14} className="animate-spin" /> : "")}
              </div>
            </div>
          ))}
          <div ref={bottomRef} />
        </div>

        <form onSubmit={send} className="border-t border-white/10 p-3 sm:p-4 flex gap-2 sm:gap-3 shrink-0" data-testid="chat-form">
          <button
            type="button"
            onClick={toggleMic}
            disabled={!SpeechRecognitionImpl || busy}
            title={SpeechRecognitionImpl ? "Push to talk" : "Voice input is not supported in this browser"}
            data-testid="chat-mic-button"
            className={`inline-flex items-center justify-center px-4 border rounded-sm transition-colors disabled:opacity-30 ${
              listening ? "border-red-400 text-red-400 status-dot" : "border-white/15 text-white/60 hover:text-white hover:border-white/30"
            }`}
          >
            <Mic size={16} />
          </button>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={listening ? "Listening..." : "Message NOVA..."}
            data-testid="chat-input"
            className="flex-1 bg-transparent border border-white/15 rounded-sm px-4 py-3 text-sm placeholder:text-white/30 focus:outline-none focus:ring-2 focus:ring-white/60 focus:border-transparent transition-shadow"
          />
          <button
            type="button"
            onClick={() => {
              if (speakEnabled) window.speechSynthesis?.cancel();
              setSpeakEnabled(!speakEnabled);
            }}
            title={speakEnabled ? "Voice replies on" : "Voice replies off"}
            data-testid="chat-speaker-toggle"
            className={`inline-flex items-center justify-center px-4 border rounded-sm transition-colors ${
              speakEnabled ? "border-white text-white" : "border-white/15 text-white/40 hover:text-white/70"
            }`}
          >
            {speakEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
          </button>
          <button
            type="submit"
            disabled={busy || !input.trim()}
            data-testid="chat-send-button"
            className="inline-flex items-center justify-center bg-white text-black px-5 rounded-sm hover:bg-white/85 disabled:opacity-40 transition-colors"
          >
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
          </button>
        </form>
      </div>
    </div>
  );
};
