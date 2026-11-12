import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Helmet } from 'react-helmet';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import Logo from '@/components/Logo';
import LanguageSwitcher from '@/components/LanguageSwitcher';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import {
  Loader2,
  AlertCircle,
  CheckCircle2,
  Mail,
  Lock,
  Phone,
  Eye,
  EyeOff,
  User,
  KeyRound,
  ArrowLeft,
  ShieldCheck,
  Info,
  ChevronDown,
} from 'lucide-react';

/**
 * Phone SMS OTP is deferred by default so zero SMS provider costs are incurred.
 * Set VITE_ENABLE_PHONE_AUTH=true in environment variables to enable Phone SMS OTP.
 */
const ENABLE_PHONE_AUTH = import.meta.env.VITE_ENABLE_PHONE_AUTH === 'true';

const RTL_LANG_CODES = new Set(['ar', 'ur', 'fa', 'he']);

const IN_APP_WEBVIEW_REGEX = /FBAN|FBAV|Instagram|Messenger|WebView|wv/i;

const PROVIDER_LABELS = {
  google: 'Google',
  facebook: 'Facebook',
  apple: 'Apple',
};

const DIAL_CODES = [
  { code: '+47', label: '🇳🇴 +47 (NO)' },
  { code: '+966', label: '🇸🇦 +966 (SA)' },
  { code: '+971', label: '🇦🇪 +971 (AE)' },
  { code: '+20', label: '🇪🇬 +20 (EG)' },
  { code: '+962', label: '🇯🇴 +962 (JO)' },
  { code: '+965', label: '🇰🇼 +965 (KW)' },
  { code: '+974', label: '🇶🇦 +974 (QA)' },
  { code: '+973', label: '🇧🇭 +973 (BH)' },
  { code: '+968', label: '🇴🇲 +968 (OM)' },
  { code: '+964', label: '🇮🇶 +964 (IQ)' },
  { code: '+961', label: '🇱🇧 +961 (LB)' },
  { code: '+970', label: '🇵🇸 +970 (PS)' },
  { code: '+963', label: '🇸🇾 +963 (SY)' },
  { code: '+212', label: '🇲🇦 +212 (MA)' },
  { code: '+213', label: '🇩🇿 +213 (DZ)' },
  { code: '+216', label: '🇹🇳 +216 (TN)' },
  { code: '+218', label: '🇱🇾 +218 (LY)' },
  { code: '+249', label: '🇸🇩 +249 (SD)' },
  { code: '+967', label: '🇾🇪 +967 (YE)' },
  { code: '+90', label: '🇹🇷 +90 (TR)' },
  { code: '+1', label: '🇺🇸 +1 (US/CA)' },
  { code: '+44', label: '🇬🇧 +44 (UK)' },
  { code: '+49', label: '🇩🇪 +49 (DE)' },
  { code: '+33', label: '🇫🇷 +33 (FR)' },
  { code: '+46', label: '🇸🇪 +46 (SE)' },
  { code: '+45', label: '🇩🇰 +45 (DK)' },
  { code: '+31', label: '🇳🇱 +31 (NL)' },
];

const GoogleIcon = () => (
  <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
    />
    <path
      fill="#34A853"
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
    />
    <path
      fill="#FBBC05"
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
    />
    <path
      fill="#EA4335"
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
    />
  </svg>
);

const FacebookIcon = () => (
  <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
  </svg>
);

const AppleIcon = () => (
  <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09l.01-.01zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z" />
  </svg>
);

function resolveAuthCallbackUrl() {
  const isLocalHost =
    typeof window !== 'undefined' &&
    ['localhost', '127.0.0.1'].includes(window.location.hostname);
  return isLocalHost
    ? `${window.location.origin}/auth/callback`
    : 'https://getfamo.com/auth/callback';
}

function resolvePasswordResetUrl() {
  const isLocalHost =
    typeof window !== 'undefined' &&
    ['localhost', '127.0.0.1'].includes(window.location.hostname);
  return isLocalHost
    ? `${window.location.origin}/auth?mode=update-password`
    : 'https://getfamo.com/auth?mode=update-password';
}

function capturePendingReferralCode() {
  try {
    const urlParams = new URLSearchParams(window.location.search);
    const refCode = urlParams.get('ref');
    if (refCode) {
      localStorage.setItem('pending_referral_code', refCode);
    }
  } catch {
    // ignore storage errors
  }
}

function isSafeInternalRoute(candidate) {
  if (typeof candidate !== 'string' || !candidate.startsWith('/')) return false;
  if (
    candidate.startsWith('/auth') ||
    candidate.startsWith('/login') ||
    candidate.startsWith('/signup') ||
    candidate === '/discover' ||
    candidate.startsWith('/discover?')
  ) {
    return false;
  }
  return true;
}

function normalizePhoneToE164(dialCode, rawInput) {
  const cleaned = String(rawInput || '').replace(/[\s\-().]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('+')) {
    return `+${cleaned.slice(1).replace(/\D/g, '')}`;
  }
  if (cleaned.startsWith('00')) {
    return `+${cleaned.slice(2).replace(/\D/g, '')}`;
  }
  const digitsOnly = cleaned.replace(/\D/g, '').replace(/^0+/, '');
  if (!digitsOnly) return '';
  const safeDial = String(dialCode || '+966').startsWith('+')
    ? dialCode
    : `+${dialCode}`;
  return `${safeDial}${digitsOnly}`;
}

function isProviderConfigError(err) {
  const lower = String(err?.message || err || '').toLowerCase();
  return (
    lower.includes('provider is not enabled') ||
    lower.includes('unsupported provider') ||
    lower.includes('unsupported phone provider') ||
    lower.includes('missing oauth') ||
    lower.includes('missing client_id') ||
    lower.includes('client_id is required') ||
    lower.includes('invalid_client') ||
    lower.includes('unauthorized_client') ||
    lower.includes('sms_send_failed')
  );
}

function localizeAuthError(err, isAr, providerKey = null) {
  const raw = String(err?.message || err || '').trim();
  const lower = raw.toLowerCase();
  const providerLabel = providerKey ? PROVIDER_LABELS[providerKey] || providerKey : null;

  if (!raw) {
    return isAr
      ? 'حدث خطأ غير متوقع أثناء المصادقة. يرجى المحاولة مرة أخرى.'
      : 'An unexpected authentication error occurred. Please try again.';
  }
  if (isProviderConfigError(raw)) {
    if (providerLabel) {
      return isAr
        ? `تسجيل الدخول عبر ${providerLabel} قيد التفعيل حالياً في إعدادات المنصة. يرجى المتابعة بالبريد الإلكتروني وكلمة المرور أو تجربة خيار آخر.`
        : `${providerLabel} sign-in is currently being configured. Please continue with Email & Password or try another sign-in option.`;
    }
    return isAr
      ? 'مزود تسجيل الدخول هذا قيد التفعيل حالياً في إعدادات المنصة. يرجى المتابعة بالبريد الإلكتروني وكلمة المرور أو تجربة خيار آخر.'
      : 'This sign-in provider is currently being configured. Please continue with Email & Password or try another sign-in option.';
  }
  if (
    lower.includes('access_denied') ||
    lower.includes('user_cancelled') ||
    lower.includes('user denied') ||
    lower.includes('popup_closed')
  ) {
    return isAr
      ? 'تم إلغاء عملية تسجيل الدخول. يمكنك المحاولة مرة أخرى في أي وقت.'
      : 'Sign-in was cancelled. You can try again whenever you are ready.';
  }
  if (lower.includes('invalid login credentials')) {
    return isAr
      ? 'البريد الإلكتروني أو كلمة المرور غير صحيحة.'
      : 'Invalid email or password. Please check your credentials.';
  }
  if (lower.includes('email not confirmed')) {
    return isAr
      ? 'يرجى تأكيد بريدك الإلكتروني أولاً من خلال الرابط المرسل إليك.'
      : 'Please confirm your email address first via the link sent to your inbox.';
  }
  if (lower.includes('user already registered') || lower.includes('already been registered')) {
    return isAr
      ? 'هذا الحساب مسجل بالفعل. يرجى تسجيل الدخول بدلاً من ذلك.'
      : 'This account is already registered. Please sign in instead.';
  }
  if (lower.includes('password should be at least')) {
    return isAr
      ? 'يجب أن تتكون كلمة المرور من 6 أحرف على الأقل.'
      : 'Password must be at least 6 characters long.';
  }
  if (
    lower.includes('token has expired') ||
    lower.includes('otp_expired') ||
    lower.includes('invalid otp') ||
    lower.includes('token is invalid')
  ) {
    return isAr
      ? 'رمز التحقق غير صحيح أو منتهي الصلاحية. يرجى طلب رمز جديد.'
      : 'Verification code is invalid or expired. Please request a new code.';
  }
  if (
    lower.includes('rate limit') ||
    lower.includes('too many requests') ||
    lower.includes('over_email_send_rate_limit') ||
    lower.includes('over_sms_send_rate_limit')
  ) {
    return isAr
      ? 'تم إرسال طلبات كثيرة جداً. يرجى الانتظار قليلاً ثم المحاولة مجدداً.'
      : 'Too many attempts. Please wait a moment before trying again.';
  }
  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return isAr
      ? 'تعذر الاتصال بالخادم. يرجى التحقق من اتصالك بالإنترنت.'
      : 'Network error. Please check your internet connection and try again.';
  }
  return raw;
}

const AuthPage = ({ defaultTab = 'email', defaultMode = 'signin' }) => {
  const { t, i18n } = useTranslation();
  const activeLangCode = String(i18n.resolvedLanguage || i18n.language || 'en')
    .toLowerCase()
    .split('-')[0];
  const isAr = activeLangCode === 'ar';
  const isRtl = RTL_LANG_CODES.has(activeLangCode);
  const dir = isRtl ? 'rtl' : 'ltr';

  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { toast } = useToast();

  const searchParams = new URLSearchParams(location.search);
  const queryMode = searchParams.get('mode');
  const queryTab = searchParams.get('tab');

  // Famo safeguards: ban_info banner & In-App WebView detector
  const [banInfo, setBanInfo] = useState(null);
  const [isInApp, setIsInApp] = useState(() =>
    typeof navigator !== 'undefined' ? IN_APP_WEBVIEW_REGEX.test(navigator.userAgent) : false
  );

  const [activeTab, setActiveTab] = useState(() =>
    ENABLE_PHONE_AUTH && (queryTab === 'phone' || defaultTab === 'phone')
      ? 'phone'
      : 'email'
  );
  const [emailMode, setEmailMode] = useState(
    queryMode === 'signup' || location.pathname === '/signup'
      ? 'signup'
      : defaultMode
  );
  const [emailExpanded, setEmailExpanded] = useState(
    () =>
      Boolean(queryMode) ||
      queryTab === 'email' ||
      location.pathname === '/signup' ||
      ENABLE_PHONE_AUTH
  );
  const [isRecoveryMode, setIsRecoveryMode] = useState(
    queryMode === 'update-password' || queryMode === 'reset'
  );

  // Shared loading & feedback states
  const [oauthLoading, setOauthLoading] = useState(null);
  const [formLoading, setFormLoading] = useState(false);
  const [error, setError] = useState(null);
  const [configNotice, setConfigNotice] = useState(null);
  const [infoBanner, setInfoBanner] = useState(null);

  // Email & Password states
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Password Recovery (set new password) states
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  // Forgot Password modal states
  const [forgotOpen, setForgotOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetLoading, setResetLoading] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  // Phone OTP states (active only when VITE_ENABLE_PHONE_AUTH === 'true')
  const [dialCode, setDialCode] = useState('+966');
  const [phoneInput, setPhoneInput] = useState('');
  const [verifiedPhoneE164, setVerifiedPhoneE164] = useState('');
  const [otpStep, setOtpStep] = useState('phone');
  const [otpDigits, setOtpDigits] = useState(['', '', '', '', '', '']);
  const [resendCountdown, setResendCountdown] = useState(0);
  const otpRefs = useRef([]);

  const isBusy = Boolean(oauthLoading) || formLoading;

  const tr = useCallback(
    (key, enText, arText, options = {}) =>
      t(key, { ...options, defaultValue: isAr ? arText : enText }),
    [t, isAr]
  );

  const getSafeReturnPath = useCallback(() => {
    const rawFromPath = location.state?.from?.pathname;
    if (isSafeInternalRoute(rawFromPath)) {
      return `${rawFromPath}${location.state?.from?.search || ''}`;
    }

    try {
      const lastRoute = sessionStorage.getItem('lastRoute');
      if (isSafeInternalRoute(lastRoute)) {
        return lastRoute;
      }
    } catch {
      // ignore storage errors
    }

    return '/';
  }, [location.state]);

  // Capture ?ref= referral code immediately on mount and read ban_info
  useEffect(() => {
    capturePendingReferralCode();
    try {
      const stored = localStorage.getItem('ban_info');
      if (stored) {
        setBanInfo(JSON.parse(stored));
      }
    } catch {
      // ignore invalid JSON
    }
  }, []);

  // Ensure activeTab stays on 'email' whenever Phone SMS auth is disabled
  useEffect(() => {
    if (!ENABLE_PHONE_AUTH && activeTab !== 'email') {
      setActiveTab('email');
    }
  }, [activeTab]);

  // Listen for PASSWORD_RECOVERY event from Supabase
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setIsRecoveryMode(true);
      }
    });
    return () => {
      data?.subscription?.unsubscribe();
    };
  }, []);

  // Redirect authenticated users (except when setting a new recovery password)
  useEffect(() => {
    if (!authLoading && user?.id && !isRecoveryMode) {
      navigate(getSafeReturnPath(), { replace: true });
    }
  }, [user?.id, authLoading, isRecoveryMode, navigate, getSafeReturnPath]);

  // Display incoming error from AuthCallback redirect state or OAuth query/hash parameters
  useEffect(() => {
    const urlParams = new URLSearchParams(location.search);
    const hashParams = new URLSearchParams(
      location.hash ? location.hash.replace(/^#/, '') : ''
    );
    const incomingError =
      location.state?.error ||
      urlParams.get('error_description') ||
      urlParams.get('error') ||
      hashParams.get('error_description') ||
      hashParams.get('error');

    if (incomingError) {
      const msg = localizeAuthError(incomingError, isAr);
      if (isProviderConfigError(incomingError)) {
        setConfigNotice(msg);
        setEmailExpanded(true);
        setError(null);
      } else {
        setError(msg);
        setConfigNotice(null);
      }
      toast({
        title: isProviderConfigError(incomingError)
          ? tr('auth.providerSetupTitle', 'Sign-In Provider Notice', 'تنبيه طريقة الدخول')
          : tr('auth.authFailed', 'Authentication Failed', 'فشل تسجيل الدخول'),
        description: msg,
        variant: isProviderConfigError(incomingError) ? 'default' : 'destructive',
      });

      if (
        urlParams.has('error') ||
        urlParams.has('error_description') ||
        location.hash.includes('error')
      ) {
        urlParams.delete('error');
        urlParams.delete('error_description');
        urlParams.delete('error_code');
        const cleanSearch = urlParams.toString();
        window.history.replaceState(
          {},
          document.title,
          `${location.pathname}${cleanSearch ? `?${cleanSearch}` : ''}`
        );
      } else {
        window.history.replaceState({}, document.title);
      }
    }
  }, [location.state, location.search, location.hash, location.pathname, isAr, toast, tr]);

  // Countdown timer for Phone OTP resend
  useEffect(() => {
    if (resendCountdown <= 0) return undefined;
    const timer = setInterval(() => {
      setResendCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCountdown]);

  const handleOAuthSignIn = async (provider) => {
    if (isBusy) return;
    setOauthLoading(provider);
    setError(null);
    setConfigNotice(null);
    setInfoBanner(null);

    try {
      const isInAppBrowser =
        typeof navigator !== 'undefined' && IN_APP_WEBVIEW_REGEX.test(navigator.userAgent);

      if (isInAppBrowser) {
        const webviewMsg = tr(
          'auth.openInExternalBrowser',
          'Please open getfamo.com/auth in Safari or Chrome to sign in with social accounts, or use Email & Password below.',
          'يرجى فتح getfamo.com/auth في متصفح Safari أو Chrome لتسجيل الدخول، أو استخدام البريد الإلكتروني وكلمة المرور بالأسفل.'
        );
        setError(webviewMsg);
        setEmailExpanded(true);
        setOauthLoading(null);
        return;
      }

      // Preserve referral code before OAuth redirect
      capturePendingReferralCode();

      const redirectTo = resolveAuthCallbackUrl();
      const options = {
        redirectTo,
        skipBrowserRedirect: false,
      };

      if (provider === 'facebook') {
        options.scopes = 'public_profile,email';
      } else if (provider === 'google') {
        options.queryParams = {
          access_type: 'offline',
          prompt: 'select_account',
        };
      }

      const { data, error: oauthError } = await supabase.auth.signInWithOAuth({
        provider,
        options,
      });

      if (oauthError) throw oauthError;

      if (data?.url) {
        window.location.href = data.url;
      }
    } catch (err) {
      const msg = localizeAuthError(err, isAr, provider);
      if (isProviderConfigError(err)) {
        setConfigNotice(msg);
        setEmailExpanded(true);
      } else {
        setError(msg);
      }
      toast({
        title: isProviderConfigError(err)
          ? tr('auth.providerSetupTitle', 'Sign-In Provider Notice', 'تنبيه طريقة الدخول')
          : tr('auth.signInError', 'Sign-In Error', 'خطأ في تسجيل الدخول'),
        description: msg,
        variant: isProviderConfigError(err) ? 'default' : 'destructive',
      });
      setOauthLoading(null);
    }
  };

  const handleEmailSubmit = async (e) => {
    e.preventDefault();
    if (isBusy) return;

    setError(null);
    setConfigNotice(null);
    setInfoBanner(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError(
        tr(
          'auth.invalidEmail',
          'Please enter a valid email address.',
          'يرجى إدخال عنوان بريد إلكتروني صحيح.'
        )
      );
      return;
    }

    if (!password || password.length < 6) {
      setError(
        tr(
          'auth.passwordTooShort',
          'Password must be at least 6 characters.',
          'يجب أن تتكون كلمة المرور من 6 أحرف على الأقل.'
        )
      );
      return;
    }

    if (emailMode === 'signup') {
      if (!fullName.trim() || fullName.trim().length < 2) {
        setError(
          tr(
            'auth.nameRequired',
            'Please enter your display name (at least 2 characters).',
            'يرجى إدخال اسم العرض الخاص بك (حرفان على الأقل).'
          )
        );
        return;
      }
      if (password !== confirmPassword) {
        setError(
          tr(
            'auth.passwordsMismatch',
            'Passwords do not match.',
            'كلمتا المرور غير متطابقتين.'
          )
        );
        return;
      }
    }

    capturePendingReferralCode();
    setFormLoading(true);
    try {
      if (emailMode === 'signin') {
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (signInErr) throw signInErr;

        toast({
          title: tr('auth.welcomeBackToast', 'Welcome back!', 'أهلاً بعودتك!'),
          description: tr(
            'auth.signedInSuccess',
            'You have signed in successfully.',
            'تم تسجيل دخولك بنجاح.'
          ),
        });
      } else {
        const { data: signUpData, error: signUpErr } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            emailRedirectTo: resolveAuthCallbackUrl(),
            data: {
              name: fullName.trim(),
              full_name: fullName.trim(),
            },
          },
        });

        if (signUpErr) throw signUpErr;

        if (signUpData?.session) {
          toast({
            title: tr('auth.accountCreated', 'Account Created!', 'تم إنشاء الحساب!'),
            description: tr(
              'auth.welcomeToFamo',
              'Welcome to Famo!',
              'أهلاً بك في Famo!'
            ),
          });
        } else {
          setInfoBanner(
            tr(
              'auth.confirmEmailBanner',
              'Account created! Please check your email inbox (and spam folder) to confirm your account before signing in.',
              'تم إنشاء حسابك بنجاح! يرجى التحقق من بريدك الإلكتروني (وصندوق الرسائل غير المرغوب فيها) لتأكيد الحساب قبل تسجيل الدخول.'
            )
          );
          setEmailMode('signin');
          setPassword('');
          setConfirmPassword('');
        }
      }
    } catch (err) {
      const msg = localizeAuthError(err, isAr);
      setError(msg);
      toast({
        title: tr('auth.authFailed', 'Authentication Failed', 'تعذر إتمام العملية'),
        description: msg,
        variant: 'destructive',
      });
    } finally {
      setFormLoading(false);
    }
  };

  const handleForgotPasswordSubmit = async (e) => {
    e.preventDefault();
    const targetEmail = (resetEmail || email).trim().toLowerCase();
    if (!targetEmail || !targetEmail.includes('@')) {
      toast({
        title: tr('auth.invalidEmailTitle', 'Invalid Email', 'بريد إلكتروني غير صالح'),
        description: tr(
          'auth.invalidEmail',
          'Please enter a valid email address.',
          'يرجى إدخال عنوان بريد إلكتروني صحيح.'
        ),
        variant: 'destructive',
      });
      return;
    }

    setResetLoading(true);
    try {
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(
        targetEmail,
        {
          redirectTo: resolvePasswordResetUrl(),
        }
      );
      if (resetErr) throw resetErr;

      setResetSent(true);
      toast({
        title: tr('auth.resetEmailSent', 'Reset Link Sent', 'تم إرسال رابط الاستعادة'),
        description: tr(
          'auth.resetEmailSentDesc',
          'Check your email inbox for instructions to reset your password.',
          'تحقق من بريدك الإلكتروني لاتباع تعليمات إعادة تعيين كلمة المرور.'
        ),
      });
    } catch (err) {
      toast({
        title: tr('common.error', 'Error', 'خطأ'),
        description: localizeAuthError(err, isAr),
        variant: 'destructive',
      });
    } finally {
      setResetLoading(false);
    }
  };

  const handlePasswordUpdateSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setConfigNotice(null);

    if (!newPassword || newPassword.length < 6) {
      setError(
        tr(
          'auth.passwordTooShort',
          'Password must be at least 6 characters.',
          'يجب أن تتكون كلمة المرور من 6 أحرف على الأقل.'
        )
      );
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError(
        tr(
          'auth.passwordsMismatch',
          'Passwords do not match.',
          'كلمتا المرور غير متطابقتين.'
        )
      );
      return;
    }

    setFormLoading(true);
    try {
      const { error: updateErr } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (updateErr) throw updateErr;

      toast({
        title: tr('auth.passwordUpdated', 'Password Updated', 'تم تحديث كلمة المرور'),
        description: tr(
          'auth.passwordUpdatedDesc',
          'Your password has been updated successfully.',
          'تم تغيير كلمة المرور الخاصة بك بنجاح.'
        ),
      });
      setIsRecoveryMode(false);
      navigate('/', { replace: true });
    } catch (err) {
      setError(localizeAuthError(err, isAr));
    } finally {
      setFormLoading(false);
    }
  };

  const handleSendPhoneOtp = async (e) => {
    if (e) e.preventDefault();
    if (!ENABLE_PHONE_AUTH || isBusy) return;

    setError(null);
    setConfigNotice(null);
    setInfoBanner(null);

    const e164 = normalizePhoneToE164(dialCode, phoneInput);
    const digitsCount = e164.replace(/\D/g, '').length;

    if (!e164 || digitsCount < 8 || digitsCount > 15) {
      setError(
        tr(
          'auth.invalidPhone',
          'Please enter a valid phone number with country code.',
          'يرجى إدخال رقم هاتف صحيح مع رمز الدولة.'
        )
      );
      return;
    }

    capturePendingReferralCode();
    setFormLoading(true);
    try {
      const { error: otpErr } = await supabase.auth.signInWithOtp({
        phone: e164,
      });
      if (otpErr) throw otpErr;

      setVerifiedPhoneE164(e164);
      setOtpStep('verify');
      setOtpDigits(['', '', '', '', '', '']);
      setResendCountdown(60);

      toast({
        title: tr('auth.otpSentTitle', 'Verification Code Sent', 'تم إرسال رمز التحقق'),
        description: tr(
          'auth.otpSentDesc',
          `We sent a 6-digit SMS code to ${e164}`,
          `تم إرسال رمز مكون من 6 أرقام عبر رسالة نصية إلى ${e164}`
        ),
      });
    } catch (err) {
      const msg = localizeAuthError(err, isAr);
      if (isProviderConfigError(err)) {
        setConfigNotice(msg);
      } else {
        setError(msg);
      }
      toast({
        title: tr('auth.otpFailed', 'Could Not Send Code', 'تعذر إرسال الرمز'),
        description: msg,
        variant: 'destructive',
      });
    } finally {
      setFormLoading(false);
    }
  };

  const handleOtpDigitChange = (index, rawVal) => {
    const digits = String(rawVal || '').replace(/\D/g, '');
    if (!digits) {
      setOtpDigits((prev) => {
        const next = [...prev];
        next[index] = '';
        return next;
      });
      return;
    }

    if (digits.length > 1) {
      const sliced = digits.slice(0, 6).split('');
      setOtpDigits((prev) => {
        const next = [...prev];
        for (let i = 0; i < 6; i += 1) {
          next[i] = sliced[i] || '';
        }
        return next;
      });
      const focusIdx = Math.min(sliced.length, 5);
      otpRefs.current[focusIdx]?.focus();
      return;
    }

    setOtpDigits((prev) => {
      const next = [...prev];
      next[index] = digits;
      return next;
    });

    if (index < 5) {
      otpRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index, e) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpRefs.current[index - 1]?.focus();
    }
  };

  const handleVerifyPhoneOtp = async (e) => {
    e.preventDefault();
    if (!ENABLE_PHONE_AUTH || isBusy) return;

    setError(null);
    setConfigNotice(null);
    const token = otpDigits.join('');

    if (token.length !== 6) {
      setError(
        tr(
          'auth.enter6Digits',
          'Please enter the complete 6-digit verification code.',
          'يرجى إدخال رمز التحقق المكون من 6 أرقام كاملاً.'
        )
      );
      return;
    }

    setFormLoading(true);
    try {
      const { error: verifyErr } = await supabase.auth.verifyOtp({
        phone: verifiedPhoneE164,
        token,
        type: 'sms',
      });
      if (verifyErr) throw verifyErr;

      toast({
        title: tr('auth.phoneVerified', 'Phone Verified!', 'تم التحقق بنجاح!'),
        description: tr(
          'auth.signedInSuccess',
          'You have signed in successfully.',
          'تم تسجيل دخولك بنجاح.'
        ),
      });
    } catch (err) {
      const msg = localizeAuthError(err, isAr);
      setError(msg);
      toast({
        title: tr('auth.verifyFailed', 'Verification Failed', 'فشل التحقق من الرمز'),
        description: msg,
        variant: 'destructive',
      });
    } finally {
      setFormLoading(false);
    }
  };

  const renderBanBanner = () => {
    if (!banInfo) return null;
    return (
      <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm">
        <div className="flex items-center gap-2 text-red-700 font-bold mb-2">
          <span>⛔</span>
          <span>
            {tr(
              'auth.accountSuspendedTitle',
              'Your account has been suspended',
              'تم إيقاف حسابك مؤقتاً أو نهائياً'
            )}
          </span>
        </div>
        {banInfo.isPermanent ? (
          <p className="text-red-600">
            {tr(
              'auth.permanentlySuspended',
              'This account has been permanently suspended.',
              'تم إيقاف هذا الحساب بشكل دائم.'
            )}
          </p>
        ) : (
          <p className="text-red-600">
            {tr('auth.suspendedUntil', 'Suspended until:', 'موقوف حتى:')}{' '}
            <strong>{new Date(banInfo.banned_until).toLocaleString()}</strong>
          </p>
        )}
        {banInfo.reason && (
          <p className="text-red-500 mt-1">
            {tr('auth.suspensionReason', 'Reason:', 'السبب:')} {banInfo.reason}
          </p>
        )}
        <p className="text-red-400 text-xs mt-2">
          {tr(
            'auth.contactSupportMistake',
            'If you think this is a mistake, please contact support.',
            'إذا كنت تعتقد أن هذا خطأ، يرجى التواصل مع الدعم الفني.'
          )}
        </p>
      </div>
    );
  };

  if (authLoading || (user?.id && !isRecoveryMode)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-rose-50 via-pink-50 to-orange-50">
        <Loader2 className="w-8 h-8 animate-spin text-rose-500" />
      </div>
    );
  }

  // In-App WebView Screen (FBAN | FBAV | Instagram | Messenger | WebView | wv)
  if (isInApp) {
    const shareUrl = `https://getfamo.com/auth${location.search || ''}`;
    const displayUrl = `getfamo.com/auth${location.search || ''}`;

    return (
      <>
        <Helmet>
          <title>{tr('auth.pageTitle', 'Sign In — Famo', 'تسجيل الدخول — Famo')}</title>
        </Helmet>
        <div
          dir={dir}
          className="min-h-screen w-full flex flex-col items-center justify-center bg-gradient-to-br from-rose-50 via-pink-50 to-orange-50 p-4"
        >
          <div className="w-full max-w-sm flex items-center justify-end mb-3">
            <LanguageSwitcher variant="compact" align={isRtl ? 'start' : 'end'} />
          </div>

          <Card className="w-full max-w-sm shadow-xl border-rose-100/50 bg-white/95 backdrop-blur-sm rounded-3xl">
            <CardHeader className="text-center flex flex-col items-center space-y-4 pt-8 pb-6">
              <Logo size="xl" className="mb-2" />
              <div className="space-y-1">
                <CardTitle className="text-2xl font-bold text-gray-900">
                  {tr('auth.openInBrowserTitle', 'Open in Browser', 'افتح في المتصفح')}
                </CardTitle>
                <CardDescription className="text-base">
                  {tr(
                    'auth.openInBrowserDesc',
                    "Social sign-in doesn't work inside in-app browsers",
                    'تسجيل الدخول السريع لا يعمل داخل المتصفحات المدمجة بالتطبيقات'
                  )}
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="pb-8 flex flex-col gap-4">
              {renderBanBanner()}

              <div className="bg-gray-100 rounded-xl p-3 text-center">
                <p className="text-xs text-gray-500 mb-1">
                  {tr(
                    'auth.copyLinkInstruction',
                    'Copy this link and open in Chrome or Safari:',
                    'انسخ هذا الرابط وافتحه في متصفح Chrome أو Safari:'
                  )}
                </p>
                <p
                  dir="ltr"
                  className="text-sm font-bold text-rose-500 select-all break-all"
                >
                  {displayUrl}
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  navigator.clipboard
                    .writeText(shareUrl)
                    .then(() =>
                      toast({
                        title: tr('auth.linkCopiedTitle', 'Link copied!', 'تم نسخ الرابط!'),
                        description: tr(
                          'auth.linkCopiedDesc',
                          'Now open Chrome or Safari and paste it.',
                          'افتح الآن Chrome أو Safari والصق الرابط.'
                        ),
                      })
                    )
                    .catch(() =>
                      alert(`Please copy the link manually: ${displayUrl}`)
                    );
                }}
                className="w-full bg-rose-500 text-white py-3 rounded-xl font-semibold hover:opacity-95 transition"
              >
                📋 {tr('auth.copyLinkBtn', 'Copy Link', 'نسخ الرابط')}
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsInApp(false);
                  setEmailExpanded(true);
                }}
                className="w-full py-2.5 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 transition"
              >
                {tr(
                  'auth.continueWithEmailInstead',
                  'Or sign in with Email & Password',
                  'أو المتابعة بالبريد الإلكتروني وكلمة المرور'
                )}
              </button>

              <p className="text-xs text-center text-gray-400">
                {tr(
                  'auth.pasteLinkHint',
                  'Then open Chrome or Safari and paste the link',
                  'ثم افتح Chrome أو Safari والصق الرابط'
                )}
              </p>
            </CardContent>
          </Card>
        </div>
      </>
    );
  }

  const showEmailForm = !ENABLE_PHONE_AUTH || activeTab === 'email';

  return (
    <>
      <Helmet>
        <title>
          {tr(
            'auth.pageTitle',
            'Sign In or Create Account — Famo',
            'تسجيل الدخول أو إنشاء حساب — Famo'
          )}
        </title>
        <meta
          name="description"
          content={
            ENABLE_PHONE_AUTH
              ? tr(
                  'auth.pageDescriptionWithPhone',
                  'Sign in to Famo (getfamo.com) with Google, Facebook, Apple, Phone SMS, or Email.',
                  'سجّل الدخول إلى Famo عبر جوجل أو فيسبوك أو آبل أو رقم الهاتف أو البريد الإلكتروني.'
                )
              : tr(
                  'auth.pageDescription',
                  'Sign in to Famo (getfamo.com) with Google, Facebook, Apple, or Email.',
                  'سجّل الدخول إلى Famo عبر جوجل أو فيسبوك أو آبل أو البريد الإلكتروني.'
                )
          }
        />
      </Helmet>

      <div
        dir={dir}
        className="min-h-screen w-full flex flex-col items-center justify-center bg-gradient-to-br from-rose-50 via-pink-50 to-orange-50 px-4 py-8"
      >
        {/* Top bar: Home back link + 21-Language Switcher */}
        <div className="w-full max-w-md flex items-center justify-between mb-4">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-600 hover:text-rose-600 transition-colors"
          >
            <ArrowLeft className={`w-4 h-4 ${isRtl ? 'rotate-180' : ''}`} />
            <span>{tr('common.back', 'Back', 'رجوع')}</span>
          </Link>

          <LanguageSwitcher variant="compact" align={isRtl ? 'start' : 'end'} />
        </div>

        <Card className="w-full max-w-md shadow-2xl border-rose-100/70 bg-white/95 backdrop-blur-md rounded-3xl overflow-hidden">
          <CardHeader className="text-center flex flex-col items-center space-y-3 pt-7 pb-4 px-6">
            <Logo size="lg" />
            <div className="space-y-1">
              <CardTitle className="text-2xl font-extrabold text-gray-900 tracking-tight">
                {isRecoveryMode
                  ? tr('auth.setNewPasswordTitle', 'Set New Password', 'تعيين كلمة مرور جديدة')
                  : emailExpanded && emailMode === 'signup' && showEmailForm
                    ? tr('create_account', 'Create Your Account', 'إنشاء حساب جديد')
                    : tr('welcome_back', 'Welcome to Famo!', 'أهلاً بك في Famo!')}
              </CardTitle>
              <CardDescription className="text-sm text-gray-500">
                {isRecoveryMode
                  ? tr(
                      'auth.setNewPasswordSubtitle',
                      'Choose a strong password to secure your account',
                      'اختر كلمة مرور قوية لحماية حسابك'
                    )
                  : tr(
                      'auth.subtitle',
                      'Connect, chat & join live voice rooms on Famo',
                      'تواصل، دردش وانضم إلى الغرف الصوتية المباشرة في Famo'
                    )}
              </CardDescription>
            </div>
          </CardHeader>

          <CardContent className="px-6 pb-7 space-y-5">
            {renderBanBanner()}

            {configNotice && (
              <div
                role="alert"
                className="p-3.5 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl text-sm flex items-start gap-2.5"
              >
                <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                <span className="leading-snug">{configNotice}</span>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="p-3.5 bg-red-50 border border-red-200 text-red-700 rounded-xl text-sm flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
                <span className="leading-snug">{error}</span>
              </div>
            )}

            {infoBanner && (
              <div
                role="status"
                className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-sm flex items-start gap-2.5"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                <span className="leading-snug">{infoBanner}</span>
              </div>
            )}

            {isRecoveryMode ? (
              <form onSubmit={handlePasswordUpdateSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="new-password">
                    {tr('auth.newPassword', 'New Password', 'كلمة المرور الجديدة')}
                  </Label>
                  <Input
                    id="new-password"
                    type="password"
                    dir="ltr"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="••••••••"
                    minLength={6}
                    required
                    className="h-11 rounded-xl"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="confirm-new-password">
                    {tr('auth.confirmPassword', 'Confirm Password', 'تأكيد كلمة المرور')}
                  </Label>
                  <Input
                    id="confirm-new-password"
                    type="password"
                    dir="ltr"
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    placeholder="••••••••"
                    minLength={6}
                    required
                    className="h-11 rounded-xl"
                  />
                </div>

                <Button
                  type="submit"
                  disabled={isBusy}
                  className="w-full h-11 rounded-xl btn-gradient text-white font-semibold shadow-md"
                >
                  {formLoading ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    tr('auth.saveNewPassword', 'Update Password', 'حفظ كلمة المرور الجديدة')
                  )}
                </Button>
              </form>
            ) : (
              <>
                {/* Social OAuth Sign-In: Google, Facebook & Apple */}
                <div className="space-y-2.5">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => handleOAuthSignIn('google')}
                    disabled={isBusy}
                    className="w-full h-12 rounded-xl border-gray-200 bg-white hover:bg-gray-50 text-gray-800 font-semibold text-sm shadow-sm transition-all flex items-center justify-center gap-2.5"
                  >
                    {oauthLoading === 'google' ? (
                      <Loader2 className="h-5 w-5 animate-spin text-gray-600" />
                    ) : (
                      <GoogleIcon />
                    )}
                    <span>
                      {tr(
                        'login_with_google',
                        'Continue with Google',
                        'المتابعة باستخدام Google'
                      )}
                    </span>
                  </Button>

                  <Button
                    type="button"
                    onClick={() => handleOAuthSignIn('facebook')}
                    disabled={isBusy}
                    className="w-full h-12 rounded-xl bg-[#1877F2] hover:bg-[#166FE5] active:bg-[#1464CE] text-white font-semibold text-sm shadow-sm transition-all flex items-center justify-center gap-2.5"
                  >
                    {oauthLoading === 'facebook' ? (
                      <Loader2 className="h-5 w-5 animate-spin" />
                    ) : (
                      <FacebookIcon />
                    )}
                    <span>
                      {tr(
                        'login_with_facebook',
                        'Continue with Facebook',
                        'المتابعة باستخدام Facebook'
                      )}
                    </span>
                  </Button>

                  <Button
                    type="button"
                    onClick={() => handleOAuthSignIn('apple')}
                    disabled={isBusy}
                    className="w-full h-12 rounded-xl bg-black hover:bg-neutral-900 active:bg-neutral-800 text-white font-semibold text-sm shadow-sm transition-all flex items-center justify-center gap-2.5"
                  >
                    {oauthLoading === 'apple' ? (
                      <Loader2 className="h-5 w-5 animate-spin" />
                    ) : (
                      <AppleIcon />
                    )}
                    <span>
                      {tr(
                        'login_with_apple',
                        'Continue with Apple',
                        'المتابعة باستخدام Apple'
                      )}
                    </span>
                  </Button>
                </div>

                {/* Divider */}
                <div className="relative py-1">
                  <div className="absolute inset-0 flex items-center">
                    <span className="w-full border-t border-gray-200" />
                  </div>
                  <div className="relative flex justify-center text-xs uppercase">
                    <span className="bg-white px-3 text-gray-400 font-medium">
                      {ENABLE_PHONE_AUTH
                        ? tr('auth.orContinueWith', 'Or continue with', 'أو المتابعة عبر')
                        : tr(
                            'auth.orContinueWithEmail',
                            'Or continue with email',
                            'أو المتابعة بالبريد الإلكتروني'
                          )}
                    </span>
                  </div>
                </div>

                {/* Method Switcher: Rendered ONLY when Phone SMS Auth is enabled */}
                {ENABLE_PHONE_AUTH && (
                  <div className="grid grid-cols-2 gap-1.5 p-1 bg-gray-100 rounded-xl">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('email');
                        setEmailExpanded(true);
                        setError(null);
                        setConfigNotice(null);
                      }}
                      className={`flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-semibold transition-all ${
                        activeTab === 'email'
                          ? 'bg-white text-rose-600 shadow-sm'
                          : 'text-gray-600 hover:text-gray-900'
                      }`}
                    >
                      <Mail className="w-4 h-4" />
                      <span>{tr('auth.emailTab', 'Email', 'البريد الإلكتروني')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('phone');
                        setError(null);
                        setConfigNotice(null);
                      }}
                      className={`flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-semibold transition-all ${
                        activeTab === 'phone'
                          ? 'bg-white text-rose-600 shadow-sm'
                          : 'text-gray-600 hover:text-gray-900'
                      }`}
                    >
                      <Phone className="w-4 h-4" />
                      <span>{tr('auth.phoneTab', 'Phone SMS', 'رقم الهاتف')}</span>
                    </button>
                  </div>
                )}

                {/* Collapsible / Tabbed Email & Password Form */}
                {showEmailForm ? (
                  !emailExpanded ? (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setEmailExpanded(true)}
                      disabled={isBusy}
                      className="w-full h-11 rounded-xl border-gray-200 bg-gray-50/70 hover:bg-gray-100 text-gray-700 font-medium text-sm flex items-center justify-between px-4"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Mail className="w-4 h-4 text-gray-500" />
                        <span>
                          {tr(
                            'auth.continueWithEmail',
                            'Sign in or create account with Email',
                            'تسجيل الدخول أو إنشاء حساب بالبريد الإلكتروني'
                          )}
                        </span>
                      </span>
                      <ChevronDown className="w-4 h-4 text-gray-400" />
                    </Button>
                  ) : (
                    <div className="space-y-4">
                      {/* Sign In / Sign Up Mode Tabs */}
                      <div className="grid grid-cols-2 gap-1.5 p-1 bg-gray-100 rounded-xl">
                        <button
                          type="button"
                          onClick={() => {
                            setEmailMode('signin');
                            setError(null);
                            setConfigNotice(null);
                          }}
                          className={`py-2 rounded-lg text-xs font-semibold transition-all ${
                            emailMode === 'signin'
                              ? 'bg-white text-gray-900 shadow-sm'
                              : 'text-gray-600 hover:text-gray-900'
                          }`}
                        >
                          {tr('login', 'Sign In', 'تسجيل الدخول')}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEmailMode('signup');
                            setError(null);
                            setConfigNotice(null);
                          }}
                          className={`py-2 rounded-lg text-xs font-semibold transition-all ${
                            emailMode === 'signup'
                              ? 'bg-white text-gray-900 shadow-sm'
                              : 'text-gray-600 hover:text-gray-900'
                          }`}
                        >
                          {tr('signup', 'Sign Up', 'إنشاء حساب')}
                        </button>
                      </div>

                      <form onSubmit={handleEmailSubmit} className="space-y-4">
                        {emailMode === 'signup' && (
                          <div className="space-y-1.5">
                            <Label
                              htmlFor="auth-fullname"
                              className="text-xs font-semibold text-gray-700"
                            >
                              {tr('auth.fullName', 'Display Name', 'الاسم المستعار / الكامل')}
                            </Label>
                            <div className="relative">
                              <User className="w-4 h-4 text-gray-400 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                              <Input
                                id="auth-fullname"
                                type="text"
                                value={fullName}
                                onChange={(e) => setFullName(e.target.value)}
                                placeholder={tr('auth.fullNamePlaceholder', 'Your name', 'اكتب اسمك')}
                                required
                                maxLength={60}
                                className="h-11 ps-10 rounded-xl border-gray-200"
                              />
                            </div>
                          </div>
                        )}

                        <div className="space-y-1.5">
                          <Label
                            htmlFor="auth-email"
                            className="text-xs font-semibold text-gray-700"
                          >
                            {tr('auth.emailLabel', 'Email Address', 'البريد الإلكتروني')}
                          </Label>
                          <div className="relative">
                            <Mail className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <Input
                              id="auth-email"
                              type="email"
                              dir="ltr"
                              autoComplete="email"
                              value={email}
                              onChange={(e) => setEmail(e.target.value)}
                              placeholder="name@example.com"
                              required
                              className="h-11 pl-10 pr-3 rounded-xl border-gray-200 text-left"
                            />
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <Label
                              htmlFor="auth-password"
                              className="text-xs font-semibold text-gray-700"
                            >
                              {tr('auth.passwordLabel', 'Password', 'كلمة المرور')}
                            </Label>
                            {emailMode === 'signin' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setResetEmail(email);
                                  setResetSent(false);
                                  setForgotOpen(true);
                                }}
                                className="text-xs font-medium text-rose-600 hover:text-rose-700 hover:underline"
                              >
                                {tr('auth.forgotPassword', 'Forgot password?', 'نسيت كلمة المرور؟')}
                              </button>
                            )}
                          </div>
                          <div className="relative">
                            <Lock className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <Input
                              id="auth-password"
                              type={showPassword ? 'text' : 'password'}
                              dir="ltr"
                              autoComplete={
                                emailMode === 'signin' ? 'current-password' : 'new-password'
                              }
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              placeholder="••••••••"
                              minLength={6}
                              required
                              className="h-11 pl-10 pr-10 rounded-xl border-gray-200 text-left"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((prev) => !prev)}
                              aria-label={
                                showPassword
                                  ? tr('auth.hidePassword', 'Hide password', 'إخفاء كلمة المرور')
                                  : tr('auth.showPassword', 'Show password', 'إظهار كلمة المرور')
                              }
                              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                            >
                              {showPassword ? (
                                <EyeOff className="w-4 h-4" />
                              ) : (
                                <Eye className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </div>

                        {emailMode === 'signup' && (
                          <div className="space-y-1.5">
                            <Label
                              htmlFor="auth-confirm-password"
                              className="text-xs font-semibold text-gray-700"
                            >
                              {tr('auth.confirmPassword', 'Confirm Password', 'تأكيد كلمة المرور')}
                            </Label>
                            <div className="relative">
                              <Lock className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                              <Input
                                id="auth-confirm-password"
                                type={showPassword ? 'text' : 'password'}
                                dir="ltr"
                                autoComplete="new-password"
                                value={confirmPassword}
                                onChange={(e) => setConfirmPassword(e.target.value)}
                                placeholder="••••••••"
                                minLength={6}
                                required
                                className="h-11 pl-10 pr-3 rounded-xl border-gray-200 text-left"
                              />
                            </div>
                          </div>
                        )}

                        <Button
                          type="submit"
                          disabled={isBusy}
                          className="w-full h-12 rounded-xl btn-gradient text-white font-semibold text-sm shadow-md transition-all"
                        >
                          {formLoading ? (
                            <Loader2 className="h-5 w-5 animate-spin" />
                          ) : emailMode === 'signin' ? (
                            tr('login', 'Sign In', 'تسجيل الدخول')
                          ) : (
                            tr('create_account', 'Create Account', 'إنشاء حساب جديد')
                          )}
                        </Button>
                      </form>
                    </div>
                  )
                ) : (
                  /* PHONE OTP VIEW (strictly gated behind VITE_ENABLE_PHONE_AUTH === 'true') */
                  <div className="space-y-4">
                    {otpStep === 'phone' ? (
                      <form onSubmit={handleSendPhoneOtp} className="space-y-4">
                        <div className="space-y-1.5">
                          <Label htmlFor="auth-phone" className="text-xs font-semibold text-gray-700">
                            {tr('auth.phoneNumberLabel', 'Mobile Number', 'رقم الهاتف المحمول')}
                          </Label>
                          <div className="flex gap-2" dir="ltr">
                            <select
                              aria-label={tr('auth.countryCode', 'Country code', 'رمز الدولة')}
                              value={dialCode}
                              onChange={(e) => setDialCode(e.target.value)}
                              disabled={isBusy}
                              className="h-11 px-2.5 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-800 focus:outline-none focus:ring-2 focus:ring-rose-500 shrink-0"
                            >
                              {DIAL_CODES.map((d) => (
                                <option key={d.code} value={d.code}>
                                  {d.label}
                                </option>
                              ))}
                            </select>

                            <Input
                              id="auth-phone"
                              type="tel"
                              dir="ltr"
                              inputMode="tel"
                              autoComplete="tel"
                              value={phoneInput}
                              onChange={(e) => setPhoneInput(e.target.value)}
                              placeholder="5X XXX XXXX"
                              required
                              className="h-11 rounded-xl border-gray-200 flex-1 text-left"
                            />
                          </div>
                          <p className="text-[11px] text-gray-500">
                            {tr(
                              'auth.phoneHint',
                              'We will send a one-time 6-digit verification code via SMS.',
                              'سنرسل لك رمز تحقق لمرة واحدة مكوناً من 6 أرقام عبر رسالة نصية.'
                            )}
                          </p>
                        </div>

                        <Button
                          type="submit"
                          disabled={isBusy}
                          className="w-full h-12 rounded-xl btn-gradient text-white font-semibold text-sm shadow-md"
                        >
                          {formLoading ? (
                            <Loader2 className="h-5 w-5 animate-spin" />
                          ) : (
                            tr('auth.sendOtpBtn', 'Send Verification Code', 'إرسال رمز التحقق')
                          )}
                        </Button>
                      </form>
                    ) : (
                      <form onSubmit={handleVerifyPhoneOtp} className="space-y-4">
                        <div className="text-center space-y-1">
                          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-50 text-rose-700 text-xs font-semibold">
                            <KeyRound className="w-3.5 h-3.5" />
                            <span dir="ltr">{verifiedPhoneE164}</span>
                          </div>
                          <p className="text-xs text-gray-500">
                            {tr(
                              'auth.enterOtpSubtitle',
                              'Enter the 6-digit SMS code sent to your phone',
                              'أدخل الرمز المكون من 6 أرقام المرسل إلى هاتفك'
                            )}
                          </p>
                        </div>

                        <div className="flex justify-center gap-2" dir="ltr">
                          {otpDigits.map((digit, idx) => (
                            <input
                              key={idx}
                              ref={(el) => {
                                otpRefs.current[idx] = el;
                              }}
                              type="text"
                              inputMode="numeric"
                              autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                              maxLength={6}
                              value={digit}
                              onChange={(e) => handleOtpDigitChange(idx, e.target.value)}
                              onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                              className="w-11 h-12 text-center text-lg font-bold rounded-xl border border-gray-200 bg-gray-50 focus:bg-white focus:border-rose-500 focus:ring-2 focus:ring-rose-200 focus:outline-none transition-all"
                            />
                          ))}
                        </div>

                        <Button
                          type="submit"
                          disabled={isBusy}
                          className="w-full h-12 rounded-xl btn-gradient text-white font-semibold text-sm shadow-md"
                        >
                          {formLoading ? (
                            <Loader2 className="h-5 w-5 animate-spin" />
                          ) : (
                            tr('auth.verifyOtpBtn', 'Verify & Continue', 'تأكيد الرمز والدخول')
                          )}
                        </Button>

                        <div className="flex items-center justify-between text-xs pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              setOtpStep('phone');
                              setOtpDigits(['', '', '', '', '', '']);
                              setError(null);
                              setConfigNotice(null);
                            }}
                            className="text-gray-500 hover:text-gray-800 font-medium"
                          >
                            {tr('auth.changePhone', 'Change number', 'تغيير الرقم')}
                          </button>

                          <button
                            type="button"
                            disabled={resendCountdown > 0 || isBusy}
                            onClick={handleSendPhoneOtp}
                            className="text-rose-600 hover:text-rose-700 font-semibold disabled:text-gray-400 disabled:cursor-not-allowed"
                          >
                            {resendCountdown > 0
                              ? tr(
                                  'auth.resendIn',
                                  `Resend in ${resendCountdown}s`,
                                  `إعادة الإرسال خلال ${resendCountdown} ث`
                                )
                              : tr('auth.resendCode', 'Resend Code', 'إعادة إرسال الرمز')}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>

        {/* Compliance Legal Links */}
        <div className="w-full max-w-md mt-5 text-center space-y-2 px-2">
          <p className="text-xs text-gray-500 leading-relaxed">
            {tr(
              'auth.legalPrefix',
              'By continuing, you confirm you are 18+ and agree to our',
              'بالمتابعة، أنت تؤكد أن عمرك +18 عاماً وتوافق على'
            )}{' '}
            <Link
              to="/terms"
              className="font-semibold text-gray-700 hover:text-rose-600 underline underline-offset-2"
            >
              {tr('terms_of_service', 'Terms of Service', 'شروط الخدمة')}
            </Link>{' '}
            {tr('auth.and', 'and', 'و')}{' '}
            <a
              href="/privacy"
              className="font-semibold text-gray-700 hover:text-rose-600 underline underline-offset-2"
            >
              {tr('privacy_policy', 'Privacy Policy', 'سياسة الخصوصية')}
            </a>
            .
          </p>

          <div className="flex items-center justify-center gap-4 text-xs text-gray-400">
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
              <span>Famo • getfamo.com</span>
            </span>
            <span>•</span>
            <Link to="/contact" className="hover:text-rose-600 transition-colors">
              {tr('auth.needHelp', 'Need Help?', 'تحتاج مساعدة؟')}
            </Link>
          </div>
        </div>
      </div>

      {/* Forgot Password Dialog */}
      <Dialog open={forgotOpen} onOpenChange={setForgotOpen}>
        <DialogContent dir={dir} className="sm:max-w-md rounded-2xl">
          <DialogHeader className="text-start">
            <DialogTitle>
              {tr('auth.resetPasswordTitle', 'Reset Your Password', 'استعادة كلمة المرور')}
            </DialogTitle>
            <DialogDescription>
              {tr(
                'auth.resetPasswordDesc',
                'Enter your account email address and we will send you a secure password reset link.',
                'أدخل عنوان البريد الإلكتروني المرتبط بحسابك وسنرسل لك رابطاً آمناً لإعادة تعيين كلمة المرور.'
              )}
            </DialogDescription>
          </DialogHeader>

          {resetSent ? (
            <div className="py-4 space-y-4">
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">
                    {tr(
                      'auth.checkYourInbox',
                      'Check your email inbox',
                      'تحقق من بريدك الإلكتروني'
                    )}
                  </p>
                  <p className="mt-1 text-xs text-emerald-700">
                    {tr(
                      'auth.resetLinkDispatched',
                      'If an account exists for that email, a reset link has been sent. Check your spam folder if needed.',
                      'إذا كان هناك حساب مرتبط بهذا البريد الإلكتروني، فقد تم إرسال رابط الاستعادة. يرجى فحص مجلد الرسائل غير المرغوب فيها أيضاً.'
                    )}
                  </p>
                </div>
              </div>
              <Button
                type="button"
                onClick={() => setForgotOpen(false)}
                className="w-full rounded-xl"
              >
                {tr('common.done', 'Done', 'تم')}
              </Button>
            </div>
          ) : (
            <form onSubmit={handleForgotPasswordSubmit} className="space-y-4 pt-2">
              <div className="space-y-1.5">
                <Label htmlFor="reset-email-input">
                  {tr('auth.emailLabel', 'Email Address', 'البريد الإلكتروني')}
                </Label>
                <Input
                  id="reset-email-input"
                  type="email"
                  dir="ltr"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder="name@example.com"
                  required
                  className="h-11 rounded-xl text-left"
                />
              </div>

              <DialogFooter className="gap-2 sm:gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setForgotOpen(false)}
                  className="rounded-xl"
                >
                  {tr('common.cancel', 'Cancel', 'إلغاء')}
                </Button>
                <Button
                  type="submit"
                  disabled={resetLoading}
                  className="rounded-xl btn-gradient text-white"
                >
                  {resetLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    tr('auth.sendResetLink', 'Send Reset Link', 'إرسال رابط الاستعادة')
                  )}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
};

export default AuthPage;
