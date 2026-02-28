/**
 * PhoneCountryPicker — beautiful international phone country code selector.
 * 14 countries: CIS + Turkey + China + UAE + USA.
 * Uses shadcn Popover + Command for search.
 */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { ChevronDown, Check } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { cn } from "@/lib/utils";

export interface CountryCode {
  code: string;       // ISO alpha-2: "UZ"
  dialCode: string;   // "+998"
  flag: string;       // emoji flag
  name: { ru: string; uz: string; en: string };
  mask: string;       // digit mask e.g. "XX XXX XX XX"
  maxDigits: number;  // digits after dial code
}

export const COUNTRY_CODES: CountryCode[] = [
  // ── CIS ────────────────────────────────────────────────────────
  {
    code: "UZ", dialCode: "+998", flag: "🇺🇿",
    name: { ru: "Узбекистан", uz: "O'zbekiston", en: "Uzbekistan" },
    mask: "XX XXX XX XX", maxDigits: 9,
  },
  {
    code: "KZ", dialCode: "+7", flag: "🇰🇿",
    name: { ru: "Казахстан", uz: "Qozog'iston", en: "Kazakhstan" },
    mask: "XXX XXX XX XX", maxDigits: 10,
  },
  {
    code: "RU", dialCode: "+7", flag: "🇷🇺",
    name: { ru: "Россия", uz: "Rossiya", en: "Russia" },
    mask: "XXX XXX XX XX", maxDigits: 10,
  },
  {
    code: "KG", dialCode: "+996", flag: "🇰🇬",
    name: { ru: "Кыргызстан", uz: "Qirg'iziston", en: "Kyrgyzstan" },
    mask: "XXX XXX XXX", maxDigits: 9,
  },
  {
    code: "TJ", dialCode: "+992", flag: "🇹🇯",
    name: { ru: "Таджикистан", uz: "Tojikiston", en: "Tajikistan" },
    mask: "XX XXX XXXX", maxDigits: 9,
  },
  {
    code: "TM", dialCode: "+993", flag: "🇹🇲",
    name: { ru: "Туркменистан", uz: "Turkmaniston", en: "Turkmenistan" },
    mask: "XX XXXXXX", maxDigits: 8,
  },
  {
    code: "AZ", dialCode: "+994", flag: "🇦🇿",
    name: { ru: "Азербайджан", uz: "Ozarbayjon", en: "Azerbaijan" },
    mask: "XX XXX XX XX", maxDigits: 9,
  },
  {
    code: "BY", dialCode: "+375", flag: "🇧🇾",
    name: { ru: "Беларусь", uz: "Belarus", en: "Belarus" },
    mask: "XX XXX XX XX", maxDigits: 9,
  },
  {
    code: "GE", dialCode: "+995", flag: "🇬🇪",
    name: { ru: "Грузия", uz: "Gruziya", en: "Georgia" },
    mask: "XXX XXX XXX", maxDigits: 9,
  },
  {
    code: "AM", dialCode: "+374", flag: "🇦🇲",
    name: { ru: "Армения", uz: "Armaniston", en: "Armenia" },
    mask: "XX XXX XXX", maxDigits: 8,
  },
  // ── Major trade partners & logistics hubs ──────────────────────
  {
    code: "TR", dialCode: "+90", flag: "🇹🇷",
    name: { ru: "Турция", uz: "Turkiya", en: "Turkey" },
    mask: "XXX XXX XX XX", maxDigits: 10,
  },
  {
    code: "CN", dialCode: "+86", flag: "🇨🇳",
    name: { ru: "Китай", uz: "Xitoy", en: "China" },
    mask: "XXX XXXX XXXX", maxDigits: 11,
  },
  {
    code: "AE", dialCode: "+971", flag: "🇦🇪",
    name: { ru: "ОАЭ", uz: "BAA", en: "UAE" },
    mask: "XX XXX XXXX", maxDigits: 9,
  },
  {
    code: "US", dialCode: "+1", flag: "🇺🇸",
    name: { ru: "США / Канада", uz: "AQSH / Kanada", en: "USA / Canada" },
    mask: "XXX XXX XXXX", maxDigits: 10,
  },
  {
    code: "AF", dialCode: "+93", flag: "🇦🇫",
    name: { ru: "Афганистан", uz: "Afg'oniston", en: "Afghanistan" },
    mask: "XX XXX XXXX", maxDigits: 9,
  },
  {
    code: "IR", dialCode: "+98", flag: "🇮🇷",
    name: { ru: "Иран", uz: "Eron", en: "Iran" },
    mask: "XXX XXX XXXX", maxDigits: 10,
  },
  {
    code: "PK", dialCode: "+92", flag: "🇵🇰",
    name: { ru: "Пакистан", uz: "Pokiston", en: "Pakistan" },
    mask: "XXX XXX XXXX", maxDigits: 10,
  },
  {
    code: "IN", dialCode: "+91", flag: "🇮🇳",
    name: { ru: "Индия", uz: "Hindiston", en: "India" },
    mask: "XXXXX XXXXX", maxDigits: 10,
  },
  {
    code: "DE", dialCode: "+49", flag: "🇩🇪",
    name: { ru: "Германия", uz: "Germaniya", en: "Germany" },
    mask: "XXXX XXXXXXX", maxDigits: 11,
  },
  {
    code: "PL", dialCode: "+48", flag: "🇵🇱",
    name: { ru: "Польша", uz: "Polsha", en: "Poland" },
    mask: "XXX XXX XXX", maxDigits: 9,
  },
];

/** Format raw digits using the country's mask pattern */
export function applyMask(digits: string, mask: string): string {
  let result = "";
  let digitIdx = 0;
  for (let i = 0; i < mask.length && digitIdx < digits.length; i++) {
    if (mask[i] === "X") {
      result += digits[digitIdx++];
    } else {
      result += mask[i];
    }
  }
  return result;
}

interface PhoneCountryPickerProps {
  selected: CountryCode;
  onChange: (country: CountryCode) => void;
}

export const PhoneCountryPicker = ({ selected, onChange }: PhoneCountryPickerProps) => {
  const { language, t } = useLanguage();
  const [open, setOpen] = useState(false);

  const lang = language as "ru" | "uz" | "en";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className="flex items-center gap-1.5 px-3 h-10 shrink-0 rounded-r-none border-r-0 hover:bg-muted/50 font-medium"
        >
          <span className="text-lg leading-none">{selected.flag}</span>
          <span className="text-sm text-muted-foreground">{selected.dialCode}</span>
          <ChevronDown className={cn("w-3.5 h-3.5 text-muted-foreground transition-transform", open && "rotate-180")} />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-0" align="start">
        <Command>
          <CommandInput placeholder={t("phone.searchCountry")} />
          <CommandList>
            <CommandEmpty>{t("common.notFound")}</CommandEmpty>
            <CommandGroup>
              {COUNTRY_CODES.map((country) => (
                <CommandItem
                  key={`${country.code}-${country.dialCode}`}
                  value={`${country.name.ru} ${country.name.en} ${country.dialCode}`}
                  onSelect={() => {
                    onChange(country);
                    setOpen(false);
                  }}
                  className="flex items-center gap-3 cursor-pointer"
                >
                  <span className="text-xl leading-none">{country.flag}</span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{country.name[lang]}</p>
                    <p className="text-xs text-muted-foreground">{country.dialCode}</p>
                  </div>
                  {selected.code === country.code && selected.dialCode === country.dialCode && (
                    <Check className="w-4 h-4 text-primary shrink-0" />
                  )}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
};
