import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useApp } from '../app/AppContext';
import { Bubble, Chat } from '../ui/Chat';
import { Header } from '../ui/parts';
import { Button, Field, Gap, Notice, Screen, T } from '../ui/kit';
import { colors } from '../theme';
import { AboutDraft, CalmStep, HardHelpsDraft, parseAbout, parseHardHelps, parseRoutine, RoutineDraft, showTime, minutesOf, starterCalmPlan } from '../logic/parser';
import { iconFor } from '../logic/icons';
import { addEvent, consentText, createCircle, replaceRoutine, saveCalmPlan, saveConsent, saveRamProfile, saveReward } from '../data/actions';
import { ApiError } from '../data/api';
import { childWords, guessPronoun, Pronoun, pronounFromRelation } from '../logic/child';

type Step = 'name' | 'about' | 'aboutCheck' | 'pronoun' | 'guardian' | 'ramConsent' | 'routine' | 'routineCheck' | 'hard' | 'treat' | 'others' | 'saving' | 'done';

/** Setup for the child, as a short conversation. Talk or type. About 4 minutes. */
export function Onboarding() {
  const { session, services, settings } = useApp();
  const needsBackup = !!session?.isNew && !session.person.backup_email;
  const [backupDone, setBackupDone] = useState(!needsBackup);
  if (!backupDone) return <BackupEmail onDone={() => setBackupDone(true)} first />;
  return <SetupChat say={settings.readAloud ? services.speech.say : undefined} />;
}

function SetupChat({ say }: { say?: (t: string) => void }) {
  const { db, session, api, updateSession } = useApp();
  const knownName = session?.person.display_name?.trim() || '';
  const [step, setStep] = useState<Step>(knownName ? 'about' : 'name');
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const answers = useRef<{
    name: string; about?: AboutDraft; pronoun?: Pronoun; relation: string; ramConsent: 'yes' | 'later';
    routine: RoutineDraft[]; hard?: HardHelpsDraft; plan?: { steps: CalmStep[]; avoid: string }; treat?: string; others?: string;
  }>({ name: session?.person.display_name ?? '', relation: 'parent', ramConsent: 'later', routine: [] });

  // The child's own name and pronouns, as the parent gave them. Never a fixed name.
  const child = () => childWords(answers.current.about?.name, answers.current.pronoun);
  const ram = () => child().name;
  const pron = () => child().his;

  const app = (...texts: string[]) => {
    setBubbles((b) => [...b, ...texts.map((text) => ({ from: 'app' as const, text }))]);
    if (say) say(texts[texts.length - 1]);
  };
  const add = (b: Bubble) => setBubbles((x) => [...x, b]);

  useEffect(() => {
    if (knownName) app(`Welcome, ${knownName}. I'll ask a few easy questions. Talk or type, whatever is easier.`, 'Who are we caring for together? Tell me their name, age, and a little about them.');
    else app("Lovely, you're in. I'll ask a few easy questions. Talk or type, whatever is easier.", 'First, what should I call you?');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const replies: Record<Step, string[] | undefined> = {
    name: undefined, about: undefined,
    aboutCheck: ['Looks right', 'Fix something'],
    pronoun: ['He', 'She', 'They'],
    guardian: [`Yes, I am ${pron()} father`, `Yes, I am ${pron()} mother`, 'Yes, I am the guardian'],
    ramConsent: ['Yes', 'Later, with pictures'],
    routine: undefined,
    routineCheck: ['Save routine', 'Change something'],
    hard: undefined, treat: ['Skip for now'], others: ['Nobody else for now'],
    saving: undefined, done: undefined,
  };

  const onAnswer = async (text: string, spoken: boolean) => {
    add({ from: 'me', text, spoken });
    const a = answers.current;
    switch (step) {
      case 'name': {
        a.name = text.replace(/^(i'?m|i am|call me|my name is|it'?s)\s+/i, '').replace(/[.!]$/, '').trim();
        api.updateMe({ display_name: a.name }).catch(() => undefined);
        app(`Nice to meet you, ${a.name}.`, 'Who are we caring for together? Tell me their name, age, and a little about them.');
        setStep('about');
        break;
      }
      case 'about': {
        const d = parseAbout(text);
        a.about = d;
        const chips = [d.name ?? '(name?)', ...(d.age ? [String(d.age)] : []), ...(d.relation ? [cap(d.relation)] : []), ...d.chips, ...d.loves.map((l) => `Loves ${l}`)];
        add({ from: 'card', title: 'WHAT I HEARD', chips });
        if (!d.name) { app("I didn't catch the name. What is their name?"); setStep('about'); break; }
        app('Did I get that right?');
        setStep('aboutCheck');
        break;
      }
      case 'aboutCheck': {
        if (/fix|no|wrong|change/i.test(text)) { app('No problem. Tell me again, in your own words.'); setStep('about'); break; }
        // "My son…" or "she loves…" already says it. If not, ask once.
        a.pronoun = pronounFromRelation(a.about?.relation) ?? guessPronoun(a.about?.about) ?? undefined;
        if (!a.pronoun) { app(`Should I say he, she or they for ${ram()}?`); setStep('pronoun'); break; }
        app(consentText(ram()), `Before I save anything about ${ram()}: are you ${pron()} parent or legal guardian?`);
        setStep('guardian');
        break;
      }
      case 'pronoun': {
        a.pronoun = /\bshe\b|\bher\b|girl|daughter/i.test(text) ? 'she' : /\bhe\b|\bhim\b|\bhis\b|boy|son\b/i.test(text) ? 'he' : 'they';
        app(consentText(ram()), `Before I save anything about ${ram()}: are you ${pron()} parent or legal guardian?`);
        setStep('guardian');
        break;
      }
      case 'guardian': {
        if (/\bno\b|not/i.test(text) && !/yes/i.test(text)) {
          app(`Thank you for telling me. Only a parent or legal guardian can set up ${ram()}'s circle. Please ask them to sign up, and they can add you.`);
          break;
        }
        a.relation = /mother|mom|mum|amma/i.test(text) ? 'mother' : /father|dad|papa|appa/i.test(text) ? 'father' : 'guardian';
        app(`And has ${ram()} said yes to this, in ${pron()} own way? You can also do this with ${ram()} later, using pictures.`);
        setStep('ramConsent');
        break;
      }
      case 'ramConsent': {
        a.ramConsent = /later|picture|not yet|no/i.test(text) ? 'later' : 'yes';
        app(`Walk me through a usual weekday for ${ram()}, roughly. No need to be exact.`);
        setStep('routine');
        break;
      }
      case 'routine': {
        const items = parseRoutine(text, ram());
        if (!items.length) { app("I didn't catch any times. Try something like: up 6:30, breakfast 8, car to centre 9, bed 10."); break; }
        a.routine = items;
        add({ from: 'card', title: `${ram().toUpperCase()}'S WEEKDAY`, list: items.map((i) => `${iconFor(i.icon)}  ${showTime(minutesOf(i.time_hm))}  ${i.label}`), note: 'Each one done earns a star.' });
        setStep('routineCheck');
        break;
      }
      case 'routineCheck': {
        if (/change|fix|no/i.test(text)) { app('Sure. Tell me the day again, with the changes.'); setStep('routine'); break; }
        app(`What's hardest for ${ram()} right now, and what usually helps?`);
        setStep('hard');
        break;
      }
      case 'hard': {
        const d = parseHardHelps(text);
        a.hard = d;
        a.plan = starterCalmPlan(d);
        app("Thank you. I've made a starter calm plan for the SOS button. It works with no internet, on every phone in the circle. You can change it any time.");
        add({ from: 'card', title: 'STARTER CALM PLAN', list: a.plan.steps.map((s, i) => `${i + 1}. ${s.title}`), note: a.plan.avoid ? `Please avoid: ${a.plan.avoid}` : undefined });
        app(`One more fun one. What small treat does ${ram()} love? ${child().His} stars will add up to it.`);
        setStep('treat');
        break;
      }
      case 'treat': {
        a.treat = /skip/i.test(text) ? undefined : text.replace(/^(a|an|some)\s+/i, '').replace(/[.!]$/, '');
        if (a.treat) add({ from: 'card', title: 'REWARD', list: [`⭐ 10 stars in a day = ${a.treat}`], note: `Stars are never taken away. ${ram()} can choose rewards with you later.` });
        app(`Who else helps with ${ram()}? For example ${pron()} mother or father, or a caregiver.`);
        setStep('others');
        break;
      }
      case 'others': {
        a.others = /nobody|no one|none/i.test(text) ? undefined : text;
        setStep('saving');
        await saveAll();
        break;
      }
    }
  };

  const saveAll = async () => {
    const a = answers.current;
    if (!db || !session) return;
    const me = { id: session.person.id, name: a.name || 'Parent' };
    const circleId = await createCircle(db, me, a.relation, a.about?.name);
    await saveConsent(db, circleId, me.id, 'guardian_overall', 'yes');
    await saveConsent(db, circleId, me.id, 'ram_overall', a.ramConsent);
    await saveRamProfile(db, circleId, {
      name: a.about?.name ?? undefined, pronoun: a.pronoun ?? null, age: a.about?.age ?? null, about: a.about?.about ?? null,
      loves: a.about?.loves.join(', ') || null, hard: a.hard?.hard.join(', ') || null, helps: a.hard?.helps.join(', ') || null,
    });
    if (a.routine.length) await replaceRoutine(db, circleId, a.routine);
    if (a.plan) await saveCalmPlan(db, circleId, { steps: a.plan.steps, avoid: a.plan.avoid });
    await saveReward(db, circleId, { name: a.treat || `A treat of ${pron()} choice`, stars: 10 });
    if (a.others) {
      await addEvent(db, { personId: me.id, name: me.name, role: 'owner', circleId }, { kind: 'note', text: `Others who help: ${a.others}` });
    }
    await updateSession({ isNew: false, person: { ...session.person, display_name: a.name } });
    // The home screen appears by itself now that the child's circle exists on this phone.
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Header title="Getting started" sub="Talk or type" showSos={false} />
      <Chat bubbles={bubbles} replies={replies[step]} onAnswer={onAnswer} inputEnabled={step !== 'saving'} testID="onboarding" />
    </View>
  );
}

const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** Optional backup email: for when a phone or SIM is lost. Skip, and we remind once, a week later. */
export function BackupEmail({ onDone, first }: { onDone: () => void; first?: boolean }) {
  const { api, session, updateSession } = useApp();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [demo, setDemo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError(e instanceof ApiError ? e.message : 'Something went wrong.'); } finally { setBusy(false); }
  };

  return (
    <Screen>
      <Gap h={16} />
      <T title>Add a backup</T>
      <T>If you ever change or lose your phone, a backup email keeps your account and your family's history safe.</T>
      <Field testID="backup-email" label="Backup email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" editable={!sent} />
      {sent ? (
        <>
          {demo ? <Notice tone="warn">{`Demo mode: the code is ${demo}.`}</Notice> : <Notice>{`We sent a code to ${email}.`}</Notice>}
          <Field testID="backup-code" label="Code" value={code} onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" maxLength={6} />
          {error ? <Notice tone="warn">{error}</Notice> : null}
          <Button testID="backup-verify" label="Continue" busy={busy} disabled={code.length !== 6} onPress={() => run(async () => {
            const me = await api.verifyBackupEmail(email, code);
            if (session) await updateSession({ person: { ...session.person, backup_email: me.backup_email } });
            onDone();
          })} />
        </>
      ) : (
        <>
          {error ? <Notice tone="warn">{error}</Notice> : null}
          <Button testID="backup-send" label="Send code" busy={busy} disabled={!email.includes('@')} onPress={() => run(async () => {
            const r = await api.startBackupEmail(email);
            setDemo(r.demo_code ?? null); setSent(true);
          })} />
        </>
      )}
      <Button testID="backup-skip" variant="ghost" label="Skip for now" onPress={() => {
        api.updateMe({ skip_backup: true }).catch(() => undefined);
        onDone();
      }} />
      <T small mut center>Optional. {first ? 'If you skip, we remind you once, in a week. ' : ''}Without a backup, your co-parent can confirm a number change.</T>
    </Screen>
  );
}
