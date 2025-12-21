"use client";

import { useSession, signIn, signOut } from "next-auth/react";
import { useState } from "react";
import { format, addDays, parseISO, startOfDay, endOfDay, eachDayOfInterval, setHours, setMinutes, setSeconds, setMilliseconds } from "date-fns";
import Image from "next/image";

interface CalendarEvent {
  id: string;
  summary: string;
  start: string;
  end: string;
  color?: string;
  calendarName?: string;
  calendarId?: string;
}

interface AvailabilitySlot {
  dayOfWeek: string;
  date: string;
  startTime: string;
  endTime: string;
  start: string;
  end: string;
  isFirstSlotOfDay?: boolean;
  isLastSlotOfDay?: boolean;
}

// Calculate availability on the frontend (where timezone is always correct)
function calculateAvailability(
  startDateStr: string,
  endDateStr: string,
  events: CalendarEvent[],
  excludedEventIds: Set<string>,
  workStartHour: number,
  workEndHour: number,
  gracePeriodMinutes: number
): AvailabilitySlot[] {
  const startDate = startOfDay(parseISO(startDateStr));
  const endDate = endOfDay(parseISO(endDateStr));
  const days = eachDayOfInterval({ start: startDate, end: endDate });
  
  // Convert events to busy slots
  let busySlots = events
    .filter((event) => !excludedEventIds.has(event.id))
    .map((event) => ({
      start: new Date(event.start),
      end: new Date(event.end),
    }));
  
  // Apply grace period
  if (gracePeriodMinutes > 0) {
    busySlots = busySlots.map((slot) => ({
      start: new Date(slot.start.getTime() - gracePeriodMinutes * 60 * 1000),
      end: new Date(slot.end.getTime() + gracePeriodMinutes * 60 * 1000),
    }));
  }
  
  const availableSlots: AvailabilitySlot[] = [];
  
  days.forEach((day) => {
    // Create work hours for this day in LOCAL timezone
    let workStart = startOfDay(day);
    workStart = setHours(workStart, workStartHour);
    
    let workEnd = startOfDay(day);
    if (workEndHour === 24) {
      workEnd = endOfDay(day);
    } else {
      workEnd = setHours(workEnd, workEndHour);
    }
    
    // Get busy periods for this day
    const dayBusySlots = busySlots
      .filter((slot) => slot.start < workEnd && slot.end > workStart)
      .map((slot) => ({
        start: slot.start < workStart ? workStart : slot.start,
        end: slot.end > workEnd ? workEnd : slot.end,
      }))
      .sort((a, b) => a.start.getTime() - b.start.getTime());
    
    // Calculate free slots
    let currentTime = new Date(workStart);
    const daySlotsStartIndex = availableSlots.length;
    
    dayBusySlots.forEach((busySlot) => {
      if (currentTime < busySlot.start) {
        availableSlots.push({
          dayOfWeek: format(currentTime, "EEEE"),
          date: format(currentTime, "MMM d"),
          startTime: format(currentTime, "h:mm a"),
          endTime: format(busySlot.start, "h:mm a"),
          start: currentTime.toISOString(),
          end: busySlot.start.toISOString(),
        });
      }
      if (busySlot.end > currentTime) {
        currentTime = new Date(busySlot.end);
      }
    });
    
    // Add remaining time
    if (currentTime < workEnd) {
      availableSlots.push({
        dayOfWeek: format(currentTime, "EEEE"),
        date: format(currentTime, "MMM d"),
        startTime: format(currentTime, "h:mm a"),
        endTime: format(workEnd, "h:mm a"),
        start: currentTime.toISOString(),
        end: workEnd.toISOString(),
      });
    }
    
    // Mark first/last slots of the day
    const daySlotsEndIndex = availableSlots.length;
    if (daySlotsEndIndex > daySlotsStartIndex) {
      availableSlots[daySlotsStartIndex].isFirstSlotOfDay = true;
      availableSlots[daySlotsEndIndex - 1].isLastSlotOfDay = true;
    }
  });
  
  return availableSlots;
}

export default function Home() {
  const { data: session, status } = useSession();
  const [startDate, setStartDate] = useState(
    format(new Date(), "yyyy-MM-dd")
  );
  const [endDate, setEndDate] = useState(
    format(addDays(new Date(), 7), "yyyy-MM-dd")
  );
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [excludedEventIds, setExcludedEventIds] = useState<Set<string>>(
    new Set()
  );
  const [availability, setAvailability] = useState<AvailabilitySlot[]>([]);
  const [workStartHour, setWorkStartHour] = useState<number | null>(null);
  const [workEndHour, setWorkEndHour] = useState<number | null>(null);
  const [useWorkHours, setUseWorkHours] = useState(false);
  const [useGracePeriod, setUseGracePeriod] = useState(false);
  const [gracePeriodMinutes, setGracePeriodMinutes] = useState<number | string>(15);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [showCalendar, setShowCalendar] = useState(false);

  const handleFetchEvents = async () => {
    setLoading(true);
    setError("");
    setEvents([]);
    setAvailability([]);
    setExcludedEventIds(new Set());

    try {
      const response = await fetch("/api/get-availability", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          startDate: startDate,
          endDate: endDate,
          excludedEventIds: [],
        }),
      });

      const data = await response.json();

      // Check for auth errors and redirect to sign in
      if (response.status === 401 || 
          data.error?.includes("authentication") || 
          data.error?.includes("Unauthorized") ||
          data.error?.includes("OAuth")) {
        // Sign out first to clear stale session, then redirect to sign in
        await signOut({ redirect: false });
        signIn("google");
        return;
      }

      if (!response.ok) {
        throw new Error(data.error || "Failed to fetch events");
      }

      // Calculate availability on the frontend (timezone-safe)
      const calculatedAvailability = calculateAvailability(
        startDate,
        endDate,
        data.events,
        new Set<string>(),
        useWorkHours ? (workStartHour ?? 0) : 0,
        useWorkHours ? (workEndHour ?? 24) : 24,
        useGracePeriod ? (Number(gracePeriodMinutes) || 0) : 0
      );

      setEvents(data.events);
      setAvailability(calculatedAvailability);
      setShowCalendar(true);
    } catch (err: any) {
      // Also catch auth errors in the exception handler
      const errorMsg = err.message || "";
      if (errorMsg.includes("authentication") || 
          errorMsg.includes("Unauthorized") || 
          errorMsg.includes("OAuth") ||
          errorMsg.includes("credentials")) {
        await signOut({ redirect: false });
        signIn("google");
        return;
      }
      setError(err.message || "An error occurred");
    } finally {
      setLoading(false);
    }
  };

  const handleToggleEvent = (eventId: string) => {
    setExcludedEventIds((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(eventId)) {
        newSet.delete(eventId);
      } else {
        newSet.add(eventId);
      }
      return newSet;
    });
  };

  const handleRecalculate = () => {
    // Recalculate availability on the frontend using existing events
    const calculatedAvailability = calculateAvailability(
      startDate,
      endDate,
      events,
      excludedEventIds,
      useWorkHours ? (workStartHour ?? 0) : 0,
      useWorkHours ? (workEndHour ?? 24) : 24,
      useGracePeriod ? (Number(gracePeriodMinutes) || 0) : 0
    );
    setAvailability(calculatedAvailability);
  };

  const formatSlotTime = (slot: AvailabilitySlot) => {
    // Format time slots with Before/After/Any Time logic
    const effectiveWorkStart = useWorkHours ? workStartHour : 0;
    const effectiveWorkEnd = useWorkHours ? workEndHour : 24;
    
    const slotStartHour = new Date(slot.start).getHours();
    const slotStartMinute = new Date(slot.start).getMinutes();
    const slotEndHour = new Date(slot.end).getHours();
    const slotEndMinute = new Date(slot.end).getMinutes();
    
    // Check if this slot starts at the work start time
    const startsAtWorkStart = slotStartHour === effectiveWorkStart && slotStartMinute === 0;
    
    // Check if this slot ends at the work end time
    const endsAtWorkEnd = 
      (effectiveWorkEnd === 24 && slotEndHour === 23 && slotEndMinute === 59) ||
      (slotEndHour === effectiveWorkEnd && slotEndMinute === 0);
    
    // Check if this is the entire day (full availability)
    const isFullDay = startsAtWorkStart && endsAtWorkEnd && slot.isFirstSlotOfDay && slot.isLastSlotOfDay;
    
    if (isFullDay) {
      return "Any Time";
    }
    
    // For custom work hours: Use "Before/After" when slot touches work boundaries
    if (useWorkHours) {
      if (slot.isFirstSlotOfDay && startsAtWorkStart) {
        return `Before ${slot.endTime}`;
      }
      
      if (slot.isLastSlotOfDay && endsAtWorkEnd) {
        return `After ${slot.startTime}`;
      }
    }
    
    // For all-day mode (no custom work hours): Use "Before/After" for start/end of day
    if (!useWorkHours) {
      // First slot starting at midnight (12:00 AM)
      if (slot.isFirstSlotOfDay && slotStartHour === 0 && slotStartMinute === 0) {
        return `Before ${slot.endTime}`;
      }
      
      // Last slot ending at end of day (11:59 PM)
      if (slot.isLastSlotOfDay && slotEndHour === 23 && slotEndMinute === 59) {
        return `After ${slot.startTime}`;
      }
    }
    
    return `${slot.startTime} - ${slot.endTime}`;
  };

  const handleCopyToClipboard = () => {
    const grouped = groupAvailabilityByDay();
    const text = grouped
      .map((day) => `${day.dayLabel}: ${day.times.join(", ")}`)
      .join("\n");
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const groupAvailabilityByDay = () => {
    const grouped: { [key: string]: { dayLabel: string; times: string[] } } = {};

    availability.forEach((slot) => {
      const dayLabel = `${slot.dayOfWeek}, ${slot.date}`;
      if (!grouped[dayLabel]) {
        grouped[dayLabel] = { dayLabel, times: [] };
      }
      grouped[dayLabel].times.push(formatSlotTime(slot));
    });

    return Object.values(grouped);
  };

  if (status === "loading") {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-xl">Loading...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-200 via-cyan-100 to-teal-200">
      <div className="container mx-auto px-4 py-12 max-w-4xl">
        {/* Header */}
        <div className="text-center mb-10">
          <div className="flex items-center justify-center gap-3 mb-3">
            <Image
              src="/favicon_io/android-chrome-192x192.png"
              alt="Availably Logo"
              width={48}
              height={48}
              className="drop-shadow-lg"
            />
            <h1 className="text-5xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-blue-700 via-cyan-700 to-teal-700">
              Availably
            </h1>
          </div>
          <p className="text-gray-700 text-lg font-medium">
            Simple availability management
          </p>
        </div>

        {/* Main Card */}
        <div className="bg-white/50 backdrop-blur-xl rounded-3xl shadow-2xl p-8 border border-white/60">
          {!session ? (
            // Sign In Section
            <div className="text-center py-12">
              <div className="mb-8">
                <h2 className="text-3xl font-bold text-gray-900 mb-3">
                  Welcome
                </h2>
                <p className="text-gray-600 mb-10 text-lg">
                  Sign in with Google to view your availability
                </p>
              </div>
              <button
                onClick={() => signIn("google")}
                className="bg-gradient-to-r from-blue-600 to-teal-600 hover:from-blue-700 hover:to-teal-700 text-white font-semibold py-4 px-10 rounded-2xl inline-flex items-center transition duration-200 transform hover:scale-[1.02] shadow-xl"
              >
                <svg className="w-6 h-6 mr-3" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                </svg>
                Sign in with Google
              </button>
            </div>
          ) : (
            // Main Application Section
            <div>
              {/* User Info */}
              <div className="flex justify-between items-center mb-8 pb-6 border-b border-white/30">
                <div className="flex items-center">
                  {session.user?.image && (
                    <div className="relative w-12 h-12 mr-4">
                      <Image
                        src={session.user.image}
                        alt="Profile"
                        width={48}
                        height={48}
                        className="rounded-full border-2 border-white/50"
                      />
                    </div>
                  )}
                  <div>
                    <p className="font-semibold text-gray-900">
                      {session.user?.name}
                    </p>
                    <p className="text-sm text-gray-600">
                      {session.user?.email}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => signOut()}
                  className="text-gray-600 hover:text-gray-900 font-medium transition duration-200 px-4 py-2 rounded-xl hover:bg-white/30"
                >
                  Sign Out
                </button>
              </div>

              {/* Date Selection */}
              <div className="mb-6">
                <h3 className="text-lg font-semibold text-gray-900 mb-3">
                  Date Range
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1.5">
                      Start Date
                    </label>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full px-3 py-2 md:px-4 md:py-3 bg-white/70 border border-white/60 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent text-gray-900 text-sm md:text-base font-medium backdrop-blur-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1.5">
                      End Date
                    </label>
                    <input
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full px-3 py-2 md:px-4 md:py-3 bg-white/70 border border-white/60 rounded-xl focus:ring-2 focus:ring-teal-500 focus:border-transparent text-gray-900 text-sm md:text-base font-medium backdrop-blur-sm"
                    />
                  </div>
                </div>
              </div>

              {/* Options Selection */}
              <div className="mb-6">
                <h3 className="text-lg font-semibold text-gray-900 mb-3">
                  Options
                </h3>
                <div className="flex flex-wrap items-center gap-4 mb-3">
                  <div className="flex items-center bg-white/50 backdrop-blur-sm px-4 py-2.5 rounded-xl border border-white/60">
                    <input
                      type="checkbox"
                      id="useWorkHours"
                      checked={useWorkHours}
                      onChange={(e) => {
                        setUseWorkHours(e.target.checked);
                        if (e.target.checked && workStartHour === null) {
                          setWorkStartHour(9);
                          setWorkEndHour(17);
                        }
                      }}
                      className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-600"
                    />
                    <label
                      htmlFor="useWorkHours"
                      className="ml-2 text-sm font-medium text-gray-800"
                    >
                      Custom Work Hrs (Default: 24/7)
                    </label>
                  </div>

                  <div className="flex items-center bg-white/50 backdrop-blur-sm px-4 py-2.5 rounded-xl border border-white/60">
                    <input
                      type="checkbox"
                      id="useGracePeriod"
                      checked={useGracePeriod}
                      onChange={(e) => setUseGracePeriod(e.target.checked)}
                      className="w-4 h-4 text-teal-600 border-gray-300 rounded focus:ring-teal-600"
                    />
                    <label
                      htmlFor="useGracePeriod"
                      className="ml-2 text-sm font-medium text-gray-800"
                    >
                      Buffer Period (Default: 0)
                    </label>
                  </div>
                </div>

                <div className="space-y-3 mt-3">
                  {useWorkHours && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-white/40 backdrop-blur-sm p-4 rounded-xl border border-white/60">
                      <div>
                        <label className="block text-sm font-medium text-gray-800 mb-2">
                          Start Time
                        </label>
                        <select
                          value={workStartHour ?? 9}
                          onChange={(e) =>
                            setWorkStartHour(parseInt(e.target.value))
                          }
                          className="w-full px-3 py-2 bg-white/70 border border-white/60 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-gray-900 backdrop-blur-sm"
                        >
                          {Array.from({ length: 24 }, (_, i) => (
                            <option key={i} value={i}>
                              {i === 0
                                ? "12:00 AM"
                                : i < 12
                                ? `${i}:00 AM`
                                : i === 12
                                ? "12:00 PM"
                                : `${i - 12}:00 PM`}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-800 mb-2">
                          End Time
                        </label>
                        <select
                          value={workEndHour ?? 17}
                          onChange={(e) =>
                            setWorkEndHour(parseInt(e.target.value))
                          }
                          className="w-full px-3 py-2 bg-white/70 border border-white/60 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-gray-900 backdrop-blur-sm"
                        >
                          {Array.from({ length: 25 }, (_, i) => (
                            <option key={i} value={i}>
                              {i === 0
                                ? "12:00 AM"
                                : i === 24
                                ? "12:00 AM (next day)"
                                : i < 12
                                ? `${i}:00 AM`
                                : i === 12
                                ? "12:00 PM"
                                : `${i - 12}:00 PM`}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}

                  {useGracePeriod && (
                    <div className="bg-white/40 backdrop-blur-sm p-4 rounded-xl border border-white/60">
                      <label className="block text-sm font-medium text-gray-800 mb-2">
                        Buffer Period (minutes)
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="120"
                        value={gracePeriodMinutes}
                        onChange={(e) => setGracePeriodMinutes(e.target.value)}
                        className="w-full md:w-32 px-3 py-2 bg-white/70 border border-white/60 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-gray-900 backdrop-blur-sm"
                        placeholder="15"
                      />
                      <p className="text-xs text-gray-700 mt-2">
                        Blocks time before and after each event
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Generate Button */}
              <button
                onClick={handleFetchEvents}
                disabled={loading}
                className="w-full bg-gradient-to-r from-blue-600 to-teal-600 hover:from-blue-700 hover:to-teal-700 text-white font-semibold py-3 px-6 rounded-2xl shadow-xl transition duration-200 disabled:opacity-50 disabled:cursor-not-allowed transform hover:scale-[1.01]"
              >
                {loading ? "Loading Events..." : "Load Calendar Events"}
              </button>

              {/* Error Message */}
              {error && (
                <div className="mt-4 p-3 bg-red-100/80 backdrop-blur-sm border border-red-300 rounded-xl">
                  <p className="text-red-800 text-sm">{error}</p>
                </div>
              )}

              {/* Calendar View */}
              {showCalendar && events.length > 0 && (
                <div className="mt-6">
                  <div className="flex justify-between items-center mb-3">
                    <div>
                      <h3 className="text-lg font-semibold text-gray-900">
                        Calendar Events ({events.length})
                      </h3>
                      <p className="text-xs text-gray-600">
                        Click to exclude • {excludedEventIds.size} excluded
                      </p>
                    </div>
                    <button
                      onClick={handleRecalculate}
                      disabled={loading}
                      className="bg-gradient-to-r from-blue-600 to-teal-600 hover:from-blue-700 hover:to-teal-700 text-white font-medium py-2 px-5 rounded-xl transition duration-200 disabled:opacity-50 shadow-lg text-sm"
                    >
                      {loading ? "Calculating..." : "Recalculate"}
                    </button>
                  </div>
                  <div className="bg-white/40 backdrop-blur-md rounded-2xl p-3 max-h-96 overflow-y-auto border border-white/60">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {events.map((event) => {
                        const isExcluded = excludedEventIds.has(event.id);
                        const startTime = parseISO(event.start);
                        const endTime = parseISO(event.end);
                        const dayOfWeek = format(startTime, "EEE");
                        const date = format(startTime, "MMM d");
                        const timeRange = `${format(startTime, "h:mm a")} - ${format(endTime, "h:mm a")}`;

                        const isUntitled = !event.summary || event.summary === "Untitled Event" || event.summary.trim() === "";
                        const displayTitle = isUntitled 
                          ? `${timeRange}${event.calendarName ? ` • ${event.calendarName}` : ""}`
                          : event.summary;
                        
                        return (
                          <div
                            key={event.id}
                            onClick={() => handleToggleEvent(event.id)}
                            className={`p-3 rounded-lg cursor-pointer transition-all duration-200 border ${
                              isExcluded
                                ? "bg-white/20 border-white/30 opacity-40"
                                : "bg-white/60 border-white/70 hover:bg-white/80 hover:shadow-md backdrop-blur-sm"
                            }`}
                          >
                            <div className="flex items-start gap-2">
                              <div
                                className={`w-2 h-2 rounded-full flex-shrink-0 mt-1 ${
                                  isExcluded ? "bg-gray-400" : "bg-teal-600"
                                }`}
                              />
                              <div className="flex-1 min-w-0">
                                <h4
                                  className={`font-semibold text-sm mb-0.5 truncate ${
                                    isExcluded
                                      ? "text-gray-500 line-through"
                                      : isUntitled 
                                      ? "text-gray-700 italic"
                                      : "text-gray-900"
                                  }`}
                                >
                                  {displayTitle}
                                </h4>
                                <p
                                  className={`text-xs ${
                                    isExcluded ? "text-gray-400" : "text-gray-600"
                                  }`}
                                >
                                  {dayOfWeek}, {date}
                                </p>
                                {!isUntitled && (
                                  <p
                                    className={`text-xs ${
                                      isExcluded ? "text-gray-400" : "text-gray-500"
                                    }`}
                                  >
                                    {timeRange}
                                  </p>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* Availability Results */}
              {availability.length > 0 && (
                <div className="mt-6">
                  <div className="flex justify-between items-center mb-3">
                    <h3 className="text-lg font-semibold text-gray-900">
                      Available Time Slots ({availability.length})
                    </h3>
                    <button
                      onClick={handleCopyToClipboard}
                      className="bg-gradient-to-r from-blue-600 to-teal-600 hover:from-blue-700 hover:to-teal-700 text-white font-medium py-2 px-5 rounded-xl transition duration-200 shadow-lg text-sm"
                    >
                      {copied ? "✓ Copied!" : "Copy"}
                    </button>
                  </div>
                  <div className="bg-white/40 backdrop-blur-md rounded-2xl p-4 max-h-72 overflow-y-auto border border-white/60">
                    <ul className="space-y-2">
                      {groupAvailabilityByDay().map((day, index) => (
                        <li
                          key={index}
                          className="py-2.5 px-4 bg-white/60 backdrop-blur-sm rounded-xl border border-white/70"
                        >
                          <div className="font-semibold text-gray-900 text-sm mb-1">
                            {day.dayLabel}
                          </div>
                          <div className="text-gray-700 text-sm">
                            {day.times.join(", ")}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}

            </div>
          )}
        </div>

        {/* Footer */}
        <div className="text-center mt-8 text-gray-600 text-sm">
          <p>Built with Next.js, NextAuth, and Google Calendar API</p>
        </div>
      </div>
    </div>
  );
}
