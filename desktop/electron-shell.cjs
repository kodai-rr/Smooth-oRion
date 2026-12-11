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
    target: [
      { target: "zip", arch: ["x64"] },
      { target: "nsis", arch: ["x64"] },
    ],
    artifactName: "Smooth-Orion-windows-${version}.${ext}",
  },
  nsis: {
    oneClick: false,
    perMachine: false,
    allowToChangeInstallationDirectory: true,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    shortcutName: "Smooth Orion",
    deleteAppDataOnUninstall: false,
    artifactName: "Smooth-Orion-windows-x64-${version}.exe",
  },
  dmg: {
    title: "Smooth Orion ${version}",
  },
};
