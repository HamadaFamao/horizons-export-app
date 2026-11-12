import React, { useState } from 'react';
import { Helmet } from 'react-helmet';
import { motion } from 'framer-motion';
import { ArrowLeft, Bell, Lock, Globe, UserX, Sun, Moon, Monitor } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useTranslation } from 'react-i18next';
import ProfilePrivacySettings from '@/components/profile/ProfilePrivacySettings';
import { useTheme } from '@/contexts/ThemeContext';

const SettingsPage = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { i18n } = useTranslation();
  const { preference, setTheme } = useTheme();

  const [settings, setSettings] = useState({
    profileVisibility: user?.privacy?.profileVisibility || 'public',
    photoVisibility: user?.privacy?.photoVisibility || 'public',
    messageVisibility: user?.privacy?.messageVisibility || 'matches',
    notifications: true,
    emailNotifications: true,
    matchNotifications: true
  });

  const handleLanguageChange = (lng) => {
    i18n.changeLanguage(lng);
    localStorage.setItem('language', lng);
    document.documentElement.lang = lng;
    document.documentElement.dir = lng === 'ar' ? 'rtl' : 'ltr';
  };

  const handleSave = () => {
    document.getElementById('profile-privacy-title')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <>
      <Helmet>
        <title>Settings - Famo</title>
        <meta name="description" content="Manage your Famo account settings, privacy preferences, and notifications." />
      </Helmet>

      <div className="settings-page">
        {/* Header */}
        <header className="settings-page__header backdrop-blur-md border-b sticky top-0 z-40">
          <div className="container mx-auto px-4 py-4">
            <div className="flex items-center justify-between">
              <Button variant="ghost" onClick={() => navigate(-1)}>
                <ArrowLeft className="w-5 h-5 mr-2" />
                Back
              </Button>
              <h1 className="text-2xl font-bold gradient-text">Settings</h1>
              <Button onClick={handleSave} className="btn-gradient text-white">
                Profile privacy
              </Button>
            </div>
          </div>
        </header>

        <div className="container mx-auto px-4 py-8 max-w-3xl">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-6"
          >
            <section className="settings-page__card p-6 rounded-2xl" aria-labelledby="appearance-title">
              <div className="flex items-center gap-3 mb-2">
                <Monitor className="w-6 h-6 settings-page__icon" />
                <h2 id="appearance-title" className="text-xl font-bold">Appearance</h2>
              </div>
              <p className="settings-page__muted text-sm mb-5">Choose the look that feels right for you.</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3" role="group" aria-label="Color theme">
                {[
                  { id: 'light', label: 'Light', detail: 'Bright and warm', Icon: Sun },
                  { id: 'dark', label: 'Dark', detail: 'Easy on the eyes', Icon: Moon },
                  { id: 'system', label: 'System', detail: 'Follow your device', Icon: Monitor },
                ].map(({ id, label, detail, Icon }) => (
                  <button key={id} type="button" aria-pressed={preference === id}
                    className="theme-choice rounded-xl p-4 text-left"
                    onClick={() => setTheme(id)}>
                    <Icon className="w-5 h-5 settings-page__icon mb-3" aria-hidden="true" />
                    <span className="block font-semibold">{label}</span>
                    <span className="settings-page__muted block text-xs mt-1">{detail}</span>
                  </button>
                ))}
              </div>
            </section>

            {/* Language selector is intentionally retained; the full language experience is a later phase. */}
            <div className="settings-page__card p-6 rounded-2xl">
              <div className="flex items-center gap-3 mb-4">
                <Globe className="w-6 h-6 settings-page__icon" />
                <h2 className="text-xl font-bold">Language</h2>
              </div>
              <div>
                <Label htmlFor="language">Select Language</Label>
                <select
                  id="language"
                  value={i18n.language}
                  onChange={(e) => handleLanguageChange(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-cyan-500 mt-2"
                >
                  <option value="en">🇬🇧 English</option>
                  <option value="ar">🇸🇦 العربية (Arabic)</option>
                </select>
              </div>
            </div>

            {/* Blocked Users Link - NEW */}
            <div className="settings-page__card p-6 rounded-2xl">
              <div className="flex items-center gap-3 mb-4">
                <UserX className="w-6 h-6 settings-page__icon" />
                <h2 className="text-xl font-bold">Blocked Users</h2>
              </div>
              <div className="flex items-center justify-between">
                <div className="settings-page__muted text-sm">Manage people you have blocked.</div>
                <Button variant="outline" onClick={() => navigate('/blocked')}>
                    Manage Block List
                </Button>
              </div>
            </div>

            <ProfilePrivacySettings />
            {/* Notification Settings */}
            <div className="settings-page__card p-6 rounded-2xl">
              <div className="flex items-center gap-3 mb-4">
                <Bell className="w-6 h-6 settings-page__icon" />
                <h2 className="text-xl font-bold">Notifications</h2>
              </div>
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-medium">Push Notifications</div>
                    <div className="settings-page__muted text-sm">Receive notifications on your device</div>
                  </div>
                  <Switch
                    checked={settings.notifications}
                    onCheckedChange={(checked) => setSettings({...settings, notifications: checked})}
                  />
                </div>

                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-medium">Email Notifications</div>
                    <div className="settings-page__muted text-sm">Receive updates via email</div>
                  </div>
                  <Switch
                    checked={settings.emailNotifications}
                    onCheckedChange={(checked) => setSettings({...settings, emailNotifications: checked})}
                  />
                </div>

                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-medium">Match Notifications</div>
                    <div className="settings-page__muted text-sm">Get notified when you have a new match</div>
                  </div>
                  <Switch
                    checked={settings.matchNotifications}
                    onCheckedChange={(checked) => setSettings({...settings, matchNotifications: checked})}
                  />
                </div>
              </div>
            </div>

            {/* Account Actions */}
            <div className="settings-page__card p-6 rounded-2xl">
              <div className="flex items-center gap-3 mb-4">
                <Lock className="w-6 h-6 settings-page__icon" />
                <h2 className="text-xl font-bold">Account</h2>
              </div>
              <div className="space-y-3">
                <Button variant="outline" className="w-full justify-start">
                  Change Password
                </Button>
                <Button variant="outline" className="w-full justify-start">
                  Verify Account
                </Button>
                <Button variant="outline" className="w-full justify-start text-red-600 hover:text-red-700">
                  Delete Account
                </Button>
              </div>
            </div>
          </motion.div>
        </div>
      </div>
    </>
  );
};

export default SettingsPage;
