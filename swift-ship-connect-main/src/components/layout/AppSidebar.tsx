import { Link, useLocation, useNavigate } from "react-router-dom";
import { cn } from "@/lib/utils";
import { useFirebaseAuth } from "@/contexts/FirebaseAuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Logo } from "@/components/ui/Logo";
import { LanguageSwitcher } from "@/components/ui/LanguageSwitcher";
import { CurrencySwitcher } from "@/components/ui/CurrencySwitcher";
import {
  LayoutDashboard,
  Package,
  Truck,
  Star,
  Users,
  Settings,
  LogOut,
  Shield,
  MessageSquare,
  Heart,
  User,
  BarChart3,
  FileText,
  Navigation,
  Plus,
  Wallet,
  MapPin,
  Headphones,
} from "lucide-react";

interface NavItem {
  title: string;
  icon: React.ElementType;
  href: string;
  badge?: string;
  action?: () => void;
}

interface NavSection {
  label: string;
  items: NavItem[];
}

const clientNavSections: NavSection[] = [
  {
    label: "nav.main",
    items: [
      { title: "nav.dashboard",    icon: LayoutDashboard, href: "/dashboard" },
      { title: "orders.createNew", icon: Plus,            href: "/dashboard#create-order", badge: "new" },
    ],
  },
  {
    label: "nav.myOrders",
    items: [
      { title: "orders.myOrders",  icon: Package,  href: "/dashboard#orders" },
      { title: "deals.myDeals",    icon: FileText, href: "/dashboard#deals" },
      { title: "nav.tracking",     icon: MapPin,   href: "/dashboard#tracking" },
      { title: "favorites.title",  icon: Heart,    href: "/dashboard#favorites" },
    ],
  },
  {
    label: "nav.tools",
    items: [
      { title: "nav.documents",      icon: FileText,    href: "/documents" },
      { title: "subscription.title", icon: Wallet,      href: "/subscription" },
      {
        title: "nav.support",
        icon: Headphones,
        href: "/support",
        action: () => window.dispatchEvent(new CustomEvent("toggleSupportChat")),
      },
    ],
  },
];

const carrierNavSections: NavSection[] = [
  {
    label: "nav.main",
    items: [
      { title: "nav.dashboard",       icon: LayoutDashboard, href: "/dashboard" },
      { title: "orders.available",    icon: Truck,           href: "/dashboard#available" },
    ],
  },
  {
    label: "nav.myWork",
    items: [
      { title: "carrier.myResponses", icon: MessageSquare, href: "/dashboard#responses" },
      { title: "deals.myDeals",       icon: FileText,      href: "/dashboard#deals" },
    ],
  },
  {
    label: "nav.tools",
    items: [
      { title: "carrier.navigation",  icon: Navigation,  href: "/dashboard#navigation" },
      { title: "carrier.achievements",icon: Star,        href: "/dashboard#achievements" },
      { title: "nav.documents",       icon: FileText,    href: "/documents" },
      { title: "carrier.preferences", icon: Settings,    href: "/dashboard#settings" },
      { title: "subscription.title",  icon: Wallet,      href: "/subscription" },
      {
        title: "nav.support",
        icon: Headphones,
        href: "/support",
        action: () => window.dispatchEvent(new CustomEvent("toggleSupportChat")),
      },
    ],
  },
];

const adminNavSections: NavSection[] = [
  {
    label: "nav.main",
    items: [
      { title: "nav.dashboard",    icon: LayoutDashboard, href: "/dashboard" },
      { title: "admin.users",      icon: Users,           href: "/admin#users" },
      { title: "admin.deals",      icon: FileText,        href: "/admin#deals" },
      { title: "admin.analytics",  icon: BarChart3,       href: "/admin#analytics" },
      { title: "nav.documents",    icon: FileText,        href: "/documents" },
      { title: "nav.support",      icon: Headphones,      href: "/admin#support" },
    ],
  },
];


export const AppSidebar = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, role, signOut } = useFirebaseAuth();
  const { t } = useLanguage();

  const sections =
    role === "admin" ? adminNavSections :
    role === "carrier" ? carrierNavSections :
    clientNavSections;

  const handleSignOut = async () => {
    await signOut();
    navigate("/");
  };

  const getRoleColor = () => {
    switch (role) {
      case "client":  return "bg-customer/10 text-customer";
      case "carrier": return "bg-driver/10 text-driver";
      case "admin":   return "bg-admin/10 text-admin";
      default:        return "bg-primary/10 text-primary";
    }
  };

  const getRoleIcon = () => {
    switch (role) {
      case "client":  return <User className="w-3.5 h-3.5" />;
      case "carrier": return <Truck className="w-3.5 h-3.5" />;
      case "admin":   return <Shield className="w-3.5 h-3.5" />;
      default:        return <User className="w-3.5 h-3.5" />;
    }
  };

  const isActive = (href: string) => {
    if (href.includes("#")) {
      return location.pathname + location.hash === href;
    }
    return location.pathname === href && !location.hash;
  };

  return (
    <TooltipProvider>
      <aside className="fixed left-0 top-0 z-40 h-screen w-64 bg-sidebar border-r border-sidebar-border flex flex-col">
        {/* Logo */}
        <div className="flex items-center h-16 px-4 border-b border-sidebar-border">
          <Link to="/" className="flex items-center gap-2.5 group">
            <Logo size="sm" showText={true} />
          </Link>
        </div>

        {/* Navigation Sections */}
        <nav className="flex-1 px-3 py-4 space-y-4 overflow-y-auto scrollbar-thin">
          {sections.map((section) => (
            <div key={section.label}>
              {/* Section Label */}
              <p className="px-3 mb-1 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/60">
                {t(section.label) || section.label}
              </p>

              {/* Section Items */}
              <div className="space-y-0.5">
                {section.items.map((item) => {
                  const active = isActive(item.href);
                  return (
                    <button
                      key={item.href}
                      onClick={() => item.action ? item.action() : navigate(item.href)}
                      className={cn(
                        "w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-200 text-left",
                        "hover:bg-accent group relative",
                        active && "bg-primary/10 text-primary font-medium",
                        !active && "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      <item.icon
                        className={cn(
                          "w-4.5 h-4.5 flex-shrink-0 transition-colors",
                          active && "text-primary",
                          !active && "text-muted-foreground group-hover:text-foreground"
                        )}
                      />
                      <span className="text-sm truncate flex-1">
                        {t(item.title) || item.title}
                      </span>
                      {item.badge && (
                        <span className="text-[10px] font-bold bg-primary text-primary-foreground px-1.5 py-0.5 rounded-full uppercase">
                          {item.badge}
                        </span>
                      )}
                      {active && (
                        <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-6 bg-primary rounded-r-full" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

        </nav>

        {/* Language + Currency switchers */}
        <div className="border-t border-sidebar-border px-3 py-2 flex items-center gap-1">
          <span className="text-xs text-muted-foreground flex-1">{t("settings.language")}</span>
          <CurrencySwitcher />
          <LanguageSwitcher />
        </div>

        {/* User Section */}
        <div className="border-t border-sidebar-border p-3">
          <div className="flex items-center gap-3 px-2 py-2 rounded-xl">
            <Avatar className="w-9 h-9 flex-shrink-0">
              <AvatarFallback className={cn("text-sm font-medium", getRoleColor())}>
                {user?.email?.charAt(0).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">
                {user?.email?.split("@")[0]}
              </p>
              <div className="flex items-center gap-1.5 mt-0.5">
                {getRoleIcon()}
                <span className="text-xs text-muted-foreground capitalize">
                  {t(`role.${role}`) || role}
                </span>
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="flex gap-2 mt-2">
            <Tooltip delayDuration={0}>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => navigate("/profile")}
                  className="h-9 w-9"
                >
                  <Settings className="w-4 h-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="top">{t("nav.profile") || "Профиль"}</TooltipContent>
            </Tooltip>

            <Tooltip delayDuration={0}>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={handleSignOut}
                  className="h-9 w-9 text-destructive hover:text-destructive hover:bg-destructive/10"
                >
                  <LogOut className="w-4 h-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="top">{t("auth.logout") || "Выйти"}</TooltipContent>
            </Tooltip>
          </div>
        </div>
      </aside>
    </TooltipProvider>
  );
};
