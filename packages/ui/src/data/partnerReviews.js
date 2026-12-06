
export const samplePartnerReviews = [
  { id: 'sample-review-1', author: 'Ali K.', rating: 5, dishId: 'classic-smash', dishName: 'Classic Smash Burger', text: 'The burger was great and still hot.', tags: ['Juicy'], dateLabel: 'Sample review', isDemo: true },
  { id: 'sample-review-2', author: 'Sara M.', rating: 4, dishId: 'loaded-fries', dishName: 'Loaded Fries', text: 'Good, a bit mild for the price.', tags: ['Crispy'], dateLabel: 'Sample review', isDemo: true },
  { id: 'sample-review-3', author: 'Hamza R.', rating: 5, dishId: 'fire-burger', dishName: 'Fire Burger', text: 'Perfect heat and the mayo is great.', tags: ['Large portion'], dateLabel: 'Sample review', isDemo: true },
];
// Reviews the API attached to orders this restaurant can see (the partner routes do not expose reviews yet, so this is normally empty).
export function restaurantReviews(orders) {
  return (orders || []).filter(order => order.review?.restaurantRating >= 1 && order.review.restaurantRating <= 5)
    .map(order => ({ id: `review-${order.id}`, orderId: order.id, author: order.customerName || 'FoodMind diner', rating: order.review.restaurantRating,
      dishName: order.items?.[0]?.name || order.restaurant, text: order.review.comment || '', createdAt: order.review.createdAt || '',
      verified: order.dbStatus === 'delivered', dateLabel: order.review.createdAt ? new Date(order.review.createdAt).toLocaleDateString() : 'Review' }))
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}
export function ratingSummary(reviews) {
  const count = reviews.length;
  return { count, average: count ? reviews.reduce((sum, review) => sum + review.rating, 0) / count : 0,
    distribution: [5, 4, 3, 2, 1].map(rating => ({ rating, count: reviews.filter(review => review.rating === rating).length })) };
}
