# Panel Ferry Firebase backend

The production project is Panel Ferry, project ID panel-ferry. It uses Firebase Spark with email and password authentication and a Standard Cloud Firestore database in europe-west1 (Belgium). The app uses the Firebase Web client identifier for REST requests over HTTPS. Cloudflare Workers handle publisher import, optional online translation and reading plans. Starting a chapter translation requires an online membership check, including for on-device translation. Saved chapters remain available offline.

## Data model

| Firestore path | Contents | Access |
|---|---|---|
| readerSync/{uid} | One versioned document for reading preferences, public catalog follows, and chapter progress and bookmarks. The data field holds bounded JSON. | A verified user can get and update their own document. No collection listing. |

Application accounts use Firebase email verification. The administrator signs in through the same form as readers. The membership Worker checks the verified email against its server-side `ADMIN_EMAIL` secret and pins the Firebase UID hash. Its Durable Object stores recent reader IDs, blocks, daily chapter reservations, complimentary codes and Google Play subscription records.

Cloud deletion requires a recent password sign-in and a membership preflight to protect the administrator. It replaces synced content with an empty closed marker and removes membership data before removing the Auth account. The marker keeps older sessions from recreating the deleted record. The marker contains no profile fields, history or translated content.

The APK keeps the refresh token encrypted with a device-bound Android Keystore key. iOS stores it in a this-device-only Keychain item. ID tokens are kept in app memory. Firebase REST requests are limited to Firebase Auth, Secure Token and Firestore service paths. They cannot redirect. The Web API key in reader/account-config.js is a public project identifier. Keep service account JSON, owner credentials and signing material private.

## Project operations

- Firebase Console → Authentication → Sign-in method. Email/Password is enabled. The standard verification and recovery emails are in use.
- Firebase Console → Firestore Database → Rules. The active rules match firestore.rules. If you clone the project, initialize an empty Standard database in production mode and publish the supplied rule file. The operator can publish it with the Firebase CLI from this directory.

      firebase deploy --only firestore:rules --project panel-ferry

- For a different project, register a Web app and set the public project ID and Web API key in reader/account-config.js. Update `FIREBASE_PROJECT` in the membership and translation Workers and rebuild both mobile apps.
- Deploy membership before the translation Worker. Configure the owner, Google Play verification and subscription notifications using the [membership setup guide](membership/README.md).

Spark has an included quota for one Firestore database. The quota includes 1 GiB of stored data, 50,000 document reads per day and 20,000 document writes per day. Check project usage in the console. When a quota is unavailable, the app keeps reading locally and retries on a later synchronization. Optional DeepL translation uses a separate API plan.

[Firebase console for Panel Ferry](https://console.firebase.google.com/project/panel-ferry/overview)  
[Firestore quotas](https://firebase.google.com/docs/firestore/pricing)  
[Firebase Spark plan](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans)  
[Firebase REST Authentication](https://firebase.google.com/docs/reference/rest/auth)
