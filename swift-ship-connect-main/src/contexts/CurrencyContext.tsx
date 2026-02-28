import React, { createContext, useContext, useState, useEffect, ReactNode } from "react";

export type CurrencyCode = "UZS" | "USD" | "EUR" | "RUB" | "KZT" | "GBP" | "CNY" | "TRY" | "AED" | "INR";

interface CurrencyInfo {
  code: CurrencyCode;
  symbol: string;
  name: string;
  flag: string;
  locale: string;
  decimals: number;
  // Rate relative to USD (1 USD = X currency)
  rateFromUSD: number;
}

export const CURRENCIES: Record<CurrencyCode, CurrencyInfo> = {
  UZS: { code: "UZS", symbol: "so'm", name: "Uzbek Sum",       flag: "🇺🇿", locale: "uz-UZ", decimals: 0,  rateFromUSD: 12800  },
  USD: { code: "USD", symbol: "$",     name: "US Dollar",       flag: "🇺🇸", locale: "en-US", decimals: 2,  rateFromUSD: 1      },
  EUR: { code: "EUR", symbol: "€",     name: "Euro",            flag: "🇪🇺", locale: "de-DE", decimals: 2,  rateFromUSD: 0.92   },
  RUB: { code: "RUB", symbol: "₽",     name: "Russian Ruble",   flag: "🇷🇺", locale: "ru-RU", decimals: 2,  rateFromUSD: 91     },
  KZT: { code: "KZT", symbol: "₸",     name: "Kazakhstani Tenge",flag: "🇰🇿", locale: "kk-KZ", decimals: 0, rateFromUSD: 465    },
  GBP: { code: "GBP", symbol: "£",     name: "British Pound",   flag: "🇬🇧", locale: "en-GB", decimals: 2,  rateFromUSD: 0.79   },
  CNY: { code: "CNY", symbol: "¥",     name: "Chinese Yuan",    flag: "🇨🇳", locale: "zh-CN", decimals: 2,  rateFromUSD: 7.24   },
  TRY: { code: "TRY", symbol: "₺",     name: "Turkish Lira",    flag: "🇹🇷", locale: "tr-TR", decimals: 2,  rateFromUSD: 32.5   },
  AED: { code: "AED", symbol: "د.إ",   name: "UAE Dirham",      flag: "🇦🇪", locale: "ar-AE", decimals: 2,  rateFromUSD: 3.67   },
  INR: { code: "INR", symbol: "₹",     name: "Indian Rupee",    flag: "🇮🇳", locale: "hi-IN", decimals: 2,  rateFromUSD: 83.5   },
};

// Country code → suggested currency for international routes
export const COUNTRY_CURRENCY_MAP: Record<string, CurrencyCode> = {
  RU: "RUB",
  TR: "TRY",
  CN: "CNY",
  AE: "AED",
  DE: "EUR",
  PL: "EUR",
  GE: "USD",
  AZ: "USD",
  IR: "USD",
  IN: "INR",
  KZ: "KZT",
  KG: "UZS",
  TJ: "UZS",
  TM: "USD",
  AF: "USD",
  UZ: "UZS",
};

interface CurrencyContextType {
  currency: CurrencyCode;
  setCurrency: (code: CurrencyCode) => void;
  currencyInfo: CurrencyInfo;
  format: (amount: number, fromCurrency?: CurrencyCode) => string;
  convert: (amount: number, from: CurrencyCode, to?: CurrencyCode) => number;
}

const CurrencyContext = createContext<CurrencyContextType | undefined>(undefined);

export const CurrencyProvider = ({ children }: { children: ReactNode }) => {
  const [currency, setCurrencyState] = useState<CurrencyCode>(() => {
    const saved = localStorage.getItem("app-currency");
    return (saved as CurrencyCode) || "UZS";
  });

  useEffect(() => {
    localStorage.setItem("app-currency", currency);
  }, [currency]);

  const currencyInfo = CURRENCIES[currency];

  const convert = (amount: number, from: CurrencyCode, to: CurrencyCode = currency): number => {
    if (from === to) return amount;
    // Convert to USD first, then to target
    const inUSD = amount / CURRENCIES[from].rateFromUSD;
    return inUSD * CURRENCIES[to].rateFromUSD;
  };

  const format = (amount: number, fromCurrency: CurrencyCode = "UZS"): string => {
    const converted = convert(amount, fromCurrency, currency);
    const info = CURRENCIES[currency];

    try {
      if (currency === "UZS") {
        const formatted = new Intl.NumberFormat(info.locale, {
          minimumFractionDigits: 0,
          maximumFractionDigits: 0,
        }).format(converted);
        return `${formatted} ${info.symbol}`;
      }
      return new Intl.NumberFormat(info.locale, {
        style: "currency",
        currency: info.code,
        minimumFractionDigits: info.decimals,
        maximumFractionDigits: info.decimals,
      }).format(converted);
    } catch {
      const formatted = new Intl.NumberFormat(info.locale, {
        minimumFractionDigits: info.decimals,
        maximumFractionDigits: info.decimals,
      }).format(converted);
      return `${formatted} ${info.symbol}`;
    }
  };

  const setCurrency = (code: CurrencyCode) => {
    setCurrencyState(code);
  };

  return (
    <CurrencyContext.Provider value={{ currency, setCurrency, currencyInfo, format, convert }}>
      {children}
    </CurrencyContext.Provider>
  );
};

export const useCurrency = () => {
  const context = useContext(CurrencyContext);
  if (!context) {
    throw new Error("useCurrency must be used within a CurrencyProvider");
  }
  return context;
};
