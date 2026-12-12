# My Brain (app)

A tiny web app you can open on any phone, tablet or computer. It saves your thoughts as plain Markdown notes in a **private GitHub repo** (your "vault"), and uses whichever AI you've connected to sort them. If no AI is connected, it still saves everything, and gives you a "Copy for any chat" button so you can paste into ChatGPT, Claude or Gemini.

- **Dump:** type or dictate a thought. Works offline; it syncs when you're back online.
- **Sort my inbox:** the AI turns dumps into idea notes, updates your Now list, and archives the originals (nothing is deleted).
- **Now:** your top 3.
- **Notes:** browse and add to any note.
- **Ask:** ask your brain questions; it answers from your notes.
- **Wins:** log wins; turn them into a review, brag doc or resume bullets.
- **Search by meaning + Graph:** find notes by idea (free Gemini embeddings; word search if no key) and see notes as connected dots, with dashed lines for connections the AI noticed.
- **Dash:** name any topic and get an interactive dashboard (practice data or your own CSV), insights and recommendations, a Tableau-ready CSV, and Tableau + Alteryx build guides. Saved to `02 Projects/Dashboards/`.
- **Setup:** see which AI is connected.

The vault is the same folder Obsidian uses, so you can also open it in Obsidian, Claude Code, Codex or Gemini on a laptop. The app is just one window into it.

## One-time setup (about 20 minutes)

1. **Vault repo:** a private GitHub repo with the starter vault in it (e.g. `my-brain-vault`).
2. **GitHub token:** GitHub → Settings → Developer settings → Fine-grained tokens → Generate. Repository access: *Only select repositories* → your vault. Permissions → Contents: **Read and write**. Copy it.
3. **Free Gemini key:** aistudio.google.com → Get API key → Create. Copy it.
4. **Deploy:** vercel.com → sign in with GitHub → Add New → Project → import this repo → open **Environment Variables** and add:
   - `APP_PASSWORD` (anything long you'll remember)
   - `VAULT_REPO` = `your-github-name/my-brain-vault`
   - `GITHUB_TOKEN` = the token from step 2
   - `GEMINI_API_KEY` = the key from step 3
   - `TIMEZONE` = e.g. `America/New_York`
   Then click **Deploy**.
5. **Phone:** open the Vercel link in Safari → Share → **Add to Home Screen**. (Android/Samsung: Chrome menu → **Install app**.)

Optional: add `ANTHROPIC_API_KEY` and/or `OPENAI_API_KEY` later. Change `AI_ORDER` (e.g. `claude,gemini,openai`) to pick who goes first. After changing settings in Vercel, click **Redeploy**.

## Notes
- Your Claude/ChatGPT/Gemini *subscriptions* don't include API keys. The free Gemini key is enough to run this. Claude and OpenAI keys are pay-as-you-go (usually a few dollars a month for one person).
- Free Gemini keys may let Google use what you send to improve its products. Don't put passwords or very private things in notes you sort with it.
- Tests: `npm test` (no network needed).
