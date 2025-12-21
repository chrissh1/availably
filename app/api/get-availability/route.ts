import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { google } from "googleapis";
import {
  eachDayOfInterval,
  format,
  parseISO,
  endOfDay,
  startOfDay,
} from "date-fns";
import { formatInTimeZone, toZonedTime } from "date-fns-tz";

// Default to all-day availability (midnight to midnight)
const DEFAULT_WORK_START_HOUR = 0;
const DEFAULT_WORK_END_HOUR = 24;

interface BusyPeriod {
  start: string;
  end: string;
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
    const { startDate, endDate, timezone, excludedEventIds, workStartHour, workEndHour, gracePeriodMinutes } = await req.json();

    if (!startDate || !endDate) {
      return NextResponse.json(
        { error: "Start date and end date are required" },
        { status: 400 }
      );
    }

    // Format dates for Google Calendar API (RFC3339 format)
    // Add time component and convert to UTC
    const startDateUTC = new Date(startDate + "T00:00:00.000Z");
    const endDateUTC = new Date(endDate + "T23:59:59.999Z");
    
    const inclusiveStartDate = startDateUTC.toISOString();
    const inclusiveEndDate = endDateUTC.toISOString();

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
          timeMin: inclusiveStartDate,
          timeMax: inclusiveEndDate,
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
        start: event.start,
        end: event.end,
      }));

    // Apply grace period if specified
    if (gracePeriodMinutes && gracePeriodMinutes > 0) {
      busySlots = busySlots.map((slot) => {
        const startTime = new Date(slot.start);
        const endTime = new Date(slot.end);
        
        // Subtract grace period from start
        startTime.setMinutes(startTime.getMinutes() - gracePeriodMinutes);
        
        // Add grace period to end
        endTime.setMinutes(endTime.getMinutes() + gracePeriodMinutes);
        
        return {
          start: startTime.toISOString(),
          end: endTime.toISOString(),
        };
      });
    }

    // Use custom work hours or defaults
    const effectiveWorkStartHour = workStartHour ?? DEFAULT_WORK_START_HOUR;
    const effectiveWorkEndHour = workEndHour ?? DEFAULT_WORK_END_HOUR;

    // Calculate available slots
    const userTimezone = timezone || "UTC";
    const availableSlots = calculateAvailability(
      inclusiveStartDate,
      inclusiveEndDate,
      busySlots,
      effectiveWorkStartHour,
      effectiveWorkEndHour,
      userTimezone
    );

    // Format the output with Before/After logic in user's timezone
    const formattedAvailability = availableSlots.map((slot) => {
      const dayOfWeek = formatInTimeZone(slot.start, userTimezone, "EEEE");
      const date = formatInTimeZone(slot.start, userTimezone, "MMM d");
      const startTime = formatInTimeZone(slot.start, userTimezone, "h:mm a");
      const endTime = formatInTimeZone(slot.end, userTimezone, "h:mm a");
      
      return {
        dayOfWeek,
        date,
        startTime,
        endTime,
        start: slot.start,
        end: slot.end,
        isFirstSlotOfDay: slot.isFirstSlotOfDay,
        isLastSlotOfDay: slot.isLastSlotOfDay,
      };
    });

    return NextResponse.json({
      events, // Return all events for display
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
  startDateStr: string,
  endDateStr: string,
  busySlots: BusyPeriod[],
  workStartHour: number = DEFAULT_WORK_START_HOUR,
  workEndHour: number = DEFAULT_WORK_END_HOUR,
  timezone: string = "UTC"
): AvailableSlot[] {
  const startDate = parseISO(startDateStr);
  const endDate = parseISO(endDateStr);
  const availableSlots: AvailableSlot[] = [];

  // Get all days in the range
  const days = eachDayOfInterval({ start: startDate, end: endDate });

  days.forEach((day) => {
    // Convert day to user's timezone
    const dayInUserTz = toZonedTime(day, timezone);
    
    // Define working hours for this day in user's timezone
    const workStart = new Date(dayInUserTz);
    workStart.setHours(workStartHour, 0, 0, 0);

    const workEnd = new Date(dayInUserTz);
    if (workEndHour === 24) {
      // Set to end of day (23:59:59.999)
      workEnd.setHours(23, 59, 59, 999);
    } else {
      workEnd.setHours(workEndHour, 0, 0, 0);
    }

    // Get busy periods for this day
    const dayBusySlots = busySlots
      .filter((slot) => {
        const busyStart = new Date(slot.start);
        const busyEnd = new Date(slot.end);
        // Check if busy slot overlaps with this day's working hours
        return (
          (busyStart >= workStart && busyStart < workEnd) ||
          (busyEnd > workStart && busyEnd <= workEnd) ||
          (busyStart <= workStart && busyEnd >= workEnd)
        );
      })
      .map((slot) => ({
        start: new Date(slot.start),
        end: new Date(slot.end),
      }))
      .sort((a, b) => a.start.getTime() - b.start.getTime());

    // Calculate free slots by inverting busy slots
    let currentTime = workStart;
    const daySlotsStartIndex = availableSlots.length;

    dayBusySlots.forEach((busySlot) => {
      const busyStart = busySlot.start < workStart ? workStart : busySlot.start;
      const busyEnd = busySlot.end > workEnd ? workEnd : busySlot.end;

      // If there's a gap between currentTime and this busy slot
      if (currentTime < busyStart) {
        availableSlots.push({
          start: new Date(currentTime),
          end: new Date(busyStart),
        });
      }

      // Move currentTime to the end of this busy slot
      currentTime = busyEnd > currentTime ? busyEnd : currentTime;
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

