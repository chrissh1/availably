"use client";

import { useSession, signIn, signOut } from "next-auth/react";
import { useState } from "react";
import { format, addDays, parseISO } from "date-fns";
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
  const [gracePeriodMinutes, setGracePeriodMinutes] = useState<number>(15);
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
          startDate: new Date(startDate).toISOString(),
          endDate: new Date(endDate).toISOString(),
          excludedEventIds: [],
          workStartHour: useWorkHours ? workStartHour : null,
          workEndHour: useWorkHours ? workEndHour : null,
          gracePeriodMinutes: useGracePeriod ? gracePeriodMinutes : null,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to fetch events");
      }

      setEvents(data.events);
      setAvailability(data.availability);
      setShowCalendar(true);
    } catch (err: any) {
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

  const handleRecalculate = async () => {
    setLoading(true);
    setError("");

    try {
      const response = await fetch("/api/get-availability", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          startDate: new Date(startDate).toISOString(),
          endDate: new Date(endDate).toISOString(),
          excludedEventIds: Array.from(excludedEventIds),
          workStartHour: useWorkHours ? workStartHour : null,
          workEndHour: useWorkHours ? workEndHour : null,
          gracePeriodMinutes: useGracePeriod ? gracePeriodMinutes : null,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to recalculate availability");
      }

      setAvailability(data.availability);
    } catch (err: any) {
      setError(err.message || "An error occurred");
    } finally {
      setLoading(false);
    }
  };

  const formatSlotTime = (slot: AvailabilitySlot) => {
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
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100">
      <div className="container mx-auto px-4 py-12 max-w-3xl">
        {/* Header */}
        <div className="text-center mb-12">
          <h1 className="text-4xl font-bold text-gray-800 mb-4">
            📅 Google Calendar Availability Generator
          </h1>
          <p className="text-gray-600">
            Generate a simple list of your available time slots from your Google Calendar
          </p>
        </div>

        {/* Main Card */}
        <div className="bg-white rounded-2xl shadow-xl p-8">
          {!session ? (
            // Sign In Section
            <div className="text-center py-8">
              <div className="mb-6">
                <svg
                  className="w-24 h-24 mx-auto text-indigo-500 mb-4"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
                  />
                </svg>
                <h2 className="text-2xl font-semibold text-gray-800 mb-2">
                  Welcome!
                </h2>
                <p className="text-gray-600 mb-8">
                  Sign in with your Google account to get started
                </p>
              </div>
              <button
                onClick={() => signIn("google")}
                className="bg-white hover:bg-gray-50 text-gray-800 font-semibold py-3 px-6 border border-gray-300 rounded-lg shadow inline-flex items-center transition duration-200"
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
              <div className="flex justify-between items-center mb-8 pb-6 border-b">
                <div className="flex items-center">
                  {session.user?.image && (
                    <div className="relative w-12 h-12 mr-4">
                      <Image
                        src={session.user.image}
                        alt="Profile"
                        width={48}
                        height={48}
                        className="rounded-full"
                      />
                    </div>
                  )}
                  <div>
                    <p className="font-semibold text-gray-800">
                      {session.user?.name}
                    </p>
                    <p className="text-sm text-gray-600">
                      {session.user?.email}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => signOut()}
                  className="text-gray-600 hover:text-gray-800 font-medium transition duration-200"
                >
                  Sign Out
                </button>
              </div>

              {/* Date Selection */}
              <div className="mb-8">
                <h3 className="text-lg font-semibold text-gray-800 mb-4">
                  Select Date Range
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Start Date
                    </label>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-gray-900 font-medium"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      End Date
                    </label>
                    <input
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-gray-900 font-medium"
                    />
                  </div>
                </div>
              </div>

              {/* Options Selection */}
              <div className="mb-8">
                <div className="flex flex-wrap items-center gap-6 mb-4">
                  <div className="flex items-center">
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
                      className="w-4 h-4 text-indigo-600 border-gray-300 rounded focus:ring-indigo-500"
                    />
                    <label
                      htmlFor="useWorkHours"
                      className="ml-2 text-sm font-medium text-gray-700"
                    >
                      Custom Work Hrs (Default: 24/7)
                    </label>
                  </div>

                  <div className="flex items-center">
                    <input
                      type="checkbox"
                      id="useGracePeriod"
                      checked={useGracePeriod}
                      onChange={(e) => setUseGracePeriod(e.target.checked)}
                      className="w-4 h-4 text-indigo-600 border-gray-300 rounded focus:ring-indigo-500"
                    />
                    <label
                      htmlFor="useGracePeriod"
                      className="ml-2 text-sm font-medium text-gray-700"
                    >
                      Buffer Period (Default: 0)
                    </label>
                  </div>
                </div>

                <div className="space-y-4">
                  {useWorkHours && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          Work Start Time
                        </label>
                        <select
                          value={workStartHour ?? 9}
                          onChange={(e) =>
                            setWorkStartHour(parseInt(e.target.value))
                          }
                          className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-gray-900 font-medium"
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
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          Work End Time
                        </label>
                        <select
                          value={workEndHour ?? 17}
                          onChange={(e) =>
                            setWorkEndHour(parseInt(e.target.value))
                          }
                          className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-gray-900 font-medium"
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
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        Buffer Period (minutes)
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="120"
                        value={gracePeriodMinutes}
                        onChange={(e) =>
                          setGracePeriodMinutes(parseInt(e.target.value) || 15)
                        }
                        className="w-full md:w-48 px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-gray-900 font-medium"
                        placeholder="15"
                      />
                      <p className="text-xs text-gray-500 mt-1">
                        Blocks {gracePeriodMinutes} minutes before and after each event
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Generate Button */}
              <button
                onClick={handleFetchEvents}
                disabled={loading}
                className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-3 px-6 rounded-lg shadow-md transition duration-200 disabled:bg-gray-400 disabled:cursor-not-allowed"
              >
                {loading ? "Loading Events..." : "Load Calendar Events"}
              </button>

              {/* Error Message */}
              {error && (
                <div className="mt-6 p-4 bg-red-50 border border-red-200 rounded-lg">
                  <p className="text-red-800 text-sm">{error}</p>
                </div>
              )}

              {/* Calendar View */}
              {showCalendar && events.length > 0 && (
                <div className="mt-8">
                  <div className="flex justify-between items-center mb-4">
                    <div>
                      <h3 className="text-lg font-semibold text-gray-800">
                        Calendar Events ({events.length})
                      </h3>
                      <p className="text-xs text-gray-500 mt-1">
                        From all calendars (including shared calendars)
                      </p>
                    </div>
                    <button
                      onClick={handleRecalculate}
                      disabled={loading}
                      className="bg-indigo-600 hover:bg-indigo-700 text-white font-medium py-2 px-4 rounded-lg transition duration-200 text-sm disabled:bg-gray-400"
                    >
                      {loading ? "Calculating..." : "Recalculate Availability"}
                    </button>
                  </div>
                  <p className="text-sm text-gray-600 mb-4">
                    Click on events to exclude them from availability calculation
                  </p>
                  <div className="bg-gray-50 rounded-lg p-4 max-h-96 overflow-y-auto border border-gray-200">
                    <div className="space-y-2">
                      {events.map((event) => {
                        const isExcluded = excludedEventIds.has(event.id);
                        const startTime = parseISO(event.start);
                        const endTime = parseISO(event.end);
                        const dayOfWeek = format(startTime, "EEE");
                        const date = format(startTime, "MMM d");
                        const timeRange = `${format(startTime, "h:mm a")} - ${format(endTime, "h:mm a")}`;

                        return (
                          <div
                            key={event.id}
                            onClick={() => handleToggleEvent(event.id)}
                            className={`p-4 rounded-lg cursor-pointer transition-all duration-200 border-2 ${
                              isExcluded
                                ? "bg-gray-200 border-gray-300 opacity-50"
                                : "bg-white border-indigo-300 hover:border-indigo-500 shadow-sm hover:shadow"
                            }`}
                          >
                            <div className="flex items-start justify-between">
                              <div className="flex-1">
                                <div className="flex items-center gap-2 mb-1">
                                  <div
                                    className={`w-3 h-3 rounded-full ${
                                      isExcluded ? "bg-gray-400" : "bg-indigo-500"
                                    }`}
                                  />
                                  <h4
                                    className={`font-semibold ${
                                      isExcluded
                                        ? "text-gray-500 line-through"
                                        : "text-gray-800"
                                    }`}
                                  >
                                    {event.summary}
                                  </h4>
                                </div>
                                <p
                                  className={`text-sm ml-5 ${
                                    isExcluded ? "text-gray-400" : "text-gray-600"
                                  }`}
                                >
                                  {dayOfWeek}, {date} • {timeRange}
                                </p>
                                {event.calendarName && (
                                  <p
                                    className={`text-xs ml-5 mt-1 ${
                                      isExcluded ? "text-gray-400" : "text-gray-500"
                                    }`}
                                  >
                                    📅 {event.calendarName}
                                  </p>
                                )}
                              </div>
                              <div
                                className={`text-sm font-medium px-3 py-1 rounded-full ${
                                  isExcluded
                                    ? "bg-gray-300 text-gray-600"
                                    : "bg-green-100 text-green-700"
                                }`}
                              >
                                {isExcluded ? "Excluded" : "Included"}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  {excludedEventIds.size > 0 && (
                    <p className="text-sm text-gray-600 mt-3">
                      {excludedEventIds.size} event(s) excluded from calculation
                    </p>
                  )}
                </div>
              )}

              {/* Availability Results */}
              {availability.length > 0 && (
                <div className="mt-8">
                  <div className="flex justify-between items-center mb-4">
                    <h3 className="text-lg font-semibold text-gray-800">
                      Available Time Slots ({availability.length})
                    </h3>
                    <button
                      onClick={handleCopyToClipboard}
                      className="bg-green-500 hover:bg-green-600 text-white font-medium py-2 px-4 rounded-lg transition duration-200 text-sm"
                    >
                      {copied ? "✓ Copied!" : "Copy to Clipboard"}
                    </button>
                  </div>
                  <div className="bg-gray-50 rounded-lg p-6 max-h-96 overflow-y-auto">
                    <ul className="space-y-3">
                      {groupAvailabilityByDay().map((day, index) => (
                        <li
                          key={index}
                          className="text-gray-700 py-3 px-4 bg-white rounded border border-gray-200"
                        >
                          <div className="font-semibold text-gray-800 mb-1">
                            {day.dayLabel}
                          </div>
                          <div className="text-gray-600">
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
