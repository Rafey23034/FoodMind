const { createSelector, createSlice } = require('@reduxjs/toolkit');
const { restaurant, apiRestaurantToLocal } = require('../domain/catalog.js');
const { resetUserData } = require('./authSlice');
const { userKey } = require('./userKey');
const EMPTY_ITEMS = Object.freeze([]);
const initialState = { restaurants: [], menus: {}, partnerByUser: {} };

// Firestore is the source of truth. `menus` is the public catalog cache (menu items already mapped for the screens);
// `partnerByUser` is the signed-in partner's own menu from /partner/menu, cleared on sign-out or account switch.
// Until the first catalog read finishes, customers see the bundled starter menu (its ids match the seeded menu); ordering never uses it for prices.
const menuSlice = createSlice({
  name: 'menu',
  initialState,
  reducers: {
    loadMenu: (state, action) => {
      const saved = action.payload;
      if (!saved || typeof saved !== 'object') return;
      state.restaurants = Array.isArray(saved.restaurants) ? saved.restaurants : [];
      state.menus = saved.menus && typeof saved.menus === 'object' && !Array.isArray(saved.menus) ? saved.menus : {};
      state.partnerByUser = saved.partnerByUser && typeof saved.partnerByUser === 'object' && !Array.isArray(saved.partnerByUser) ? saved.partnerByUser : {};
    },
    setRestaurants: (state, { payload }) => { state.restaurants = Array.isArray(payload) ? payload : []; },
    setRestaurantMenu: (state, { payload: { restaurantId, items } }) => { state.menus[restaurantId] = items; },
    setPartnerMenu: (state, { payload: { userKey: key, restaurant: store, items } }) => {
      state.partnerByUser[key] = { restaurant: store || null, items };
    },
    upsertPartnerMenuItem: (state, { payload: { userKey: key, item } }) => {
      const account = state.partnerByUser[key] || (state.partnerByUser[key] = { restaurant: null, items: [] });
      const index = account.items.findIndex(value => value.id === item.id);
      if (index >= 0) account.items[index] = item;
      else account.items.push(item);
    },
    removePartnerMenuItem: (state, { payload: { userKey: key, id } }) => {
      const account = state.partnerByUser[key];
      if (account) account.items = account.items.filter(value => value.id !== id);
    },
  },
  extraReducers: builder => {
    builder.addCase(resetUserData, state => { state.partnerByUser = {}; });
  },
});

const { loadMenu, setRestaurants, setRestaurantMenu, setPartnerMenu, upsertPartnerMenuItem, removePartnerMenuItem } = menuSlice.actions;

// Memoized: components re-render only when the menu actually changes.
const selectMenuState = state => state.menu || initialState;
const selectRestaurants = state => selectMenuState(state).restaurants;
// Customers browse every active restaurant. Until the first catalog read finishes they see the bundled starter restaurant
// (its ids match the seeded menu); ordering never uses it for prices.
const { items: starterItems, ...starterVenue } = restaurant;
const STARTER_VENUE = { ...starterVenue, isOpen: true };
const STARTER_ITEMS = starterItems.map(item => ({ ...item, restaurantId: restaurant.id, restaurant: restaurant.name }));
const selectCatalogRestaurants = createSelector([selectRestaurants], list => (list.length ? list.map(apiRestaurantToLocal) : [STARTER_VENUE]));
const selectRestaurantById = (state, id) => selectCatalogRestaurants(state).find(venue => venue.id === String(id)) || null;
// One order is always for one restaurant: the one in the cart, otherwise the default restaurant.
const selectCatalogRestaurant = state => selectRestaurantById(state, state.cart?.items?.[0]?.restaurantId || restaurant.id);
const selectCatalogItems = createSelector([selectCatalogRestaurants, state => selectMenuState(state).menus], (venues, menus) => (
  venues.flatMap(venue => menus[venue.id] || (venue.id === restaurant.id ? STARTER_ITEMS : []))
));
const selectCatalogItemsByRestaurant = (state, id) => selectCatalogItems(state).filter(item => String(item.restaurantId) === String(id));
const selectDishById = (state, id) => selectCatalogItems(state).find(item => item.id === String(id));
const selectPartnerMenuAccount = state => selectMenuState(state).partnerByUser[userKey(state.auth.user)] || null;
const selectPartnerMenuItems = createSelector([state => selectPartnerMenuAccount(state)?.items], items => (items ? [...items].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)) : EMPTY_ITEMS));
// Partners see and edit their own restaurant's menu; everyone else sees the customer catalog.
const selectMenuItems = state => (state.auth?.user?.role === 'partner' ? selectPartnerMenuItems(state) : selectCatalogItems(state));
const selectAvailableItems = createSelector([selectMenuItems], items => items.filter(item => item.available !== false));
const selectMenuCategories = createSelector([selectMenuItems], items => [...new Set(items.map(item => item.category))]);

module.exports = {
  reducer: menuSlice.reducer,
  loadMenu,
  setRestaurants,
  setRestaurantMenu,
  setPartnerMenu,
  upsertPartnerMenuItem,
  removePartnerMenuItem,
  selectRestaurants,
  selectCatalogRestaurant,
  selectCatalogRestaurants,
  selectRestaurantById,
  selectCatalogItemsByRestaurant,
  selectDishById,
  selectPartnerMenuAccount,
  selectMenuItems,
  selectAvailableItems,
  selectMenuCategories,
};
