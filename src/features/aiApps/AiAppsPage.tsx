import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonItem,
  IonLabel,
  IonList,
  IonPage,
  IonSegment,
  IonSegmentButton,
  IonSpinner,
  IonText,
  IonTextarea,
  IonTitle,
  IonToolbar,
  useIonAlert,
  useIonToast,
} from '@ionic/react';
import { useState } from 'react';

import { formatDate } from '../../lib/dates';
import { isImpersonating } from '../../lib/impersonation';
import { useT } from '../../i18n/i18n';
import {
  CONNECTOR_URL,
  copyWhenReady,
  fetchExportText,
  useConnectedApps,
  useDisconnectApp,
} from './api';
import './aiApps.css';

const CHATBOTS = [
  { name: 'ChatGPT', url: 'https://chatgpt.com/' },
  { name: 'Claude', url: 'https://claude.ai/new' },
  { name: 'Gemini', url: 'https://gemini.google.com/app' },
];

/** Me → Use with ChatGPT, Claude or Gemini: copy your data, or connect an AI app. */
export function AiAppsPage() {
  const t = useT();
  const [toast] = useIonToast();
  const [days, setDays] = useState<7 | 30>(7);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function copy() {
    setBusy(true);
    setError(null);
    const fetching = fetchExportText(days);
    try {
      setText(await copyWhenReady(fetching));
      void toast({
        message: t('Copied. Now paste it into ChatGPT, Claude or Gemini.'),
        duration: 2500,
        color: 'success',
      });
    } catch {
      // Copying was refused (some browsers): show the text so it can be copied by hand.
      try {
        setText(await fetching);
        setError(
          t("Couldn't copy by itself – press and hold the text below, then Select all and Copy."),
        );
      } catch (e) {
        setError(e instanceof Error ? e.message : t('Could not get your data. Please try again.'));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar color="primary">
          <IonButtons slot="start">
            <IonBackButton defaultHref="/me" />
          </IonButtons>
          <IonTitle>{t('ChatGPT, Claude, Gemini')}</IonTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent className="ion-padding">
        <div className="ai-apps">
          <IonText>
            <p className="ai-apps-lead">
              {t(
                'Ask your favourite AI chatbot about your food, workouts and progress, using your own FitCoach data.',
              )}
            </p>
          </IonText>

          <section className="ai-apps-card">
            <h2>{t('1. Copy your data (any chatbot)')}</h2>
            <p>
              {t(
                'Copies your targets, food, workouts, steps, water and weight as text. Paste it into a chat and ask your question, for example "How was my protein this week?"',
              )}
            </p>
            <IonSegment
              value={String(days)}
              onIonChange={(e) => setDays(e.detail.value === '30' ? 30 : 7)}
            >
              <IonSegmentButton value="7">
                <IonLabel>{t('Last 7 days')}</IonLabel>
              </IonSegmentButton>
              <IonSegmentButton value="30">
                <IonLabel>{t('Last 30 days')}</IonLabel>
              </IonSegmentButton>
            </IonSegment>
            <IonButton expand="block" onClick={() => void copy()} disabled={busy}>
              {busy ? <IonSpinner name="dots" /> : t('Copy my data')}
            </IonButton>
            {error && (
              <IonText color="danger">
                <p>{error}</p>
              </IonText>
            )}
            {text && (
              <IonTextarea
                className="ai-apps-text"
                value={text}
                readonly
                autoGrow={false}
                rows={8}
                aria-label={t('Your data')}
              />
            )}
            <p className="ai-apps-small">{t('Then open:')}</p>
            <div className="ai-apps-bots">
              {CHATBOTS.map((b) => (
                <IonButton key={b.name} fill="outline" size="small" href={b.url} target="_blank">
                  {b.name}
                </IonButton>
              ))}
            </div>
            <p className="ai-apps-small">
              {t(
                'Nothing is sent until you paste it. What you paste goes to that company (OpenAI, Anthropic or Google) under their own rules.',
              )}
            </p>
          </section>

          <ConnectCard />

          <section className="ai-apps-card">
            <h2>{t('Good to know')}</h2>
            <ul>
              <li>
                {t('Calories in FitCoach are estimates, so the chatbot works with estimates too.')}
              </li>
              <li>
                {t(
                  'Outside chatbots are not your trainer and may get things wrong. Your trainer’s targets and plan come first.',
                )}
              </li>
              <li>{t('For pain, symptoms or health conditions, ask your trainer or a doctor.')}</li>
            </ul>
          </section>
        </div>
      </IonContent>
    </IonPage>
  );
}

function ConnectCard() {
  const t = useT();
  const [toast] = useIonToast();
  const [confirm] = useIonAlert();
  const apps = useConnectedApps();
  const disconnect = useDisconnectApp();

  async function copyUrl() {
    try {
      await navigator.clipboard.writeText(CONNECTOR_URL);
      void toast({ message: t('Link copied'), duration: 1500, color: 'success' });
    } catch {
      void toast({ message: t('Press and hold the link to copy it'), duration: 2500 });
    }
  }

  return (
    <section className="ai-apps-card">
      <h2>{t('2. Connect ChatGPT or Claude')}</h2>
      <p>
        {t(
          'Once connected, the chatbot reads your FitCoach data by itself whenever you ask, and can add a meal or water for you when you tell it to.',
        )}
      </p>
      {apps.data === null ? (
        <IonText color="medium">
          <p>{t('Connecting is not switched on yet. Ask the admin.')}</p>
        </IonText>
      ) : (
        <>
          <p className="ai-apps-small">{t('Connector link:')}</p>
          <button type="button" className="ai-apps-url" onClick={() => void copyUrl()}>
            {CONNECTOR_URL}
          </button>
          <IonButton expand="block" fill="outline" onClick={() => void copyUrl()}>
            {t('Copy link')}
          </IonButton>
          <h3>Claude</h3>
          <ol>
            <li>{t('On a computer, open claude.ai → Settings → Connectors.')}</li>
            <li>{t('Tap "Add custom connector", name it FitCoach and paste the link.')}</li>
            <li>{t('Tap Connect, log in to FitCoach with your email code and tap Allow.')}</li>
          </ol>
          <h3>ChatGPT</h3>
          <ol>
            <li>{t('On a computer, open chatgpt.com → Settings → Apps & Connectors.')}</li>
            <li>
              {t(
                'Create a new connector (you may need to turn on Developer mode under Advanced), name it FitCoach and paste the link.',
              )}
            </li>
            <li>{t('Log in to FitCoach with your email code and tap Allow.')}</li>
          </ol>
          <p className="ai-apps-small">
            {t(
              'Some ChatGPT and Claude plans don’t allow custom connectors. Gemini doesn’t support them yet – use Copy your data instead.',
            )}
          </p>

          <h3>{t('Connected apps')}</h3>
          {apps.isLoading ? (
            <IonSpinner name="dots" />
          ) : !apps.data?.length ? (
            <IonText color="medium">
              <p>{t('None yet.')}</p>
            </IonText>
          ) : (
            <IonList inset={false}>
              {apps.data.map((a) => (
                <IonItem key={a.clientId} lines="full">
                  <IonLabel>
                    <h3>{a.name}</h3>
                    <p>{t('Connected on {date}', { date: formatDate(a.since) })}</p>
                  </IonLabel>
                  <IonButton
                    slot="end"
                    color="danger"
                    fill="clear"
                    disabled={disconnect.isPending || isImpersonating()}
                    onClick={() =>
                      void confirm({
                        header: t('Disconnect {name}?', { name: a.name }),
                        message: t(
                          'It will no longer be able to read or add to your FitCoach data.',
                        ),
                        buttons: [
                          { text: t('Cancel'), role: 'cancel' },
                          {
                            text: t('Disconnect'),
                            role: 'destructive',
                            handler: () => {
                              disconnect.mutate(a.clientId, {
                                onError: () =>
                                  void toast({
                                    message: t('Could not disconnect. Please try again.'),
                                    duration: 2500,
                                    color: 'danger',
                                  }),
                              });
                            },
                          },
                        ],
                      })
                    }
                  >
                    {t('Disconnect')}
                  </IonButton>
                </IonItem>
              ))}
            </IonList>
          )}
        </>
      )}
    </section>
  );
}
