// services/profilePhoto.ts — the customer's own picture, the way the old app finds it.
//
// The old app (ProfileDetailsActivity.getSessionData) has no photo upload in use: it reads the KYC
// selfie. The login stores `didit_session_info.session_id` (IsExistInSwitchRepository), and the profile
// screen calls `mobile_app_get_didit_verification_status {inst_id, session_id}` and loads
// `resp_data.resp_info.resp_data.liveness.reference_image`. Same here, once per session id, in memory
// only (the URL is not written to disk). No session id, a failed call or no image → the default avatar.

import { useEffect, useState } from 'react';
import { useAppSelector } from '../store';
import { getDiditVerification } from './authService';
import { gatewayTarget } from './authBackend';

/** What the KYC session gives the app: the selfie and Didit's own verdict ("Approved", "In Review", …). */
interface Kyc {
  uri: string | null;
  status: string | null;
}
const cache = new Map<string, Kyc>();
const inflight = new Map<string, Promise<Kyc>>();

function asUri(img: unknown): string | null {
  const s = typeof img === 'string' ? img.trim() : '';
  if (!s) return null;
  if (/^(https?:|data:|file:)/i.test(s)) return s;
  return /^[A-Za-z0-9+/=\s]+$/.test(s) ? `data:image/jpeg;base64,${s.replace(/\s/g, '')}` : null;
}

function load(sessionId: string): Promise<Kyc> {
  if (cache.has(sessionId)) return Promise.resolve(cache.get(sessionId)!);
  let p = inflight.get(sessionId);
  if (!p) {
    p = getDiditVerification(sessionId, gatewayTarget())
      .then(v => {
        const raw: any = v.raw || {};
        // the old Home's exact order (HomeLandingActivity1 "currentSelfie"): the face-match selfie, then the
        // liveness selfie, then the ID portrait — then anything else Didit returns
        const uri =
          asUri(raw?.face_match?.target_image) ||
          asUri(raw?.liveness?.reference_image) ||
          asUri(raw?.id_verification?.portrait_image) ||
          asUri(raw?.face_match?.source_image) ||
          asUri(v.portraitImage);
        const status = v.status && v.status !== 'Unknown' ? String(v.status) : null;
        return { uri, status };
      })
      .then(
        k => {
          cache.set(sessionId, k);
          inflight.delete(sessionId);
          return k;
        },
        () => {
          // a failed call (token renewing, network) is not cached — the next screen tries again
          inflight.delete(sessionId);
          return { uri: null, status: null };
        },
      );
    inflight.set(sessionId, p);
  }
  return p;
}

/** A real KYC session id ("NA" / "<nil>" mean none — Moe's prod account answers "NA"). */
function useSessionId(): string | undefined {
  const id = useAppSelector(s => (s.auth.profile as any)?.didit_session_info?.session_id as string | undefined);
  return id && id !== 'NA' && !/nil/i.test(id) ? id : undefined;
}

function useKyc(): Kyc {
  const sessionId = useSessionId();
  const [kyc, setKyc] = useState<Kyc>(() => (sessionId && cache.get(sessionId)) || { uri: null, status: null });
  useEffect(() => {
    if (!sessionId) {
      setKyc({ uri: null, status: null });
      return;
    }
    let live = true;
    load(sessionId).then(k => live && setKyc(k));
    return () => {
      live = false;
    };
  }, [sessionId]);
  return kyc;
}

/** The signed-in customer's KYC photo URI, or null while loading / when there is none. */
export function useProfilePhoto(): string | null {
  return useKyc().uri;
}

/**
 * Didit's verdict for the customer's KYC session (Samilgo sessions have no BaaS kyc_status). Falls back to
 * the status the login itself carries in `didit_session_info.status`; null when there is no session at all.
 */
export function useSamilgoKycStatus(): string | null {
  const fromLogin = useAppSelector(s => (s.auth.profile as any)?.didit_session_info?.status as string | undefined);
  const { status } = useKyc();
  const login = fromLogin && !/nil|^na$/i.test(fromLogin) ? fromLogin : null;
  return status || login;
}
