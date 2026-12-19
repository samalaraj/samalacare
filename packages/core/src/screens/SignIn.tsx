import React, { useEffect, useMemo, useState } from 'react';
import { Platform, View } from 'react-native';
import { useApp } from '../app/AppContext';
import { useIntro } from '../app/Intro';
import { Button, Card, Field, Gap, Notice, Screen, T } from '../ui/kit';
import { colors } from '../theme';
import { Api, ApiError, MePerson } from '../data/api';

type Step = 'welcome' | 'enter' | 'pin' | 'code' | 'setPin' | 'pair' | 'server';
type Kind = 'mobile' | 'email';
type Purpose = 'login' | 'signup';

/** Remembered on this device: who uses it, and the last number or email used to log in. */
const DEVICE_FOR_KEY = 'samalacare.deviceFor';
const LAST_LOGIN_KEY = 'samalacare.lastLogin';

interface Pending { token: string; person: MePerson; isNew: boolean }

export function SignIn() {
  const { api, services, signIn, serverUrl, setServerUrl } = useApp();
  const intro = useIntro();
  const [step, setStep] = useState<Step | null>(null);
  const [purpose, setPurpose] = useState<Purpose>('login');
  const [kind, setKind] = useState<Kind>('mobile');
  const [value, setValue] = useState('');
  const [code, setCode] = useState('');
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [demoCode, setDemoCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [server, setServer] = useState(serverUrl);
  const [last, setLast] = useState<{ kind: Kind; value: string } | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [resetPin, setResetPin] = useState(false);

  // First time on this device: ask who will use it. After that, go straight to Log in.
  useEffect(() => {
    (async () => {
      const [who, lastRaw] = await Promise.all([services.storage.get(DEVICE_FOR_KEY), services.storage.get(LAST_LOGIN_KEY)]);
      if (lastRaw) { try { const l = JSON.parse(lastRaw); setLast(l); setKind(l.kind); setValue(l.value); } catch { /* ignore */ } }
      setStep(who === 'cared' ? 'pair' : 'welcome');
    })();
  }, [services]);

  // Android: fill the code from the SMS by itself, once the person taps Allow.
  useEffect(() => {
    if (step !== 'code' || kind !== 'mobile' || !services.smsCode) return;
    return services.smsCode((c) => setCode(c));
  }, [step, kind, services]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.'); } finally { setBusy(false); }
  };

  const chooseWho = async (who: 'family' | 'cared') => {
    await services.storage.set(DEVICE_FOR_KEY, who);
    setError(null); setCode('');
    setStep(who === 'cared' ? 'pair' : 'welcome');
  };

  const remember = () => services.storage.set(LAST_LOGIN_KEY, JSON.stringify({ kind, value: value.trim() }));

  const sendCode = () => run(async () => {
    const r = await api.startSignIn(kind, value);
    setSentTo(r.sent_to); setDemoCode(r.demo_code ?? null); setCode(''); setStep('code');
  });

  // Log in: use the PIN if this account has one, otherwise a code. Sign up: always a code.
  const next = () => run(async () => {
    const r = await api.lookup(kind, value);
    if (purpose === 'login' && !r.exists) {
      setError(`We couldn't find an account with this ${kind === 'mobile' ? 'number' : 'email'}. Check it, or tap "I'm new" to sign up.`);
      return;
    }
    if (r.exists && r.has_pin) { setPin(''); setStep('pin'); return; }
    const s = await api.startSignIn(kind, value);
    setSentTo(s.sent_to); setDemoCode(s.demo_code ?? null); setCode(''); setStep('code');
  });

  const finish = async (p: Pending) => {
    await remember();
    await signIn({ serverUrl: api.baseUrl, token: p.token, person: p.person, mode: 'parent', isNew: p.isNew });
  };

  const verify = () => run(async () => {
    const r = await api.verifySignIn(kind, value, code, services.deviceLabel);
    const p = { token: r.session_token, person: r.person, isNew: r.is_new };
    if (!r.person.has_pin || resetPin) { setPending(p); setPin(''); setPin2(''); setStep('setPin'); return; }
    await finish(p);
  });

  const pinLogin = () => run(async () => {
    const r = await api.pinLogin(kind, value, pin, services.deviceLabel);
    await finish({ token: r.session_token, person: r.person, isNew: false });
  });

  const savePin = () => run(async () => {
    if (!pending) return;
    if (pin !== pin2) { setError("The two PINs don't match. Please type them again."); setPin(''); setPin2(''); return; }
    const authed = new Api(api.baseUrl, () => pending.token);
    const person = await authed.setPin(pin);
    await finish({ ...pending, person });
  });

  const pair = () => run(async () => {
    const r = await api.pair(code, services.deviceLabel);
    await signIn({ serverUrl: api.baseUrl, token: r.session_token, person: r.person, mode: 'ram' });
  });

  const start = (p: Purpose) => {
    setPurpose(p); setError(null);
    if (p === 'signup') { setValue(''); setKind('mobile'); }
    else if (last) { setKind(last.kind); setValue(last.value); }
    setStep('enter');
  };

  const digits = (t: string) => t.replace(/\D/g, '').slice(0, 6);
  const pinStyle = useMemo(() => ({ fontSize: 28, letterSpacing: 10, textAlign: 'center' as const }), []);
  const serverLink = services.canChangeServer ? (
    <Button testID="server-link" variant="ghost" label={`Server: ${serverUrl.replace(/^https?:\/\//, '')} · Change`} onPress={() => setStep('server')} />
  ) : null;

  if (step === null) return <Screen><Gap h={80} /></Screen>;

  return (
    <Screen>
      <Gap h={24} />
      <View style={{ alignItems: 'center', gap: 8 }}>
        <View style={{ width: 64, height: 64, borderRadius: 20, backgroundColor: colors.pri, alignItems: 'center', justifyContent: 'center' }}>
          <T bold style={{ color: '#fff', fontSize: 30 }}>S</T>
        </View>
        <T title>SamalaCare</T>
      </View>
      <Gap h={8} />

      {step === 'welcome' && (
        <>
          <Card>
            <T large>{last ? 'Welcome back.' : "Hi, I'm SamalaCare. I help families look after someone they love, one day at a time."}</T>
            <T mut>{last ? 'Log in to carry on where you left off.' : 'Log in if you have used SamalaCare before. If not, tap "I\'m new".'}</T>
          </Card>
          <Button testID="log-in" big icon="🔑" label="Log in" onPress={() => start('login')} />
          <Button testID="sign-up" variant="secondary" icon="✨" label="I'm new: sign up" onPress={() => start('signup')} />
          {intro.available ? <Button testID="intro-replay" variant="ghost" icon="▶️" label="Watch the 90-second intro" onPress={intro.show} /> : null}
          <Gap h={16} />
          <T small mut center>Setting up a phone for someone your family looks after?</T>
          <Button testID="who-cared" variant="ghost" icon="🌟" label="Link this device with a code" onPress={() => chooseWho('cared')} />
          {serverLink}
        </>
      )}

      {step === 'enter' && (
        <>
          <T title>{purpose === 'login' ? 'Log in' : 'Sign up'}</T>
          <T mut>{kind === 'mobile' ? 'Your mobile number' : 'Your email address'}{purpose === 'signup' ? ". We'll send a 6-digit code to make sure it's really you." : '.'}</T>
          <Field
            testID="signin-value"
            label={kind === 'mobile' ? 'Mobile number' : 'Email address'}
            value={value}
            onChangeText={setValue}
            keyboardType={kind === 'mobile' ? 'phone-pad' : 'email-address'}
            autoCapitalize="none"
            autoComplete={kind === 'mobile' ? 'tel' : 'email'}
            placeholder={kind === 'mobile' ? '98765 43210' : 'name@example.com'}
            onSubmitEditing={next}
          />
          {error ? <Notice tone="warn">{error}</Notice> : null}
          <Button testID="next" label="Continue" busy={busy} disabled={!value.trim()} onPress={next} />
          {purpose === 'login' && error ? <Button variant="secondary" label="I'm new: sign up" onPress={() => { setPurpose('signup'); setError(null); }} /> : null}
          <Button variant="ghost" label={kind === 'mobile' ? 'Use email instead' : 'Use mobile number instead'} onPress={() => { setKind(kind === 'mobile' ? 'email' : 'mobile'); setValue(''); setError(null); }} />
          <Button variant="ghost" label="Back" onPress={() => { setError(null); setStep('welcome'); }} />
        </>
      )}

      {step === 'pin' && (
        <>
          <T title>Enter your PIN</T>
          <T mut>For {value.trim()}</T>
          <Field testID="pin" label="PIN" value={pin} onChangeText={(t) => setPin(digits(t))} keyboardType="number-pad" secureTextEntry
            maxLength={6} style={pinStyle} onSubmitEditing={pinLogin} autoFocus />
          {error ? <Notice tone="warn">{error}</Notice> : null}
          <Button testID="pin-login" label="Log in" busy={busy} disabled={pin.length < 4} onPress={pinLogin} />
          <Button variant="ghost" label="Forgot your PIN? Get a code instead" onPress={() => { setResetPin(true); sendCode(); }} />
          <Button variant="ghost" label="Back" onPress={() => { setError(null); setStep('enter'); }} />
        </>
      )}

      {step === 'code' && (
        <>
          <T title>Enter the code</T>
          <T mut>Sent to {sentTo}</T>
          {demoCode ? <Notice tone="warn">{`Demo mode: your code is ${demoCode}. (Real families get it by ${kind === 'mobile' ? 'SMS' : 'email'}.)`}</Notice> : null}
          <Field testID="code" label="6-digit code" value={code} onChangeText={(t) => setCode(digits(t))}
            keyboardType="number-pad" autoComplete={Platform.OS === 'android' ? 'sms-otp' : 'one-time-code'} textContentType="oneTimeCode" maxLength={6}
            style={{ fontSize: 28, letterSpacing: 8, textAlign: 'center' }} onSubmitEditing={verify} />
          {error ? <Notice tone="warn">{error}</Notice> : null}
          <Button testID="verify" label="Continue" busy={busy} disabled={code.length !== 6} onPress={verify} />
          <Button variant="ghost" label="Send a new code" onPress={sendCode} />
          <Button variant="ghost" label="Back" onPress={() => { setError(null); setStep('enter'); }} />
        </>
      )}

      {step === 'setPin' && (
        <>
          <T title>{resetPin ? 'Make a new PIN' : 'Make a PIN'}</T>
          <T mut>Choose 4 to 6 numbers. Next time, on any phone or computer, you just type your number and this PIN. No waiting for a code.</T>
          <Field testID="new-pin" label="New PIN" value={pin} onChangeText={(t) => setPin(digits(t))} keyboardType="number-pad" secureTextEntry maxLength={6} style={pinStyle} />
          <Field testID="new-pin-2" label="Type it again" value={pin2} onChangeText={(t) => setPin2(digits(t))} keyboardType="number-pad" secureTextEntry maxLength={6} style={pinStyle} onSubmitEditing={savePin} />
          {error ? <Notice tone="warn">{error}</Notice> : null}
          <Button testID="save-pin" label="Save PIN" busy={busy} disabled={pin.length < 4 || pin2.length < 4} onPress={savePin} />
          <Button testID="skip-pin" variant="ghost" label="Not now" onPress={() => pending && run(() => finish(pending))} />
        </>
      )}

      {step === 'pair' && (
        <>
          <Card>
            <T large>Let's link this {services.platform === 'web' ? 'device' : 'phone'} to your family.</T>
            <T mut>Ask your family to open SamalaCare on their phone, go to Care circle, and tap the "Set up … phone" button with your name on it. Then type the 6-digit code it shows.</T>
          </Card>
          <Field testID="pair-code" label="Code" value={code} onChangeText={(t) => setCode(digits(t))}
            keyboardType="number-pad" maxLength={6} style={{ fontSize: 28, letterSpacing: 8, textAlign: 'center' }} onSubmitEditing={pair} />
          {error ? <Notice tone="warn">{error}</Notice> : null}
          <Button testID="pair" label="Link this phone" busy={busy} disabled={code.length !== 6} onPress={pair} />
          <Gap />
          <Button testID="back-to-login" variant="ghost" label="I look after someone: log in or sign up" onPress={() => chooseWho('family')} />
          {serverLink}
        </>
      )}

      {step === 'server' && (
        <>
          <T title>Server address</T>
          <T mut>Your helpers give you this address. It looks like https://care.example.in</T>
          <Field testID="server-address" label="Address" value={server} onChangeText={setServer} autoCapitalize="none" autoCorrect={false} keyboardType="url" selectTextOnFocus />
          {error ? <Notice tone="warn">{error}</Notice> : null}
          <Button testID="server-save" label="Save" busy={busy} onPress={() => run(async () => {
            await setServerUrl(server);
            setStep('welcome');
          })} />
          <Button variant="ghost" label="Back" onPress={() => setStep('welcome')} />
        </>
      )}
      <Gap h={24} />
      <T small mut center>Version {services.appVersion}</T>
    </Screen>
  );
}
