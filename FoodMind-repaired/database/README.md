# Retired MySQL design

FoodMind now stores its data in Cloud Firestore (project `foodmind-d01fc`); see `docs/implementation/FIREBASE.md` and `firebase/README.md`.

The three ERD images in this folder document the original relational design (accounts, restaurants, orders) and are kept for reference only. The MySQL schema, seed and reset scripts were removed together with the `mysql2` driver.