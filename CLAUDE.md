# Notes for AI assistants working on medscribe-prototype-api

The backend of the MedScribe AI pitch prototype. The website is `medscribe-prototype-web`. The real product is
`medscribe-api` and `medscribe.mobile`; this repo is a small demo, not the product. Founder: Onwuka Wisdom
Egwuchukwu, not a programmer; Windows, VS Code, PowerShell. Short numbered steps, one command per block, say which
folder, say what success looks like.

- This repo is PUBLIC. Never commit a key, a `.env`, a database file or anything about a real patient. Fake data only.
- The Groq key lives only in `.env` on the founder's computer. Never log request bodies, transcripts or emails.
- Never invent clinical details: an empty section says "Not stated".
- Ask the founder before adding a dependency or any outside service. Today the only dependency is `express`.
- `npm test` must pass.
- Update the README when behaviour changes.
- Commit under the founder's own name (Onwuka Wisdom) with no AI author or co-author line.
