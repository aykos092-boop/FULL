import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { useFirebaseAuth } from "@/contexts/FirebaseAuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { BRAND } from "@/config/brand";
import {
  PhoneCountryPicker,
  CountryCode,
  COUNTRY_CODES,
  applyMask,
} from "@/components/auth/PhoneCountryPicker";
import {
  sendOTP as sendOTPDirect,
  verifyOTP as verifyOTPDirect,
  registerTelegramUser,
} from "@/services/telegramService";
import {
  ArrowLeft,
  Loader2,
  Phone,
  MessageCircle,
  User,
  Truck,
  CheckCircle,
  AlertTriangle,
  Globe,
} from "lucide-react";

type Step = "phone" | "otp" | "register";
type Role = "client" | "carrier";

const MAX_ATTEMPTS = 3;
const OTP_TIMER_SECONDS = 180;
const RESEND_COOLDOWN = 60;

const TelegramAuth = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { t } = useLanguage();
  const { user, loginWithTelegram } = useFirebaseAuth();

  const [step, setStep] = useState<Step>("phone");

  // ── Country picker ──────────────────────────────────────────────
  const [selectedCountry, setSelectedCountry] = useState<CountryCode>(
    COUNTRY_CODES.find((c) => c.code === "UZ") || COUNTRY_CODES[0]
  );
  const [phoneDigits, setPhoneDigits] = useState("");

  const [otp, setOtp] = useState("");
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState<Role>("client");
  const [loading, setLoading] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [verifiedPhone, setVerifiedPhone] = useState("");
  const [attempts, setAttempts] = useState(0);
  const [blocked, setBlocked] = useState(false);

  // ── Derived ─────────────────────────────────────────────────────
  /** E.164-style digits sent to the API (no + sign) */
  const fullPhone = selectedCountry.dialCode.replace("+", "") + phoneDigits;
  /** Pretty-printed number for display */
  const displayPhone = `${selectedCountry.dialCode} ${applyMask(phoneDigits, selectedCountry.mask)}`;
  /** True when the local part is exactly the right length */
  const isPhoneValid = phoneDigits.length === selectedCountry.maxDigits;

  // ── Redirect if already logged in ───────────────────────────────
  useEffect(() => {
    if (user) navigate("/dashboard");
  }, [user, navigate]);

  // ── OTP countdown ────────────────────────────────────────────────
  useEffect(() => {
    if (countdown > 0) {
      const id = setTimeout(() => setCountdown((c) => c - 1), 1000);
      return () => clearTimeout(id);
    }
  }, [countdown]);

  // ── Resend cooldown ──────────────────────────────────────────────
  useEffect(() => {
    if (resendCooldown > 0) {
      const id = setTimeout(() => setResendCooldown((c) => c - 1), 1000);
      return () => clearTimeout(id);
    }
  }, [resendCooldown]);

  // ── Handlers ─────────────────────────────────────────────────────
  const handleCountryChange = (country: CountryCode) => {
    setSelectedCountry(country);
    setPhoneDigits("");
  };

  const handlePhoneInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, "");
    setPhoneDigits(raw.slice(0, selectedCountry.maxDigits));
  };

  const sendOTP = async () => {
    if (!isPhoneValid) {
      toast({ title: t("common.error"), description: t("auth.phoneError"), variant: "destructive" });
      return;
    }
    setLoading(true);
    try {
      let result: { success: boolean; error?: string } | null = null;
      try {
        const { data, error } = await supabase.functions.invoke("telegram-login", {
          body: { action: "send", phone: fullPhone },
        });
        if (!error) result = data;
      } catch { /* Edge Function not deployed — use direct client */ }

      if (!result) result = await sendOTPDirect(fullPhone);

      if (result?.success) {
        setStep("otp");
        setCountdown(OTP_TIMER_SECONDS);
        setResendCooldown(RESEND_COOLDOWN);
        setAttempts(0);
        setBlocked(false);
        setOtp("");
        toast({ title: t("auth.codeSentTitle"), description: t("auth.checkTelegram") });
      } else {
        throw new Error(result?.error || t("auth.codeSentFail"));
      }
    } catch (err: any) {
      toast({ title: t("common.error"), description: err.message || t("auth.codeSentFail"), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const verifyOTP = async () => {
    if (otp.length < 5) {
      toast({ title: t("common.error"), description: t("auth.enterSixDigit"), variant: "destructive" });
      return;
    }
    if (blocked) {
      toast({ title: t("auth.tooManyAttempts"), description: t("auth.attemptsExhausted"), variant: "destructive" });
      return;
    }
    setLoading(true);
    try {
      let data: any = null;
      try {
        const { data: efData, error: efErr } = await supabase.functions.invoke("telegram-login", {
          body: { action: "verify", phone: fullPhone, code: otp },
        });
        if (!efErr) data = efData;
      } catch { /* EF not deployed */ }

      if (!data) data = await verifyOTPDirect(fullPhone, otp);

      if (!data.success) {
        if (data.blocked) {
          setBlocked(true);
          setAttempts(MAX_ATTEMPTS);
        } else if (data.attemptsRemaining !== undefined) {
          setAttempts(MAX_ATTEMPTS - data.attemptsRemaining);
        }
        throw new Error(data.error || t("auth.invalidCode"));
      }

      if (data.action === "login") {
        loginWithTelegram({ user: data.user, sessionToken: data.sessionToken });
        toast({ title: t("auth.welcome"), description: t("auth.loginSuccess") });
        // Carriers land directly on the shared orders board
        const userRole: string = data.user?.role || "client";
        navigate(userRole === "carrier" ? "/dashboard#available" : "/dashboard");
      } else if (data.action === "needs_registration") {
        setVerifiedPhone(fullPhone);
        setStep("register");
        toast({ title: t("auth.phoneVerified"), description: t("auth.fillDataForAccount") });
      }
    } catch (err: any) {
      toast({ title: t("common.error"), description: err.message || t("auth.invalidCode"), variant: "destructive" });
      setOtp("");
    } finally {
      setLoading(false);
    }
  };

  const register = async () => {
    if (!fullName.trim() || fullName.trim().length < 2) {
      toast({
        title: t("common.error"),
        description: `${t("auth.minChars")} 2 ${t("auth.chars")}`,
        variant: "destructive",
      });
      return;
    }
    setLoading(true);
    try {
      let data: any = null;
      try {
        const { data: efData, error: efErr } = await supabase.functions.invoke("telegram-login", {
          body: { action: "register", phone: verifiedPhone, fullName: fullName.trim(), role },
        });
        if (!efErr) data = efData;
      } catch { /* EF not deployed */ }

      if (!data) data = await registerTelegramUser(verifiedPhone, fullName.trim(), role);

      if (data.success && data.user && data.sessionToken) {
        loginWithTelegram({ user: data.user, sessionToken: data.sessionToken });
        toast({ title: t("auth.registrationSuccess"), description: t("auth.welcomeToPlatform") });
        // Carriers go straight to the centralized orders board
        navigate(role === "carrier" ? "/dashboard#available" : "/dashboard");
      } else {
        throw new Error(data.error || t("auth.registrationError"));
      }
    } catch (err: any) {
      toast({ title: t("common.error"), description: err.message || t("auth.registrationError"), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const formatTime = (s: number) =>
    `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, "0")}`;

  // ── UI ──────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-muted/20 to-background flex items-center justify-center p-4">
      {/* Background blobs */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-1/4 -left-32 w-96 h-96 bg-primary/10 rounded-full blur-3xl" />
        <div className="absolute bottom-1/4 -right-32 w-96 h-96 bg-accent/10 rounded-full blur-3xl" />
      </div>

      <div className="relative w-full max-w-md">
        {/* Back button */}
        <Button
          variant="ghost"
          className="mb-4"
          onClick={() => (step === "phone" ? navigate("/") : setStep("phone"))}
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          {step === "phone" ? t("auth.backToHome") : t("common.back")}
        </Button>

        <Card className="border-2 shadow-xl">
          <CardHeader className="text-center pb-4">
            <div className="mx-auto w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mb-3">
              <MessageCircle className="w-8 h-8 text-primary" />
            </div>
            <CardTitle className="text-2xl font-bold">
              {step === "register" ? t("auth.register") : t("auth.signInWithTelegram")}
            </CardTitle>
            <CardDescription>
              {step === "phone" && (
                <>
                  {t("auth.codeFromBot")}{" "}
                  <span className="font-semibold text-primary">@asloguz</span>
                </>
              )}
              {step === "otp" && t("auth.enterCodeFromTelegram")}
              {step === "register" && t("auth.fillDataForAccount")}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {/* ─── STEP 1 : PHONE ─────────────────────────────────── */}
            {step === "phone" && (
              <>
                <div className="space-y-2">
                  <Label className="flex items-center gap-2 text-sm font-medium">
                    <Globe className="w-4 h-4" />
                    {t("auth.phoneNumber")}
                  </Label>

                  {/* Country picker + digit input side-by-side */}
                  <div className="flex shadow-sm rounded-xl overflow-hidden border border-input focus-within:ring-2 focus-within:ring-ring">
                    <PhoneCountryPicker
                      selected={selectedCountry}
                      onChange={handleCountryChange}
                    />
                    <Input
                      id="phone"
                      type="tel"
                      inputMode="numeric"
                      placeholder={selectedCountry.mask.replace(/X/g, "0")}
                      value={applyMask(phoneDigits, selectedCountry.mask)}
                      onChange={handlePhoneInput}
                      className="border-0 rounded-none focus-visible:ring-0 text-lg font-mono flex-1"
                    />
                  </div>

                  {/* Live preview */}
                  {phoneDigits.length > 0 && (
                    <p className="text-xs text-muted-foreground pl-1 font-mono">
                      {selectedCountry.flag} {displayPhone}
                      {isPhoneValid && (
                        <CheckCircle className="inline w-3 h-3 ml-1 text-green-500" />
                      )}
                    </p>
                  )}
                </div>

                {/* Info banner */}
                <div className="flex items-start gap-2 p-3 rounded-xl bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                  <MessageCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <span className="text-sm">{t("auth.codeSentViaBot")}</span>
                </div>

                <Button
                  onClick={sendOTP}
                  disabled={loading || !isPhoneValid}
                  className="w-full"
                  size="lg"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      {t("common.loading")}
                    </>
                  ) : (
                    <>
                      <Phone className="w-4 h-4 mr-2" />
                      {t("auth.getCode")}
                    </>
                  )}
                </Button>

                <div className="relative">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t" />
                  </div>
                  <div className="relative flex justify-center text-xs uppercase">
                    <span className="bg-background px-2 text-muted-foreground">
                      {t("auth.orSignInWith")}
                    </span>
                  </div>
                </div>

                <Button
                  variant="outline"
                  className="w-full"
                  onClick={() => navigate("/auth")}
                >
                  {t("auth.signInWithEmail")}
                </Button>
              </>
            )}

            {/* ─── STEP 2 : OTP ───────────────────────────────────── */}
            {step === "otp" && (
              <>
                {/* Phone display + timer */}
                <div className="p-3 rounded-xl bg-muted text-center space-y-1">
                  <p className="text-xs text-muted-foreground">{t("auth.codeSentTo")}</p>
                  <p className="font-semibold text-foreground font-mono">
                    {selectedCountry.flag} {displayPhone}
                  </p>
                  {countdown > 0 ? (
                    <p className="text-sm font-medium text-primary">
                      {t("auth.codeValid")}:{" "}
                      <span className="font-mono tabular-nums">{formatTime(countdown)}</span>
                    </p>
                  ) : (
                    <p className="text-sm font-medium text-destructive">{t("auth.codeExpired")}</p>
                  )}
                </div>

                {/* Attempt warning */}
                {attempts > 0 && !blocked && (
                  <div className="flex items-center gap-2 p-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-sm">
                    <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                    <span>
                      {t("auth.attempt")} {attempts} / {MAX_ATTEMPTS}
                    </span>
                  </div>
                )}

                {/* Blocked */}
                {blocked && (
                  <div className="flex items-center gap-2 p-3 rounded-xl bg-destructive/10 text-destructive border border-destructive/20 text-sm">
                    <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                    <span>{t("auth.attemptsExhausted")}</span>
                  </div>
                )}

                {/* OTP input */}
                <div className="flex justify-center py-2">
                  <InputOTP
                    maxLength={5}
                    value={otp}
                    onChange={setOtp}
                    disabled={blocked || countdown === 0}
                  >
                    <InputOTPGroup>
                      <InputOTPSlot index={0} />
                      <InputOTPSlot index={1} />
                      <InputOTPSlot index={2} />
                      <InputOTPSlot index={3} />
                      <InputOTPSlot index={4} />
                    </InputOTPGroup>
                  </InputOTP>
                </div>

                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    onClick={() => {
                      setStep("phone");
                      setOtp("");
                      setAttempts(0);
                      setBlocked(false);
                    }}
                    className="flex-1"
                  >
                    {t("auth.changeNumber")}
                  </Button>
                  <Button
                    onClick={verifyOTP}
                    disabled={loading || otp.length < 5 || blocked || countdown === 0}
                    className="flex-1"
                  >
                    {loading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <>
                        <CheckCircle className="w-4 h-4 mr-2" />
                        {t("auth.confirmCode")}
                      </>
                    )}
                  </Button>
                </div>

                {(countdown === 0 || blocked) && resendCooldown === 0 && (
                  <Button
                    variant="ghost"
                    onClick={sendOTP}
                    disabled={loading}
                    className="w-full"
                  >
                    {t("auth.resendCode")}
                  </Button>
                )}

                {resendCooldown > 0 && (
                  <p className="text-center text-xs text-muted-foreground">
                    {t("auth.resendIn")} {resendCooldown} {t("common.seconds")}
                  </p>
                )}
              </>
            )}

            {/* ─── STEP 3 : REGISTER ──────────────────────────────── */}
            {step === "register" && (
              <>
                {/* Verified phone badge */}
                <div className="flex items-center gap-2 p-3 rounded-xl bg-green-50 dark:bg-green-950/30 border border-green-200 dark:border-green-800 text-green-700 dark:text-green-300">
                  <CheckCircle className="w-4 h-4 flex-shrink-0" />
                  <span className="text-sm">
                    {t("auth.phoneVerified")}:{" "}
                    <span className="font-semibold font-mono">
                      {selectedCountry.flag} {displayPhone}
                    </span>
                  </span>
                </div>

                {/* Full name */}
                <div className="space-y-2">
                  <Label htmlFor="fullName">{t("auth.fullName")}</Label>
                  <Input
                    id="fullName"
                    placeholder={t("auth.namePlaceholder")}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    maxLength={100}
                    autoFocus
                  />
                </div>

                {/* Role selector */}
                <div className="space-y-3">
                  <Label>{t("auth.selectRole")}</Label>
                  <RadioGroup
                    value={role}
                    onValueChange={(v) => setRole(v as Role)}
                    className="grid grid-cols-2 gap-3"
                  >
                    <Label
                      htmlFor="tg-role-client"
                      className={`flex flex-col items-center gap-2 p-4 rounded-xl border-2 cursor-pointer transition-all ${
                        role === "client"
                          ? "border-customer bg-customer/5"
                          : "border-border hover:border-customer/40"
                      }`}
                    >
                      <RadioGroupItem value="client" id="tg-role-client" className="sr-only" />
                      <div className="w-12 h-12 rounded-full bg-customer/10 flex items-center justify-center">
                        <User className="w-6 h-6 text-customer" />
                      </div>
                      <span className="font-medium text-sm">{t("role.client")}</span>
                      <span className="text-xs text-muted-foreground text-center leading-tight">
                        {t("auth.iOrderDelivery")}
                      </span>
                    </Label>

                    <Label
                      htmlFor="tg-role-carrier"
                      className={`flex flex-col items-center gap-2 p-4 rounded-xl border-2 cursor-pointer transition-all ${
                        role === "carrier"
                          ? "border-driver bg-driver/5"
                          : "border-border hover:border-driver/40"
                      }`}
                    >
                      <RadioGroupItem value="carrier" id="tg-role-carrier" className="sr-only" />
                      <div className="w-12 h-12 rounded-full bg-driver/10 flex items-center justify-center">
                        <Truck className="w-6 h-6 text-driver" />
                      </div>
                      <span className="font-medium text-sm">{t("role.carrier")}</span>
                      <span className="text-xs text-muted-foreground text-center leading-tight">
                        {t("auth.iExecuteOrders")}
                      </span>
                    </Label>
                  </RadioGroup>

                  {/* Carrier hint — centralized orders */}
                  {role === "carrier" && (
                    <div className="flex items-start gap-2 p-3 rounded-xl bg-driver/5 border border-driver/20 text-driver">
                      <Truck className="w-4 h-4 flex-shrink-0 mt-0.5" />
                      <p className="text-xs leading-relaxed">
                        {t("auth.carrierWillSeeOrders")}
                      </p>
                    </div>
                  )}
                </div>

                <Button
                  onClick={register}
                  disabled={loading || fullName.trim().length < 2}
                  className="w-full"
                  size="lg"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      {t("auth.registering")}
                    </>
                  ) : (
                    t("auth.register")
                  )}
                </Button>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default TelegramAuth;
