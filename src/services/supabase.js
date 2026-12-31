/**
 * SMART CART — Supabase Client Configuration
 *
 * Uses the credentials from .env:
 *   VITE_SUPABASE_URL
 *   VITE_SUPABASE_PUBLISHABLE_KEY (also falls back to VITE_SUPABASE_ANON_KEY)
 */

import { createClient } from '@supabase/supabase-js';

export const ALLOWED_EMAIL_DOMAIN = '@mepcoeng.ac.in';
export const ADMIN_EMAIL_PLACEHOLDER = 'your_admin_email@mepcoeng.ac.in';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseKey =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  '';

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseKey &&
    !supabaseUrl.includes('your_project') &&
    !supabaseKey.includes('your_key')
);

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseKey)
  : null;
