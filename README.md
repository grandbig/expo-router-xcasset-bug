# expo-router NativeTabs `xcasset` icon does not render a **symbol set** on iOS

Minimal reproduction for a bug in `expo-router/unstable-native-tabs`: on iOS, a tab icon
declared with the **`xcasset`** prop renders an **image set** (raster) but is **blank** for
a **symbol set** (custom SF Symbol), even though the symbol is registered in the asset
catalog and compiles correctly.

This repo is a stripped-down `create-expo-app` project: two trivial screens, `NativeTabs`
with two `xcasset` icons, and a tiny config plugin that registers both an image set and a
symbol set in the iOS asset catalog.

## Versions

- expo `~57.0.1`, expo-router `~57.0.2`, react-native `0.86.0`, react-native-screens `4.25.2`
- (Also present on expo-router `main` and SDK 56 / expo-router `56.2.x`.)

## Steps to reproduce

1. `npm install`
2. `npx expo prebuild -p ios` (runs `plugins/withReproImageset`, which adds
   `reproImage.imageset` and `reproSymbol.symbolset` to `ios/<proj>/Images.xcassets`)
3. `rm -rf ~/Library/Developer/Xcode/DerivedData/exporouterxcassetbug-*` (ensure a clean
   asset-catalog compile)
4. `npx expo run:ios` (iOS Simulator is fine — no signing needed)

Two tabs (`src/app/_layout.tsx`), both using `xcasset`:

- **Image set** — `xcasset="reproImage"` (image set / raster) → **renders**
- **Symbol set** — `xcasset="reproSymbol"` (custom SF Symbol set) → **blank**

## Expected

`xcasset` renders the referenced asset-catalog entry, as documented
(https://docs.expo.dev/router/advanced/native-tabs/). This should include symbol sets, which
are valid asset-catalog images.

## Actual

The "Symbol set" tab icon is blank. Metro logs:

```
WARN  Could not find image file://.../<App>.app/reproSymbol.png
```

i.e. `xcasset` is resolved as an image **file** (`reproSymbol.png`) via `RCTImageLoader`,
not via the asset catalog (`[UIImage imageNamed:]`). RN's file/uri loader can resolve a
raster image set, but not a symbol set.

## Root cause

`packages/expo-router/src/native-tabs/utils/optionsIconConverter.ios.ts`
→ `convertOptionsIconToScreensPropsIcon` maps `xcasset` to an image source `uri`:

```ts
const imageSource =
  'xcasset' in icon && icon.xcasset ? { uri: icon.xcasset } : icon.src;
// -> returns { type: 'templateSource' | 'imageSource', ...: imageSource }
```

That `{ uri: 'reproSymbol' }` goes through `RCTImageLoader` (file lookup) in
react-native-screens, which cannot produce a symbol image.

react-native-screens **already supports** a dedicated asset-catalog icon type:
`parseIconToNativeProps` (TabsScreen.ios) accepts `{ type: 'xcasset', name }`, which maps to
native `RNSTabsIconTypeXcasset` → `[UIImage imageNamed:]`
(`RNSTabBarAppearanceCoordinator.mm`) and works for both image sets and symbol sets.
expo-router never emits that shape, so the asset-catalog path is unreachable.

## Suggested fix

In `convertOptionsIconToScreensPropsIcon`, handle `xcasset` before the `src` branch,
mirroring the `sfSymbol` branch:

```ts
if (icon && 'xcasset' in icon && icon.xcasset) {
  return { type: 'xcasset', name: icon.xcasset };
}
```

Verified locally (via a patched expo-router): with this change the symbol set renders and
tints via `iconColor`. `selectedIcon` uses the same converter, so
`xcasset={{ default, selected }}` works too.
