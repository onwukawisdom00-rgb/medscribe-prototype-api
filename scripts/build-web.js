// For a free host: fetch the website (a separate public repo) and build it, so one server
// can serve both. Run with `npm run build-web`. Nothing secret is involved.
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const repo = process.env.WEB_REPO || 'https://github.com/onwukawisdom00-rgb/medscribe-prototype-web.git';
const dir = path.join(__dirname, '..', 'web');
const run = (cmd, cwd) => execSync(cmd, { cwd, stdio: 'inherit' });

fs.rmSync(dir, { recursive: true, force: true });
run(`git clone --depth 1 ${repo} web`, path.join(__dirname, '..'));
run('npm install --include=dev', dir);
run('npm run build', dir);
console.log('Website built in web/dist');
