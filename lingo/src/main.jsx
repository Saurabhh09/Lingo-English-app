import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowUpRight, ArrowRight, ArrowLeft, BookOpen, LayoutGrid, Gamepad2, Headphones,
  Search, Flame, ChevronDown, ChevronRight, ChevronLeft, Check, Plus, X, Lock,
  Play, Volume2, Bookmark, Clock, Users, Copy, Trophy, Sparkles, Target, LogOut,
  Settings, CheckCircle2, Loader2, BarChart3, Leaf, Zap, Globe, RotateCcw,
  GraduationCap, Info, ShieldCheck, Heart, User, Edit3, Smartphone, Download, Gem, Bell, CalendarClock, BellRing
} from 'lucide-react';
import { getApiUrl, isNativePlatform, requestApi } from './apiConfig.js';
import { isNativeUI, configureWebPlatformDocument, isIOSBrowser } from './platform.js';
import {
  BookArt, GameArt, TopicArt, Sprout, Mascot,
  AppleIllustration, CupIllustration, DogIllustration, CatIllustration
} from './Art.jsx';
import { lessons } from '../content.js';
import { getCheckpointUnitLessons, getPrecedingCheckpointForLesson, getNextPathItem, getNextIncompletePathItem, getPathContextForItem } from './curriculumData.js';
import './style.css';
import './components/Learn/learn.css';
import './components/Games/games.css';
import './components/Achievements/achievements.css';
import './components/Rewards/rewards.css';
import './components/Social/social.css';
import './web.css';
import './perf.css';
import { Learn } from './components/Learn/Learn.jsx';
import { PracticeHub } from './components/Practice/PracticeHub.jsx';
import { GamesSetup as Games } from './components/Games/GamesSetup.jsx';
import { GameRoom } from './components/Games/GameRoom.jsx';
import { SoloGameRoom } from './components/Games/SoloGameRoom.jsx';
import { FriendsPage } from './components/Social/FriendsPage.jsx';
import { NotificationsModal } from './components/Social/SocialModals.jsx';
import { RemindersSettingsPage } from './components/Social/RemindersSettingsPage.jsx';
import { WebSidebar } from './components/Web/WebSidebar.jsx';
import { BadgeUnlockModal } from './components/Achievements/BadgeUnlockModal.jsx';
import { ErrorBoundary } from './components/ErrorBoundary.jsx';
import { AchievementsSection } from './components/Achievements/AchievementsSection.jsx';
import { BadgeArtwork } from './components/Achievements/BadgeArtwork.jsx';
import { RewardOpeningModal } from './components/Rewards/RewardOpeningModal.jsx';
import { RewardHistorySection } from './components/Rewards/RewardHistorySection.jsx';
import { BADGE_CATALOG } from '../server/badgeCatalog.mjs';
import { evaluateAchievements } from '../server/achievementEngine.mjs';
import { REWARD_BY_ID } from '../server/rewardDefinitions.mjs';
import { evaluateRewards, claimReward as claimRewardLocal } from '../server/rewardEngine.mjs';
import { getOrCreateStableShuffle, clearStableShufflesByPrefix, toOriginalIndex, toDisplayIndex, recordCorrectPositionMetric } from '../server/optionShuffler.mjs';
import { buildPersonalizedDailyReminders } from '../server/reminderEngine.mjs';
import {
  getNotificationPrefs,
  saveNotificationPrefs,
  getDeviceNotificationPermissionState,
  requestDeviceNotificationPermission,
  ensureDeviceNotificationSetup,
  dispatchDeviceNotification,
  deliverAppNotificationsToDevice,
  syncDailyDeviceReminders,
  sendTestDeviceNotification,
  notifyChallengeSentOnDevice,
  notifyChallengeAcceptedOnDevice,
  notifyRewardUnlockedOnDevice
} from './services/deviceNotifications.js';
import { speakEnglishText, copyTextReliably } from './services/speechAudio.js';
import { fetchWithSWR, getSyncCache, clearUserScopedCaches } from './services/dataCache.js';
import defaultApkManifest from '../releases/apk-manifest.json';
import { ForcePasswordChangeScreen } from './components/Auth/ForcePasswordChangeScreen.jsx';

const customNameStorageKey = username => `lingo-custom-name:${username || 'guest'}`;
function safeGetStorage(key, fallback = null) {
  try {
    const val = localStorage.getItem(key);
    return val === null ? fallback : val;
  } catch {
    return fallback;
  }
}
function safeSetStorage(key, val) {
  try {
    localStorage.setItem(key, val);
  } catch { }
}
function safeRemoveStorage(key) {
  try {
    localStorage.removeItem(key);
  } catch { }
}

const pages = ['home', 'learn', 'friends', 'practice', 'games', 'profile', 'reminders'];
const navPages = ['home', 'learn', 'friends', 'practice', 'games', 'profile'];

function getInitialWebPage() {
  if (isNativeUI() || typeof window === 'undefined') return 'home';
  const raw = window.location.hash.replace(/^#\/?/, '').trim().toLowerCase();
  return pages.includes(raw) ? raw : 'home';
}
const words = [
  { word: 'Serendipity', phonetic: '/ˌser.ənˈdɪp.ə.ti/', type: 'noun', meaning: 'The happy chance of finding something wonderful when you weren’t looking for it.', example: 'Finding this little café was pure serendipity.' },
  { word: 'Resilient', phonetic: '/rɪˈzɪl.i.ənt/', type: 'adjective', meaning: 'Able to recover and feel strong again after a difficulty.', example: 'She stayed resilient through every challenge.' },
  { word: 'Curious', phonetic: '/ˈkjʊə.ri.əs/', type: 'adjective', meaning: 'Eager to learn, discover, or know more about something.', example: 'Stay curious, and keep asking questions.' },
  { word: 'Wanderlust', phonetic: '/ˈwɒn.də.lʌst/', type: 'noun', meaning: 'A strong desire to travel and explore new places.', example: 'Her wanderlust took her to new countries.' },
  { word: 'Gratitude', phonetic: '/ˈɡræt.ɪ.tjuːd/', type: 'noun', meaning: 'A warm feeling of thankfulness and appreciation.', example: 'He expressed gratitude for their support.' },
  { word: 'Flourish', phonetic: '/ˈflʌr.ɪʃ/', type: 'verb', meaning: 'To grow, develop, and succeed in a healthy way.', example: 'With practice, your confidence will flourish.' },
  { word: 'Mindful', phonetic: '/ˈmaɪnd.fəl/', type: 'adjective', meaning: 'Paying careful attention to what is happening around you.', example: 'Be mindful of how your words affect others.' },
  { word: 'Courage', phonetic: '/ˈkʌr.ɪdʒ/', type: 'noun', meaning: 'The ability to do something even when you feel afraid.', example: 'It takes courage to try something new.' }
];

function App() {
  const [page, setPage] = useState(getInitialWebPage);
  const [direction, setDirection] = useState(1);
  const [user, setUser] = useState(null);
  const [progress, setProgress] = useState(null);
  const [config, setConfig] = useState({ database: 'demo' });
  const [modal, setModal] = useState(null);
  const [authModal, setAuthModal] = useState(null);
  const [toast, setToast] = useState('');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [fatal, setFatal] = useState('');
  const [game, setGame] = useState(null);
  const [gameActionError, setGameActionError] = useState(null);
  const lastGameActionRef = useRef(null);
  const [wordIndex, setWordIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [selectedAvatar, setSelectedAvatar] = useState(() => safeGetStorage('lingo-avatar', '🌱'));
  const [avatarColor, setAvatarColor] = useState(() => safeGetStorage('lingo-avatar-color', 'lime'));
  const [isEditingName, setIsEditingName] = useState(false);
  const [tempName, setTempName] = useState('');
  const [activeLessonPage, setActiveLessonPage] = useState(null);
  const [confirmLeaveLesson, setConfirmLeaveLesson] = useState(false);
  const [badgeCatalog, setBadgeCatalog] = useState(BADGE_CATALOG);
  const [badgeQueue, setBadgeQueue] = useState([]);
  const [selectedBadgeDetail, setSelectedBadgeDetail] = useState(null);
  const [rewardQueue, setRewardQueue] = useState([]);
  const [claimingRewardId, setClaimingRewardId] = useState(null);
  const [socialOverview, setSocialOverview] = useState(null);
  const [socialPresence, setSocialPresence] = useState(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [friendsSubTab, setFriendsSubTab] = useState('friends');
  const [dismissedInviteId, setDismissedInviteId] = useState('');
  const [pendingChallengeTarget, setPendingChallengeTarget] = useState(null);
  const [notifPrefs, setNotifPrefs] = useState(() => getNotificationPrefs());
  const [notifPermission, setNotifPermission] = useState('prompt');
  const [apkRelease, setApkRelease] = useState(defaultApkManifest);
  const seenBadgeIdsRef = useRef(new Set());

  useEffect(() => {
    if (isNativePlatform()) return;
    let cancelled = false;
    fetch(`/apk-manifest.json?t=${Date.now()}`, { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (!cancelled && data && typeof data.downloadPath === 'string' && typeof data.downloadFilename === 'string') {
          setApkRelease(data);
        }
      })
      .catch(() => { });
    return () => { cancelled = true; };
  }, []);

  const enqueueUnlockedBadges = list => {
    if (!Array.isArray(list) || !list.length) return;
    setBadgeQueue(prev => {
      const existingIds = new Set(prev.map(b => b.id));
      const additions = [];
      for (const item of list) {
        if (!item?.id || existingIds.has(item.id)) continue;
        const catalogMeta = badgeCatalog.find(b => b.id === item.id) || BADGE_CATALOG.find(b => b.id === item.id) || {};
        const merged = { ...catalogMeta, ...item };
        additions.push(merged);
        existingIds.add(item.id);
        seenBadgeIdsRef.current.add(item.id);
        dispatchDeviceNotification({
          uniqueKey: `badge:${item.id}`,
          title: `Badge Unlocked: ${merged.name || 'New Achievement'}!`,
          body: merged.description || 'Check your Profile to view your badge.',
          channel: 'lingo-social',
          category: 'achievements',
          extra: { route: 'profile' }
        }).catch(() => { });
      }
      return additions.length ? [...prev, ...additions] : prev;
    });
  };

  const checkpointStorageKey = username => `lingo-checkpoints:${username || 'guest'}`;

  const mergeCheckpoints = (p) => {
    if (!p) return p;
    return {
      ...p,
      xp: Number(p.xp || 0),
      gems: Number(p.gems || 0),
      checkpoints: Array.isArray(p.checkpoints) ? p.checkpoints : [],
      badges: p.badges || {},
      rewards: p.rewards || {},
      walletLedger: Array.isArray(p.walletLedger) ? p.walletLedger : [],
      certificates: p.certificates || {}
    };
  };
  const applyProgress = (p, username = user?.username, { detectNewBadges = true } = {}) => {
    const merged = mergeCheckpoints(p, username);
    if (merged && detectNewBadges && merged.badges) {
      const newlyEarned = [];
      for (const [id, rec] of Object.entries(merged.badges)) {
        if (!seenBadgeIdsRef.current.has(id)) {
          seenBadgeIdsRef.current.add(id);
          newlyEarned.push({ id, ...rec });
        }
      }
      if (newlyEarned.length) enqueueUnlockedBadges(newlyEarned);
    }
    setProgress(merged);
  };

  async function handleClaimReward(rewardId) {
    if (!rewardId || claimingRewardId) return;
    const uname = user?.username;
    setClaimingRewardId(rewardId);
    try {
      const res = await api('/rewards/' + encodeURIComponent(rewardId) + '/claim', {});
      if (res?.progress) {
        if (Array.isArray(res.newlyUnlockedBadges)) {
          for (const b of res.newlyUnlockedBadges) {
            if (b?.id) seenBadgeIdsRef.current.add(b.id);
          }
        }
        applyProgress(res.progress, uname, { detectNewBadges: false });
        const rwDef = res.reward || REWARD_BY_ID.get(rewardId);
        const primaryBadge = rwDef?.badgeId
          ? (badgeCatalog.find(b => b.id === rwDef.badgeId) || res.newlyUnlockedBadges?.find(b => b.id === rwDef.badgeId) || null)
          : null;
        if (!res.alreadyClaimed && rwDef) {
          const rwEntry = { reward: rwDef, xpAdded: res.xpAdded, gemsAdded: res.gemsAdded, badge: primaryBadge };
          setRewardQueue(prev => [...prev, rwEntry]);
          notifyRewardUnlockedOnDevice(rwEntry).catch(() => { });
        } else if (res.alreadyClaimed) {
          notify('This reward chest has already been claimed.');
        }
      }
    } catch (err) {
      if (user?.demo && (err?.status === 404 || /not found|404/i.test(err?.message || ''))) {
        try {
          const clone = structuredClone(progress || {});
          const res = claimRewardLocal(clone, rewardId);
          for (const b of (res.newlyUnlockedBadges || [])) {
            if (b?.id) seenBadgeIdsRef.current.add(b.id);
          }
          setProgress(clone);
          const rwDef = res.reward || REWARD_BY_ID.get(rewardId);
          const primaryBadge = rwDef?.badgeId
            ? (badgeCatalog.find(b => b.id === rwDef.badgeId) || res.newlyUnlockedBadges?.find(b => b.id === rwDef.badgeId) || null)
            : null;
          if (!res.alreadyClaimed && rwDef) {
            const rwEntry = { reward: rwDef, xpAdded: res.xpAdded, gemsAdded: res.gemsAdded, badge: primaryBadge };
            setRewardQueue(prev => [...prev, rwEntry]);
            notifyRewardUnlockedOnDevice(rwEntry).catch(() => { });
          }
        } catch (localErr) {
          notify(localErr?.message || 'Finish the required lessons to unlock this reward.');
        }
      } else {
        notify(err?.message || 'Unable to claim reward yet.');
      }
    } finally {
      setClaimingRewardId(null);
    }
  }

  const token = useRef(safeGetStorage('lingo-token'));
  const toastTimer = useRef();
  const touch = useRef(null);
  const word = words[wordIndex];

  const notify = m => {
    setToast(m);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 3500);
  };

  const isNative = isNativeUI();

  async function api(url, body, method, opts = {}) {
    return requestApi(url, { body, method, token: token.current, ...opts });
  }

  const adopt = d => {
    clearUserScopedCaches();
    token.current = d.token;
    try { localStorage.setItem('lingo-token', d.token); } catch { }
    try { localStorage.removeItem('lingo-custom-name'); } catch { }
    const customName = d.user?.username ? safeGetStorage(customNameStorageKey(d.user.username)) : null;
    if (customName && d.user) {
      d.user.name = customName;
    }
    setUser(d.user);
    if (d.user?.avatar) setSelectedAvatar(d.user.avatar);
    if (d.user?.avatarColor) setAvatarColor(d.user.avatarColor);
    const mergedProg = mergeCheckpoints(d.progress, d.user?.username);
    seenBadgeIdsRef.current = new Set(Object.keys(mergedProg?.badges || {}));
    setProgress(mergedProg);
    setSocialOverview(null);
    setSocialPresence(null);
    setBadgeQueue([]);
    setSelectedBadgeDetail(null);
    setRewardQueue([]);
    setPendingChallengeTarget(null);
    setDismissedInviteId('');
    setNotifOpen(false);
    setIsEditingName(false);
    setTempName('');
    setGame(null);
    setActiveLessonPage(null);
    setAuthModal(null);
    if (Array.isArray(d.newlyUnlockedBadges) && d.newlyUnlockedBadges.length) {
      enqueueUnlockedBadges(d.newlyUnlockedBadges);
    }
    try {
      localStorage.removeItem('lingo-game');
      localStorage.removeItem('lingo-solo');
    } catch { }
    if (!d.user?.mustChangePassword) {
      refreshSocial(d.user?.username).catch(() => { });
    }
  };

  async function refreshSocial(explicitUsername = null) {
    if (!token.current) return null;
    try {
      const ov = await api('/social/overview');
      setSocialOverview(ov);
      const activeUsername = explicitUsername || ov?.me?.username || user?.username;
      if (activeUsername && ov?.notifications?.length) {
        deliverAppNotificationsToDevice(ov.notifications, activeUsername).catch(() => { });
      }
      return ov;
    } catch {
      return null;
    }
  }

  function handleJoinGameFromInvite(joinedGame, meta = {}) {
    if (!joinedGame?.code) return;
    setGameActionError(null);
    lastGameActionRef.current = null;
    setGame(joinedGame);
    safeSetStorage('lingo-game', joinedGame.code);
    setModal(null);
    setNotifOpen(false);
    navigate('games');
    notify('Joined game lobby!');
    notifyChallengeAcceptedOnDevice({
      senderName: meta.senderName || joinedGame.host || 'Friend',
      topic: joinedGame.topic || 'English Match',
      gameCode: joinedGame.code
    }).catch(() => { });
    refreshSocial().catch(() => { });
  }

  function handleChallengeFriend(friend) {
    if (!friend?.username) return;
    if (game?.status === 'finished') {
      setGame(null);
      safeRemoveStorage('lingo-game');
    }
    setPendingChallengeTarget(friend);
    setModal(null);
    navigate('games');
    notify(`Choose CEFR level & topic to challenge ${friend.name || friend.username}!`);
  }

  async function handleEnableDeviceAlerts() {
    const granted = await requestDeviceNotificationPermission();
    const state = await getDeviceNotificationPermissionState();
    setNotifPermission(state);
    if (granted) {
      const next = saveNotificationPrefs({ ...notifPrefs, enabled: true });
      setNotifPrefs(next);
      if (user && progress) await syncDailyDeviceReminders({ user, progress });
      notify('Phone notifications & daily reminders enabled!');
    } else {
      notify('Notification permission was not granted on this device.');
    }
  }

  async function handleUpdateNotifPrefs(next) {
    const saved = saveNotificationPrefs(next);
    setNotifPrefs(saved);
    if (saved.enabled && notifPermission !== 'granted') {
      const granted = await requestDeviceNotificationPermission().catch(() => false);
      const state = await getDeviceNotificationPermissionState().catch(() => 'prompt');
      setNotifPermission(state);
      if (!granted) return;
    }
    if (user && progress) {
      await syncDailyDeviceReminders({ user, progress }).catch(() => { });
    }
  }

  async function handleSendTestAlert() {
    const res = await sendTestDeviceNotification({ user, progress });
    const state = await getDeviceNotificationPermissionState();
    setNotifPermission(state);
    if (res.ok) notify('Test notification sent to your status bar!');
    else notify('Allow notification permissions in device settings to test status-bar alerts.');
  }

  async function handleQuickRespondGameInvite(invId, action) {
    try {
      const invObj = socialPresence?.latestGameInvite?.id === invId
        ? socialPresence.latestGameInvite
        : socialOverview?.gameInvitations?.find(x => x.id === invId);
      const res = await api(`/games/invites/${encodeURIComponent(invId)}/respond`, { action });
      if (action === 'accept' && res?.game) {
        handleJoinGameFromInvite(res.game, { senderName: invObj?.senderName });
      } else {
        setDismissedInviteId(invId);
        notify('Challenge declined.');
      }
      refreshSocial().catch(() => { });
    } catch (e) {
      notify(e.message || 'Unable to respond to challenge.');
      refreshSocial().catch(() => { });
    }
  }

  async function initialize() {
    try {
      setLoading(true);
      setFatal('');
      const c = await api('/config').catch(() => ({ database: 'demo' }));
      setConfig(c);
      let d;
      if (token.current) {
        try {
          d = await api('/me');
        } catch (e) {
          if (e.status !== 401) throw e;
          token.current = null;
          safeRemoveStorage('lingo-token');
        }
      }
      if (d) {
        safeRemoveStorage('lingo-custom-name');
        const customName = d.user?.username ? safeGetStorage(customNameStorageKey(d.user.username)) : null;
        if (customName && d.user) {
          d.user.name = customName;
        }
        setUser(d.user);
        if (d.user?.avatar) setSelectedAvatar(d.user.avatar);
        if (d.user?.avatarColor) setAvatarColor(d.user.avatarColor);
        const mergedProg = mergeCheckpoints(d.progress, d.user?.username);
        const existingBadgeIds = new Set(Object.keys(mergedProg?.badges || {}));
        const backfilled = Array.isArray(d.newlyUnlockedBadges) ? d.newlyUnlockedBadges : [];
        for (const b of backfilled) existingBadgeIds.delete(b.id);
        seenBadgeIdsRef.current = existingBadgeIds;
        setProgress(mergedProg);
        if (backfilled.length) enqueueUnlockedBadges(backfilled);
        if (!d.user?.mustChangePassword) {
          api('/badges')
            .then(res => {
              if (Array.isArray(res?.badges) && res.badges.length) setBadgeCatalog(res.badges);
            })
            .catch(() => { });
          refreshSocial(d.user?.username).catch(() => { });
          fetchWithSWR('practice:catalog', () => api('/practice/catalog'), {
            maxAgeMs: 10 * 60 * 1000,
            staleWhileRevalidate: true
          }).catch(() => { });
          const nextWarmLesson = lessons.find(l => !(mergedProg?.completed || []).includes(l.id)) || lessons[0];
          if (nextWarmLesson?.id) {
            fetchWithSWR(
              `lesson:${nextWarmLesson.id}`,
              () => api('/curriculum/lessons/' + encodeURIComponent(nextWarmLesson.id)),
              { maxAgeMs: 15 * 60 * 1000, staleWhileRevalidate: true }
            ).catch(() => { });
          }
        }
        try {
          const params = new URLSearchParams(window.location.search);
          if (params.get('invite')) {
            setFriendsSubTab('find');
            setPage('friends');
          }
        } catch { }
        const soloStored = safeGetStorage('lingo-solo');
        if (soloStored) {
          try {
            const sg = await api('/games/solo');
            if (sg) setGame(sg);
            else safeRemoveStorage('lingo-solo');
          } catch {
            safeRemoveStorage('lingo-solo');
          }
        } else {
          const code = safeGetStorage('lingo-game');
          if (code) {
            try {
              setGame(await api('/games/' + code));
            } catch {
              safeRemoveStorage('lingo-game');
            }
          }
        }
      } else {
        setUser(null);
        setProgress(null);
        setGame(null);
      }
    } catch (e) {
      setFatal(e.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleStartDemo() {
    try {
      setBusy(true);
      const d = await api('/auth/demo', {});
      adopt(d);
      notify('Welcome to Lingo! Your journey begins.');
    } catch (e) {
      setAuthModal('signup');
      notify(e.message || 'Please create an account to start.');
    } finally {
      setBusy(false);
    }
  }

  function resetClientSessionState({ clearName = false } = {}) {
    const prevUsername = user?.username;
    token.current = null;
    clearUserScopedCaches();
    try {
      localStorage.removeItem('lingo-token');
      localStorage.removeItem('lingo-game');
      localStorage.removeItem('lingo-solo');
      localStorage.removeItem('lingo-custom-name');
      if (clearName && prevUsername) {
        localStorage.removeItem(customNameStorageKey(prevUsername));
      }
    } catch { }
    seenBadgeIdsRef.current = new Set();
    setModal(null);
    setAuthModal(null);
    setUser(null);
    setProgress(null);
    setGame(null);
    setActiveLessonPage(null);
    setSocialOverview(null);
    setSocialPresence(null);
    setBadgeQueue([]);
    setSelectedBadgeDetail(null);
    setRewardQueue([]);
    setPendingChallengeTarget(null);
    setDismissedInviteId('');
    setNotifOpen(false);
    setIsEditingName(false);
    setTempName('');
    setSelectedAvatar('🌱');
    setAvatarColor('lime');
  }

  async function handleExitDemo() {
    try {
      await api('/auth/logout', {});
    } catch { }
    resetClientSessionState({ clearName: true });
    notify('Exited demo mode.');
  }

  useEffect(() => {
    initialize();
    if (isNativePlatform()) {
      import('@capacitor/status-bar').then(({ StatusBar, Style }) => {
        StatusBar.setStyle({ style: Style.Light }).catch(() => { });
        StatusBar.setBackgroundColor({ color: '#faf8f0' }).catch(() => { });
        StatusBar.setOverlaysWebView({ overlay: false }).catch(() => { });
      }).catch(() => { });
    }
    return () => clearTimeout(toastTimer.current);
  }, []);

  useEffect(() => {
    if (!modal && !authModal && !activeLessonPage) return;
    const previous = document.activeElement;
    const frame = requestAnimationFrame(() =>
      document.querySelector('.modal input, .modal button')?.focus()
    );
    const handler = e => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (confirmLeaveLesson) setConfirmLeaveLesson(false);
        else if (authModal) setAuthModal(null);
        else if (activeLessonPage) setConfirmLeaveLesson(true);
        else if (modal) setModal(null);
        return;
      }
      const dialog = document.querySelector('.modal');
      if (!dialog) return;
      if (e.key === 'Tab') {
        const nodes = [...dialog.querySelectorAll('button:not(:disabled),input,select,[tabindex="0"]')].filter(el => el.offsetParent !== null);
        const first = nodes[0], last = nodes[nodes.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener('keydown', handler);
    const before = document.body.style.overflow;
    if (modal || authModal) document.body.style.overflow = 'hidden';
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('keydown', handler);
      document.body.style.overflow = before;
      previous?.focus();
    };
  }, [modal, authModal, activeLessonPage, confirmLeaveLesson]);

  function navigate(next) {
    if (next === page) return;
    if (isNative && game && next !== 'games') {
      notify('Leave or finish the current game before switching tabs.');
      return;
    }
    setDirection(pages.indexOf(next) > pages.indexOf(page) ? 1 : -1);
    setPage(next);
    setSearch('');
    if (!isNative && typeof window !== 'undefined') {
      const targetHash = '#' + next;
      if (window.location.hash !== targetHash) {
        try {
          window.history.pushState({ page: next }, '', targetHash);
        } catch {
          window.location.hash = targetHash;
        }
      }
    }
  }

  useEffect(() => {
    if (isNative || typeof window === 'undefined') return;
    const syncFromHash = () => {
      const raw = window.location.hash.replace(/^#\/?/, '').trim().toLowerCase();
      if (pages.includes(raw) && raw !== page) {
        setDirection(pages.indexOf(raw) > pages.indexOf(page) ? 1 : -1);
        setPage(raw);
      }
    };
    window.addEventListener('hashchange', syncFromHash);
    window.addEventListener('popstate', syncFromHash);
    return () => {
      window.removeEventListener('hashchange', syncFromHash);
      window.removeEventListener('popstate', syncFromHash);
    };
  }, [isNative, page]);

  useEffect(() => {
    if (isNative || typeof document === 'undefined') return;
    if (!user || !progress) {
      document.title = 'Lingo — A little English, every day';
      return;
    }
    if (activeLessonPage) {
      document.title = activeLessonPage.title ? `${activeLessonPage.title} — Lingo` : 'Lesson — Lingo';
      return;
    }
    const labels = {
      home: 'Home',
      learn: 'Learn',
      friends: 'Friends',
      practice: 'Practice',
      games: 'Play',
      profile: 'Profile',
      reminders: 'Reminders'
    };
    document.title = `Lingo — ${labels[page] || 'Learn English'}`;
  }, [isNative, user, progress, page, activeLessonPage]);

  useEffect(() => {
    const handler = e => {
      const target = e.target;
      const isEditable = target && (
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) ||
        target.isContentEditable ||
        target.getAttribute?.('role') === 'textbox'
      );
      if (isEditable || modal || authModal || activeLessonPage || notifOpen || (page === 'games' && game)) return;
      if (document.querySelector('.modal, dialog[open], .social-modal-overlay, .confirm-leave-overlay, .lesson-preview-modal')) return;
      const baseIdx = navPages.indexOf(page === 'reminders' ? 'profile' : page);
      const i = baseIdx >= 0 ? baseIdx : 0;
      if (e.key === 'ArrowRight') navigate(navPages[(i + 1) % navPages.length]);
      if (e.key === 'ArrowLeft') navigate(navPages[(i + navPages.length - 1) % navPages.length]);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [page, modal, authModal, activeLessonPage, notifOpen, game]);

  useEffect(() => {
    if (!game || game.status === 'finished') return;
    let cancel = false;
    let inFlight = false;
    const update = async () => {
      if (inFlight || cancel) return;
      inFlight = true;
      try {
        const endpoint = game.mode === 'solo' ? '/games/solo' : '/games/' + game.code;
        const g = await api(endpoint);
        if (!cancel) setGame(g);
      } catch (e) {
        if (!cancel) {
          if (e.status === 404) {
            notify(e.message || 'Game room is no longer available.');
            setGame(null);
            safeRemoveStorage(game.mode === 'solo' ? 'lingo-solo' : 'lingo-game');
          } else {
            console.warn('Transient polling error:', e);
          }
        }
      } finally {
        inFlight = false;
      }
    };
    const i = setInterval(update, 1200);
    let countdownTimer = null;
    if (game.status === 'countdown' && game.countdownDeadline) {
      const clockOffset = (game.serverTime && game.clientReceivedAt)
        ? (game.serverTime - game.clientReceivedAt)
        : 0;
      const msUntilEnd = Math.max(50, game.countdownDeadline - (Date.now() + clockOffset) + 120);
      countdownTimer = setTimeout(update, msUntilEnd);
    }
    return () => {
      cancel = true;
      clearInterval(i);
      if (countdownTimer) clearTimeout(countdownTimer);
    };
  }, [game?.code, game?.mode, game?.status, game?.countdownDeadline]);

  useEffect(() => {
    if (!user) {
      setSocialOverview(null);
      setSocialPresence(null);
      return;
    }
    let cancelled = false;
    let inFlight = false;
    let lastOverviewAt = 0;
    let lastUnread = -1;
    let lastInviteId = null;

    const pullOverview = async () => {
      try {
        const ov = await api('/social/overview');
        lastOverviewAt = Date.now();
        if (!cancelled) {
          lastUnread = ov?.unreadCount || 0;
          lastInviteId = ov?.gameInvitations?.[0]?.id || null;
          setSocialOverview(ov);
          if (ov?.notifications?.length) {
            deliverAppNotificationsToDevice(ov.notifications, user.username).catch(() => { });
          }
        }
      } catch { }
    };

    const syncSocial = async (forceOverview = false) => {
      if (cancelled || inFlight) return;
      if (typeof document !== 'undefined' && document.hidden && !forceOverview) return;
      inFlight = true;
      try {
        if (forceOverview || page === 'friends' || (Date.now() - lastOverviewAt) > 15000) {
          await pullOverview();
        } else {
          const pres = await api('/social/presence', {});
          if (!cancelled) {
            setSocialPresence(pres);
            const curUnread = pres?.unreadCount || 0;
            const curInviteId = pres?.latestGameInvite?.id || null;
            if ((lastUnread >= 0 && curUnread > lastUnread) || (curInviteId && curInviteId !== lastInviteId)) {
              await pullOverview();
            } else {
              lastUnread = curUnread;
              lastInviteId = curInviteId;
            }
          }
        }
      } catch { }
      finally {
        inFlight = false;
      }
    };

    syncSocial(true);
    const pollMs = isNative ? 3500 : 6000;
    const timer = setInterval(() => syncSocial(false), pollMs);
    const onResume = () => {
      if (typeof document === 'undefined' || !document.hidden) {
        syncSocial(true);
      }
    };
    window.addEventListener('focus', onResume);
    document.addEventListener('visibilitychange', onResume);
    return () => {
      cancelled = true;
      clearInterval(timer);
      window.removeEventListener('focus', onResume);
      document.removeEventListener('visibilitychange', onResume);
    };
  }, [user?.username, page, isNative]);

  useEffect(() => {
    if (!user) return;
    ensureDeviceNotificationSetup({
      onAction: extra => {
        if (extra?.route === 'friends') navigate('friends');
        else if (extra?.route === 'games') navigate('games');
        else if (extra?.route === 'profile') navigate('profile');
        else if (extra?.route === 'practice') navigate('practice');
        else if (extra?.route === 'learn') navigate('learn');
      }
    }).then(state => {
      setNotifPermission(state);
      if (state === 'granted' && user && progress) {
        syncDailyDeviceReminders({ user, progress }).catch(() => { });
      }
    }).catch(() => { });
    getDeviceNotificationPermissionState().then(setNotifPermission).catch(() => { });
  }, [user?.username]);

  useEffect(() => {
    if (!user || !progress) return;
    syncDailyDeviceReminders({ user, progress }).catch(() => { });
  }, [
    user?.username,
    user?.name,
    progress?.completed?.length,
    progress?.streak,
    progress?.todayWords,
    progress?.goal,
    progress?.xp,
    notifPrefs.enabled,
    notifPrefs.journeyHour,
    notifPrefs.journeyMinute,
    notifPrefs.motivationHour,
    notifPrefs.motivationMinute,
    notifPrefs.categories?.dailyJourney,
    notifPrefs.categories?.dailyMotivation
  ]);

  async function updateGoal(goal) {
    const prev = progress;
    setProgress(p => (p ? { ...p, goal } : p));
    setModal(null);
    notify('Daily goal updated. You’ve got this!');
    try {
      setProgress(await api('/progress/goal', { goal }));
    } catch (e) {
      if (prev) setProgress(prev);
      notify(e.message);
    }
  }

  async function saveWord(w = word.word) {
    const prev = progress;
    const exists = (progress?.saved || []).includes(w);
    const optimisticSaved = exists
      ? (progress?.saved || []).filter(item => item !== w)
      : [...(progress?.saved || []), w];
    setProgress(p => (p ? { ...p, saved: optimisticSaved } : p));
    notify(!exists ? 'Added to your word library!' : 'Removed from your library.');
    try {
      const res = await api('/progress/word', { word: w });
      const { newlyUnlockedBadges, ...p } = res || {};
      applyProgress(p);
      if (Array.isArray(newlyUnlockedBadges) && newlyUnlockedBadges.length) {
        enqueueUnlockedBadges(newlyEarnedWithMeta(newlyUnlockedBadges));
      }
    } catch (e) {
      if (prev) setProgress(prev);
      notify(e.message);
    }
  }

  function newlyEarnedWithMeta(list) {
    return (list || []).map(item => ({
      ...(badgeCatalog.find(b => b.id === item.id) || {}),
      ...item
    }));
  }

  function speak(w = word.word) {
    speakEnglishText(w, {
      rate: 0.8,
      onUnavailable: () => notify(`Pronunciation: “${w}”`)
    });
  }

  const nextPathItem = getNextIncompletePathItem(progress?.completed || [], progress?.checkpoints || []);
  const activeLesson = nextPathItem
    ? (nextPathItem.isCheckpoint
      ? nextPathItem
      : (lessons.find(l => l.id === (nextPathItem.realLessonId || nextPathItem.id)) || nextPathItem))
    : (lessons[0] || null);
  const activeRealLessonId = activeLesson && !activeLesson.isCheckpoint
    ? (activeLesson.realLessonId || activeLesson.id)
    : null;
  const activeLessonNumber = activeRealLessonId
    ? lessons.findIndex(l => l.id === activeRealLessonId) + 1
    : 0;
  const continueLabel = activeLesson?.isCheckpoint
    ? 'Start final assessment'
    : `Continue Lesson ${activeLessonNumber || ((progress?.completed || []).length + 1)}`;
  const activePathContext = activeLesson
    ? getPathContextForItem(activeRealLessonId || activeLesson.id)
    : null;
  const continueTag = activePathContext?.section?.sectionNumber
    ? `SECTION ${activePathContext.section.sectionNumber}`
    : 'CONTINUE';

  function openLesson(l) {
    if (!l) return;
    if (l.isCheckpoint) {
      const info = getCheckpointUnitLessons(l.id);
      const prereqs = info?.precedingRealIds || [];
      if (!prereqs.every(id => progress.completed.includes(id))) {
        notify('Complete all lessons in this unit to unlock the milestone.');
        return;
      }
      setConfirmLeaveLesson(false);
      setModal(null);
      setActiveLessonPage(l);
      window.scrollTo?.(0, 0);
      return;
    }

    const idx = lessons.indexOf(l);
    if (idx > 0 && !progress.completed.includes(lessons[idx - 1].id)) {
      notify('Finish the previous level to unlock this one.');
      return;
    }
    const prevCheckpoint = getPrecedingCheckpointForLesson(l.id);
    const doneCheckpoints = progress?.checkpoints || [];
    if (prevCheckpoint && !doneCheckpoints.includes(prevCheckpoint.id) && !progress.completed.includes(prevCheckpoint.id) && !progress.completed.includes(l.id)) {
      const cpInfo = getCheckpointUnitLessons(prevCheckpoint.id);
      const cpPrereqs = cpInfo?.precedingRealIds || [];
      if (!cpPrereqs.every(id => progress.completed.includes(id))) {
        notify(`Complete all lessons in ${cpInfo?.unit?.title || 'this unit'} to unlock ${prevCheckpoint.title}.`);
        return;
      }
      notify(`Finish ${prevCheckpoint.title} to unlock this lesson.`);
      setConfirmLeaveLesson(false);
      setModal(null);
      setActiveLessonPage(prevCheckpoint);
      window.scrollTo?.(0, 0);
      return;
    }
    setConfirmLeaveLesson(false);
    setModal(null);
    setActiveLessonPage(l);
    window.scrollTo?.(0, 0);
  }

  async function completeCheckpoint(checkpointId, submissions) {
    const res = await api('/progress/checkpoint', { checkpointId, submissions });
    if (res?.progress) {
      try {
        localStorage.setItem(checkpointStorageKey(user?.username), JSON.stringify(res.progress.checkpoints || []));
      } catch { }
      applyProgress(res.progress, user?.username, { detectNewBadges: true });
    }
    return res;
  }

  async function createGame(settings) {
    setBusy(true);
    try {
      if (settings.metadata?.mode === 'solo' || settings.mode === 'solo') {
        const g = await api('/games/solo', settings, undefined, { timeoutMs: 30000 });
        setGame(g);
        safeSetStorage('lingo-solo', 'true');
        notify('Solo challenge starting in 10 seconds!');
      } else {
        const g = await api('/games', settings, undefined, { timeoutMs: 30000 });
        let finalGame = g;
        let invitedMsg = 'Your room is ready. Invite a friend!';
        if (pendingChallengeTarget?.username) {
          try {
            await api('/games/' + encodeURIComponent(g.code) + '/invite', {
              mode: 'selected',
              usernames: [pendingChallengeTarget.username]
            });
            invitedMsg = `Room ready & challenge sent to ${pendingChallengeTarget.name || pendingChallengeTarget.username}!`;
            finalGame = await api('/games/' + encodeURIComponent(g.code)).catch(() => g);
            notifyChallengeSentOnDevice({
              targetNames: [pendingChallengeTarget.name || pendingChallengeTarget.username],
              topic: finalGame.topic || settings.topic || 'English Match',
              gameCode: finalGame.code
            }).catch(() => { });
            refreshSocial(user?.username).catch(() => { });
          } catch (invErr) {
            invitedMsg = invErr?.message || invitedMsg;
          }
          setPendingChallengeTarget(null);
        }
        setGame(finalGame);
        safeSetStorage('lingo-game', finalGame.code);
        notify(invitedMsg);
      }
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function joinGame(code) {
    setBusy(true);
    try {
      const g = await api('/games/join', { code });
      setGame(g);
      safeSetStorage('lingo-game', g.code);
      notify('You’re in! Welcome to the game.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function gameAction(action, body = {}) {
    if (busy && action === 'leave') return null;
    if (action !== 'leave') {
      lastGameActionRef.current = { action, body };
    }
    setGameActionError(null);
    setBusy(true);
    try {
      const endpoint = game.mode === 'solo' ? '/games/solo/' + action : '/games/' + game.code + '/' + action;
      const g = await api(endpoint, body);
      if (action === 'leave') {
        lastGameActionRef.current = null;
        setGameActionError(null);
        setGame(null);
        safeRemoveStorage(game.mode === 'solo' ? 'lingo-solo' : 'lingo-game');
      } else {
        setGame(g);
      }
      return g;
    } catch (e) {
      if (action === 'leave') {
        lastGameActionRef.current = null;
        setGameActionError(null);
        setGame(null);
        safeRemoveStorage(game.mode === 'solo' ? 'lingo-solo' : 'lingo-game');
      } else {
        const message = e?.message || 'Unable to complete action. Please try again.';
        setGameActionError({ action, message, at: Date.now() });
        notify(message);
      }
      return null;
    } finally {
      setBusy(false);
    }
  }

  function retryGameAction() {
    const last = lastGameActionRef.current;
    if (!last || !game) return null;
    return gameAction(last.action, last.body);
  }

  async function copyCode() {
    const ok = await copyTextReliably(game.code);
    notify(ok ? 'Game code copied!' : 'Your game code is ' + game.code);
  }

  const headings = {
    home: ['Your little corner of learning', 'Dashboard'],
    learn: ['Small steps. Big possibilities.', 'Let’s learn'],
    friends: ['Connect, squad up & challenge', 'Friends & Communities'],
    practice: ['Listening, Speaking & AI Practice', 'Practice Lab'],
    games: ['A little friendly competition', 'Play & learn'],
    profile: ['Your space, stats & badges', 'My Profile'],
    reminders: ['Phone status-bar alerts & daily reminders', 'Reminders & Alerts']
  };

  const socialUnreadCount = socialPresence
    ? Math.max(socialPresence.unreadCount || 0, socialPresence.socialBadgeCount || 0)
    : (
      (socialOverview?.unreadCount || 0) +
      (socialOverview?.incomingRequests?.length || 0) +
      (socialOverview?.communityInvitations?.length || 0) +
      (socialOverview?.gameInvitations?.length || 0)
    );
  const liveGameInvite = (
    socialPresence?.latestGameInvite ||
    socialOverview?.gameInvitations?.[0] ||
    null
  );
  const dailyReminders = useMemo(
    () => (user && progress ? buildPersonalizedDailyReminders({ user, progress }) : null),
    [
      user?.username,
      user?.name,
      progress?.completed?.length,
      progress?.checkpoints?.length,
      progress?.streak,
      progress?.todayWords,
      progress?.goal,
      progress?.xp,
      progress?.gems
    ]
  );

  if (loading) {
    return (
      <div className="loading-screen">
        <div className="loading-content">
          <div className="brand">
            <Sprout size={36} />
            <span>lingo<span className="brand-dot">.</span></span>
          </div>
          {fatal ? (
            <div className="loading-error">
              <p>{fatal}</p>
              <button className="button dark" onClick={initialize}>Try again</button>
              <small>If you’ve configured Supabase, run the provided schema first.</small>
            </div>
          ) : (
            <div className="loading-body">
              <Loader2 className="spin" size={36} />
              <p>Getting your happy place ready…</p>
            </div>
          )}
        </div>
      </div>
    );
  }

  // SCREEN 1: WELCOME & ONBOARDING (Matches Screenshot 1)
  if (!user || !progress) {
    return (
      <div className="unauth-screen">
        <div className="welcome-screen-container">
          {/* Top Bar with Lingo wordmark and Skip button */}
          <div className="welcome-top-bar">
            <div className="welcome-brand">
              <Sprout size={32} />
              <span>lingo<span className="brand-dot">.</span></span>
            </div>
            <button className="welcome-skip-btn" onClick={handleStartDemo} disabled={busy}>
              Skip
            </button>
          </div>

          {/* Heading */}
          <h1 className="welcome-headline">
            A little practice <br />
            <span className="highlight-green">a brighter you.</span>
          </h1>

          {/* Subtitle */}
          <p className="welcome-subtitle">
            Learn English through fun lessons, real conversations and friendly games.
          </p>

          {/* Floating Badge */}
          <div className="welcome-badge-float">
            Small steps.<br />Big possibilities.
          </div>

          {/* Hero Artwork with Countryside Path & Walking Sprout Mascot */}
          <div className="welcome-hero-art">
            <BookArt />
            <div className="welcome-mascot-walking">
              <Mascot pose="walk" size={105} />
            </div>
          </div>

          {/* Primary CTA Button */}
          <button
            className="welcome-get-started-btn button dark"
            onClick={handleStartDemo}
            disabled={busy}
          >
            <span>{busy ? 'Getting ready…' : 'Get started'}</span>
            <ArrowRight size={18} />
          </button>

          {/* Divider */}
          <div className="welcome-divider-row">
            <span>or continue with</span>
          </div>

          {/* Social Auth Pills */}
          <div className="welcome-social-row">
            <button className="social-pill-btn" onClick={() => setAuthModal('signup')}>
              <svg width="18" height="18" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.8-2.4 3.65v3.05h3.9c2.28-2.1 3.645-5.18 3.645-9.14z" />
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.9-3.05c-1.08.72-2.45 1.16-4.03 1.16-3.1 0-5.73-2.09-6.67-4.9H1.3v3.14C3.28 21.23 7.35 24 12 24z" />
                <path fill="#FBBC05" d="M5.33 14.3c-.24-.72-.38-1.49-.38-2.3s.14-1.58.38-2.3V6.56H1.3C.47 8.2 0 10.04 0 12s.47 3.8 1.3 5.44l4.03-3.14z" />
                <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.35 0 3.28 2.77 1.3 6.56l4.03 3.14c.94-2.81 3.57-4.95 6.67-4.95z" />
              </svg>
              <span>Google</span>
            </button>
            <button className="social-pill-btn" onClick={() => setAuthModal('signup')}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.37c.62-.75 1.04-1.8 0.92-2.85-.9.04-1.99.6-2.64 1.36-.58.67-1.09 1.74-.95 2.77 1 .08 2.04-.52 2.67-1.28z" />
              </svg>
              <span>Apple</span>
            </button>
            <button className="social-pill-btn" onClick={() => setAuthModal('signup')}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="2" y="4" width="20" height="16" rx="2" />
                <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
              </svg>
              <span>Email</span>
            </button>
          </div>

          {/* Already have an account? Sign in */}
          <div className="welcome-signin-link">
            Already have an account?
            <button type="button" onClick={() => setAuthModal('login')}>
              Sign in
            </button>
          </div>

          {!isNative && (
            <div style={{ marginTop: '12px', display: 'flex', justifyContent: 'center' }}>
              <a
                href={`${apkRelease?.downloadPath || '/lingo.apk'}?v=${apkRelease?.sha256 ? apkRelease.sha256.slice(0, 12) : (apkRelease?.versionCode || 1)}`}
                download={apkRelease?.downloadFilename || 'lingo.apk'}
                className="social-pill-btn"
                style={{ textDecoration: 'none', width: 'auto', padding: '10px 18px', gap: '8px' }}
                aria-label="Download Android app"
              >
                <Download size={16} />
                <span>Download Android App (v{apkRelease?.versionName || '1.0'})</span>
              </a>
            </div>
          )}
        </div>

        {/* Modal when user chooses to login or sign up */}
        {authModal && (
          <div className="modal-overlay" onMouseDown={e => { if (e.target === e.currentTarget) setAuthModal(null); }}>
            <div className="modal" role="dialog" aria-modal="true">
              <button className="modal-close icon-button" onClick={() => setAuthModal(null)} aria-label="Close dialog">
                <X size={20} />
              </button>
              <Auth api={api} adopt={adopt} close={() => setAuthModal(null)} notify={notify} initialMode={authModal} isDemoActive={false} />
            </div>
          </div>
        )}

        {toast && (
          <div className="toast" role="status">
            <CheckCircle2 size={18} />
            {toast}
            <button onClick={() => setToast('')} aria-label="Dismiss notification"><X size={15} /></button>
          </div>
        )}
      </div>
    );
  }

  // LOGGED IN APP SHELL
  if (activeLessonPage) {
    return (
      <div className={isNative ? 'app-shell' : 'app-shell web-focus-mode'}>
        <div className="workspace lesson-page-workspace">
          <div className="lesson-page-screen">
            <div className="lesson-page-topbar">
              <span className="lesson-page-pill">
                {activeLessonPage.isCheckpoint ? '🏆 Milestone Review' : `📖 ${activeLessonPage.title || 'Lesson'}`}
              </span>
              <button
                type="button"
                className="lesson-page-close-btn icon-button"
                onClick={() => setConfirmLeaveLesson(true)}
                aria-label="Leave lesson"
              >
                <X size={20} />
              </button>
            </div>

            <div className="lesson-page-body">
              <Lesson
                lesson={activeLessonPage}
                api={api}
                updateProgress={applyProgress}
                onCompleteCheckpoint={completeCheckpoint}
                savedWords={progress?.saved || []}
                onSaveWord={saveWord}
                close={() => {
                  setConfirmLeaveLesson(false);
                  setActiveLessonPage(null);
                }}
                next={() => {
                  const nextItem = getNextPathItem(activeLessonPage.id);
                  if (!nextItem) {
                    setActiveLessonPage(null);
                    return;
                  }
                  if (nextItem.isCheckpoint) {
                    setActiveLessonPage(nextItem);
                    window.scrollTo?.(0, 0);
                    return;
                  }
                  const nextReal = lessons.find(r => r.id === (nextItem.realLessonId || nextItem.id));
                  if (nextReal) {
                    setActiveLessonPage(nextReal);
                    window.scrollTo?.(0, 0);
                  } else {
                    setActiveLessonPage(null);
                  }
                }}
                key={activeLessonPage.id}
              />
            </div>

            {confirmLeaveLesson && (
              <div className="confirm-leave-overlay" role="alertdialog" aria-modal="true" aria-labelledby="leave-lesson-title">
                <div className="confirm-leave-card">
                  <div className="confirm-leave-mascot">
                    <Mascot pose="walk" size={64} />
                  </div>
                  <span className="confirm-leave-badge">HEADS UP</span>
                  <h3 id="leave-lesson-title">Leave this lesson?</h3>
                  <p>Your answers for this attempt won’t be saved if you exit now.</p>
                  <div className="confirm-leave-actions">
                    <button
                      type="button"
                      className="button primary full-width"
                      onClick={() => setConfirmLeaveLesson(false)}
                    >
                      Keep learning
                    </button>
                    <button
                      type="button"
                      className="button light full-width"
                      onClick={() => {
                        setConfirmLeaveLesson(false);
                        setActiveLessonPage(null);
                      }}
                    >
                      Leave lesson
                    </button>
                  </div>
                </div>
              </div>
            )}

            {toast && (
              <div className="toast" role="status">
                <CheckCircle2 size={18} />
                {toast}
                <button onClick={() => setToast('')} aria-label="Dismiss notification"><X size={15} /></button>
              </div>
            )}

            {badgeQueue.length > 0 && (
              <BadgeUnlockModal
                badge={badgeQueue[0]}
                queueCount={badgeQueue.length}
                onContinue={() => setBadgeQueue(prev => prev.slice(1))}
                onViewBadge={badge => {
                  setBadgeQueue(prev => prev.slice(1));
                  setActiveLessonPage(null);
                  setSelectedBadgeDetail(badge);
                  navigate('profile');
                }}
              />
            )}

            {rewardQueue.length > 0 && (
              <RewardOpeningModal
                entry={rewardQueue[0]}
                queueCount={rewardQueue.length}
                onContinue={() => setRewardQueue(prev => prev.slice(1))}
              />
            )}
          </div>
        </div>
      </div>
    );
  }

  if (user?.mustChangePassword) {
    return (
      <ForcePasswordChangeScreen
        user={user}
        api={api}
        onSuccess={d => {
          adopt(d);
          notify('Password updated! Your account is now secured.');
        }}
        onSignOut={handleExitDemo}
      />
    );
  }

  const isNonDefaultThemeRoom = Boolean(page === 'games' && game && game.theme && game.theme !== 'default');
  const isWebFocusMode = (!isNative && Boolean(page === 'games' && game)) || isNonDefaultThemeRoom;

  return (
    <div className={isWebFocusMode ? 'app-shell web-focus-mode' : 'app-shell'}>
      {!isNative && !isNonDefaultThemeRoom && (
        <WebSidebar
          page={page}
          navigate={navigate}
          user={user}
          selectedAvatar={selectedAvatar}
          avatarColor={avatarColor}
          socialUnreadCount={socialUnreadCount}
        />
      )}
      <div className="workspace">
        {/* Topbar: Scoped to Home on native mobile, persistent across all tabs on web */}
        {!isNonDefaultThemeRoom && (page === 'home' || !isNative) && (
          <header className="topbar">
            <div className="mobile-brand-mark">
              <Mascot pose="walk" size={32} className="topbar-mascot" />
              <b>Lingo</b>
            </div>
            {!isNative && (
              <div className="web-topbar-title">
                <span className="web-topbar-eyebrow">{headings[page]?.[0] || 'Lingo'}</span>
                <span className="web-topbar-heading">{headings[page]?.[1] || 'Dashboard'}</span>
              </div>
            )}
            <div className="topbar-actions">
              {/* Streak Indicator with Flame */}
              <button className="streak-pill" onClick={() => setModal({ type: 'progress' })} aria-label="View learning streak">
                <Flame size={18} /><b>{progress.streak}</b><span>day streak</span>
              </button>
              {/* XP Pill */}
              <div className="gem-pill" aria-label="Total XP">
                <Zap size={16} fill="currentColor" />
                <b>{progress.xp}</b>
              </div>
              {/* Gems Wallet Pill */}
              <div className="gem-currency-pill" aria-label="Gems balance">
                <Gem size={15} />
                <b>{progress.gems || 0}</b>
              </div>
              {/* Download App Icon (Web Home Header Only) */}
              {!isNative && page === 'home' && (
                <a
                  href={`${apkRelease?.downloadPath || '/lingo.apk'}?v=${apkRelease?.sha256 ? apkRelease.sha256.slice(0, 12) : (apkRelease?.versionCode || 1)}`}
                  download={apkRelease?.downloadFilename || 'lingo.apk'}
                  className="topbar-download-btn"
                  title={
                    apkRelease?.sha256
                      ? `Download Android App v${apkRelease?.versionName || '1.0'} (APK · SHA-256: ${String(apkRelease.sha256).slice(0, 12)}…)`
                      : `Download Android App v${apkRelease?.versionName || '1.0'} (APK)`
                  }
                  aria-label="Download Android app"
                >
                  <Download size={16} />
                </a>
              )}
              {/* Notifications Bell */}
              <button
                type="button"
                className="topbar-bell-btn"
                onClick={() => setNotifOpen(true)}
                aria-label="Notifications"
              >
                <Bell size={16} />
                {socialUnreadCount > 0 && (
                  <span className="topbar-bell-count">{socialUnreadCount > 9 ? '9+' : socialUnreadCount}</span>
                )}
              </button>
              {/* Profile Avatar (Hidden on Mobile App header where Profile lives in bottom dock) */}
              {!isNative && (
                <button className="header-profile" onClick={() => navigate('profile')} aria-label="Account">
                  <span className={`avatar small ${avatarColor}`}>{selectedAvatar}</span>
                  <ChevronDown size={15} />
                </button>
              )}
            </div>
          </header>
        )}

        <main
          className={`app-main ${page === 'home' ? 'home-main' : page === 'learn' ? 'learn-main' : page === 'profile' ? 'profile-main' : 'interior-main'}`}
          onTouchStart={e => {
            if ((isNative && game) || page === 'practice' || page === 'reminders' || e.target.closest('.practice-nav-tabs, .practice-page, .horizontal-scroll, [data-no-swipe]')) {
              touch.current = null;
              return;
            }
            touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
          }}
          onTouchEnd={e => {
            if (!touch.current || modal || (isNative && game) || page === 'practice' || page === 'reminders') return;
            const dx = e.changedTouches[0].clientX - touch.current.x, dy = e.changedTouches[0].clientY - touch.current.y;
            if (Math.abs(dx) > 110 && Math.abs(dx) > Math.abs(dy) * 2.5) {
              const i = navPages.indexOf(page);
              if (i >= 0) {
                navigate(navPages[(i + (dx < 0 ? 1 : navPages.length - 1)) % navPages.length]);
              }
            }
            touch.current = null;
          }}
        >
          {/* Page Heading for non-home views (Preserved for accessibility & titles) */}
          {page !== 'home' && page !== 'learn' && page !== 'reminders' && (
            <div className="page-heading">
              <div>
                <p>{headings[page][0]}</p>
                <h1>{headings[page][1]}<span className="heading-dot">.</span></h1>
              </div>
            </div>
          )}

          <div className={'page-content ' + (direction > 0 ? 'from-right' : 'from-left')} key={page}>
            {/* SCREEN 2: HOME DASHBOARD (Matches Screenshot 2) */}
            {page === 'home' && (
              <div className="dashboard-grid">
                <div className="dashboard-main">
                  {/* 1. Greeting Card with Walking/Waving Mascot */}
                  <div className="dashboard-greeting-card">
                    <div className="greeting-text-block">
                      <div className="greeting-eyebrow">Good morning!</div>
                      <h2 className="greeting-title">Ready to learn today?</h2>
                    </div>
                    <div className="greeting-mascot-peek">
                      <Mascot pose="walk" size={90} />
                    </div>
                  </div>

                  {/* 2. "Your journey" Card */}
                  <div className="journey-summary-card" onClick={() => navigate('learn')}>
                    <div className="journey-icon-wrap">
                      <BookOpen size={22} />
                    </div>
                    <div className="journey-info">
                      <span className="journey-label">Your journey</span>
                      <h4 className="journey-title">Pre-A1 · English Starter</h4>
                      <div className="journey-progress-track">
                        <i style={{ width: `${Math.round(progress.completed.length / lessons.length * 100)}%` }} />
                      </div>
                      <div className="journey-meta">
                        {progress.completed.length} / {lessons.length} lessons · {Math.round(progress.completed.length / lessons.length * 100)}%
                      </div>
                    </div>
                    <ChevronRight size={20} color="#77858d" />
                  </div>

                  {/* 3. 2-Card Stats Row (Streak and XP remain always visible in header pills) */}
                  <div className="stats-row-2">
                    <div className="stat-box book">
                      <div className="stat-box-icon"><BookOpen size={22} /></div>
                      <div className="stat-box-value">{progress.words}</div>
                      <div className="stat-box-label">Words learned</div>
                    </div>
                    <div className="stat-box crown">
                      <div className="stat-box-icon"><Trophy size={22} /></div>
                      <div className="stat-box-value">{progress.gamesWon || 0}</div>
                      <div className="stat-box-label">Games won</div>
                    </div>
                  </div>

                  {/* Friendly iOS Home Screen Tip (Web only, Android APK cut on Web) */}
                  {!isNative && isIOSBrowser() && (
                    <div className="ios-pwa-banner" role="note">
                      <div className="ios-pwa-icon">
                        <Smartphone size={22} />
                      </div>
                      <div className="ios-pwa-text">
                        <h4>Use Lingo like an app on iPhone &amp; iPad</h4>
                        <p>Tap Share in Safari and choose &ldquo;Add to Home Screen&rdquo; for full-screen practice.</p>
                      </div>
                    </div>
                  )}

                  {/* 4. "Continue learning" Section */}
                  <div className="continue-learning-section">
                    <div className="section-header-row">
                      <h3 className="section-header-title">Continue learning</h3>
                      <button className="icon-button" onClick={() => navigate('learn')} aria-label="View all lessons">
                        <ChevronRight size={18} />
                      </button>
                    </div>
                    <div className="continue-learning-card">
                      <div className="continue-card-body">
                        <span className="continue-tag-badge">{continueTag}</span>
                        <h4 className="continue-card-title">{activeLesson?.title || 'The Little Foundations'}</h4>
                        <p className="continue-card-subtitle">{activeLesson?.subtitle || 'Greetings, introduce yourself and simple sentences.'}</p>
                        <button className="continue-btn" onClick={() => openLesson(activeLesson)}>
                          <span>{continueLabel}</span>
                          <ArrowRight size={16} />
                        </button>
                      </div>
                      <div className="continue-mascot-read">
                        <Mascot pose="read" size={95} />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Dashboard Rail */}
                <aside className="dashboard-rail">
                  <section className="goal-card panel">
                    <div className="card-heading">
                      <h3>Your daily little win</h3>
                      <button className="icon-button" onClick={() => setModal({ type: 'goal' })} aria-label="Edit daily goal">
                        <Settings size={16} />
                      </button>
                    </div>
                    {(() => {
                      const safeGoal = Math.max(1, Number(progress.goal) || 10);
                      const safeToday = Math.max(0, Number(progress.todayWords) || 0);
                      return (
                        <>
                          <div className="goal-ring">
                            <svg viewBox="0 0 170 170">
                              <circle cx="85" cy="85" r="69" stroke="#ededdf" strokeWidth="10" fill="none" />
                              <circle
                                cx="85" cy="85" r="69" stroke="#58cc02" strokeWidth="10" fill="none" strokeLinecap="round"
                                strokeDasharray="434"
                                strokeDashoffset={434 * (1 - Math.min(1, safeToday / safeGoal))}
                                transform="rotate(-90 85 85)"
                              />
                            </svg>
                            <div>
                              <span className="goal-emoji">🌱</span>
                              <strong>{Math.min(100, Math.round((safeToday / safeGoal) * 100))}<small>%</small></strong>
                              <span>of your daily goal</span>
                            </div>
                          </div>
                          <p>{safeToday >= safeGoal ? 'You did it! A little win worth celebrating.' : 'A few words today. A more confident you tomorrow.'}</p>
                        </>
                      );
                    })()}
                    <div className="goal-footer">
                      <Target size={15} /><span>{Math.max(1, Number(progress.goal) || 10)} words a day</span>
                      <button onClick={() => setModal({ type: 'goal' })}>Edit goal</button>
                    </div>
                  </section>

                  <section className="word-card purple panel">
                    <div className="word-card-top-header">
                      <div className="word-badge-pill">
                        <Sparkles size={13} />
                        <span>A WORD TO FALL IN LOVE WITH</span>
                      </div>
                      <span className="word-daily-tag">Refreshes daily</span>
                    </div>
                    <div className="word-title">
                      <h3>{word.word}</h3>
                      <button className="word-speak-btn" onClick={() => speak()} aria-label="Hear pronunciation">
                        <Volume2 size={20} />
                      </button>
                    </div>
                    <div className="phonetic-wrap">
                      <span className="phonetic-text">{word.phonetic}</span>
                      <span className="part-of-speech-tag">{word.type}</span>
                    </div>
                    <p className="word-meaning-text">{word.meaning}</p>
                    <div className="word-example-quote">
                      <span className="quote-mark">“</span>
                      <span>{word.example}</span>
                      <span className="quote-mark">”</span>
                    </div>
                    <div className="word-card-actions">
                      <button className="save-word-btn" onClick={() => saveWord()}>
                        <Bookmark size={15} fill={progress.saved.includes(word.word) ? 'currentColor' : 'none'} />
                        <span>{progress.saved.includes(word.word) ? 'Saved in library' : 'Save this word'}</span>
                      </button>
                      <button className="next-word-btn" aria-label="Discover another word" onClick={() => setWordIndex((wordIndex + 1) % words.length)}>
                        <span>Next word</span>
                        <ArrowRight size={15} />
                      </button>
                    </div>
                  </section>

                  <section className="rhythm-card panel">
                    <div className="card-heading">
                      <h3>Your learning rhythm</h3>
                      <span className="pill small-pill">This week</span>
                    </div>
                    <div className="weekly-chart">
                      {Array.from({ length: 7 }, (_, i) => {
                        const d = new Date();
                        d.setDate(d.getDate() - 6 + i);
                        const date = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(d), v = (progress.history || {})[date] || 0;
                        return (
                          <div key={i} className={'chart-day ' + (i === 6 ? 'today' : '')}>
                            <span className="chart-value">{v || ''}</span>
                            <div className="bar-background">
                              <i style={{ height: Math.max(7, Math.min(100, (v / Math.max(1, Number(progress.goal) || 10)) * 100)) + '%' }} className={v ? '' : 'empty'} />
                            </div>
                            <span>{d.toLocaleDateString('en-US', { weekday: 'short' }).slice(0, 1)}</span>
                            {i === 6 && <i className="today-dot" />}
                          </div>
                        );
                      })}
                    </div>
                    <div className="rhythm-footer">
                      <Flame size={17} />
                      <span>{progress.streak ? `${progress.streak}-day streak. Keep your spark alive!` : 'Your next lesson starts a new streak.'}</span>
                    </div>
                  </section>
                </aside>
              </div>
            )}

            {page === 'learn' && (
              <Learn
                progress={progress}
                openLesson={openLesson}
                activeLesson={activeLesson}
                onOpenProgressModal={() => setModal({ type: 'progress' })}
                onClaimReward={handleClaimReward}
                claimingRewardId={claimingRewardId}
                onNotify={notify}
              />
            )}

            {page === 'friends' && (
              <FriendsPage
                api={api}
                user={user}
                notify={notify}
                socialOverview={socialOverview}
                refreshSocial={refreshSocial}
                onOpenNotifications={() => setNotifOpen(true)}
                onChallengeFriend={handleChallengeFriend}
                onJoinGameFromInvite={handleJoinGameFromInvite}
                initialSubTab={friendsSubTab}
              />
            )}

            {page === 'practice' && (
              <PracticeHub progress={progress} updateProgress={applyProgress} api={api} />
            )}

            {page === 'games' && (
              game ? (
                game.mode === 'solo' ? (
                  <SoloGameRoom game={game} user={user} busy={busy} action={gameAction} />
                ) : (
                  <GameRoom
                    game={game}
                    user={user}
                    busy={busy}
                    action={gameAction}
                    actionError={gameActionError}
                    onRetryAction={retryGameAction}
                    onClearActionError={() => setGameActionError(null)}
                    copyCode={copyCode}
                    api={api}
                    notify={notify}
                    socialOverview={socialOverview}
                    refreshSocial={refreshSocial}
                  />
                )
              ) : (
                <Games
                  busy={busy}
                  createGame={createGame}
                  joinGame={joinGame}
                  challengeFriend={pendingChallengeTarget}
                  onClearChallengeFriend={() => setPendingChallengeTarget(null)}
                />
              )
            )}

            {page === 'profile' && (
              <div className="profile-page-view">
                <div className="profile-page-header-bar">
                  <div>
                    <span className="profile-page-eyebrow">YOUR SPACE & ACHIEVEMENTS</span>
                    <h1 className="profile-page-title">My Profile</h1>
                  </div>
                </div>

                {user.demo && (
                  <div className="profile-demo-upgrade-card">
                    <div>
                      <b>Save your progress</b>
                      <p>Create a free account to sync your badges, streaks, and XP across devices.</p>
                    </div>
                    <button type="button" className="button primary compact" onClick={() => setModal({ type: 'auth' })}>
                      Sign up
                    </button>
                  </div>
                )}

                <div className="profile-header-card">
                  <div className="profile-avatar-wrap">
                    <span className={`profile-avatar ${avatarColor}`}>{selectedAvatar}</span>
                  </div>

                  <div className="profile-identity-block">
                    {isEditingName ? (
                      <div className="profile-name-edit-box">
                        <input
                          type="text"
                          value={tempName}
                          onChange={e => setTempName(e.target.value)}
                          placeholder="Your display name"
                          maxLength={30}
                          autoFocus
                          className="profile-name-input"
                        />
                        <div className="profile-name-edit-btns">
                          <button
                            type="button"
                            className="button dark"
                            style={{ padding: '6px 14px', fontSize: '12px' }}
                            onClick={() => {
                              if (tempName.trim()) {
                                const trimmed = tempName.trim();
                                setUser(prev => ({ ...prev, name: trimmed }));
                                try {
                                  localStorage.setItem(customNameStorageKey(user?.username), trimmed);
                                } catch { }
                                api('/social/profile', { name: trimmed }).catch(() => { });
                                setIsEditingName(false);
                                notify('Display name updated!');
                              }
                            }}
                          >
                            <Check size={14} /> Save
                          </button>
                          <button
                            type="button"
                            className="button light"
                            style={{ padding: '6px 14px', fontSize: '12px' }}
                            onClick={() => setIsEditingName(false)}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="profile-name-display-row">
                        <h2>{user.name}</h2>
                        <button
                          type="button"
                          className="profile-edit-name-btn"
                          onClick={() => {
                            setTempName(user.name);
                            setIsEditingName(true);
                          }}
                          aria-label="Edit display name"
                        >
                          <Edit3 size={15} />
                        </button>
                      </div>
                    )}
                    <p className="modal-description">@{user.username} · {user.demo ? 'Demo explorer' : 'English explorer'}</p>
                    {(socialOverview?.me?.lingoId || user.lingoId) && (
                      <div className="profile-lingo-id-row">
                        <span>ID: {socialOverview?.me?.lingoId || user.lingoId}</span>
                        <button
                          type="button"
                          className="profile-lingo-id-copy"
                          onClick={async () => {
                            const id = socialOverview?.me?.lingoId || user.lingoId;
                            try {
                              await navigator.clipboard.writeText(id);
                              notify('Lingo ID copied!');
                            } catch {
                              notify(`Your Lingo ID is ${id}`);
                            }
                          }}
                        >
                          Copy
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Avatar Selection Grid */}
                <div className="profile-custom-box">
                  <span className="profile-box-label">CHOOSE YOUR AVATAR</span>
                  <div className="avatar-pick-grid">
                    {['🌱', '🐻', '🦊', '🦉', '🐧', '🐱', '🐰', '🌟'].map(av => (
                      <button
                        key={av}
                        type="button"
                        className={`avatar-pick-btn ${selectedAvatar === av ? 'active' : ''}`}
                        onClick={() => {
                          setSelectedAvatar(av);
                          safeSetStorage('lingo-avatar', av);
                          api('/social/profile', { avatar: av }).catch(() => { });
                        }}
                      >
                        {av}
                      </button>
                    ))}
                  </div>

                  <span className="profile-box-label" style={{ marginTop: '12px' }}>AVATAR THEME</span>
                  <div className="avatar-color-grid">
                    {[
                      ['lime', '#58cc02'],
                      ['blue', '#1cb0f6'],
                      ['purple', '#ce82ff'],
                      ['yellow', '#ffc800'],
                      ['coral', '#ff4b4b']
                    ].map(([col, hex]) => (
                      <button
                        key={col}
                        type="button"
                        className={`avatar-color-dot ${avatarColor === col ? 'active' : ''}`}
                        style={{ background: hex }}
                        onClick={() => {
                          setAvatarColor(col);
                          safeSetStorage('lingo-avatar-color', col);
                          api('/social/profile', { avatarColor: col }).catch(() => { });
                        }}
                        aria-label={`Theme ${col}`}
                      >
                        {avatarColor === col && <Check size={13} color="#ffffff" strokeWidth={3} />}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Real Learner Progress Stats */}
                <div className="profile-stats-grid">
                  <div className="profile-stat-box lime">
                    <Flame size={18} />
                    <strong>{progress.streak}</strong>
                    <span>day streak</span>
                  </div>
                  <div className="profile-stat-box purple">
                    <Zap size={18} />
                    <strong>{progress.xp}</strong>
                    <span>total XP</span>
                  </div>
                  <div className="profile-stat-box blue">
                    <Gem size={18} />
                    <strong>{progress.gems || 0}</strong>
                    <span>gems wallet</span>
                  </div>
                  <div className="profile-stat-box yellow">
                    <Trophy size={18} />
                    <strong>{progress.completed?.length || 0}</strong>
                    <span>lessons done</span>
                  </div>
                </div>

                {/* Learning Hub Entries: My Word Library & My Progress */}
                <div className="profile-hub-entries">
                  <span className="profile-box-label">YOUR LEARNING HUB</span>
                  <div className="profile-hub-grid">
                    <button
                      type="button"
                      className="profile-hub-card word-lib"
                      onClick={() => setModal({ type: 'library' })}
                    >
                      <div className="profile-hub-icon"><Bookmark size={20} /></div>
                      <div className="profile-hub-info">
                        <strong>My Word Library</strong>
                        <p>Vocabulary & saved flashcards</p>
                      </div>
                      <span className="profile-hub-badge">{progress.saved.length} {progress.saved.length === 1 ? 'word' : 'words'}</span>
                      <ChevronRight size={18} className="profile-hub-arrow" />
                    </button>

                    <button
                      type="button"
                      className="profile-hub-card my-prog"
                      onClick={() => setModal({ type: 'progress' })}
                    >
                      <div className="profile-hub-icon"><BarChart3 size={20} /></div>
                      <div className="profile-hub-info">
                        <strong>Progress & Milestones</strong>
                        <p>Streak, XP & latest badge</p>
                      </div>
                      <span className="profile-hub-badge">{progress.completed?.length || 0} done</span>
                      <ChevronRight size={18} className="profile-hub-arrow" />
                    </button>

                    <button
                      type="button"
                      className="profile-hub-card social-hub"
                      onClick={() => navigate('friends')}
                    >
                      <div className="profile-hub-icon"><Users size={20} /></div>
                      <div className="profile-hub-info">
                        <strong>Friends & Communities</strong>
                        <p>Manage friends, groups & invites</p>
                      </div>
                      <span className="profile-hub-badge">{socialOverview?.friends?.length || 0} friends</span>
                      <ChevronRight size={18} className="profile-hub-arrow" />
                    </button>

                    <button
                      type="button"
                      className="profile-hub-card reminders-hub"
                      onClick={() => navigate('reminders')}
                    >
                      <div className="profile-hub-icon"><BellRing size={20} /></div>
                      <div className="profile-hub-info">
                        <strong>Reminders &amp; Alerts</strong>
                        <p>Customize phone push &amp; schedule</p>
                      </div>
                      <span className="profile-hub-badge">
                        {notifPrefs.enabled ? 'On' : 'Paused'}
                      </span>
                      <ChevronRight size={18} className="profile-hub-arrow" />
                    </button>
                  </div>
                </div>

                {/* Full Collectible Badge Library */}
                <AchievementsSection
                  catalog={badgeCatalog}
                  earnedBadges={progress.badges || {}}
                  achievementProgress={progress.achievementProgress || {}}
                  initialSelectedBadge={selectedBadgeDetail}
                  onClearInitialBadge={() => setSelectedBadgeDetail(null)}
                />

                {/* Gamified Rewards, Gems & Milestone Certificates History */}
                <RewardHistorySection
                  progress={progress}
                  onClaimReward={handleClaimReward}
                  claimingId={claimingRewardId}
                />

                {/* Daily Goal Quick Setting */}
                <div className="profile-goal-card">
                  <div>
                    <span className="profile-goal-title">Daily Goal</span>
                    <strong className="profile-goal-val">{progress.goal} words / day</strong>
                  </div>
                  <button className="button light compact" onClick={() => setModal({ type: 'goal' })}>
                    <Settings size={15} /> Adjust goal
                  </button>
                </div>

                {/* Sign out */}
                <button
                  className="button dark full-width sign-out-action-btn"
                  onClick={async () => {
                    try { await api('/auth/logout', {}); } catch (e) { console.warn('Logout:', e); }
                    resetClientSessionState();
                    navigate('home');
                    notify('Signed out. See you again soon!');
                  }}
                >
                  <LogOut size={17} /> Sign out
                </button>
                <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
                  <button
                    type="button"
                    className="button light compact"
                    style={{ flex: 1 }}
                    onClick={async () => {
                      try { await api('/auth/logout-all', {}); } catch (e) { console.warn('Logout all:', e); }
                      resetClientSessionState();
                      navigate('home');
                      notify('Signed out of all devices.');
                    }}
                  >
                    Sign out everywhere
                  </button>
                  <button
                    type="button"
                    className="button light compact"
                    style={{ flex: 1, color: '#b91c1c' }}
                    onClick={() => setModal({ type: 'delete-account', confirmInput: '', busy: false, error: '' })}
                  >
                    Delete account
                  </button>
                </div>
              </div>
            )}

            {page === 'reminders' && (
              <RemindersSettingsPage
                user={user}
                progress={progress}
                notifPrefs={notifPrefs}
                notifPermission={notifPermission}
                onUpdatePrefs={handleUpdateNotifPrefs}
                onEnableDeviceAlerts={handleEnableDeviceAlerts}
                onSendTestAlert={handleSendTestAlert}
                onBack={() => navigate('profile')}
                notify={notify}
              />
            )}
          </div>

          {page !== 'learn' && page !== 'profile' && page !== 'reminders' && (
            <footer className="main-footer">
              <div className="main-footer-line">
                <span className="footer-sprout-icon">🌱</span>
                <span className="footer-highlight">Made for your “I did it!” moments.</span>
              </div>
              <div className="main-footer-line sub">
                <span>{user.demo ? 'Sample stats · Demo explorer' : config.database === 'supabase' ? 'Connected to Supabase' : 'Saved on this demo server'}</span>
                <span className="footer-dot">•</span>
                <span>English, at your pace.</span>
              </div>
            </footer>
          )}
        </main>
      </div>

      {/* MOBILE BOTTOM NAVIGATION DOCK (Glassmorphic Pill Dock) */}
      <nav className="mobile-nav" role="navigation" aria-label="Main Navigation">
        {[
          [
            ({ size = 19 }) => (
              <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M11.3 2.5a1.2 1.2 0 0 1 1.4 0l8 6.2A1.5 1.5 0 0 1 21.3 9.9V19a2.5 2.5 0 0 1-2.5 2.5H15a1 1 0 0 1-1-1v-4.8a1.2 1.2 0 0 0-1.2-1.2h-1.6a1.2 1.2 0 0 0-1.2 1.2v4.8a1 1 0 0 1-1 1H5.2A2.5 2.5 0 0 1 2.7 19V9.9a1.5 1.5 0 0 1 .6-1.2l8-6.2Z" />
              </svg>
            ),
            'home',
            'Home'
          ],
          [BookOpen, 'learn', 'Learn'],
          [Users, 'friends', 'Friends'],
          [Headphones, 'practice', 'Practice'],
          [Gamepad2, 'games', 'Play'],
          [User, 'profile', 'Profile']
        ].map(([Icon, key, label]) => {
          const isActive = page === key || (key === 'profile' && page === 'reminders');
          const showFriendsBadge = key === 'friends' && socialUnreadCount > 0;
          const isTabLocked = isNative && Boolean(game) && key !== 'games';
          return (
            <button
              key={key}
              disabled={isTabLocked}
              onClick={() => {
                if (isTabLocked) {
                  notify('Leave or finish the current game before switching tabs.');
                  return;
                }
                if (modal) setModal(null);
                navigate(key);
              }}
              className={`mobile-nav-btn ${isActive ? 'active' : ''} ${isTabLocked ? 'locked' : ''}`}
              aria-label={label}
              data-testid={`nav-${key}`}
            >
              <Icon size={19} />
              <span>{label}</span>
              {showFriendsBadge && (
                <span className="mobile-nav-badge">{socialUnreadCount > 9 ? '9+' : socialUnreadCount}</span>
              )}
            </button>
          );
        })}
      </nav>

      {user.demo && (
        <button className="demo-signup" onClick={() => setModal({ type: 'auth' })}>
          <span className="green-dot" /> Exploring the demo <span>Make it yours <ArrowUpRight size={14} /></span>
        </button>
      )}

      {toast && (
        <div className="toast" role="status">
          <CheckCircle2 size={18} />
          {toast}
          <button onClick={() => setToast('')} aria-label="Dismiss notification"><X size={15} /></button>
        </div>
      )}

      {badgeQueue.length > 0 && (
        <BadgeUnlockModal
          badge={badgeQueue[0]}
          queueCount={badgeQueue.length}
          onContinue={() => setBadgeQueue(prev => prev.slice(1))}
          onViewBadge={badge => {
            setBadgeQueue(prev => prev.slice(1));
            setSelectedBadgeDetail(badge);
            navigate('profile');
          }}
        />
      )}

      {rewardQueue.length > 0 && (
        <RewardOpeningModal
          entry={rewardQueue[0]}
          queueCount={rewardQueue.length}
          onContinue={() => setRewardQueue(prev => prev.slice(1))}
        />
      )}

      {liveGameInvite && !game && !activeLessonPage && liveGameInvite.id !== dismissedInviteId && (
        <div className="global-game-invite-toast" role="alert">
          <div className="ggit-head">
            <span>GAME INVITATION!</span>
            <span>{liveGameInvite.playerCount}/{liveGameInvite.maxPlayers} players</span>
          </div>
          <p className="ggit-text">
            <strong>{liveGameInvite.senderName}</strong> challenged you to <b>{liveGameInvite.topic}</b> ({liveGameInvite.difficulty})!
          </p>
          <div className="ggit-actions">
            <button
              type="button"
              className="ggit-accept"
              onClick={() => handleQuickRespondGameInvite(liveGameInvite.id, 'accept')}
            >
              ACCEPT CHALLENGE
            </button>
            <button
              type="button"
              className="ggit-decline"
              onClick={() => handleQuickRespondGameInvite(liveGameInvite.id, 'decline')}
            >
              DECLINE
            </button>
          </div>
        </div>
      )}

      {notifOpen && (
        <NotificationsModal
          api={api}
          socialOverview={socialOverview}
          notify={notify}
          notifPermission={notifPermission}
          onEnableDeviceAlerts={handleEnableDeviceAlerts}
          onSendTestAlert={handleSendTestAlert}
          onClose={() => setNotifOpen(false)}
          onChanged={refreshSocial}
          onJoinGameFromInvite={handleJoinGameFromInvite}
          onOpenFriendsTab={tab => {
            setFriendsSubTab(tab);
            navigate('friends');
          }}
        />
      )}

      {/* MODAL DIALOGS */}
      {modal && (
        <div className="modal-overlay" onMouseDown={e => { if (e.target === e.currentTarget) setModal(null); }}>
          <div className="modal" role="dialog" aria-modal="true" aria-label={modal.type}>
            <button
              className="modal-close icon-button"
              onClick={() => setModal(null)}
              aria-label="Close dialog"
            >
              <X size={20} />
            </button>

            {modal.type === 'auth' && (
              <Auth api={api} adopt={adopt} close={() => setModal(null)} notify={notify} initialMode={user?.demo ? 'signup' : 'login'} isDemoActive={!!user?.demo} onExitDemo={handleExitDemo} />
            )}

            {modal.type === 'goal' && (
              <>
                <span className="modal-emoji">🎯</span>
                <span className="eyebrow">BUILD A LITTLE HABIT</span>
                <h2>Your pace. Your goal.</h2>
                <p className="modal-description">Choose a daily word goal that fits your day. Small and steady wins the race.</p>
                <div className="goal-options">
                  {[
                    [5, 'Easy does it', 'A tiny step'],
                    [10, 'Steady explorer', 'A lovely little habit'],
                    [20, 'Feeling focused', 'Make some room to grow'],
                    [30, 'All in', 'Challenge accepted']
                  ].map(([goal, label, desc]) => (
                    <button className={progress.goal === goal ? 'selected' : ''} key={goal} onClick={() => updateGoal(goal)}>
                      <span><b>{label}</b><small>{desc}</small></span>
                      <strong>{goal}<small>words / day</small></strong>
                      {progress.goal === goal && <Check size={19} />}
                    </button>
                  ))}
                </div>
              </>
            )}

            {modal.type === 'delete-account' && (
              <>
                <span className="modal-emoji">⚠️</span>
                <span className="eyebrow">PERMANENT ACCOUNT DELETION</span>
                <h2>Delete your account?</h2>
                <p className="modal-description">
                  This permanently erases your profile, learning progress, badges, friends, and active sessions. Type <strong>{user?.username}</strong> to confirm.
                </p>
                <input
                  type="text"
                  className="profile-name-input"
                  placeholder={`Type ${user?.username || 'username'}`}
                  value={modal.confirmInput || ''}
                  onChange={e => setModal(m => ({ ...m, confirmInput: e.target.value, error: '' }))}
                  disabled={modal.busy}
                />
                {modal.error && <div className="form-error">{modal.error}</div>}
                <div style={{ display: 'flex', gap: '10px', marginTop: '14px' }}>
                  <button
                    type="button"
                    className="button light"
                    style={{ flex: 1 }}
                    disabled={modal.busy}
                    onClick={() => setModal(null)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="button primary"
                    style={{ flex: 1, background: '#dc2626', borderColor: '#b91c1c' }}
                    disabled={modal.busy || (modal.confirmInput || '').toLowerCase().trim() !== (user?.username || '')}
                    onClick={async () => {
                      setModal(m => ({ ...m, busy: true, error: '' }));
                      try {
                        await api('/me', { confirmUsername: modal.confirmInput }, 'DELETE');
                        resetClientSessionState({ clearName: true });
                        navigate('home');
                        notify('Your account has been permanently deleted.');
                      } catch (e) {
                        setModal(m => ({ ...m, busy: false, error: e?.message || 'Unable to delete account.' }));
                      }
                    }}
                  >
                    {modal.busy ? 'Deleting…' : 'Delete forever'}
                  </button>
                </div>
              </>
            )}

            {modal.type === 'library' && (
              <>
                <span className="modal-emoji">📚</span>
                <span className="eyebrow">YOUR POCKET OF POSSIBILITIES</span>
                <h2>My word library<span className="heading-dot">.</span></h2>
                <p className="modal-description">Words you love, all in one little place.</p>
                {!progress.saved.length ? (
                  <div className="empty-state">
                    <Bookmark size={35} />
                    <h3>Your collection starts with one word.</h3>
                    <p>Save a word from your dashboard, or discover one below.</p>
                  </div>
                ) : null}
                <div className="library-list">
                  {(progress.saved.length ? words.filter(w => progress.saved.includes(w.word)) : words.slice(0, 3)).map(w => (
                    <div key={w.word}>
                      <div>
                        <h3>{w.word}<button className="icon-button" onClick={() => speak(w.word)} aria-label={'Hear ' + w.word}><Volume2 size={16} /></button></h3>
                        <span className="phonetic">{w.type}</span>
                        <p>{w.meaning}</p>
                      </div>
                      <button className={'save-word ' + (progress.saved.includes(w.word) ? 'selected' : '')} onClick={() => saveWord(w.word)} aria-label={'Save or remove ' + w.word}>
                        <Bookmark size={20} fill={progress.saved.includes(w.word) ? 'currentColor' : 'none'} />
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}

            {modal.type === 'word' && (
              <>
                <span className="modal-emoji">✨</span>
                <span className="eyebrow">YOUR NEXT LITTLE DISCOVERY</span>
                <h2>{modal.word.word} <button className="icon-button" onClick={() => speak(modal.word.word)}><Volume2 size={20} /></button></h2>
                <div className="phonetic">{modal.word.phonetic} · {modal.word.type}</div>
                <p className="modal-description">{modal.word.meaning}</p>
                <div className="word-example">“{modal.word.example}”</div>
                <button className="button dark full-width" onClick={() => saveWord(modal.word.word)}>
                  <Bookmark size={17} />{progress.saved.includes(modal.word.word) ? 'Remove from library' : 'Save to my library'}
                </button>
              </>
            )}

            {modal.type === 'topic' && (
              <>
                <span className="modal-emoji">{modal.topic === 'Food & drinks' ? '🥑' : '💬'}</span>
                <span className="eyebrow">EXPLORE YOUR WORLD</span>
                <h2>{modal.topic}</h2>
                <p className="modal-description">Discover it on your learning path, or jump into a practice game with no level locks.</p>
                <button className="button dark full-width" onClick={() => { setModal(null); navigate('games'); createGame({ difficulty: 'Beginner', topic: modal.topic, duration: 1 }); }}>
                  Start a practice game <Gamepad2 size={19} />
                </button>
                <button className="button light full-width" onClick={() => { setModal(null); navigate('learn'); }}>
                  See my learning path <ArrowRight size={17} />
                </button>
              </>
            )}

            {modal.type === 'progress' && (
              <div className="progress-modal-view">
                <div className="streak-modal-hero">
                  <div className="streak-mascot-wrap">
                    <Mascot pose="wave" size={72} />
                  </div>
                  <span className="eyebrow">YOUR LEARNING PROGRESS</span>
                  <h2>{progress.streak > 0 ? `${progress.streak} Day Streak!` : 'Keep Growing!'}</h2>
                  <p className="modal-description">
                    {progress.streak > 0
                      ? 'You’re on fire! Practice today to keep your streak glowing and earn bonus XP.'
                      : 'Every little lesson counts. Complete a session today to start your streak.'}
                  </p>
                </div>

                <div className="progress-modal-grid">
                  <div className="progress-metric-card fire">
                    <div className="metric-icon-bubble"><Flame size={20} /></div>
                    <div className="metric-details">
                      <strong>{progress.streak}</strong>
                      <span>Day streak</span>
                    </div>
                  </div>
                  <div className="progress-metric-card bolt">
                    <div className="metric-icon-bubble"><Zap size={20} /></div>
                    <div className="metric-details">
                      <strong>{progress.xp}</strong>
                      <span>Total XP</span>
                    </div>
                  </div>
                  <div className="progress-metric-card book">
                    <div className="metric-icon-bubble"><BookOpen size={20} /></div>
                    <div className="metric-details">
                      <strong>{progress.words}</strong>
                      <span>Words learned</span>
                    </div>
                  </div>
                  <div className="progress-metric-card crown">
                    <div className="metric-icon-bubble"><CheckCircle2 size={20} /></div>
                    <div className="metric-details">
                      <strong>{progress.completed.length} / {lessons.length}</strong>
                      <span>Lessons done</span>
                      <div className="metric-progress-track">
                        <div
                          className="metric-progress-fill"
                          style={{ width: `${Math.round((progress.completed.length / lessons.length) * 100)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Latest Achieved Badge Showcase inside Streak / Progress Modal */}
                {(() => {
                  const earnedList = Object.entries(progress.badges || {})
                    .map(([id, rec]) => {
                      const meta = badgeCatalog.find(b => b.id === id) || BADGE_CATALOG.find(b => b.id === id);
                      return meta ? { ...meta, ...rec } : null;
                    })
                    .filter(Boolean)
                    .sort((a, b) => String(b.earnedAt || '').localeCompare(String(a.earnedAt || '')));
                  const latestBadge = earnedList[0] || null;
                  return (
                    <div className="streak-latest-badge-card">
                      <div className="streak-latest-head">
                        <span className="streak-latest-eyebrow">LATEST ACHIEVEMENT</span>
                        <button
                          type="button"
                          className="streak-view-badges-link"
                          onClick={() => {
                            setModal(null);
                            if (latestBadge) setSelectedBadgeDetail(latestBadge);
                            navigate('profile');
                          }}
                        >
                          {earnedList.length > 0 ? `All badges (${earnedList.length})` : 'Browse badges'} <ArrowRight size={13} />
                        </button>
                      </div>
                      {latestBadge ? (
                        <div className="streak-latest-body">
                          <BadgeArtwork
                            icon={latestBadge.icon}
                            color={latestBadge.color}
                            rarity={latestBadge.rarity}
                            ribbonText={latestBadge.ribbonText}
                            size={66}
                          />
                          <div className="streak-latest-copy">
                            <b>{latestBadge.name}</b>
                            <p>{latestBadge.description}</p>
                            <small>
                              Earned {latestBadge.earnedAt ? new Date(latestBadge.earnedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'recently'}
                            </small>
                          </div>
                        </div>
                      ) : (
                        <div className="streak-latest-empty">
                          <Trophy size={22} />
                          <div>
                            <b>No badges earned yet</b>
                            <p>Complete your first unit to unlock “First Steps”!</p>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}

                <div className="achievements-section">
                  <h3 className="achievements-heading">Your little milestones</h3>
                  <div className="milestones-list">
                    {[
                      ['First little win', progress.completed.length >= 1, 'Finish your first lesson', `${Math.min(progress.completed.length, 1)}/1 lesson`],
                      ['Everyday explorer', progress.completed.length >= 3, 'Complete all of unit 1', `${Math.min(progress.completed.length, 3)}/3 lessons`],
                      ['Vocabulary Builder', (progress.words || 0) >= 5, 'Discover 5 English words', `${Math.min(progress.words || 0, 5)}/5 words`],
                      ['Streak Starter', (progress.streak || 0) >= 2, 'Build a 2-day streak', `${Math.min(progress.streak || 0, 2)}/2 days`],
                      ['A world of possibilities', progress.completed.length >= lessons.length, 'Complete the entire learning path', `${progress.completed.length}/${lessons.length} lessons`]
                    ].map(([title, done, desc, prog]) => (
                      <div key={title} className={`milestone-item ${done ? 'unlocked' : 'locked'}`}>
                        <div className={`milestone-badge ${done ? 'earned' : 'locked'}`}>
                          {done ? <Trophy size={18} /> : <Lock size={18} />}
                        </div>
                        <div className="milestone-text">
                          <b className="milestone-title">{title}</b>
                          <p className="milestone-desc">{desc}</p>
                        </div>
                        {done ? (
                          <div className="milestone-check" aria-label="Completed">
                            <Check size={16} />
                          </div>
                        ) : (
                          <span className="milestone-progress-chip">{prog}</span>
                        )}
                      </div>
                    ))}
                  </div>

                  <button
                    className="progress-modal-continue-btn"
                    onClick={() => {
                      setModal(null);
                      navigate('learn');
                    }}
                  >
                    <span>Keep Learning</span>
                    <ArrowRight size={17} />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Auth({ api, adopt, close, notify, initialMode = 'login', isDemoActive = false, onExitDemo }) {
  const [mode, setMode] = useState(initialMode);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  return (
    <div className="auth-modal-content">
      <div className="auth-hero-banner">
        <div className="auth-hero-top">
          <div className="modal-brand">
            <Sprout size={24} />
            <span>lingo<span className="brand-dot">.</span></span>
          </div>
          <span className="auth-eyebrow">ENGLISH STORY</span>
        </div>
        <div className="auth-hero-row">
          <div className="auth-hero-copy">
            <h2>
              {mode === 'signup' ? (
                <>A fresh <span className="highlight-green">start.</span></>
              ) : (
                <>Welcome <span className="highlight-green">back!</span></>
              )}
            </h2>
            <p className="modal-description">
              {mode === 'signup'
                ? 'Just a name, username, and password. No fuss.'
                : 'Your next little win is waiting for you.'}
            </p>
          </div>
          <div className="auth-hero-mascot">
            <Mascot pose={mode === 'signup' ? 'walk' : 'read'} size={76} />
          </div>
        </div>
      </div>

      <div className="auth-tabs">
        <button type="button" className={mode === 'login' ? 'active' : ''} onClick={() => { setMode('login'); setError(''); }}>Sign in</button>
        <button type="button" className={mode === 'signup' ? 'active' : ''} onClick={() => { setMode('signup'); setError(''); }}>Create account</button>
      </div>
      <form
        className="auth-form"
        onSubmit={async e => {
          e.preventDefault();
          setBusy(true);
          setError('');
          try {
            const d = await api('/auth/' + mode, { name, username, password });
            adopt(d);
            if (close) close();
            notify(mode === 'signup' ? 'Your story starts here. Welcome to Lingo!' : 'Welcome back! Let’s find a little win.');
          } catch (e) {
            setError(e.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {mode === 'signup' && (
          <label>
            What should we call you?
            <input placeholder="Your name" value={name} maxLength={40} required autoComplete="name" onChange={e => setName(e.target.value)} />
          </label>
        )}
        <label>
          Your unique username
          <input
            placeholder="e.g. curious_sam"
            value={username}
            pattern="[a-zA-Z0-9_]{3,20}"
            minLength={3}
            maxLength={20}
            required
            autoComplete="username"
            onChange={e => setUsername(e.target.value.toLowerCase())}
          />
          {mode === 'signup' && <small className="auth-field-hint">3–20 letters, numbers, or underscores.</small>}
        </label>
        <label>
          {mode === 'signup' ? 'Create a password' : 'Your password'}
          <input
            type="password"
            placeholder="At least 8 characters"
            value={password}
            minLength={mode === 'signup' ? 8 : 1}
            maxLength={128}
            required
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            onChange={e => setPassword(e.target.value)}
          />
        </label>
        {error && <div className="form-error" role="alert">{error}</div>}
        <button className="button primary full-width auth-submit-btn" disabled={busy}>
          {busy ? <Loader2 className="spin" size={18} /> : <>{mode === 'signup' ? 'Let’s start my story' : 'Back to my happy place'} <ArrowRight size={18} /></>}
        </button>
      </form>
      {isDemoActive && onExitDemo && (
        <button type="button" className="text-button" style={{ marginTop: '14px', width: '100%', justifyContent: 'center' }} onClick={onExitDemo}>
          Leave demo mode and return to sign in
        </button>
      )}
      <p className="auth-note"><ShieldCheck size={14} /> Your password is securely hashed.</p>
    </div>
  );
}

// SCREEN 4: EXERCISE & LESSON EXPERIENCES (Full-Page Mode)
function Lesson({ lesson, api, updateProgress, onCompleteCheckpoint, savedWords = [], onSaveWord, close, next }) {
  const [curriculum, setCurriculum] = useState(null);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState('');
  const [stage, setStage] = useState('learn');
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState(null);
  const [checked, setChecked] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [answers, setAnswers] = useState([]);
  const [checkedResults, setCheckedResults] = useState([]);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [lifecycle, setLifecycle] = useState('loading');
  const [attemptSeq, setAttemptSeq] = useState(0);
  const [reloadSeq, setReloadSeq] = useState(0);
  const practiceStartRef = useRef(Date.now());
  const exerciseStartRef = useRef(Date.now());
  const exerciseTimesRef = useRef([]);

  function speakPrompt(text) {
    speakEnglishText(text, { rate: 0.8 });
  }

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLifecycle('loading');
    setApiError('');
    setStage('learn');
    setIndex(0);
    setSelected(null);
    setChecked(false);
    setFeedback(null);
    setAnswers([]);
    setCheckedResults([]);
    setResult(null);
    practiceStartRef.current = Date.now();
    exerciseStartRef.current = Date.now();
    exerciseTimesRef.current = [];

    if (lesson.isCheckpoint) {
      const info = getCheckpointUnitLessons(lesson.id);
      const unitIds = info?.precedingRealIds?.length ? info.precedingRealIds : ['hello', 'everyday', 'sentences'];
      api('/curriculum/lessons/batch?ids=' + encodeURIComponent(unitIds.join(',')))
        .then(res => Array.isArray(res?.lessons) ? res.lessons : [])
        .catch(() => Promise.all(unitIds.map(id => fetchWithSWR(`lesson:${id}`, () => api('/curriculum/lessons/' + encodeURIComponent(id)), { maxAgeMs: 15 * 60 * 1000 }).catch(() => null))))
        .then(loaded => {
          if (!active) return;
          const valid = loaded.filter(d => d && Array.isArray(d.exercises) && d.exercises.length);
          if (!valid.length) {
            setApiError('Milestone review exercises could not be loaded.');
            setLifecycle('error');
            setLoading(false);
            return;
          }
          const combinedExercises = [];
          let pass = 0;
          while (combinedExercises.length < 5 && pass < 5) {
            for (const src of valid) {
              if (combinedExercises.length >= 5) break;
              const ex = src.exercises[pass];
              if (ex) {
                combinedExercises.push({
                  ...ex,
                  sourceLessonId: src.id,
                  sourceExerciseIndex: pass
                });
              }
            }
            pass++;
          }
          const combinedVocab = valid.flatMap(d => d.vocabulary || []).slice(0, 6);
          setCurriculum({
            id: lesson.id,
            isCheckpoint: true,
            title: lesson.title,
            subtitle: lesson.subtitle,
            levelCode: `${info?.level?.code || 'CEFR'} MILESTONE`,
            pedagogicalFocus: 'Unit Milestone Review',
            icon: lesson.icon || '🏆',
            accentColor: lesson.color || 'lime',
            xp: lesson.xp || 40,
            description: lesson.description || 'Review everything you learned in this unit to unlock the next stage.',
            explanation: 'This milestone assessment brings together key vocabulary, grammar, and listening skills from this unit. Score at least 60% to earn your milestone badge and XP!',
            vocabulary: combinedVocab,
            learningObjectives: valid.map(v => v.primaryObjective).filter(Boolean),
            review: valid[valid.length - 1]?.review || 'Great job synthesizing this unit! You are ready for the next unit.',
            exercises: combinedExercises
          });
          setLifecycle('ready');
          setLoading(false);
        })
        .catch(err => {
          if (!active) return;
          setApiError(err.message || 'Failed to load milestone assessment.');
          setLifecycle('error');
          setLoading(false);
        });
      return () => { active = false; };
    }

    const targetId = lesson.realLessonId || lesson.id;
    if (!targetId) {
      setLoading(false);
      setLifecycle('error');
      setApiError('Lesson not found.');
      return;
    }

    const cachedLesson = getSyncCache(`lesson:${targetId}`);
    if (cachedLesson?.id) {
      setCurriculum(cachedLesson);
      setLifecycle('ready');
      setLoading(false);
    }

    fetchWithSWR(
      `lesson:${targetId}`,
      () => api('/curriculum/lessons/' + encodeURIComponent(targetId)),
      { maxAgeMs: 15 * 60 * 1000, staleWhileRevalidate: true, forceRefresh: reloadSeq > 0 }
    )
      .then(data => {
        if (!active) return;
        if (!data || !data.id) {
          setApiError('Lesson details could not be found.');
          setLifecycle('error');
        } else {
          setCurriculum(data);
          setLifecycle('ready');
        }
        setLoading(false);
      })
      .catch(err => {
        if (!active) return;
        if (!cachedLesson) {
          setApiError(err.message || 'Failed to load lesson curriculum.');
          setLifecycle('error');
        }
        setLoading(false);
      });

    return () => { active = false; };
  }, [lesson.id, lesson.realLessonId, lesson.isCheckpoint, reloadSeq]);

  const exercises = curriculum?.exercises || [];
  const currentEx = exercises[index] || (lesson?.questions ? { prompt: lesson.questions[index]?.[0], options: lesson.questions[index]?.[1], explanation: lesson.questions[index]?.[3] } : null);
  const currentShuffle = useMemo(() => {
    if (!currentEx?.options?.length) return null;
    const scopeId = curriculum?.id || lesson?.id || 'lesson';
    return getOrCreateStableShuffle(
      `lingo-shuf:lesson:${scopeId}:${attemptSeq}:q${index}:${currentEx.id || index}`,
      currentEx.options
    );
  }, [curriculum?.id, lesson?.id, attemptSeq, index, currentEx?.id, currentEx?.options]);

  const lessonKeyRef = useRef({});

  useEffect(() => {
    if (isNativeUI()) return;
    const handler = e => {
      const target = e.target;
      if (target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)) return;
      if (document.querySelector('.confirm-leave-overlay, dialog[open], .modal')) return;
      const state = lessonKeyRef.current;
      if (!state || state.stage !== 'practice' || state.busy || state.lifecycle === 'submitting') return;
      if (['1', '2', '3', '4'].includes(e.key) && !state.checked) {
        const optionIdx = Number(e.key) - 1;
        if (state.optionsLength > optionIdx) {
          e.preventDefault();
          state.setSelected(optionIdx);
        }
        return;
      }
      if (e.key === 'Enter' && !target?.closest?.('button, a')) {
        if (state.checked) {
          e.preventDefault();
          state.advance();
        } else if (state.selected !== null) {
          e.preventDefault();
          state.checkAnswer();
        }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  if (loading || lifecycle === 'loading') {
    return <div className="lesson-loading-state"><Loader2 className="spin" size={32} /><p>Loading lesson curriculum & exercises…</p></div>;
  }

  if (apiError || !curriculum || (lifecycle === 'error' && !curriculum)) {
    return (
      <div className="lesson-error-state">
        <div className="celebration"><span>✦</span><Leaf size={48} /><span>✧</span></div>
        <h2>We hit a little bump.</h2>
        <p>{apiError || 'Could not load lesson content.'}</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', width: '100%' }}>
          <button className="button primary full-width" onClick={() => setReloadSeq(s => s + 1)}>Try again</button>
          <button className="button secondary full-width" onClick={close}>Back to my journey</button>
        </div>
      </div>
    );
  }

  async function checkAnswer() {
    if (selected === null || busy || lifecycle === 'submitting') return;
    setBusy(true);
    setLifecycle('submitting');
    setError('');
    try {
      const checkLessonId = currentEx?.sourceLessonId || curriculum.id;
      const checkIndex = currentEx?.sourceExerciseIndex ?? index;
      const canonicalChoice = toOriginalIndex(currentShuffle, selected);
      const res = await api('/curriculum/exercises/check', {
        lessonId: checkLessonId,
        exerciseIndex: checkIndex,
        choice: canonicalChoice,
        exerciseId: currentEx?.id
      });
      if (Number.isInteger(res?.correctIndex)) {
        recordCorrectPositionMetric(toDisplayIndex(currentShuffle, res.correctIndex));
      }
      setFeedback(res);
      const elapsedEx = Math.max(1, Math.round((Date.now() - exerciseStartRef.current) / 1000));
      exerciseTimesRef.current[index] = elapsedEx;
      setCheckedResults(prev => {
        const nextArr = [...prev];
        nextArr[index] = !!res?.isCorrect;
        return nextArr;
      });
      setChecked(true);
      setLifecycle('in_progress');
    } catch (err) {
      setError(err.message || 'Unable to check answer on server. Please try again.');
      setLifecycle('in_progress');
    } finally {
      setBusy(false);
    }
  }

  async function advance() {
    if (busy || lifecycle === 'submitting') return;
    const canonicalChoice = toOriginalIndex(currentShuffle, selected);
    const a = [...answers, canonicalChoice];
    if (index === exercises.length - 1) {
      setBusy(true);
      setLifecycle('submitting');
      setError('');
      try {
        if (curriculum.isCheckpoint && onCompleteCheckpoint) {
          const submissions = exercises.map((ex, idx) => ({
            lessonId: ex.sourceLessonId,
            exerciseIndex: ex.sourceExerciseIndex,
            choice: a[idx],
            exerciseId: ex.id
          }));
          const r = await onCompleteCheckpoint(curriculum.id, submissions);
          setResult(r);
          setStage('results');
          setLifecycle('completed');
        } else {
          const durationSec = Math.max(1, Math.round((Date.now() - practiceStartRef.current) / 1000));
          const r = await api('/progress/lesson', {
            lesson: curriculum.id,
            answers: a,
            durationSec,
            exerciseTimesSec: exerciseTimesRef.current
          });
          updateProgress(r.progress);
          setResult(r);
          setStage('results');
          setLifecycle('completed');
        }
      } catch (e) {
        setError(e.message || 'Failed to record lesson completion. Please retry.');
        setLifecycle('in_progress');
      } finally {
        setBusy(false);
      }
    } else {
      setAnswers(a);
      setIndex(index + 1);
      setSelected(null);
      setChecked(false);
      setFeedback(null);
      exerciseStartRef.current = Date.now();
      setLifecycle('in_progress');
    }
  }

  function reset() {
    const scopeId = curriculum?.id || lesson?.id || 'lesson';
    clearStableShufflesByPrefix(`lingo-shuf:lesson:${scopeId}:`);
    setAttemptSeq(prev => prev + 1);
    setIndex(0);
    setSelected(null);
    setChecked(false);
    setFeedback(null);
    setAnswers([]);
    setCheckedResults([]);
    setResult(null);
    setError('');
    setStage('practice');
    setLifecycle('in_progress');
  }

  const primaryObj = curriculum.primaryObjective;
  lessonKeyRef.current = {
    stage,
    busy,
    lifecycle,
    checked,
    selected,
    optionsLength: currentShuffle?.options?.length || 0,
    setSelected,
    checkAnswer,
    advance
  };

  if (stage === 'results' && result) {
    const isPathFinished = lessons[lessons.length - 1]?.id === curriculum.id;
    return (
      <div className="lesson-result">
        <div className="celebration">
          <Mascot pose="celebrate" size={90} />
        </div>
        <span className="eyebrow">{result.passed ? 'A LITTLE WIN, A BIG FEELING' : 'THIS IS HOW GROWTH HAPPENS'}</span>
        <h2>{result.passed ? 'Look at you go!' : 'Let’s give it another go.'}</h2>
        <p>{result.passed ? 'Another little step toward a more confident you.' : 'Every mistake is a chance to learn. Score 3 out of 5 to unlock the next level.'}</p>

        <div className="lesson-result-stats">
          <div className="lesson-stat-pill">
            <strong>{result.correct} / {result.total}</strong>
            <span>correct answers</span>
          </div>
          <div className="lesson-stat-pill xp">
            <strong>+{result.earned} XP</strong>
            <span>{result.alreadyCompleted ? 'already mastered' : 'earned'}</span>
          </div>
        </div>

        {(curriculum.learningObjectives?.length > 0 || primaryObj) && (
          <div className="results-objectives-checklist">
            <div className="results-objectives-heading"><ShieldCheck size={16} /><span>Objectives Practiced & Reinforced</span></div>
            <div className="results-revisited-list">
              {(curriculum.learningObjectives?.length > 0 ? curriculum.learningObjectives : [primaryObj]).map(obj => (
                <div key={obj.id} className="results-revisited-item">
                  <CheckCircle2 size={16} /><div><b>{obj.title}</b><p style={{ margin: 0, fontSize: '11.5px', color: '#5c6b4d' }}>{obj.description}</p></div>
                </div>
              ))}
            </div>
          </div>
        )}

        {curriculum.review && (
          <div className="results-review-card">
            <div className="results-review-heading"><Sparkles size={15} /><span>Key Concept Takeaway</span></div>
            <p className="results-review-text">{curriculum.review}</p>
          </div>
        )}

        {result.passed ? (
          <div className="lesson-result-actions">
            <button className="button primary full-width" onClick={next}>
              {isPathFinished ? 'You finished this path!' : 'On to the next little adventure'} <ArrowRight size={18} />
            </button>
            <button className="button light full-width" onClick={close}>Back to my journey</button>
          </div>
        ) : (
          <div className="lesson-result-actions">
            <button className="button primary full-width" onClick={reset}><RotateCcw size={18} /> Try again. You’ve got this.</button>
            <button className="button light full-width" onClick={() => setStage('learn')}>Review lesson notes</button>
          </div>
        )}
      </div>
    );
  }

  if (stage === 'learn') {
    return (
      <>
        <div className="lesson-header">
          <span className={'lesson-mini-icon ' + (curriculum.accentColor || lesson.color || 'lime')}>{curriculum.icon || lesson.icon || '📖'}</span>
          <div>
            <span className="eyebrow">
              {curriculum.levelCode || 'PRE-A1'} · {curriculum.pedagogicalFocus || 'LANGUAGE PRACTICE'} · +{curriculum.xp || lesson.xp} XP
            </span>
            <h3>{curriculum.title || lesson.title}</h3>
          </div>
        </div>

        <div className="lesson-stage-stepper" role="tablist">
          <span className="stepper-step active"><span className="step-num">1</span><span>Learn</span></span>
          <span className="stepper-arrow">›</span>
          <button
            type="button"
            className="stepper-step"
            onClick={() => {
              practiceStartRef.current = Date.now();
              exerciseStartRef.current = Date.now();
              setStage('practice');
            }}
          >
            <span className="step-num">2</span><span>Practice</span>
          </button>
          <span className="stepper-arrow">›</span>
          <span className="stepper-step"><span className="step-num">3</span><span>Results</span></span>
        </div>

        <div className="learn-stage-container">
          {primaryObj && (
            <div className="learn-objective-card">
              <div className="learn-objective-header"><Target size={16} /><span>Primary Learning Objective</span></div>
              <h4 className="learn-objective-title">{primaryObj.title}</h4>
              <p className="learn-objective-desc">{primaryObj.description}</p>
              {primaryObj.cefrDescriptor && (
                <div className="learn-cando-pill">
                  <CheckCircle2 size={16} />
                  <span><b>CEFR Can-Do Outcome:</b> {primaryObj.cefrDescriptor}</span>
                </div>
              )}
            </div>
          )}

          {curriculum.description && <p className="learn-introduction">{curriculum.description}</p>}

          {curriculum.explanation && (
            <div className="learn-explanation-card">
              <span className="learn-card-label"><BookOpen size={14} /> Teaching Explanation</span>
              <p className="learn-explanation-text">{curriculum.explanation}</p>
            </div>
          )}

          {curriculum.vocabulary?.length > 0 && (
            <div className="learn-section-block">
              <div className="learn-section-heading"><BookOpen size={15} /><span>Core Vocabulary ({curriculum.vocabulary.length} words)</span></div>
              <div className="learn-vocab-grid">
                {curriculum.vocabulary.map((v, i) => {
                  const isSaved = savedWords.includes(v.term);
                  return (
                    <div key={i} className="learn-vocab-card">
                      <div className="vocab-term-row">
                        <span className="vocab-term">{v.term}</span>
                        {onSaveWord && (
                          <button
                            type="button"
                            className={`vocab-save-mini-btn ${isSaved ? 'saved' : ''}`}
                            onClick={() => onSaveWord(v.term)}
                            aria-label={isSaved ? `Saved ${v.term}` : `Save ${v.term}`}
                          >
                            <Bookmark size={13} fill={isSaved ? 'currentColor' : 'none'} />
                            <span>{isSaved ? 'Saved' : 'Save'}</span>
                          </button>
                        )}
                      </div>
                      <div className="vocab-definition">{v.definition}</div>
                      {v.example && <div className="vocab-example">“{v.example}”</div>}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {curriculum.grammar && (curriculum.grammar.pattern || curriculum.grammar.rule) && (
            <div className="learn-grammar-card">
              <span className="learn-card-label"><Sparkles size={14} /> Grammar Pattern & Rule</span>
              {curriculum.grammar.pattern && <span className="grammar-pattern-badge">{curriculum.grammar.pattern}</span>}
              {curriculum.grammar.rule && <p className="grammar-rule-text">{curriculum.grammar.rule}</p>}
              {curriculum.grammar.example && <div className="grammar-example-note"><b>Example:</b> “{curriculum.grammar.example}”</div>}
            </div>
          )}

          {curriculum.workedExamples?.length > 0 && (
            <div className="learn-section-block">
              <div className="learn-section-heading"><GraduationCap size={15} /><span>Worked Examples</span></div>
              <div className="learn-worked-list">
                {curriculum.workedExamples.map((ex, i) => (
                  <div key={i} className="learn-worked-card">
                    <div className="worked-prompt"><b>Prompt:</b> {ex.prompt}</div>
                    <div className="worked-solution-pill"><Check size={14} /> <b>Solution:</b> {ex.solution}</div>
                    {(ex.reason || ex.explanation) && <p className="worked-reason-text">{ex.reason || ex.explanation}</p>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <button
          className="button primary full-width start-practice-action-btn"
          onClick={() => {
            practiceStartRef.current = Date.now();
            exerciseStartRef.current = Date.now();
            setStage('practice');
          }}
        >
          Start Practice ({exercises.length} questions) <ArrowRight size={18} />
        </button>
      </>
    );
  }

  // Helper to render illustrations for vocabulary choices
  function renderChoiceArt(text) {
    const t = String(text || '').toLowerCase();
    if (t.includes('apple')) return <AppleIllustration size={64} />;
    if (t.includes('cup') || t.includes('coffee') || t.includes('tea')) return <CupIllustration size={64} />;
    if (t.includes('dog') || t.includes('puppy')) return <DogIllustration size={64} />;
    if (t.includes('cat') || t.includes('kitten')) return <CatIllustration size={64} />;
    return null;
  }

  const hasVisualChoices = currentEx?.options?.some(o => renderChoiceArt(o) !== null);

  return (
    <>
      {/* SCREEN 4: TOPBAR WITH PROGRESS AND HEARTS */}
      <div className="lesson-top-bar">
        <div className="lesson-progress-segmented">
          <i style={{ width: `${(index / exercises.length) * 100}%` }} />
        </div>
        <div className="lesson-hearts-badge" aria-label="3 hearts remaining">
          <Heart size={18} fill="#ff4b4b" color="#ff4b4b" />
          <span>3</span>
        </div>
      </div>

      <div className="exercise-prompt-wrap">
        <span className="exercise-category-eyebrow">
          <Headphones size={14} /> {currentEx?.exerciseType === 'listening' ? 'LISTEN & CHOOSE' : 'CHOOSE THE CORRECT ANSWER'}
        </span>
      </div>

      {/* Audio & Mascot Prompt Area */}
      <div className="exercise-audio-card">
        <div className="exercise-audio-top-row">
          <div className="exercise-mascot-peek">
            <Mascot pose="listen" size={62} />
          </div>
          <button
            type="button"
            className="exercise-speaker-btn"
            onClick={() => speakPrompt(currentEx?.prompt || 'listen')}
            aria-label="Hear pronunciation audio"
          >
            <Volume2 size={24} />
          </button>
        </div>
        <div className="exercise-audio-prompt-box">
          <div className="exercise-prompt-quote">{currentEx?.prompt || 'Listen closely to the audio.'}</div>
          <span className="exercise-audio-hint">Tap speaker to hear audio</span>
        </div>
      </div>

      {/* 2x2 Choice Grid or Options */}
      {currentEx && currentShuffle && (
        <div className={hasVisualChoices ? 'choice-grid-2x2' : 'answer-options'}>
          {currentShuffle.options.map((optObj, i) => {
            const opt = optObj.text;
            const isSelected = selected === i;
            const correctDisplayIndex = feedback?.correctIndex !== undefined
              ? toDisplayIndex(currentShuffle, feedback.correctIndex)
              : -1;
            const isCorrectOption = checked && correctDisplayIndex === i;
            const isWrongSelection = checked && isSelected && !feedback?.isCorrect;
            const btnClass = checked
              ? (isCorrectOption ? 'correct' : isWrongSelection ? 'incorrect' : '')
              : (isSelected ? 'selected' : '');

            const art = renderChoiceArt(opt);

            if (hasVisualChoices) {
              return (
                <button
                  key={optObj.id}
                  type="button"
                  disabled={checked || busy || lifecycle === 'submitting'}
                  className={`choice-card-item ${btnClass}`}
                  onClick={() => setSelected(i)}
                >
                  <div className="choice-illustration-wrap">
                    {art || <BookOpen size={40} color="#58cc02" />}
                  </div>
                  <span className="choice-card-label">{opt}</span>
                </button>
              );
            }

            return (
              <button
                key={optObj.id}
                type="button"
                disabled={checked || busy || lifecycle === 'submitting'}
                className={btnClass}
                onClick={() => setSelected(i)}
              >
                <span>{String.fromCharCode(65 + i)}</span>
                {opt}
                {checked && isCorrectOption && <Check size={18} />}
              </button>
            );
          })}
        </div>
      )}

      {/* Feedback Banner */}
      {checked && feedback && (
        <div className={'answer-feedback ' + (feedback.isCorrect ? 'positive' : 'negative')}>
          <b>{feedback.isCorrect ? 'That’s it! You’ve got this.' : 'Almost! Here’s a little tip.'}</b>
          {currentEx?.explanation && <p>{currentEx.explanation}</p>}
        </div>
      )}

      {error && <div className="form-error">{error}</div>}

      {/* Full-width 3D Action Button */}
      <button
        className="exercise-check-btn button primary"
        disabled={selected === null || busy || lifecycle === 'submitting'}
        onClick={() => (checked ? advance() : checkAnswer())}
      >
        {busy || lifecycle === 'submitting' ? (
          <Loader2 className="spin" size={18} />
        ) : (
          <>
            {checked ? (index === exercises.length - 1 ? 'See my little win' : 'Next question') : 'Check my answer'}
            <ArrowRight size={18} />
          </>
        )}
      </button>
    </>
  );
}

configureWebPlatformDocument();
createRoot(document.getElementById('root')).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
