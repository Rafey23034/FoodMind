# Source baseline — supplied archive

Snapshot: `655211e01f24f5f9d6978ca54396b9b16b9ead6e`. Static inspection only while building this pack. The supplied snapshot had no root AGENTS.md, opencode.json or .opencode/ files. Current checkout may differ.

Root npm workspaces: `apps/*`, `packages/*`. Existing API Express 5, mysql2, jsonwebtoken, bcryptjs, ws, zod; mobile Expo ~58.0.19, React 19.3.0, React Native 0.88.0, Redux Toolkit ^2, AsyncStorage; web Expo/Metro + React Native Web and direct dependency on `@foodmind/mobile`. Check actual package versions and lockfile before adding Firebase. Existing root commands in AGENTS.md.

Main inspection anchors: `apps/web/src/routes.js`, `Desktop.js`, `workspaces.js`, `DiscoveryDetails.js`, `RiderWorkspace.js`, `Onboarding.js`, `shared-adapters.js`, `desktop.css`, `DataTable.js`, `Shell.js`; `apps/web/metro.config.js`; `apps/mobile/src/navigation/{AuthStack,CustomerStack,RestaurantStack,RiderStack,RootNavigator,routes}.js`; `apps/mobile/src/redux/{session,apiThunks,orderThunks,apiOrderMap,cartSlice,menuSlice,ordersSlice,partnerSlice,riderSlice}.js`; `apps/mobile/src/storage/persistence.js`; `apps/mobile/src/components/rider/useRiderRealtime.js`; `apps/api/src/{app,config,db,realtime}.js`, `apps/api/src/routes/`, `apps/api/src/services/`; `packages/ui/`.

Existing tests (verify paths after extraction):
- `apps/api/test/chat.test.js`
- `apps/api/test/maps.test.js`
- `apps/api/test/order-map.test.js`
- `apps/api/test/realtime.test.js`
- `apps/api/test/services.test.js`
- `apps/mobile/__tests__/App.test.js`
- `apps/mobile/tests/api-flow.test.js`
- `apps/mobile/tests/api.test.js`
- `apps/mobile/tests/customer-state.test.js`
- `apps/mobile/tests/delivery-map.test.js`
- `apps/mobile/tests/fixes.test.js`
- `apps/mobile/tests/navigation.test.js`
- `apps/mobile/tests/partner-screens.test.js`
- `apps/mobile/tests/partner-state.test.js`
- `apps/mobile/tests/realtime.test.js`
- `apps/mobile/tests/screens.test.js`

Antigravity reported browser verification in offline demo mode across six viewports; MySQL unavailable, env files absent, login API 500 observed. Its full report is preserved in `audits/ANTIGRAVITY.txt`. API integration, Mapbox, Gemini, live cross-role sync and native emulator remain unverified. The reported 8.52 MB JS bundle was a development bundle. This overlay does not contain new runtime code, migrations or tests.
