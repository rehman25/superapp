// store/index.ts — Redux Toolkit store + typed hooks.

import { configureStore } from '@reduxjs/toolkit';
import { TypedUseSelectorHook, useDispatch, useSelector } from 'react-redux';
import authReducer from './authSlice';
import signupReducer from './signupSlice';
import sessionReducer from './sessionSlice';
import cartReducer from './cartSlice';
import discoverReducer, { saveDiscoverToDevice } from './discoverSlice';

export const store = configureStore({
  reducer: {
    auth: authReducer,
    signup: signupReducer,
    session: sessionReducer,
    cart: cartReducer,
    discover: discoverReducer,
  },
  middleware: getDefault => getDefault({ serializableCheck: false }),
});

// AppO Social keeps the customer's country, follows and saves on the device (debounced write)
let lastDiscover = store.getState().discover;
let discoverTimer: ReturnType<typeof setTimeout> | null = null;
store.subscribe(() => {
  const discover = store.getState().discover;
  if (discover === lastDiscover || !discover.loaded) return;
  lastDiscover = discover;
  if (discoverTimer) clearTimeout(discoverTimer);
  discoverTimer = setTimeout(() => saveDiscoverToDevice(discover), 400);
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;

export const useAppDispatch = () => useDispatch<AppDispatch>();
export const useAppSelector: TypedUseSelectorHook<RootState> = useSelector;
