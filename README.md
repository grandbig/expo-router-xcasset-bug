# expo-router NativeTabs cannot render a **custom symbol** (symbol set) on iOS

Minimal reproduction for a gap in `expo-router/unstable-native-tabs`: on iOS, there is no way
to use a **custom SF Symbol** (a `.symbolset` in the asset catalog) as a tab icon. The
`xcasset` prop — the only prop that points at the asset catalog — renders an **image set**
(raster) but is **blank** for a **symbol set**, even though the symbol is registered in the
catalog and compiles correctly.

This repo is a stripped-down `create-expo-app` project: two trivial screens, `NativeTabs`
with two asset-catalog icons, and a tiny config plugin that registers both an image set and a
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

Two tabs (`src/app/_layout.tsx`):

- **Image set** — `xcasset="reproImage"` (image set / raster) → **renders**
- **Symbol set** — `xcasset="reproSymbol"` (custom SF Symbol set) → **blank**

## Expected

A custom symbol registered in the asset catalog can be used as a `NativeTabs` icon, the same
way a system SF Symbol can via `sf`.

## Actual

The "Symbol set" tab icon is blank. Metro logs:

```
WARN  Could not find image file://.../<App>.app/reproSymbol.png
```

i.e. `xcasset` is resolved as an image **file** (`reproSymbol.png`) via `RCTImageLoader`,
not via the asset catalog (`[UIImage imageNamed:]`). RN's file/uri loader can resolve a
raster image set, but not a symbol set. No other prop can reach a custom symbol either:
`sf` is typed as `SFSymbol` (a literal union of system symbol names) and maps to
`[UIImage systemImageNamed:]`, which returns nil for custom symbols.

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

expo-router itself **already emits the correct shape elsewhere**: the Stack toolbar converter
(`src/layouts/stack-utils/toolbar/shared.ts`) routes bottom-placement `xcasset` icons through
the native asset-catalog type, and only falls back to the image pipeline for `src` (and
non-bottom placements). So no react-native-screens change is required — only NativeTabs needs
a way to reach that path.

## Suggested fix — a dedicated `customSymbol` prop

Custom symbols and raster images have different rendering semantics, and the JS side cannot
tell a `.symbolset` from an `.imageset` by name alone. Rather than re-routing `xcasset`
(which would change how existing raster icons are rendered — see below), add a prop that is
explicit about the intent, mirroring `sf`:

```ts
// src/native-tabs/common/elements.tsx
export interface CustomSymbolIcon {
  /**
   * The name of a custom symbol (symbol set) in the iOS asset catalog.
   *
   * Unlike `sf`, which resolves a system SF Symbol via `[UIImage systemImageNamed:]`,
   * this resolves a symbol registered in the asset catalog via `[UIImage imageNamed:]`.
   *
   * @platform iOS
   */
  customSymbol?: string | { default?: string; selected: string };
}

export type NativeTabsTriggerIconProps = { selectedColor?: ColorValue } & (
  | (SFSymbolIcon & DrawableIcon)
  | (SFSymbolIcon & MaterialIcon)
  | (SFSymbolIcon & SrcIcon)
  | (CustomSymbolIcon & DrawableIcon)   // added
  | (CustomSymbolIcon & MaterialIcon)   // added
  | (CustomSymbolIcon & SrcIcon)        // added
  | (XcassetIcon & DrawableIcon)
  | (XcassetIcon & MaterialIcon)
  | (XcassetIcon & SrcIcon)
  | (MaterialIcon & SrcIcon)
  | (DrawableIcon & SrcIcon)
  | SrcIcon
);
```

```ts
// src/native-tabs/types.ts        -> SymbolOrImageSource: add `customSymbol?: string`
// src/native-tabs/utils/icon.ts   -> AwaitedIcon:         add `customSymbol?: string`
```

```ts
// src/native-tabs/utils/optionsIconConverter.ios.ts

export function appendIconOptions(options: NativeTabOptions, props: NativeTabsTriggerIconProps) {
  if ('sf' in props && props.sf) {
    // ...unchanged
  } else if ('customSymbol' in props && props.customSymbol) {   // added
    if (typeof props.customSymbol === 'string') {
      options.icon = { customSymbol: props.customSymbol };
      options.selectedIcon = undefined;
    } else {
      options.icon = props.customSymbol.default
        ? { customSymbol: props.customSymbol.default }
        : undefined;
      options.selectedIcon = props.customSymbol.selected
        ? { customSymbol: props.customSymbol.selected }
        : undefined;
    }
  } else if ('xcasset' in props && props.xcasset) {
    // ...unchanged
  } else if ('src' in props && props.src) {
    applyIconSrcOptions(options, props);
  }
  applySelectedColor(options, props.selectedColor);
}

export function convertOptionsIconToScreensPropsIcon(icon, iconColor) {
  if (icon && 'sf' in icon && icon.sf) {
    return { type: 'sfSymbol', name: icon.sf };            // [UIImage systemImageNamed:]
  }
  if (icon && 'customSymbol' in icon && icon.customSymbol) {   // added
    return { type: 'xcasset', name: icon.customSymbol };   // [UIImage imageNamed:]
  }
  if (icon && (('xcasset' in icon && icon.xcasset) || ('src' in icon && icon.src))) {
    // ...unchanged — raster image sets and `src` keep the existing image pipeline
  }
  return undefined;
}
```

Usage:

```tsx
<NativeTabs.Trigger name="explore">
  <NativeTabs.Trigger.Label>Symbol set</NativeTabs.Trigger.Label>
  <NativeTabs.Trigger.Icon customSymbol="reproSymbol" />
</NativeTabs.Trigger>
```

The existing `xcasset` and `src` branches are untouched, so raster icons keep their current
rendering exactly. Android needs no change (its converter only reads `drawable` / `md` /
`src`), and neither does react-native-screens. The union shape also makes `sf` and
`customSymbol` mutually exclusive at compile time. `selectedIcon` works through the same
converter, so `customSymbol={{ default, selected }}` is supported.

The prop name is a proposal — `customSf`, `symbolSet` (Xcode's term) or similar would work
just as well.

### Verified behavior (iOS 26 simulator, patched `expo-router` in `node_modules`)

The patch used is in [`patches/expo-router-custom-symbol.patch`](patches/expo-router-custom-symbol.patch).

| | before | after |
| --- | --- | --- |
| symbol set | `xcasset="reproSymbol"` → blank, `Could not find image .../reproSymbol.png` | `customSymbol="reproSymbol"` → **renders**, warning gone, tints with `iconColor` |
| image set | `xcasset="reproImage"` → renders in its original colors | `xcasset="reproImage"` → **unchanged** |

`npx tsc --noEmit` passes with the new prop.

## Alternative considered: routing `xcasset` through the native asset-catalog type

The smaller-looking fix is to make `xcasset` itself emit `{ type: 'xcasset', name }`. It does
fix the symbol set, but it is **not backwards compatible for raster icons**, which is why the
dedicated prop above is proposed instead.

Today `xcasset` shares the `src` pipeline, where the rendering mode is decided in JS
(`renderingMode ?? (iconColor !== undefined ? 'template' : 'original')`) and applied natively
via `imageWithRenderingMode:`. An `xcasset` icon without `iconColor` therefore ends up as
`UIImageRenderingModeAlwaysOriginal`. With `[UIImage imageNamed:]`, the rendering mode comes
from the catalog's "Render As" instead, and UIKit renders tab bar item images as templates by
default — so a multicolor image set used without `iconColor` gets tinted. This was confirmed
on the simulator: the raster tab icon changed from its own colors to the tab bar tint color.

Two smaller issues surfaced while investigating, in case they are worth separate fixes:

- The `XcassetIcon` JSDoc states that xcassets are resolved "via `[UIImage imageNamed:]`" and
  that the rendering mode "can be controlled via the `renderingMode` prop". Neither holds in
  NativeTabs today: the icon goes through `RCTImageLoader`, and `appendIconOptions` drops
  `renderingMode` for the `xcasset` branch, so the prop has no effect.
- If `xcasset` is meant to stay raster-only, pointing it at a symbol set could warn in dev
  rather than silently rendering nothing.
