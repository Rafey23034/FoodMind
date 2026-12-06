// The selected restaurant photo filename is stored in foodmind.json.
export const restaurantPhotos = {
  'Urban_Bites_Warm_Ambient_Interior.png': require('../assets/images/Urban_Bites_Warm_Ambient_Interior.png'),
};

// A partner-uploaded cover or logo replaces the bundled sample for every surface that shows a restaurant.
export function getRestaurantPhoto(venue) {
  if (!venue) return null;
  if (venue.coverUrl) return { uri: venue.coverUrl };
  if (venue.logoUrl) return { uri: venue.logoUrl };
  return restaurantPhotos[venue.image] || null;
}
