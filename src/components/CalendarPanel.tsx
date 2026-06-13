import { useState, useEffect, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import { FeatureHelpModal } from "./FeatureHelpModal";

interface EventDateTime {
  date?: string;
  dateTime?: string;
  timeZone?: string;
}

interface CalendarEvent {
  id: string;
  summary?: string;
  description?: string;
  start?: EventDateTime;
  end?: EventDateTime;
  hangoutLink?: string;
}

export function CalendarPanel() {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null);
  
  const [viewMode, setViewMode] = useState<"agenda" | "month">("agenda");
  const [currentDate, setCurrentDate] = useState(new Date());
  const [helpOpen, setHelpOpen] = useState(false);

  const fetchEvents = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      let timeMinStr;
      let maxRes;
      if (viewMode === "agenda") {
        timeMinStr = new Date().toISOString();
        maxRes = 20;
      } else {
        // Month view: fetch from start of current month
        const firstDay = new Date(currentDate.getFullYear(), currentDate.getMonth(), 1);
        timeMinStr = firstDay.toISOString();
        maxRes = 150; // Fetch enough for the month grid
      }

      const result = await invoke<CalendarEvent[]>("get_calendar_events", {
        timeMin: timeMinStr,
        maxResults: maxRes
      });
      setEvents(result);
    } catch (err: any) {
      console.error(err);
      setError(err.toString());
    } finally {
      setIsLoading(false);
    }
  }, [viewMode, currentDate]);

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  const formatTime = (isoString?: string) => {
    if (!isoString) return "";
    if (!isoString.includes("T")) return "All Day"; // Just a date string
    const date = new Date(isoString);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const formatDate = (isoString?: string) => {
    if (!isoString) return "";
    const date = new Date(isoString);
    return date.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  };

  const renderMonthGrid = () => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    
    const firstDayOfMonth = new Date(year, month, 1);
    const lastDayOfMonth = new Date(year, month + 1, 0);
    
    const daysInMonth = lastDayOfMonth.getDate();
    const startingDayOfWeek = firstDayOfMonth.getDay(); // 0 (Sun) to 6 (Sat)
    
    const calendarCells = [];
    
    // Empty cells before the 1st
    for (let i = 0; i < startingDayOfWeek; i++) {
      calendarCells.push(<div key={`empty-start-${i}`} className="p-2 border border-charcoal/5 dark:border-cream/5 opacity-30 bg-charcoal/5 dark:bg-cream/5" />);
    }
    
    // Actual days
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      
      // Filter events for this day
      const dayEvents = events.filter(evt => {
        const evtStart = evt.start?.dateTime || evt.start?.date;
        if (!evtStart) return false;
        return evtStart.startsWith(dateStr);
      });
      
      const isToday = dateStr === new Date().toISOString().split('T')[0];
      
      calendarCells.push(
        <div key={`day-${d}`} className={`min-h-[100px] sm:min-h-[120px] p-2 border border-charcoal/10 dark:border-cream/10 bg-cream-dark dark:bg-charcoal-mid flex flex-col gap-1 transition-colors hover:bg-cream dark:hover:bg-charcoal-deep ${isToday ? 'ring-2 ring-accent ring-inset' : ''}`}>
          <span className={`font-mono text-[10px] text-right block ${isToday ? 'text-accent font-bold' : 'text-charcoal/40 dark:text-cream/40'}`}>
            {d}
          </span>
          <div className="flex-1 flex flex-col gap-1 overflow-y-auto custom-scrollbar">
            {dayEvents.map((evt, i) => (
               <button 
                 key={evt.id || i} 
                 onClick={() => setSelectedEvent(evt)}
                 className="text-[9px] font-mono leading-tight truncate bg-accent/10 text-accent p-1.5 border border-accent/20 cursor-pointer transition-transform hover:scale-[1.02] text-left w-full" 
                 title={evt.summary}
               >
                  <span className="opacity-70 mr-1">{formatTime(evt.start?.dateTime)}</span> 
                  <span className="font-bold">{evt.summary}</span>
               </button>
            ))}
          </div>
        </div>
      );
    }
    
    // Empty cells after the end
    const totalCellsRendered = calendarCells.length;
    const remainingCells = 42 - totalCellsRendered; // Always 6 rows for consistency
    for (let i = 0; i < remainingCells; i++) {
      calendarCells.push(<div key={`empty-end-${i}`} className="p-2 border border-charcoal/5 dark:border-cream/5 opacity-30 bg-charcoal/5 dark:bg-cream/5" />);
    }
  
    const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  
    return (
      <div className="flex flex-col mt-4 animate-[fade-in_0.3s_ease-out]">
        {/* Month Navigation */}
        <div className="flex items-center justify-between mb-8 border border-charcoal/10 dark:border-cream/10 bg-cream-dark dark:bg-charcoal-mid p-2">
           <button 
             onClick={() => setCurrentDate(new Date(year, month - 1, 1))} 
             className="px-4 py-2 font-mono text-xs tracking-widest uppercase hover:bg-charcoal hover:text-cream dark:hover:bg-cream dark:hover:text-charcoal transition-colors"
           >
             &larr; Prev
           </button>
           <h2 className="font-serif text-2xl font-bold tracking-wider">
             {currentDate.toLocaleDateString([], { month: 'long', year: 'numeric' })}
           </h2>
           <button 
             onClick={() => setCurrentDate(new Date(year, month + 1, 1))} 
             className="px-4 py-2 font-mono text-xs tracking-widest uppercase hover:bg-charcoal hover:text-cream dark:hover:bg-cream dark:hover:text-charcoal transition-colors"
           >
             Next &rarr;
           </button>
        </div>
  
        {/* Grid Container */}
        <div className="grid grid-cols-7 mb-2">
          {weekdays.map(wd => (
            <div key={wd} className="text-center font-mono text-[10px] tracking-widest uppercase text-charcoal/40 dark:text-cream/40 pb-2">
              {wd}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-px bg-charcoal/10 dark:bg-cream/10 border border-charcoal/10 dark:border-cream/10 shadow-xl">
          {calendarCells}
        </div>
      </div>
    );
  };

  const renderAgenda = () => (
    <div className="space-y-6 relative animate-[fade-in_0.3s_ease-out]">
      {/* Vertical timeline rule */}
      <div className="absolute left-[88px] top-0 bottom-0 w-px bg-charcoal/10 dark:bg-cream/10 hidden sm:block"></div>

      {events.map((evt, idx) => {
        const startDt = evt.start?.dateTime || evt.start?.date;
        const endDt = evt.end?.dateTime || evt.end?.date;
        
        return (
          <div key={evt.id || idx} className="flex flex-col sm:flex-row gap-6 sm:gap-12 relative group">
            
            {/* Timeline Dot */}
            <div className="hidden sm:block absolute left-[85px] top-4 w-1.5 h-1.5 rounded-full bg-accent z-10 group-hover:scale-150 transition-transform"></div>

            {/* Left: Date/Time */}
            <div className="sm:w-20 pt-2 shrink-0 text-left">
              <div className="font-mono text-xs font-bold text-charcoal dark:text-cream mb-1">
                {formatTime(startDt)}
              </div>
              <div className="font-mono text-[10px] tracking-wider text-charcoal/40 dark:text-cream/40 uppercase">
                {formatDate(startDt)}
              </div>
            </div>

            {/* Right: Card */}
            <div 
              onClick={() => setSelectedEvent(evt)}
              className="flex-1 border border-charcoal/10 dark:border-cream/10 bg-cream-dark dark:bg-charcoal-mid p-6 hover:shadow-lg transition-shadow cursor-pointer hover:border-accent/50 group/card"
            >
              <h3 className="font-serif text-xl font-bold mb-4 group-hover/card:text-accent transition-colors truncate">
                {evt.summary || "Untitled Event"}
              </h3>
              
              {/* Actions Row */}
              <div className="flex items-center gap-4 pt-4 border-t border-charcoal/5 dark:border-cream/5">
                <span className="font-mono text-[10px] tracking-wider text-charcoal/40 dark:text-cream/40 uppercase">
                  {formatTime(startDt)} — {formatTime(endDt)}
                </span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="flex-1 flex flex-col h-screen overflow-y-auto bg-cream dark:bg-charcoal-deep text-charcoal dark:text-cream custom-scrollbar">
      {/* Header */}
      <header className="px-8 sm:px-12 py-10 border-b border-charcoal/10 dark:border-cream/10 sticky top-0 bg-cream/90 dark:bg-charcoal-deep/90 backdrop-blur-md z-20 flex flex-col sm:flex-row justify-between items-start sm:items-end gap-6">
        <div>
          <h1 className="font-serif text-4xl font-bold tracking-tight mb-2 flex items-center gap-3">
            Calendar
            <button onClick={() => setHelpOpen(true)} className="w-6 h-6 flex items-center justify-center rounded-full border border-charcoal/20 dark:border-cream/20 hover:text-accent hover:border-accent transition-colors font-mono text-xs cursor-pointer" title="Calendar Guide">?</button>
          </h1>
          <p className="font-mono text-xs tracking-[0.2em] uppercase text-charcoal/50 dark:text-cream/50">
            Schedule & Events
          </p>
        </div>
        
        <div className="flex items-center gap-4">
          <div className="flex border border-charcoal/20 dark:border-cream/20">
            <button
              onClick={() => setViewMode("agenda")}
              className={`font-mono text-[10px] tracking-widest uppercase px-4 py-2 transition-colors ${viewMode === "agenda" ? "bg-charcoal text-cream dark:bg-cream dark:text-charcoal font-bold" : "hover:bg-charcoal/5 dark:hover:bg-cream/5"}`}
            >
              Agenda
            </button>
            <button
              onClick={() => setViewMode("month")}
              className={`font-mono text-[10px] tracking-widest uppercase px-4 py-2 transition-colors border-l border-charcoal/20 dark:border-cream/20 ${viewMode === "month" ? "bg-charcoal text-cream dark:bg-cream dark:text-charcoal font-bold" : "hover:bg-charcoal/5 dark:hover:bg-cream/5"}`}
            >
              Month
            </button>
          </div>

          <button
            onClick={fetchEvents}
            className="font-mono text-[10px] px-4 py-2 border border-charcoal/20 dark:border-cream/20 hover:bg-charcoal hover:text-cream dark:hover:bg-cream dark:hover:text-charcoal transition-colors uppercase tracking-widest"
          >
            {isLoading ? "Syncing..." : "Refresh"}
          </button>
        </div>
      </header>

      {/* Content */}
      <main className="flex-1 px-8 sm:px-12 py-8 max-w-6xl mx-auto w-full">
        {error && (
          <div className="p-4 border border-red-500/30 bg-red-500/5 font-mono text-xs text-red-500 mb-8">
            <strong>Error syncing calendar:</strong> {error}
            <br /><br />
            Make sure your Google account is connected in the Integrations tab.
          </div>
        )}

        {!isLoading && !error && events.length === 0 && viewMode === "agenda" && (
          <div className="text-center py-20">
            <span className="font-serif text-2xl text-charcoal/40 dark:text-cream/40 italic">
              No upcoming events scheduled.
            </span>
          </div>
        )}

        {viewMode === "agenda" ? renderAgenda() : renderMonthGrid()}
      </main>

      {/* Event Details Dialog */}
      {selectedEvent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-charcoal/50 dark:bg-black/50 backdrop-blur-sm animate-[fade-in_0.2s_ease-out]">
          <div className="bg-cream dark:bg-charcoal-mid border border-charcoal/20 dark:border-cream/20 shadow-2xl w-full max-w-2xl flex flex-col max-h-[90vh]">
            <div className="p-6 border-b border-charcoal/10 dark:border-cream/10 flex justify-between items-start gap-4">
              <h2 className="font-serif text-2xl font-bold text-charcoal dark:text-cream">
                {selectedEvent.summary || "Untitled Event"}
              </h2>
              <button 
                onClick={() => setSelectedEvent(null)}
                className="text-charcoal/50 hover:text-charcoal dark:text-cream/50 dark:hover:text-cream text-2xl font-mono leading-none"
              >
                &times;
              </button>
            </div>
            
            <div className="p-6 overflow-y-auto custom-scrollbar flex-1 space-y-6">
              <div className="flex items-center gap-4 font-mono text-xs text-charcoal/60 dark:text-cream/60 tracking-wider uppercase border border-charcoal/10 dark:border-cream/10 p-4 bg-charcoal/5 dark:bg-cream/5">
                <div>
                  <div className="font-bold text-charcoal dark:text-cream mb-1">Start</div>
                  <div>{formatDate(selectedEvent.start?.dateTime || selectedEvent.start?.date)} at {formatTime(selectedEvent.start?.dateTime || selectedEvent.start?.date)}</div>
                </div>
                <div className="text-charcoal/20 dark:text-cream/20 text-2xl">&rarr;</div>
                <div>
                  <div className="font-bold text-charcoal dark:text-cream mb-1">End</div>
                  <div>{formatDate(selectedEvent.end?.dateTime || selectedEvent.end?.date)} at {formatTime(selectedEvent.end?.dateTime || selectedEvent.end?.date)}</div>
                </div>
              </div>

              {selectedEvent.description ? (
                <div>
                  <h4 className="font-mono text-[10px] tracking-widest uppercase text-charcoal/40 dark:text-cream/40 mb-3">Description</h4>
                  <div className="prose prose-sm dark:prose-invert font-serif text-charcoal/80 dark:text-cream/80 whitespace-pre-wrap">
                    {selectedEvent.description}
                  </div>
                </div>
              ) : (
                <p className="font-mono text-xs text-charcoal/40 dark:text-cream/40 italic">No description provided.</p>
              )}
            </div>

            <div className="p-6 border-t border-charcoal/10 dark:border-cream/10 flex justify-between items-center bg-cream-dark dark:bg-charcoal-deep">
              {selectedEvent.hangoutLink ? (
                <a
                  href={selectedEvent.hangoutLink}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-2 font-mono text-xs tracking-widest uppercase bg-accent text-cream dark:text-charcoal px-6 py-3 hover:bg-accent/80 transition-colors"
                >
                  <span className="text-xs font-mono tracking-widest">[MEET]</span> Join Google Meet
                </a>
              ) : <div />}
              <button 
                onClick={() => setSelectedEvent(null)}
                className="font-mono text-xs tracking-widest uppercase px-6 py-3 border border-charcoal/20 dark:border-cream/20 hover:bg-charcoal hover:text-cream dark:hover:bg-cream dark:hover:text-charcoal transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
