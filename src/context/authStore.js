import { createContext, useContext } from 'react';
import { ALLOWED_EMAIL_DOMAIN } from '../services/supabase';

export const AuthContext = createContext(null);

const EMAIL_RE = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/;
const ROLL_RE = /^[A-Z0-9][A-Z0-9/-]{3,24}$/;

export function normalizeEmail(email) {
  return String(email ?? '').trim().toLowerCase();
}

export function normalizeRollNumber(rollNumber) {
  return String(rollNumber ?? '')
    .trim()
    .replace(/\s+/g, '')
    .toUpperCase();
}

export function isEligibleCollegeEmail(email) {
  const norm = normalizeEmail(email);
  return EMAIL_RE.test(norm) && norm.endsWith(ALLOWED_EMAIL_DOMAIN);
}

export function isValidRollNumber(rollNumber) {
  return ROLL_RE.test(normalizeRollNumber(rollNumber));
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an <AuthProvider>');
  }
  return ctx;
}
