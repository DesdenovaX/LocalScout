import { NavigatorScreenParams } from "@react-navigation/native";
import { BottomTabBarButtonProps, createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { useTranslation } from "react-i18next";
import { Camera, ClipboardList, ListChecks, Map, Mic, Plus, Settings } from "lucide-react-native";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { useTheme } from "../theme";
import { getButtonPalette } from "../components/ui/Button";
import { getBottomDockStyle } from "./bottomDock";
import { useCenterActionStore } from "../store/centerActionStore";
import type { DirectoryEntryType } from "../services/directoryIndex";
import type { PlaceLocation } from "../types/place";
import { AddPlaceScreen } from "../screens/AddPlaceScreen";
import { CategoryResultsScreen } from "../screens/CategoryResultsScreen";
import { DirectoryScreen } from "../screens/DirectoryScreen";
import { HomeScreen } from "../screens/HomeScreen";
import { PlaceDetailsScreen } from "../screens/PlaceDetailsScreen";
import { ProfileScreen } from "../screens/ProfileScreen";
import { SearchResultsScreen } from "../screens/SearchResultsScreen";
import { ShoppingListScreen } from "../screens/ShoppingListScreen";

export type TabsParamList = {
  MapTab: { focusPlaceId?: string; focusLocation?: PlaceLocation; focusRequest?: number } | undefined;
  ShoppingList: undefined;
  AddPlace: {
    placeId?: string;
    pinnedLocation?: PlaceLocation;
    manualRequest?: number;
    verificationRequest?: string;
    returnTo?: "MapTab" | "ShoppingList" | "Directory" | "Profile";
  } | undefined;
  Directory: { categoryFilter?: string } | undefined;
  Profile: { resetPage?: number } | undefined;
};

export type RootStackParamList = {
  Tabs: NavigatorScreenParams<TabsParamList> | undefined;
  CategoryResults: { keyword: string; type?: DirectoryEntryType; placeIds?: string[] };
  SearchResults: { keyword: string; mode?: "category"; type?: DirectoryEntryType; placeIds?: string[]; returnTo?: "MapTab" | "Directory" };
  PlaceDetails: { placeId: string; returnTo?: "MapTab" | "Directory" };
};

const Tab = createBottomTabNavigator<TabsParamList>();
const Stack = createNativeStackNavigator<RootStackParamList>();

function TabNavigator() {
  const insets = useSafeAreaInsets();
  const { colors, mode, typography, elevation } = useTheme();
  const { t, i18n } = useTranslation();
  const font = i18n.language === "ar" ? typography.fonts.ar.medium : typography.fonts.en.medium;

  return (
    <Tab.Navigator
      backBehavior="history"
      safeAreaInsets={{ bottom: 0 }}
      screenOptions={({ route }) => {
        const title = getTabTitle(route.name, t);
        return {
          headerShown: false,
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.textMuted,
          tabBarBackground: () => <TabBarBackground mode={mode} joined={route.name === "MapTab"} />,
          tabBarStyle: getBottomDockStyle({ bottomInset: insets.bottom, mode, glow: colors.glow, raised: elevation.raised, joined: route.name === "MapTab" }),
          tabBarItemStyle: {
            paddingTop: 1,
            paddingHorizontal: 0,
            minWidth: 0,
          },
          tabBarLabel:
            route.name === "AddPlace"
              ? () => null
              : ({ color }: { color: string }) => (
                  <Text
                    adjustsFontSizeToFit
                    maxFontSizeMultiplier={1}
                    minimumFontScale={0.68}
                    numberOfLines={1}
                    style={[styles.tabLabel, { color, fontFamily: font }]}
                  >
                    {title}
                  </Text>
                ),
          tabBarAllowFontScaling: false,
          tabBarButton: route.name === "AddPlace" ? (props) => <CenterTabButton {...props} /> : undefined,
          tabBarIcon: ({ color }) => {
            if (route.name === "MapTab") return <Map size={26} color={color} strokeWidth={2.2} />;
            if (route.name === "ShoppingList") return <ListChecks size={26} color={color} strokeWidth={2.2} />;
            if (route.name === "AddPlace") return null;
            if (route.name === "Directory") return <ClipboardList size={26} color={color} strokeWidth={2.2} />;
            return <Settings size={26} color={color} strokeWidth={2.2} />;
          },
        };
      }}
    >
      <Tab.Screen name="MapTab" component={HomeScreen} options={{ title: t("tabs.map") }} />
      <Tab.Screen name="ShoppingList" component={ShoppingListScreen} options={{ title: t("tabs.shopping") }} />
      <Tab.Screen name="AddPlace" component={AddPlaceScreen} options={{ title: t("tabs.add") }} />
      <Tab.Screen name="Directory" component={DirectoryScreen} options={{ title: t("tabs.directory") }} />
      <Tab.Screen
        name="Profile"
        component={ProfileScreen}
        options={{ title: t("tabs.profile") }}
        listeners={({ navigation }) => ({
          tabPress: () => {
            navigation.setParams({ resetPage: Date.now() });
          },
        })}
      />
    </Tab.Navigator>
  );
}

function getTabTitle(routeName: keyof TabsParamList, t: (key: string) => string) {
  if (routeName === "MapTab") return t("tabs.map");
  if (routeName === "ShoppingList") return t("tabs.shopping");
  if (routeName === "AddPlace") return t("tabs.add");
  if (routeName === "Directory") return t("tabs.directory");
  return t("tabs.profile");
}

function TabBarBackground({ mode, joined }: { mode: ReturnType<typeof useTheme>["mode"]; joined: boolean }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={[styles.tabBarBackgroundClip, joined && { borderTopLeftRadius: 0, borderTopRightRadius: 0 }]}>
        <LinearGradient
          colors={
            joined
              ? mode === "dark"
                ? ["rgba(16, 11, 35, 0.96)", "rgba(16, 11, 34, 0.96)"]
                : ["rgba(246, 240, 255, 0.94)", "rgba(247, 242, 255, 0.94)"]
              : mode === "dark"
              ? ["rgba(37, 28, 67, 0.9)", "rgba(16, 11, 34, 0.94)"]
              : ["rgba(255, 255, 255, 0.88)", "rgba(247, 242, 255, 0.93)"]
          }
          start={{ x: 0.08, y: 0 }}
          end={{ x: 0.95, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <View
          style={[
            styles.tabBarTopHighlight,
            {
              backgroundColor: joined
                ? mode === "dark" ? "rgba(216, 184, 255, 0.12)" : "rgba(124, 58, 237, 0.08)"
                : mode === "dark" ? "rgba(255, 255, 255, 0.14)" : "rgba(255, 255, 255, 0.9)",
            },
          ]}
        />
      </View>
    </View>
  );
}

function CenterTabButton({ onPress, onLongPress, accessibilityState }: BottomTabBarButtonProps) {
  const { colors, mode, typography, elevation3d } = useTheme();
  const { t, i18n } = useTranslation();
  const centerIcon = useCenterActionStore((state) => state.icon);
  const centerLabelKey = useCenterActionStore((state) => state.labelKey);
  const centerAction = useCenterActionStore((state) => state.onPress);
  const font = i18n.language === "ar" ? typography.fonts.ar.semiBold : typography.fonts.en.semiBold;
  const contentColor = colors.textInverse;
  const label = t(centerLabelKey);
  const palette = getButtonPalette("primary", mode);

  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={accessibilityState}
      hitSlop={8}
      onLongPress={onLongPress}
      onPress={(event) => {
        if (centerAction) {
          centerAction();
          return;
        }
        onPress?.(event);
      }}
      style={({ pressed }) => [styles.centerButtonShell]}
    >
      {/* One gradient face and one soft shadow. No shelf, socket, highlight layer, or stacked rings. */}
      <Pressable
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        onLongPress={onLongPress}
        onPress={(event) => {
          if (centerAction) {
            centerAction();
            return;
          }
          onPress?.(event);
        }}
        style={({ pressed }) => [
          styles.centerButtonFace,
          elevation3d.fab,
          {
            borderColor: palette.border,
            shadowColor: palette.glow,
            shadowOpacity: pressed ? 0.08 : elevation3d.fab.shadowOpacity,
            shadowRadius: pressed ? 7 : elevation3d.fab.shadowRadius,
            elevation: pressed ? elevation3d.pressed.elevation : elevation3d.fab.elevation,
            transform: [{ translateY: pressed ? 2 : 0 }, { scale: pressed ? 0.96 : 1 }],
          },
        ]}
      >
        <LinearGradient
          pointerEvents="none"
          colors={palette.gradient}
          start={{ x: 0.2, y: 0 }}
          end={{ x: 0.8, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        {centerIcon === "camera" ? (
          <Camera size={23} color={contentColor} strokeWidth={2.5} />
        ) : centerIcon === "mic" ? (
          <Mic size={23} color={contentColor} strokeWidth={2.5} />
        ) : (
          <Plus size={27} color={contentColor} strokeWidth={2.5} />
        )}
        <Text
          adjustsFontSizeToFit
          maxFontSizeMultiplier={1}
          minimumFontScale={0.78}
          numberOfLines={1}
          style={[styles.centerButtonText, { color: contentColor, fontFamily: font, fontSize: typography.size.xs }]}
        >
          {label}
        </Text>
      </Pressable>
    </Pressable>
  );
}

export function AppNavigator() {
  const { colors } = useTheme();

  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="Tabs" component={TabNavigator} />
      <Stack.Screen name="CategoryResults" component={CategoryResultsScreen} />
      <Stack.Screen name="SearchResults" component={SearchResultsScreen} />
      <Stack.Screen name="PlaceDetails" component={PlaceDetailsScreen} />
    </Stack.Navigator>
  );
}

const styles = StyleSheet.create({
  tabBarBackgroundClip: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 24,
    overflow: "hidden",
  },
  tabBarTopHighlight: {
    position: "absolute",
    top: 0,
    left: 22,
    right: 22,
    height: 1,
    borderRadius: 999,
  },
  tabLabel: {
    width: 72,
    fontSize: 10,
    lineHeight: 13,
    letterSpacing: 0,
    textAlign: "center",
  },
  centerButtonShell: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  centerButtonFace: {
    width: 56,
    height: 56,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 1,
    overflow: "hidden",
    zIndex: 1,
  },
  centerButtonText: {
    maxWidth: 44,
    lineHeight: 11,
    letterSpacing: 0,
    textAlign: "center",
  },
});
