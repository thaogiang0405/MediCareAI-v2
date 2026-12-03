import { useRouter } from "expo-router";
import { HeartPulse, LayoutDashboard, Pill, Users } from "lucide-react-native";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors } from "@/theme";

export type CaregiverTab = "overview" | "people" | "medication" | "health";
const tabs = [
  { id: "overview", label: "Tổng quan", href: "/home/family", Icon: LayoutDashboard },
  { id: "people", label: "Người thân", href: "/family-connections", Icon: Users },
  { id: "medication", label: "Thuốc", href: "/caregiver-medications", Icon: Pill },
  { id: "health", label: "Sức khỏe", href: "/health", Icon: HeartPulse },
] as const;

export default function CaregiverBottomNav({ active, subpage = false, disabled = false, onActivePress }: { active: CaregiverTab; subpage?: boolean; disabled?: boolean; onActivePress?: () => void }) {
  const router = useRouter();
  return <View style={s.bar}>
    {tabs.map(item => {
      const selected = item.id === active;
      const Icon = item.Icon;
      return <Pressable key={item.id} accessibilityRole="tab" accessibilityLabel={item.label}
        accessibilityState={{ selected, disabled }} disabled={disabled} onPress={() => {
          if (selected && onActivePress) { onActivePress(); return; }
          if (selected && !subpage) return;
          if (item.id === "people") router.navigate({pathname: "/family-connections", params: {connectionId: ""}});
          else if (item.id === "medication") router.navigate({pathname: "/caregiver-medications", params: {seniorUid: ""}});
          else if (item.id === "health") router.navigate({pathname: "/health", params: {seniorUid: ""}});
          else router.navigate(item.href);
        }}
        style={({pressed}) => [s.tab, selected && s.active, pressed && s.pressed]}>
        <Icon size={20} color={selected ? colors.primaryDark : colors.muted} strokeWidth={selected ? 2.4 : 2}/>
        <Text style={[s.label, selected && s.labelActive]}>{item.label}</Text>
      </Pressable>;
    })}
  </View>;
}

const s = StyleSheet.create({
  bar:{minHeight:62,flexDirection:"row",alignItems:"center",justifyContent:"space-around",paddingHorizontal:6,paddingTop:5,borderTopWidth:1,borderTopColor:colors.border,backgroundColor:colors.surface},
  tab:{flex:1,minWidth:0,minHeight:52,alignItems:"center",justifyContent:"center",gap:4,borderRadius:12},
  active:{backgroundColor:colors.soft},label:{color:colors.muted,fontSize:12,lineHeight:16,fontWeight:"700"},
  labelActive:{color:colors.primaryDark,fontWeight:"800"},pressed:{opacity:0.72},
});
