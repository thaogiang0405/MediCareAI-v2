import { useRef } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import { useAuth } from "@/features/auth/AuthProvider";
import MedicationPanel from "@/features/medication/MedicationPanel";
import { colors } from "@/theme";

export default function MyMedicationsScreen() {
  const router = useRouter();
  const scroll = useRef<ScrollView>(null);
  const { user, profile } = useAuth();
  if (!user || profile?.role !== "senior") return null;
  return <SafeAreaView style={s.safe} edges={["top","bottom","left","right"]}>
    <View style={s.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="Quay lại" style={s.back} onPress={()=>{if(router.canGoBack())router.back();else router.replace("/home/senior");}}><ChevronLeft size={23} color={colors.primary}/><Text style={s.backText}>Quay lại</Text></Pressable>
      <Text accessibilityRole="header" style={s.title}>Thuốc của tôi</Text>
    </View>
    <ScrollView ref={scroll} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled"><MedicationPanel compact view="medications" onDetailChange={()=>scroll.current?.scrollTo({y:0,animated:false})}/></ScrollView>
  </SafeAreaView>;
}
const s=StyleSheet.create({safe:{flex:1,backgroundColor:colors.background},header:{paddingHorizontal:18,paddingBottom:8,gap:4},back:{minHeight:48,alignSelf:"flex-start",flexDirection:"row",alignItems:"center",gap:3},backText:{color:colors.primaryDark,fontSize:16,fontWeight:"700"},title:{color:colors.text,fontSize:27,fontWeight:"800"},content:{width:"100%",maxWidth:620,alignSelf:"center",padding:18,paddingBottom:28}});
