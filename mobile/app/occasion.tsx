import { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { Button } from '@/components/Button';
import { EventCard } from '@/components/EventCard';
import { SegmentedControl } from '@/components/SegmentedControl';
import { goBackOr } from '@/lib/navigation';
import { colors } from '@/theme/colors';
import type { Event, Style } from '@/types';

const EVENTS: { value: Event; label: string }[] = [
  { value: 'wedding', label: 'Wedding' },
  { value: 'reception', label: 'Reception' },
  { value: 'office', label: 'Office' },
  { value: 'traditional', label: 'Traditional' },
  { value: 'festival', label: 'Festival' },
  { value: 'party', label: 'Party' },
  { value: 'date', label: 'Date' },
  { value: 'casual', label: 'Casual' },
];

const STYLES: { value: Style; label: string }[] = [
  { value: 'traditional', label: 'Traditional' },
  { value: 'modern', label: 'Modern' },
  { value: 'fusion', label: 'Fusion' },
];

export default function Occasion() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    photoUrl?: string;
    previewUri?: string;
    event?: string;
    style?: string;
    referenceId?: string;
  }>();

  // previewUri is the phone-local file URI set by /capture — instant,
  // no network. photoUrl is the GCS public URL the backend will fetch
  // via service-account auth. Fall back to photoUrl for deep links
  // (e.g. "Try this on me" from an Explore tile) that don't carry a
  // local preview.
  const displayUri = params.previewUri || params.photoUrl;

  const [event, setEvent] = useState<Event | null>(
    (params.event as Event) || null,
  );
  const [style, setStyle] = useState<Style>(
    (params.style as Style) || 'modern',
  );

  const canGenerate = !!event && !!params.photoUrl;

  const onGenerate = () => {
    if (!canGenerate || !event || !params.photoUrl) return;
    router.replace({
      pathname: '/loading',
      params: {
        photoUrl: params.photoUrl,
        event,
        style,
        referenceId: params.referenceId ?? '',
      },
    });
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable onPress={() => goBackOr('/capture')} hitSlop={12}>
          <ArrowLeft size={22} color={colors.textPrimary} strokeWidth={1.5} />
        </Pressable>
        <Text style={styles.title}>Pick occasion</Text>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {params.photoUrl ? (
          <Pressable
            style={styles.photoRow}
            onPress={() => goBackOr('/capture')}
          >
            <Image source={{ uri: params.photoUrl }} style={styles.thumb} />
            <View style={styles.photoTextWrap}>
              <Text style={styles.photoLabel}>Your photo</Text>
              <Text style={styles.photoSub}>Tap to change</Text>
            </View>
          </Pressable>
        ) : null}

        <Text style={styles.sectionLabel}>Event</Text>
        <View style={styles.grid}>
          {EVENTS.map((e) => (
            <View key={e.value} style={styles.gridItem}>
              <EventCard
                label={e.label}
                selected={event === e.value}
                onPress={() => setEvent(e.value)}
              />
            </View>
          ))}
        </View>

        <Text style={styles.sectionLabel}>Style</Text>
        <SegmentedControl options={STYLES} value={style} onChange={setStyle} />
      </ScrollView>

      <View style={styles.footer}>
        <Button
          variant="primary"
          onPress={onGenerate}
          disabled={!canGenerate}
          fullWidth
        >
          Generate my outfit
        </Button>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.offWhite },
  header: {
    height: 48,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.white,
    borderBottomWidth: 0.5,
    borderBottomColor: colors.grayMid,
  },
  title: { fontSize: 16, fontWeight: '500', color: colors.textPrimary },
  content: { padding: 16, gap: 16 },
  photoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    backgroundColor: colors.white,
    borderRadius: 10,
    borderWidth: 0.5,
    borderColor: colors.grayMid,
  },
  thumb: {
    width: 56,
    height: 56,
    borderRadius: 8,
    backgroundColor: colors.grayLight,
  },
  photoTextWrap: { flex: 1 },
  photoLabel: { fontSize: 13, fontWeight: '500', color: colors.textPrimary },
  photoSub: { fontSize: 11, color: colors.textSecondary, marginTop: 2 },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.textSecondary,
    marginTop: 8,
    marginBottom: 4,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -4,
  },
  gridItem: { width: '50%', padding: 4 },
  footer: {
    padding: 16,
    borderTopWidth: 0.5,
    borderTopColor: colors.grayMid,
    backgroundColor: colors.white,
  },
});
