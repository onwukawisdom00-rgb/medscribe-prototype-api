const os = require('os');
const config = require('./config');
const groq = require('./groq');
const app = require('./app');
const { ensureDemoDoctor } = require('./demo');

// SEED_DEMO=1 (free hosting): make sure the fake demo doctor exists after every restart.
const ready = process.env.SEED_DEMO === '1' ? ensureDemoDoctor() : Promise.resolve();

ready.then(() => app.listen(config.port, '0.0.0.0', () => {
  console.log(`MedScribe prototype API is running on port ${config.port}.`);
  console.log(groq.isConfigured()
    ? 'Groq key found: real transcription and notes are on.'
    : 'No Groq key set: only sample mode will work. Add GROQ_API_KEY to the .env file for real AI.');
  if (config.webDist) {
    const addresses = Object.values(os.networkInterfaces()).flat()
      .filter((a) => a && a.family === 'IPv4' && !a.internal).map((a) => a.address);
    console.log(`Open on this computer: http://localhost:${config.port}`);
    for (const a of addresses) console.log(`Open on a phone on the same Wi-Fi: http://${a}:${config.port}`);
  }
}));
