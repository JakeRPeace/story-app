// Expo's ambient types: CSS/CSS-module imports, Metro `require`, `process.env.EXPO_PUBLIC_*`, etc.
// The generated (gitignored) expo-env.d.ts adds the same reference, but `expo start` creates it,
// so referencing it here lets `tsc --noEmit` pass on a clean clone. Expo declares '*.module.css'
// before the catch-all '*.css', so CSS-module class names type-check correctly.
/// <reference types="expo/types" />
