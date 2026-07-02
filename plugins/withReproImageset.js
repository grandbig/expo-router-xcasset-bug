const { withDangerousMod } = require("expo/config-plugins");
const fs = require("fs");
const path = require("path");

/**
 * Registers two assets in the iOS asset catalog during prebuild so that both can be
 * referenced from `<NativeTabs.Trigger.Icon xcasset="..." />`:
 *
 *   - `reproImage`  : a normal image set (raster PNG) -> RENDERS with xcasset
 *   - `reproSymbol` : a custom SF Symbol set          -> BLANK with xcasset (the bug)
 *
 * Both compile cleanly (verified with actool). expo-router converts `xcasset` to
 * `{ uri: name }` (RCTImageLoader). RN's image loader can resolve a raster asset-catalog
 * image via that path, but NOT a symbol set, so the symbol icon is blank. The correct
 * path is `{ type: 'xcasset', name }` -> `[UIImage imageNamed:]`, which react-native-screens
 * already supports and works for both asset types.
 */
const copyDir = (src, dst) => {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src)) {
    fs.copyFileSync(path.join(src, entry), path.join(dst, entry));
  }
};

const withReproAssets = (config) =>
  withDangerousMod(config, [
    "ios",
    (cfg) => {
      const iosRoot = cfg.modRequest.platformProjectRoot;
      const projDir = fs
        .readdirSync(iosRoot)
        .find((d) => fs.existsSync(path.join(iosRoot, d, "Images.xcassets")));
      if (!projDir) {
        throw new Error("[withReproAssets] Images.xcassets not found");
      }
      const xcassets = path.join(iosRoot, projDir, "Images.xcassets");
      const projectRoot = cfg.modRequest.projectRoot;

      // 1) image set (raster) named "reproImage"
      const imgSet = path.join(xcassets, "reproImage.imageset");
      fs.mkdirSync(imgSet, { recursive: true });
      fs.copyFileSync(
        path.join(projectRoot, "assets/images/react-logo.png"),
        path.join(imgSet, "reproImage.png"),
      );
      fs.writeFileSync(
        path.join(imgSet, "Contents.json"),
        JSON.stringify(
          {
            images: [{ idiom: "universal", filename: "reproImage.png" }],
            info: { author: "xcode", version: 1 },
          },
          null,
          2,
        ) + "\n",
      );

      // 2) symbol set (custom SF Symbol) named "reproSymbol"
      copyDir(
        path.join(projectRoot, "assets/reproSymbol.symbolset"),
        path.join(xcassets, "reproSymbol.symbolset"),
      );

      return cfg;
    },
  ]);

module.exports = withReproAssets;
