import { NativeTabs } from 'expo-router/unstable-native-tabs';

export default function RootLayout() {
  return (
    <NativeTabs>
      {/* xcasset -> an IMAGE SET (raster PNG) in the asset catalog: RENDERS. */}
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Image set</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon xcasset="reproImage" />
      </NativeTabs.Trigger>

      {/* xcasset -> a SYMBOL SET (custom SF Symbol) in the asset catalog: BLANK (the bug).
          Same prop, same catalog, the asset compiles fine (actool) and is in the binary,
          yet the icon does not render and Metro logs:
          "Could not find image file://.../reproSymbol.png".
          expo-router converts xcasset to { uri: name } (RCTImageLoader / file lookup),
          which cannot load a symbol image; it should emit { type: 'xcasset', name }
          -> [UIImage imageNamed:] (already supported by react-native-screens). */}
      <NativeTabs.Trigger name="explore">
        <NativeTabs.Trigger.Label>Symbol set</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon customSymbol="reproSymbol" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
