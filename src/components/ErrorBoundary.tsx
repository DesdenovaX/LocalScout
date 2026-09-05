import { Component, type ReactNode } from "react";
import { ScrollView, Text } from "react-native";
import { useTheme } from "../theme";

type Props = {
  children: ReactNode;
};

type State = {
  error: Error | null;
};

/**
 * Top-level error boundary.
 *
 * Local Scout previously had no error boundary, so any render-time throw
 * (e.g. after finishing the Add-Place flow) would hard-crash the whole app
 * with only a redbox and no recoverable stack. This boundary catches the
 * throw, shows a readable message + stack, and lets the user copy it so the
 * real failure can be diagnosed instead of guessed at.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: unknown) {
    console.error("[ErrorBoundary] caught render error:", error, info);
  }

  private reset = () => {
    this.setState({ error: null });
  };

  render() {
    const { error } = this.state;
    if (!error) {
      return this.props.children;
    }
    return <ErrorBoundaryView error={error} onReset={this.reset} />;
  }
}

function ErrorBoundaryView({ error, onReset }: { error: Error; onReset: () => void }) {
  const { colors, typography, spacing } = useTheme();
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.surface, padding: spacing.lg }} contentContainerStyle={{ gap: spacing.md }}>
      <Text style={{ color: colors.danger ?? colors.text, fontFamily: typography.fonts.en.bold, fontSize: typography.size.lg }}>
        Something went wrong
      </Text>
      <Text style={{ color: colors.text, fontFamily: typography.fonts.en.regular, fontSize: typography.size.sm }}>
        The app hit an unexpected error. Please copy the text below and send it so the crash can be fixed.
      </Text>
      <Text
        selectable
        style={{
          color: colors.text,
          fontFamily: typography.fonts.en.regular,
          fontSize: typography.size.xs,
          backgroundColor: colors.surfaceGlass ?? colors.surface,
          padding: spacing.sm,
        }}
      >
        {error.message}\n\n{error.stack}
      </Text>
      <Text style={{ color: colors.text, fontFamily: typography.fonts.en.regular, fontSize: typography.size.xs }}>
        Tap the app switcher and reopen Local Scout to continue.
      </Text>
      <Text
        onPress={onReset}
        style={{ color: colors.accent ?? colors.text, fontFamily: typography.fonts.en.medium, fontSize: typography.size.sm }}
      >
        Tap to retry rendering
      </Text>
    </ScrollView>
  );
}
