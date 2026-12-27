const path = require("node:path");
const version = process.env.ORION_VERSION || require("../package.json").version;
const signed = Boolean(process.env.CSC_LINK && process.env.CSC_KEY_PASSWORD);
const appleNotarized = signed && (
  Boolean(process.env.APPLE_ID && process.env.APPLE_APP_SPECIFIC_PASSWORD && process.env.APPLE_TEAM_ID)
  || Boolean(process.env.APPLE_API_KEY && process.env.APPLE_API_KEY_ID && process.env.APPLE_API_ISSUER)
);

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
    "desktop/identity-store.cjs",
    "desktop/address-seal.cjs",
    "desktop/serve.cjs",
    "desktop/release-check.cjs",
    "desktop/windows-restart.cjs",
    "node_modules/@noble/ciphers/**",
    "node_modules/@noble/hashes/**",
    "node_modules/@noble/curves/**",
    "node_modules/@noble/curves/node_modules/@noble/hashes/**",
    "node_modules/@noble/post-quantum/**",
    "node_modules/@noble/post-quantum/node_modules/@noble/ciphers/**",
    "node_modules/@noble/post-quantum/node_modules/@noble/hashes/**",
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
    target: [{ target: "dmg", arch: ["arm64"] }],
    artifactName: "Smooth-Orion-apple-silicon-${version}.${ext}",
    // Leave the app unsigned unless a Developer ID notarization is present.
    // A linker or ad-hoc seal is what makes macOS call a downloaded app damaged.
    ...(appleNotarized ? {} : { identity: null }),
    hardenedRuntime: appleNotarized,
    gatekeeperAssess: false,
    notarize: appleNotarized,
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
    title: "Smooth Orion ${version} for Apple silicon",
  },
  afterPack: sealFuses,
};

async function sealFuses(context) {
  const { flipFuses, FuseVersion, FuseV1Options } = require("@electron/fuses");
  const ext = context.electronPlatformName === "darwin" ? ".app" : context.electronPlatformName === "win32" ? ".exe" : "";
  await flipFuses(path.join(context.appOutDir, `${context.packager.appInfo.productFilename}${ext}`), {
    version: FuseVersion.V1,
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableCookieEncryption]: true,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    [FuseV1Options.OnlyLoadAppFromAsar]: true,
    [FuseV1Options.GrantFileProtocolExtraPrivileges]: false,
  });
}
