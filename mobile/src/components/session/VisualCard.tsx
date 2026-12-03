import React, { useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { WebView } from 'react-native-webview';
import Animated, { FadeInUp, FadeOutDown } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { Maximize2, X } from 'lucide-react-native';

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

function buildMermaidHtml(diagram: string, isDark: boolean, zoomable = false): string {
  const safe = diagram.replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const bg = isDark ? '#141416' : '#FFFFFF';
  const theme = isDark ? 'dark' : 'default';
  const viewport = zoomable
    ? 'width=device-width, initial-scale=1.0, minimum-scale=1.0, maximum-scale=5.0, user-scalable=yes'
    : 'width=device-width, initial-scale=1.0';
  return `<!doctype html>
<html>
<head>
<meta name="viewport" content="${viewport}" />
<script src="https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js"></script>
<style>
  html, body { margin: 0; padding: 12px; background: ${bg}; display: flex; justify-content: center; align-items: center; min-height: 100vh; box-sizing: border-box; font-family: -apple-system, sans-serif; }
  .mermaid { width: 100%; text-align: center; }
</style>
</head>
<body>
  <div class="mermaid">${safe}</div>
  <script>mermaid.initialize({ startOnLoad: true, theme: '${theme}' });</script>
</body>
</html>`;
}

function buildZoomableImageHtml(imageUrl: string): string {
  const safeUrl = imageUrl.replace(/"/g, '&quot;');
  return `<!doctype html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1.0, minimum-scale=1.0, maximum-scale=5.0, user-scalable=yes" />
<style>
  html, body {
    margin: 0; padding: 0; background: #000000;
    min-height: 100vh; width: 100%;
    display: flex; align-items: center; justify-content: center;
  }
  img {
    width: 100%; height: auto; display: block;
    object-fit: contain;
  }
</style>
</head>
<body>
  <img src="${safeUrl}" alt="Book Page" />
</body>
</html>`;
}

export function VisualCard({ visual, token, onDismiss }: VisualCardProps) {
  const { colors } = useTheme();
  const isDark = colors.mode === 'dark';
  const [expanded, setExpanded] = useState(false);

  const pageImageUrl =
    visual.kind === 'pdf_page' && visual.page_url
      ? `${API_BASE_URL}${visual.page_url}${token ? `?token=${encodeURIComponent(token)}` : ''}`
      : null;

  const canExpand = Boolean(
    (visual.kind === 'pdf_page' && pageImageUrl) || visual.kind === 'diagram'
  );

  const openExpanded = () => {
    Haptics.selectionAsync().catch(() => {});
    setExpanded(true);
  };

  return (
    <>
      <Animated.View
        entering={FadeInUp.duration(260)}
        exiting={FadeOutDown.duration(180)}
        style={[
          styles.card,
          {
            backgroundColor: isDark ? 'rgba(28, 28, 30, 0.96)' : 'rgba(255, 255, 255, 0.96)',
            borderColor: colors.borderStrong,
          },
        ]}
      >
        <BlurView intensity={85} tint={colors.blurTint} style={StyleSheet.absoluteFill} />

        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Text style={[styles.eyebrow, { color: colors.accent }]}>
              {visual.kind === 'pdf_page'
                ? `BOOK PAGE ${visual.page_number || ''}`
                : visual.kind.toUpperCase()}
            </Text>
            <Text style={[styles.title, { color: colors.ink }]} numberOfLines={1}>
              {visual.title}
            </Text>
          </View>

          <View style={styles.headerActions}>
            {canExpand ? (
              <Pressable
                onPress={openExpanded}
                hitSlop={10}
                style={[styles.expandBtn, { backgroundColor: colors.accentSoft }]}
              >
                <Maximize2 size={13} color={colors.accent} strokeWidth={2.3} />
                <Text style={[styles.expandBtnText, { color: colors.accent }]}>Zoom</Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={onDismiss}
              hitSlop={12}
              style={[styles.closeBtn, { backgroundColor: colors.surfaceSubtle }]}
            >
              <X size={15} color={colors.inkSecondary} strokeWidth={2.4} />
            </Pressable>
          </View>
        </View>

        {visual.kind === 'diagram' ? (
          <View style={[styles.webviewWrap, { backgroundColor: colors.surface }]}>
            <WebView
              originWhitelist={['*']}
              source={{ html: buildMermaidHtml(visual.content, isDark, false) }}
              style={styles.webview}
              scrollEnabled
            />
          </View>
        ) : visual.kind === 'pdf_page' && pageImageUrl ? (
          <Pressable onPress={openExpanded} style={styles.imageWrap}>
            <Image
              source={{ uri: pageImageUrl }}
              style={[styles.pageImage, { backgroundColor: isDark ? '#0B0B0D' : '#F2F2F7' }]}
              resizeMode="contain"
            />
            <View style={styles.tapHintRow}>
              <Maximize2 size={12} color={colors.accent} strokeWidth={2.2} />
              <Text style={[styles.tapHintText, { color: colors.accent }]}>
                Tap page to view full screen & pinch to zoom
              </Text>
            </View>
            {visual.content ? (
              <Text style={[styles.caption, { color: colors.inkSecondary }]} numberOfLines={2}>
                {visual.content}
              </Text>
            ) : null}
          </Pressable>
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

      {/* Full-Screen Pinch-to-Zoom Lightbox (Voice Call Stays Active Underneath!) */}
      <Modal
        visible={expanded}
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setExpanded(false)}
      >
        <SafeAreaView style={styles.lightboxSafe}>
          <View style={styles.lightboxHeader}>
            <View style={styles.headerLeft}>
              <Text style={styles.lightboxEyebrow}>
                {visual.kind === 'pdf_page'
                  ? `PAGE ${visual.page_number || ''} · PINCH TO ZOOM`
                  : 'DIAGRAM · PINCH TO ZOOM'}
              </Text>
              <Text style={styles.lightboxTitle} numberOfLines={1}>
                {visual.title}
              </Text>
            </View>
            <Pressable
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setExpanded(false);
              }}
              hitSlop={12}
              style={styles.lightboxClose}
            >
              <X size={20} color="#FFFFFF" strokeWidth={2.4} />
            </Pressable>
          </View>

          <View style={styles.lightboxBody}>
            {visual.kind === 'pdf_page' && pageImageUrl ? (
              <WebView
                originWhitelist={['*']}
                source={{ html: buildZoomableImageHtml(pageImageUrl) }}
                style={styles.lightboxWebview}
                scalesPageToFit
                builtInZoomControls
                displayZoomControls={false}
              />
            ) : visual.kind === 'diagram' ? (
              <WebView
                originWhitelist={['*']}
                source={{ html: buildMermaidHtml(visual.content, true, true) }}
                style={styles.lightboxWebview}
                scalesPageToFit
                builtInZoomControls
                displayZoomControls={false}
              />
            ) : null}
          </View>
        </SafeAreaView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
    marginHorizontal: 16,
    marginBottom: 10,
    overflow: 'hidden',
    maxHeight: 410,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 8,
  },
  headerLeft: {
    flex: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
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
  expandBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
  },
  expandBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  webviewWrap: {
    height: 260,
    borderRadius: 14,
    overflow: 'hidden',
  },
  webview: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  imageWrap: {
    alignItems: 'center',
    gap: 8,
  },
  pageImage: {
    width: '100%',
    height: 290,
    borderRadius: 12,
  },
  tapHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  tapHintText: {
    fontSize: 12,
    fontWeight: '600',
  },
  caption: {
    fontSize: 12.5,
    textAlign: 'center',
  },
  codeBox: {
    maxHeight: 240,
    borderRadius: 12,
    padding: 12,
  },
  codeText: {
    fontFamily: 'monospace',
    fontSize: 12.5,
    lineHeight: 18,
  },
  cardBody: {
    maxHeight: 240,
  },
  bodyText: {
    fontSize: 14.5,
    lineHeight: 21,
  },
  lightboxSafe: {
    flex: 1,
    backgroundColor: '#000000',
  },
  lightboxHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 12,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255, 255, 255, 0.14)',
  },
  lightboxEyebrow: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.9,
    color: '#18C78B',
  },
  lightboxTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
    marginTop: 2,
  },
  lightboxClose: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  lightboxBody: {
    flex: 1,
  },
  lightboxWebview: {
    flex: 1,
    backgroundColor: '#000000',
  },
});
