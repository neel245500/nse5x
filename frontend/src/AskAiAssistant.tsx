import React, { useState, useRef, useEffect } from "react";
import { Sparkles, Mic, MicOff, Send, X, Bot, User, Volume2, Globe } from "lucide-react";

interface Props {
  isDark: boolean;
  onNavigate?: (view: any) => void;
}

interface Message {
  role: "user" | "assistant";
  text: string;
  time: string;
}

export default function AskAiAssistant({ isDark, onNavigate }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [language, setLanguage] = useState<"en" | "hi" | "gu" | "hinglish">("en");
  const [isRecording, setIsRecording] = useState(false);
  const [messages, setMessages] = useState<Message[]>([
    {
      role: "assistant",
      text: "Namaste! I am your StockApp Market AI Assistant. Ask me anything about volume surges, top gainers, block deals, or F&O buildups.",
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    }
  ]);
  const [loading, setLoading] = useState(false);
  const recognitionRef = useRef<any>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isOpen]);

  // Setup Web Speech API for voice dictation
  useEffect(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRecognition) {
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = false;
      
      if (language === "hi") recognition.lang = "hi-IN";
      else if (language === "gu") recognition.lang = "gu-IN";
      else recognition.lang = "en-IN";

      recognition.onresult = (event: any) => {
        const transcript = event.results[0][0].transcript;
        setQuery(transcript);
        setIsRecording(false);
      };

      recognition.onerror = () => setIsRecording(false);
      recognition.onend = () => setIsRecording(false);

      recognitionRef.current = recognition;
    }
  }, [language]);

  const toggleRecording = () => {
    if (!recognitionRef.current) {
      alert("Speech recognition is not supported in this browser. Please use keyboard input.");
      return;
    }
    if (isRecording) {
      recognitionRef.current.stop();
      setIsRecording(false);
    } else {
      try {
        recognitionRef.current.start();
        setIsRecording(true);
      } catch (err) {
        setIsRecording(false);
      }
    }
  };

  const handleSend = async (userQuery?: string) => {
    const textToSend = (userQuery || query).trim();
    if (!textToSend || loading) return;

    const userMsg: Message = {
      role: "user",
      text: textToSend,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setQuery("");
    setLoading(true);

    try {
      const res = await fetch("/api/askai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: textToSend, language }),
      });
      const data = await res.json();

      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: data.reply || "Could not retrieve market insights at this moment.",
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } catch (e) {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: "Market AI server connection error. Please verify backend service.",
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const quickPills = [
    "Find high volume breakouts",
    "Show top F&O gainers",
    "Block deals above 10 Cr",
    "Compare 11 AM vs Yesterday",
  ];

  return (
    <>
      {/* Floating Action Button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="fixed bottom-6 right-6 z-50 flex items-center gap-2 px-4 py-3 rounded-full shadow-2xl bg-gradient-to-r from-blue-600 via-indigo-600 to-sky-600 text-white font-bold text-sm hover:scale-105 active:scale-95 transition-all duration-200 border border-blue-400/30 group"
        aria-label="Open Ask AI Assistant"
      >
        <Sparkles className="w-5 h-5 text-amber-300 animate-spin group-hover:rotate-45 transition-transform" />
        <span>Ask AI</span>
        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
      </button>

      {/* Modal Dialog */}
      {isOpen && (
        <div className={`fixed bottom-20 right-6 z-50 w-[92vw] sm:w-[420px] max-h-[600px] flex flex-col rounded-2xl shadow-2xl border overflow-hidden transition-all ${
          isDark ? "bg-slate-900 border-slate-800 text-slate-100 shadow-black/80" : "bg-white border-slate-200 text-slate-800 shadow-slate-300/80"
        }`}>
          {/* Header */}
          <div className={`px-4 py-3 border-b flex items-center justify-between ${
            isDark ? "bg-slate-950 border-slate-800" : "bg-slate-50 border-slate-200"
          }`}>
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-blue-600/20 text-blue-500 flex items-center justify-center font-bold">
                ✦
              </div>
              <div>
                <h3 className="font-bold text-sm leading-tight flex items-center gap-1.5">
                  <span>StockApp Assistant</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-400 font-mono">gemini-1.5-flash</span>
                </h3>
                <p className="text-[11px] text-slate-400">NSE Market Real-time Intelligence</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {/* Language Switcher */}
              <div className="relative flex items-center gap-1 text-[11px] font-semibold">
                <Globe className="w-3.5 h-3.5 text-slate-400" />
                <select
                  value={language}
                  onChange={(e: any) => setLanguage(e.target.value)}
                  className={`bg-transparent text-xs font-semibold focus:outline-none cursor-pointer ${
                    isDark ? "text-slate-300" : "text-slate-700"
                  }`}
                >
                  <option value="en" className="text-black">EN</option>
                  <option value="hi" className="text-black">हिन्दी</option>
                  <option value="gu" className="text-black">ગુજરાતી</option>
                  <option value="hinglish" className="text-black">Hinglish</option>
                </select>
              </div>

              <button
                onClick={() => setIsOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800/60"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Quick Action Pills */}
          <div className={`px-3 py-2 border-b flex items-center gap-1.5 overflow-x-auto no-scrollbar text-[11px] ${
            isDark ? "bg-slate-900/60 border-slate-800" : "bg-slate-100/70 border-slate-200"
          }`}>
            {quickPills.map((pill) => (
              <button
                key={pill}
                onClick={() => handleSend(pill)}
                className={`whitespace-nowrap px-2.5 py-1 rounded-full border transition-all text-xs font-medium ${
                  isDark 
                    ? "bg-slate-800/60 border-slate-700/60 text-slate-300 hover:bg-slate-700 hover:text-white" 
                    : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-blue-600"
                }`}
              >
                {pill}
              </button>
            ))}
          </div>

          {/* Chat Messages */}
          <div className="flex-1 p-4 overflow-y-auto space-y-3 min-h-[250px] max-h-[360px] text-xs">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`flex gap-2.5 ${m.role === "user" ? "justify-end" : "justify-start"}`}
              >
                {m.role === "assistant" && (
                  <div className="w-6 h-6 rounded-full bg-blue-600/20 text-blue-400 flex items-center justify-center shrink-0 text-xs font-bold">
                    ✦
                  </div>
                )}
                <div
                  className={`p-3 rounded-2xl max-w-[85%] leading-relaxed ${
                    m.role === "user"
                      ? "bg-blue-600 text-white rounded-br-none"
                      : isDark
                      ? "bg-slate-800/80 text-slate-200 border border-slate-700/50 rounded-bl-none"
                      : "bg-slate-100 text-slate-800 rounded-bl-none"
                  }`}
                >
                  <div className="whitespace-pre-wrap">{m.text}</div>
                  <div className={`text-[9px] mt-1 text-right ${
                    m.role === "user" ? "text-blue-200" : "text-slate-400"
                  }`}>
                    {m.time}
                  </div>
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex items-center gap-2 text-slate-400 text-xs">
                <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
                <span>Thinking with market context...</span>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Query Input */}
          <div className={`p-3 border-t flex items-center gap-2 ${
            isDark ? "bg-slate-950 border-slate-800" : "bg-white border-slate-200"
          }`}>
            <button
              onClick={toggleRecording}
              className={`p-2 rounded-xl border transition-all ${
                isRecording 
                  ? "bg-red-500/20 text-red-400 border-red-500/40 animate-pulse" 
                  : isDark ? "bg-slate-800 text-slate-400 border-slate-700 hover:text-white" : "bg-slate-100 text-slate-600 border-slate-200"
              }`}
              title={isRecording ? "Listening..." : "Voice input (Hindi/Gujarati/English)"}
            >
              {isRecording ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>

            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSend()}
              placeholder={isRecording ? "Listening..." : "Ask in Hindi, Gujarati or English..."}
              className={`flex-1 px-3 py-2 rounded-xl text-xs border focus:outline-none focus:ring-1 focus:ring-blue-500 ${
                isDark ? "bg-slate-900 border-slate-800 text-white placeholder-slate-500" : "bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400"
              }`}
            />

            <button
              onClick={() => handleSend()}
              disabled={!query.trim() || loading}
              className="p-2 rounded-xl bg-blue-600 text-white hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
