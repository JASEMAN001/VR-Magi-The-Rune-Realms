import { createClient } from '@supabase/supabase-js';

// Replace these two values with your free Supabase Project URL & Anon Key
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || '';
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

export const supabase = (SUPABASE_URL && SUPABASE_ANON_KEY)
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;

export async function savePlayerProfile(profile) {
  localStorage.setItem('vrmagi_profile', JSON.stringify(profile));
  if (!supabase) return profile;

  const { data } = await supabase
    .from('magi_profiles')
    .upsert({
      username: profile.username,
      wand_hand: profile.wandHand,
      robe_color: profile.robeColor,
      hood_style: profile.hoodStyle,
      updated_at: new Date().toISOString()
    }, { onConflict: 'username' })
    .select()
    .single();

  return data || profile;
}

export function loadSavedProfile() {
  try {
    const raw = localStorage.getItem('vrmagi_profile');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
