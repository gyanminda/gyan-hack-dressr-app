import { View, Text, Pressable, StyleSheet, ScrollView, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowLeft, ChevronRight } from 'lucide-react-native';
import { useAuth } from '@/contexts/AuthContext';
import { goBackOr } from '@/lib/navigation';
import { colors } from '@/theme/colors';

type Row = { label: string; value?: string; onPress?: () => void };

export default function Settings() {
  const router = useRouter();
  const { signOut } = useAuth();

  const account: Row[] = [
    { label: 'Edit profile' },
    { label: 'Change password' },
  ];
  const prefs: Row[] = [
    { label: 'Notifications' },
    { label: 'Privacy' },
    { label: 'Language', value: 'English' },
  ];
  const about: Row[] = [
    { label: 'About Dressr' },
    { label: 'Terms & Privacy' },
  ];

  const onLogout = () => {
    Alert.alert('Log out', 'Are you sure?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log out',
        style: 'destructive',
        onPress: async () => {
          await signOut();
          router.replace('/(auth)/login');
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable onPress={() => goBackOr('/(tabs)')} hitSlop={12}>
          <ArrowLeft size={22} color={colors.textPrimary} strokeWidth={1.5} />
        </Pressable>
        <Text style={styles.title}>Settings</Text>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <Section label="Account" rows={account} />
        <Section label="Preferences" rows={prefs} />
        <Section label="About" rows={about} />

        <View style={styles.separator} />

        <Pressable
          style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
          onPress={onLogout}
        >
          <Text style={[styles.rowLabel, styles.logout]}>Log out</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

function Section({ label, rows }: { label: string; rows: Row[] }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionLabel}>{label.toUpperCase()}</Text>
      {rows.map((r, i) => (
        <Pressable
          key={r.label}
          style={({ pressed }) => [
            styles.row,
            i < rows.length - 1 && styles.rowBorder,
            pressed && styles.rowPressed,
          ]}
          onPress={r.onPress ?? (() => {})}
        >
          <Text style={styles.rowLabel}>{r.label}</Text>
          {r.value ? (
            <Text style={styles.rowValue}>{r.value}</Text>
          ) : (
            <ChevronRight size={18} color={colors.textTertiary} strokeWidth={1.5} />
          )}
        </Pressable>
      ))}
    </View>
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
  title: {
    fontSize: 16,
    fontWeight: '500',
    color: colors.textPrimary,
  },
  content: {
    paddingVertical: 16,
  },
  section: {
    marginBottom: 24,
  },
  sectionLabel: {
    fontSize: 10,
    fontWeight: '500',
    color: colors.textTertiary,
    paddingHorizontal: 16,
    marginBottom: 8,
    letterSpacing: 0.5,
  },
  row: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.white,
  },
  rowBorder: {
    borderBottomWidth: 0.5,
    borderBottomColor: colors.grayMid,
  },
  rowPressed: {
    opacity: 0.7,
  },
  rowLabel: {
    fontSize: 13,
    color: colors.textPrimary,
  },
  rowValue: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  logout: {
    color: colors.error,
    fontWeight: '500',
  },
  separator: {
    height: 8,
  },
});
