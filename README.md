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
NativeTabs never emits that shape, so the asset-catalog path is unreachable.

Notably, expo-router itself **already emits the correct shape elsewhere**. The Stack toolbar
converter (`src/layouts/stack-utils/toolbar/shared.ts`) routes bottom-placement `xcasset`
icons through the native asset-catalog type, and only falls back to the image pipeline for
`src` (and non-bottom placements):

```ts
// Bottom placement xcasset uses native xcasset type
if ('xcasset' in iconComponentProps && isBottomPlacement) {
  return { type: 'xcasset', name: iconComponentProps.xcasset };
}
// Unified image path for src and xcasset (non-bottom)
```

So this is an inconsistency inside expo-router — NativeTabs was not updated to use the
asset-catalog path — rather than a missing capability in react-native-screens.

## Suggested fix

In `convertOptionsIconToScreensPropsIcon`, handle `xcasset` before the `src` branch,
mirroring the `sfSymbol` branch and the Stack toolbar converter above:

```ts
if (icon && 'xcasset' in icon && icon.xcasset) {
  const explicitRenderingMode = 'renderingMode' in icon ? icon.renderingMode : undefined;
  if (!explicitRenderingMode) {
    return { type: 'xcasset', name: icon.xcasset };
  }
  // An explicit renderingMode still falls through to the image pipeline below,
  // which is the only path that can force template/original today.
}
```

No react-native-screens change is required.

### Verified behavior (iOS 26 simulator, patched `expo-router` in `node_modules`)

| | before | after |
| --- | --- | --- |
| `xcasset="reproSymbol"` (symbol set) | blank, `Could not find image .../reproSymbol.png` | **renders**, warning gone |
| `xcasset="reproImage"` (image set) | renders in its original colors | renders, **tinted by the tab bar tint color** |

`selectedIcon` uses the same converter, so `xcasset={{ default, selected }}` works too.

### Backwards-compatibility note

The one behavior change is the image-set tint above, and it is worth calling out explicitly.

Today `xcasset` shares the `src` pipeline, where the rendering mode is decided in JS
(`renderingMode ?? (iconColor !== undefined ? 'template' : 'original')`) and applied natively
via `imageWithRenderingMode:`. Since `renderingMode` is only part of the `src` variant of
`SymbolOrImageSource`, an `xcasset` icon without `iconColor` currently ends up as
`UIImageRenderingModeAlwaysOriginal`.

With the fix, `[UIImage imageNamed:]` returns the image with the rendering mode declared in
the asset catalog ("Render As"), and UIKit renders tab bar item images as templates by
default. A multicolor PNG image set used without `iconColor` will therefore be tinted instead
of keeping its own colors. That is UIKit's normal behavior for asset-catalog images, and it
can be restored by setting **Render As: Original Image** on the image set — but it is a
visible change for existing users, so it probably deserves a changelog entry.

If an explicit JS-side override is wanted later, `PlatformIconIOSXcasset` in
react-native-screens would need a `renderingMode` field (it is `{ type, name }` today). That
is a follow-up, not a prerequisite for this fix.
