import { Navigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/context/AuthContext";

export const ProtectedRoute = ({ children }) => {
  const { user } = useAuth();

  if (user === null) {
    return (
      <div className="min-h-screen bg-[#050505] flex items-center justify-center" data-testid="auth-loading">
        <Loader2 className="animate-spin text-white/50" size={24} />
      </div>
    );
  }
  if (user === false) return <Navigate to="/auth" replace />;
  return children;
};
