import { DollarSign } from "lucide-react";
import { useCurrency, CURRENCIES, CurrencyCode } from "@/contexts/CurrencyContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

const POPULAR: CurrencyCode[] = ["UZS", "USD", "EUR", "RUB", "KZT"];
const OTHER: CurrencyCode[] = ["CNY", "TRY", "AED", "GBP", "INR"];

export const CurrencySwitcher = () => {
  const { currency, setCurrency, currencyInfo } = useCurrency();
  const { t } = useLanguage();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="gap-1.5 transition-all duration-300 hover:scale-105"
          title={t("currency.switcher")}
        >
          <span className="text-base">{currencyInfo.flag}</span>
          <span className="hidden sm:inline text-xs font-semibold text-muted-foreground">
            {currencyInfo.code}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52 animate-scale-in">
        <DropdownMenuLabel className="text-xs text-muted-foreground flex items-center gap-1.5">
          <DollarSign className="w-3.5 h-3.5" />
          {t("currency.switcher")}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />

        {POPULAR.map((code) => {
          const info = CURRENCIES[code];
          return (
            <DropdownMenuItem
              key={code}
              onClick={() => setCurrency(code)}
              className={cn(
                "flex items-center gap-3 cursor-pointer transition-all duration-200",
                currency === code && "bg-primary/10 text-primary font-medium"
              )}
            >
              <span className="text-base w-5 text-center">{info.flag}</span>
              <span className="flex-1 text-sm">{info.name}</span>
              <span className="text-xs text-muted-foreground font-mono">{info.symbol}</span>
              {currency === code && (
                <div className="w-1.5 h-1.5 rounded-full bg-primary" />
              )}
            </DropdownMenuItem>
          );
        })}

        <DropdownMenuSeparator />

        {OTHER.map((code) => {
          const info = CURRENCIES[code];
          return (
            <DropdownMenuItem
              key={code}
              onClick={() => setCurrency(code)}
              className={cn(
                "flex items-center gap-3 cursor-pointer transition-all duration-200",
                currency === code && "bg-primary/10 text-primary font-medium"
              )}
            >
              <span className="text-base w-5 text-center">{info.flag}</span>
              <span className="flex-1 text-sm">{info.name}</span>
              <span className="text-xs text-muted-foreground font-mono">{info.symbol}</span>
              {currency === code && (
                <div className="w-1.5 h-1.5 rounded-full bg-primary" />
              )}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
