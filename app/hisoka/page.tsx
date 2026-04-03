import { AppTabBar } from "@/app/components/AppTabBar";
import { HisokaPanel } from "@/app/components/HisokaPanel";

export default function HisokaPage() {
  return (
    <div className="min-h-screen overflow-x-clip bg-zinc-50 lowercase">
      <AppTabBar activeTab="hisoka" />
      <HisokaPanel />
    </div>
  );
}
