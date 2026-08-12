module.exports = {
  "sourceDir": "dist-firefox",
  "artifactsDir": "web-ext-artifacts",
  "build": {
    "overwriteDest": true
  },
  "run": {
    "firefox": "firefox"
  },
  "ignoreFiles": [
    "**/*.map",
    ".winnow-firefox"
  ]
};
