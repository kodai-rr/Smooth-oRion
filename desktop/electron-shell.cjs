const version = process.env.ORION_VERSION || require("../package.json").version;
const signed = Boolean(process.env.CSC_LINK && process.env.CSC_KEY_PASSWORD);

module.exports = {
  appId: "studio.smoothorion.desktop",
  productName: "Smooth Orion",
  copyright: "Copyright © 2026 Kodai-rr, Zyntrex Studios Ltd",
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
  publish: [{ provider: "github", owner: "kodai-rr", repo: "Smooth-oRion" }],
  files: [
    "desktop/shell.cjs",
    "desktop/preload.cjs",
    "desktop/serve.cjs",
    "desktop/release-check.cjs",
    "node_modules/electron-updater/**",
    "node_modules/builder-util-runtime/**",
    "node_modules/fs-extra/**",
    "node_modules/graceful-fs/**",
    "node_modules/jsonfile/**",
    "node_modules/universalify/**",
    "node_modules/js-yaml/**",
    "node_modules/argparse/**",
    "node_modules/lazy-val/**",
    "node_modules/lodash.escaperegexp/**",
    "node_modules/lodash.isequal/**",
    "node_modules/semver/**",
    "node_modules/tiny-typed-emitter/**",
    "node_modules/sax/**",
    "node_modules/debug/**",
    "node_modules/ms/**",
  ],
  extraResources: [
    { from: "shell/www", to: "www" },
    { from: "LICENSE", to: "LICENSE" },
    { from: "THIRD_PARTY_NOTICES.md", to: "THIRD_PARTY_NOTICES.md" },
    { from: "NOTICE", to: "NOTICE" },
  ],
  mac: {
    icon: "build/icon.icns",
    category: "public.app-category.entertainment",
    target: ["dmg", "zip"],
    artifactName: "Smooth-Orion-mac-${arch}-${version}.${ext}",
    // Sign the whole bundle. A linker signature is not sealed, so macOS
    // calls the downloaded app damaged and offers to move it to the Trash.
    sign: true,
    hardenedRuntime: true,
    gatekeeperAssess: false,
    entitlements: "build/entitlements.mac.plist",
    entitlementsInherit: "build/entitlements.mac.plist",
    extendInfo: {
      NSCameraUsageDescription: "Smooth Orion uses the camera for video calls.",
      NSMicrophoneUsageDescription: "Smooth Orion uses the microphone for voice and video calls.",
    },
  },
  win: {
    icon: "build/icon.ico",
    // The installed app refuses an update unless this name is in the signature.
    // An unsigned build must not advertise a publisher, or every update is rejected.
    verifyUpdateCodeSignature: signed,
    forceCodeSigning: signed,
    signtoolOptions: {
      publisherName: signed ? "Zyntrex Studios Ltd" : null,
    },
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
