import { premiumIdEnabled } from '@/lib/premiumIdFeature';
import {
  resolvePremiumNumber,
  fetchPremiumIdentities,
  attachPremiumIdentities,
} from '@/lib/premiumIdIdentity';
import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import useSharedIdentities from '@/hooks/useSharedIdentities';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabaseClient';
import CountrySelect from '@/components/CountrySelect';
import UserCard from '@/components/UserCard';

const OPTION_VALUE_KEYS = {
  male: 's1.profile_edit.gender_male',
  female: 's1.profile_edit.gender_female',
  other: 's1.profile_edit.gender_other',
  single: 's1.search_page.opt_single',
  married: 's1.search_page.opt_married',
  divorced: 's1.search_page.opt_divorced',
  widowed: 's1.search_page.opt_widowed',
  friendship: 's1.search_page.opt_friendship',
  friends: 's1.search_page.opt_friendship',
  marriage: 's1.search_page.opt_marriage',
  relationship: 's1.search_page.opt_relationship',
  chat: 's1.search_page.opt_chat',
  networking: 's1.search_page.opt_networking',
};

export default function SearchPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [filters, setFilters] = useState({
    name: '',
    gender: '',
    living_in_code: '',
    ageMin: 18,
    ageMax: 65,
    marital_status: '',
    looking_for: '',
    has_photos: false,
    online_only: false,
  });

  const [genderOptions, setGenderOptions] = useState([]);
  const [maritalStatusOptions, setMaritalStatusOptions] = useState([]);
  const [lookingForOptions, setLookingForOptions] = useState([]);

  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState([]);
  const identityFor = useSharedIdentities(results);
  const [resultCount, setResultCount] = useState(0);

  useEffect(() => {
    const loadFilterOptions = async () => {
      try {
        const { data: profiles } = await supabase
          .from('v_user_profile_public')
          .select('gender, marital_status, lookingfor');

        if (profiles) {
          const genders = [...new Set(profiles.map((p) => p.gender).filter(Boolean))].sort();
          const maritalStatuses = [
            ...new Set(profiles.map((p) => p.marital_status).filter(Boolean)),
          ].sort();
          const lookingFor = [
            ...new Set(profiles.map((p) => p.lookingfor).filter(Boolean)),
          ].sort();

          setGenderOptions(genders);
          setMaritalStatusOptions(maritalStatuses);
          setLookingForOptions(lookingFor);
        }
      } catch (error) {
        console.error('Error loading filter options:', error);
      }
    };

    loadFilterOptions();
  }, []);

  const formatOptionLabel = (raw) => {
    const normalized = String(raw || '').trim().toLowerCase();
    if (OPTION_VALUE_KEYS[normalized]) return t(OPTION_VALUE_KEYS[normalized]);
    return String(raw).charAt(0).toUpperCase() + String(raw).slice(1);
  };

  const handleFilterChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFilters((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
  };

  const handleCountryChange = (code) => {
    setFilters((prev) => ({
      ...prev,
      living_in_code: code,
    }));
  };

  const handleSearch = async () => {
    try {
      setSearching(true);

      let query = supabase
        .from('v_user_profile_public')
        .select(
          'id,profile_id,name,gender,age,from,bio,interests,plan,verified,last_seen,avatar_url,occupation,lookingfor,living_in,country,marital_status,from_country_code,living_in_country_code,living_in_code,from_code,marital,is_active_at,vip_number,is_vip,vip_until,last_seen_at,level,xp,public_badge,room_badge',
          { count: 'exact' }
        );

      if (filters.name) {
        const text = filters.name.trim();
        if (premiumIdEnabled && /^\d+$/.test(text)) {
          const alias = await resolvePremiumNumber(supabase, text);
          query = query.eq('profile_id', alias?.profile_id ?? text);
        } else {
          query = query.ilike('name', `%${filters.name}%`);
        }
      }

      if (filters.gender) {
        query = query.eq('gender', filters.gender);
      }

      if (filters.living_in_code) {
        query = query.or(
          `living_in_code.eq.${filters.living_in_code},living_in.ilike.%${filters.living_in_code}%`
        );
      }

      if (filters.ageMin) {
        query = query.gte('age', filters.ageMin);
      }

      if (filters.ageMax) {
        query = query.lte('age', filters.ageMax);
      }

      if (filters.marital_status) {
        query = query.eq('marital_status', filters.marital_status);
      }

      if (filters.looking_for) {
        query = query.eq('lookingfor', filters.looking_for);
      }

      const { data, error } = await query.limit(50);

      if (error) {
        console.error('Search error:', error);
        setResults([]);
        setResultCount(0);
      } else {
        let filteredData = data || [];

        if (filters.has_photos) {
          filteredData = filteredData.filter(
            (user) => user.photos && Array.isArray(user.photos) && user.photos.length > 0
          );
        }

        if (filters.online_only) {
          const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
          filteredData = filteredData.filter(
            (user) => user.last_seen && new Date(user.last_seen) > new Date(fiveMinutesAgo)
          );
        }

        if (premiumIdEnabled) {
          const aliases = await fetchPremiumIdentities(
            supabase,
            filteredData.map((p) => p.id)
          );
          filteredData = attachPremiumIdentities(filteredData, aliases);
        }
        setResults(filteredData);
        setResultCount(filteredData.length);
      }

      setSearching(false);
    } catch (error) {
      console.error('Error searching:', error);
      setResults([]);
      setResultCount(0);
      setSearching(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-gray-50 to-white pb-24 md:pb-8">
      <div className="max-w-6xl mx-auto px-4 md:px-6 py-6">
        <h1 className="text-3xl font-bold text-gray-900 mb-8">{t('s1.search_page.title')}</h1>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          <div className="lg:col-span-1">
            <div className="bg-white rounded-2xl shadow-lg p-6 sticky top-20">
              <h2 className="text-lg font-bold text-gray-900 mb-6">
                {t('s1.search_page.filters_title')}
              </h2>

              <div className="space-y-6">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    {premiumIdEnabled
                      ? t('s1.search_page.name_or_premium_id')
                      : t('s1.search_page.name_label')}
                  </label>
                  <input
                    type="text"
                    name="name"
                    value={filters.name}
                    onChange={handleFilterChange}
                    placeholder={
                      premiumIdEnabled
                        ? t('s1.search_page.search_name_or_id_placeholder')
                        : t('s1.search_page.search_name_placeholder')
                    }
                    className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition text-sm"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    {t('s1.search_page.gender_label')}
                  </label>
                  <select
                    name="gender"
                    value={filters.gender}
                    onChange={handleFilterChange}
                    className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition appearance-none bg-white text-sm"
                  >
                    <option value="">{t('s1.search_page.any_gender')}</option>
                    {genderOptions.map((gender) => (
                      <option key={gender} value={gender}>
                        {formatOptionLabel(gender)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    {t('s1.search_page.living_in')}
                  </label>
                  <CountrySelect
                    value={filters.living_in_code}
                    onChange={handleCountryChange}
                    placeholder={t('s1.search_page.all_countries')}
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    {t('s1.search_page.age_range')}
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      name="ageMin"
                      value={filters.ageMin}
                      onChange={handleFilterChange}
                      min="18"
                      max="120"
                      className="w-1/2 px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition text-sm"
                      placeholder={t('s1.search_page.min_placeholder')}
                    />
                    <input
                      type="number"
                      name="ageMax"
                      value={filters.ageMax}
                      onChange={handleFilterChange}
                      min="18"
                      max="120"
                      className="w-1/2 px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition text-sm"
                      placeholder={t('s1.search_page.max_placeholder')}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    {t('s1.search_page.marital_status')}
                  </label>
                  <select
                    name="marital_status"
                    value={filters.marital_status}
                    onChange={handleFilterChange}
                    className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition appearance-none bg-white text-sm"
                  >
                    <option value="">{t('s1.search_page.any_status')}</option>
                    {maritalStatusOptions.map((status) => (
                      <option key={status} value={status}>
                        {formatOptionLabel(status)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    {t('s1.search_page.looking_for')}
                  </label>
                  <select
                    name="looking_for"
                    value={filters.looking_for}
                    onChange={handleFilterChange}
                    className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition appearance-none bg-white text-sm"
                  >
                    <option value="">{t('s1.search_page.any_type')}</option>
                    {lookingForOptions.map((type) => (
                      <option key={type} value={type}>
                        {formatOptionLabel(type)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      name="has_photos"
                      checked={filters.has_photos}
                      onChange={handleFilterChange}
                      className="w-4 h-4 rounded border-gray-300 text-blue-500 focus:ring-blue-500"
                    />
                    <span className="text-sm font-medium text-gray-700">
                      {t('s1.search_page.only_with_photos')}
                    </span>
                  </label>
                </div>

                <div>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      name="online_only"
                      checked={filters.online_only}
                      onChange={handleFilterChange}
                      className="w-4 h-4 rounded border-gray-300 text-blue-500 focus:ring-blue-500"
                    />
                    <span className="text-sm font-medium text-gray-700">
                      {t('s1.search_page.online_now_only')}
                    </span>
                  </label>
                </div>

                <button
                  onClick={handleSearch}
                  disabled={searching}
                  className="w-full px-4 py-3 bg-blue-500 hover:bg-blue-600 disabled:bg-gray-400 text-white font-semibold rounded-lg transition"
                >
                  {searching ? t('s1.search_page.searching') : t('s1.search_page.search_btn')}
                </button>
              </div>
            </div>
          </div>

          <div className="lg:col-span-3">
            <div>
              <h2 className="text-lg font-bold text-gray-900 mb-4">
                {t('s1.search_page.results_heading', { total: resultCount })}
              </h2>

              {results.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {results.map((user) => (
                    <UserCard
                      key={user.id}
                      profile={{
                        ...identityFor(user),
                        premium_id: user.premium_id,
                        premium_expires_at: user.premium_expires_at,
                        premium_server_now: user.premium_server_now,
                      }}
                      onClick={() => navigate(`/user/${user.profile_id}`)}
                    />
                  ))}
                </div>
              ) : (
                <div className="text-center py-12 bg-white rounded-2xl">
                  <p className="text-gray-600">
                    {Object.values(filters).some(
                      (v) => v && v !== 18 && v !== 65 && v !== false
                    )
                      ? t('s1.search_page.no_results_filtered')
                      : t('s1.search_page.select_filters_prompt')}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
