import { MapProvider } from 'react-map-gl/maplibre';
import { MapComponent } from './components/map';
import { RoutePlanner } from './components/route-planner';
import { SettingsPanel } from './components/settings-panel/settings-panel';
import { Toaster } from '@/components/ui/sonner';
import { LlmChatbot } from './components/driver-recommend/simulation/llm-chatbot';
import { useParams } from '@tanstack/react-router';

export const App = () => {
  const params = useParams({ strict: false }) as { activeTab?: string };
  const isSimulation = params?.activeTab === 'simulation';

  return (
    <MapProvider>
      <MapComponent />
      <RoutePlanner />
      <SettingsPanel />
      {isSimulation && <LlmChatbot />}
      <Toaster position="bottom-center" duration={5000} richColors />
    </MapProvider>
  );
};
