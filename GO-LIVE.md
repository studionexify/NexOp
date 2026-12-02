# Put NexOp live (about 10 minutes, no coding)

NexOp (Emerald inside the new NexOp screen) is now in the `app` folder of this repository, on branch `claude/quirky-euler-mogptj`.
Your current Emerald site is not touched: this creates a second, separate site called `nexop`.

## 1. Create the site on Cloudflare
1. Go to https://dash.cloudflare.com and sign in.
2. Left menu: **Workers & Pages** → **Create** → **Import a repository** (or "Connect to Git").
3. Choose GitHub, then the repository **studionexify/NexOp**.
4. Fill in the form exactly like this:
   - **Project name:** `nexop`
   - **Production branch:** `claude/quirky-euler-mogptj`
   - **Root directory (path):** `app`
   - **Build command:** `npm ci && npm run build`
   - **Deploy command:** `npx wrangler deploy`
5. Open **Variables and secrets** and add these (copy the values from your existing `emerald-2-0` project: Workers & Pages → emerald-2-0 → Settings → Variables and secrets / Build):
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `NEXDER_TICKET_KEY` (as a *secret*; only needed for Nexder downloads)
   If you do not add the two `VITE_` values, NexOp still works but data will not sync to the cloud.
6. Click **Save and Deploy**. Wait until it says the deployment succeeded, then open the link it shows (it ends in `.workers.dev`).

## 2. Install it on your Windows computer
1. Open that link in **Google Chrome**.
2. Click **Install app** (top right of the page) or the small install icon at the right end of Chrome's address bar.
3. NexOp opens in its own window and appears in the Start menu. After the first load the chip at the top right says **Offline ready**.

## 3. Updates
Nothing to download. When we change NexOp and push it, Cloudflare rebuilds it and the installed app updates itself in the background (applied when you reopen it, or after the window has been idle for a minute, or when you click "Restart now").

## Not included yet
NexSpiro, Render Engine and Model Maker show as "planned". NexSpiro is built and tested but lives in its own repository, so it still has to be connected.
