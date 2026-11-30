import React, { useState, useEffect } from "react";
import { 
  Bell, 
  FileText, 
  Calendar, 
  ExternalLink, 
  Search, 
  RefreshCw, 
  Building, 
  Clock, 
  CheckCircle,
  FileCheck
} from "lucide-react";

interface Props {
  isDark: boolean;
  onSelectStock: (symbol: string) => void;
}

export default function AnnouncementsPage({ isDark, onSelectStock }: Props) {
  const [activeTab, setActiveTab] = useState<"announcements" | "meetings">("announcements");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [meetings, setMeetings] = useState<any[]>([]);
  const [totalCount, setTotalCount] = useState(0);

  useEffect(() => {
    setLoading(true);
    if (activeTab === "announcements") {
      fetch(`/api/stocks/nse-announcement?q=${encodeURIComponent(query)}&page=${page}&page_size=25`)
        .then((r) => r.json())
        .then((res) => {
          setAnnouncements(res.results || []);
          setTotalCount(res.count || 0);
        })
        .catch(console.error)
        .finally(() => setLoading(false));
    } else {
      fetch(`/api/stocks/company-meeting?q=${encodeURIComponent(query)}&page=${page}&page_size=25`)
        .then((r) => r.json())
        .then((res) => {
          setMeetings(res.results || []);
          setTotalCount(res.count || 0);
        })
        .catch(console.error)
        .finally(() => setLoading(false));
    }
  }, [activeTab, query, page]);

  const cardBg = isDark ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200 shadow-sm";

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className={`text-xl font-bold flex items-center gap-2 ${isDark ? "text-white" : "text-slate-900"}`}>
            <Bell className="w-5 h-5 text-amber-400" />
            <span>Corporate Disclosures &amp; Filings (NSE Official)</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Real-time material corporate announcements, financial statements, and board meeting schedules directly linked to exchange archives
          </p>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-800/80 border border-slate-700">
          <button
            onClick={() => { setActiveTab("announcements"); setPage(1); }}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
              activeTab === "announcements" ? "bg-blue-600 text-white shadow-sm" : "text-slate-400 hover:text-white"
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Corporate Announcements</span>
          </button>
          <button
            onClick={() => { setActiveTab("meetings"); setPage(1); }}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
              activeTab === "meetings" ? "bg-purple-600 text-white shadow-sm" : "text-slate-400 hover:text-white"
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>Board Meetings</span>
          </button>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 ${cardBg}`}>
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search by Symbol, Company or Subject..."
            value={query}
            onChange={(e) => { setQuery(e.target.value); setPage(1); }}
            className={`w-full pl-9 pr-3 py-1.5 rounded-xl text-xs border outline-none font-mono ${
              isDark ? "bg-slate-950 border-slate-800 text-white placeholder-slate-500 focus:border-blue-500" : "bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400 focus:border-blue-500"
            }`}
          />
        </div>
        <div className="text-xs text-slate-400 font-mono">
          Showing {totalCount} records
        </div>
      </div>

      {/* Main Table Content */}
      <div className={`rounded-2xl border overflow-hidden ${cardBg}`}>
        {activeTab === "announcements" ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className={`text-[11px] font-bold uppercase tracking-wider border-b ${
                isDark ? "bg-slate-950/80 border-slate-800 text-slate-400" : "bg-slate-50 border-slate-200 text-slate-500"
              }`}>
                <tr>
                  <th className="py-3 px-4">Symbol / Company</th>
                  <th className="py-3 px-4">Subject &amp; Details</th>
                  <th className="py-3 px-4 text-center">Broadcast Time</th>
                  <th className="py-3 px-4 text-center">Attachment</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${isDark ? "divide-slate-800/60" : "divide-slate-100"}`}>
                {loading ? (
                  <tr>
                    <td colSpan={4} className="py-12 text-center text-slate-400 font-mono">
                      <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-amber-500" />
                      Loading corporate announcements from NSE...
                    </td>
                  </tr>
                ) : announcements.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-12 text-center text-slate-400 font-mono">
                      No corporate announcements found matching the filter.
                    </td>
                  </tr>
                ) : (
                  announcements.map((a, i) => (
                    <tr key={`${a.symbol}_${i}`} className={isDark ? "hover:bg-slate-800/40" : "hover:bg-slate-50"}>
                      <td className="py-3 px-4 align-top w-56">
                        <button
                          onClick={() => onSelectStock(a.symbol)}
                          className="font-bold font-mono text-blue-400 hover:underline flex items-center gap-1"
                        >
                          {a.symbol}
                        </button>
                        <div className="text-[11px] text-slate-400 mt-0.5 line-clamp-1">{a.company_name}</div>
                      </td>
                      <td className="py-3 px-4 align-top">
                        <div className="font-semibold text-slate-200 leading-snug">{a.subject}</div>
                        {a.details && a.details !== a.subject && (
                          <div className="text-[11px] text-slate-400 mt-1 line-clamp-2">{a.details}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center align-top font-mono text-[11px] text-slate-400 whitespace-nowrap">
                        {a.broadcast_datetime}
                      </td>
                      <td className="py-3 px-4 text-center align-top whitespace-nowrap">
                        {a.attachment_url ? (
                          <a
                            href={a.attachment_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold font-mono bg-blue-500/10 text-blue-400 hover:bg-blue-500/20 border border-blue-500/30 transition-all"
                          >
                            <FileCheck className="w-3.5 h-3.5" />
                            <span>PDF ({a.attachment_size || "Doc"})</span>
                            <ExternalLink className="w-3 h-3 ml-0.5" />
                          </a>
                        ) : (
                          <span className="text-slate-500 text-[11px]">—</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className={`text-[11px] font-bold uppercase tracking-wider border-b ${
                isDark ? "bg-slate-950/80 border-slate-800 text-slate-400" : "bg-slate-50 border-slate-200 text-slate-500"
              }`}>
                <tr>
                  <th className="py-3 px-4">Symbol / Company</th>
                  <th className="py-3 px-4 text-center">Meeting Date</th>
                  <th className="py-3 px-4">Purpose</th>
                  <th className="py-3 px-4">Details / Agenda</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${isDark ? "divide-slate-800/60" : "divide-slate-100"}`}>
                {loading ? (
                  <tr>
                    <td colSpan={4} className="py-12 text-center text-slate-400 font-mono">
                      <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-purple-500" />
                      Loading board meetings schedule...
                    </td>
                  </tr>
                ) : meetings.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-12 text-center text-slate-400 font-mono">
                      No board meetings found matching the query.
                    </td>
                  </tr>
                ) : (
                  meetings.map((m, i) => (
                    <tr key={`${m.symbol}_${i}`} className={isDark ? "hover:bg-slate-800/40" : "hover:bg-slate-50"}>
                      <td className="py-3 px-4 align-top w-56">
                        <button
                          onClick={() => onSelectStock(m.symbol)}
                          className="font-bold font-mono text-purple-400 hover:underline flex items-center gap-1"
                        >
                          {m.symbol}
                        </button>
                        <div className="text-[11px] text-slate-400 mt-0.5 line-clamp-1">{m.company_name}</div>
                      </td>
                      <td className="py-3 px-4 text-center align-top font-mono text-xs font-bold text-amber-400 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded-lg bg-amber-500/10 border border-amber-500/20">
                          {m.meeting_date}
                        </span>
                      </td>
                      <td className="py-3 px-4 align-top font-bold text-slate-200">
                        {m.purpose}
                      </td>
                      <td className="py-3 px-4 align-top text-slate-400 text-[11px] leading-relaxed">
                        {m.description || m.purpose}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
