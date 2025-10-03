import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { google } from "googleapis";
import {
  eachDayOfInterval,
  format,
  parseISO,
} from "date-fns";

// Define working hours (9 AM - 5 PM)
const WORK_START_HOUR = 9;
const WORK_END_HOUR = 17;

interface BusyPeriod {
  start: string;
  end: string;
}

interface AvailableSlot {
  start: Date;
  end: Date;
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
    const { startDate, endDate } = await req.json();

    if (!startDate || !endDate) {
      return NextResponse.json(
        { error: "Start date and end date are required" },
        { status: 400 }
      );
    }

    // Initialize Google Calendar API
    const oauth2Client = new google.auth.OAuth2();
    oauth2Client.setCredentials({
      access_token: session.accessToken,
    });

    const calendar = google.calendar({ version: "v3", auth: oauth2Client });

    // Fetch busy times using freebusy.query
    const freeBusyResponse = await calendar.freebusy.query({
      requestBody: {
        timeMin: startDate,
        timeMax: endDate,
        items: [{ id: "primary" }],
      },
    });

    // Extract and filter busy slots, ensuring valid start/end times
    const rawBusySlots = freeBusyResponse.data.calendars?.primary?.busy || [];
    const busySlots: BusyPeriod[] = rawBusySlots
      .filter((slot): slot is { start: string; end: string } => 
        slot.start != null && slot.end != null
      )
      .map((slot) => ({
        start: slot.start,
        end: slot.end,
      }));

    // Calculate available slots
    const availableSlots = calculateAvailability(
      startDate,
      endDate,
      busySlots
    );

    // Format the output
    const formattedAvailability = availableSlots.map((slot) => {
      const dayOfWeek = format(slot.start, "EEEE");
      const date = format(slot.start, "MMM d");
      const startTime = format(slot.start, "h:mm a");
      const endTime = format(slot.end, "h:mm a");
      return `${dayOfWeek}, ${date}: ${startTime} - ${endTime}`;
    });

    return NextResponse.json({
      availability: formattedAvailability,
      count: formattedAvailability.length,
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
  busySlots: BusyPeriod[]
): AvailableSlot[] {
  const startDate = parseISO(startDateStr);
  const endDate = parseISO(endDateStr);
  const availableSlots: AvailableSlot[] = [];

  // Get all days in the range
  const days = eachDayOfInterval({ start: startDate, end: endDate });

  days.forEach((day) => {
    // Define working hours for this day
    const workStart = new Date(day);
    workStart.setHours(WORK_START_HOUR, 0, 0, 0);

    const workEnd = new Date(day);
    workEnd.setHours(WORK_END_HOUR, 0, 0, 0);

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
  });

  return availableSlots;
}

