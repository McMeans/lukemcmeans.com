// Shared monocart-coverage-reports options: which browser scripts and source
// files count toward the black-box gate.
module.exports = {
  name: 'Black-box coverage',
  outputDir: './coverage/blackbox',
  reports: ['console-details', 'json-summary'],
  cleanCache: false,
  // Only the app's own JS bundles, not inline scripts or third parties.
  entryFilter: (entry) => entry.url.includes('/_next/static/chunks/'),
  // Count our client code only: components/ and lib/, never node_modules.
  sourceFilter: (sourcePath) =>
    !sourcePath.includes('node_modules') && /(^|\/)(components|lib)\/[^/]+\.js$/.test(sourcePath),
};
