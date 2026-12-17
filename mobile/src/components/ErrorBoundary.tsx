import React from 'react';
import { Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';

import { reportCrash } from '@/services/crashReporter';

interface Props {
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    reportCrash(error, {
      isFatal: true,
      componentStack: info?.componentStack || '',
    });
  }

  handleReset = () => {
    this.setState({ hasError: false });
  };

  render() {
    if (this.state.hasError) {
      return (
        <SafeAreaView style={styles.safe}>
          <View style={styles.container}>
            <Text style={styles.eyebrow}>VEKO</Text>
            <Text style={styles.title}>Something went wrong</Text>
            <Text style={styles.body}>
              We logged the issue automatically so we can fix it. Tap below to get right back to
              your study desk.
            </Text>
            <Pressable
              onPress={this.handleReset}
              accessibilityRole="button"
              accessibilityLabel="Reload Veko"
              style={({ pressed }) => [styles.button, { opacity: pressed ? 0.85 : 1 }]}
            >
              <Text style={styles.buttonText}>Reload Veko</Text>
            </Pressable>
          </View>
        </SafeAreaView>
      );
    }
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: '#F2F2F7',
  },
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  eyebrow: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.4,
    color: '#057A55',
    marginBottom: 8,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: '#0F1714',
    textAlign: 'center',
  },
  body: {
    fontSize: 15,
    lineHeight: 22,
    color: '#525D58',
    textAlign: 'center',
    marginTop: 10,
    marginBottom: 24,
  },
  button: {
    backgroundColor: '#057A55',
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: 14,
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
});
