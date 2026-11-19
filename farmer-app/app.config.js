const fs = require("node:fs");
const path = require("node:path");

const expo = require("./app.json").expo;

if (fs.existsSync(path.resolve(__dirname, "google-services.json"))) {
  expo.android = { googleServicesFile: "./google-services.json" };
}
if (fs.existsSync(path.resolve(__dirname, "GoogleService-Info.plist"))) {
  expo.ios = { googleServicesFile: "./GoogleService-Info.plist" };
}

module.exports = { expo };
