// Makes one demo doctor so you can sign in straight away. Everything here is fake.
const { ensureDemoDoctor, EMAIL, PASSWORD } = require('../src/demo');

ensureDemoDoctor().then((made) => {
  console.log(made ? `Created the demo doctor. Sign in with: ${EMAIL} / ${PASSWORD}`
    : `The demo doctor already exists: ${EMAIL} / ${PASSWORD}`);
});
