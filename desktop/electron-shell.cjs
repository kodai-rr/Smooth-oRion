const version = process.env.ORION_VERSION || require("../package.json").version;

module.exports = {
  appId: "studio.smoothorion.desktop",
  productName: "Smooth Orion",
  executableName: "SmoothOrion",
  asar: true,
  extraMetadata: {
    main: "desktop/shell.cjs",
    version,
  },
  directories: {
    output: "dist-installers",
    buildResources: "build",
  },
  files: [
    "desktop/shell.cjs",
    "desktop/preload.cjs",
    "desktop/serve.cjs",
    "desktop/release-check.cjs",
  ],
  extraResources: [
    { from: "shell/www", to: "www" },
  ],
  mac: {
    icon: "build/icon.icns",
    category: "public.app-category.entertainment",
    identity: null,
    target: ["dmg"],
    artifactName: "Smooth-Orion-mac-${arch}-${version}.${ext}",
  },
  win: {
    icon: "build/icon.ico",
    target: ["zip"],
    artifactName: "Smooth-Orion-windows-${version}.${ext}",
  },
  dmg: {
    title: "Smooth Orion ${version}",
  },
};
