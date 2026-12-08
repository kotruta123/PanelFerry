# Panel Ferry Firebase backend

The production project is Panel Ferry, project ID panel-ferry. It uses Firebase Spark with email and password authentication and a Standard Cloud Firestore database in europe-west1 (Belgium). The app uses the Firebase Web client identifier for REST requests over HTTPS. Firebase has no custom server process, paid services, analytics integration, or billing account. The optional publisher import and contextual AI Workers use Cloudflare Workers Free with daily quotas. On-device OCR and translation continue offline after any needed model downloads.

## Data model

| Firestore path | Contents | Access |
|---|---|---|
| readerSync/{uid} | One versioned document for reading preferences, public catalog follows, and chapter progress and bookmarks. The data field holds bounded JSON. | A verified user can get and update their own document. No collection listing. |
| readerOwners/{email} | Boolean enabled field for one owner email. | The matching verified email can get this document. Only a project operator can write it in the console. |

Application accounts use Firebase email verification. There are no client-issued owner grants. Cloud deletion requires a recent password sign-in. It replaces synced content with an empty closed marker before removing the Auth account. The marker keeps older sessions from recreating the deleted record. The marker contains no profile fields, history or translated content. An operator can manage any administrative entitlement through the Firebase console.

The APK keeps the refresh token encrypted with a device-bound Android Keystore key. iOS stores it in a this-device-only Keychain item. ID tokens are kept in app memory. Firebase REST requests are limited to Firebase Auth, Secure Token and Firestore service paths. They cannot redirect. The Web API key in reader/account-config.js is a public project identifier. Keep service account JSON, owner credentials and signing material private.

## Project operations

- Firebase Console → Authentication → Sign-in method. Email/Password is enabled. The standard verification and recovery emails are in use.
- Firebase Console → Firestore Database → Rules. The active rules match firestore.rules. If you clone the project, initialize an empty Standard database in production mode and publish the supplied rule file. The operator can publish it with the Firebase CLI from this directory.

      firebase deploy --only firestore:rules --project panel-ferry

- For a different project, register a Web app and set the public project ID and Web API key in reader/account-config.js. Rebuild both mobile apps.
- To add or change the owner, use a readerOwners document whose ID exactly matches the app account’s verified email. Set enabled to a Boolean true.

Spark has an included quota for one Firestore database. The quota includes 1 GiB of stored data, 50,000 document reads per day and 20,000 document writes per day. Check project usage in the console. When a quota is unavailable, the app keeps reading locally and retries on a later synchronization. Optional DeepL translation uses a separate API plan.

[Firebase console for Panel Ferry](https://console.firebase.google.com/project/panel-ferry/overview)  
[Firestore quotas](https://firebase.google.com/docs/firestore/pricing)  
[Firebase Spark plan](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans)  
[Firebase REST Authentication](https://firebase.google.com/docs/reference/rest/auth)
