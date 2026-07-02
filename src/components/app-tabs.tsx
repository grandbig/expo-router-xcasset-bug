import { NativeTabs } from 'expo-router/unstable-native-tabs';
import { useColorScheme } from 'react-native';

import { Colors } from '@/constants/theme';

export default function AppTabs() {
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'unspecified' ? 'light' : scheme];

  return (
    <NativeTabs
      backgroundColor={colors.background}
      indicatorColor={colors.backgroundElement}
      labelStyle={{ selected: { color: colors.text } }}>
      {/* xcasset -> an IMAGE SET (raster PNG) in the asset catalog: RENDERS. */}
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon xcasset="reproImage" />
      </NativeTabs.Trigger>

      {/* xcasset -> a SYMBOL SET (custom SF Symbol) in the asset catalog: BLANK (the bug).
          Same prop, same catalog, asset compiles fine (actool) and is in the binary, yet
          the icon does not render. expo-router converts xcasset to { uri: name }
          (RCTImageLoader / file lookup), which cannot load a symbol image; it should emit
          { type: 'xcasset', name } -> [UIImage imageNamed:] (supported by react-native-screens). */}
      <NativeTabs.Trigger name="explore">
        <NativeTabs.Trigger.Label>Explore</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon xcasset="reproSymbol" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
