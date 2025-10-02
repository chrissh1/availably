# Google Calendar Availability Generator

A secure, single-page web application that allows users to authenticate with their Google account, select a date range, and generate a simple, copy-pasteable text list of their available time slots based on their primary Google Calendar.

## Features

- 🔐 **Secure Authentication**: Sign in with Google OAuth 2.0
- 📅 **Date Range Selection**: Choose custom start and end dates
- ⏰ **Smart Availability Detection**: Automatically calculates free slots during working hours (9 AM - 5 PM)
- 📋 **Copy to Clipboard**: One-click copy of all available time slots
- 🎨 **Modern UI**: Beautiful, responsive design with Tailwind CSS

## Tech Stack

- **Framework**: Next.js 15 (App Router)
- **Authentication**: NextAuth.js
- **API Integration**: Google Calendar API (googleapis)
- **Styling**: Tailwind CSS
- **Language**: TypeScript
- **Date Handling**: date-fns

## Prerequisites

Before you begin, ensure you have:

- Node.js 18+ installed
- A Google Cloud Platform account
- npm or yarn package manager

## Setup Instructions

### 1. Clone the Repository

```bash
git clone <your-repo-url>
cd availably
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Configure Google Cloud Platform

1. Go to the [Google Cloud Console](https://console.cloud.google.com/)
2. Create a new project or select an existing one
3. Enable the **Google Calendar API**:
   - Navigate to "APIs & Services" > "Library"
   - Search for "Google Calendar API"
   - Click "Enable"

4. Configure OAuth 2.0 Consent Screen:
   - Navigate to "APIs & Services" > "OAuth consent screen"
   - Choose "External" user type (or "Internal" if using Google Workspace)
   - Fill in the required application information
   - Add the scope: `https://www.googleapis.com/auth/calendar.readonly`
   - Add test users if using "External" mode

5. Create OAuth 2.0 Credentials:
   - Navigate to "APIs & Services" > "Credentials"
   - Click "Create Credentials" > "OAuth 2.0 Client ID"
   - Choose "Web application"
   - Add authorized redirect URI: `http://localhost:3000/api/auth/callback/google`
   - Save the **Client ID** and **Client Secret**

### 4. Configure Environment Variables

1. Create a `.env.local` file in the root directory:

```bash
cp .env.example .env.local
```

2. Edit `.env.local` and add your credentials:

```env
NEXTAUTH_URL=http://localhost:3000
NEXTAUTH_SECRET=your-secret-key-here
GOOGLE_CLIENT_ID=your-google-client-id-here
GOOGLE_CLIENT_SECRET=your-google-client-secret-here
```

**Generate a NEXTAUTH_SECRET**:
```bash
openssl rand -base64 32
```

### 5. Run the Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Usage

1. **Sign In**: Click "Sign in with Google" and authorize the application
2. **Select Date Range**: Choose your start and end dates
3. **Generate Availability**: Click "Generate Availability" to fetch your free slots
4. **Copy Results**: Use the "Copy to Clipboard" button to copy all available time slots

## Project Structure

```
availably/
├── app/
│   ├── api/
│   │   ├── auth/
│   │   │   └── [...nextauth]/
│   │   │       └── route.ts          # NextAuth API route
│   │   └── get-availability/
│   │       └── route.ts               # Availability calculation API
│   ├── layout.tsx                     # Root layout with SessionProvider
│   ├── page.tsx                       # Main application page
│   └── globals.css                    # Global styles
├── components/
│   └── SessionProviderWrapper.tsx     # Client-side session wrapper
├── lib/
│   └── auth.ts                        # NextAuth configuration
├── types/
│   └── next-auth.d.ts                 # TypeScript type definitions
├── .env.local                         # Environment variables (not committed)
├── .env.example                       # Example environment file
└── README.md                          # This file
```

## How It Works

### Phase 1: Authentication
- Uses NextAuth.js with Google OAuth 2.0 provider
- Requests calendar read-only permissions
- Securely stores access tokens in the session

### Phase 2: Fetching Calendar Data
- Sends POST request to `/api/get-availability` with date range
- Uses Google Calendar API's `freebusy.query` method
- Retrieves all busy time blocks from primary calendar

### Phase 3: Calculating Availability
- Inverts busy blocks to find free time slots
- Constrains results to working hours (9 AM - 5 PM)
- Formats output as human-readable strings
- Returns formatted availability list to frontend

## Customization

### Changing Working Hours

Edit the constants in `app/api/get-availability/route.ts`:

```typescript
const WORK_START_HOUR = 9;   // Change to desired start hour
const WORK_END_HOUR = 17;    // Change to desired end hour
```

### Styling

The application uses Tailwind CSS. Modify styles in:
- `app/page.tsx` - Main component styles
- `app/globals.css` - Global styles
- `tailwind.config.ts` - Tailwind configuration

## Security Considerations

- Never commit `.env.local` to version control
- Keep your Google Client Secret secure
- The application only requests read-only calendar access
- All API routes are protected and require authentication
- Access tokens are stored securely in the session

## Troubleshooting

### "Unauthorized" Error
- Ensure you're signed in with Google
- Check that your Google OAuth credentials are correct
- Verify the redirect URI in Google Cloud Console matches your application

### No Availability Showing
- Check that you have events in your Google Calendar
- Verify the date range includes dates with some busy time
- Ensure working hours overlap with your calendar events

### API Errors
- Check that Google Calendar API is enabled in your project
- Verify your access token has the correct scopes
- Check browser console for detailed error messages

## Future Enhancements

- Configurable working hours via UI
- Support for multiple calendars
- Email availability directly
- Export to various formats (CSV, iCal)
- Recurring availability patterns

## License

MIT

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.
