// store/discoverSlice.ts — what the customer does inside AppO Social: the country they browse,
// the merchants they follow ("Your Merchants"), what they saved ("Collection") and — until the
// Social API grows like/comment endpoints — the posts they liked and the comments they wrote.
//
// Likes and comments are **device-only** for now: checked 2026-09-23, the post object carries no
// like/comment fields and GET /social/posts/:id/{likes,comments,reactions} all answer 404. So the
// UI shows only the customer's own state (Liked / their own comments) and says it stays on this
// phone — never an invented count from other people. Swap these reducers for API calls once the
// endpoints exist. Kept on the device (AsyncStorage) until then.

import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'appo_discover_v1';

export interface PostComment {
  id: string;
  text: string;
  /** Date.now() when written */
  at: number;
}

export interface DiscoverState {
  country: string;
  /** true once the customer picked a country themselves — `adoptCountry` then stops overriding it */
  chosen: boolean;
  /** merchant ids */
  follows: string[];
  /** merchant ids the customer saved to their Collection */
  saved: string[];
  /** post ids the customer liked — device-only, see the header comment */
  likes: string[];
  /** the customer's own comments per post id — device-only */
  comments: Record<string, PostComment[]>;
  /** bumped after a follow/save succeeds anywhere in Social, so the other panes refetch */
  sync: number;
  loaded: boolean;
}

// Panama, like DEFAULT_COUNTRY in data/countries.ts. This used to default to 'CR', which meant a
// Panamanian customer opened Social filtered to Costa Rica and saw an empty merchant list.
const initialState: DiscoverState = { country: 'PA', chosen: false, follows: [], saved: [], likes: [], comments: {}, sync: 0, loaded: false };

const slice = createSlice({
  name: 'discover',
  initialState,
  reducers: {
    hydrateDiscover(s, a: PayloadAction<Partial<DiscoverState> | null>) {
      if (a.payload) {
        if (a.payload.country) s.country = a.payload.country;
        if (a.payload.chosen) s.chosen = true;
        if (a.payload.follows) s.follows = a.payload.follows;
        if (a.payload.saved) s.saved = a.payload.saved;
        if (a.payload.likes) s.likes = a.payload.likes;
        if (a.payload.comments) s.comments = a.payload.comments;
      }
      s.loaded = true;
    },
    /** The customer picked a country from the header — remember that and never override it. */
    setCountry(s, a: PayloadAction<string>) {
      s.country = a.payload;
      s.chosen = true;
    },
    /** Derived from the signed-in customer's own phone number; ignored once they have chosen. */
    adoptCountry(s, a: PayloadAction<string>) {
      if (!s.chosen) s.country = a.payload;
    },
    toggleFollowMerchant(s, a: PayloadAction<string>) {
      s.follows = s.follows.includes(a.payload) ? s.follows.filter(x => x !== a.payload) : [...s.follows, a.payload];
    },
    toggleSaveMerchant(s, a: PayloadAction<string>) {
      s.saved = s.saved.includes(a.payload) ? s.saved.filter(x => x !== a.payload) : [...s.saved, a.payload];
    },
    /** heart on a post — device-only */
    toggleLikePost(s, a: PayloadAction<string>) {
      s.likes = s.likes.includes(a.payload) ? s.likes.filter(x => x !== a.payload) : [...s.likes, a.payload];
    },
    /** the customer's own comment on a post — device-only; `at` is passed in so the reducer stays pure */
    addComment(s, a: PayloadAction<{ postId: string; text: string; at: number }>) {
      const text = a.payload.text.trim();
      if (!text) return;
      const list = s.comments[a.payload.postId] || [];
      s.comments[a.payload.postId] = [...list, { id: `${a.payload.at}-${list.length}`, text: text.slice(0, 500), at: a.payload.at }];
    },
    removeComment(s, a: PayloadAction<{ postId: string; id: string }>) {
      const list = s.comments[a.payload.postId] || [];
      s.comments[a.payload.postId] = list.filter(c => c.id !== a.payload.id);
    },
    bumpSync(s) {
      s.sync += 1;
    },
  },
});

export const {
  hydrateDiscover,
  setCountry,
  adoptCountry,
  toggleFollowMerchant,
  toggleSaveMerchant,
  toggleLikePost,
  addComment,
  removeComment,
  bumpSync,
} = slice.actions;
export default slice.reducer;

export async function loadDiscoverFromDevice(): Promise<Partial<DiscoverState> | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as DiscoverState) : null;
  } catch {
    return null;
  }
}

export async function saveDiscoverToDevice(s: DiscoverState): Promise<void> {
  try {
    await AsyncStorage.setItem(
      KEY,
      JSON.stringify({ country: s.country, chosen: s.chosen, follows: s.follows, saved: s.saved, likes: s.likes, comments: s.comments }),
    );
  } catch {
    /* device preference only */
  }
}
