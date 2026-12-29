# MedScribe AI prototype: backend

A working demo of MedScribe AI's flow for the pitch: a doctor signs in, picks a patient, records a ward round,
and gets a SOAP note to edit and approve. The website is in `medscribe-prototype-web`.

**Everything here is fake data. This is a demo, not the real product, and not for real patients.**

## What it does

1. Sign up and sign in (passwords are hashed; each doctor sees only their own patients).
2. Patients: add, search, open. A new doctor starts with three made-up demo patients.
3. A recording is sent here; Groq turns the speech into text.
4. Nigerian Pidgin becomes clinical English using the doctor's own glossary (editable).
5. Names, phone numbers and ID numbers are removed, then Groq writes a SOAP note.
   Anything not said in the recording is written as **Not stated**. Nothing is invented.
6. The doctor edits the note and approves it. It is saved in the patient's history.
7. If a call fails, the recording is not lost (the website keeps it on the phone until the server has it).
8. **Sample mode** is a clearly labelled backup for when there is no internet or no Groq key. It uses made-up
   ward rounds. The Pidgin step still really runs on them.

Audio is never stored here. It is passed to Groq and thrown away.

## Run it on your computer (Windows, PowerShell)

You need Node.js 22.13 or newer (`node -v` shows it). There is nothing else to install: the database is built into Node.

1. In this folder, install:

```powershell
npm install
```

2. Make your settings file:

```powershell
copy .env.example .env
```

3. Open `.env` and put your Groq key after `GROQ_API_KEY=`. **Never share this file or commit it.**
   Leave it empty to use sample mode only.

4. Make a demo doctor (optional, so you can sign in without signing up):

```powershell
npm run seed
```

   It signs in with `demo@example.com` and `Demo-Pass-2027` (fake, local only).

5. Start it:

```powershell
npm start
```

   Success: it says the API is running on port 3001 and whether a Groq key was found.

Then set up the website from the `medscribe-prototype-web` repo (its README explains the phone steps).

## Tests

```powershell
npm test
```

They run the real server against a pretend Groq, so they need no key and no internet. The tests cover sign-up and
sign-in, each doctor seeing only their own patients, the whole record-to-approved-note flow, "Not stated",
removal of names and numbers before the AI call, retries after a failed call, silence, typed text and sample mode.
They have **not** been run against the real Groq: that needs your key.

## Settings (`.env`)

| Name | Meaning |
|---|---|
| `GROQ_API_KEY` | Your Groq key. Stays on your computer. |
| `GROQ_STT_MODEL` | Speech-to-text model (default `whisper-large-v3`). |
| `GROQ_LLM_MODEL` | Note-writing model (default `openai/gpt-oss-120b`). |
| `PORT` | Default 3001. |
| `WEB_DIST` | Optional: path to the built website (`../medscribe-prototype-web/dist`) so this one server serves everything. |

## Notes

- Sign-in uses a token in a header, valid for 7 days. The database file is `data/prototype.db` (not committed).
- This prototype keeps one glossary per doctor, copied from the main MedScribe glossary when they sign up.
- Not built (on purpose, it is a prototype): email verification, password reset, payments, backups, a hosted version.

## Free online link (Render), so it works without your laptop

`render.yaml` in this repo sets up one free Render service that serves the website and the backend on one `https`
address (so the phone microphone works too).

1. On render.com sign in with GitHub, choose **New > Blueprint**, pick this repository, and apply.
2. When it asks for `GROQ_API_KEY`, paste your key there (Render's own page, never in GitHub).
3. Wait for the first deploy (a few minutes). Your link is `https://medscribe-prototype-xxxx.onrender.com`.

Things to know about the free plan:
- It **sleeps after 15 minutes** without visitors. Open the link about 5 minutes before the pitch and wait for the page.
- It **forgets its files whenever it restarts**, so accounts and notes you make are lost. The fake demo doctor
  (`demo@example.com` / `Demo-Pass-2027`, 3 demo patients) is recreated at every start (`SEED_DEMO=1`).
- Fake data only. Do not share the link beyond the pitch: anyone with it can use your Groq key's quota.
