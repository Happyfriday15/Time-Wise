# Time Wise — Version 1

## Run it

1. Make sure the computer and phone are on the same Wi-Fi.
2. Start the AI helper: `npm run helper`.
3. In another terminal, start Expo for the phone: `npx expo start --lan`.
4. Scan the Expo QR code with Expo Go. The helper uses this computer address: `http://192.168.0.94:3002/ai`.

The local helper reads the OpenAI key only through `server/getKey.js`. The deployed website sends checklist requests to `/api/ai`; that Vercel function also reads the key only through `server/getKey.js` and loads the AI instructions from `BRIEF.md`. The app never receives the key or Keygen token. `.env` is ignored by Git.

## SDK and checks

The app uses Expo SDK 58 because Expo Go on the phone supports SDK 58. `npx expo install --fix` was run. Web support uses `react-dom`, `react-native-web`, and `@expo/metro-runtime`. Device alerts use the SDK 58 compatible `expo-notifications` package. The Vercel build command is `npx expo export -p web`, and that export succeeds locally. `npx expo-doctor` passed previously after the app name was corrected.

## What is done

- History: manually log minutes by broad category (Gaming, Videos, Social media, Messaging, Browsing, or Other), then see daily totals. Plan limits use the same categories. Data is saved on the phone. Automatic device-wide tracking is not available in this Expo Go MVP.
- Limit sessions: after setting a limit, start a timer for the selected app and finish the session to save its elapsed time to History. This is an in-app timer; it does not block or track other apps in the background.
- Personalized limits: answer a daily checklist about school, after-school classes/activities, homework, sleep, and break timing. The AI uses those answers to offer two choices.
- AI suggestion: the helper sends the checklist and the AI instructions from `BRIEF.md` to the model `gpt-5.6-luna`.
- Consent and safety: the AI suggests; the user must choose “Use this suggested limit.” The user can change it.
- Break reminder: starting on iOS/Android schedules a quiet device notification that can arrive while another app is open; it uses no sound or banner. If permission is denied, a popup appears when Time Wise is open. On the website, the page must stay open for its popup.
- Before-limit reminder: the plan shows minutes remaining for the chosen app.
- Over-limit alerts: the user can opt in to a gentle device notification for a session started in Time Wise. The alert is scheduled when the session starts and canceled if the user finishes early. The website shows an in-page warning while open. It cannot monitor other apps or keep a live timer running after the app is force-closed.

The first version uses manual session entries because Expo Go cannot read every phone’s real app-usage history. App blocking, goals, and automatic device-wide limits are not included yet. Expo Doctor could not be rerun for this change because this computer could not reach the npm registry; the web export did complete.

## Maybe Later

- The user can specify their goals to help the AI suggest limits accordingly.
- The user can decide what they plan to do before opening an app.
- The user can get a pause before they enter a potentially distracting app.
- The user can answer questions from the AI to reflect on their screen use.
- The user can choose to have the AI suggest fun activities outside of screen time.
- The user can receive encouragement messages for staying within their limits.
- The user can disable certain apps temporarily if they need a break from them.
- The user can provide feedback to the AI to improve its suggestions over time.

After each save point, push it to GitHub.

## Next

Try the over-limit alert on the phone and website, collect feedback, and improve the written entry and short video before the December 2026 deadlines.
