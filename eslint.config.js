// Detecta identificadores sin definir en los scripts de la aplicación.
const globals = require('globals');

module.exports = [{
  files: ['theme.js', 'app.js', 'avisos.js', 'service-worker.js', 'offline-download.js'],
  languageOptions: {
    ecmaVersion: 2022,
    sourceType: 'script',
    globals: { ...globals.browser, ...globals.serviceworker }
  },
  rules: {
    'no-undef': 'error'
  }
}];
