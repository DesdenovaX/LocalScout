import { registerRootComponent } from "expo";
import { LogManager } from "@maplibre/maplibre-react-native";

import App from "./App";

LogManager.onLog(({ level, tag, message }) => {
  if (tag === "Mbgl-HttpRequest" && message.includes("stream was reset: CANCEL")) {
    return true;
  }

  if (tag === "Mbgl-HttpRequest" && message.includes("Unable to parse resourceUrl")) {
    return true;
  }

  if (tag === "Mbgl" && message.includes("Invalid geometry in line layer")) {
    return true;
  }

  // Transient OSM tile network failures (weak mobile data) — never user-facing.
  if (tag === "Mbgl" && message.includes("Failed to load tile")) {
    return true;
  }
  if (tag === "Mbgl-HttpRequest" && message.includes("failed to connect")) {
    return true;
  }

  if (level !== "warn") {
    return false;
  }

  return false;
});

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
