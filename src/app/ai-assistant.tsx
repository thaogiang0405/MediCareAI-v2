import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  type ScrollViewInstance,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useAuth } from "@/features/auth/AuthProvider";
import {
  assistantErrorMessage,
  getAssistantSetupError,
  sendAssistantMessage,
  type AssistantRequestMessage,
} from "@/features/ai/assistant";
import { colors } from "@/theme";

type ChatItem = AssistantRequestMessage & {
  id: string;
  welcome?: boolean;
};

const welcomeMessage: ChatItem = {
  id: "welcome",
  role: "assistant",
  welcome: true,
  content:
    "Xin chào! Tôi là Trợ lý MediCare AI. Tôi có thể giúp bạn tìm hiểu cách sử dụng ứng dụng và giải đáp một số câu hỏi sức khỏe phổ thông. Tôi không thay thế bác sĩ hoặc dược sĩ.",
};

const suggestions = [
  "Tôi có thể sử dụng MediCare AI như thế nào?",
  "Tôi muốn xem lịch uống thuốc hôm nay.",
];

function keepRecent(items: ChatItem[]): ChatItem[] {
  const welcome = items.find(item => item.welcome) ?? welcomeMessage;
  return [welcome, ...items.filter(item => !item.welcome).slice(-12)];
}

export default function AiAssistantScreen() {
  const router = useRouter();
  const { profile } = useAuth();
  const [messages, setMessages] = useState<ChatItem[]>([welcomeMessage]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const scroll = useRef<ScrollViewInstance>(null);
  const controller = useRef<AbortController | null>(null);
  const alive = useRef(true);
  const nextId = useRef(0);
  const setupError = getAssistantSetupError();

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      controller.current?.abort();
    };
  }, []);

  async function send(value: string) {
    const question = value.trim();
    if (!question || busy || setupError) return;

    const userMessage: ChatItem = {
      id: String(++nextId.current),
      role: "user",
      content: question,
    };
    const nextMessages = keepRecent([...messages, userMessage]);
    const history: AssistantRequestMessage[] = nextMessages
      .filter(item => !item.welcome)
      .map(({ role, content }) => ({ role, content }));

    setMessages(nextMessages);
    setDraft("");
    setError("");
    setBusy(true);

    const requestController = new AbortController();
    controller.current = requestController;
    try {
      const reply = await sendAssistantMessage(history, requestController.signal);
      if (!alive.current) return;
      setMessages(current => keepRecent([
        ...current,
        { id: String(++nextId.current), role: "assistant", content: reply },
      ]));
    } catch (cause) {
      if (alive.current && !requestController.signal.aborted) {
        setError(assistantErrorMessage(cause));
      }
    } finally {
      if (alive.current) {
        setBusy(false);
        controller.current = null;
      }
    }
  }

  function goBack() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace(profile?.role === "senior" ? "/home/senior" : "/home/family");
    }
  }

  const hasUserMessage = messages.some(item => item.role === "user");

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={styles.header}>
          <Pressable accessibilityRole="button" onPress={goBack} style={styles.back}>
            <Text style={styles.backText}>‹</Text>
          </Pressable>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>✦</Text>
          </View>
          <View style={styles.headerCopy}>
            <Text style={styles.headerTitle}>Trợ lý MediCare</Text>
            <Text style={styles.headerSubtitle}>AI cục bộ · Qwen3</Text>
          </View>
          <View style={styles.localBadge}>
            <View style={styles.localDot}/>
            <Text style={styles.localText}>LOCAL</Text>
          </View>
        </View>

        <View style={styles.notice}>
          <Text style={styles.noticeIcon}>ⓘ</Text>
          <Text style={styles.noticeText}>
            AI chỉ cung cấp thông tin tham khảo, không chẩn đoán hoặc kê đơn. Không tự ý thay đổi thuốc hay liều dùng.
          </Text>
        </View>

        <ScrollView
          ref={scroll}
          style={styles.flex}
          contentContainerStyle={styles.chatContent}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
        >
          {messages.map(item => (
            <View key={item.id} style={[styles.messageRow, item.role === "user" && styles.userRow]}>
              {item.role === "assistant" && (
                <View style={styles.messageAvatar}>
                  <Text style={styles.messageAvatarText}>✦</Text>
                </View>
              )}
              <View style={[styles.bubble, item.role === "user" ? styles.userBubble : styles.assistantBubble]}>
                <Text style={[styles.messageText, item.role === "user" && styles.userText]}>
                  {item.content}
                </Text>
              </View>
            </View>
          ))}

          {busy && (
            <View style={styles.messageRow}>
              <View style={styles.messageAvatar}><Text style={styles.messageAvatarText}>✦</Text></View>
              <View style={[styles.bubble, styles.assistantBubble, styles.thinking]}>
                <ActivityIndicator size="small" color={colors.primary}/>
                <Text style={styles.thinkingText}>Đang suy nghĩ...</Text>
              </View>
            </View>
          )}

          {!!error && (
            <View style={styles.errorCard}>
              <Text style={styles.errorText}>{error}</Text>
              <Pressable accessibilityRole="button" onPress={() => setError("")}>
                <Text style={styles.dismissText}>Đóng</Text>
              </Pressable>
            </View>
          )}

          {!hasUserMessage && !setupError && (
            <View style={styles.suggestions}>
              <Text style={styles.suggestionHeading}>Bạn có thể hỏi</Text>
              {suggestions.map(item => (
                <Pressable
                  key={item}
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => void send(item)}
                  style={styles.suggestion}
                >
                  <Text style={styles.suggestionText}>{item}</Text>
                  <Text style={styles.suggestionArrow}>›</Text>
                </Pressable>
              ))}
            </View>
          )}

          {!!setupError && (
            <View style={styles.setupCard}>
              <Text style={styles.setupTitle}>Chưa kết nối được AI</Text>
              <Text style={styles.setupText}>{setupError}</Text>
              <Text style={styles.setupHint}>
                Trên Windows, bổ sung EXPO_PUBLIC_MEDICARE_AI_PROXY_URL và EXPO_PUBLIC_MEDICARE_AI_PROXY_TOKEN vào file .env. Không đưa token vào Git.
              </Text>
            </View>
          )}
        </ScrollView>

        <View style={styles.composer}>
          <TextInput
            accessibilityLabel="Nhập câu hỏi cho Trợ lý MediCare"
            style={styles.input}
            value={draft}
            onChangeText={setDraft}
            placeholder={setupError ? "Cần cấu hình kết nối AI" : "Nhập câu hỏi của bạn..."}
            placeholderTextColor={colors.muted}
            multiline
            maxLength={4000}
            editable={!busy && !setupError}
            textAlignVertical="center"
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Gửi câu hỏi"
            accessibilityState={{ disabled: busy || !draft.trim() || !!setupError }}
            disabled={busy || !draft.trim() || !!setupError}
            onPress={() => void send(draft)}
            style={[styles.sendButton, (busy || !draft.trim() || !!setupError) && styles.sendDisabled]}
          >
            {busy ? <ActivityIndicator color={colors.white}/> : <Text style={styles.sendText}>➤</Text>}
          </Pressable>
        </View>
        <Text style={styles.privacyNote}>Hội thoại chỉ giữ tạm trong màn hình và được gửi tới Ollama trên laptop của bạn.</Text>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  header: {
    minHeight: 60,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  back: { width: 34, height: 42, justifyContent: "center" },
  backText: { color: colors.primary, fontSize: 34, lineHeight: 38 },
  avatar: {
    width: 40, height: 40, borderRadius: 14, backgroundColor: colors.soft,
    alignItems: "center", justifyContent: "center",
  },
  avatarText: { color: colors.primary, fontSize: 25, fontWeight: "800" },
  headerCopy: { flex: 1, gap: 2 },
  headerTitle: { color: colors.text, fontSize: 17, fontWeight: "800" },
  headerSubtitle: { color: colors.muted, fontSize: 12 },
  localBadge: {
    flexDirection: "row", alignItems: "center", gap: 5,
    paddingHorizontal: 9, paddingVertical: 6, borderRadius: 999, backgroundColor: colors.soft,
  },
  localDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: "#16A34A" },
  localText: { color: colors.primaryDark, fontSize: 10, fontWeight: "800" },
  notice: {
    flexDirection: "row", gap: 8, paddingHorizontal: 14, paddingVertical: 10,
    backgroundColor: colors.soft,
  },
  noticeIcon: { color: colors.primary, fontSize: 17, fontWeight: "800" },
  noticeText: { flex: 1, color: colors.primaryDark, fontSize: 12, lineHeight: 18 },
  chatContent: { padding: 16, gap: 14, flexGrow: 1 },
  messageRow: { flexDirection: "row", alignItems: "flex-end", gap: 7, maxWidth: "94%" },
  userRow: { alignSelf: "flex-end", justifyContent: "flex-end" },
  messageAvatar: {
    width: 27, height: 27, borderRadius: 10, backgroundColor: colors.soft,
    alignItems: "center", justifyContent: "center",
  },
  messageAvatarText: { color: colors.primary, fontSize: 17, fontWeight: "800" },
  bubble: { paddingHorizontal: 14, paddingVertical: 11, borderRadius: 17, maxWidth: "100%" },
  assistantBubble: {
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderBottomLeftRadius: 5,
  },
  userBubble: { backgroundColor: colors.primary, borderBottomRightRadius: 5 },
  messageText: { color: colors.text, fontSize: 15, lineHeight: 22 },
  userText: { color: colors.white },
  thinking: { flexDirection: "row", alignItems: "center", gap: 9 },
  thinkingText: { color: colors.muted, fontSize: 13 },
  errorCard: {
    padding: 12, borderRadius: 13, borderWidth: 1, borderColor: "#E7C7A5",
    backgroundColor: "#FFF8EF", gap: 7,
  },
  errorText: { color: colors.warning, fontSize: 13, lineHeight: 19 },
  dismissText: { color: colors.primary, fontWeight: "800", textAlign: "right" },
  suggestions: { gap: 9, marginTop: 10 },
  suggestionHeading: { color: colors.text, fontWeight: "800", fontSize: 14 },
  suggestion: {
    flexDirection: "row", alignItems: "center", padding: 12, gap: 8,
    borderRadius: 13, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface,
  },
  suggestionText: { flex: 1, color: colors.primaryDark, fontSize: 13, lineHeight: 19 },
  suggestionArrow: { color: colors.primary, fontSize: 24 },
  setupCard: {
    backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1,
    borderRadius: 16, padding: 14, gap: 8, marginTop: 12,
  },
  setupTitle: { color: colors.text, fontSize: 16, fontWeight: "800" },
  setupText: { color: colors.warning, fontSize: 14, lineHeight: 20 },
  setupHint: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  composer: {
    flexDirection: "row", alignItems: "flex-end", gap: 9,
    paddingHorizontal: 12, paddingTop: 10, paddingBottom: 5,
    borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface,
  },
  input: {
    flex: 1, minHeight: 48, maxHeight: 120, paddingHorizontal: 14, paddingVertical: 11,
    borderRadius: 16, borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.background, color: colors.text, fontSize: 15,
  },
  sendButton: {
    width: 48, height: 48, borderRadius: 16, alignItems: "center", justifyContent: "center",
    backgroundColor: colors.primary,
  },
  sendDisabled: { opacity: 0.45 },
  sendText: { color: colors.white, fontSize: 21, fontWeight: "800" },
  privacyNote: {
    paddingHorizontal: 14, paddingBottom: 4, paddingTop: 2, textAlign: "center",
    color: colors.muted, backgroundColor: colors.surface, fontSize: 10, lineHeight: 15,
  },
});
