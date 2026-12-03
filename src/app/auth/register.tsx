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
import { useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { createUserWithEmailAndPassword, validatePassword } from "firebase/auth";
import { services } from "@/lib/firebase";
import { completeProfile } from "@/features/profile/profile";
import { isValidPhoneNumber, normalizePhoneNumber } from "@/features/profile/phone";
import { authError, isRole, validEmail, validName } from "@/features/auth/validation";
import { useAuth } from "@/features/auth/AuthProvider";
import { colors } from "@/theme";

type RegistrationField = "name" | "phone" | "email" | "password" | "confirm";

function RequiredLabel({ children }: { children: string }) {
  return (
    <Text style={styles.label}>
      {children}
      <Text style={styles.requiredMark}> *</Text>
    </Text>
  );
}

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

export default function RegisterScreen() {
  const router = useRouter();
  const { role } = useLocalSearchParams<{ role?: string }>();
  const { refresh } = useAuth();

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [focusedField, setFocusedField] = useState<RegistrationField | null>(null);
  const [nameTouched, setNameTouched] = useState(false);
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [emailTouched, setEmailTouched] = useState(false);
  const [passwordTouched, setPasswordTouched] = useState(false);
  const [confirmTouched, setConfirmTouched] = useState(false);

  const lock = useRef(false);

  const roleLabel =
    role === "senior"
      ? "Người cao tuổi"
      : role === "family"
        ? "Người thân"
        : "Chưa chọn";

  const nameError =
    nameTouched && !validName(name)
      ? "Vui lòng nhập họ và tên hợp lệ."
      : null;
  const phoneError =
    phoneTouched && !isValidPhoneNumber(phone)
      ? "Vui lòng nhập số điện thoại hợp lệ."
      : null;
  const emailError =
    emailTouched && !validEmail(email)
      ? "Vui lòng nhập địa chỉ email hợp lệ."
      : null;
  const passwordError =
    passwordTouched && password.length < 6
      ? "Mật khẩu cần ít nhất 6 ký tự."
      : null;
  const confirmError =
    confirmTouched && !confirm
      ? "Vui lòng xác nhận mật khẩu."
      : confirm.length > 0 && confirm !== password
        ? "Mật khẩu xác nhận chưa trùng khớp."
        : null;

  const logFailure = (stage: string, error: unknown) => {
    if (__DEV__) {
      const code =
        typeof error === "object" &&
        error &&
        "code" in error &&
        typeof error.code === "string"
          ? error.code
          : "unknown";
      console.log("[MediCare Auth]", stage, code);
    }
  };

  const handleRegister = async () => {
    if (lock.current) return;

    if (!isRole(role)) {
      router.replace("/role-select");
      return;
    }

    if (!validName(name) || !validEmail(email)) {
      Alert.alert(
        "Kiểm tra thông tin",
        "Vui lòng nhập họ tên và email hợp lệ.",
      );
      return;
    }

    if (!isValidPhoneNumber(phone)) {
      Alert.alert("Số điện thoại", "Vui lòng nhập số điện thoại hợp lệ.");
      return;
    }

    if (password.length < 6 || password !== confirm) {
      Alert.alert(
        "Kiểm tra mật khẩu",
        "Mật khẩu cần ít nhất 6 ký tự và xác nhận phải trùng khớp.",
      );
      return;
    }

    if (!services) return;

    lock.current = true;
    setBusy(true);
    let step = "password-policy";

    try {
      // Auth Emulator does not implement the password-policy endpoint.
      // Keep the existing local minimum and confirmation checks for the Emulator.
      // Real Firebase staging continues to enforce its configured password policy.
      if (!services.auth.emulatorConfig) {
        const policy = await validatePassword(services.auth, password);
        if (!policy.isValid) {
          Alert.alert(
            "Mật khẩu",
            "Mật khẩu chưa đáp ứng yêu cầu bảo mật.",
          );
          return;
        }
      }

      step = "create-account";
      const credential = await createUserWithEmailAndPassword(
        services.auth,
        email.trim(),
        password,
      );

      if (__DEV__) {
        console.log("[MediCare Auth]", "create-account", "success");
      }

      try {
        await completeProfile(credential.user, name, role, normalizePhoneNumber(phone));
      } catch (error) {
        logFailure("complete-profile", error);
        Alert.alert(
          "Hoàn tất hồ sơ",
          "Tài khoản đã được tạo. Vui lòng hoàn tất hồ sơ hoặc đăng nhập lại.",
        );
      }

      step = "refresh-session";
      await refresh();
    } catch (error) {
      logFailure(step, error);
      Alert.alert("Đăng ký", authError(error));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  const inputFrameStyle = (
    field: RegistrationField,
    hasError: boolean,
  ) => [
    styles.inputFrame,
    focusedField === field && styles.inputFocused,
    hasError && styles.inputError,
  ];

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
            <Text style={styles.title}>Tạo tài khoản</Text>
            <Text style={styles.description}>
              Điền thông tin cơ bản để bắt đầu sử dụng MediCare AI.
            </Text>
            <View style={styles.roleBadge}>
              <View style={styles.roleDot} />
              <Text style={styles.roleBadgeText}>Vai trò: {roleLabel}</Text>
            </View>
          </View>

          <View style={styles.form}>
            <View style={styles.field}>
              <RequiredLabel>Họ và tên</RequiredLabel>
              <View style={inputFrameStyle("name", Boolean(nameError))}>
                <TextInput
                  style={styles.inputText}
                  value={name}
                  onChangeText={setName}
                  onFocus={() => setFocusedField("name")}
                  onBlur={() => {
                    setFocusedField(null);
                    setNameTouched(true);
                  }}
                  placeholder="Nguyễn Văn An"
                  placeholderTextColor="#91A4AA"
                  textContentType="name"
                  autoCapitalize="words"
                  autoCorrect={false}
                  accessibilityLabel="Họ và tên"
                />
              </View>
              {nameError ? (
                <Text style={styles.errorText}>{nameError}</Text>
              ) : null}
            </View>

            <View style={styles.field}>
              <RequiredLabel>Số điện thoại</RequiredLabel>
              <View style={inputFrameStyle("phone", Boolean(phoneError))}>
                <TextInput
                  style={styles.inputText}
                  value={phone}
                  onChangeText={setPhone}
                  onFocus={() => setFocusedField("phone")}
                  onBlur={() => {
                    setFocusedField(null);
                    setPhoneTouched(true);
                  }}
                  placeholder="0912 345 678"
                  placeholderTextColor="#91A4AA"
                  keyboardType="phone-pad"
                  textContentType="telephoneNumber"
                  autoComplete="tel"
                  maxLength={20}
                  accessibilityLabel="Số điện thoại"
                />
              </View>
              {phoneError ? (
                <Text style={styles.errorText}>{phoneError}</Text>
              ) : (
                <Text style={styles.hintText}>
                  Số này sẽ được lưu trong hồ sơ để người thân có thể liên hệ.
                </Text>
              )}
            </View>

            <View style={styles.field}>
              <RequiredLabel>Email</RequiredLabel>
              <View style={inputFrameStyle("email", Boolean(emailError))}>
                <TextInput
                  style={styles.inputText}
                  value={email}
                  onChangeText={setEmail}
                  onFocus={() => setFocusedField("email")}
                  onBlur={() => {
                    setFocusedField(null);
                    setEmailTouched(true);
                  }}
                  placeholder="example@email.com"
                  placeholderTextColor="#91A4AA"
                  keyboardType="email-address"
                  textContentType="emailAddress"
                  autoCapitalize="none"
                  autoCorrect={false}
                  accessibilityLabel="Email"
                />
              </View>
              {emailError ? (
                <Text style={styles.errorText}>{emailError}</Text>
              ) : null}
            </View>

            <View style={styles.field}>
              <RequiredLabel>Mật khẩu</RequiredLabel>
              <View
                style={inputFrameStyle("password", Boolean(passwordError))}
              >
                <TextInput
                  style={styles.passwordInput}
                  value={password}
                  onChangeText={setPassword}
                  onFocus={() => setFocusedField("password")}
                  onBlur={() => {
                    setFocusedField(null);
                    setPasswordTouched(true);
                  }}
                  placeholder="Nhập mật khẩu"
                  placeholderTextColor="#91A4AA"
                  secureTextEntry={!showPassword}
                  textContentType="newPassword"
                  autoCapitalize="none"
                  autoCorrect={false}
                  accessibilityLabel="Mật khẩu"
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"
                  }
                  accessibilityState={{ selected: showPassword }}
                  hitSlop={4}
                  onPress={() => setShowPassword((value) => !value)}
                  style={({ pressed }) => [
                    styles.visibilityButton,
                    pressed && styles.visibilityPressed,
                  ]}
                >
                  <EyeIcon hidden={!showPassword} />
                </Pressable>
              </View>
              {passwordError ? (
                <Text style={styles.errorText}>{passwordError}</Text>
              ) : (
                <Text style={styles.hintText}>
                  Mật khẩu cần có ít nhất 6 ký tự.
                </Text>
              )}
            </View>

            <View style={styles.field}>
              <RequiredLabel>Xác nhận mật khẩu</RequiredLabel>
              <View
                style={inputFrameStyle("confirm", Boolean(confirmError))}
              >
                <TextInput
                  style={styles.passwordInput}
                  value={confirm}
                  onChangeText={setConfirm}
                  onFocus={() => setFocusedField("confirm")}
                  onBlur={() => {
                    setFocusedField(null);
                    setConfirmTouched(true);
                  }}
                  placeholder="Nhập lại mật khẩu"
                  placeholderTextColor="#91A4AA"
                  secureTextEntry={!showConfirmPassword}
                  textContentType="newPassword"
                  autoCapitalize="none"
                  autoCorrect={false}
                  accessibilityLabel="Xác nhận mật khẩu"
                  returnKeyType="done"
                  onSubmitEditing={handleRegister}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    showConfirmPassword
                      ? "Ẩn mật khẩu xác nhận"
                      : "Hiện mật khẩu xác nhận"
                  }
                  accessibilityState={{
                    selected: showConfirmPassword,
                  }}
                  hitSlop={4}
                  onPress={() =>
                    setShowConfirmPassword((value) => !value)
                  }
                  style={({ pressed }) => [
                    styles.visibilityButton,
                    pressed && styles.visibilityPressed,
                  ]}
                >
                  <EyeIcon hidden={!showConfirmPassword} />
                </Pressable>
              </View>
              {confirmError ? (
                <Text style={styles.errorText}>{confirmError}</Text>
              ) : null}
            </View>

            <Pressable
              disabled={busy}
              accessibilityRole="button"
              onPress={handleRegister}
              style={({ pressed }) => [
                styles.primaryButton,
                pressed && !busy && styles.pressed,
                busy && styles.buttonDisabled,
              ]}
            >
              <Text style={styles.primaryButtonText}>
                {busy ? "Đang tạo tài khoản..." : "Tạo tài khoản"}
              </Text>
            </Pressable>
          </View>

          <Pressable
            accessibilityRole="button"
            onPress={() => router.push("/auth/login")}
            style={styles.linkButton}
          >
            <Text style={styles.linkText}>
              Đã có tài khoản? <Text style={styles.linkEmphasis}>Đăng nhập</Text>
            </Text>
          </Pressable>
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
  roleBadge: {
    alignSelf: "flex-start",
    minHeight: 34,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#C9E3E1",
    backgroundColor: "#EAF5F4",
  },
  roleDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.primary,
  },
  roleBadgeText: {
    color: colors.primaryDark,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700",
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
  requiredMark: {
    color: colors.primary,
    fontWeight: "800",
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
  inputError: {
    borderColor: "#B42318",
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
  hintText: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
  },
  errorText: {
    color: "#B42318",
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "500",
  },
  primaryButton: {
    minHeight: 56,
    borderRadius: 16,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 3,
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
  linkButton: {
    alignSelf: "center",
    justifyContent: "center",
    minHeight: 44,
    paddingHorizontal: 8,
  },
  linkText: {
    color: colors.muted,
    fontSize: 14,
    fontWeight: "500",
    textAlign: "center",
  },
  linkEmphasis: {
    color: colors.primary,
    fontWeight: "700",
  },
});
