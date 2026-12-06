import { collection, collectionGroup, documentId, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';

// Turns the plain query descriptions of @foodmind/core (realtime/queries.js) into Firestore SDK queries.
// The adapter is the only place that touches SDK objects: it hands the manager plain `{ id, data }` documents.
export function buildQuery(db, spec) {
  const base = spec.group ? collectionGroup(db, spec.path) : collection(db, spec.path);
  const parts = [
    ...(spec.where || []).map(({ field, op, value }) => where(field === '__name__' ? documentId() : field, op, value)),
    ...(spec.orderBy || []).map(({ field, direction }) => orderBy(field, direction || 'asc')),
    ...(spec.limit ? [limit(spec.limit)] : []),
  ];
  return parts.length ? query(base, ...parts) : base;
}

export function createFirestoreAdapter(db) {
  return {
    subscribe(spec, { onNext, onError }) {
      // includeMetadataChanges reports the cache -> server transition, which is how "offline/stale" is detected.
      return onSnapshot(
        buildQuery(db, spec),
        { includeMetadataChanges: true },
        snapshot => onNext(
          snapshot.docs.map(doc => ({ id: doc.id, data: doc.data({ serverTimestamps: 'estimate' }) })),
          { fromCache: snapshot.metadata.fromCache, hasPendingWrites: snapshot.metadata.hasPendingWrites },
        ),
        error => onError({ code: error?.code, message: error?.message }),
      );
    },
  };
}
