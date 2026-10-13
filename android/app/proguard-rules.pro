# App-specific R8 rules only. React Native, Expo, Reanimated and Worklets
# provide their own consumer rules, including native/JNI entry points and
# NativeModule methods used by LocalBackupModule. Keep those library rules;
# duplicating package-wide rules here makes future refinement harder.
