import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { google } from "googleapis";
import { eachDayOfInterval, parseISO, startOfDay, endOfDay } from "date-fns";

// Default to all-day availability (midnight to midnight)
const DEFAULT_WORK_START_HOUR = 0;
const DEFAULT_WORK_END_HOUR = 24;

interface BusyPeriod {
  start: Date;
  end: Date;
}

interface CalendarEvent {
  id: string;
  summary: string;
  start: string;
  end: string;
  color?: string;
  calendarName?: string;
  calendarId?: string;
}

interface AvailableSlot {
  start: Date;
  end: Date;
  isFirstSlotOfDay?: boolean;
  isLastSlotOfDay?: boolean;
}

export async function POST(req: NextRequest) {
  try {
    // Check authentication
    const session = await getServerSession(authOptions);
    
    if (!session || !session.accessToken) {
      return NextResponse.json(
        { error: "Unauthorized - Please sign in" },
        { status: 401 }
      );
    }

    // Parse request body
    const { startDate, endDate, timezoneOffset, excludedEventIds, workStartHour, workEndHour, gracePeriodMinutes } = await req.json();

    if (!startDate || !endDate) {
      return NextResponse.json(
        { error: "Start date and end date are required" },
        { status: 400 }
      );
    }

    // User's timezone offset in minutes (e.g., 300 for EST which is UTC-5)
    // Positive values = west of UTC, Negative = east of UTC
    const offsetMinutes = timezoneOffset || 0;

    // Create date range for Google Calendar API
    // User's timezone offset: positive = west of UTC (e.g., 300 for EST = UTC-5)
    const offsetMs = (offsetMinutes || 0) * 60 * 1000;
    
    // Create dates that represent midnight in user's timezone
    // Then convert to UTC for Google Calendar API
    const startDateTime = new Date(startDate + "T00:00:00.000Z");
    startDateTime.setTime(startDateTime.getTime() + offsetMs);
    
    const endDateTime = new Date(endDate + "T23:59:59.999Z");
    endDateTime.setTime(endDateTime.getTime() + offsetMs);

    // Initialize Google Calendar API
    const oauth2Client = new google.auth.OAuth2();
    oauth2Client.setCredentials({
      access_token: session.accessToken,
    });

    const calendar = google.calendar({ version: "v3", auth: oauth2Client });

    // Fetch list of all calendars (including shared ones)
    const calendarListResponse = await calendar.calendarList.list();
    const calendars = calendarListResponse.data.items || [];

    // Fetch events from all calendars
    const allEvents: CalendarEvent[] = [];
    
    for (const cal of calendars) {
      if (!cal.id) continue;
      
      try {
        const eventsResponse = await calendar.events.list({
          calendarId: cal.id,
          timeMin: startDateTime.toISOString(),
          timeMax: endDateTime.toISOString(),
          singleEvents: true,
          orderBy: "startTime",
        });

        const calendarEvents = (eventsResponse.data.items || [])
          .filter((event) => event.start?.dateTime && event.end?.dateTime)
          .map((event) => ({
            id: `${cal.id}:${event.id}` || "",
            summary: event.summary || "Untitled Event",
            start: event.start!.dateTime!,
            end: event.end!.dateTime!,
            color: event.colorId || undefined,
            calendarName: cal.summary || "Unknown Calendar",
            calendarId: cal.id || "",
          }));

        allEvents.push(...calendarEvents);
      } catch (err) {
        // Skip calendars that can't be accessed
        console.warn(`Could not fetch events from calendar ${cal.summary}:`, err);
      }
    }

    // Sort all events by start time
    const events = allEvents.sort((a, b) => 
      new Date(a.start).getTime() - new Date(b.start).getTime()
    );

    // Filter out excluded events when calculating availability
    const excludedSet = new Set(excludedEventIds || []);
    let busySlots: BusyPeriod[] = events
      .filter((event) => !excludedSet.has(event.id))
      .map((event) => ({
        start: new Date(event.start),
        end: new Date(event.end),
      }));

    // Apply grace period if specified
    if (gracePeriodMinutes && gracePeriodMinutes > 0) {
      busySlots = busySlots.map((slot) => {
        const startTime = new Date(slot.start);
        const endTime = new Date(slot.end);
        
        startTime.setMinutes(startTime.getMinutes() - gracePeriodMinutes);
        endTime.setMinutes(endTime.getMinutes() + gracePeriodMinutes);
        
        return { start: startTime, end: endTime };
      });
    }

    // Use custom work hours or defaults
    const effectiveWorkStartHour = workStartHour ?? DEFAULT_WORK_START_HOUR;
    const effectiveWorkEndHour = workEndHour ?? DEFAULT_WORK_END_HOUR;

    // Calculate available slots
    const availableSlots = calculateAvailability(
      startDateTime,
      endDateTime,
      busySlots,
      effectiveWorkStartHour,
      effectiveWorkEndHour
    );

    // Format the output - send raw times, let frontend handle timezone display
    const formattedAvailability = availableSlots.map((slot) => {
      return {
        start: slot.start.toISOString(),
        end: slot.end.toISOString(),
        isFirstSlotOfDay: slot.isFirstSlotOfDay,
        isLastSlotOfDay: slot.isLastSlotOfDay,
      };
    });

    return NextResponse.json({
      events,
      availability: formattedAvailability,
      count: formattedAvailability.length,
      workStartHour: effectiveWorkStartHour,
      workEndHour: effectiveWorkEndHour,
    });
  } catch (error: any) {
    console.error("Error fetching availability:", error);
    return NextResponse.json(
      { error: error.message || "Failed to fetch availability" },
      { status: 500 }
    );
  }
}

function calculateAvailability(
  startDate: Date,
  endDate: Date,
  busySlots: BusyPeriod[],
  workStartHour: number = DEFAULT_WORK_START_HOUR,
  workEndHour: number = DEFAULT_WORK_END_HOUR
): AvailableSlot[] {
  const availableSlots: AvailableSlot[] = [];

  // Get all days in the range
  const days = eachDayOfInterval({ start: startDate, end: endDate });

  days.forEach((day) => {
    // Define working hours for this day (using UTC to be consistent)
    const workStart = new Date(day);
    workStart.setUTCHours(workStartHour, 0, 0, 0);

    const workEnd = new Date(day);
    if (workEndHour === 24) {
      workEnd.setUTCHours(23, 59, 59, 999);
    } else {
      workEnd.setUTCHours(workEndHour, 0, 0, 0);
    }

    // Get busy periods that overlap with this day's working hours
    const dayBusySlots = busySlots
      .filter((slot) => {
        return slot.start < workEnd && slot.end > workStart;
      })
      .map((slot) => ({
        start: slot.start < workStart ? workStart : slot.start,
        end: slot.end > workEnd ? workEnd : slot.end,
      }))
      .sort((a, b) => a.start.getTime() - b.start.getTime());

    // Calculate free slots by inverting busy slots
    let currentTime = new Date(workStart);
    const daySlotsStartIndex = availableSlots.length;

    dayBusySlots.forEach((busySlot) => {
      if (currentTime < busySlot.start) {
        availableSlots.push({
          start: new Date(currentTime),
          end: new Date(busySlot.start),
        });
      }

      if (busySlot.end > currentTime) {
        currentTime = new Date(busySlot.end);
      }
    });

    // Add remaining time after last busy slot
    if (currentTime < workEnd) {
      availableSlots.push({
        start: new Date(currentTime),
        end: new Date(workEnd),
      });
    }

    // Mark first and last slots of the day
    const daySlotsEndIndex = availableSlots.length;
    if (daySlotsEndIndex > daySlotsStartIndex) {
      availableSlots[daySlotsStartIndex].isFirstSlotOfDay = true;
      availableSlots[daySlotsEndIndex - 1].isLastSlotOfDay = true;
    }
  });

  return availableSlots;
}
