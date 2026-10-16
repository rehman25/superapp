// screens/auth/KycWebViewScreen.tsx — Didit identity verification (reference ScannerActivity).
// The hosted Didit flow captures the ID front/back and the selfie (Figma frames 22–24 and
// 29–31 are rendered by Didit itself). When the flow finishes, Didit navigates to the
// callback URL (resp_data.callback, `?status=`) → we move to KycVerifying.

import React, { useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { colors, spacing } from '../../theme';
import type { AuthStackParamList } from '../../navigation/types';
import { showAlert } from '../../components/AppModal';
import BackButton from '../../components/BackButton';
import { useAppSelector } from '../../store';

type Props = NativeStackScreenProps<AuthStackParamList, 'KycWebView'>;

const DEFAULT_CALLBACK = 'https://godhracommunity.daniyalsalim.info/appocallback.html';

export default function KycWebViewScreen({ navigation, route }: Props) {
  const { url } = route.params;
  const handled = useRef(false);
  const [loading, setLoading] = useState(true);
  // old app: the prefix is the session's own `resp_data.callback`
  const callbackPrefix = useAppSelector(s => s.signup.kycCallback) || DEFAULT_CALLBACK;

  function isCallback(url: string) {
    return url.startsWith(callbackPrefix) || url.includes('appocallback') || url.includes('thankyou');
  }

  function handleCallback(url: string) {
    if (handled.current) return;
    handled.current = true;
    let status: string | undefined;
    try {
      status = url.split('?')[1]?.split('&').map(p => p.split('=')).find(([k]) => k === 'status')?.[1];
    } catch {
      status = undefined;
    }
    navigation.replace('KycVerifying', { callbackStatus: status ? decodeURIComponent(status) : undefined });
  }

  function onClose() {
    showAlert('Cancel verification?', 'Your identity verification is not complete yet.', [
      { text: 'Keep going', style: 'cancel' },
      { text: 'Cancel', style: 'destructive', onPress: () => navigation.goBack() },
    ]);
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <BackButton dark onPress={onClose} />
        <Text style={styles.title}>Identity Verification</Text>
        <View style={{ width: 42 }} />
      </View>
      <WebView
        source={{ uri: url }}
        style={styles.web}
        javaScriptEnabled
        domStorageEnabled
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        mediaCapturePermissionGrantType="grant"
        allowFileAccess
        cacheEnabled={false}
        onShouldStartLoadWithRequest={req => {
          if (isCallback(req.url)) {
            handleCallback(req.url);
            return false;
          }
          return true;
        }}
        onNavigationStateChange={nav => {
          if (nav.url && isCallback(nav.url)) handleCallback(nav.url);
        }}
        onLoadEnd={() => setLoading(false)}
        onError={() => setLoading(false)}
      />
      {loading ? (
        <View style={styles.loading} pointerEvents="none">
          <ActivityIndicator color={colors.onPrimary} size="large" />
          <Text style={styles.loadingText}>Please wait...</Text>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#0B0B0B' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.base, height: 52 },
  title: { fontSize: 15, fontWeight: '600', color: colors.onPrimary },
  web: { flex: 1, backgroundColor: '#0B0B0B' },
  loading: { position: 'absolute', top: 52, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: spacing.m },
  loadingText: { color: colors.onPrimary, fontSize: 13 },
});
