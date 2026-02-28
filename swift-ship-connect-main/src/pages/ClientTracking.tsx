import { useParams, useNavigate } from "react-router-dom";
import { useEffect } from "react";
import { useFirebaseAuth } from "@/contexts/FirebaseAuthContext";
import { ClientTrackingPanel } from "@/components/tracking/ClientTrackingPanel";

const ClientTracking = () => {
  const { dealId } = useParams<{ dealId: string }>();
  const { user, loading: authLoading } = useFirebaseAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!authLoading && !user) navigate("/login");
  }, [user, authLoading, navigate]);

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-primary" />
          <p className="text-sm text-muted-foreground">Загрузка...</p>
        </div>
      </div>
    );
  }

  if (!dealId) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <p className="text-muted-foreground">Сделка не найдена</p>
      </div>
    );
  }

  // Full-screen, no sidebar — tracking is a standalone map-first experience
  return (
    <div className="h-screen w-screen overflow-hidden bg-background">
      <ClientTrackingPanel dealId={dealId} />
    </div>
  );
};

export default ClientTracking;
