# VinPost

Inventory in. Posts out.

VinPost is a local MVP web app for preparing dealership inventory posts. It helps import inventory from a Vincue/exported CSV or Excel file, review each vehicle, generate clean Facebook-ready post copy, and track where each vehicle has been posted.

This MVP does not automate Facebook Marketplace or Meta posting. It only prepares, organizes, and copies content for manual use.

## What It Does

- Uploads a CSV or Excel inventory export.
- Displays vehicles in a searchable inventory table.
- Tracks posting status for each vehicle.
- Flags vehicles that need photos.
- Blocks `Ready to post` until a vehicle has at least one real photo URL or uploaded photo.
- Generates varied, Facebook-safe post copy.
- Copies the generated post text to your clipboard.
- Persists data in local browser storage after refresh.

## Tech Stack

- Next.js
- React
- TypeScript
- Tailwind CSS
- Supabase shared storage
- Browser local storage fallback

Supabase is used for shared website storage. If Supabase environment variables are missing during local testing, VinPost falls back to browser local storage and shows a setup message.

## Run Locally

Install dependencies:

```bash
npm install
```

Start the app:

```bash
npm run dev
```

Then open:

```text
http://localhost:3000
```

## Supabase Setup

1. Create a Supabase project at `https://supabase.com`.
2. Open the Supabase SQL editor.
3. Run the SQL in `supabase/schema.sql`.
4. Copy `.env.example` to `.env.local`.
5. Fill in:

```bash
NEXT_PUBLIC_SUPABASE_URL=your_project_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
```

The service role key is used by server API routes. Do not expose it publicly outside server-side environment variables.

## API Routes

VinPost includes local API routes for shared storage:

- `GET /api/vehicles` - get vehicles
- `POST /api/vehicles` - import or save vehicles
- `PATCH /api/vehicles/[id]` - update one vehicle
- `DELETE /api/vehicles` - clear inventory
- `POST /api/import-vehicles` - import vehicles alias
- `DELETE /api/clear-inventory` - clear inventory alias
- `POST /api/find-listing` - find a safe matching public listing by VIN or stock number
- `POST /api/fetch-photos` - fetch photo URLs from a listing URL

## Deploy To Vercel

1. Push the project to GitHub.
2. Create a Vercel project from that repo.
3. Add the Supabase environment variables in Vercel Project Settings.
4. Deploy.
5. Open the deployed URL on your phone.
6. Use Safari share options to add VinPost to your iPhone home screen.

VinPost includes a basic web app manifest with the app name `VinPost` and tagline `Inventory in. Posts out.`

## Upload Inventory

1. Start the app.
2. Click `Upload CSV or Excel`.
3. Select your Vincue or dealership inventory export.
4. Review vehicles in the inventory table.
5. Open a vehicle, generate copy, add photos if needed, and update status.

Uploading a new file replaces the current local inventory list.

Supported formats:

- `.csv`
- `.xlsx`
- `.xls`

For Excel files, VinPost reads the first worksheet.

## Supported Columns

VinPost is flexible if some columns are missing. It looks for common column names like:

- Year
- Make
- Model
- Trim
- Mileage, Miles, Odometer
- Price, Internet Price, Sale Price, List Price, Asking Price
- VIN, VIN Number
- Stock number, Stock, Stock #
- Exterior color, Ext Color, Color
- Interior color, Int Color
- Engine
- Transmission, Trans
- Drivetrain, Drive Type
- Fuel type, Fuel
- Vehicle description, Description, Comments, Details
- Vehicle URL, URL, Link, VDP URL
- Photo URLs, Photo URL, Photos, Image URLs, Images, Picture URLs

Photo URL columns can include multiple links separated by commas, semicolons, pipes, or new lines.

## Posting Statuses

Each vehicle can be tracked as:

- Not posted
- Needs photos
- Needs review
- Ready to post
- Posted to personal page
- Posted to business page
- Posted to both

If both personal and business page are marked posted, VinPost automatically shows `Posted to both`.

## What Is Not Built Yet

- No automatic Facebook Marketplace posting.
- No Facebook or Meta rule bypassing.
- No login to Facebook.
- No browser automation for posting.
- No scheduling or auto-publishing.

## Future Roadmap

- Vincue direct integration
- Business page scheduling
- Personal page posting checklist
- Marketplace-safe manual posting workflow
- Image downloader
- AI photo review
- Duplicate post detection
- Lead tracking
- DriveCentric integration
