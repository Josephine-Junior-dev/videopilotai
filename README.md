# VideoPilot AI
Mobile-friendly video creation and advertising studio.

## Setup
1. Enable GitHub Pages: Settings → Pages → Deploy from branch → main → /root.
2. Run `supabase/videopilot_schema.sql` in the SQL Editor of the existing **Garage Operations** Supabase project.
3. `config.js` uses that project's browser-safe publishable key. Never add a service-role key to frontend files.

## Working now
- Supabase email/password sign-up and sign-in.
- User-isolated project and brand-kit records.
- Five trial credits provisioned at signup.
- Ad-copy draft helper.
- Browser-side canvas video rendering and WebM download.
- Project save/list/open and brand-kit save.

## Not yet connected — do not market as live
- Hosted AI text-to-video / image-to-video model.
- AI voice generation.
- M-Pesa/card checkout and paid credit top-ups.
- Secure server-side credit deduction and provider job orchestration.

The current renderer creates a motion-graphic advert from text and an optional image. It does not call an external generative-video model. Provider API keys belong in Supabase Edge Function secrets, never browser JavaScript.
