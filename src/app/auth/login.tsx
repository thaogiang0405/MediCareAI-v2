import { useRef, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { signInWithEmailAndPassword } from "firebase/auth";
import { services } from "@/lib/firebase";
import { authError, validEmail } from "@/features/auth/validation";
import { colors } from "@/theme";

type LoginField = "email" | "password";

function EyeIcon({ hidden }: { hidden: boolean }) {
  return (
    <View style={styles.eyeIcon} accessible={false}>
      <View style={styles.eyeShape}>
        <View style={styles.eyePupil} />
      </View>
      {hidden ? <View style={styles.eyeSlash} /> : null}
    </View>
  );
}

export default function LoginScreen() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [focusedField, setFocusedField] = useState<LoginField | null>(null);

  const lock = useRef(false);

  const handleLogin = async () => {
    if (lock.current) return;

    if (!validEmail(email) || !password) {
      Alert.alert(
        "Kiểm tra thông tin",
        "Vui lòng nhập email hợp lệ và mật khẩu.",
      );
      return;
    }

    if (!services) return;

    lock.current = true;
    setBusy(true);

    try {
      await signInWithEmailAndPassword(
        services.auth,
        email.trim(),
        password,
      );
    } catch (error) {
      Alert.alert("Đăng nhập", authError(error));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  const inputFrameStyle = (field: LoginField) => [
    styles.inputFrame,
    focusedField === field && styles.inputFocused,
  ];

  const showEmulatorNotice =
    __DEV__ && Boolean(services?.auth.emulatorConfig);

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Quay lại"
            onPress={() => router.back()}
            hitSlop={8}
            style={({ pressed }) => [
              styles.backButton,
              pressed && styles.backPressed,
            ]}
          >
            <Text style={styles.backText}>‹  Quay lại</Text>
          </Pressable>

          <View style={styles.headingGroup}>
            <Text accessibilityRole="header" style={styles.title}>
              Đăng nhập
            </Text>
            <Text style={styles.description}>
              Chào mừng bạn trở lại!
            </Text>
          </View>

          <View style={styles.form}>
            <View style={styles.field}>
              <Text style={styles.label}>Email</Text>
              <View style={inputFrameStyle("email")}>
                <TextInput
                  style={styles.inputText}
                  value={email}
                  onChangeText={setEmail}
                  onFocus={() => setFocusedField("email")}
                  onBlur={() => setFocusedField(null)}
                  placeholder="example@email.com"
                  placeholderTextColor="#91A4AA"
                  keyboardType="email-address"
                  textContentType="emailAddress"
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="next"
                  accessibilityLabel="Email"
                />
              </View>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Mật khẩu</Text>
              <View style={inputFrameStyle("password")}>
                <TextInput
                  style={styles.passwordInput}
                  value={password}
                  onChangeText={setPassword}
                  onFocus={() => setFocusedField("password")}
                  onBlur={() => setFocusedField(null)}
                  placeholder="Nhập mật khẩu"
                  placeholderTextColor="#91A4AA"
                  secureTextEntry={!showPassword}
                  textContentType="password"
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="done"
                  onSubmitEditing={handleLogin}
                  accessibilityLabel="Mật khẩu"
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"
                  }
                  accessibilityState={{ selected: showPassword }}
                  hitSlop={4}
                  onPress={() => setShowPassword(value => !value)}
                  style={({ pressed }) => [
                    styles.visibilityButton,
                    pressed && styles.visibilityPressed,
                  ]}
                >
                  <EyeIcon hidden={!showPassword} />
                </Pressable>
              </View>
            </View>

            <Pressable
              accessibilityRole="button"
              onPress={() => router.push("/auth/forgot")}
              style={({ pressed }) => [
                styles.forgotButton,
                pressed && styles.linkPressed,
              ]}
            >
              <Text style={styles.forgotText}>Quên mật khẩu?</Text>
            </Pressable>

            <Pressable
              disabled={busy}
              accessibilityRole="button"
              accessibilityState={{ disabled: busy, busy }}
              onPress={handleLogin}
              style={({ pressed }) => [
                styles.primaryButton,
                pressed && !busy && styles.pressed,
                busy && styles.buttonDisabled,
              ]}
            >
              <Text style={styles.primaryButtonText}>
                {busy ? "Đang đăng nhập..." : "Đăng nhập"}
              </Text>
            </Pressable>
          </View>

          <Pressable
            accessibilityRole="button"
            onPress={() => router.push("/role-select")}
            style={({ pressed }) => [
              styles.signupButton,
              pressed && styles.linkPressed,
            ]}
          >
            <Text style={styles.signupText}>
              Chưa có tài khoản?{" "}
              <Text style={styles.signupEmphasis}>Đăng ký ngay</Text>
            </Text>
          </Pressable>

          {showEmulatorNotice ? (
            <Text style={styles.notice}>
              Chỉ sử dụng tài khoản kiểm thử trong môi trường Emulator.
            </Text>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  flex: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 24,
    gap: 15,
  },
  backButton: {
    alignSelf: "flex-start",
    justifyContent: "center",
    minHeight: 40,
    paddingRight: 12,
  },
  backText: {
    color: colors.primary,
    fontSize: 16,
    fontWeight: "700",
  },
  backPressed: {
    opacity: 0.6,
  },
  headingGroup: {
    gap: 6,
    marginTop: 0,
  },
  title: {
    color: colors.text,
    fontSize: 28,
    lineHeight: 36,
    fontWeight: "800",
  },
  description: {
    color: colors.muted,
    fontSize: 15,
    lineHeight: 22,
  },
  form: {
    gap: 14,
  },
  field: {
    gap: 7,
  },
  label: {
    color: colors.text,
    fontSize: 15,
    lineHeight: 21,
    fontWeight: "600",
  },
  inputFrame: {
    width: "100%",
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1.2,
    borderRadius: 15,
  },
  inputFocused: {
    borderColor: colors.primary,
    borderWidth: 1.8,
  },
  inputText: {
    flex: 1,
    minHeight: 54,
    paddingHorizontal: 16,
    paddingVertical: 13,
    color: colors.text,
    fontSize: 16,
  },
  passwordInput: {
    flex: 1,
    minHeight: 54,
    paddingLeft: 16,
    paddingRight: 4,
    paddingVertical: 13,
    color: colors.text,
    fontSize: 16,
  },
  visibilityButton: {
    width: 48,
    minHeight: 52,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 3,
    borderRadius: 12,
  },
  visibilityPressed: {
    backgroundColor: "#EAF5F4",
  },
  eyeIcon: {
    width: 26,
    height: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  eyeShape: {
    width: 21,
    height: 14,
    borderWidth: 1.7,
    borderColor: colors.primary,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  eyePupil: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.primary,
  },
  eyeSlash: {
    position: "absolute",
    width: 25,
    height: 2,
    borderRadius: 1,
    backgroundColor: colors.primary,
    transform: [{ rotate: "45deg" }],
  },
  forgotButton: {
    alignSelf: "flex-end",
    justifyContent: "center",
    minHeight: 34,
    paddingHorizontal: 2,
    marginTop: -5,
  },
  forgotText: {
    color: colors.primary,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "600",
  },
  linkPressed: {
    opacity: 0.65,
  },
  primaryButton: {
    minHeight: 56,
    borderRadius: 16,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
    paddingHorizontal: 18,
  },
  primaryButtonText: {
    color: colors.white,
    fontSize: 18,
    fontWeight: "800",
  },
  pressed: {
    opacity: 0.82,
  },
  buttonDisabled: {
    opacity: 0.65,
  },
  signupButton: {
    alignSelf: "center",
    justifyContent: "center",
    minHeight: 44,
    paddingHorizontal: 8,
  },
  signupText: {
    color: colors.muted,
    fontSize: 14,
    fontWeight: "500",
    textAlign: "center",
  },
  signupEmphasis: {
    color: colors.primary,
    fontWeight: "700",
  },
  notice: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
    marginTop: "auto",
  },
});
