import { useLocalSearchParams, useRouter } from "expo-router";
import { parseRequestedUid } from "@/features/connection/caregiverSelection";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { ChevronLeft } from "lucide-react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "@/features/auth/AuthProvider";
import MedicationPanel from "@/features/medication/MedicationPanel";
import CaregiverBottomNav from "@/features/dashboard/CaregiverBottomNav";
import { colors } from "@/theme";

export default function CaregiverMedicationsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ seniorUid?: string | string[] }>();
  const requestedUid = parseRequestedUid(params.seniorUid);
  const { user, profile } = useAuth();
  if (!user || profile?.role !== "family") return null;
  return <SafeAreaView style={s.safe} edges={["top","bottom"]}>
    <View style={s.shell}>
      <View style={s.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Quay lại" style={s.back}
          onPress={() => { if (router.canGoBack()) router.back(); else router.replace("/home/family"); }}>
          <ChevronLeft size={22} color={colors.primary}/><Text style={s.backText}>Quay lại</Text>
        </Pressable>
        <Text style={s.title}>Quản lý thuốc</Text>
      </View>
      <ScrollView style={s.scroll} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <MedicationPanel requestedSeniorUid={requestedUid}/>
      </ScrollView>
      <CaregiverBottomNav active="medication" subpage={!!requestedUid}/>
    </View>
  </SafeAreaView>;
}
const s=StyleSheet.create({
  safe:{flex:1,backgroundColor:colors.background},shell:{flex:1},
  header:{paddingHorizontal:18,paddingTop:5,paddingBottom:5,gap:2},
  back:{minHeight:42,alignSelf:"flex-start",flexDirection:"row",alignItems:"center",gap:2},
  backText:{color:colors.primaryDark,fontSize:15,fontWeight:"700"},
  title:{color:colors.text,fontSize:25,lineHeight:32,fontWeight:"800"},
  scroll:{flex:1},content:{width:"100%",maxWidth:620,alignSelf:"center",padding:16,paddingTop:8,paddingBottom:24},
});
