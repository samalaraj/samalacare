import React, { useEffect, useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { useQuery } from '@powersync/react';
import { useApp, useCircle } from '../app/AppContext';
import { Button, Card, Label, Notice, Row, Screen, T } from '../ui/kit';
import { colors } from '../theme';
import { updateMedia, uuid } from '../data/actions';

// "My space": photos, videos and music the family adds for Ram. Each device keeps its own copy,
// so they open with no internet.

export interface MediaItem { id: string; kind: string | null; title: string | null; content_type: string | null; bytes: number | null; for_ram: number | null; removed: number | null }

export function useMedia(circleId: string | null) {
  return useQuery<MediaItem>('SELECT * FROM media WHERE circle_id = ? AND (removed IS NULL OR removed = 0) ORDER BY created_at DESC', [circleId ?? '']).data;
}

const ICON: Record<string, string> = { photo: '🖼️', video: '🎬', audio: '🎵' };

/** The file on this device (downloaded the first time it is needed). */
export function useLocalMedia(item: MediaItem | null) {
  const { services, session, serverUrl } = useApp();
  const [uri, setUri] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setUri(null); setError(null);
    if (!item || !services.media || !session) return;
    let live = true;
    services.media.local(item.id, `${session.serverUrl ?? serverUrl}/api/media/${item.id}/file`, session.token)
      .then((u) => { if (live) setUri(u); })
      .catch(() => { if (live) setError('This needs the internet once, to come to this device.'); });
    return () => { live = false; };
  }, [item?.id, services, session?.token]); // eslint-disable-line react-hooks/exhaustive-deps
  return { uri, error };
}

function Viewer({ item, onBack }: { item: MediaItem; onBack: () => void }) {
  const { services } = useApp();
  const { uri, error } = useLocalMedia(item);
  const [playing, setPlaying] = useState(false);
  useEffect(() => () => services.media?.stopAudio(), [services]);
  const Video = services.media?.Video;
  return (
    <Screen>
      <T title center>{item.title || ICON[item.kind ?? 'photo']}</T>
      {error ? <Notice tone="warn">{error}</Notice> : null}
      {!uri && !error ? <T center mut>Opening…</T> : null}
      {uri && item.kind === 'photo' ? <Image source={{ uri }} style={{ width: '100%', aspectRatio: 1, borderRadius: 16 }} resizeMode="contain" testID="media-photo" /> : null}
      {uri && item.kind === 'video' && Video ? <Video uri={uri} /> : null}
      {uri && item.kind === 'audio' ? (
        <Button big icon={playing ? '■' : '▶'} label={playing ? 'Stop' : 'Play'} testID="media-play"
          onPress={() => { if (playing) { services.media?.stopAudio(); setPlaying(false); } else { services.media?.playAudio(uri); setPlaying(true); } }} />
      ) : null}
      <Button big variant="secondary" label="Back" onPress={onBack} testID="media-back" />
    </Screen>
  );
}

function Tile({ item, onPress }: { item: MediaItem; onPress: () => void }) {
  const { uri } = useLocalMedia(item.kind === 'photo' ? item : null);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={item.title ?? item.kind ?? 'media'} testID={`tile-${item.title}`}
      style={{ width: '47%', aspectRatio: 1, borderRadius: 18, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
      {uri ? <Image source={{ uri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" /> : <Text style={{ fontSize: 48 }}>{ICON[item.kind ?? 'photo']}</Text>}
      {item.kind !== 'photo' ? <T center numberOfLines={2} style={{ paddingHorizontal: 6 }}>{item.title}</T> : null}
    </Pressable>
  );
}

/** Ram's own "My space". */
export function MySpace({ onBack }: { onBack: () => void }) {
  const c = useCircle();
  const items = useMedia(c.circleId).filter((m) => m.for_ram !== 0);
  const [open, setOpen] = useState<MediaItem | null>(null);
  if (open) return <Viewer item={open} onBack={() => setOpen(null)} />;
  return (
    <Screen>
      <T title>My space</T>
      {items.length === 0 ? <T large mut>Nothing here yet. Ask your family to add photos, videos or music.</T> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {items.map((m) => <Tile key={m.id} item={m} onPress={() => setOpen(m)} />)}
      </View>
      <Button big variant="secondary" label="Back" onPress={onBack} testID="space-back" />
    </Screen>
  );
}

/** For parents: add and remove photos, videos and music for Ram. */
export function ManageMedia() {
  const { services, session, back, db } = useApp();
  const c = useCircle();
  const items = useMedia(c.circleId);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null);
  const [open, setOpen] = useState<MediaItem | null>(null);
  if (open) return <Viewer item={open} onBack={() => setOpen(null)} />;
  const add = async (kind: 'photo' | 'video' | 'audio') => {
    if (!services.media || !session || !c.circleId) return;
    setMsg(null);
    const f = await services.media.pick(kind);
    if (!f) return;
    setBusy(kind);
    try {
      const title = f.name.replace(/\.[a-z0-9]+$/i, '').slice(0, 60);
      await services.media.upload(`${session.serverUrl}/api/circles/${c.circleId}/media`, session.token, f, { id: uuid(), title, for_ram: '1' });
      setMsg({ tone: 'ok', text: `Added. It reaches ${c.ramName}'s phone the next time it is online.` });
    } catch (e) {
      setMsg({ tone: 'warn', text: e instanceof Error ? e.message : 'Could not add it. Please try again when online.' });
    } finally { setBusy(null); }
  };
  return (
    <Screen>
      <Button variant="ghost" label="‹ Back" onPress={back} />
      <T title>{c.ramName}'s space</T>
      <T mut>Photos, videos and music for {c.ramName}. They are kept on his phone, so they open with no internet.</T>
      {services.media ? (
        <Row>
          <Button testID="add-photo" variant="secondary" label="Photo" icon="🖼️" style={{ flex: 1 }} busy={busy === 'photo'} onPress={() => add('photo')} />
          <Button testID="add-video" variant="secondary" label="Video" icon="🎬" style={{ flex: 1 }} busy={busy === 'video'} onPress={() => add('video')} />
          <Button testID="add-audio" variant="secondary" label="Music" icon="🎵" style={{ flex: 1 }} busy={busy === 'audio'} onPress={() => add('audio')} />
        </Row>
      ) : <Notice>Adding files is not available on this device.</Notice>}
      {msg ? <Notice tone={msg.tone}>{msg.text}</Notice> : null}
      <Label>{items.length} item{items.length === 1 ? '' : 's'}</Label>
      {items.map((m) => (
        <Card key={m.id} testID={`media-${m.title}`}>
          <Row>
            <Pressable style={{ flex: 1 }} onPress={() => setOpen(m)}><T>{ICON[m.kind ?? 'photo']} {m.title || m.kind}</T><T small mut>{Math.max(1, Math.round((m.bytes ?? 0) / 1048576))} MB</T></Pressable>
            <Pressable onPress={() => { if (db) updateMedia(db, m.id, { removed: 1 }); }} testID={`remove-${m.title}`} style={{ padding: 8 }}><T bold style={{ color: colors.sos }}>Remove</T></Pressable>
          </Row>
        </Card>
      ))}
    </Screen>
  );
}
