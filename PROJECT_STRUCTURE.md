# Project Structure

This document provides an overview of the complete file structure for the Google Calendar Availability Generator MVP.

## Directory Tree

```
availably/
├── app/                                    # Next.js App Router directory
│   ├── api/                               # API routes
│   │   ├── auth/
│   │   │   └── [...nextauth]/            # NextAuth dynamic route
│   │   │       └── route.ts              # Authentication handler
│   │   └── get-availability/
│   │       └── route.ts                  # Availability calculation API
│   ├── layout.tsx                        # Root layout with metadata & SessionProvider
│   ├── page.tsx                          # Main application page
│   └── globals.css                       # Global styles (Tailwind)
│
├── components/
│   └── SessionProviderWrapper.tsx        # Client-side session provider
│
├── lib/
│   └── auth.ts                           # NextAuth configuration
│
├── types/
│   └── next-auth.d.ts                    # TypeScript type extensions for NextAuth
│
├── .env.local                            # Environment variables (DO NOT COMMIT)
├── .env.example                          # Example environment template
├── .gitignore                            # Git ignore rules
├── package.json                          # Dependencies and scripts
├── tsconfig.json                         # TypeScript configuration
├── tailwind.config.ts                    # Tailwind CSS configuration
├── postcss.config.mjs                    # PostCSS configuration
├── next.config.ts                        # Next.js configuration
│
├── README.md                             # Main documentation
├── SETUP_GUIDE.md                        # Step-by-step setup instructions
└── PROJECT_STRUCTURE.md                  # This file
```

## File Descriptions

### Core Application Files

#### `/app/page.tsx`
- Main UI component
- Contains sign-in interface
- Date range picker
- Availability display
- Copy to clipboard functionality
- State management for loading, error, and data states

#### `/app/layout.tsx`
- Root layout component
- Wraps app with SessionProvider
- Sets metadata (title, description)
- Loads fonts

#### `/app/globals.css`
- Global CSS styles
- Tailwind CSS directives

### API Routes

#### `/app/api/auth/[...nextauth]/route.ts`
- NextAuth.js API route
- Handles OAuth callbacks
- Session management

#### `/app/api/get-availability/route.ts`
- Protected API endpoint
- Fetches busy times from Google Calendar
- Calculates free time slots
- Returns formatted availability
- **Key Functions**:
  - `POST`: Main handler for availability requests
  - `calculateAvailability()`: Algorithm to invert busy slots

### Authentication & Configuration

#### `/lib/auth.ts`
- NextAuth configuration
- Google OAuth provider setup
- Session and JWT callbacks
- Scope definitions for Calendar API access

#### `/types/next-auth.d.ts`
- TypeScript type definitions
- Extends NextAuth types to include accessToken

### Components

#### `/components/SessionProviderWrapper.tsx`
- Client-side wrapper for NextAuth SessionProvider
- Required for App Router compatibility

### Configuration Files

#### `package.json`
- Project dependencies
- Scripts (dev, build, start)
- Metadata

#### `tsconfig.json`
- TypeScript compiler options
- Path aliases (@/*)

#### `tailwind.config.ts`
- Tailwind CSS configuration
- Theme customization

#### `.env.local` (Not in git)
- Environment variables
- Secrets and API keys
- Must be created manually

#### `.env.example`
- Template for environment variables
- Safe to commit

## Key Features by File

### Phase 1: Authentication ✅
- **Files**: `lib/auth.ts`, `app/api/auth/[...nextauth]/route.ts`
- Google OAuth 2.0 integration
- Secure token storage

### Phase 2: Fetching Calendar Data ✅
- **Files**: `app/page.tsx`, `app/api/get-availability/route.ts`
- Date picker UI
- API integration with Google Calendar
- Freebusy query implementation

### Phase 3: Calculating & Displaying Availability ✅
- **Files**: `app/api/get-availability/route.ts`, `app/page.tsx`
- Availability algorithm (inverting busy blocks)
- Human-readable formatting
- Copy to clipboard feature

## Code Flow

1. **User visits app** → `app/page.tsx` renders
2. **User signs in** → `app/api/auth/[...nextauth]/route.ts` handles OAuth
3. **User selects dates** → State managed in `app/page.tsx`
4. **User clicks "Generate"** → POST request to `/api/get-availability`
5. **API fetches calendar data** → Uses Google Calendar API via `googleapis`
6. **API calculates availability** → `calculateAvailability()` function
7. **Results displayed** → Rendered in `app/page.tsx`
8. **User copies** → Clipboard API copies formatted text

## Environment Variables Required

```
NEXTAUTH_URL                # Application URL (http://localhost:3000)
NEXTAUTH_SECRET             # Secret for NextAuth (generate with openssl)
GOOGLE_CLIENT_ID            # From Google Cloud Console
GOOGLE_CLIENT_SECRET        # From Google Cloud Console
```

## Dependencies

### Production
- `next`: Next.js framework
- `react` & `react-dom`: React library
- `next-auth`: Authentication
- `googleapis`: Google API client
- `date-fns`: Date manipulation

### Development
- `typescript`: TypeScript support
- `tailwindcss`: Utility-first CSS
- `@types/*`: TypeScript definitions

## Next Steps

1. Configure Google Cloud Platform (see SETUP_GUIDE.md)
2. Create `.env.local` with your credentials
3. Run `npm run dev`
4. Test the application
5. Customize as needed

## Resources

- [Next.js Documentation](https://nextjs.org/docs)
- [NextAuth.js Documentation](https://next-auth.js.org/)
- [Google Calendar API Reference](https://developers.google.com/calendar/api/v3/reference)
- [Tailwind CSS Documentation](https://tailwindcss.com/docs)

