import React, { useState } from 'react';
import { View } from 'react-native';
import { AppProvider, useApp, useCircle, usePending } from './AppContext';
import type { PlatformServices } from '../services';
import { colors } from '../theme';
import { Gap, Screen, T } from '../ui/kit';
import { Header, OfflineStrip, TabBar } from '../ui/parts';
import { greeting } from '../logic/day';
import { SignIn } from '../screens/SignIn';
import { BackupEmail, Onboarding } from '../screens/Onboarding';
import { ParentHome } from '../screens/ParentHome';
import { Talk } from '../screens/Talk';
import { Sos } from '../screens/Sos';
import { RamApp } from '../screens/RamApp';
import { AddFamily, ChangePin, CircleTab, MoreTab, RamConsent, RamPhone, RamTab, Timeline } from '../screens/Tabs';
import { EditCalmPlan, EditProfile, EditReward, EditRoutine } from '../screens/Edit';

function Loading({ text = 'Getting things ready…' }: { text?: string }) {
  return (
    <Screen>
      <Gap h={80} />
      <T center large mut>{text}</T>
    </Screen>
  );
}

function Signed() {
  const { session } = useApp();
  const c = useCircle();
  if (session?.mode === 'ram') return <RamApp />;
  if (c.loading) return <Loading />;
  // Already part of a family on the server: wait for it to arrive on this device, never start setup again.
  if (!c.circleId && session?.person.has_circle) return <Loading text={"Bringing your family's information to this device…\nThe first time on a new device this needs the internet."} />;
  if (!c.circleId) return <Onboarding />;
  return <ParentShell />;
}

function ParentShell() {
  const { route, back, home } = useApp();
  const c = useCircle();
  const pending = usePending();
  const [tab, setTab] = useState('home');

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
    case 'editReward': return <Wrap><EditReward /></Wrap>;
  }

  const title = tab === 'home' ? `${greeting()}, ${c.myName}` : tab === 'ram' ? c.ramName : tab === 'circle' ? 'Care circle' : 'More';
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Header title={title} />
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
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Header title="" />
      <OfflineStrip waiting={pending.size} />
      {children}
    </View>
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
        <Gate />
      </AppProvider>
    </View>
  );
}
