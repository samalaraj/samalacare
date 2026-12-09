import React, { useState } from 'react';
import { View } from 'react-native';
import { useApp } from '../app/AppContext';
import { Button, Card, Field, Gap, Notice, Screen, T } from '../ui/kit';
import { colors } from '../theme';
import { ApiError } from '../data/api';

type Step = 'welcome' | 'mobile' | 'email' | 'code' | 'pair' | 'server';

export function SignIn() {
  const { api, services, signIn, serverUrl, setServerUrl } = useApp();
  const [step, setStep] = useState<Step>('welcome');
  const [kind, setKind] = useState<'mobile' | 'email'>('mobile');
  const [value, setValue] = useState('');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [demoCode, setDemoCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [server, setServer] = useState(serverUrl);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.'); } finally { setBusy(false); }
  };

  const send = () => run(async () => {
    const r = await api.startSignIn(kind, value);
    setSentTo(r.sent_to); setDemoCode(r.demo_code ?? null); setCode(''); setStep('code');
  });

  const verify = () => run(async () => {
    const r = await api.verifySignIn(kind, value, code, services.deviceLabel);
    await signIn({ serverUrl: api.baseUrl, token: r.session_token, person: r.person, mode: 'parent', isNew: r.is_new });
  });

  const pair = () => run(async () => {
    const r = await api.pair(code, services.deviceLabel);
    await signIn({ serverUrl: api.baseUrl, token: r.session_token, person: r.person, mode: 'ram' });
  });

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
            <T large>Hi, I'm SamalaCare. I help families look after someone they love, one day at a time.</T>
            <T mut>Let's get you started.</T>
          </Card>
          <Button testID="use-mobile" big icon="📱" label="Continue with mobile number" onPress={() => { setKind('mobile'); setValue(''); setStep('mobile'); }} />
          <Button testID="use-email" variant="secondary" icon="✉️" label="Continue with email" onPress={() => { setKind('email'); setValue(''); setStep('email'); }} />
          <Gap />
          <Button testID="ram-phone" variant="ghost" label="This is Ram's own phone" onPress={() => { setCode(''); setStep('pair'); }} />
          {services.canChangeServer ? (
            <Button variant="ghost" label={`Server: ${serverUrl.replace(/^https?:\/\//, '')} · Change`} onPress={() => setStep('server')} />
          ) : null}
        </>
      )}

      {(step === 'mobile' || step === 'email') && (
        <>
          <T title>{step === 'mobile' ? 'Your mobile number' : 'Your email'}</T>
          <T mut>We'll send a 6-digit code to make sure it's really you.</T>
          <Field
            testID="signin-value"
            label={step === 'mobile' ? 'Mobile number' : 'Email address'}
            value={value}
            onChangeText={setValue}
            keyboardType={step === 'mobile' ? 'phone-pad' : 'email-address'}
            autoCapitalize="none"
            autoComplete={step === 'mobile' ? 'tel' : 'email'}
            placeholder={step === 'mobile' ? '98765 43210' : 'name@example.com'}
            onSubmitEditing={send}
          />
          {error ? <Notice tone="warn">{error}</Notice> : null}
          <Button testID="send-code" label="Send code" busy={busy} disabled={!value.trim()} onPress={send} />
          <Button variant="ghost" label="Back" onPress={() => { setError(null); setStep('welcome'); }} />
        </>
      )}

      {step === 'code' && (
        <>
          <T title>Enter the code</T>
          <T mut>Sent to {sentTo}</T>
          {demoCode ? <Notice tone="warn">{`Demo mode: your code is ${demoCode}. (Real families get it by ${kind === 'mobile' ? 'SMS' : 'email'}.)`}</Notice> : null}
          <Field testID="code" label="6-digit code" value={code} onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 6))}
            keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={6}
            style={{ fontSize: 28, letterSpacing: 8, textAlign: 'center' }} onSubmitEditing={verify} />
          {error ? <Notice tone="warn">{error}</Notice> : null}
          <Button testID="verify" label="Continue" busy={busy} disabled={code.length !== 6} onPress={verify} />
          <Button variant="ghost" label="Send a new code" onPress={send} />
          <Button variant="ghost" label="Back" onPress={() => { setError(null); setStep(kind); }} />
        </>
      )}

      {step === 'pair' && (
        <>
          <T title>Set up Ram's phone</T>
          <T mut>On Dad's or Mum's phone, open Care circle and tap "Set up Ram's phone". Type the 6-digit code it shows.</T>
          <Field testID="pair-code" label="Code" value={code} onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 6))}
            keyboardType="number-pad" maxLength={6} style={{ fontSize: 28, letterSpacing: 8, textAlign: 'center' }} onSubmitEditing={pair} />
          {error ? <Notice tone="warn">{error}</Notice> : null}
          <Button testID="pair" label="Continue" busy={busy} disabled={code.length !== 6} onPress={pair} />
          <Button variant="ghost" label="Back" onPress={() => { setError(null); setStep('welcome'); }} />
        </>
      )}

      {step === 'server' && (
        <>
          <T title>Server address</T>
          <T mut>Your helpers give you this address. It looks like https://care.example.in</T>
          <Field label="Address" value={server} onChangeText={setServer} autoCapitalize="none" keyboardType="url" />
          {error ? <Notice tone="warn">{error}</Notice> : null}
          <Button label="Save" busy={busy} onPress={() => run(async () => {
            await setServerUrl(server);
            setStep('welcome');
          })} />
          <Button variant="ghost" label="Back" onPress={() => setStep('welcome')} />
        </>
      )}
    </Screen>
  );
}
