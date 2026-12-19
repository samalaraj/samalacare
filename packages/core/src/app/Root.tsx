import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { AppProvider, useApp, useCircle, usePending } from './AppContext';
import type { PlatformServices } from '../services';
import { colors } from '../theme';
import { Gap, Screen, T } from '../ui/kit';
import { Header, OfflineStrip, TabBar } from '../ui/parts';
import { Frame, RamNameCtx } from '../ui/page';
import { greeting } from '../logic/day';
import { SignIn } from '../screens/SignIn';
import { BackupEmail, Onboarding } from '../screens/Onboarding';
import { ParentHome } from '../screens/ParentHome';
import { Talk } from '../screens/Talk';
import { Sos } from '../screens/Sos';
import { RamApp } from '../screens/RamApp';
import { AddFamily, ChangePin, CircleTab, MoreTab, RamConsent, RamPhone, RamTab, Timeline } from '../screens/Tabs';
import { EditCalmPlan, EditProfile, EditReward, EditRoutine, PlanConflict } from '../screens/Edit';
import { EditHelpCard, ShowHelpCard } from '../screens/Help';
import { ChangeMobile, EditMember } from '../screens/People';
import { Background } from './Background';
import { IntroGate } from './Intro';
import { CaregiverApp, CentreApp } from '../screens/Caregiver';
import { SessionForm } from '../screens/Session';
import { ManageMedia } from '../screens/Media';
import { CarTrip, OutNow, Places } from '../screens/Places';
import { LearningScreen } from '../screens/Learning';
import { Passport } from '../screens/Passport';
import { Progress } from '../screens/Progress';
import { Sessions } from '../screens/Tabs';

function Loading({ text = 'Getting things ready…' }: { text?: string }) {
  return (
    <Screen>
      <Gap h={80} />
      <T center large mut>{text}</T>
    </Screen>
  );
}

function Signed() {
  const c = useCircle();
  return <RamNameCtx.Provider value={c.ramName || 'your child'}><SignedInner c={c} /></RamNameCtx.Provider>;
}

function SignedInner({ c }: { c: ReturnType<typeof useCircle> }) {
  const { session } = useApp();
  if (session?.mode === 'ram') return <><Background /><RamApp /></>;
  if (c.loading) return <Loading />;
  // Already part of a family on the server: wait for it to arrive on this device, never start setup again.
  if (!c.circleId && session?.person.has_circle) return <Loading text={"Bringing your family's information to this device…\nThe first time on a new device this needs the internet."} />;
  if (c.role === 'caregiver') return <><Background /><CaregiverApp /></>;
  if (c.role === 'centre') return <CentreApp />;
  if (!c.circleId) return <Onboarding />;
  return <><Background /><ParentShell /></>;
}

function ParentShell() {
  const { route, back, home } = useApp();
  const c = useCircle();
  const pending = usePending();
  const [tab, setTab] = useState('home');
  const { services, go } = useApp();

  // The SOS card on the lock screen opens the calm plan straight away.
  useEffect(() => services.onAction?.((a) => { if (a === 'sos') go('sos'); }), [services]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pushed screens cover the tabs.
  switch (route.name) {
    case 'talk': return <Talk />;
    case 'sos': return <Sos />;
    case 'backup': return <BackupEmail onDone={back} />;
    case 'timeline': return <Wrap><Timeline /></Wrap>;
    case 'addFamily': return <Wrap><AddFamily /></Wrap>;
    case 'ramPhone': return <Wrap><RamPhone /></Wrap>;
    case 'ramConsent': return <Wrap><RamConsent /></Wrap>;
    case 'pin': return <Wrap><ChangePin /></Wrap>;
    case 'editProfile': return <Wrap><EditProfile /></Wrap>;
    case 'editRoutine': return <Wrap><EditRoutine /></Wrap>;
    case 'editCalmPlan': return <Wrap><EditCalmPlan /></Wrap>;
    case 'planConflict': return <Wrap><PlanConflict /></Wrap>;
    case 'editReward': return <Wrap><EditReward /></Wrap>;
    case 'helpCard': return <Wrap><EditHelpCard /></Wrap>;
    case 'showHelp': return <Wrap><ShowHelpCard /></Wrap>;
    case 'editMember': return <Wrap><EditMember /></Wrap>;
    case 'changeMobile': return <Wrap><ChangeMobile /></Wrap>;
    case 'session': return <Wrap><SessionForm /></Wrap>;
    case 'sessions': return <Wrap><Sessions /></Wrap>;
    case 'media': return <Wrap><ManageMedia /></Wrap>;
    case 'places': return <Wrap><Places /></Wrap>;
    case 'outNow': return <Wrap><OutNow /></Wrap>;
    case 'carTrip': return <Wrap><CarTrip /></Wrap>;
    case 'passport': return <Wrap><Passport /></Wrap>;
    case 'progress': return <Wrap><Progress /></Wrap>;
    case 'learning': return <Wrap><LearningScreen /></Wrap>;
  }

  const title = tab === 'home' ? `${greeting()}, ${c.myName}` : tab === 'ram' ? c.ramName : tab === 'circle' ? 'Care circle' : 'More';
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Header title={title} help={tab === 'home' ? 'home' : tab === 'ram' ? 'ram' : tab === 'circle' ? 'circle' : 'more'} />
      <OfflineStrip waiting={pending.size} />
      <View style={{ flex: 1 }}>
        {tab === 'home' ? <ParentHome /> : tab === 'ram' ? <RamTab /> : tab === 'circle' ? <CircleTab /> : <MoreTab />}
      </View>
      <TabBar tab={tab} onTab={(t) => { home(); setTab(t); }} />
    </View>
  );
}

function Wrap({ children }: { children: React.ReactNode }) {
  const pending = usePending();
  return (
    <Frame strip={<OfflineStrip waiting={pending.size} />}>{children}</Frame>
  );
}

function Gate() {
  const { session, db } = useApp();
  if (!session) return <SignIn />;
  return db ? <Signed /> : <Loading />;
}

/** The whole SamalaCare app. The phone app and the browser app both render this. */
export function SamalaApp({ services }: { services: PlatformServices }) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppProvider services={services} loading={<Loading />}>
        <IntroGate>
          <Gate />
        </IntroGate>
      </AppProvider>
    </View>
  );
}
