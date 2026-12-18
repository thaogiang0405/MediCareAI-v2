import { Stack, useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, Button, Text, View } from "react-native";
import { AuthProvider, useAuth } from "@/features/auth/AuthProvider";
import { services } from "@/lib/firebase";
import { ReminderProvider } from "@/features/medication/ReminderProvider";
import { CaregiverAlertProvider } from "@/features/medication/CaregiverAlertProvider";

function Routes() {
  const session = useAuth();
  const router = useRouter();
  const initialHomeKey = useRef<string | null>(null);

  useEffect(() => {
    if (session.status === "guest") {
      initialHomeKey.current = null;
      return;
    }
    if (session.status !== "ready" || !session.user || !session.profile) return;

    const routeKey = session.user.uid + ":" + session.profile.role;
    if (initialHomeKey.current === routeKey) return;
    initialHomeKey.current = routeKey;

    router.replace(session.profile.role === "senior" ? "/home/senior" : "/home/family");
  }, [session.status, session.user?.uid, session.profile?.role, router]);
  if (session.status === "loading") return <View style={{flex:1,justifyContent:"center",alignItems:"center"}}><ActivityIndicator size="large"/><Text>Đang kiểm tra tài khoản...</Text></View>;
  if (session.status === "error") {
    return (
      <View style={{ flex: 1, justifyContent: "center", padding: 24, gap: 16 }}>
        <Text>{session.message}</Text>
        {services ? <Button title="Thử lại" onPress={() => void session.refresh()} /> : null}
        {session.user ? <Button title="Đăng xuất" onPress={() => void session.logout().catch(() => {})} /> : null}
      </View>
    );
  }
  return <Stack screenOptions={{headerShown:false}}>
    <Stack.Protected guard={session.status === "guest"}>
      <Stack.Screen name="auth/login"/>
      <Stack.Screen name="index"/>
      <Stack.Screen name="auth/register"/>
      <Stack.Screen name="role-select"/>
      <Stack.Screen name="auth/forgot"/>
    </Stack.Protected>
    <Stack.Protected guard={session.status === "missing"}>
      <Stack.Screen name="auth/complete-profile"/>
    </Stack.Protected>
    <Stack.Protected guard={session.status === "ready" && session.profile?.role === "senior"}>
      <Stack.Screen name="home/senior"/>
      <Stack.Screen name="my-medications"/>
      <Stack.Screen name="medication-confirmation"/>
      <Stack.Screen name="emergency-contact"/>
    </Stack.Protected>
    <Stack.Protected guard={session.status === "ready" && session.profile?.role === "family"}>
      <Stack.Screen name="home/family"/>
      <Stack.Screen name="family-connections"/>
      <Stack.Screen name="caregiver-medications"/>
    </Stack.Protected>
    <Stack.Protected guard={session.status === "ready"}>
      <Stack.Screen name="profile"/>
      <Stack.Screen name="medication-schedule"/>
      <Stack.Screen name="ocr-probe"/>
      <Stack.Screen name="prescriptions"/>
      <Stack.Screen name="ai-assistant"/>
      <Stack.Screen name="health"/>
    </Stack.Protected>
  </Stack>;
}
export default function RootLayout(){return <SafeAreaProvider><StatusBar style="dark"/><AuthProvider><ReminderProvider><CaregiverAlertProvider><Routes/></CaregiverAlertProvider></ReminderProvider></AuthProvider></SafeAreaProvider>}
