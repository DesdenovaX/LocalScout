import "react-native-get-random-values";
import "./src/i18n";
import { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";
import { NavigationContainer } from "@react-navigation/native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider, initialWindowMetrics } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import { useFonts } from "expo-font";
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from "@expo-google-fonts/inter";
import { ThemeProvider, useTheme } from "./src/theme";
import { AppNavigator } from "./src/navigation/AppNavigator";
import { ErrorBoundary } from "./src/components/ErrorBoundary";
import { ConfirmationDialog } from "./src/components/ui/ConfirmationDialog";
import { useProximityAlert } from "./src/hooks/useProximityAlert";
import { useManualVerificationNavigation } from "./src/hooks/useManualVerificationNavigation";
import { hasGemmaApiKey, hydrateGemmaSettings } from "./src/services/aiSettings";
import {
  hasCompletedWelcomeSetup,
  markWelcomeSetupComplete,
  hasCompletedAiKeySetup,
  markAiKeySetupComplete,
} from "./src/services/onboarding";
import { hasCompletedInitialPermissionSetup, runInitialPermissionSetup } from "./src/services/permissions";
import { PermissionSetupScreen } from "./src/screens/PermissionSetupScreen";
import { AiKeySetupScreen } from "./src/screens/AiKeySetupScreen";
import { WelcomeSetupScreen } from "./src/screens/WelcomeSetupScreen";
import { usePlacesStore } from "./src/store/placesStore";
import { runDueAutomaticBackups } from "./src/services/autoBackup";
import { migrateLocalBackupsToPublicStorage } from "./src/services/backup";

void SplashScreen.preventAutoHideAsync().catch(() => undefined);
SplashScreen.setOptions({ duration: 250, fade: true });

function Root() {
  const { mode } = useTheme();
  const [welcomeSetupComplete, setWelcomeSetupComplete] = useState(hasCompletedWelcomeSetup);
  const [permissionSetupComplete, setPermissionSetupComplete] = useState(hasCompletedInitialPermissionSetup);
  const [aiKeySetupComplete, setAiKeySetupComplete] = useState(hasCompletedAiKeySetup);
  const [permissionSetupLoading, setPermissionSetupLoading] = useState(false);
  useProximityAlert();
  const { navigationRef, onReady } = useManualVerificationNavigation();

  useEffect(() => {
    let active = true;
    void hydrateGemmaSettings()
      .then(() => hasGemmaApiKey())
      .then((hasApiKey) => {
        if (active && hasApiKey) {
          markAiKeySetupComplete();
          setAiKeySetupComplete(true);
        }
      })
      .catch(() => undefined);
    const runAutomaticBackups = async () => {
      await migrateLocalBackupsToPublicStorage().catch((error) => console.warn("[backup] local backup migration failed:", error));
      return runDueAutomaticBackups(usePlacesStore.getState().places);
    };
    void usePlacesStore
      .getState()
      .hydrate()
      .then(runAutomaticBackups)
      .catch(() => undefined);
    const appStateSubscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        void runAutomaticBackups().catch(() => undefined);
      }
    });
    return () => {
      active = false;
      appStateSubscription.remove();
    };
  }, []);

  const handlePermissionSetup = async () => {
    setPermissionSetupLoading(true);
    try {
      await runInitialPermissionSetup();
      setPermissionSetupComplete(true);
    } finally {
      setPermissionSetupLoading(false);
    }
  };

  const handleWelcomeSetup = () => {
    markWelcomeSetupComplete();
    setWelcomeSetupComplete(true);
  };

  const handleAiKeySetup = () => {
    markAiKeySetupComplete();
    setAiKeySetupComplete(true);
  };

  if (!welcomeSetupComplete) {
    return (
      <>
        <StatusBar style={mode === "dark" ? "light" : "dark"} />
        <WelcomeSetupScreen onContinue={handleWelcomeSetup} />
      </>
    );
  }

  if (!permissionSetupComplete) {
    return (
      <>
        <StatusBar style={mode === "dark" ? "light" : "dark"} />
        <PermissionSetupScreen loading={permissionSetupLoading} onContinue={handlePermissionSetup} />
      </>
    );
  }

  if (!aiKeySetupComplete) {
    return (
      <>
        <StatusBar style={mode === "dark" ? "light" : "dark"} />
        <AiKeySetupScreen onContinue={handleAiKeySetup} />
      </>
    );
  }

  return (
    <ErrorBoundary>
      <NavigationContainer ref={navigationRef} onReady={onReady}>
        <StatusBar style={mode === "dark" ? "light" : "dark"} />
        <AppNavigator />
      </NavigationContainer>
    </ErrorBoundary>
  );
}

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    AlJazeera_400Regular: require("./assets/fonts/jazeera-regular.ttf"),
    AlJazeera_500Medium: require("./assets/fonts/jazeera-regular.ttf"),
    AlJazeera_600SemiBold: require("./assets/fonts/jazeera-bold.ttf"),
    AlJazeera_700Bold: require("./assets/fonts/jazeera-bold.ttf"),
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  const handleRootLayout = useCallback(() => {
    void SplashScreen.hideAsync().catch(() => undefined);
  }, []);

  // Measure text only after custom fonts load, avoiding cached fallback-font widths.
  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <GestureHandlerRootView onLayout={handleRootLayout} style={{ flex: 1 }}>
      <SafeAreaProvider initialMetrics={initialWindowMetrics}>
        <ThemeProvider>
          <Root />
          <ConfirmationDialog root />
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
