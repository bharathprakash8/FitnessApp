import { IonButton, IonContent, IonPage, IonSpinner, IonText } from '@ionic/react';
import { useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';

import { isImpersonating } from '../../lib/impersonation';
import { supabase } from '../../lib/supabase';
import { useT } from '../../i18n/i18n';
import { clearAfterLogin, setAfterLogin } from '../auth/afterLogin';
import { useAuth } from '../auth/useAuth';
import './aiApps.css';

type Details = { id: string; app: string; email: string };

/**
 * /oauth/consent?authorization_id=… – Supabase Auth sends people here when ChatGPT or Claude
 * asks to connect to FitCoach. Shows which app is asking and what it may do; Allow / Cancel
 * go back to the app through Supabase. One IonPage whose content changes (never swap pages).
 */
export function ConsentPage() {
  const t = useT();
  const { status, profile, signOut } = useAuth();
  const { search, pathname } = useLocation();
  const authId = new URLSearchParams(search).get('authorization_id');
  const [details, setDetails] = useState<Details | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const allowedRole = profile?.role === 'client' || profile?.role === 'trainer';
  const canAsk =
    status === 'ready' && !!profile && allowedRole && !!profile.onboarded_at && !isImpersonating();

  useEffect(() => {
    if (status === 'ready') clearAfterLogin();
  }, [status]);

  useEffect(() => {
    if (!canAsk || !authId) return;
    let live = true;
    void supabase.auth.oauth.getAuthorizationDetails(authId).then(({ data, error: err }) => {
      if (!live) return;
      if (err || !data) {
        setError(t('This request has expired. Go back to the chatbot and try connecting again.'));
      } else if ('authorization_id' in data) {
        setDetails({
          id: data.authorization_id,
          app: data.client.name || t('An AI app'),
          email: data.user.email,
        });
      } else {
        window.location.href = data.redirect_url; // already allowed before
      }
    });
    return () => {
      live = false;
    };
  }, [canAsk, authId, t]);

  if (status === 'signed_out') {
    // Ionic keeps this page alive after the move to /login and renders it again there:
    // remember only the consent address itself.
    if (pathname === '/oauth/consent') {
      setAfterLogin(pathname + search);
      return <Navigate to="/login" replace />;
    }
    return null;
  }

  async function decide(allow: boolean) {
    if (!details) return;
    setBusy(true);
    setError(null);
    const { error: err } = allow
      ? await supabase.auth.oauth.approveAuthorization(details.id)
      : await supabase.auth.oauth.denyAuthorization(details.id);
    // On success the browser is already on its way back to the chatbot.
    if (err) {
      setBusy(false);
      setError(t('Something went wrong. Go back to the chatbot and try connecting again.'));
    }
  }

  let body;
  if (status === 'loading' || (status === 'ready' && !profile)) {
    body = <IonSpinner name="dots" />;
  } else if (!authId) {
    body = <p>{t('This link is incomplete. Start connecting again from ChatGPT or Claude.')}</p>;
  } else if (status !== 'ready' || !profile) {
    body = <p>{t("Can't load your account. Please check your internet and try again.")}</p>;
  } else if (isImpersonating()) {
    body = <p>{t('You are logged in as someone else. Go back to admin first.')}</p>;
  } else if (!allowedRole) {
    body = <p>{t('Only people who track their own fitness in FitCoach can connect an AI app.')}</p>;
  } else if (!profile.onboarded_at) {
    body = (
      <>
        <p>{t('Finish setting up FitCoach first, then connect again.')}</p>
        <IonButton expand="block" routerLink="/onboarding">
          {t('Finish setting up')}
        </IonButton>
      </>
    );
  } else if (!details) {
    body = error ? null : <IonSpinner name="dots" />;
  } else {
    body = (
      <>
        <h1>{t('Allow {app} to use your FitCoach data?', { app: details.app })}</h1>
        <p>{t('Signed in as {email}', { email: details.email })}</p>
        <section className="ai-apps-card">
          <p>
            <strong>{t('It will be able to:')}</strong>
          </p>
          <ul>
            <li>
              {t('Read your profile, targets, food log, workouts, steps, sleep, water and weight')}
            </li>
            <li>{t('Add a meal or water to your log when you ask it to')}</li>
          </ul>
          <p>
            <strong>{t('It will not be able to:')}</strong>
          </p>
          <ul>
            <li>{t('See your photos, chats or other people’s data')}</li>
            <li>{t('Change or delete what you logged, or your trainer’s plan and targets')}</li>
          </ul>
        </section>
        <IonText color="medium">
          <p className="ai-apps-small">
            {t(
              'Your data will go to the company that runs this chatbot (for example OpenAI or Anthropic) and is handled under their rules. The chatbot is not your trainer: calories are estimates, and for health questions ask your trainer or a doctor. You can disconnect any time in FitCoach → Me → ChatGPT, Claude, Gemini.',
            )}
          </p>
        </IonText>
        <IonButton expand="block" onClick={() => void decide(true)} disabled={busy}>
          {busy ? <IonSpinner name="dots" /> : t('Allow')}
        </IonButton>
        <IonButton expand="block" fill="outline" onClick={() => void decide(false)} disabled={busy}>
          {t('Cancel')}
        </IonButton>
      </>
    );
  }

  return (
    <IonPage>
      <IonContent className="ion-padding">
        <div className="oauth-consent">
          <p className="ai-apps-small">FitCoach</p>
          {body}
          {error && (
            <IonText color="danger">
              <p>{error}</p>
            </IonText>
          )}
          {status === 'ready' && profile && !details && !busy && (
            <IonButton fill="clear" size="small" onClick={() => void signOut()}>
              {t('Log out')}
            </IonButton>
          )}
        </div>
      </IonContent>
    </IonPage>
  );
}
