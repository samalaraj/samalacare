import React, { useEffect, useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { useQuery } from '@powersync/react';
import { useApp, useCircle } from '../app/AppContext';
import { Button, Card, Label, Notice, Row, Screen, T, Buttons } from '../ui/kit';
import { Top, HelpLabel } from '../ui/page';
import { colors } from '../theme';
import { updateMedia, uuid } from '../data/actions';
import type { MediaKind, PickedFile } from '../services';

const sizeText = (b: number) => (b < 1048576 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toFixed(1)} MB`);

// "My space": photos, videos and music the family adds for Ram. Each device keeps its own copy,
// so they open with no internet.

export interface MediaItem { id: string; kind: string | null; title: string | null; content_type: string | null; bytes: number | null; for_ram: number | null; removed: number | null }

export function useMedia(circleId: string | null) {
  return useQuery<MediaItem>('SELECT * FROM media WHERE circle_id = ? AND (removed IS NULL OR removed = 0) ORDER BY created_at DESC', [circleId ?? '']).data;
}

const ICON: Record<string, string> = { photo: '🖼️', video: '🎬', audio: '🎵', file: '📄' };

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
  const [openErr, setOpenErr] = useState<string | null>(null);
  useEffect(() => () => services.media?.stopAudio(), [services]);
  const Video = services.media?.Video;
  return (
    <Screen>
      <T title center>{item.title || ICON[item.kind ?? 'photo']}</T>
      {error ? <Notice tone="warn">{error}</Notice> : null}
      {!uri && !error ? <T center mut>Opening…</T> : null}
      {uri && item.kind === 'photo' ? <Image source={{ uri }} style={{ width: '100%', aspectRatio: 1, borderRadius: 16 }} resizeMode="contain" testID="media-photo" /> : null}
      {uri && item.kind === 'video' && Video ? <Video uri={uri} /> : null}
      {uri && tabOf(item) === 'other' ? (
        <>
          <T center mut>{item.content_type ?? 'Document'} · {sizeText(item.bytes ?? 0)}</T>
          <Button big icon="📂" label="Open" testID="media-open"
            onPress={() => { services.media?.openFile?.(uri, item.title || 'document', item.content_type ?? 'application/octet-stream').catch((e) => setOpenErr(e instanceof Error ? e.message : 'Could not open it.')); }} />
          {openErr ? <Notice tone="warn">{openErr}</Notice> : null}
        </>
      ) : null}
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

export type MediaTab = 'photo' | 'audio' | 'video' | 'other';
const TABS: Array<[MediaTab, string, string]> = [['photo', 'Photos', '🖼️'], ['audio', 'Music', '🎵'], ['video', 'Videos', '🎬'], ['other', 'Other', '📁']];
export const tabOf = (m: MediaItem): MediaTab => (m.kind === 'photo' || m.kind === 'audio' || m.kind === 'video' ? m.kind : 'other');

/** Photos · Music · Videos · Other. Tabs with nothing in them are still shown, so the layout never moves. */
export function MediaTabs({ tab, onTab, items }: { tab: MediaTab; onTab: (t: MediaTab) => void; items: MediaItem[] }) {
  return (
    <View style={{ flexDirection: 'row', gap: 4, backgroundColor: colors.lavender, padding: 4, borderRadius: 16 }}>
      {TABS.map(([k, label, icon]) => {
        const n = items.filter((m) => tabOf(m) === k).length;
        const on = tab === k;
        return (
          <Pressable key={k} testID={`media-tab-${k}`} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onTab(k)}
            style={{ flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 12, backgroundColor: on ? colors.card : 'transparent' }}>
            <Text maxFontSizeMultiplier={1} style={{ fontSize: 20 }}>{icon}</Text>
            <T small bold={on} numberOfLines={1} maxFontSizeMultiplier={1.1} style={{ color: on ? colors.pri : colors.mut, fontSize: 13 }}>{label}{n ? ` ${n}` : ''}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Ram's own "My space". */
export function MySpace({ onBack, startTab = 'photo' }: { onBack: () => void; startTab?: MediaTab }) {
  const c = useCircle();
  const items = useMedia(c.circleId).filter((m) => m.for_ram !== 0);
  const [open, setOpen] = useState<MediaItem | null>(null);
  const [tab, setTab] = useState<MediaTab>(startTab);
  if (open) return <Viewer item={open} onBack={() => setOpen(null)} />;
  const shown = items.filter((m) => tabOf(m) === tab);
  const word = TABS.find(([k]) => k === tab)?.[1].toLowerCase() ?? 'things';
  return (
    <Screen>
      <T title>My space</T>
      <MediaTabs tab={tab} onTab={setTab} items={items} />
      {shown.length === 0 ? <T large mut>No {word} yet. Ask your family to add some.</T> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {shown.map((m) => <Tile key={m.id} item={m} onPress={() => setOpen(m)} />)}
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
  const add = async (kind: MediaKind, camera = false) => {
    const m = services.media;
    if (!m || !session || !c.circleId) return;
    setMsg(null);
    setBusy(camera ? 'camera' : kind);
    let files: PickedFile[] = [];
    try {
      if (camera) files = [await m.takePhoto!()].filter((x): x is PickedFile => !!x);
      else files = m.pickMany && kind !== 'video' ? await m.pickMany(kind) : [await m.pick(kind)].filter((x): x is PickedFile => !!x);
    } catch (e) {
      files = [];
      if (camera) setMsg({ tone: 'warn', text: e instanceof Error ? e.message : 'Could not open the camera.' });
    }
    if (!files.length) { setBusy(null); return; }
    let done = 0; let bytes = 0; const failed: string[] = [];
    for (const f of files) {
      if (files.length > 1) setMsg({ tone: 'ok', text: `Adding ${done + failed.length + 1} of ${files.length}…` });
      try {
        // Documents keep their file name (with .pdf etc.) and stay with the family unless shown to Ram.
        const title = kind === 'file' ? f.name.slice(0, 80) : f.name.replace(/\.[a-z0-9]+$/i, '').slice(0, 60);
        await m.upload(`${session.serverUrl}/api/circles/${c.circleId}/media`, session.token, f, { id: uuid(), title, for_ram: kind === 'file' ? '0' : '1' });
        done++; bytes += f.size ?? 0;
      } catch (e) {
        failed.push(e instanceof Error ? e.message : 'Could not add it.');
      }
    }
    setBusy(null);
    const word = kind === 'photo' ? 'photo' : kind === 'audio' ? 'song' : kind === 'file' ? 'document' : 'video';
    const size = bytes > 0 && kind === 'photo' ? ` (${sizeText(bytes)} in all)` : '';
    if (!failed.length) setMsg({ tone: 'ok', text: files.length === 1 ? `Added. It reaches ${c.ramName}'s phone the next time it is online.` : `Added ${done} ${word}s${size}. They reach ${c.ramName}'s phone the next time it is online.` });
    else if (!done) setMsg({ tone: 'warn', text: failed[0] ?? 'Could not add it. Please try again when online.' });
    else setMsg({ tone: 'warn', text: `Added ${done} of ${files.length}. ${failed.length} could not be added: ${failed[0]}` });
  };
  return (
    <Screen>
      <Top title={`${c.ramName}'s space`} help="media" />
      <T mut>Photos, videos and music for {c.ramName}. You can pick many photos at once; each is made small first. Documents (PDF, Word, Excel and more) stay with the family unless you show them to {c.child.him}. They are kept on {c.child.his} phone, so they open with no internet.</T>
      {services.media ? (
        <Buttons>
          <Button testID="add-photo" variant="secondary" label="Photos" icon="🖼️" busy={busy === 'photo'} onPress={() => add('photo')} />
          {services.media.takePhoto ? <Button testID="add-camera" variant="secondary" label="Camera" icon="📷" busy={busy === 'camera'} onPress={() => add('photo', true)} /> : null}
          <Button testID="add-video" variant="secondary" label="Video" icon="🎬" busy={busy === 'video'} onPress={() => add('video')} />
          <Button testID="add-audio" variant="secondary" label="Music" icon="🎵" busy={busy === 'audio'} onPress={() => add('audio')} />
          <Button testID="add-file" variant="secondary" label="Document" icon="📄" busy={busy === 'file'} onPress={() => add('file')} />
        </Buttons>
      ) : <Notice>Adding files is not available on this device.</Notice>}
      {msg ? <Notice tone={msg.tone}>{msg.text}</Notice> : null}
      <HelpLabel help="media">{items.length} item{items.length === 1 ? '' : 's'}</HelpLabel>
      {TABS.map(([k, label, icon]) => {
        const group = items.filter((m) => tabOf(m) === k);
        if (!group.length) return null;
        return (
          <View key={k} style={{ gap: 8 }} testID={`media-group-${k}`}>
            <T bold>{icon} {label} · {group.length}</T>
            {group.map((m) => (
              <Card key={m.id} testID={`media-${m.title}`}>
                <Row>
                  <Pressable style={{ flex: 1 }} onPress={() => setOpen(m)}><T>{m.title || m.kind}</T><T small mut>{sizeText(m.bytes ?? 0)}{m.for_ram === 0 ? ' · family only' : ''}</T></Pressable>
                  <Pressable onPress={() => { if (db) updateMedia(db, m.id, { for_ram: m.for_ram === 0 ? 1 : 0 }); }} testID={`for-ram-${m.title}`} accessibilityLabel={m.for_ram === 0 ? `Show on ${c.ramName}'s phone` : `Hide from ${c.ramName}'s phone`} style={{ padding: 8 }}>
                    <T small bold style={{ color: colors.pri }}>{m.for_ram === 0 ? `Show to ${c.ramName}` : `Hide from ${c.ramName}`}</T>
                  </Pressable>
                  <Pressable onPress={() => { if (db) updateMedia(db, m.id, { removed: 1 }); }} testID={`remove-${m.title}`} style={{ padding: 8 }}><T bold style={{ color: colors.sos }}>Remove</T></Pressable>
                </Row>
              </Card>
            ))}
          </View>
        );
      })}
    </Screen>
  );
}
