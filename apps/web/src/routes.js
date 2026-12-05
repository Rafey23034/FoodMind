import { routes as r } from '@foodmind/mobile/src/navigation/routes';
import * as rider from '@foodmind/mobile/src/screens/rider/RiderDeliveryScreens';
import * as riderWork from '@foodmind/mobile/src/screens/rider/RiderWorkScreens';
import * as riderProfile from '@foodmind/mobile/src/screens/rider/RiderRegistrationScreens';
import Splash from '@foodmind/mobile/src/screens/auth/SplashScreen';
import Login from '@foodmind/mobile/src/screens/auth/LoginScreen';
import Register from '@foodmind/mobile/src/screens/auth/RegisterScreen';
import RiderWelcome from '@foodmind/mobile/src/screens/rider/RiderWelcomeScreen';
import AI from '@foodmind/mobile/src/screens/customer/AIScreen';
import Dish from '@foodmind/mobile/src/screens/customer/DishDetailScreen';
import Compare from '@foodmind/mobile/src/screens/customer/CompareDishesScreen';
import Cart from '@foodmind/mobile/src/screens/customer/CartScreen';
import Checkout from '@foodmind/mobile/src/screens/customer/CheckoutScreen';
import Placed from '@foodmind/mobile/src/screens/customer/OrderPlacedScreen';
import Track from '@foodmind/mobile/src/screens/customer/TrackOrderScreen';
import Details from '@foodmind/mobile/src/screens/customer/OrderDetailsScreen';
import Rate from '@foodmind/mobile/src/screens/customer/RateOrderScreen';
import Addresses from '@foodmind/mobile/src/screens/customer/AddressBookScreen';
import Profile from '@foodmind/mobile/src/screens/customer/EditProfileScreen';
import Reviews from '@foodmind/mobile/src/screens/customer/MyReviewsScreen';
import Rewards from '@foodmind/mobile/src/screens/customer/RewardsScreen';
import Help from '@foodmind/mobile/src/screens/customer/HelpSupportScreen';
import Overview from '@foodmind/mobile/src/screens/restaurant/PartnerPortalScreen';
import NewOrder from '@foodmind/mobile/src/screens/restaurant/PartnerNewOrderScreen';
import Preparing from '@foodmind/mobile/src/screens/restaurant/PartnerPreparingOrderScreen';
import Pickup from '@foodmind/mobile/src/screens/restaurant/PartnerOrderStatusScreen';
import EditItem from '@foodmind/mobile/src/screens/restaurant/MenuItemEditorScreen';
import PartnerReviews from '@foodmind/mobile/src/screens/restaurant/PartnerReviewsScreen';
import Store from '@foodmind/mobile/src/screens/restaurant/PartnerStoreScreen';
import EditStore from '@foodmind/mobile/src/screens/restaurant/EditRestaurantProfileScreen';
import PartnerRegister from '@foodmind/mobile/src/screens/restaurant/PartnerRegistrationScreen';
import PartnerDocuments from '@foodmind/mobile/src/screens/restaurant/PartnerDocumentsScreen';
import PartnerStatus from '@foodmind/mobile/src/screens/restaurant/PartnerUnderReviewScreen';

const publicPages = [
  [r.SPLASH, '/', 'FoodMind', Splash], [r.LOGIN, '/sign-in', 'Sign In', Login],
  [r.REGISTER, '/sign-up', 'Sign Up', Register], [r.REGISTER, '/sign-up/:role', 'Sign Up', Register],
  [r.RIDER_WELCOME, '/become-a-rider', 'Become a Rider', RiderWelcome],
];
const customers = [
  [r.HOME_ROOT, '/home', 'Home'], [r.SEARCH_ROOT, '/search', 'Search'],
  [r.RESTAURANT_DETAIL, '/restaurants/:restaurantId', 'Restaurant'], [r.DISH_DETAIL, '/dishes/:dishId', 'Dish Details', Dish],
  [r.COMPARE_DISHES, '/compare', 'Compare Dishes', Compare], [r.AI, '/ai', 'FoodMind AI', AI],
  [r.CART_ROOT, '/cart', 'Cart', Cart], [r.CHECKOUT, '/checkout', 'Checkout', Checkout], [r.ORDERS, '/orders', 'My Orders'],
  [r.ORDER_DETAILS, '/orders/:orderId', 'Order Details', Details], [r.ORDER_PLACED, '/orders/:orderId/confirmation', 'Order Placed', Placed],
  [r.TRACK_ORDER, '/orders/:orderId/track', 'Track Order', Track], [r.RATE_ORDER, '/orders/:orderId/review', 'Rate Order', Rate],
  [r.HELP_SUPPORT, '/orders/:orderId/help', 'Help & Support', Help], [r.HELP_SUPPORT, '/help', 'Help & Support', Help],
  [r.PROFILE_ROOT, '/account', 'Account'], [r.SETTINGS, '/account/settings', 'Settings'],
  [r.EDIT_PROFILE, '/account/profile', 'Edit Profile', Profile], [r.ADDRESSES, '/account/addresses', 'Saved Addresses', Addresses],
  [r.ADDRESSES, '/account/addresses/new', 'Saved Addresses'], [r.ADDRESSES, '/account/addresses/:addressId/edit', 'Saved Addresses'],
  [r.MY_REVIEWS, '/account/reviews', 'My Reviews', Reviews], [r.REWARDS, '/account/rewards', 'Points & Rewards', Rewards],
];
const partners = [
  [r.DASHBOARD, '/partner', 'Overview', Overview], [r.PARTNER_ORDERS_LIST, '/partner/orders', 'Orders'],
  [r.PARTNER_ORDER_STATUS, '/partner/orders/:orderId', 'Order Details', Pickup],
  [r.PARTNER_NEW_ORDER, '/partner/orders/:orderId/new', 'New Order', NewOrder],
  [r.PARTNER_PREPARING_ORDER, '/partner/orders/:orderId/preparing', 'Preparing Order', Preparing],
  [r.PARTNER_ORDER_STATUS, '/partner/orders/:orderId/pickup', 'Update Pickup Status', Pickup],
  [r.MANAGE_MENU, '/partner/menu', 'Manage Menu'], [r.EDIT_MENU_ITEM, '/partner/menu/new', 'Add Menu Item', EditItem],
  [r.EDIT_MENU_ITEM, '/partner/menu/:itemId/edit', 'Edit Menu Item', EditItem], [r.PARTNER_REVIEWS, '/partner/reviews', 'Reviews', PartnerReviews],
  [r.PARTNER_STORE, '/partner/store', 'Store', Store], [r.PARTNER_EDIT_STORE, '/partner/store/edit', 'Edit Restaurant Profile', EditStore],
  [r.PARTNER_REGISTER, '/partner/onboarding', 'Restaurant Registration', PartnerRegister],
  [r.PARTNER_DOCUMENTS, '/partner/store/documents', 'Documents & Photos', PartnerDocuments],
  [r.PARTNER_UNDER_REVIEW, '/partner/onboarding/status', 'Application Status', PartnerStatus],
];
const deliveries = '/rider/deliveries/:deliveryId';
const riders = [
  [r.RIDER_JOBS, '/rider/jobs', 'Delivery Jobs', riderWork.RiderJobsScreen],
  [r.RIDER_REQUEST_DETAILS, '/rider/offers/:requestId', 'Delivery Offer', riderWork.RiderRequestDetailsScreen],
  [r.RIDER_ACTIVE_DELIVERY, deliveries, 'Active Delivery', rider.RiderActiveDeliveryScreen],
  [r.RIDER_TO_PICKUP, `${deliveries}/pickup`, 'Navigate to Pickup', rider.RiderToPickupScreen],
  [r.RIDER_CONFIRM_PICKUP, `${deliveries}/confirm-pickup`, 'Confirm Food Pickup', rider.RiderConfirmPickupScreen],
  [r.RIDER_TO_CUSTOMER, `${deliveries}/drop-off`, 'Navigate to Customer', rider.RiderToCustomerScreen],
  [r.RIDER_UPDATE_STATUS, `${deliveries}/progress`, 'Delivery Progress', rider.RiderUpdateStatusScreen],
  [r.RIDER_PROOF, `${deliveries}/proof`, 'Complete Delivery', rider.RiderProofScreen],
  [r.RIDER_COMPLETED, `${deliveries}/completed`, 'Delivery Completed', rider.RiderCompletedScreen],
  [r.RIDER_RATE, `${deliveries}/rate`, 'Rate This Delivery', riderWork.RiderRateScreen],
  [r.RIDER_EARNINGS, '/rider/earnings', 'My Earnings', riderWork.RiderEarningsScreen], [r.RIDER_HISTORY, '/rider/history', 'Delivery History'],
  [r.RIDER_PROFILE, '/rider/profile', 'Rider Profile', riderWork.RiderProfileScreen],
  [r.RIDER_EDIT_PROFILE, '/rider/profile/edit', 'Personal Information', riderProfile.RiderEditProfileScreen],
  [r.RIDER_DOCUMENTS_VEHICLE, '/rider/profile/documents', 'Documents & Vehicle', riderProfile.RiderDocumentsVehicleScreen],
  [r.RIDER_REGISTER, '/rider/onboarding', 'Rider Registration', riderProfile.RiderRegistrationScreen],
  [r.RIDER_DOCUMENTS, '/rider/onboarding/documents', 'Upload Documents', riderProfile.RiderDocumentsScreen],
  [r.RIDER_UNDER_REVIEW, '/rider/onboarding/status', 'Application Status', riderProfile.RiderUnderReviewScreen],
  [r.RIDER_SUPPORT, '/rider/support', 'Help & Support', rider.RiderSupportScreen],
];

export const pages = Object.entries({ public: publicPages, customer: customers, partner: partners, rider: riders })
  .flatMap(([role, rows]) => rows.map(([name, path, title, Screen]) => ({ role, name, path, title, Screen })));

const aliases = { [r.HOME]: r.HOME_ROOT, [r.SEARCH]: r.SEARCH_ROOT, [r.CART]: r.CART_ROOT, [r.PROFILE]: r.PROFILE_ROOT,
  [r.PARTNER_TABS]: r.DASHBOARD, [r.PARTNER_ORDERS]: r.PARTNER_ORDERS_LIST, [r.RIDER_TABS]: r.RIDER_JOBS,
  [r.PARTNER_CUSTOMER_PREVIEW]: r.HOME_ROOT, [r.NO_MATCH]: r.SEARCH_ROOT };
const keys = path => [...path.matchAll(/:([\w]+)/g)].map(match => match[1]);

export function matchPage(pathname, search = '') {
  const preview = pathname === '/partner/preview' || pathname.startsWith('/partner/preview/');
  const pathnameParts = ((preview ? pathname.slice('/partner/preview'.length) || '/home' : pathname).replace(/\/$/, '') || '/').split('/');
  for (const page of pages) {
    if (preview && page.role !== 'customer') continue;
    const parts = page.path.split('/');
    if (parts.length !== pathnameParts.length || !parts.every((part, i) => part.startsWith(':') || part === pathnameParts[i])) continue;
    const params = Object.fromEntries(new URLSearchParams(search));
    if (params.left && params.right) params.dishIds = [params.left, params.right];
    if (params.confirmReject) params.confirmReject = params.confirmReject === 'true';
    try { parts.forEach((part, i) => { if (part.startsWith(':')) params[part.slice(1)] = decodeURIComponent(pathnameParts[i]); }); }
    catch { return null; }
    return { ...page, params, preview };
  }
  return null;
}

export function screenUrl(name, params = {}, preview = false) {
  const previewTarget = name === r.PARTNER_CUSTOMER_PREVIEW;
  if (params.screen) return screenUrl(params.screen, params.params || {}, preview);
  const candidates = pages.filter(page => page.name === (aliases[name] || name) && keys(page.path).every(key => params[key] != null));
  const page = candidates.sort((a, b) => keys(b.path).length - keys(a.path).length)[0];
  if (!page) return null;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (keys(page.path).includes(key) || value == null || ['screen', 'params', 'pop', 'initial'].includes(key)) continue;
    if (key === 'dishIds' && Array.isArray(value)) { query.set('left', value[0]); query.set('right', value[1]); }
    else if (['string', 'boolean', 'number'].includes(typeof value)) query.set(key, value);
  }
  const path = page.path.replace(/:(\w+)/g, (_, key) => encodeURIComponent(params[key]));
  return `${previewTarget || (preview && page.role === 'customer') ? '/partner/preview' : ''}${path}${query.size ? `?${query}` : ''}`;
}
