import React from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { WebView } from 'react-native-webview';
import Animated, { FadeInUp, FadeOutDown } from 'react-native-reanimated';
import { X } from 'lucide-react-native';

import { API_BASE_URL } from '@/api/client';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII } from '@/theme/tokens';

export interface LiveVisual {
  kind: 'diagram' | 'code' | 'card' | 'pdf_page' | string;
  title: string;
  content: string;
  language?: string;
  page_number?: number | null;
  page_url?: string | null;
}

interface VisualCardProps {
  visual: LiveVisual;
  token: string | null;
  onDismiss: () => void;
}

function buildMermaidHtml(diagram: string, isDark: boolean): string {
  const safe = diagram.replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const bg = isDark ? '#1C1C1E' : '#FFFFFF';
  const theme = isDark ? 'dark' : 'default';
  return `<!doctype html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<script src="https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js"></script>
<style>
  html, body { margin: 0; padding: 8px; background: ${bg}; display: flex; justify-content: center; align-items: center; min-height: 100%; font-family: -apple-system, sans-serif; }
  .mermaid { width: 100%; text-align: center; }
</style>
</head>
<body>
  <div class="mermaid">${safe}</div>
  <script>mermaid.initialize({ startOnLoad: true, theme: '${theme}' });</script>
</body>
</html>`;
}

export function VisualCard({ visual, token, onDismiss }: VisualCardProps) {
  const { colors } = useTheme();
  const isDark = colors.mode === 'dark';

  const pageImageUrl =
    visual.kind === 'pdf_page' && visual.page_url
      ? `${API_BASE_URL}${visual.page_url}${token ? `?token=${encodeURIComponent(token)}` : ''}`
      : null;

  return (
    <Animated.View
      entering={FadeInUp.duration(260)}
      exiting={FadeOutDown.duration(180)}
      style={[
        styles.card,
        {
          backgroundColor: isDark ? 'rgba(28, 28, 30, 0.94)' : 'rgba(255, 255, 255, 0.95)',
          borderColor: colors.borderStrong,
        },
      ]}
    >
      <BlurView intensity={85} tint={colors.blurTint} style={StyleSheet.absoluteFill} />

      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={[styles.eyebrow, { color: colors.accent }]}>
            {visual.kind === 'pdf_page'
              ? `SLIDE PAGE ${visual.page_number || ''}`
              : visual.kind.toUpperCase()}
          </Text>
          <Text style={[styles.title, { color: colors.ink }]} numberOfLines={1}>
            {visual.title}
          </Text>
        </View>
        <Pressable
          onPress={onDismiss}
          hitSlop={12}
          style={[styles.closeBtn, { backgroundColor: colors.surfaceSubtle }]}
        >
          <X size={15} color={colors.inkSecondary} strokeWidth={2.4} />
        </Pressable>
      </View>

      {visual.kind === 'diagram' ? (
        <View style={[styles.webviewWrap, { backgroundColor: colors.surface }]}>
          <WebView
            originWhitelist={['*']}
            source={{ html: buildMermaidHtml(visual.content, isDark) }}
            style={styles.webview}
            scrollEnabled
          />
        </View>
      ) : visual.kind === 'pdf_page' && pageImageUrl ? (
        <View style={styles.imageWrap}>
          <Image source={{ uri: pageImageUrl }} style={styles.pageImage} resizeMode="contain" />
          {visual.content ? (
            <Text style={[styles.caption, { color: colors.inkSecondary }]}>{visual.content}</Text>
          ) : null}
        </View>
      ) : visual.kind === 'code' ? (
        <ScrollView style={[styles.codeBox, { backgroundColor: colors.bg }]} nestedScrollEnabled>
          <Text style={[styles.codeText, { color: colors.ink }]}>{visual.content}</Text>
        </ScrollView>
      ) : (
        <ScrollView style={styles.cardBody} nestedScrollEnabled>
          <Text style={[styles.bodyText, { color: colors.ink }]}>{visual.content}</Text>
        </ScrollView>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 15,
    marginHorizontal: 18,
    marginBottom: 12,
    overflow: 'hidden',
    maxHeight: 290,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 10,
  },
  headerLeft: {
    flex: 1,
  },
  eyebrow: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  title: {
    fontSize: 15.5,
    fontWeight: '700',
    letterSpacing: -0.25,
    marginTop: 1,
  },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  webviewWrap: {
    height: 205,
    borderRadius: 14,
    overflow: 'hidden',
  },
  webview: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  imageWrap: {
    alignItems: 'center',
    gap: 6,
  },
  pageImage: {
    width: '100%',
    height: 185,
    borderRadius: 12,
  },
  caption: {
    fontSize: 12.5,
    textAlign: 'center',
  },
  codeBox: {
    maxHeight: 190,
    borderRadius: 12,
    padding: 12,
  },
  codeText: {
    fontFamily: 'monospace',
    fontSize: 12.5,
    lineHeight: 18,
  },
  cardBody: {
    maxHeight: 190,
  },
  bodyText: {
    fontSize: 14.5,
    lineHeight: 21,
  },
});
