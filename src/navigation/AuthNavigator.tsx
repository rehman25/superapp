import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import OnboardingScreen from '../screens/auth/OnboardingScreen';
import AuthHubScreen from '../screens/auth/AuthHubScreen';
import LoginScreen from '../screens/auth/LoginScreen';
import PhoneEntryScreen from '../screens/auth/PhoneEntryScreen';
import OtpScreen from '../screens/auth/OtpScreen';
import CreatePinScreen from '../screens/auth/CreatePinScreen';
import KycDocTypeScreen from '../screens/auth/KycDocTypeScreen';
import KycReadyScreen from '../screens/auth/KycReadyScreen';
import KycWebViewScreen from '../screens/auth/KycWebViewScreen';
import KycVerifyingScreen from '../screens/auth/KycVerifyingScreen';
import SignupDetailsScreen from '../screens/auth/SignupDetailsScreen';
import ForgotPinScreen from '../screens/auth/ForgotPinScreen';
import type { AuthStackParamList } from './types';

const Stack = createNativeStackNavigator<AuthStackParamList>();

export default function AuthNavigator() {
  return (
    <Stack.Navigator initialRouteName="Onboarding" screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Onboarding" component={OnboardingScreen} />
      <Stack.Screen name="AuthHub" component={AuthHubScreen} />
      <Stack.Screen name="Login" component={LoginScreen} />
      <Stack.Screen name="PhoneEntry" component={PhoneEntryScreen} />
      <Stack.Screen name="Otp" component={OtpScreen} />
      <Stack.Screen name="CreatePin" component={CreatePinScreen} />
      <Stack.Screen name="KycDocType" component={KycDocTypeScreen} />
      <Stack.Screen name="KycReady" component={KycReadyScreen} />
      <Stack.Screen name="KycWebView" component={KycWebViewScreen} />
      <Stack.Screen name="KycVerifying" component={KycVerifyingScreen} options={{ gestureEnabled: false }} />
      <Stack.Screen name="SignupDetails" component={SignupDetailsScreen} />
      <Stack.Screen name="ForgotPin" component={ForgotPinScreen} />
    </Stack.Navigator>
  );
}
