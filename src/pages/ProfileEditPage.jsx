import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { updateUserProfile, fetchUserProfile, interestsToString } from '@/lib/profileUtils';
import CountrySelect from '@/components/CountrySelect';
import CountryDisplay from '@/components/CountryDisplay';
import Layout from '@/components/Layout';
import { Button } from '@/components/ui/button';
import { ArrowLeft, Check, AlertCircle, Loader2 } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';

export default function ProfileEditPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [errorState, setErrorState] = useState(null);

  const [formData, setFormData] = useState({
    name: '',
    age: '',
    gender: '',
    living_in_code: '',
    from_code: '',
    occupation: '',
    marital_status: '',
    lookingfor: '',
    bio: '',
    interests: '',
  });

  useEffect(() => {
    const loadData = async () => {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (!user) {
          navigate('/auth');
          return;
        }

        setCurrentUser(user);

        const profileData = await fetchUserProfile(user.id);

        if (profileData) {
          let livingInCode = profileData.living_in_code || profileData.country || '';
          let fromCode = profileData.from_code || profileData.from_country || '';

          if (livingInCode && livingInCode.includes('flagcdn')) {
            const match = livingInCode.match(/\/([a-z]{2})\.png/i);
            if (match) livingInCode = match[1].toUpperCase();
          }
          if (fromCode && fromCode.includes('flagcdn')) {
            const match = fromCode.match(/\/([a-z]{2})\.png/i);
            if (match) fromCode = match[1].toUpperCase();
          }

          setFormData({
            name: profileData.name || '',
            age: profileData.age || '',
            gender: profileData.gender || '',
            living_in_code: livingInCode,
            from_code: fromCode,
            occupation: profileData.occupation || '',
            marital_status: profileData.marital_status || '',
            lookingfor: profileData.lookingfor || '',
            bio: profileData.bio || '',
            interests: interestsToString(profileData.interests),
          });
        }

        setLoading(false);
      } catch (error) {
        console.error('Error loading data:', error);
        setErrorState({ key: 's1.profile_edit.load_error' });
        setLoading(false);
      }
    };

    loadData();
  }, [navigate]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleSelectChange = (name, value) => {
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setSavedSuccess(false);
    setErrorState(null);

    try {
      if (!formData.name?.trim()) {
        setErrorState({ key: 's1.profile_edit.name_required' });
        setSaving(false);
        return;
      }

      if (!currentUser?.id) {
        setErrorState({ key: 's1.profile_edit.not_authenticated' });
        setSaving(false);
        return;
      }

      const updates = {
        ...formData,
        country: formData.living_in_code,
        living_in: formData.living_in_code,
      };

      const { error: updateError } = await updateUserProfile(currentUser.id, updates);

      if (updateError) throw new Error(updateError);

      setSavedSuccess(true);
      toast({
        title: t('s1.common.success'),
        description: t('s1.profile_edit.update_success'),
        className: 'bg-green-50 border-green-200',
      });

      const updatedProfile = await fetchUserProfile(currentUser.id);
      if (updatedProfile) {
        setFormData((prev) => ({
          ...prev,
          interests: interestsToString(updatedProfile.interests),
        }));
      }

      setTimeout(() => {
        navigate('/profile');
      }, 1500);
    } catch (error) {
      console.error('Save failed:', error);
      setErrorState(
        error?.message ? { raw: error.message } : { key: 's1.profile_edit.update_failed' }
      );
      toast({
        title: t('s1.common.error'),
        description: error?.message || t('s1.profile_edit.update_failed'),
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <Layout>
        <div className="flex items-center justify-center min-h-[calc(100vh-theme(spacing.24))]">
          <div className="text-center">
            <Loader2 className="h-12 w-12 animate-spin text-blue-500 mx-auto mb-4" />
            <p className="text-gray-600">{t('s1.profile_edit.loading_profile')}</p>
          </div>
        </div>
      </Layout>
    );
  }

  const errorMessage = errorState?.key ? t(errorState.key) : errorState?.raw || '';

  return (
    <Layout>
      <div className="min-h-screen bg-gradient-to-b from-gray-50 to-white pb-8 md:pb-0">
        <div className="max-w-2xl mx-auto px-4 md:px-6 py-6">
          <div className="flex items-center gap-4 mb-8">
            <button
              onClick={() => navigate('/profile')}
              aria-label={t('s1.collection.back_aria')}
              className="p-2 hover:bg-gray-100 rounded-full transition"
            >
              <ArrowLeft size={24} className="text-gray-700" />
            </button>
            <h1 className="text-3xl font-bold text-gray-900">{t('s1.profile_edit.title')}</h1>
          </div>

          {savedSuccess && (
            <div className="bg-green-50 border border-green-200 text-green-800 px-4 py-3 rounded-xl mb-6 flex items-center gap-2">
              <Check size={20} /> {t('s1.profile_edit.update_success')}
            </div>
          )}
          {errorMessage && (
            <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-xl mb-6 flex items-center gap-2">
              <AlertCircle size={20} /> {errorMessage}
            </div>
          )}

          <form onSubmit={handleSave} className="space-y-6">
            <div className="bg-white rounded-2xl shadow-lg p-6">
              <label className="block text-sm font-semibold text-gray-700 mb-3">
                {t('s1.profile_edit.name_label')}
              </label>
              <input
                type="text"
                name="name"
                value={formData.name}
                onChange={handleChange}
                className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition"
                required
              />
            </div>

            <div className="bg-white rounded-2xl shadow-lg p-6">
              <label className="block text-sm font-semibold text-gray-700 mb-3">
                {t('s1.profile_edit.living_in')}
              </label>
              <CountrySelect
                value={formData.living_in_code}
                onChange={(value) => handleSelectChange('living_in_code', value)}
                placeholder={t('s1.country.select_placeholder')}
              />
              {formData.living_in_code && (
                <div className="mt-3 pt-3 border-t border-gray-50">
                  <CountryDisplay
                    code={formData.living_in_code}
                    prefix={t('s1.profile_edit.preview_prefix')}
                  />
                </div>
              )}
            </div>

            <div className="bg-white rounded-2xl shadow-lg p-6">
              <label className="block text-sm font-semibold text-gray-700 mb-3">
                {t('s1.profile_edit.from_label')}
              </label>
              <CountrySelect
                value={formData.from_code}
                onChange={(value) => handleSelectChange('from_code', value)}
                placeholder={t('s1.country.select_placeholder')}
              />
              {formData.from_code && (
                <div className="mt-3 pt-3 border-t border-gray-50">
                  <CountryDisplay
                    code={formData.from_code}
                    prefix={t('s1.profile_edit.preview_prefix')}
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-white rounded-2xl shadow-lg p-6">
                <label className="block text-sm font-semibold text-gray-700 mb-3">
                  {t('s1.profile_edit.age_label')}
                </label>
                <input
                  type="number"
                  name="age"
                  value={formData.age}
                  onChange={handleChange}
                  min="18"
                  max="120"
                  className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition"
                />
              </div>
              <div className="bg-white rounded-2xl shadow-lg p-6">
                <label className="block text-sm font-semibold text-gray-700 mb-3">
                  {t('s1.profile_edit.gender_label')}
                </label>
                <select
                  name="gender"
                  value={formData.gender}
                  onChange={(e) => handleSelectChange('gender', e.target.value)}
                  className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition bg-white"
                >
                  <option value="">{t('s1.profile_edit.select_placeholder')}</option>
                  <option value="male">{t('s1.profile_edit.gender_male')}</option>
                  <option value="female">{t('s1.profile_edit.gender_female')}</option>
                  <option value="other">{t('s1.profile_edit.gender_other')}</option>
                </select>
              </div>
            </div>

            <div className="bg-white rounded-2xl shadow-lg p-6">
              <label className="block text-sm font-semibold text-gray-700 mb-3">
                {t('s1.profile_edit.bio_label')}
              </label>
              <textarea
                name="bio"
                value={formData.bio}
                onChange={handleChange}
                rows="4"
                className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition resize-none"
                placeholder={t('s1.profile_edit.bio_placeholder')}
              />
            </div>

            <div className="bg-white rounded-2xl shadow-lg p-6">
              <label className="block text-sm font-semibold text-gray-700 mb-3">
                {t('s1.profile_edit.interests_label')}
              </label>
              <input
                type="text"
                name="interests"
                value={formData.interests}
                onChange={handleChange}
                className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition"
                placeholder={t('s1.profile_edit.interests_placeholder')}
              />
              <p className="text-xs text-gray-500 mt-1">{t('s1.profile_edit.interests_hint')}</p>
            </div>

            <div className="flex gap-4 pt-4">
              <Button
                type="button"
                onClick={() => navigate('/profile')}
                variant="outline"
                className="flex-1 h-12 rounded-xl"
              >
                {t('s1.common.cancel')}
              </Button>
              <Button
                type="submit"
                disabled={saving}
                className="flex-1 h-12 bg-blue-500 hover:bg-blue-600 text-white rounded-xl"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  t('s1.profile_edit.save_changes')
                )}
              </Button>
            </div>
          </form>
        </div>
      </div>
    </Layout>
  );
}
