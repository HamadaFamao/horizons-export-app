import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/use-toast';
import { Loader2, Mail } from 'lucide-react';
import { Helmet } from 'react-helmet';

const LoginPage = () => {
  const { t, i18n } = useTranslation();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [oauthProvider, setOauthProvider] = useState(null);
  const { toast } = useToast();
  const dir = i18n.dir();

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });

      if (error) {
        throw error;
      }

      toast({
        title: t('s2.login.checkEmailTitle'),
        description: t('s2.login.checkEmailDesc'),
      });
    } catch (error) {
      toast({
        title: t('s2.login.errorTitle'),
        description: error?.message || t('s2.login.sendLinkFailed'),
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleOAuthLogin = async (provider) => {
    if (oauthProvider || loading) return;
    setOauthProvider(provider);
    try {
      const redirectTo = `${window.location.origin}/auth/callback`;
      const options = {
        redirectTo,
        ...(provider === 'facebook' ? { scopes: 'public_profile,email' } : {}),
      };

      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options,
      });
      if (error) throw error;
    } catch {
      toast({
        title: t('s2.login.errorTitle'),
        description:
          provider === 'facebook'
            ? t('s2.login.facebookInitFailed')
            : t('s2.login.googleInitFailed'),
        variant: 'destructive',
      });
      setOauthProvider(null);
    }
  };

  return (
    <>
      <Helmet>
        <title>{t('s2.login.pageTitle')}</title>
        <meta name="description" content={t('s2.login.pageDescription')} />
      </Helmet>

      <div
        dir={dir}
        className="min-h-screen flex items-center justify-center bg-gradient-to-br from-rose-50 via-pink-50 to-orange-50 p-4"
      >
        <div className="w-full max-w-md bg-white rounded-2xl shadow-xl p-8 border border-pink-100">
          <div className="text-center mb-8">
            <h1 className="text-3xl font-bold text-gray-900 mb-2">
              {t('s2.login.welcomeBack')}
            </h1>
            <p className="text-gray-500">{t('s2.login.signInSubtitle')}</p>
          </div>

          <form onSubmit={handleLogin} className="space-y-6">
            <div className="space-y-2">
              <Label htmlFor="email">{t('s2.login.emailLabel')}</Label>
              <Input
                id="email"
                type="email"
                dir="ltr"
                placeholder="name@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="h-12 text-left"
              />
            </div>

            <Button
              type="submit"
              className="w-full h-12 text-lg btn-gradient text-white"
              disabled={loading || Boolean(oauthProvider)}
            >
              {loading ? (
                <>
                  <Loader2 className="me-2 h-5 w-5 animate-spin" />
                  {t('s2.login.sendingLink')}
                </>
              ) : (
                <>
                  <Mail className="me-2 h-5 w-5" />
                  {t('s2.login.signInWithEmail')}
                </>
              )}
            </Button>
          </form>

          <div className="relative my-8">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t border-gray-200" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-white px-2 text-gray-500">
                {t('s2.login.orContinueWith')}
              </span>
            </div>
          </div>

          <div className="space-y-3">
            <Button
              variant="outline"
              type="button"
              disabled={loading || Boolean(oauthProvider)}
              className="w-full h-12 text-base border-gray-300 hover:bg-gray-50 flex items-center justify-center gap-2.5"
              onClick={() => handleOAuthLogin('google')}
            >
              {oauthProvider === 'google' ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    fill="#4285F4"
                  />
                  <path
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    fill="#34A853"
                  />
                  <path
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                    fill="#FBBC05"
                  />
                  <path
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                    fill="#EA4335"
                  />
                </svg>
              )}
              <span>{t('s2.auth.continueWithGoogle')}</span>
            </Button>

            <Button
              type="button"
              disabled={loading || Boolean(oauthProvider)}
              className="w-full h-12 text-base bg-[#1877F2] hover:bg-[#166FE5] text-white flex items-center justify-center gap-2.5"
              onClick={() => handleOAuthLogin('facebook')}
            >
              {oauthProvider === 'facebook' ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
                </svg>
              )}
              <span>{t('s2.auth.continueWithFacebook')}</span>
            </Button>
          </div>
        </div>
      </div>
    </>
  );
};

export default LoginPage;
