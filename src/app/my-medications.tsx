import { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Stack, useFocusEffect, useRouter } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import { useAuth } from "@/features/auth/AuthProvider";
import MedicationPanel from "@/features/medication/MedicationPanel";
import { colors } from "@/theme";

export default function MyMedicationsScreen() {
  const router = useRouter();
  const scroll = useRef<ScrollViewInstance>(null);
  const { user, profile } = useAuth();
  const [detailId, setDetailId] = useState<string | null>(null);
  const offset = useRef(0);
  const listOffset = useRef(0);
  const pendingScroll = useRef<number | null>(null);
  const selectDetail = useCallback((id: string | null) => {
    if (id !== null && detailId === null) listOffset.current = offset.current;
    pendingScroll.current = id === null ? listOffset.current : 0;
    setDetailId(id);
  }, [detailId]);
  const restoreScroll = useCallback(() => {
    if (pendingScroll.current === null) return;
    scroll.current?.scrollTo({ y: pendingScroll.current, animated: false });
  }, []);
  useEffect(() => {
    if (pendingScroll.current === null) return;
    let second = 0;
    const first = requestAnimationFrame(() => {
      restoreScroll();
      second = requestAnimationFrame(() => { restoreScroll(); pendingScroll.current = null; });
    });
    return () => { cancelAnimationFrame(first); if (second) cancelAnimationFrame(second); };
  }, [detailId, restoreScroll]);
  useFocusEffect(useCallback(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (detailId === null) return false;
      selectDetail(null);
      return true;
    });
    return () => subscription.remove();
  }, [detailId, selectDetail]));
  if (!user || profile?.role !== "senior") return null;
  return <SafeAreaView style={s.safe} edges={["top","bottom","left","right"]}>
    <Stack.Screen options={{gestureEnabled: detailId === null}} />
    <View style={s.header}>
      <Pressable accessibilityRole="button" accessibilityLabel={detailId !== null ? "Quay lại danh sách thuốc" : "Quay lại"} style={s.back} onPress={()=>{if(detailId!==null)selectDetail(null);else if(router.canGoBack())router.back();else router.replace("/home/senior");}}><ChevronLeft size={23} color={colors.primary}/><Text style={s.backText}>Quay lại</Text></Pressable>
      <Text accessibilityRole="header" style={s.title}>{detailId!==null ? "Chi tiết thuốc" : "Thuốc của tôi"}</Text>
    </View>
    <ScrollView ref={scroll} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" scrollEventThrottle={16} onScroll={e=>{offset.current=e.nativeEvent.contentOffset.y;}} onContentSizeChange={restoreScroll}><MedicationPanel compact view="medications" detailId={detailId} onDetailChange={selectDetail}/></ScrollView>
  </SafeAreaView>;
}
const s=StyleSheet.create({safe:{flex:1,backgroundColor:colors.background},header:{paddingHorizontal:18,paddingBottom:8,gap:4},back:{minHeight:48,alignSelf:"flex-start",flexDirection:"row",alignItems:"center",gap:3},backText:{color:colors.primaryDark,fontSize:16,fontWeight:"700"},title:{color:colors.text,fontSize:27,fontWeight:"800"},content:{width:"100%",maxWidth:620,alignSelf:"center",padding:18,paddingBottom:28}});
