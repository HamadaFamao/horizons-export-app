import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { supabase } from "@/lib/supabaseClient";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Loader2 } from "lucide-react";
import AgencyChatSection from "@/components/AgencyChatSection";

export default function AgencyChatPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [authed, setAuthed] = useState(false);
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let mounted = true;

    const run = async () => {
      try {
        setLoading(true);
        setError("");
        setProfile(null);

        const { data: authRes, error: authErr } = await supabase.auth.getUser();
        if (authErr) throw authErr;

        const user = authRes?.user;
        if (!user?.id) {
          if (!mounted) return;
          setAuthed(false);
          return;
        }

        if (!mounted) return;
        setAuthed(true);

        const { data, error } = await supabase
          .from("v_user_profile_with_wallet")
          .select("id, profile_id, name, avatar_url, is_agent, referred_by, referral_code")
          .eq("id", user.id)
          .single();

        if (error) throw error;
        if (!mounted) return;

        setProfile(data);
      } catch (e) {
        console.error("[AgencyChatPage] error:", e);
        if (mounted) setError(e?.message || t('s4.agency.chatPage.loadError'));
      } finally {
        if (mounted) setLoading(false);
      }
    };

    run();
    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div dir={i18n.dir()} className="min-h-screen bg-gray-50">
      <div className="max-w-4xl mx-auto px-4 pt-6 pb-24">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => navigate("/profile?space=family-hq")}
              aria-label={t('s4.agency.chatPage.backToHqAria')}
            >
              <ArrowLeft className="w-5 h-5 rtl:rotate-180" />
            </Button>
            <div>
              <h1 className="font-semibold text-lg text-gray-900">
                {t('s4.agency.chatPage.title')}
              </h1>
              <p className="text-xs text-gray-500">
                {t('s4.agency.chatPage.subtitle')}
              </p>
            </div>
          </div>

          <Button variant="outline" onClick={() => navigate("/profile?space=family-hq")}>
            {t('s4.agency.chatPage.hqButton')}
          </Button>
        </div>

        {loading ? (
          <div className="bg-white rounded-2xl shadow-lg p-6">
            <div className="flex items-center gap-2 text-gray-600">
              <Loader2 className="h-4 w-4 animate-spin" />
              {t('s4.agency.chatPage.loading')}
            </div>
          </div>
        ) : error ? (
          <div className="bg-white rounded-2xl shadow-lg p-6">
            <div className="text-sm text-red-600 whitespace-pre-line">{error}</div>
          </div>
        ) : !authed ? (
          <div className="bg-white rounded-2xl shadow-lg p-6">
            <div className="text-sm text-gray-700 mb-3">
              {t('s4.agency.chatPage.loginRequired')}
            </div>
            <Button onClick={() => navigate("/auth")}>
              {t('s4.agency.chatPage.goToLogin')}
            </Button>
          </div>
        ) : (
          <SafeRender>
            <AgencyChatSection embedded={false} profile={profile} />
          </SafeRender>
        )}
      </div>
    </div>
  );
}

function SafeRender({ children }) {
  const { t } = useTranslation();
  try {
    return children;
  } catch (e) {
    console.error("[SafeRender] crash:", e);
    return (
      <div className="bg-white rounded-2xl shadow-lg p-6">
        <div className="text-sm text-red-600">
          {t('s4.agency.chatPage.uiErrorLine1')}
          <br />
          {t('s4.agency.chatPage.uiErrorLine2')}
        </div>
      </div>
    );
  }
}
