const { restaurant, pricing } = require('../src/domain/catalog.js');

// Menu and restaurant in the shape the server hands to the pure contracts. Prices come from the shared catalog.
const menu = restaurant.items.map(dish => ({
  id: dish.id,
  restaurantId: restaurant.id,
  name: dish.name,
  price: dish.price,
  available: true,
  options: dish.tags.includes('chicken')
    ? [{ id: 'extra-chicken', name: 'Extra Chicken', priceDelta: pricing.extraChicken, available: true }]
    : [],
}));

const venue = { id: restaurant.id, name: restaurant.name, deliveryFee: restaurant.deliveryFee, status: 'active', isAcceptingOrders: true };

module.exports = { menu, venue, pricing: { platformFee: pricing.platformFee }, catalogPricing: pricing, catalogRestaurant: restaurant };
