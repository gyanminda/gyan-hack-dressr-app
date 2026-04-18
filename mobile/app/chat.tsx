import { useCallback, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  Pressable,
  FlatList,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, Bot, Send } from 'lucide-react-native';
import { goBackOr } from '@/lib/navigation';
import { sendChat, type ChatMessage } from '@/api/chat';
import { toApiError } from '@/api/client';
import { colors } from '@/theme/colors';

const GREETING: ChatMessage = {
  role: 'assistant',
  content:
    "Hi! I'm your Dressr stylist. Tell me the occasion, vibe, or any outfit question and I'll help you dress for it.",
};

type Row = ChatMessage & { id: string };

function rowId(prefix: string, idx: number): string {
  return `${prefix}-${idx}-${Date.now()}`;
}

export default function Chat() {
  const [rows, setRows] = useState<Row[]>([{ ...GREETING, id: 'greet' }]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<FlatList<Row>>(null);

  const scrollToEnd = useCallback(() => {
    requestAnimationFrame(() => {
      listRef.current?.scrollToEnd({ animated: true });
    });
  }, []);

  const onSend = async () => {
    const text = draft.trim();
    if (!text || sending) return;

    const userRow: Row = { role: 'user', content: text, id: rowId('u', rows.length) };
    const next = [...rows, userRow];
    setRows(next);
    setDraft('');
    setError(null);
    setSending(true);
    scrollToEnd();

    try {
      // Greeting is client-only — server never sees it. Everything
      // else (user + assistant) goes as conversation history.
      const history: ChatMessage[] = next
        .filter((r) => r.id !== 'greet')
        .map(({ role, content }) => ({ role, content }));
      const reply = await sendChat(history);
      setRows((prev) => [
        ...prev,
        { role: 'assistant', content: reply, id: rowId('a', prev.length) },
      ]);
    } catch (e) {
      setError(toApiError(e).message);
    } finally {
      setSending(false);
      scrollToEnd();
    }
  };

  const renderItem = ({ item }: { item: Row }) => {
    const isUser = item.role === 'user';
    return (
      <View
        style={[
          styles.bubbleRow,
          isUser ? styles.bubbleRowUser : styles.bubbleRowAssistant,
        ]}
      >
        <View style={[styles.bubble, isUser ? styles.bubbleUser : styles.bubbleAssistant]}>
          <Text style={isUser ? styles.bubbleTextUser : styles.bubbleTextAssistant}>
            {item.content}
          </Text>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable onPress={() => goBackOr('/(tabs)')} hitSlop={12}>
          <ArrowLeft size={22} color={colors.textPrimary} strokeWidth={1.5} />
        </Pressable>
        <View style={styles.headerCenter}>
          <View style={styles.headerIcon}>
            <Bot size={16} color={colors.primary} strokeWidth={1.5} />
          </View>
          <View>
            <Text style={styles.title}>Ask Dressr</Text>
            <Text style={styles.subtitle}>Your AI stylist</Text>
          </View>
        </View>
        <View style={{ width: 22 }} />
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={0}
      >
        <FlatList
          ref={listRef}
          data={rows}
          keyExtractor={(r) => r.id}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          onContentSizeChange={scrollToEnd}
          ListFooterComponent={
            sending ? (
              <View style={[styles.bubbleRow, styles.bubbleRowAssistant]}>
                <View style={[styles.bubble, styles.bubbleAssistant]}>
                  <ActivityIndicator color={colors.textSecondary} size="small" />
                </View>
              </View>
            ) : null
          }
        />

        {error ? (
          <View style={styles.errorBar}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        <View style={styles.inputRow}>
          <TextInput
            style={styles.input}
            value={draft}
            onChangeText={setDraft}
            placeholder="Ask about an outfit, occasion..."
            placeholderTextColor={colors.textTertiary}
            multiline
            maxLength={2000}
            editable={!sending}
            accessibilityLabel="Message"
          />
          <Pressable
            onPress={onSend}
            disabled={sending || draft.trim().length === 0}
            style={({ pressed }) => [
              styles.sendBtn,
              (sending || draft.trim().length === 0) && styles.sendBtnDisabled,
              pressed && { opacity: 0.85 },
            ]}
            accessibilityLabel="Send"
          >
            <Send size={18} color={colors.white} strokeWidth={2} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.grayLight },
  header: {
    height: 56,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 0.5,
    borderBottomColor: colors.grayMid,
    backgroundColor: colors.white,
  },
  headerCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 14, fontWeight: '500', color: colors.textPrimary },
  subtitle: { fontSize: 11, color: colors.textSecondary, marginTop: 1 },
  list: {
    padding: 16,
    gap: 8,
  },
  bubbleRow: {
    flexDirection: 'row',
    marginBottom: 4,
  },
  bubbleRowUser: { justifyContent: 'flex-end' },
  bubbleRowAssistant: { justifyContent: 'flex-start' },
  bubble: {
    maxWidth: '82%',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
  },
  bubbleUser: {
    backgroundColor: colors.primary,
    borderBottomRightRadius: 4,
  },
  bubbleAssistant: {
    backgroundColor: colors.white,
    borderBottomLeftRadius: 4,
    borderWidth: 0.5,
    borderColor: colors.grayMid,
  },
  bubbleTextUser: {
    color: colors.white,
    fontSize: 13,
    lineHeight: 19,
  },
  bubbleTextAssistant: {
    color: colors.textPrimary,
    fontSize: 13,
    lineHeight: 19,
  },
  errorBar: {
    backgroundColor: colors.error,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  errorText: { color: colors.white, fontSize: 12 },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: 0.5,
    borderTopColor: colors.grayMid,
    backgroundColor: colors.white,
  },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 120,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 10,
    borderRadius: 20,
    backgroundColor: colors.grayLight,
    fontSize: 13,
    color: colors.textPrimary,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: {
    backgroundColor: colors.primaryMid,
  },
});
