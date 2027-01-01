import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  FileText,
  Globe,
  Landmark,
  Layers,
  Loader2,
  Lock,
  Printer,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/components/ui/use-toast';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { VerifiedCheckBadge } from '@/components/business/BusinessBadges';
import CountrySelect from '@/components/CountrySelect';
import LanguageSwitcher from '@/components/LanguageSwitcher';
import PartnerPolicyDocument from '@/components/partner/PartnerPolicyDocument';
import {
  applyCountryDialCodeToPhone,
  getDialCodeForCountry,
} from '@/lib/countryDialCodes';
import {
  PARTNER_OFFER_TYPES,
  computeDepositGatewayBreakdown,
  createSignedOfferDocumentUrl,
  getPartnerOfferByToken,
  getPartnerPolicySpec,
  submitPartnerDepositBankProof,
  submitPartnerOfferApplication,
  uploadPartnerOfferDocument,
} from '@/lib/agencyPoliciesRegistry';
import {
  capturePayPalOrder,
  createPayPalOrder,
  createStripeCheckoutSession,
  createVippsCheckoutPayment,
  getFastPayPalPublicConfig,
  getStripePublicConfig,
  getVippsPublicConfig,
  verifyStripeCheckoutSession,
  verifyVippsCheckoutPayment,
} from '@/lib/economyService';

const OFFER_STATUS_STYLE = {
  sent: 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/50 dark:text-sky-200 dark:border-sky-800',
  viewed: 'bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-200 dark:border-indigo-800',
  submitted: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-800',
  awaiting_deposit: 'bg-violet-50 text-violet-800 border-violet-300 dark:bg-violet-950/60 dark:text-violet-200 dark:border-violet-700',
  approved: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-800',
  rejected: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-200 dark:border-rose-800',
  expired: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  cancelled: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
};

export default function PartnerOfferPage() {
  const { token } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const { user, session, loading: authLoading, refreshFamily } = useAuth();
  const { toast } = useToast();

  const activeLang = i18n.resolvedLanguage || i18n.language || 'en';
  const dir = typeof i18n.dir === 'function' ? i18n.dir(activeLang) : 'ltr';

  const [loading, setLoading] = useState(true);
  const [errorCode, setErrorCode] = useState('');
  const [payload, setPayload] = useState(null);

  // Security deposit payment states
  const [depositMethod, setDepositMethod] = useState('stripe_card');
  const [gatewayConfigs, setGatewayConfigs] = useState({
    stripe: null,
    paypal: null,
    vipps: null,
  });
  const [loadingGateways, setLoadingGateways] = useState(false);
  const [payingDeposit, setPayingDeposit] = useState(false);
  const [verifyingDeposit, setVerifyingDeposit] = useState(false);
  const [bankRefInput, setBankRefInput] = useState('');
  const [bankProofDoc, setBankProofDoc] = useState(null);
  const [uploadingBankProof, setUploadingBankProof] = useState(false);
  const [submittingBankProof, setSubmittingBankProof] = useState(false);
  const returnVerifyDoneRef = useRef(false);

  const [form, setForm] = useState({
    full_name: '',
    entity_name: '',
    country_code: 'SA',
    city: '',
    phone: '+966 ',
    email: '',
    portfolio_url: '',
    experience_years: '',
    network_size: '',
    payout_method: '',
    payment_methods_supported: '',
    region_code: '',
    specialty_tag: 'general',
    // Upgrade / Merge entity-specific operational fields
    expected_first_month_members: '',
    expected_active_hosts: '',
    ad_payment_methods: '',
    ad_services_offered: '',
    expected_monthly_campaigns: '',
    expected_monthly_volume_usd: '',
    working_hours: '',
    notes: '',
    terms_accepted: false,
  });
  const [documents, setDocuments] = useState([]);
  const [uploadingKey, setUploadingKey] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Strict live FAMO camera state for selfie holding ID (new onboarding mode only)
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [uploadingSelfie, setUploadingSelfie] = useState(false);
  const [selfiePreviewUrl, setSelfiePreviewUrl] = useState('');

  const authUserId = session?.user?.id || user?.id || null;

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
      if (selfiePreviewUrl && selfiePreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(selfiePreviewUrl);
      }
    };
  }, [stopCamera, selfiePreviewUrl]);

  const hydrateFromOffer = useCallback(
    (data) => {
      const offer = data?.offer || {};
      const existing =
        offer.applicant_data && typeof offer.applicant_data === 'object' ? offer.applicant_data : {};
      const entities =
        data?.existing_entities?.has_any_partner
          ? data.existing_entities
          : offer?.existing_partner_snapshot || {};
      const isUpgrade = String(offer?.offer_mode || 'new') === 'upgrade';
      const initialCountry =
        existing.country_code ||
        entities?.agency?.country_code ||
        entities?.recharge_agent?.country_code ||
        'SA';
      const initialDial = getDialCodeForCountry(initialCountry);
      const fallbackEntityName = isUpgrade
        ? offer.partner_type === PARTNER_OFFER_TYPES.RECHARGE_AGENT
          ? entities?.recharge_agent?.name || entities?.agency?.name || ''
          : entities?.agency?.name || ''
        : '';

      setForm((prev) => ({
        ...prev,
        full_name: existing.full_name || data?.recipient_profile?.name || user?.name || '',
        entity_name: existing.entity_name || fallbackEntityName,
        country_code: initialCountry,
        city: existing.city || '',
        phone: existing.phone || entities?.recharge_agent?.contact_info || (initialDial ? `${initialDial} ` : ''),
        email: existing.email || session?.user?.email || '',
        portfolio_url: existing.portfolio_url || '',
        experience_years: existing.experience_years || '',
        network_size: existing.network_size || '',
        payout_method: existing.payout_method || '',
        payment_methods_supported: existing.payment_methods_supported || '',
        region_code: existing.region_code || offer.custom_terms?.region_code || '',
        specialty_tag:
          existing.specialty_tag ||
          entities?.agency?.specialty_tag ||
          offer.custom_terms?.specialty_tag ||
          (offer.partner_type === PARTNER_OFFER_TYPES.AD_AGENCY ||
          offer.partner_type === PARTNER_OFFER_TYPES.HYBRID
            ? 'creators_ads'
            : 'general'),
        expected_first_month_members: existing.expected_first_month_members || '',
        expected_active_hosts: existing.expected_active_hosts || '',
        ad_payment_methods: existing.ad_payment_methods || '',
        ad_services_offered: existing.ad_services_offered || '',
        expected_monthly_campaigns: existing.expected_monthly_campaigns || '',
        expected_monthly_volume_usd: existing.expected_monthly_volume_usd || '',
        working_hours: existing.working_hours || '',
        notes: existing.notes || '',
        terms_accepted: Boolean(existing.terms_accepted),
      }));
      const existingDocs = Array.isArray(offer.document_paths) ? offer.document_paths : [];
      setDocuments(existingDocs);
      const liveSelfie = existingDocs.find(
        (d) =>
          String(d?.doc_type || '').toLowerCase() === 'id_selfie' &&
          String(d?.captured_via || '').toLowerCase() === 'famo_live_camera'
      );
      if (liveSelfie?.path) {
        createSignedOfferDocumentUrl(liveSelfie.path)
          .then((signed) => {
            if (signed) setSelfiePreviewUrl(signed);
          })
          .catch(() => {});
      }
    },
    [session?.user?.email, user?.name]
  );

  const loadOffer = useCallback(async () => {
    if (!authUserId || !token) return;
    setLoading(true);
    setErrorCode('');
    try {
      const data = await getPartnerOfferByToken(token);
      setPayload(data);
      hydrateFromOffer(data);
    } catch (err) {
      setErrorCode(err?.message || 'offer_load_failed');
    } finally {
      setLoading(false);
    }
  }, [authUserId, token, hydrateFromOffer]);

  useEffect(() => {
    if (authLoading) return;
    if (!authUserId) {
      setLoading(false);
      return;
    }
    loadOffer();
  }, [authLoading, authUserId, loadOffer]);

  // Load enabled payment gateways when offer awaits a security deposit
  useEffect(() => {
    if (payload?.offer?.status !== 'awaiting_deposit') return;
    let active = true;
    setLoadingGateways(true);
    Promise.allSettled([
      getStripePublicConfig(),
      getFastPayPalPublicConfig(),
      getVippsPublicConfig(),
    ])
      .then(([sRes, pRes, vRes]) => {
        if (!active) return;
        const stripe = sRes.status === 'fulfilled' ? sRes.value : null;
        const paypal = pRes.status === 'fulfilled' ? pRes.value : null;
        const vipps = vRes.status === 'fulfilled' ? vRes.value : null;
        setGatewayConfigs({ stripe, paypal, vipps });
        if (stripe?.enabled) setDepositMethod('stripe_card');
        else if (paypal?.enabled) setDepositMethod('paypal');
        else if (vipps?.enabled) setDepositMethod('vipps');
        else setDepositMethod('bank_transfer');
      })
      .finally(() => {
        if (active) setLoadingGateways(false);
      });
    return () => {
      active = false;
    };
  }, [payload?.offer?.status]);

  // Auto-verify returning payment gateway callbacks (?deposit_gateway=...)
  useEffect(() => {
    if (!authUserId || !token || returnVerifyDoneRef.current) return;
    const params = new URLSearchParams(location.search);
    const gw = params.get('deposit_gateway');
    if (!gw) return;
    const sessionId = params.get('session_id');
    const ppToken = params.get('token');
    const vippsRef = params.get('reference') || params.get('vipps_ref');
    if (gw === 'stripe' && !sessionId) return;
    if (gw === 'paypal' && !ppToken) return;
    if (gw === 'vipps' && !vippsRef) return;

    returnVerifyDoneRef.current = true;
    setVerifyingDeposit(true);
    const verifyPromise =
      gw === 'stripe'
        ? verifyStripeCheckoutSession(sessionId)
        : gw === 'paypal'
          ? capturePayPalOrder(ppToken)
          : verifyVippsCheckoutPayment(vippsRef);

    verifyPromise
      .then(async () => {
        toast({
          title: t(
            'partnerOffer.depositPaidSuccessTitle',
            'Security deposit received & partnership activated!'
          ),
          description: t(
            'partnerOffer.depositPaidSuccessDesc',
            'Your refundable deposit is now recorded in the reserve ledger and your partnership badge & dashboard are live.'
          ),
        });
        await loadOffer();
        refreshFamily?.();
        navigate(location.pathname, { replace: true });
      })
      .catch((err) => {
        toast({
          title: t('partnerOffer.toastSubmitFail', 'Verification failed'),
          description: err?.message,
          variant: 'destructive',
        });
      })
      .finally(() => {
        setVerifyingDeposit(false);
      });
  }, [authUserId, token, location.search, location.pathname, navigate, loadOffer, refreshFamily, toast, t]);

  const handlePayDepositOnline = async () => {
    const dep = payload?.security_deposit;
    if (!dep?.id || payingDeposit) return;
    setPayingDeposit(true);
    try {
      const origin = window.location.origin;
      const basePath = `${origin}/partner-offer/${token}`;
      if (depositMethod === 'stripe_card' || depositMethod === 'stripe_vipps_nok') {
        const res = await createStripeCheckoutSession({
          orderKind: 'partner_deposit',
          itemKey: dep.id,
          checkoutChannel: depositMethod === 'stripe_vipps_nok' ? 'vipps_nok' : 'standard',
          returnUrl: `${basePath}?deposit_gateway=stripe`,
          cancelUrl: basePath,
        });
        if (res?.url) {
          window.location.assign(res.url);
          return;
        }
      } else if (depositMethod === 'paypal') {
        const res = await createPayPalOrder({
          orderKind: 'partner_deposit',
          itemKey: dep.id,
          returnUrl: `${basePath}?deposit_gateway=paypal`,
          cancelUrl: basePath,
        });
        if (res?.approveUrl) {
          window.location.assign(res.approveUrl);
          return;
        }
      } else if (depositMethod === 'vipps') {
        const res = await createVippsCheckoutPayment({
          orderKind: 'partner_deposit',
          itemKey: dep.id,
          returnUrl: `${basePath}?deposit_gateway=vipps`,
        });
        if (res?.redirectUrl) {
          window.location.assign(res.redirectUrl);
          return;
        }
      }
      throw new Error('Could not start checkout session.');
    } catch (err) {
      toast({
        title: t('partnerOffer.toastSubmitFail', 'Payment failed'),
        description: err?.message,
        variant: 'destructive',
      });
      setPayingDeposit(false);
    }
  };

  const handleUploadBankReceipt = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !payload?.offer?.id || !authUserId) return;
    setUploadingBankProof(true);
    try {
      const uploaded = await uploadPartnerOfferDocument({
        offerId: payload.offer.id,
        userId: authUserId,
        file,
        docType: 'deposit_receipt',
      });
      setBankProofDoc(uploaded);
      toast({
        title: t('partnerOffer.toastUploadOk', 'Receipt uploaded'),
        description: uploaded.file_name,
      });
    } catch (err) {
      toast({
        title: t('partnerOffer.toastUploadFail', 'Upload failed'),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setUploadingBankProof(false);
    }
  };

  const handleSubmitBankReceipt = async () => {
    if (!bankProofDoc?.path || !token || submittingBankProof) return;
    setSubmittingBankProof(true);
    try {
      await submitPartnerDepositBankProof({
        token,
        proofPath: bankProofDoc.path,
        transferReference: bankRefInput.trim(),
      });
      toast({
        title: t('partnerOffer.depositProofSubmittedTitle', 'Bank transfer receipt received'),
        description: t(
          'partnerOffer.depositProofSubmittedDesc',
          'HQ Administration is verifying your bank receipt. Your partnership will activate as soon as payment is confirmed.'
        ),
      });
      await loadOffer();
    } catch (err) {
      toast({
        title: t('partnerOffer.toastSubmitFail', 'Submission failed'),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setSubmittingBankProof(false);
    }
  };

  const handleCountryChange = (nextCode) => {
    const cleanCode = nextCode || 'SA';
    setForm((prev) => ({
      ...prev,
      country_code: cleanCode,
      phone: applyCountryDialCodeToPhone(prev.phone, cleanCode, prev.country_code),
    }));
  };

  const handleFileUpload = async (docType, event) => {
    if (docType === 'id_selfie') return; // Strictly live camera only
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !payload?.offer?.id || !authUserId) return;
    setUploadingKey(docType);
    try {
      const uploaded = await uploadPartnerOfferDocument({
        offerId: payload.offer.id,
        userId: authUserId,
        file,
        docType,
      });
      setDocuments((prev) => [...prev, uploaded]);
      toast({
        title: t('partnerOffer.toastUploadOk', 'Document uploaded'),
        description: uploaded.file_name,
      });
    } catch (err) {
      toast({
        title: t('partnerOffer.toastUploadFail', 'Upload failed'),
        description: err?.message || 'Error uploading file',
        variant: 'destructive',
      });
    } finally {
      setUploadingKey('');
    }
  };

  const startLiveCamera = async () => {
    setCameraError('');
    stopCamera();
    if (!navigator?.mediaDevices?.getUserMedia) {
      setCameraError(
        t(
          'partnerOffer.cameraUnsupportedError',
          'This browser does not support live camera capture. Please use a modern browser with camera access.'
        )
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch (err) {
      console.warn('[PartnerOffer Camera] Permission/device error:', err);
      setCameraError(
        t(
          'partnerOffer.cameraPermissionError',
          'Could not start the FAMO camera. Please allow camera permission and retry.'
        )
      );
    }
  };

  const captureSelfieFrame = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight || !payload?.offer?.id || !authUserId) {
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      async (blob) => {
        if (!blob) return;
        stopCamera();
        const localUrl = URL.createObjectURL(blob);
        setSelfiePreviewUrl((prev) => {
          if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
          return localUrl;
        });
        setUploadingSelfie(true);
        try {
          const selfieFile = new File([blob], `famo_live_selfie_${Date.now()}.jpg`, {
            type: 'image/jpeg',
          });
          const uploaded = await uploadPartnerOfferDocument({
            offerId: payload.offer.id,
            userId: authUserId,
            file: selfieFile,
            docType: 'id_selfie',
          });
          const liveDoc = {
            ...uploaded,
            captured_via: 'famo_live_camera',
            facing_mode: 'user',
            captured_at: new Date().toISOString(),
          };
          setDocuments((prev) => [
            ...prev.filter((d) => String(d?.doc_type || '').toLowerCase() !== 'id_selfie'),
            liveDoc,
          ]);
          toast({
            title: t('partnerOffer.cameraCapturedBadge', 'Captured via FAMO Live Camera'),
          });
        } catch (err) {
          toast({
            title: t('partnerOffer.toastUploadFail', 'Upload failed'),
            description: err?.message || 'Error uploading selfie',
            variant: 'destructive',
          });
        } finally {
          setUploadingSelfie(false);
        }
      },
      'image/jpeg',
      0.92
    );
  };

  const handleRemoveDoc = (idx) => {
    setDocuments((prev) => {
      const target = prev[idx];
      if (String(target?.doc_type || '').toLowerCase() === 'id_selfie') {
        setSelfiePreviewUrl((old) => {
          if (old && old.startsWith('blob:')) URL.revokeObjectURL(old);
          return '';
        });
      }
      return prev.filter((_, i) => i !== idx);
    });
  };

  const handlePreviewDoc = async (doc) => {
    try {
      const url = await createSignedOfferDocumentUrl(doc.path);
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      toast({
        title: t('partnerOffer.toastOpenFail', 'Could not open file'),
        description: err?.message,
        variant: 'destructive',
      });
    }
  };

  const resolvedAccountProfileId =
    payload?.recipient_profile?.profile_id ||
    payload?.offer?.recipient_profile_id ||
    user?.profile_id ||
    null;

  const resolvedAccountName =
    payload?.recipient_profile?.name || payload?.offer?.recipient_name || user?.name || '';

  const resolvedAccountAvatar =
    payload?.recipient_profile?.avatar_url || user?.avatar_url || '';

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!token || submitting) return;

    const currentOffer = payload?.offer;
    const isUpgrade = String(currentOffer?.offer_mode || 'new') === 'upgrade';
    const pType = currentOffer?.partner_type;
    const dialOnly = getDialCodeForCountry(form.country_code);
    const strippedPhone = form.phone.trim();

    if (isUpgrade) {
      if (['creator_management', 'hybrid'].includes(pType)) {
        if (!String(form.expected_first_month_members || '').replace(/[^0-9]/g, '')) {
          toast({
            title: t(
              'partnerOffer.toastExpectedMembersReq',
              'Please enter the expected number of members for the first month.'
            ),
            variant: 'destructive',
          });
          return;
        }
      }
      if (['ad_agency', 'hybrid'].includes(pType)) {
        if (form.ad_payment_methods.trim().length < 3) {
          toast({
            title: t(
              'partnerOffer.toastPaymentMethodsReq',
              'Please specify the payment methods you will use to send and receive payments.'
            ),
            variant: 'destructive',
          });
          return;
        }
      }
      if (pType === PARTNER_OFFER_TYPES.RECHARGE_AGENT) {
        if (form.payment_methods_supported.trim().length < 3) {
          toast({
            title: t(
              'partnerOffer.toastPaymentMethodsReq',
              'Please specify the payment methods you will use to send and receive payments.'
            ),
            variant: 'destructive',
          });
          return;
        }
        if (strippedPhone.length < 5 || (dialOnly && strippedPhone === dialOnly)) {
          toast({
            title: t('partnerOffer.toastPhoneReq', 'Phone / WhatsApp is required'),
            variant: 'destructive',
          });
          return;
        }
      }
    } else {
      if (form.full_name.trim().length < 2) {
        toast({
          title: t('partnerOffer.toastFullNameReq', 'Full legal name is required'),
          variant: 'destructive',
        });
        return;
      }
      if (form.entity_name.trim().length < 2) {
        toast({
          title: t('partnerOffer.toastEntityNameReq', 'Proposed Agency / Division name is required'),
          variant: 'destructive',
        });
        return;
      }
      if (strippedPhone.length < 5 || (dialOnly && strippedPhone === dialOnly)) {
        toast({
          title: t('partnerOffer.toastPhoneReq', 'Phone / WhatsApp is required'),
          variant: 'destructive',
        });
        return;
      }
      const hasFront = documents.some(
        (d) => String(d.doc_type || '').toLowerCase() === 'id_front'
      );
      if (!hasFront) {
        toast({
          title: t(
            'partnerOffer.toastIdFrontReq',
            'Please upload the front side of your ID/Passport.'
          ),
          variant: 'destructive',
        });
        return;
      }
      const hasLiveSelfie = documents.some(
        (d) =>
          String(d.doc_type || '').toLowerCase() === 'id_selfie' &&
          String(d.captured_via || '').toLowerCase() === 'famo_live_camera'
      );
      if (!hasLiveSelfie) {
        toast({
          title: t(
            'partnerOffer.toastSelfieReq',
            'Please capture a live selfie holding your ID using the FAMO camera.'
          ),
          variant: 'destructive',
        });
        return;
      }
    }

    if (!form.terms_accepted) {
      toast({
        title: t('partnerOffer.toastTermsReq', 'Please accept the policy terms to submit.'),
        variant: 'destructive',
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitPartnerOfferApplication({
        token,
        applicantData: {
          ...form,
          offer_mode: isUpgrade ? 'upgrade' : 'new',
          applicant_profile_id: resolvedAccountProfileId,
          full_name: form.full_name.trim(),
          entity_name: form.entity_name.trim(),
          city: form.city.trim(),
          phone: strippedPhone,
          email: form.email.trim(),
          portfolio_url: form.portfolio_url.trim(),
          payout_method: form.payout_method.trim(),
          payment_methods_supported: form.payment_methods_supported.trim(),
          region_code: form.region_code.trim().toUpperCase(),
          expected_first_month_members: form.expected_first_month_members.trim(),
          expected_active_hosts: form.expected_active_hosts.trim(),
          ad_payment_methods: form.ad_payment_methods.trim(),
          ad_services_offered: form.ad_services_offered.trim(),
          expected_monthly_campaigns: form.expected_monthly_campaigns.trim(),
          expected_monthly_volume_usd: form.expected_monthly_volume_usd.trim(),
          working_hours: form.working_hours.trim(),
          notes: form.notes.trim(),
          terms_accepted: true,
        },
        documentPaths: documents,
      });
      setPayload((prev) => (prev ? { ...prev, offer: res.offer } : prev));
      toast({
        title: t('partnerOffer.toastSubmitOkTitle', 'Application submitted successfully!'),
        description: t(
          'partnerOffer.toastSubmitOkDesc',
          'HQ Administration will review your details and documents shortly.'
        ),
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      toast({
        title: t('partnerOffer.toastSubmitFail', 'Submission failed'),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (authLoading || (authUserId && loading)) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center p-6">
        <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
      </div>
    );
  }

  if (!authUserId) {
    return (
      <div dir={dir} className="min-h-[80vh] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-lg p-6 md:p-8 text-center space-y-4">
          <img
            src="/branding/famo-mark-approved-transparent.png"
            alt="FAMO"
            className="w-16 h-16 mx-auto rounded-2xl object-contain bg-indigo-50 dark:bg-indigo-950/60 p-2"
          />
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 px-3 py-1 rounded-full">
            <Lock className="w-3.5 h-3.5" />
            {t('partnerOffer.privateInviteBadge', 'Private Partner Invitation')}
          </div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            {t('partnerOffer.signInTitle', 'Sign in to review policy & submit application')}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {t(
              'partnerOffer.signInDesc',
              'This offer requires signing in to your FAMO account to protect your verification documents.'
            )}
          </p>
          <Button
            className="w-full bg-indigo-600 hover:bg-indigo-700 text-white"
            onClick={() => navigate('/auth', { state: { from: location } })}
          >
            {t('partnerOffer.signInBtn', 'Sign In / Continue')}
          </Button>
        </div>
      </div>
    );
  }

  if (errorCode || !payload?.offer) {
    const errorMsg =
      errorCode === 'offer_not_for_this_account'
        ? t(
            'partnerOffer.loadErrorWrongAccount',
            'This offer link is bound to a different FAMO account. Please sign in with the invited account.'
          )
        : t('partnerOffer.loadErrorInvalid', 'Offer not found or link is invalid.');
    return (
      <div dir={dir} className="min-h-[80vh] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-8 text-center space-y-4">
          <AlertCircle className="w-10 h-10 text-amber-600 mx-auto" />
          <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            {t('partnerOffer.loadErrorTitle', 'Unable to open partner offer')}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">{errorMsg}</p>
          <Button asChild variant="outline">
            <Link to="/">{t('partnerOffer.backHome', 'Back to Home')}</Link>
          </Button>
        </div>
      </div>
    );
  }

  const {
    offer,
    live_config: liveConfig,
    payout_tiers: payoutTiers,
    is_admin_preview: isAdminPreview,
    is_recruiter_preview: isRecruiterPreview,
    source_division: sourceDivision,
  } = payload;
  const isUpgradeMode = String(offer?.offer_mode || 'new') === 'upgrade';
  const existingEntities = payload?.existing_entities?.has_any_partner
    ? payload.existing_entities
    : offer?.existing_partner_snapshot || {};
  const hasExistingAgency = Boolean(existingEntities?.agency?.id);
  const spec = getPartnerPolicySpec(offer.partner_type, {
    locale: activeLang,
    liveConfig,
    payoutTiers,
    customTerms: offer.custom_terms,
  });
  const canEditForm = ['sent', 'viewed', 'rejected'].includes(offer.status) && !isRecruiterPreview;
  const uploadableSlots = spec.requiredDocuments.filter((slot) => slot.key !== 'id_selfie');
  const liveSelfieDoc = documents.find(
    (d) =>
      String(d?.doc_type || '').toLowerCase() === 'id_selfie' &&
      String(d?.captured_via || '').toLowerCase() === 'famo_live_camera'
  );
  const activeDialCode = getDialCodeForCountry(form.country_code);
  const needCreatorFields =
    offer.partner_type === PARTNER_OFFER_TYPES.CREATOR_MANAGEMENT ||
    offer.partner_type === PARTNER_OFFER_TYPES.HYBRID;
  const needAdFields =
    offer.partner_type === PARTNER_OFFER_TYPES.AD_AGENCY ||
    offer.partner_type === PARTNER_OFFER_TYPES.HYBRID;
  const needRechargeFields = offer.partner_type === PARTNER_OFFER_TYPES.RECHARGE_AGENT;

  const statusLabels = {
    sent: t('partnerOffer.status_sent', 'New'),
    viewed: t('partnerOffer.status_viewed', 'Viewed'),
    submitted: t('partnerOffer.status_submitted', 'Under Review'),
    awaiting_deposit: t('partnerOffer.status_awaiting_deposit', 'Awaiting Security Deposit'),
    approved: t('partnerOffer.status_approved', 'Approved'),
    rejected: t('partnerOffer.status_rejected', 'Revision Requested'),
    expired: t('partnerOffer.status_expired', 'Expired'),
    cancelled: t('partnerOffer.status_cancelled', 'Cancelled'),
  };
  const securityDeposit = payload?.security_deposit || null;
  const bankInstructions = payload?.deposit_bank_instructions || {};
  const depositBreakdown = securityDeposit
    ? computeDepositGatewayBreakdown(securityDeposit.net_deposit_usd, depositMethod)
    : null;
  const stripeEnabled = Boolean(gatewayConfigs.stripe?.enabled);
  const stripeVippsEnabled = Boolean(stripeEnabled && gatewayConfigs.stripe?.vippsNokEnabled);
  const paypalEnabled = Boolean(gatewayConfigs.paypal?.enabled);
  const vippsEnabled = Boolean(gatewayConfigs.vipps?.enabled);
  const anyOnlineGatewayEnabled = stripeEnabled || stripeVippsEnabled || paypalEnabled || vippsEnabled;
  const isAdminUser = Boolean(
    isAdminPreview ||
    user?.isadmin === true ||
    user?.isAdminOrManager === true ||
    user?.canSeeAdminPanel === true ||
    ['admin', 'super_admin', 'manager'].includes(String(user?.admin_role || '').toLowerCase()) ||
    ['super_admin', 'manager'].includes(String(user?.staff_role || '').toLowerCase())
  );

  return (
    <div
      dir={dir}
      className="min-h-screen w-full overflow-x-hidden bg-slate-50 dark:bg-slate-950 py-4 sm:py-6 px-2.5 sm:px-4 md:px-6 print:bg-white print:p-0"
    >
      <div className="w-full max-w-4xl min-w-0 mx-auto space-y-5 sm:space-y-6">
        {/* Top Action Toolbar (21-language switcher) */}
        <div className="print:hidden flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 shadow-sm">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className={OFFER_STATUS_STYLE[offer.status] || ''}>
              {statusLabels[offer.status] || offer.status}
            </Badge>
            {isUpgradeMode && (
              <Badge
                variant="outline"
                className="border-purple-300 bg-purple-50 text-purple-800 dark:border-purple-700 dark:bg-purple-950/60 dark:text-purple-200 gap-1"
              >
                <Layers className="w-3 h-3" />
                {t('partnerOffer.upgradeBadge', 'Upgrade / Merge')}
              </Badge>
            )}
            {isAdminPreview && (
              <Badge
                variant="outline"
                className="border-violet-300 bg-violet-50 text-violet-800 dark:border-violet-800 dark:bg-violet-950/50 dark:text-violet-200"
              >
                {t('partnerOffer.adminPreviewBadge', 'Admin Preview')}
              </Badge>
            )}
            {isRecruiterPreview && (
              <Badge
                variant="outline"
                className="border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-200"
              >
                {t('partnerOffer.recruiterPreviewBadge', 'Recruiter Preview')}
              </Badge>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <LanguageSwitcher variant="full" align="end" />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => window.print()}
              className="gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              {t('partnerOffer.printPdf', 'Print / Save PDF')}
            </Button>
          </div>
        </div>

        {/* Upgrade / Merge Overview Card */}
        {isUpgradeMode && (
          <div className="print:hidden rounded-2xl border border-purple-300 bg-gradient-to-br from-purple-50 via-white to-emerald-50/70 dark:border-purple-800 dark:from-purple-950/40 dark:via-slate-900 dark:to-emerald-950/30 p-5 space-y-3 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-purple-900 dark:text-purple-100 font-extrabold text-base">
                <Layers className="w-5 h-5 text-purple-600 dark:text-purple-400" />
                <span>{t('partnerOffer.upgradeBannerTitle', 'Partner Upgrade & Capability Merge Request')}</span>
              </div>
              <Badge
                variant="outline"
                className="border-emerald-300 bg-emerald-100 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200 gap-1"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                {t('partnerOffer.kycPreVerifiedBadge', 'Identity Already Verified — No ID or Selfie Re-Upload Required')}
              </Badge>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {t(
                'partnerOffer.upgradeBannerDesc',
                'Add a new capability to your existing verified FAMO partnership without creating a duplicate account or re-uploading ID documents.'
              )}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
              <div className="rounded-xl border border-slate-200 bg-white/80 dark:border-slate-800 dark:bg-slate-950/60 p-3 space-y-1">
                <div className="font-bold text-slate-500 dark:text-slate-400">
                  {t('partnerOffer.currentEntitiesLabel', 'Current Active Partnership(s)')}
                </div>
                {existingEntities?.agency && (
                  <div className="font-bold text-slate-900 dark:text-slate-100">
                    {existingEntities.agency.name}{' '}
                    <span className="font-mono text-[11px] text-slate-500">
                      (#{existingEntities.agency.agency_code}) · {existingEntities.agency.agency_type}
                    </span>
                  </div>
                )}
                {existingEntities?.recharge_agent && (
                  <div className="font-bold text-emerald-800 dark:text-emerald-300">
                    {existingEntities.recharge_agent.name} · recharge_agent
                  </div>
                )}
              </div>
              <div className="rounded-xl border border-purple-200 bg-purple-50/70 dark:border-purple-800 dark:bg-purple-950/40 p-3 space-y-1">
                <div className="font-bold text-purple-700 dark:text-purple-300">
                  {t('partnerOffer.requestedUpgradeLabel', 'Requested Addition / Upgrade')}
                </div>
                <div className="font-extrabold text-purple-950 dark:text-purple-100">
                  + {t(`partnerOffer.type_${offer.partner_type}`, spec.label)}
                </div>
                {hasExistingAgency && ['creator_management', 'ad_agency'].includes(offer.partner_type) && (
                  <div className="text-[11px] text-purple-700 dark:text-purple-300 font-medium">
                    → {t('partnerOffer.type_hybrid', 'Full-Service Agency (Creators + Ads)')}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Source Regional Division Banner */}
        {sourceDivision?.name && (
          <div className="print:hidden rounded-xl border border-indigo-200 bg-indigo-50/80 dark:border-indigo-800 dark:bg-indigo-950/40 px-4 py-3 flex items-start gap-2.5 text-sm">
            <Globe className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
            <p className="text-indigo-900 dark:text-indigo-200 leading-relaxed">
              {t('partnerOffer.invitedByDivision', {
                name: sourceDivision.name,
                code: sourceDivision.region_code,
                defaultValue: `Invited by Regional Division "${sourceDivision.name}" (${sourceDivision.region_code}) — upon HQ Admin approval your partnership will automatically link to this division.`,
              })}
            </p>
          </div>
        )}

        {/* Recruiter Preview Notice */}
        {isRecruiterPreview && (
          <div className="print:hidden rounded-xl border border-sky-200 bg-sky-50/80 dark:border-sky-800 dark:bg-sky-950/40 px-4 py-3 flex items-start gap-2.5 text-sm">
            <AlertCircle className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
            <p className="text-sky-900 dark:text-sky-200 leading-relaxed">
              {t(
                'partnerOffer.recruiterPreviewNotice',
                'Share this link with your prospective partner so they can complete and submit the application from their own FAMO account.'
              )}
            </p>
          </div>
        )}

        {/* Status Callout Banner */}
        {offer.status === 'submitted' && (
          <div className="print:hidden rounded-xl border border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40 p-4 flex items-start gap-3">
            <Clock className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1 text-sm">
              <p className="font-bold text-amber-900 dark:text-amber-200">
                {t('partnerOffer.submittedTitle', 'Application received and under review')}
              </p>
              <p className="text-amber-800 dark:text-amber-300">
                {t(
                  'partnerOffer.submittedDesc',
                  'You will receive a notification and message as soon as your documents are verified and your account is activated.'
                )}
              </p>
            </div>
          </div>
        )}

        {verifyingDeposit && (
          <div className="print:hidden rounded-xl border border-indigo-200 bg-indigo-50 dark:border-indigo-800 dark:bg-indigo-950/50 p-4 flex items-center gap-3 text-sm font-semibold text-indigo-900 dark:text-indigo-200">
            <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
            <span>
              {t(
                'partnerOffer.depositVerifyingPayment',
                'Verifying your security deposit payment and activating your partnership...'
              )}
            </span>
          </div>
        )}

        {/* Preliminary Approval & Security Deposit Payment Card */}
        {offer.status === 'awaiting_deposit' && securityDeposit && !isRecruiterPreview && (
          <div className="print:hidden rounded-2xl border-2 border-violet-300 bg-gradient-to-br from-violet-50 via-white to-emerald-50/60 dark:border-violet-700 dark:from-violet-950/45 dark:via-slate-900 dark:to-emerald-950/25 p-5 sm:p-6 space-y-5 shadow-md">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-violet-950 dark:text-violet-100 font-extrabold text-base sm:text-lg">
                  <Landmark className="w-5 h-5 text-violet-600 dark:text-violet-400 shrink-0" />
                  <span>
                    {t(
                      'partnerOffer.depositBannerTitle',
                      'Preliminary Approval — Refundable Security Deposit Required'
                    )}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {t(
                    'partnerOffer.depositBannerDesc',
                    'Congratulations! HQ Administration has reviewed and APPROVED your application. Complete the refundable security deposit below to activate your partnership automatically.'
                  )}
                </p>
              </div>
              <Badge variant="outline" className="border-violet-400 bg-white dark:bg-slate-950 font-mono text-xs" dir="ltr">
                {t('partnerOffer.depositRefLabel', 'Ref')}: {securityDeposit.reference_code}
              </Badge>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 dark:border-emerald-800 dark:bg-emerald-950/35 px-3.5 py-2.5 flex items-start gap-2 text-xs text-emerald-900 dark:text-emerald-200">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                {t(
                  'partnerOffer.depositGuaranteeNote',
                  'This net security deposit is recorded as a refundable liability reserve in a dedicated restricted bank account and cannot be spent by FAMO. It is refunded upon partnership closure without violations.'
                )}
              </span>
            </div>

            {securityDeposit.status === 'proof_submitted' ? (
              <div className="rounded-xl border border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40 p-4 flex items-start gap-3">
                <Clock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-1 text-sm">
                  <p className="font-bold text-amber-900 dark:text-amber-200">
                    {t('partnerOffer.depositProofSubmittedTitle', 'Bank transfer receipt received')}
                  </p>
                  <p className="text-xs text-amber-800 dark:text-amber-300">
                    {t(
                      'partnerOffer.depositProofSubmittedDesc',
                      'HQ Administration is verifying your bank receipt. Your partnership will activate as soon as payment is confirmed.'
                    )}
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                    {t('partnerOffer.depositSelectMethodTitle', 'Choose Payment Method')}
                  </Label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {[
                      {
                        id: 'stripe_card',
                        show: stripeEnabled,
                        label: t('partnerOffer.depositMethodStripeCard', 'Card / Apple Pay / Google Pay (Stripe)'),
                      },
                      {
                        id: 'stripe_vipps_nok',
                        show: stripeVippsEnabled,
                        label: t('partnerOffer.depositMethodStripeVipps', 'Vipps / Card in NOK (Stripe)'),
                      },
                      {
                        id: 'paypal',
                        show: paypalEnabled,
                        label: t('partnerOffer.depositMethodPayPal', 'PayPal'),
                      },
                      {
                        id: 'vipps',
                        show: vippsEnabled,
                        label: t('partnerOffer.depositMethodVipps', 'Vipps Direct (Norway)'),
                      },
                      {
                        id: 'bank_transfer',
                        show: true,
                        label: t('partnerOffer.depositMethodBank', 'Bank Transfer (IBAN / SWIFT — 0% Gateway Fee)'),
                      },
                    ]
                      .filter((m) => m.show)
                      .map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setDepositMethod(m.id)}
                          className={`rounded-xl border px-3 py-2.5 text-start text-xs font-bold transition flex items-center gap-2 ${
                            depositMethod === m.id
                              ? 'border-violet-600 bg-violet-600 text-white shadow-sm'
                              : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200'
                          }`}
                        >
                          {m.id === 'bank_transfer' ? (
                            <Landmark className="w-4 h-4 shrink-0" />
                          ) : (
                            <CreditCard className="w-4 h-4 shrink-0" />
                          )}
                          <span className="truncate">{m.label}</span>
                        </button>
                      ))}
                  </div>

                  {loadingGateways ? (
                    <div className="rounded-xl border border-slate-200 bg-white/80 dark:border-slate-800 dark:bg-slate-950/60 px-3.5 py-2.5 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                      <Loader2 className="w-4 h-4 animate-spin text-violet-600 shrink-0" />
                      <span>
                        {t(
                          'partnerOffer.depositLoadingGateways',
                          'Checking active payment gateways...'
                        )}
                      </span>
                    </div>
                  ) : (
                    !anyOnlineGatewayEnabled && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50/75 dark:border-amber-800/70 dark:bg-amber-950/35 p-3.5 space-y-3 text-xs">
                        <div className="flex items-start gap-2 text-amber-900 dark:text-amber-200">
                          <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                          <p className="font-medium leading-relaxed">
                            {t(
                              'partnerOffer.depositNoGatewayAvailable',
                              'No online payment gateways are currently active. Please use Bank Transfer or contact HQ Administration.'
                            )}
                          </p>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          {[
                            {
                              id: 'stripe_preview',
                              label: t(
                                'partnerOffer.depositMethodStripeCard',
                                'Card / Apple Pay / Google Pay (Stripe)'
                              ),
                            },
                            {
                              id: 'paypal_preview',
                              label: t('partnerOffer.depositMethodPayPal', 'PayPal'),
                            },
                            {
                              id: 'vipps_preview',
                              label: t('partnerOffer.depositMethodVipps', 'Vipps Direct (Norway)'),
                            },
                          ].map((gw) => (
                            <div
                              key={gw.id}
                              aria-disabled="true"
                              className="rounded-xl border border-dashed border-slate-300 bg-white/70 dark:border-slate-700 dark:bg-slate-900/60 px-3 py-2 flex flex-col gap-1 opacity-60 cursor-not-allowed"
                            >
                              <div className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
                                <CreditCard className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">{gw.label}</span>
                              </div>
                              <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                                {t('partnerOffer.depositGatewayDisabledTag', 'Disabled in Admin')}
                              </span>
                            </div>
                          ))}
                        </div>
                        {isAdminUser && (
                          <div className="pt-0.5">
                            <Button
                              asChild
                              size="sm"
                              variant="outline"
                              className="border-amber-300 bg-white text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-amber-950/60 gap-1.5"
                            >
                              <Link to="/admin/plans">
                                <ExternalLink className="w-3.5 h-3.5" />
                                {t(
                                  'partnerOffer.depositManageGatewaysBtn',
                                  'Manage Payment Gateways in Admin'
                                )}
                              </Link>
                            </Button>
                          </div>
                        )}
                      </div>
                    )
                  )}
                </div>

                {/* Transparent Breakdown */}
                {depositBreakdown && (
                  <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950 p-4 space-y-2 text-xs sm:text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-600 dark:text-slate-400">
                        {t('partnerOffer.depositNetLabel', 'Net Refundable Deposit')}
                      </span>
                      <span className="font-bold text-slate-900 dark:text-slate-100" dir="ltr">
                        ${depositBreakdown.netUsd.toFixed(2)} USD
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-600 dark:text-slate-400">
                        {t(
                          'partnerOffer.depositFeeLabel',
                          'Gateway Processing Fee (so net arrives in full)'
                        )}
                      </span>
                      <span className="font-semibold text-amber-700 dark:text-amber-300" dir="ltr">
                        +${depositBreakdown.feeUsd.toFixed(2)} USD
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-sm sm:text-base font-black">
                      <span>{t('partnerOffer.depositTotalLabel', 'Total to Pay')}</span>
                      <span className="text-violet-700 dark:text-violet-300" dir="ltr">
                        ${depositBreakdown.grossUsd.toFixed(2)} USD
                      </span>
                    </div>
                    {securityDeposit.due_at && (
                      <div className="text-[11px] text-slate-500 pt-1">
                        {t('partnerOffer.depositDueLabel', 'Payment Deadline')}:{' '}
                        {new Date(securityDeposit.due_at).toLocaleDateString()}
                      </div>
                    )}
                  </div>
                )}

                {depositMethod === 'bank_transfer' ? (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/60 p-4 space-y-3 text-xs">
                    <div className="space-y-1">
                      <div className="font-bold text-slate-900 dark:text-slate-100">
                        {bankInstructions.account_name || 'FAMO DIGITAL TALENT / AFIFI'}
                      </div>
                      {bankInstructions.bank_name && <div>{bankInstructions.bank_name}</div>}
                      {bankInstructions.iban && (
                        <div className="font-mono" dir="ltr">
                          IBAN: {bankInstructions.iban}
                        </div>
                      )}
                      {bankInstructions.bic_swift && (
                        <div className="font-mono" dir="ltr">
                          SWIFT/BIC: {bankInstructions.bic_swift}
                        </div>
                      )}
                      <p className="text-amber-800 dark:text-amber-300 font-medium pt-1">
                        {t(
                          'partnerOffer.depositFeeRuleOur',
                          'Sender covers wire fees (OUR) so the exact net deposit reaches FAMO.'
                        )}
                      </p>
                      {!bankInstructions.iban && bankInstructions.support_note && (
                        <p className="text-slate-500">{bankInstructions.support_note}</p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs">
                        {t(
                          'partnerOffer.depositBankRefLabel',
                          'Bank Transfer Reference / Sender Name'
                        )}
                      </Label>
                      <Input
                        value={bankRefInput}
                        onChange={(e) => setBankRefInput(e.target.value)}
                        placeholder={securityDeposit.reference_code}
                        className="bg-white dark:bg-slate-900"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-300 bg-white px-3 py-2 text-xs font-semibold text-indigo-700 cursor-pointer hover:bg-indigo-50 dark:border-indigo-700 dark:bg-slate-900 dark:text-indigo-200">
                        {uploadingBankProof ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Upload className="w-3.5 h-3.5" />
                        )}
                        {bankProofDoc
                          ? bankProofDoc.file_name
                          : t('partnerOffer.depositBankUploadBtn', 'Upload Bank Transfer Receipt')}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,application/pdf"
                          className="hidden"
                          onChange={handleUploadBankReceipt}
                          disabled={uploadingBankProof}
                        />
                      </label>

                      <Button
                        type="button"
                        disabled={!bankProofDoc || submittingBankProof}
                        onClick={handleSubmitBankReceipt}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
                      >
                        {submittingBankProof ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Send className="w-4 h-4" />
                        )}
                        {t('partnerOffer.depositBankSubmitBtn', 'Submit Bank Receipt for Verification')}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button
                    type="button"
                    disabled={payingDeposit}
                    onClick={handlePayDepositOnline}
                    className="w-full h-11 bg-violet-600 hover:bg-violet-700 text-white font-bold gap-2 text-sm shadow-sm"
                  >
                    {payingDeposit ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <CreditCard className="w-4 h-4" />
                    )}
                    {t('partnerOffer.depositPayNowBtn', 'Pay Deposit & Activate Automatically')} (
                    ${depositBreakdown?.grossUsd.toFixed(2)} USD)
                  </Button>
                )}
              </div>
            )}
          </div>
        )}

        {offer.status === 'approved' && (
          <div className="print:hidden rounded-xl border border-emerald-200 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/40 p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-1 text-sm">
                <p className="font-bold text-emerald-900 dark:text-emerald-200">
                  {t(
                    'partnerOffer.approvedTitle',
                    'Congratulations! Your FAMO partnership is approved & active'
                  )}
                </p>
                {offer.admin_note && (
                  <p className="text-emerald-800 dark:text-emerald-300">{offer.admin_note}</p>
                )}
              </div>
            </div>
            <div className="flex gap-2">
              {offer.partner_type === PARTNER_OFFER_TYPES.RECHARGE_AGENT && (
                <Button asChild size="sm" className="bg-emerald-600 hover:bg-emerald-700 text-white">
                  <Link to="/recharge-agent">
                    {t('partnerOffer.openRechargePanel', 'Open Recharge Panel')}
                  </Link>
                </Button>
              )}
              {offer.partner_type === PARTNER_OFFER_TYPES.REGIONAL_DIVISION && (
                <Button asChild size="sm" className="bg-sky-600 hover:bg-sky-700 text-white">
                  <Link to="/partner/division">
                    {t('partnerOffer.openDivisionPortal', 'Open Division Portal')}
                  </Link>
                </Button>
              )}
              {['creator_management', 'ad_agency', 'hybrid'].includes(offer.partner_type) && (
                <Button asChild size="sm" className="bg-indigo-600 hover:bg-indigo-700 text-white">
                  <Link to="/agency-earnings">
                    {t('partnerOffer.openAgencyDashboard', 'Open Agency Dashboard')}
                  </Link>
                </Button>
              )}
            </div>
          </div>
        )}

        {offer.status === 'rejected' && (
          <div className="print:hidden rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-800 dark:bg-rose-950/40 p-4 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <div className="space-y-1 text-sm">
              <p className="font-bold text-rose-900 dark:text-rose-200">
                {t('partnerOffer.rejectedTitle', 'Updates requested before approval')}
              </p>
              {offer.admin_note && (
                <p className="text-rose-800 dark:text-rose-300">{offer.admin_note}</p>
              )}
            </div>
          </div>
        )}

        {/* Official Policy Brochure (printable!) */}
        <PartnerPolicyDocument
          partnerType={offer.partner_type}
          locale={activeLang}
          liveConfig={liveConfig}
          payoutTiers={payoutTiers}
          customTerms={offer.custom_terms}
          offerTitle={offer.offer_title}
          recipientName={offer.recipient_name}
          expiresAt={offer.expires_at}
          offerMode={offer.offer_mode}
        />

        {/* Onboarding OR Upgrade/Merge Form */}
        <section className="print:hidden bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-5 sm:p-6 md:p-8 space-y-6">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              {isUpgradeMode
                ? t('partnerOffer.upgradeFormTitle', 'Operational Details for Added Capability')
                : t('partnerOffer.formTitle', 'Partner Application & Verification Form')}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              {canEditForm
                ? isUpgradeMode
                  ? t(
                      'partnerOffer.upgradeFormSubtitle',
                      'Please fill in the new details needed to activate this added capability on your existing partner account.'
                    )
                  : t(
                      'partnerOffer.formSubtitleEditable',
                      'Please complete the fields accurately, upload your ID, capture a live selfie holding your ID with the FAMO camera, and submit for admin review.'
                    )
                : t(
                    'partnerOffer.formSubtitleLocked',
                    'Editing is locked based on the current application status.'
                  )}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Read-only Verified FAMO Account #ID */}
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 dark:border-indigo-900/70 dark:bg-indigo-950/30 p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <Avatar className="w-11 h-11 border-2 border-indigo-300 dark:border-indigo-700 shrink-0">
                  <AvatarImage src={resolvedAccountAvatar} alt={resolvedAccountName} />
                  <AvatarFallback className="text-xs font-bold bg-indigo-600 text-white">
                    {(resolvedAccountName || 'U').slice(0, 1).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 flex items-center gap-1">
                    <UserCheck className="w-3.5 h-3.5" />
                    {t('partnerOffer.accountIdLabel', 'FAMO Account #ID (Verified)')}
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                      {resolvedAccountName || '—'}
                    </span>
                    <VerifiedCheckBadge
                      verified={Boolean(payload?.recipient_profile?.verified || user?.verified)}
                      size="sm"
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t(
                      'partnerOffer.accountIdHint',
                      'This application is bound directly to your signed-in FAMO account.'
                    )}
                  </p>
                </div>
              </div>
              <div
                dir="ltr"
                className="font-mono text-base font-extrabold text-indigo-800 dark:text-indigo-200 bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 rounded-lg px-3.5 py-1.5"
              >
                {resolvedAccountProfileId ? `#${resolvedAccountProfileId}` : '—'}
              </div>
            </div>

            {isUpgradeMode ? (
              /* UPGRADE / MERGE ENTITY-SPECIFIC FIELDS (NO KYC RE-UPLOAD) */
              <div className="space-y-4">
                {(needRechargeFields || !hasExistingAgency) && (
                  <div className="space-y-1.5">
                    <Label>
                      {needRechargeFields
                        ? t('partnerOffer.entityNameRecharge', 'Recharge Agent Brand Name *')
                        : t('partnerOffer.entityNameAgency', 'Proposed Agency / Family Name *')}
                    </Label>
                    <Input
                      value={form.entity_name}
                      onChange={(e) => setForm((p) => ({ ...p, entity_name: e.target.value }))}
                      disabled={!canEditForm || submitting}
                    />
                  </div>
                )}

                {needCreatorFields && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 rounded-xl border border-indigo-200 bg-indigo-50/40 dark:border-indigo-900/70 dark:bg-indigo-950/20 p-4">
                    <div className="space-y-1.5">
                      <Label>
                        {t(
                          'partnerOffer.expectedFirstMonthMembersLabel',
                          'Expected Members in First Month *'
                        )}
                      </Label>
                      <Input
                        type="number"
                        min={1}
                        inputMode="numeric"
                        value={form.expected_first_month_members}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, expected_first_month_members: e.target.value }))
                        }
                        placeholder={t('partnerOffer.expectedFirstMonthMembersPlaceholder', 'e.g., 25')}
                        disabled={!canEditForm || submitting}
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>
                        {t(
                          'partnerOffer.expectedActiveHostsLabel',
                          'Expected Active Hosts / Broadcasters'
                        )}
                      </Label>
                      <Input
                        type="number"
                        min={0}
                        inputMode="numeric"
                        value={form.expected_active_hosts}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, expected_active_hosts: e.target.value }))
                        }
                        placeholder={t('partnerOffer.expectedActiveHostsPlaceholder', 'e.g., 10')}
                        disabled={!canEditForm || submitting}
                      />
                    </div>
                    <div className="space-y-1.5 md:col-span-2">
                      <Label>{t('partnerOffer.specialtyLabel', 'Primary Focus / Specialty')}</Label>
                      <select
                        value={form.specialty_tag}
                        onChange={(e) => setForm((p) => ({ ...p, specialty_tag: e.target.value }))}
                        disabled={!canEditForm || submitting}
                        className="w-full h-10 rounded-md border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                      >
                        <option value="general">General</option>
                        <option value="live_broadcast">Live Broadcast</option>
                        <option value="voice_rooms">Voice Rooms</option>
                        <option value="creators_ads">Creators & Ads</option>
                      </select>
                    </div>
                  </div>
                )}

                {needAdFields && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 rounded-xl border border-amber-200 bg-amber-50/40 dark:border-amber-900/70 dark:bg-amber-950/20 p-4">
                    <div className="space-y-1.5 md:col-span-2">
                      <Label>
                        {t(
                          'partnerOffer.adPaymentMethodsLabel',
                          'Payment Methods for Sending & Receiving Ad Payments *'
                        )}
                      </Label>
                      <Input
                        value={form.ad_payment_methods}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, ad_payment_methods: e.target.value }))
                        }
                        placeholder={t(
                          'partnerOffer.adPaymentMethodsPlaceholder',
                          'e.g., Bank Transfer, PayPal, STC Pay, Local Wallets'
                        )}
                        disabled={!canEditForm || submitting}
                        required
                      />
                    </div>
                    <div className="space-y-1.5 md:col-span-2">
                      <Label>
                        {t(
                          'partnerOffer.adServicesOfferedLabel',
                          'Ad Services & Formats You Plan to Offer'
                        )}
                      </Label>
                      <Textarea
                        rows={2}
                        value={form.ad_services_offered}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, ad_services_offered: e.target.value }))
                        }
                        placeholder={t(
                          'partnerOffer.adServicesOfferedPlaceholder',
                          'e.g., Campaign Management, Video Ads, Celebrity Sponsorships, Design'
                        )}
                        disabled={!canEditForm || submitting}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>
                        {t('partnerOffer.expectedMonthlyCampaignsLabel', 'Expected Monthly Campaigns')}
                      </Label>
                      <Input
                        type="number"
                        min={0}
                        inputMode="numeric"
                        value={form.expected_monthly_campaigns}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, expected_monthly_campaigns: e.target.value }))
                        }
                        disabled={!canEditForm || submitting}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>{t('partnerOffer.portfolioLabel', 'Website / Social / Portfolio URL')}</Label>
                      <Input
                        dir="ltr"
                        value={form.portfolio_url}
                        onChange={(e) => setForm((p) => ({ ...p, portfolio_url: e.target.value }))}
                        placeholder="https://..."
                        disabled={!canEditForm || submitting}
                      />
                    </div>
                  </div>
                )}

                {needRechargeFields && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 rounded-xl border border-emerald-200 bg-emerald-50/40 dark:border-emerald-900/70 dark:bg-emerald-950/20 p-4">
                    <div>
                      <CountrySelect
                        label={t('partnerOffer.countryLabel', 'Country *')}
                        value={form.country_code}
                        onChange={handleCountryChange}
                        disabled={!canEditForm || submitting}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <Label>{t('partnerOffer.phoneLabel', 'Phone / WhatsApp *')}</Label>
                        {activeDialCode && (
                          <span
                            dir="ltr"
                            className="text-[11px] font-mono font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded px-1.5 py-0.5"
                          >
                            {activeDialCode}
                          </span>
                        )}
                      </div>
                      <Input
                        dir="ltr"
                        inputMode="tel"
                        value={form.phone}
                        onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                        placeholder={activeDialCode ? `${activeDialCode} 5X XXX XXXX` : '+XXX XXXXXXXXX'}
                        disabled={!canEditForm || submitting}
                        required
                      />
                    </div>
                    <div className="space-y-1.5 md:col-span-2">
                      <Label>
                        {t(
                          'partnerOffer.rechargePaymentMethodsLabel',
                          'Payment Methods for Sending & Receiving Coin Transfers *'
                        )}
                      </Label>
                      <Input
                        value={form.payment_methods_supported}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, payment_methods_supported: e.target.value }))
                        }
                        placeholder={t(
                          'partnerOffer.rechargePaymentMethodsPlaceholder',
                          'e.g., Bank Transfer, STC Pay, Vodafone Cash, Mada, Cash'
                        )}
                        disabled={!canEditForm || submitting}
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>
                        {t('partnerOffer.expectedMonthlyVolumeLabel', 'Expected Monthly Volume (USD)')}
                      </Label>
                      <Input
                        type="number"
                        min={0}
                        inputMode="numeric"
                        value={form.expected_monthly_volume_usd}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, expected_monthly_volume_usd: e.target.value }))
                        }
                        placeholder={t('partnerOffer.expectedMonthlyVolumePlaceholder', 'e.g., 5000')}
                        disabled={!canEditForm || submitting}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>{t('partnerOffer.workingHoursLabel', 'Availability / Working Hours')}</Label>
                      <Input
                        value={form.working_hours}
                        onChange={(e) => setForm((p) => ({ ...p, working_hours: e.target.value }))}
                        placeholder={t(
                          'partnerOffer.workingHoursPlaceholder',
                          'e.g., Daily 10:00 AM – 11:00 PM'
                        )}
                        disabled={!canEditForm || submitting}
                      />
                    </div>
                    <div className="space-y-1.5 md:col-span-2">
                      <Label>
                        {t('partnerOffer.payoutMethodLabel', 'Preferred Settlement / Payout Method')}
                      </Label>
                      <Input
                        value={form.payout_method}
                        onChange={(e) => setForm((p) => ({ ...p, payout_method: e.target.value }))}
                        placeholder={t(
                          'partnerOffer.payoutMethodPlaceholder',
                          'Bank Transfer / PayPal / etc.'
                        )}
                        disabled={!canEditForm || submitting}
                      />
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label>{t('partnerOffer.notesLabel', 'Additional Notes / Operating Plan')}</Label>
                  <Textarea
                    rows={3}
                    value={form.notes}
                    onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                    disabled={!canEditForm || submitting}
                  />
                </div>

                {/* Optional Supporting Documents ONLY (No ID/Selfie required) */}
                <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/40 dark:border-emerald-900/70 dark:bg-emerald-950/20 p-4">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-600" />
                      {t(
                        'partnerOffer.optionalSupportingDocsTitle',
                        'Optional Supporting Documents (No ID/Selfie Required)'
                      )}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {t(
                        'partnerOffer.optionalSupportingDocsHint',
                        'Your identity is already verified. Attach extra business files only if relevant (optional).'
                      )}
                    </p>
                  </div>
                  {canEditForm && (
                    <label
                      className={`inline-flex items-center gap-2 rounded-lg border border-dashed border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold cursor-pointer hover:border-emerald-500 transition ${
                        uploadingKey ? 'opacity-60 pointer-events-none' : ''
                      }`}
                    >
                      {uploadingKey === 'supporting' ? (
                        <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                      ) : (
                        <Upload className="w-4 h-4 text-emerald-600" />
                      )}
                      <span>{t('partnerOffer.clickToUpload', 'Click to upload')}</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,application/pdf"
                        className="hidden"
                        onChange={(e) => handleFileUpload('supporting', e)}
                      />
                    </label>
                  )}
                  {documents.length > 0 && (
                    <div className="space-y-2 pt-1">
                      {documents.map((doc, idx) => (
                        <div
                          key={`${doc.path}-${idx}`}
                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <FileText className="w-4 h-4 text-emerald-600 shrink-0" />
                            <span className="truncate font-medium">{doc.file_name || doc.doc_type}</span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <Button type="button" variant="ghost" size="sm" className="h-7 px-2" onClick={() => handlePreviewDoc(doc)}>
                              <ExternalLink className="w-3.5 h-3.5" />
                            </Button>
                            {canEditForm && (
                              <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-rose-600" onClick={() => handleRemoveDoc(idx)}>
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              /* BRAND-NEW PARTNER ONBOARDING (FULL KYC + LIVE FAMO CAMERA) */
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label>{t('partnerOffer.fullNameLabel', 'Full Legal Name (as on ID) *')}</Label>
                    <Input
                      value={form.full_name}
                      onChange={(e) => setForm((p) => ({ ...p, full_name: e.target.value }))}
                      disabled={!canEditForm || submitting}
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>
                      {offer.partner_type === PARTNER_OFFER_TYPES.REGIONAL_DIVISION
                        ? t('partnerOffer.entityNameDivision', 'Proposed Regional Division Name *')
                        : offer.partner_type === PARTNER_OFFER_TYPES.RECHARGE_AGENT
                          ? t('partnerOffer.entityNameRecharge', 'Recharge Agent Brand Name *')
                          : t('partnerOffer.entityNameAgency', 'Proposed Agency / Family Name *')}
                    </Label>
                    <Input
                      value={form.entity_name}
                      onChange={(e) => setForm((p) => ({ ...p, entity_name: e.target.value }))}
                      disabled={!canEditForm || submitting}
                      required
                    />
                  </div>
                  <div>
                    <CountrySelect
                      label={t('partnerOffer.countryLabel', 'Country *')}
                      value={form.country_code}
                      onChange={handleCountryChange}
                      disabled={!canEditForm || submitting}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>{t('partnerOffer.cityLabel', 'City')}</Label>
                    <Input
                      value={form.city}
                      onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))}
                      disabled={!canEditForm || submitting}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <Label>{t('partnerOffer.phoneLabel', 'Phone / WhatsApp *')}</Label>
                      {activeDialCode && (
                        <span
                          dir="ltr"
                          className="text-[11px] font-mono font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 rounded px-1.5 py-0.5"
                        >
                          {activeDialCode}
                        </span>
                      )}
                    </div>
                    <Input
                      dir="ltr"
                      inputMode="tel"
                      value={form.phone}
                      onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                      placeholder={activeDialCode ? `${activeDialCode} 5X XXX XXXX` : '+XXX XXXXXXXXX'}
                      disabled={!canEditForm || submitting}
                      required
                    />
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {t('partnerOffer.phoneDialAutoHint', 'Country code auto-fills when you select a country')}
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <Label>{t('partnerOffer.emailLabel', 'Contact Email')}</Label>
                    <Input
                      dir="ltr"
                      type="email"
                      value={form.email}
                      onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                      disabled={!canEditForm || submitting}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>{t('partnerOffer.portfolioLabel', 'Website / Social / Portfolio URL')}</Label>
                    <Input
                      dir="ltr"
                      value={form.portfolio_url}
                      onChange={(e) => setForm((p) => ({ ...p, portfolio_url: e.target.value }))}
                      placeholder="https://..."
                      disabled={!canEditForm || submitting}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>{t('partnerOffer.experienceLabel', 'Years of Experience')}</Label>
                    <Input
                      value={form.experience_years}
                      onChange={(e) => setForm((p) => ({ ...p, experience_years: e.target.value }))}
                      disabled={!canEditForm || submitting}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>{t('partnerOffer.networkSizeLabel', 'Estimated Team / Hosts / Client Network Size')}</Label>
                    <Input
                      value={form.network_size}
                      onChange={(e) => setForm((p) => ({ ...p, network_size: e.target.value }))}
                      disabled={!canEditForm || submitting}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>{t('partnerOffer.payoutMethodLabel', 'Preferred Settlement / Payout Method')}</Label>
                    <Input
                      value={form.payout_method}
                      onChange={(e) => setForm((p) => ({ ...p, payout_method: e.target.value }))}
                      placeholder={t('partnerOffer.payoutMethodPlaceholder', 'Bank Transfer / PayPal / etc.')}
                      disabled={!canEditForm || submitting}
                    />
                  </div>
                </div>

                {offer.partner_type === PARTNER_OFFER_TYPES.RECHARGE_AGENT && (
                  <div className="space-y-1.5">
                    <Label>{t('partnerOffer.paymentMethodsLabel', 'Local Payment Methods You Support')}</Label>
                    <Input
                      value={form.payment_methods_supported}
                      onChange={(e) => setForm((p) => ({ ...p, payment_methods_supported: e.target.value }))}
                      placeholder={t('partnerOffer.paymentMethodsPlaceholder', 'e.g., Bank Transfer, Local Wallets, Cash')}
                      disabled={!canEditForm || submitting}
                    />
                  </div>
                )}

                {offer.partner_type === PARTNER_OFFER_TYPES.REGIONAL_DIVISION && (
                  <div className="space-y-1.5">
                    <Label>{t('partnerOffer.regionCodeLabel', 'Target Region Code')}</Label>
                    <Input
                      dir="ltr"
                      value={form.region_code}
                      onChange={(e) => setForm((p) => ({ ...p, region_code: e.target.value }))}
                      placeholder="e.g. MENA, GCC, EU, NORDICS"
                      disabled={!canEditForm || submitting}
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label>{t('partnerOffer.notesLabel', 'Additional Notes / Operating Plan')}</Label>
                  <Textarea
                    rows={3}
                    value={form.notes}
                    onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                    disabled={!canEditForm || submitting}
                  />
                </div>

                {/* Verification Documents Section */}
                <div className="space-y-4 rounded-xl border border-slate-200 dark:border-slate-800 p-4 bg-slate-50/50 dark:bg-slate-950/40">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {t('partnerOffer.docsTitle', 'Verification Documents (JPG / PNG / WebP / PDF — max 10MB)')}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {t(
                        'partnerOffer.docsHint',
                        'Required: Front side of ID/Passport (upload) AND a live selfie holding your ID captured directly through the FAMO camera.'
                      )}
                    </p>
                  </div>

                  {canEditForm && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {uploadableSlots.map((slot) => (
                        <label
                          key={slot.key}
                          className={`flex items-center justify-between gap-2 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 cursor-pointer hover:border-indigo-400 transition ${
                            uploadingKey ? 'opacity-60 pointer-events-none' : ''
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                              {slot.label}
                              {slot.required ? ' *' : ''}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {t('partnerOffer.clickToUpload', 'Click to upload')}
                            </div>
                          </div>
                          {uploadingKey === slot.key ? (
                            <Loader2 className="w-4 h-4 animate-spin text-indigo-600 shrink-0" />
                          ) : (
                            <Upload className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                          )}
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,application/pdf"
                            className="hidden"
                            onChange={(e) => handleFileUpload(slot.key, e)}
                          />
                        </label>
                      ))}
                    </div>
                  )}

                  {/* Dedicated FAMO Live Camera Selfie Card (ZERO gallery upload allowed) */}
                  <div className="rounded-xl border border-indigo-200 dark:border-indigo-800/80 bg-white dark:bg-slate-900 p-4 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-0.5 min-w-0">
                        <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                          <Camera className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                          {t('partnerOffer.selfieCameraTitle', 'Live Selfie Holding ID (FAMO Camera Only) *')}
                        </h4>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                          {t(
                            'partnerOffer.selfieCameraHint',
                            'For identity protection, gallery uploads are disabled. Take a clear live photo holding your ID beside your face using the FAMO camera.'
                          )}
                        </p>
                      </div>
                      <Badge
                        variant="outline"
                        className="text-[10px] border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200 shrink-0"
                      >
                        <Lock className="w-3 h-3 me-1" />
                        {t('partnerOffer.galleryDisabledHint', 'Live camera capture required — gallery upload disabled')}
                      </Badge>
                    </div>

                    {cameraError && (
                      <div className="rounded-lg border border-rose-200 bg-rose-50 dark:border-rose-800 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-200">
                        {cameraError}
                      </div>
                    )}

                    {cameraActive && (
                      <div className="space-y-3">
                        <div className="relative rounded-xl overflow-hidden bg-black aspect-video max-w-md mx-auto border border-indigo-400/60">
                          <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover scale-x-[-1]" />
                          <div className="pointer-events-none absolute inset-0 flex items-center justify-center gap-4 p-4">
                            <div className="w-28 h-36 sm:w-32 sm:h-40 rounded-full border-2 border-dashed border-emerald-400/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.28)]" />
                            <div className="w-24 h-16 sm:w-28 sm:h-20 rounded-lg border-2 border-dashed border-sky-300/90" />
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center justify-center gap-2">
                          <Button type="button" onClick={captureSelfieFrame} disabled={uploadingSelfie} className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5">
                            <Camera className="w-4 h-4" />
                            {t('partnerOffer.capturePhoto', 'Capture Photo')}
                          </Button>
                          <Button type="button" variant="outline" onClick={stopCamera}>
                            {t('partnerOffer.cancelCamera', 'Cancel')}
                          </Button>
                        </div>
                      </div>
                    )}

                    {!cameraActive && uploadingSelfie && (
                      <div className="flex items-center justify-center gap-2 py-4 text-xs font-semibold text-indigo-600 dark:text-indigo-300">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        {t('partnerOffer.uploadingSelfie', 'Uploading live selfie...')}
                      </div>
                    )}

                    {!cameraActive && !uploadingSelfie && liveSelfieDoc && (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50/60 dark:border-emerald-800 dark:bg-emerald-950/30 p-3">
                        <div className="flex items-center gap-3 min-w-0">
                          {selfiePreviewUrl && (
                            <img src={selfiePreviewUrl} alt="Live selfie" className="w-16 h-12 rounded-lg object-cover border border-emerald-300 dark:border-emerald-700 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <Badge variant="outline" className="border-emerald-300 bg-emerald-100 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-200 text-[10px] gap-1">
                              <ShieldCheck className="w-3 h-3" />
                              {t('partnerOffer.cameraCapturedBadge', 'Captured via FAMO Live Camera')}
                            </Badge>
                            <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate mt-0.5">
                              {liveSelfieDoc.file_name}
                            </div>
                          </div>
                        </div>
                        {canEditForm && (
                          <Button type="button" size="sm" variant="outline" onClick={startLiveCamera} className="border-indigo-300 text-indigo-700 dark:border-indigo-700 dark:text-indigo-200 gap-1.5">
                            <RefreshCw className="w-3.5 h-3.5" />
                            {t('partnerOffer.retakePhoto', 'Retake with FAMO Camera')}
                          </Button>
                        )}
                      </div>
                    )}

                    {!cameraActive && !uploadingSelfie && !liveSelfieDoc && canEditForm && (
                      <Button type="button" onClick={startLiveCamera} className="w-full sm:w-auto bg-indigo-600 hover:bg-indigo-700 text-white gap-2">
                        <Camera className="w-4 h-4" />
                        {t('partnerOffer.openFamoCamera', 'Open FAMO Camera')}
                      </Button>
                    )}
                  </div>

                  {documents.length > 0 && (
                    <div className="space-y-2 pt-1">
                      {documents.map((doc, idx) => (
                        <div key={`${doc.path}-${idx}`} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <FileText className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                            <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                              {doc.file_name || doc.doc_type}
                            </span>
                            {String(doc.captured_via || '').toLowerCase() === 'famo_live_camera' && (
                              <Badge variant="outline" className="text-[10px] border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200 shrink-0">
                                <ShieldCheck className="w-3 h-3 me-1" />
                                FAMO Camera
                              </Badge>
                            )}
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <Button type="button" variant="ghost" size="sm" className="h-7 px-2" onClick={() => handlePreviewDoc(doc)}>
                              <ExternalLink className="w-3.5 h-3.5" />
                            </Button>
                            {canEditForm && (
                              <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-rose-600" onClick={() => handleRemoveDoc(idx)}>
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}

            {/* Terms Acceptance */}
            <label className="flex items-start gap-2.5 cursor-pointer select-none">
              <Checkbox
                checked={form.terms_accepted}
                onCheckedChange={(checked) => setForm((p) => ({ ...p, terms_accepted: Boolean(checked) }))}
                disabled={!canEditForm || submitting}
                className="mt-0.5"
              />
              <span className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                {t(
                  'partnerOffer.termsAccept',
                  'I confirm that I have read and accept all policies, terms, and commission rates above, and certify that all submitted information and documents are accurate.'
                )}
              </span>
            </label>

            {canEditForm && (
              <div className="flex justify-end pt-2">
                <Button
                  type="submit"
                  disabled={submitting || Boolean(uploadingKey) || uploadingSelfie}
                  className={
                    isUpgradeMode
                      ? 'bg-purple-600 hover:bg-purple-700 text-white gap-2 px-6'
                      : 'bg-indigo-600 hover:bg-indigo-700 text-white gap-2 px-6'
                  }
                >
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  {isUpgradeMode
                    ? offer.status === 'rejected'
                      ? t('partnerOffer.resubmitUpgradeBtn', 'Resubmit Upgrade / Merge Request')
                      : t('partnerOffer.submitUpgradeBtn', 'Submit Upgrade / Merge Request')
                    : offer.status === 'rejected'
                      ? t('partnerOffer.resubmitBtn', 'Resubmit Application')
                      : t('partnerOffer.submitBtn', 'Submit Application & Documents')}
                </Button>
              </div>
            )}
          </form>
        </section>
      </div>
    </div>
  );
}
