// Centralized Brand Configuration
// All branding constants in one place for easy updates

export const BRAND_CONFIG = {
  // Company Information
  name: "Asloguz",
  fullName: "Asloguz Logistics",
  tagline: "Professional Logistics Solutions",
  description: "Complete international logistics management platform for modern businesses",
  version: "2.0.0",

  // URLs & Assets
  logo: "/logo.png",
  logoAlt: "src/assets/logo.png",
  favicon: "/logo.png",

  // URLs
  website: "https://asloguz.com",
  support: "mailto:support@asloguz.com",

  // Social media
  social: {
    facebook:  "https://facebook.com/asloguz",
    twitter:   "https://twitter.com/asloguz",
    linkedin:  "https://linkedin.com/company/asloguz",
    instagram: "https://instagram.com/asloguz",
    telegram:  "https://t.me/asloguz",
  },

  // Contact (international)
  contact: {
    phone:   "+998 90 123 45 67",
    email:   "info@asloguz.com",
    address: "Tashkent, Uzbekistan",
  },

  // Features
  features: [
    "Real-time tracking",
    "Route optimization",
    "Document management",
    "Multi-language support (RU / UZ / EN)",
    "Multi-currency (UZS / USD / EUR / RUB / KZT ...)",
    "Mobile friendly",
    "International shipping",
    "Secure payments",
    "AI assistant",
  ],

  // Theme Colors (HSL values for CSS)
  colors: {
    primary: "217 91% 60%",
    accent:  "215 100% 50%",
    driver:  "142 76% 36%",
    company: "267 84% 61%",
    client:  "217 91% 60%",
  },

  // Default currency (overridden by user preference via CurrencyContext)
  currency: {
    code:   "UZS",
    symbol: "so'm",
    locale: "uz-UZ",
  },

  // Supported regions (international)
  regions: [
    "Uzbekistan",
    "Kazakhstan",
    "Kyrgyzstan",
    "Tajikistan",
    "Turkmenistan",
    "Russia",
    "China",
    "Turkey",
    "Afghanistan",
    "UAE",
    "Europe",
  ],

  // Supported countries with phone codes (international)
  phoneCountries: [
    { code: "UZ", dial: "+998", flag: "🇺🇿", name: "Uzbekistan" },
    { code: "KZ", dial: "+7",   flag: "🇰🇿", name: "Kazakhstan" },
    { code: "RU", dial: "+7",   flag: "🇷🇺", name: "Russia" },
    { code: "KG", dial: "+996", flag: "🇰🇬", name: "Kyrgyzstan" },
    { code: "TJ", dial: "+992", flag: "🇹🇯", name: "Tajikistan" },
    { code: "TM", dial: "+993", flag: "🇹🇲", name: "Turkmenistan" },
    { code: "TR", dial: "+90",  flag: "🇹🇷", name: "Turkey" },
    { code: "CN", dial: "+86",  flag: "🇨🇳", name: "China" },
    { code: "US", dial: "+1",   flag: "🇺🇸", name: "USA" },
    { code: "GB", dial: "+44",  flag: "🇬🇧", name: "UK" },
    { code: "DE", dial: "+49",  flag: "🇩🇪", name: "Germany" },
    { code: "AE", dial: "+971", flag: "🇦🇪", name: "UAE" },
  ],

  // Legal
  copyright: `© ${new Date().getFullYear()} AsLogUz. All rights reserved.`,
} as const;

// Alias for backward compatibility
export const BRAND = BRAND_CONFIG;

export type BrandConfig = typeof BRAND_CONFIG;
