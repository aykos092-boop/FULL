import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { CurrencyProvider } from "@/contexts/CurrencyContext";
import { ThemeProvider } from "@/hooks/useTheme";
import { FirebaseAuthProvider } from "@/contexts/FirebaseAuthContext";
import { EmailVerificationWrapper } from "@/components/auth/EmailVerificationWrapper";
import Index from "./pages/Index";
import Auth from "./pages/Auth";
import Dashboard from "./pages/Dashboard";
import OrderResponses from "./pages/OrderResponses";
import OrderChat from "./pages/OrderChat";
import DealChat from "./pages/DealChat";
import UserProfile from "./pages/UserProfile";
import AdminDashboard from "./pages/AdminDashboard";
import AdminLogin from "./pages/AdminLogin";
import ApiDocs from "./pages/ApiDocs";
import Subscription from "./pages/Subscription";
import NotFound from "./pages/NotFound";
import UnifiedNavigator from "./pages/UnifiedNavigator";
import ClientTracking from "./pages/ClientTracking";
import { LogisticsDashboard } from "./pages/LogisticsDashboard";
import { ShowcaseMap } from "./pages/ShowcaseMap";
import TelegramAuth from "./pages/TelegramAuth";
import Documents from "./pages/Documents";
import Analytics from "./pages/Analytics";
import 'mapbox-gl/dist/mapbox-gl.css';
import './components/map/MapboxGLStyles.css';
import './components/map/Mapbox3DStyles.css';

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <ThemeProvider>
      <LanguageProvider>
        <CurrencyProvider>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          <FirebaseAuthProvider>
            <BrowserRouter>
              <EmailVerificationWrapper>
                <Routes>
                  <Route path="/" element={<Index />} />
                  <Route path="/login" element={<Auth />} />
                  <Route path="/signup" element={<Auth />} />
                  <Route path="/auth" element={<Auth />} />
                  <Route path="/register" element={<Auth />} />
                  <Route path="/telegram-auth" element={<TelegramAuth />} />
                  <Route path="/admin-login" element={<AdminLogin />} />
                  <Route path="/dashboard" element={<Dashboard />} />
                  <Route path="/orders/:orderId/responses" element={<OrderResponses />} />
                  <Route path="/orders/:orderId/chat/:carrierId" element={<OrderChat />} />
                  <Route path="/deals/:dealId/chat" element={<DealChat />} />
                  {/* Client Tracking - real-time driver location for clients */}
                  <Route path="/tracking/:dealId" element={<ClientTracking />} />
                  {/* Unified Navigator - single navigation component */}
                  <Route path="/navigate/:dealId" element={<UnifiedNavigator />} />
                  <Route path="/navigator" element={<UnifiedNavigator />} />
                  <Route path="/navigator/order/:orderId" element={<UnifiedNavigator />} />
                  <Route path="/navigator/deal/:dealId" element={<UnifiedNavigator />} />
                  <Route path="/admin" element={<AdminDashboard />} />
                  <Route path="/subscription" element={<Subscription />} />
                  <Route path="/profile" element={<UserProfile />} />
                  <Route path="/profile/:userId" element={<UserProfile />} />
                  <Route path="/api-docs" element={<ApiDocs />} />
                  <Route path="/logistics" element={<LogisticsDashboard />} />
                  <Route path="/showcase" element={<ShowcaseMap />} />
                  <Route path="/documents" element={<Documents />} />
                  <Route path="/analytics" element={<Analytics />} />
                  {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
                  <Route path="*" element={<NotFound />} />
                </Routes>
              </EmailVerificationWrapper>
            </BrowserRouter>
          </FirebaseAuthProvider>
        </TooltipProvider>
        </CurrencyProvider>
      </LanguageProvider>
    </ThemeProvider>
  </QueryClientProvider>
);

export default App;
