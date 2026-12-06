import AsyncStorage from '@react-native-async-storage/async-storage';
import { hydrateStore as hydrateCoreStore, startPersistence as startCorePersistence } from '@foodmind/core/src/storage/persistence';
import '../redux/session';

export { LEGACY_KEYS, PERSISTED } from '@foodmind/core/src/storage/persistence';

export const hydrateStore = (store, storage = AsyncStorage, options) => hydrateCoreStore(store, storage, options);
export const startPersistence = (store, storage = AsyncStorage, delay = 300) => startCorePersistence(store, storage, delay);
