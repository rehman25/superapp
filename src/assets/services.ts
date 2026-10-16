// assets/services.ts — the photos the Home service categories show (Pharmacy, Travel, Food
// Delivery, Taxi & Ride, Top Up, Groceries, Fuel, Movies & Events, Insurance, Loans).
// Each merchant / offer in `data/services.ts` points at a picture of what it actually sells;
// the food and grocery rows reuse the marketplace photos the app already ships.
// The service photos are public-domain / CC images fetched once and bundled at 640×480.

import type { ImageSourcePropType } from 'react-native';
import { exploreWorld, promoArt } from './home';

export const serviceArt = {
  // pharmacy
  pharmacyAisle: require('./images/services/pharmacy_aisle.jpg'),
  pharmacyBeauty: require('./images/services/pharmacy_beauty.jpg'),
  pharmacyCounter: require('./images/services/pharmacy_counter.jpg'),
  pharmacyPills: require('./images/services/pharmacy_pills.jpg'),
  pharmacyClassic: require('./images/services/pharmacy_classic.jpg'),
  // travel
  flightPlane: require('./images/services/flight_plane.jpg'),
  flightWing: require('./images/services/flight_wing.jpg'),
  flightAirport: require('./images/services/flight_airport.jpg'),
  hotelRoom: require('./images/services/hotel_room.jpg'),
  hotelLobby: require('./images/services/hotel_lobby.jpg'),
  hotelBeach: exploreWorld,
  // food delivery (the marketplace photos)
  foodSeafood: require('./images/market/seafood.jpg'),
  foodGrill: require('./images/market/grill.jpg'),
  foodPizza: require('./images/market/pizza.jpg'),
  foodSalad: require('./images/market/salad.jpg'),
  foodBurger: require('./images/market/burger.jpg'),
  foodChicken: require('./images/services/food_chicken.jpg'),
  foodSushi: require('./images/services/food_sushi.jpg'),
  // taxi & ride
  taxiCar: promoArt.ride,
  taxiRide: require('./images/services/taxi_ride.jpg'),
  taxiCab: require('./images/services/taxi_cab.jpg'),
  taxiShuttle: require('./images/services/taxi_shuttle.jpg'),
  // top up
  topupSim: require('./images/services/topup_sim.jpg'),
  topupPhone: require('./images/services/topup_phone.jpg'),
  topupAntenna: require('./images/services/topup_antenna.jpg'),
  topupData: require('./images/services/topup_data.jpg'),
  // groceries
  groceryMarket: require('./images/services/grocery_market.jpg'),
  groceryShelves: require('./images/market/grocery.jpg'),
  groceryCart: require('./images/services/grocery_cart.jpg'),
  groceryFresh: require('./images/services/grocery_fresh.jpg'),
  // fuel
  fuelStation: require('./images/services/fuel_station.jpg'),
  fuelNight: require('./images/services/fuel_night.jpg'),
  fuelCars: require('./images/services/fuel_cars.jpg'),
  fuelPump: require('./images/services/fuel_pump.jpg'),
  fuelRoad: require('./images/services/fuel_road.jpg'),
  // movies & events
  cinemaHall: require('./images/services/cinema_hall.jpg'),
  cinemaPopcorn: require('./images/services/cinema_popcorn.jpg'),
  eventConcert: require('./images/services/event_concert.jpg'),
  eventStadium: require('./images/services/event_stadium.jpg'),
  // insurance
  insTravel: require('./images/services/ins_travel.jpg'),
  insHealth: require('./images/services/ins_health.jpg'),
  insDevice: require('./images/services/ins_device.jpg'),
  insAuto: require('./images/services/ins_auto.jpg'),
  // loans
  loanCash: require('./images/services/loan_cash.jpg'),
  loanDesk: require('./images/services/loan_desk.jpg'),
  loanShop: require('./images/services/loan_shop.jpg'),
} satisfies Record<string, ImageSourcePropType>;
