# Alter

Your second self. One screen: a living brain with seven lobes (Career, School, Ventures, Ideas, Money, Creative, Me) and one bar to talk or type. It reads your notes, picks the right AI, and does the job. Your notes live as plain Markdown in a **private GitHub repo** (your vault), so any AI can read them and nothing is locked to one company.

What you can say or send:
- **Anything on your mind.** It saves it, files it later, and lights up the part of your brain it touched.
- **An idea.** You get a verdict: Do it, Change it, or Drop it, and one next step.
- **A fact about you.** It adds it to About Me so no AI asks again.
- **School:** attach a PowerPoint, PDF or Word file and say "quiz me", "flashcards", "outline my essay", or "grade this like Professor X". It coaches. It does not write your assignments. Tell it what a professor said and it remembers for next time.
- **Morning brief:** opens on its own each morning. Today's events and dress codes, invites not on your calendar, your top 3, what's on your mind, and one push.
- **Links, TikToks, screenshots, screen recordings:** it clips and reads them.
- **"Map me to Target", "play SZA", "what song is this":** opens Apple Maps, YouTube Music or Shazam.
- **"Make a dashboard on X":** interactive dashboard plus a Tableau CSV and build guides.

Tap a dot to read a note. Tap a lobe to see everything in it.

The vault is the same folder Obsidian uses, so you can also open it in Obsidian, Claude Code, Codex or Gemini on a laptop.

## One-time setup (about 20 minutes)

1. **GitHub token:** GitHub > Settings > Developer settings > Fine-grained tokens > Generate. Repository access: *Only select repositories* > `my-brain-vault`. Permissions > Contents: **Read and write**. Copy it.
2. **Free Gemini key:** aistudio.google.com > Get API key > Create. Copy it.
3. **Claude key (second engine):** console.anthropic.com > API keys > Create. Copy it.
4. **Deploy:** vercel.com > sign in with GitHub > Add New > Project > import `my-brain-app` > **Environment Variables**, add:
   - `APP_PASSWORD` (anything long you'll remember)
   - `VAULT_REPO` = `onyxkyior/my-brain-vault`
   - `GITHUB_TOKEN` = step 1
   - `GEMINI_API_KEY` = step 2
   - `ANTHROPIC_API_KEY` = step 3
   - `TIMEZONE` = `America/Chicago`
   Then click **Deploy**.
5. **Phone:** open the Vercel link in Safari > Share > **Add to Home Screen**. (Samsung: Chrome menu > **Install app**.)
6. **Calendar (optional):** Google Calendar > Settings > your calendar > "Secret address in iCal format". Paste it in Alter > Settings > Calendar links > Save. (Outlook: Publish calendar > ICS link.)
7. **Siri:** Shortcuts app > New > "Open URLs" with your Alter link > name it "Open Alter". Say "Hey Siri, open Alter".

Optional env vars: `OPENAI_API_KEY`, `AI_ORDER` (e.g. `claude,gemini,openai`), `APP_NAME` (rename the app), `CALENDAR_ICS_URLS` (comma separated). After changing settings in Vercel, click **Redeploy**.

## Notes
- Subscriptions (Claude, ChatGPT, Gemini) don't include API keys. The free Gemini key is enough to run Alter. Claude and OpenAI keys are pay as you go.
- Free Gemini keys may let Google use what you send to improve its products. You chose to keep everything in the vault. If that changes, put Claude first with `AI_ORDER=claude,gemini`.
- No AI connected? It still saves everything and gives you "Copy for any chat".
- Tests: `npm test` (no network needed).
