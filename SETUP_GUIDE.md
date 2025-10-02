# Quick Setup Guide

Follow these steps to get your Google Calendar Availability Generator up and running.

## Step-by-Step Setup

### 1. Install Dependencies ✅

Already done! Dependencies are installed.

### 2. Set Up Google Cloud Platform

#### A. Create a New Project
1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Click the project dropdown at the top
3. Click "New Project"
4. Name it "Calendar Availability" (or your preferred name)
5. Click "Create"

#### B. Enable Google Calendar API
1. In the left sidebar, go to **APIs & Services** > **Library**
2. Search for "Google Calendar API"
3. Click on it and press **Enable**

#### C. Configure OAuth Consent Screen
1. Go to **APIs & Services** > **OAuth consent screen**
2. Select **External** (unless you have Google Workspace)
3. Click **Create**
4. Fill in the required fields:
   - **App name**: Calendar Availability Generator
   - **User support email**: Your email
   - **Developer contact email**: Your email
5. Click **Save and Continue**
6. On the Scopes page, click **Add or Remove Scopes**
7. Manually add this scope: `https://www.googleapis.com/auth/calendar.readonly`
8. Click **Update** then **Save and Continue**
9. On the Test Users page, click **Add Users**
10. Add your Google email address
11. Click **Save and Continue**
12. Review and click **Back to Dashboard**

#### D. Create OAuth 2.0 Credentials
1. Go to **APIs & Services** > **Credentials**
2. Click **Create Credentials** > **OAuth 2.0 Client ID**
3. If prompted to configure consent screen, go back to step C
4. Choose **Web application** as application type
5. Name it "Calendar Availability Web Client"
6. Under **Authorized redirect URIs**, click **Add URI**
7. Add: `http://localhost:3000/api/auth/callback/google`
8. Click **Create**
9. A popup will show your **Client ID** and **Client Secret**
10. **Copy both values** (you'll need them next)

### 3. Configure Environment Variables

#### Generate NextAuth Secret
Run this command in your terminal:
```bash
openssl rand -base64 32
```
Copy the output.

#### Create .env.local File
1. In your project root, you should already have a `.env.local` file
2. Open it and replace the placeholder values:

```env
NEXTAUTH_URL=http://localhost:3000
NEXTAUTH_SECRET=paste-the-output-from-openssl-command-here
GOOGLE_CLIENT_ID=paste-your-client-id-here
GOOGLE_CLIENT_SECRET=paste-your-client-secret-here
```

3. Save the file

### 4. Run the Application

```bash
npm run dev
```

### 5. Test the Application

1. Open [http://localhost:3000](http://localhost:3000) in your browser
2. Click "Sign in with Google"
3. Authorize the application (you may see a warning since it's in test mode - that's normal)
4. Select a date range
5. Click "Generate Availability"
6. See your available time slots!

## Troubleshooting

### "Access blocked: Calendar Availability Generator has not completed the Google verification process"

This happens because your app is in testing mode. Solution:
1. Make sure you added yourself as a test user (Step 2C, item 9-10)
2. Or click "Advanced" > "Go to Calendar Availability Generator (unsafe)" on the warning screen

### "Error 400: redirect_uri_mismatch"

Your redirect URI doesn't match:
1. Go back to Google Cloud Console > Credentials
2. Edit your OAuth 2.0 Client
3. Make sure the redirect URI is exactly: `http://localhost:3000/api/auth/callback/google`
4. Save and try again

### "Unauthorized - Please sign in"

1. Check that your `.env.local` file has all values filled in
2. Restart the development server (`npm run dev`)
3. Clear your browser cookies for localhost
4. Sign in again

### No Events Showing

1. Make sure you have events in your primary Google Calendar
2. Check that the date range includes days with events
3. Verify your working hours (9 AM - 5 PM) overlap with event times

## Next Steps

Once everything is working:

1. **Customize Working Hours**: Edit `app/api/get-availability/route.ts`
2. **Customize Styling**: Modify `app/page.tsx` and Tailwind classes
3. **Deploy**: When ready to deploy, update the redirect URI in Google Cloud Console to match your production URL

## Need Help?

Check the main [README.md](./README.md) for more detailed information.

