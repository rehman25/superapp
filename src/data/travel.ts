// data/travel.ts — the AppO Travel catalogue the flow walks through (Discover → Select → Pay → Bill), user 2026-11-01:
// "jaisa picture main hai waisa banana hai … tab category, select and pay and bill".
//
// ⚠️ SAMPLE DATA. No travel supplier API is connected yet (Flight / Hotel / Car / Package / Cruise / Insurance /
// Transfer / Ticket / Visa). Every item below is a placeholder so the journey can be shown end to end; the screens
// mark each one "Sample" and the payment step takes no money. Replace this file with the supplier's search results
// when the API lands — the screens only read `TravelItem`.

import type { ImageSourcePropType } from 'react-native';
import type { IconName } from '../components/Icon';
import { serviceArt } from '../assets/services';
import { exploreWorld } from '../assets/home';

export type TravelTab = 'flights' | 'hotels' | 'cars' | 'transfers' | 'packages' | 'cruises' | 'tickets' | 'visa' | 'insurance';

export interface TravelOption {
  id: string;
  name: string;
  note: string;
  price: number; // USD, the total for this option
}

export interface TravelItem {
  id: string;
  tab: TravelTab;
  title: string;
  place: string;
  photo: ImageSourcePropType;
  options: TravelOption[];
  policy: { title: string; sub: string };
}

export interface TravelTabDef {
  key: TravelTab;
  /** the screen title — the same words as the Home tile that opens it */
  label: string;
  icon: IconName;
  photo: ImageSourcePropType;
  hero: string;
  pitch: string;
  /** "Available flights" … */
  listTitle: string;
  /** "Choose your stay" / "Choose your flight" … */
  choose: string;
  /** "Room options" / "Fare options" … */
  optionsLabel: string;
}

/** One entry per service. Moe 2026-11-01: no tabs between services — "every service has its own flow" — so each Home tile
 *  opens its own screen (Flights → flights only, Hotels → hotels only …). */
export const TRAVEL_TABS: TravelTabDef[] = [
  { key: 'flights', label: 'Flights', icon: 'planeFill', photo: serviceArt.flightPlane, hero: 'Where to next?', pitch: 'Find flights and pay with AppO.', listTitle: 'Available flights', choose: 'Choose your flight', optionsLabel: 'Fare options' },
  { key: 'hotels', label: 'Hotels', icon: 'hotelFill', photo: exploreWorld, hero: 'Your next getaway starts here', pitch: 'Stays for every trip, paid with AppO.', listTitle: 'Available hotels', choose: 'Choose your stay', optionsLabel: 'Room options' },
  { key: 'cars', label: 'Car Rental', icon: 'carFill', photo: serviceArt.fuelCars, hero: 'Your car, ready when you land', pitch: 'Rent a car wherever you go.', listTitle: 'Available cars', choose: 'Choose your car', optionsLabel: 'Rental options' },
  { key: 'transfers', label: 'Transfers', icon: 'shuttleFill', photo: serviceArt.taxiShuttle, hero: 'From the airport, stress-free', pitch: 'Airport rides booked before you fly.', listTitle: 'Available transfers', choose: 'Choose your ride', optionsLabel: 'Vehicle options' },
  { key: 'packages', label: 'Tour Packages', icon: 'suitcaseFill', photo: serviceArt.hotelLobby, hero: 'Trips planned for you', pitch: 'Flights, stay and tours in one booking.', listTitle: 'Available packages', choose: 'Choose your package', optionsLabel: 'Package options' },
  { key: 'cruises', label: 'Cruises', icon: 'shipFill', photo: exploreWorld, hero: 'Set sail', pitch: 'Cruises paid with AppO.', listTitle: 'Available cruises', choose: 'Choose your cruise', optionsLabel: 'Cabin options' },
  { key: 'tickets', label: 'Tickets', icon: 'ticketFill', photo: serviceArt.eventConcert, hero: 'Things to do', pitch: 'Events and attractions on your trip.', listTitle: 'Events & attractions', choose: 'Choose your activity', optionsLabel: 'Ticket options' },
  { key: 'visa', label: 'Visa', icon: 'passportFill', photo: serviceArt.flightAirport, hero: 'Travel visas made simple', pitch: 'Apply for travel visas in AppO.', listTitle: 'Visa services', choose: 'Choose your visa', optionsLabel: 'Visa type' },
  { key: 'insurance', label: 'Insurance', icon: 'shieldFill', photo: serviceArt.insTravel, hero: 'Travel with cover', pitch: 'Travel insurance for the whole trip.', listTitle: 'Insurance plans', choose: 'Choose your cover', optionsLabel: 'Plans' },
];

const FREE_CANCEL = { title: 'Cancellation policy', sub: 'Free cancellation · subject to supplier terms' };
const NON_REFUND = { title: 'Cancellation policy', sub: 'Non-refundable · changes subject to supplier terms' };

export const TRAVEL_ITEMS: TravelItem[] = [
  // hotels
  {
    id: 'h1', tab: 'hotels', title: 'Ocean View Resort', place: 'Bocas del Toro, Panama', photo: exploreWorld, policy: FREE_CANCEL,
    options: [
      { id: 'deluxe', name: 'Deluxe Room', note: 'Breakfast included · 1 night', price: 145 },
      { id: 'suite', name: 'Ocean Suite', note: 'Breakfast included · sea view · 1 night', price: 230 },
    ],
  },
  {
    id: 'h2', tab: 'hotels', title: 'Casco Viejo Boutique Hotel', place: 'Panama City, Panama', photo: serviceArt.hotelRoom, policy: FREE_CANCEL,
    options: [
      { id: 'std', name: 'Standard Room', note: 'Room only · 1 night', price: 98 },
      { id: 'sup', name: 'Superior Room', note: 'Breakfast included · 1 night', price: 126 },
    ],
  },
  {
    id: 'h3', tab: 'hotels', title: 'Cusco Heritage Inn', place: 'Cusco, Peru', photo: serviceArt.hotelLobby, policy: NON_REFUND,
    options: [{ id: 'dbl', name: 'Double Room', note: 'Breakfast included · 1 night', price: 84 }],
  },
  // flights
  {
    id: 'f1', tab: 'flights', title: 'Panama City → Lima', place: 'PTY → LIM · direct · 3h 40m', photo: serviceArt.flightPlane, policy: NON_REFUND,
    options: [
      { id: 'eco', name: 'Economy', note: '1 cabin bag · seat selection extra', price: 289 },
      { id: 'eco+', name: 'Economy Flex', note: '1 checked bag · free date change', price: 349 },
      { id: 'bus', name: 'Business', note: '2 checked bags · lounge access', price: 820 },
    ],
  },
  {
    id: 'f2', tab: 'flights', title: 'Panama City → Miami', place: 'PTY → MIA · direct · 2h 55m', photo: serviceArt.flightWing, policy: NON_REFUND,
    options: [
      { id: 'eco', name: 'Economy', note: '1 cabin bag', price: 312 },
      { id: 'bus', name: 'Business', note: '2 checked bags · lounge access', price: 905 },
    ],
  },
  {
    id: 'f3', tab: 'flights', title: 'San José → Cancún', place: 'SJO → CUN · direct · 2h 10m', photo: serviceArt.flightAirport, policy: NON_REFUND,
    options: [{ id: 'eco', name: 'Economy', note: '1 cabin bag', price: 214 }],
  },
  // cars
  {
    id: 'c1', tab: 'cars', title: 'Compact car', place: 'Tocumen Airport, Panama City', photo: serviceArt.fuelCars, policy: FREE_CANCEL,
    options: [
      { id: '1d', name: '1 day', note: 'Unlimited km · basic cover', price: 42 },
      { id: '3d', name: '3 days', note: 'Unlimited km · basic cover', price: 118 },
    ],
  },
  {
    id: 'c2', tab: 'cars', title: 'SUV', place: 'Jorge Chávez Airport, Lima', photo: serviceArt.fuelRoad, policy: FREE_CANCEL,
    options: [
      { id: '1d', name: '1 day', note: 'Unlimited km · full cover', price: 74 },
      { id: '3d', name: '3 days', note: 'Unlimited km · full cover', price: 205 },
    ],
  },
  // transfers
  {
    id: 't1', tab: 'transfers', title: 'Airport → City Centre', place: 'Tocumen Airport → Panama City', photo: serviceArt.taxiShuttle, policy: FREE_CANCEL,
    options: [
      { id: 'sedan', name: 'Private sedan', note: 'Up to 3 passengers · meet & greet', price: 35 },
      { id: 'van', name: 'Private van', note: 'Up to 7 passengers · meet & greet', price: 55 },
    ],
  },
  {
    id: 't2', tab: 'transfers', title: 'Airport → Miraflores', place: 'Lima Airport → Miraflores', photo: serviceArt.taxiRide, policy: FREE_CANCEL,
    options: [{ id: 'sedan', name: 'Private sedan', note: 'Up to 3 passengers', price: 28 }],
  },
  // packages
  {
    id: 'p1', tab: 'packages', title: 'Panama Canal & Islands', place: '4 days · flight + hotel + tours', photo: serviceArt.hotelLobby, policy: NON_REFUND,
    options: [
      { id: 'std', name: 'Standard', note: '3-star hotel · 2 tours', price: 690 },
      { id: 'prem', name: 'Premium', note: '5-star hotel · 3 tours', price: 1180 },
    ],
  },
  {
    id: 'p2', tab: 'packages', title: 'Machu Picchu Discovery', place: '5 days · Cusco · train + guide', photo: exploreWorld, policy: NON_REFUND,
    options: [{ id: 'std', name: 'Standard', note: 'Hotel · train · guided visit', price: 940 }],
  },
  // cruises
  {
    id: 'cr1', tab: 'cruises', title: 'Western Caribbean', place: '7 nights · from Colón, Panama', photo: exploreWorld, policy: NON_REFUND,
    options: [
      { id: 'in', name: 'Inside cabin', note: 'All meals included', price: 860 },
      { id: 'bal', name: 'Balcony cabin', note: 'All meals included · sea view', price: 1290 },
    ],
  },
  // activities / tickets
  {
    id: 'a1', tab: 'tickets', title: 'Panama Canal Visitor Centre', place: 'Miraflores Locks, Panama City', photo: serviceArt.eventStadium, policy: FREE_CANCEL,
    options: [
      { id: 'adult', name: 'Adult ticket', note: 'Entry + museum', price: 20 },
      { id: 'guided', name: 'Guided tour', note: 'Entry + guide + transport', price: 65 },
    ],
  },
  {
    id: 'a2', tab: 'tickets', title: 'Live concert night', place: 'Panama City', photo: serviceArt.eventConcert, policy: NON_REFUND,
    options: [{ id: 'ga', name: 'General admission', note: 'Standing', price: 45 }],
  },
  // visa
  {
    id: 'v1', tab: 'visa', title: 'Schengen tourist visa', place: 'Europe · up to 90 days', photo: serviceArt.flightAirport, policy: NON_REFUND,
    options: [
      { id: 'std', name: 'Standard processing', note: 'Application support · 15 working days', price: 120 },
      { id: 'exp', name: 'Express processing', note: 'Application support · 5 working days', price: 210 },
    ],
  },
  // insurance
  {
    id: 'i1', tab: 'insurance', title: 'Travel insurance', place: 'Worldwide · per trip', photo: serviceArt.insTravel, policy: FREE_CANCEL,
    options: [
      { id: 'basic', name: 'Basic', note: 'Medical up to $50,000 · baggage', price: 29 },
      { id: 'plus', name: 'Plus', note: 'Medical up to $150,000 · cancellation · baggage', price: 59 },
    ],
  },
];

export const travelTab = (key: TravelTab) => TRAVEL_TABS.find(t => t.key === key) || TRAVEL_TABS[0];
export const travelItem = (id: string) => TRAVEL_ITEMS.find(i => i.id === id);
export const usd = (n: number) => `USD ${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
