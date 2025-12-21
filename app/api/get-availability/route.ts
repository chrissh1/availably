import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { google } from "googleapis";

interface CalendarEvent {
  id: string;
  summary: string;
  start: string;
  end: string;
  color?: string;
  calendarName?: string;
  calendarId?: string;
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
    const { startDate, endDate, excludedEventIds } = await req.json();

    if (!startDate || !endDate) {
      return NextResponse.json(
        { error: "Start date and end date are required" },
        { status: 400 }
      );
    }

    // For Google Calendar API, use a wide UTC range to ensure we get all events
    // The frontend will handle the actual timezone filtering
    const timeMin = startDate + "T00:00:00Z";
    const timeMax = endDate + "T23:59:59Z";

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
          timeMin: timeMin,
          timeMax: timeMax,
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
        console.warn(`Could not fetch events from calendar ${cal.summary}:`, err);
      }
    }

    // Sort all events by start time
    const events = allEvents.sort((a, b) => 
      new Date(a.start).getTime() - new Date(b.start).getTime()
    );

    // Return events - the frontend will calculate availability
    return NextResponse.json({
      events,
      excludedEventIds: excludedEventIds || [],
    });
  } catch (error: any) {
    console.error("Error fetching events:", error);
    return NextResponse.json(
      { error: error.message || "Failed to fetch events" },
      { status: 500 }
    );
  }
}
