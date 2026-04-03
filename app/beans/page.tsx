import { AppTabBar } from "@/app/components/AppTabBar";
import { BeansPanel } from "@/app/components/BeansPanel";

export default function BeansPage() {
  return (
    <div className="min-h-screen overflow-x-clip bg-black lowercase">
      <AppTabBar activeTab="beans" />
      <BeansPanel />
    </div>
  );
}
