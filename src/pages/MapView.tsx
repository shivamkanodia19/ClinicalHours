import Navigation from "@/components/Navigation";
import ImmersiveMap from "@/components/ImmersiveMap";
import { SEO } from "@/components/SEO";

/** /map: full-screen map of every geocoded opportunity. */
const MapView = () => (
  <div className="relative min-h-dvh bg-background">
    <SEO
      title="Map of clinical volunteering & shadowing opportunities"
      description="Explore hospitals, clinics, hospices and EMT programs that accept pre-health volunteers on an interactive map. Filter by type and distance. Free."
      path="/map"
    />
    <Navigation />
    <main id="main">
      <ImmersiveMap />
    </main>
  </div>
);

export default MapView;
