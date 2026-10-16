// components/DebugConsole.tsx — the on-device console (debug builds only).
//
// A small draggable "</>" bubble sits above everything; tapping it opens a full-screen list of every
// API call and error the app has made (newest first), with a filter, a per-row expand, Share and
// Clear. It exists because Metro / React Native DevTools cannot be attached to the test phone, so
// this is the only way for the person holding the device to see what the app is talking to.
//
// Mounted from RootNavigator behind `__DEV__`, so release builds never include it.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Modal,
  PanResponder,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { asText, devLog, DevEntry } from '../utils/devLog';

const COLORS = {
  bg: '#0B1020',
  card: '#141B31',
  line: '#26304D',
  text: '#E6ECFF',
  sub: '#8A97BD',
  ok: '#3DDC97',
  bad: '#FF6B6B',
  warn: '#FFC857',
  blue: '#4D8DFF',
};

type Filter = 'all' | 'api' | 'fail';

function Row({ e }: { e: DevEntry }) {
  const [open, setOpen] = useState(false);
  const tone = e.kind === 'error' || !e.ok ? COLORS.bad : e.kind === 'log' ? COLORS.warn : COLORS.ok;
  const time = new Date(e.at).toTimeString().slice(0, 8);
  return (
    <TouchableOpacity activeOpacity={0.8} onPress={() => setOpen(v => !v)} style={styles.row}>
      <View style={styles.rowHead}>
        <View style={[styles.dot, { backgroundColor: tone }]} />
        <Text style={styles.time}>{time}</Text>
        <Text style={styles.title} numberOfLines={open ? undefined : 1}>
          {e.title}
        </Text>
        {e.status !== undefined ? (
          <Text style={[styles.status, { color: tone }]}>
            {e.status}
            {e.ms != null ? ` · ${e.ms}ms` : ''}
          </Text>
        ) : null}
      </View>
      {open && e.body ? <Text style={styles.body}>{e.body}</Text> : null}
    </TouchableOpacity>
  );
}

export default function DebugConsole() {
  const { width, height } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<DevEntry[]>([]);
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');

  useEffect(() => devLog.subscribe(setList), []);

  // draggable bubble
  const pos = useRef(new Animated.ValueXY({ x: width - 76, y: height - 220 })).current;
  const moved = useRef(false);
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 4 || Math.abs(g.dy) > 4,
      onPanResponderGrant: () => {
        moved.current = false;
        pos.extractOffset();
      },
      onPanResponderMove: (_, g) => {
        moved.current = true;
        pos.setValue({ x: g.dx, y: g.dy });
      },
      onPanResponderRelease: () => pos.flattenOffset(),
    }),
  ).current;

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return list.filter(e => {
      if (filter === 'api' && e.kind !== 'api') return false;
      if (filter === 'fail' && e.ok) return false;
      if (!needle) return true;
      return `${e.title} ${e.status ?? ''} ${e.body ?? ''}`.toLowerCase().includes(needle);
    });
  }, [list, filter, q]);

  const fails = list.filter(e => !e.ok).length;

  return (
    <>
      <Animated.View style={[styles.bubbleWrap, { transform: pos.getTranslateTransform() }]} {...pan.panHandlers}>
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => {
            if (!moved.current) setOpen(true);
          }}
          style={styles.bubble}>
          <Text style={styles.bubbleText}>{'</>'}</Text>
          {fails > 0 ? (
            <View style={styles.bubbleBadge}>
              <Text style={styles.bubbleBadgeText}>{fails > 99 ? '99+' : fails}</Text>
            </View>
          ) : null}
        </TouchableOpacity>
      </Animated.View>

      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
          <View style={styles.bar}>
            <Text style={styles.barTitle}>Debug console</Text>
            <Text style={styles.barSub}>
              {list.length} entries{fails ? ` · ${fails} failed` : ''}
            </Text>
            <View style={{ flex: 1 }} />
            <TouchableOpacity
              style={styles.barBtn}
              onPress={() => Share.share({ message: asText(shown) || 'No entries' }).catch(() => {})}>
              <Text style={styles.barBtnText}>Share</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.barBtn} onPress={() => devLog.clear()}>
              <Text style={styles.barBtnText}>Clear</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.barBtn, styles.close]} onPress={() => setOpen(false)}>
              <Text style={styles.barBtnText}>Close</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.tools}>
            {(['all', 'api', 'fail'] as Filter[]).map(f => (
              <TouchableOpacity key={f} style={[styles.chip, filter === f && styles.chipOn]} onPress={() => setFilter(f)}>
                <Text style={[styles.chipText, filter === f && styles.chipTextOn]}>
                  {f === 'all' ? 'All' : f === 'api' ? 'API' : 'Failures'}
                </Text>
              </TouchableOpacity>
            ))}
            <TextInput
              value={q}
              onChangeText={setQ}
              placeholder="filter…"
              placeholderTextColor={COLORS.sub}
              style={styles.search}
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>

          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 24 }}>
            {shown.length === 0 ? (
              <Text style={styles.empty}>
                Nothing yet. Use the app — every request, response and error shows up here.
              </Text>
            ) : (
              shown.map(e => <Row key={e.id} e={e} />)
            )}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </>
  );
}

const mono = Platform.select({ android: 'monospace', default: 'Menlo' });

const styles = StyleSheet.create({
  bubbleWrap: { position: 'absolute', top: 0, left: 0, zIndex: 9999 },
  bubble: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.blue,
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0.94,
  },
  bubbleText: { color: COLORS.blue, fontWeight: '800', fontSize: 15, fontFamily: mono },
  bubbleBadge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 4,
    backgroundColor: COLORS.bad,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bubbleBadgeText: { color: '#fff', fontSize: 10, fontWeight: '800' },

  safe: { flex: 1, backgroundColor: COLORS.bg },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 10 },
  barTitle: { color: COLORS.text, fontSize: 15, fontWeight: '800' },
  barSub: { color: COLORS.sub, fontSize: 11 },
  barBtn: { paddingHorizontal: 10, height: 32, borderRadius: 16, borderWidth: 1, borderColor: COLORS.line, alignItems: 'center', justifyContent: 'center' },
  close: { backgroundColor: COLORS.blue, borderColor: COLORS.blue },
  barBtnText: { color: COLORS.text, fontSize: 12, fontWeight: '700' },

  tools: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingBottom: 8 },
  chip: { paddingHorizontal: 12, height: 30, borderRadius: 15, borderWidth: 1, borderColor: COLORS.line, alignItems: 'center', justifyContent: 'center' },
  chipOn: { backgroundColor: COLORS.blue, borderColor: COLORS.blue },
  chipText: { color: COLORS.sub, fontSize: 12, fontWeight: '700' },
  chipTextOn: { color: '#fff' },
  search: {
    flex: 1,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: COLORS.line,
    paddingHorizontal: 12,
    color: COLORS.text,
    fontSize: 12,
    paddingVertical: 0,
  },

  row: { borderTopWidth: 1, borderTopColor: COLORS.line, paddingHorizontal: 12, paddingVertical: 9 },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  time: { color: COLORS.sub, fontSize: 10, fontFamily: mono },
  title: { flex: 1, color: COLORS.text, fontSize: 12, fontFamily: mono },
  status: { fontSize: 11, fontWeight: '800', fontFamily: mono },
  body: { color: COLORS.sub, fontSize: 11, fontFamily: mono, marginTop: 8, lineHeight: 15 },
  empty: { color: COLORS.sub, fontSize: 13, textAlign: 'center', marginTop: 40, paddingHorizontal: 30, lineHeight: 19 },
});
